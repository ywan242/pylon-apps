// Inspiration: finds good design examples for an ask, across chosen sources, and keeps the ones
// the person saves. Agents do the looking (pyl browse), one per kind of example; these functions
// keep what they find in data/, which the page shows as a wall of pictures.
//   data/sources.json                       where searches look (absent: the starter list)
//   data/searches/<id>/search.json          the ask and its kinds
//   data/searches/<id>/items/<item>.json    one example found
//   data/searches/<id>/images/<item>.<ext>  its picture
//   data/library/<c>/collection.json        a collection; its items/ and images/ as above

const KINDS = {
  pages: 'Whole pages', sections: 'Sections', screens: 'App screens', components: 'Components',
  motion: 'Motion', moodboard: 'Moodboards', type: 'Type', color: 'Color', photos: 'Photos',
  icons: 'Icons and illustration', '3d': '3D', brand: 'Brand', systems: 'Design systems',
};

// The starter list: researched December 2026 (docs/INSPIRATION.md in Pylon's repo). A search
// address with {q} was tried or is the site's own; empty means agents browse the site's lists.
const S = (id, name, url, kinds, search, o) => Object.assign({ id, name, url, kinds, search: search || '', via: 'browse', use: 'reference', limit: 6, on: true, notes: '' }, o || {});
const STARTER = [
  S('awwwards', 'Awwwards', 'https://www.awwwards.com', ['pages', 'motion'], 'https://www.awwwards.com/websites/?text={q}', { notes: 'Juried. Each result has a page with a picture and a link to the live site.' }),
  S('recent', 'Recent (formerly Godly)', 'https://recent.design', ['pages', 'motion', 'brand'], '', { notes: 'Curated and fresh; results are short videos. Browse its lists.' }),
  S('siteinspire', 'SiteInspire', 'https://www.siteinspire.com', ['pages'], '', { notes: 'Classic gallery, by style and type.' }),
  S('land-book', 'Land-book', 'https://land-book.com', ['pages', 'sections'], '', { notes: 'Landing pages, by category.' }),
  S('lapa', 'Lapa Ninja', 'https://www.lapa.ninja', ['pages', 'sections'], '', { notes: 'Landing pages, by category.' }),
  S('onepagelove', 'One Page Love', 'https://onepagelove.com', ['pages'], 'https://onepagelove.com/?s={q}'),
  S('motionsites', 'MotionSites', 'https://motionsites.ai', ['pages', 'sections', 'motion'], '', { notes: 'Landing pages and heroes with motion; some need an account.' }),
  S('showreel', 'Showreel', 'https://showreel.design', ['motion'], '', { notes: 'Motion showreels, launch videos, logo animation.' }),
  S('react-bits', 'React Bits', 'https://reactbits.dev', ['components', 'motion'], '', { notes: 'Animated components, text and backgrounds. Ideas only: we write our own.' }),
  S('uiverse', 'Uiverse', 'https://uiverse.io', ['components'], '', { notes: 'Buttons, loaders, cards, inputs. Uneven: pick the best. Ideas only.' }),
  S('gsap', 'GSAP showcase', 'https://gsap.com/showcase/', ['motion'], '', { notes: 'Sites with strong scroll and interaction motion.' }),
  S('design-bookmark', 'Design Bookmark', 'https://designbookmark.com', ['components', 'motion'], '', { notes: 'A motion library of components, and a directory of tools.' }),
  S('mobbin', 'Mobbin', 'https://mobbin.com', ['screens', 'sections'], '', { via: 'signed-in', on: false, notes: 'App and web screens and flows. Its terms forbid bots: use it through its own MCP with the person’s plan.' }),
  S('refero', 'Refero', 'https://refero.design', ['screens'], '', { via: 'signed-in', on: false, notes: 'Screens and styles, with its own MCP.' }),
  S('magic-ui', 'Magic UI', 'https://magicui.design', ['components', 'motion'], '', { notes: 'Components and effects. Ideas only.' }),
  S('shadcn-blocks', 'shadcn blocks', 'https://ui.shadcn.com/blocks', ['sections', 'components']),
  S('relume', 'Relume', 'https://www.relume.io', ['sections']),
  S('21st', '21st.dev', 'https://21st.dev', ['components']),
  S('codrops', 'Codrops', 'https://tympanus.net/codrops/', ['motion'], 'https://tympanus.net/codrops/?s={q}', { notes: 'Tutorials and demos of web motion.' }),
  S('codepen', 'CodePen', 'https://codepen.io', ['motion', 'components'], 'https://codepen.io/search/pens?q={q}'),
  S('motion-examples', 'Motion examples', 'https://motion.dev/examples', ['motion']),
  S('lottiefiles', 'LottieFiles', 'https://lottiefiles.com', ['motion'], 'https://lottiefiles.com/search?q={q}', { use: 'mixed', license: 'Lottie Simple License, per file' }),
  S('pinterest', 'Pinterest', 'https://www.pinterest.com', ['moodboard'], 'https://www.pinterest.com/search/pins/?q={q}', { via: 'person', notes: 'Its terms forbid automated visits: the person opens it.' }),
  S('dribbble', 'Dribbble', 'https://dribbble.com', ['moodboard', 'motion'], 'https://dribbble.com/search/{q}', { via: 'person', notes: 'Its terms forbid scraping: the person opens it.' }),
  S('behance', 'Behance', 'https://www.behance.net', ['moodboard', 'brand'], 'https://www.behance.net/search/projects?search={q}', { via: 'person', notes: 'Turns AI agents away: the person opens it.' }),
  S('arena', 'Are.na', 'https://www.are.na', ['moodboard'], 'https://www.are.na/search/{q}'),
  S('savee', 'Savee', 'https://savee.com', ['moodboard'], '', { via: 'signed-in', on: false }),
  S('cosmos', 'Cosmos', 'https://www.cosmos.so', ['moodboard'], '', { via: 'signed-in', on: false }),
  S('typewolf', 'Typewolf', 'https://www.typewolf.com', ['type'], '', { notes: 'Font pairings and fonts in use on real sites.' }),
  S('fontsinuse', 'Fonts In Use', 'https://fontsinuse.com', ['type']),
  S('google-fonts', 'Google Fonts', 'https://fonts.google.com', ['type'], 'https://fonts.google.com/?query={q}', { use: 'free', license: 'mostly SIL Open Font License' }),
  S('fontshare', 'Fontshare', 'https://www.fontshare.com', ['type'], '', { use: 'free', license: 'ITF Free Font License' }),
  S('coolors', 'Coolors', 'https://coolors.co/palettes/trending', ['color'], '', { use: 'free' }),
  S('realtime-colors', 'Realtime Colors', 'https://www.realtimecolors.com', ['color'], '', { use: 'free' }),
  S('happy-hues', 'Happy Hues', 'https://www.happyhues.co', ['color'], '', { use: 'free' }),
  S('unsplash', 'Unsplash', 'https://unsplash.com', ['photos'], 'https://unsplash.com/s/photos/{q}', { use: 'free', license: 'Unsplash License' }),
  S('pexels', 'Pexels', 'https://www.pexels.com', ['photos'], 'https://www.pexels.com/search/{q}/', { use: 'free', license: 'Pexels License' }),
  S('coverr', 'Coverr', 'https://coverr.co', ['photos'], '', { use: 'free', license: 'Coverr License', notes: 'Stock video.' }),
  S('mixkit', 'Mixkit', 'https://mixkit.co', ['photos'], '', { use: 'free', license: 'Mixkit License', notes: 'Stock video.' }),
  S('lucide', 'Lucide', 'https://lucide.dev', ['icons'], 'https://lucide.dev/icons/?search={q}', { use: 'free', license: 'ISC' }),
  S('phosphor', 'Phosphor', 'https://phosphoricons.com', ['icons'], 'https://phosphoricons.com/?q={q}', { use: 'free', license: 'MIT' }),
  S('heroicons', 'Heroicons', 'https://heroicons.com', ['icons'], '', { use: 'free', license: 'MIT' }),
  S('undraw', 'unDraw', 'https://undraw.co', ['icons'], '', { use: 'free', license: 'unDraw License' }),
  S('poly-haven', 'Poly Haven', 'https://polyhaven.com', ['3d'], 'https://polyhaven.com/textures?s={q}', { use: 'free', license: 'CC0' }),
  S('sketchfab', 'Sketchfab', 'https://sketchfab.com', ['3d'], 'https://sketchfab.com/search?q={q}&type=models', { use: 'mixed', license: 'per model' }),
  S('spline', 'Spline community', 'https://community.spline.design', ['3d'], '', { use: 'mixed' }),
  S('brand-new', 'Brand New', 'https://www.underconsideration.com/brandnew/', ['brand']),
  S('bpando', 'BP&O', 'https://bpando.org', ['brand'], 'https://bpando.org/?s={q}'),
  S('logobook', 'Logobook', 'https://www.logobook.com', ['brand']),
  S('designsystems-surf', 'Design Systems Surf', 'https://designsystems.surf', ['systems']),
  S('storybook-showcase', 'Storybook showcase', 'https://storybook.js.org/showcase', ['systems']),
];

