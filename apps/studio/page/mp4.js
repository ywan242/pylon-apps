// A video from frames drawn one at a time: the browser's H.264 encoder (WebCodecs), wrapped in a
// plain MP4 (one video track, every frame the same length). Frames are drawn as fast as they're
// ready, not in real time, so every frame is exact.

const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u16 = (n) => [(n >>> 8) & 255, n & 255];
const str = (s) => Array.from(s, (c) => c.charCodeAt(0));
function box(type, ...parts) {
  const body = parts.map((p) => (p instanceof Uint8Array ? p : Uint8Array.from(p)));
  const size = 8 + body.reduce((a, b) => a + b.length, 0);
  const out = new Uint8Array(size); out.set(u32(size), 0); out.set(str(type), 4);
  let o = 8; for (const b of body) { out.set(b, o); o += b.length; }
  return out;
}
const full = (type, version, flags, ...parts) => box(type, [version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255], ...parts);
const MATRIX = [0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000].flatMap(u32);

function mux({ width, height, fps, samples, keys, avcC }) {
  const scale = fps * 1000, delta = 1000, n = samples.length, dur = n * delta, ms = Math.round((n / fps) * 1000);
  const ftyp = box('ftyp', str('isom'), u32(512), str('isomiso2avc1mp41'));
  const dataLen = samples.reduce((a, s) => a + s.length, 0);
  const mdatHead = Uint8Array.from([...u32(8 + dataLen), ...str('mdat')]);
  const avc1 = box('avc1', new Array(6).fill(0), u16(1), new Array(16).fill(0), u16(width), u16(height),
    u32(0x00480000), u32(0x00480000), u32(0), u16(1), new Array(32).fill(0), u16(0x18), u16(0xffff), box('avcC', avcC));
  const stbl = box('stbl',
    full('stsd', 0, 0, u32(1), avc1),
    full('stts', 0, 0, u32(1), u32(n), u32(delta)),
    full('stss', 0, 0, u32(keys.length), keys.flatMap((k) => u32(k + 1))),
    full('stsc', 0, 0, u32(1), u32(1), u32(n), u32(1)),
    full('stsz', 0, 0, u32(0), u32(n), samples.flatMap((s) => u32(s.length))),
    full('stco', 0, 0, u32(1), u32(ftyp.length + 8)));
  const minf = box('minf', full('vmhd', 0, 1, new Array(8).fill(0)), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), stbl);
  const mdia = box('mdia',
    full('mdhd', 0, 0, u32(0), u32(0), u32(scale), u32(dur), u16(0x55c4), u16(0)),
    full('hdlr', 0, 0, u32(0), str('vide'), new Array(12).fill(0), str('VideoHandler\0')),
    minf);
  const tkhd = full('tkhd', 0, 3, u32(0), u32(0), u32(1), u32(0), u32(ms), new Array(8).fill(0), u16(0), u16(0), u16(0), u16(0), MATRIX, u32(width << 16), u32(height << 16));
  const mvhd = full('mvhd', 0, 0, u32(0), u32(0), u32(1000), u32(ms), u32(0x00010000), u16(0x0100), new Array(10).fill(0), MATRIX, new Array(24).fill(0), u32(2));
  const moov = box('moov', mvhd, box('trak', tkhd, mdia));
  return new Blob([ftyp, mdatHead, ...samples, moov], { type: 'video/mp4' });
}

// draw(i, t) draws frame i (at t seconds) onto canvas. Gives an MP4 Blob.
export async function video(canvas, { fps = 30, frames, draw, bitrate }) {
  if (typeof VideoEncoder === 'undefined') throw new Error('Video needs WebCodecs, which this page doesn’t have.');
  const width = canvas.width & ~1, height = canvas.height & ~1;
  const samples = [], keys = []; let avcC = null, err = null;
  const enc = new VideoEncoder({
    output: (chunk, meta) => {
      const b = new Uint8Array(chunk.byteLength); chunk.copyTo(b);
      if (chunk.type === 'key') keys.push(samples.length);
      samples.push(b);
      if (meta && meta.decoderConfig && meta.decoderConfig.description && !avcC) avcC = new Uint8Array(meta.decoderConfig.description instanceof ArrayBuffer ? meta.decoderConfig.description : meta.decoderConfig.description.buffer);
    },
    error: (e) => { err = e; },
  });
  const cfg = { codec: 'avc1.640033', width, height, bitrate: bitrate || Math.round(width * height * fps * 0.25), framerate: fps, avc: { format: 'avc' } };
  const ok = await VideoEncoder.isConfigSupported(cfg).catch(() => ({ supported: false }));
  if (!ok.supported) { cfg.codec = 'avc1.42003e'; }
  enc.configure(cfg);
  for (let i = 0; i < frames; i++) {
    if (err) break;
    await draw(i, i / fps);
    const f = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
    enc.encode(f, { keyFrame: i % (fps * 2) === 0 });
    f.close();
    if (enc.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 0));
  }
  await enc.flush(); enc.close();
  if (err) throw new Error(`The video encoder stopped: ${err.message}`);
  if (!avcC) throw new Error('The video encoder gave no stream description.');
  return mux({ width, height, fps, samples, keys, avcC });
}