const who = (ctx) => (ctx.by.agent ? `${ctx.by.name} · ${ctx.by.agent}` : ctx.by.name);
const slug = (s, n) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, n || 40).replace(/-+$/, '');
const rnd = () => Math.random().toString(36).slice(2, 6);
const kindOk = (k) => { if (!KINDS[k]) throw new Error(`“${k}” isn’t a kind. Kinds: ${Object.keys(KINDS).join(', ')}.`); return k; };
const idOk = (id, what) => { if (!/^[a-z0-9-]{2,60}$/.test(String(id || ''))) throw new Error(`“${id}” isn’t a ${what} id.`); return id; };

async function sourcesOf(ctx) {
  const f = await ctx.data.read('sources.json', null);
  return f && Array.isArray(f.sources) ? f.sources : STARTER.map((s) => Object.assign({}, s));
}
const saveSources = (ctx, list) => ctx.data.write('sources.json', { sources: list });

async function searchOf(ctx, id) {
  idOk(id, 'search');
  const s = await ctx.data.read(`searches/${id}/search.json`, null);
  if (!s) throw new Error(`No search “${id}”. pyl inspiration searches lists them.`);
  return s;
}
async function itemsOf(ctx, dir) {
  const names = (await ctx.data.list(`${dir}/items`)).filter((n) => n.endsWith('.json'));
  const out = [];
  for (const n of names) { const it = await ctx.data.read(`${dir}/items/${n}`, null); if (it && it.id) out.push(it); }
  return out.sort((a, b) => (b.fit || 0) - (a.fit || 0) || (a.at || 0) - (b.at || 0));
}

// The size of a picture from its first bytes: PNG, JPEG, GIF or WebP. { ext, w, h } or null.
function picture(b) {
  const u16 = (i) => (b[i] << 8) | b[i + 1], le16 = (i) => b[i] | (b[i + 1] << 8);
  const u32 = (i) => ((b[i] << 24) >>> 0) + ((b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]);
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { ext: 'png', w: u32(16), h: u32(20) };
  if (b.length > 10 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return { ext: 'gif', w: le16(6), h: le16(8) };
  if (b.length > 30 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
    const t = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (t === 'VP8X') return { ext: 'webp', w: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), h: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
    if (t === 'VP8 ') return { ext: 'webp', w: le16(26) & 0x3fff, h: le16(28) & 0x3fff };
    if (t === 'VP8L') { const x = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24); return { ext: 'webp', w: (x & 0x3fff) + 1, h: ((x >> 14) & 0x3fff) + 1 }; }
    return { ext: 'webp', w: 0, h: 0 };
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { ext: 'jpg', w: u16(i + 7), h: u16(i + 5) };
      i += 2 + u16(i + 2);
    }
    return { ext: 'jpg', w: 0, h: 0 };
  }
  return null;
}

const GUIDE = `Inspiration: running a search.

The person said what they're making; you find the best examples of it from the sources they keep.
They see what you add at once, as a wall of pictures, so add each good one as you find it.

1. Plan. pyl inspiration search --id <search> shows the ask. Pick the kind of the thing being
   made, so every example is one of those:
     pages (whole sites), sections (heroes, pricing…), screens (app UI), components, motion,
     moodboard, type, color, photos (stock photo and video), icons (and illustration), 3d,
     brand (logos, identity), systems (design systems).
   A landing page: pages. An app's onboarding: screens. A logo: brand. A loader animation:
   motion. Almost always one kind. Add a second only when the ask names it ("…and a font for
   it", "a hero section"); never add ingredients (type, color, photos) it didn't ask for.
   What the ask says about mood or behavior ("calm", "scroll story") is what to look for in
   that kind, not another kind. Then:
     pyl inspiration plan --search <search> --kind <kind>
2. Look. If you can run helpers side by side, split the sources among a few of them (give each
   this guide, the search's id, the kind and its sources). For a kind:
   a. pyl inspiration sources --kind <kind> lists the sources that are on for it: each one's
      address, search address ({q} is where the words go, URL-encoded), how many pages to open
      there (limit) and notes. Use only "browse" ones; skip "person" and "signed-in" ones.
   b. Search each source with a few words from the ask (pyl browse "<search address>" links, or
      text), or browse its lists when it has no search address. Open the results that look right.
      Judge each against the ask: the kind, the mood, the subject, how well it's made, how recent.
   c. Get its picture: the work itself, not the site around it. Best is the source's own image
      of it (find the image's address in the page, then
      pyl browse <image address> download --from <page> --out <name>); for photos always this,
      the photo file, never a screenshot of its page. Otherwise pyl browse <address> screenshot,
      then crop it to the work (sips -c <height> <width> --cropOffset <y> <x>): no site menus,
      search bars or cookie banners. For a site, open the site itself rather than its page on the
      gallery. Look at the picture before adding it.
   d. Add the ones that fit (7 or more out of 10), the best first:
      pyl inspiration add --search <search> --kind <kind> --title "<its name>" --url <its page>
        --source <source id> --why "<one short line on why it fits this ask>" --fit <1-10>
        --image @<file> [--moves] [--use free --license "<license>"]
      --url is the page the person should open: the example itself (the live site, the pen, the
      font's page), or the source's page about it. --moves when it's animated. --use free only
      for sources whose use is free (stock photos, open fonts and icons), with the license.
   e. Aim for 8 to 16 strong examples, from several sources. Fewer good ones beat many weak ones.
3. Stop after about 15 minutes in all.

If you were asked for more like one example, or for one kind only, skip the plan and look for
that kind (pyl inspiration search --id <search> shows what's there: don't add those again).

Rules: these are references. Look and describe; never copy code or assets into the person's
work from a "reference" source. Visit like a person: a few pages per source, no bulk collecting.
Don't sign in anywhere. When a source turns you away, move on.

End with one sentence: how many you added, of which kinds. If a good source is missing from the
list, add it for the person to keep: pyl inspiration source-add --url … --name … --kind <kind> [--search …].`;

exports.guide = async () => GUIDE;

exports.searches = async (args, ctx) => {
  const ids = await ctx.data.list('searches');
  const out = [];
  for (const id of ids) {
    const s = await ctx.data.read(`searches/${id}/search.json`, null);
    if (!s) continue;
    const items = (await ctx.data.list(`searches/${id}/items`)).filter((n) => n.endsWith('.json'));
    out.push({ id: s.id, ask: s.ask, kinds: s.kinds, at: s.at, found: items.length });
  }
  return out.sort((a, b) => b.at - a.at);
};

exports.search = async ({ id, kind }, ctx) => {
  const s = await searchOf(ctx, id);
  let items = await itemsOf(ctx, `searches/${id}`);
  if (kind) items = items.filter((x) => x.kind === kind);
  return Object.assign({}, s, { items });
};

exports.new = async ({ ask }, ctx) => {
  ask = String(ask).trim();
  if (!ask) throw new Error('Say what you’re making.');
  const kinds = [];
  const d = new Date();
  const id = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${slug(ask, 28) || 'search'}-${rnd()}`;
  await ctx.data.write(`searches/${id}/search.json`, { id, ask, kinds, at: Date.now(), by: who(ctx) });
  ctx.emit('search.started', { search: id, kinds });
  return { id, ask, next: 'Now plan it and look: pyl inspiration guide.' };
};

exports.plan = async ({ search, kind }, ctx) => {
  const s = await searchOf(ctx, search);
  s.kinds = [...new Set(kind.map(kindOk))];
  if (!s.kinds.length) throw new Error('Give at least one --kind.');
  await ctx.data.write(`searches/${s.id}/search.json`, s);
  ctx.emit('search.planned', { search: s.id, kinds: s.kinds });
  return `It looks for ${s.kinds.join(', ')}. Now look for each: pyl inspiration sources --kind <kind>.`;
};

exports.add = async (a, ctx) => {
  const s = await searchOf(ctx, a.search);
  const kind = kindOk(a.kind);
  if (!/^https?:\/\//.test(a.url)) throw new Error('--url is the example’s own address (http or https).');
  const fit = Math.round(Number(a.fit));
  if (!(fit >= 1 && fit <= 10)) throw new Error('--fit is 1 to 10.');
  if (!s.kinds.includes(kind)) { s.kinds.push(kind); await ctx.data.write(`searches/${s.id}/search.json`, s); }
  const items = await itemsOf(ctx, `searches/${s.id}`);
  const same = items.find((x) => x.url.replace(/\/+$/, '') === a.url.replace(/\/+$/, ''));
  if (same) throw new Error(`Already found: “${same.title}” (${same.id}).`);
  const id = `${slug(a.title, 24) || 'item'}-${rnd()}`;
  const it = { id, kind, title: String(a.title).trim().slice(0, 120), url: a.url, source: String(a.source).trim(), why: String(a.why).trim().slice(0, 240), fit, at: Date.now(), by: who(ctx) };
  if (a.image) {
    const p = picture(a.image.bytes);
    if (!p) throw new Error('--image is a PNG, JPEG, GIF or WebP picture.');
    it.image = `${id}.${p.ext}`;
    if (p.w && p.h) { it.w = p.w; it.h = p.h; }
    await ctx.data.write(`searches/${s.id}/images/${it.image}`, a.image.bytes);
  }
  if (a.moves) it.moves = true;
  if (a.use) { if (!['reference', 'free'].includes(a.use)) throw new Error('--use is reference or free.'); it.use = a.use; }
  if (a.license) it.license = String(a.license).slice(0, 120);
  await ctx.data.write(`searches/${s.id}/items/${id}.json`, it);
  ctx.emit('item.added', { search: s.id, kind, item: id });
  return `Added ${id}${it.image ? '' : ' (no picture: add one with --image next time; the wall shows it as a plain card)'}.`;
};

exports.drop = async ({ search, item }, ctx) => {
  await searchOf(ctx, search);
  idOk(item, 'example');
  const it = await ctx.data.read(`searches/${search}/items/${item}.json`, null);
  if (!it) throw new Error(`No example “${item}” in that search.`);
  if (it.image) await ctx.data.remove(`searches/${search}/images/${it.image}`);
  await ctx.data.remove(`searches/${search}/items/${item}.json`);
};

exports.forget = async ({ search }, ctx) => {
  await searchOf(ctx, search);
  await ctx.data.remove(`searches/${search}`);
};

exports.save = async ({ search, item, to }, ctx) => {
  const s = await searchOf(ctx, search);
  idOk(item, 'example');
  const it = await ctx.data.read(`searches/${search}/items/${item}.json`, null);
  if (!it) throw new Error(`No example “${item}” in that search.`);
  const title = String(to || '').trim() || s.ask.split(/[.,;:\n]/)[0].trim().slice(0, 60) || 'Saved';
  const c = slug(title, 40) || 'saved';
  if (!(await ctx.data.read(`library/${c}/collection.json`, null))) await ctx.data.write(`library/${c}/collection.json`, { title, at: Date.now() });
  if (it.image) {
    const bytes = await ctx.data.read(`searches/${search}/images/${it.image}`, null);
    if (bytes) await ctx.data.write(`library/${c}/images/${it.image}`, bytes);
  }
  await ctx.data.write(`library/${c}/items/${it.id}.json`, Object.assign({}, it, { from: search, saved: Date.now() }));
  return { collection: c, title };
};

exports.unsave = async ({ collection, item }, ctx) => {
  idOk(collection, 'collection'); idOk(item, 'example');
  const it = await ctx.data.read(`library/${collection}/items/${item}.json`, null);
  if (!it) throw new Error(`No example “${item}” in that collection.`);
  if (it.image) await ctx.data.remove(`library/${collection}/images/${it.image}`);
  await ctx.data.remove(`library/${collection}/items/${item}.json`);
  if (!(await ctx.data.list(`library/${collection}/items`)).length) await ctx.data.remove(`library/${collection}`);
};

exports.library = async ({ collection }, ctx) => {
  if (collection) {
    idOk(collection, 'collection');
    const c = await ctx.data.read(`library/${collection}/collection.json`, null);
    if (!c) throw new Error(`No collection “${collection}”. pyl inspiration library lists them.`);
    return { id: collection, title: c.title, items: await itemsOf(ctx, `library/${collection}`) };
  }
  const out = [];
  for (const id of await ctx.data.list('library')) {
    const c = await ctx.data.read(`library/${id}/collection.json`, null);
    if (!c) continue;
    out.push({ id, title: c.title, at: c.at || 0, items: await itemsOf(ctx, `library/${id}`) });
  }
  return out.sort((a, b) => b.at - a.at);
};

exports.sources = async ({ kind, all }, ctx) => {
  let list = await sourcesOf(ctx);
  if (kind) { kindOk(kind); list = list.filter((s) => s.kinds.includes(kind)); }
  if (!all) list = list.filter((s) => s.on && !s.new);
  return { kinds: KINDS, sources: list };
};

exports['source-add'] = async (a, ctx) => {
  if (!/^https?:\/\//.test(a.url)) throw new Error('--url is the site’s address (http or https).');
  const kinds = [...new Set(a.kind.map(kindOk))];
  if (a.search && !a.search.includes('{q}')) throw new Error('--search is its search address with {q} where the words go.');
  if (a.via && !['browse', 'signed-in', 'person'].includes(a.via)) throw new Error('--via is browse, signed-in or person.');
  if (a.use && !['reference', 'free', 'mixed'].includes(a.use)) throw new Error('--use is reference, free or mixed.');
  const list = await sourcesOf(ctx);
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } };
  const dup = list.find((s) => host(s.url) === host(a.url) && s.url.replace(/\/+$/, '') === a.url.replace(/\/+$/, ''));
  if (dup) throw new Error(`Already there: ${dup.name} (${dup.id}).`);
  let id = slug(a.name, 30) || slug(host(a.url), 30);
  if (list.some((s) => s.id === id)) id = `${id}-${rnd()}`;
  const s = { id, name: String(a.name).trim(), url: a.url, kinds, search: a.search || '', via: a.via || 'browse', use: a.use || 'reference', limit: 6, on: true, notes: String(a.notes || '').trim(), added: { by: who(ctx), at: Date.now() } };
  if (a.license) s.license = a.license;
  if (ctx.by.agent) s.new = true;
  list.push(s);
  await saveSources(ctx, list);
  return s.new ? `Added ${s.name} (${id}). The person keeps it on the Sources page before searches use it.` : `Added ${s.name} (${id}).`;
};

exports['source-set'] = async ({ id, on, keep }, ctx) => {
  const list = await sourcesOf(ctx);
  const s = list.find((x) => x.id === id);
  if (!s) throw new Error(`No source “${id}”. pyl inspiration sources --all lists them.`);
  if (keep) { if (ctx.by.agent) throw new Error('Only the person keeps a source an agent added.'); delete s.new; }
  if (on !== undefined) s.on = on;
  await saveSources(ctx, list);
  return `${s.name}: ${s.new ? 'waiting for the person to keep it' : s.on ? 'on' : 'off'}.`;
};

exports['source-remove'] = async ({ id }, ctx) => {
  const list = await sourcesOf(ctx);
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) throw new Error(`No source “${id}”.`);
  const [s] = list.splice(i, 1);
  await saveSources(ctx, list);
  return `Removed ${s.name}.`;
};

// What the schemas can't say: names that match ids, pictures that exist.
exports.checkData = async ({ files }) => {
  const bad = [];
  const has = new Set(files);
  for (const f of files) {
    let m = /^(searches|library)\/([^/]+)\/items\/([^/]+)\.json$/.exec(f);
    if (m && !/^[a-z0-9-]{4,40}$/.test(m[3])) bad.push(`data/${f}: an example's file is named for its id (lowercase letters, digits, -).`);
    m = /^(searches|library)\/([^/]+)\/(search|collection)\.json$/.exec(f);
    if (m && !/^[a-z0-9-]{2,60}$/.test(m[2])) bad.push(`data/${f}: the folder's name is its id (lowercase letters, digits, -).`);
  }
  return bad;
};
