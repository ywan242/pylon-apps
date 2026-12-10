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
// The kinds a search looks for. Color, components and design systems are left out for now: no
// source can be searched for them, so results were slow and thin. Examples of them already found
// or saved still show.
const SEARCHED = ['pages', 'sections', 'screens', 'motion', 'moodboard', 'type', 'photos', 'icons', '3d', 'brand'];
const NOT_YET = { color: 'color palettes', components: 'components', systems: 'design systems' };

// The starter list: researched December 2026 (docs/INSPIRATION.md in Pylon's repo). A search
// address with {q} was tried or is the site's own; empty means agents browse the site's lists.
const S = (id, name, url, kinds, search, o) => Object.assign({ id, name, url, kinds, search: search || '', via: 'browse', use: 'reference', limit: 6, on: true, notes: '' }, o || {});
const STARTER = [
  S('awwwards', 'Awwwards', 'https://www.awwwards.com', ['pages', 'motion'], 'https://www.awwwards.com/websites/?text={q}', { next: 'https://www.awwwards.com/websites/?text={q}&page={n}', notes: 'Juried. Each result has a page with a picture and a link to the live site.' }),
  S('recent', 'Recent (formerly Godly)', 'https://recent.design', ['pages', 'motion', 'brand'], '', { notes: 'Curated and fresh; results are short videos. Browse its lists.' }),
  S('siteinspire', 'SiteInspire', 'https://www.siteinspire.com', ['pages'], '', { notes: 'Classic gallery, by style and type.' }),
  S('land-book', 'Land-book', 'https://land-book.com', ['pages', 'sections'], 'https://land-book.com/?search={q}', { notes: 'Landing pages, by category.' }),
  S('lapa', 'Lapa Ninja', 'https://www.lapa.ninja', ['pages', 'sections'], 'https://www.lapa.ninja/search/?q={q}', { notes: 'Landing pages, by category.' }),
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
  S('codrops', 'Codrops', 'https://tympanus.net/codrops/', ['motion'], 'https://tympanus.net/codrops/?s={q}', { next: 'https://tympanus.net/codrops/page/{n}/?s={q}', notes: 'Tutorials and demos of web motion.' }),
  S('codepen', 'CodePen', 'https://codepen.io', ['motion', 'components'], 'https://codepen.io/search/pens?q={q}'),
  S('motion-examples', 'Motion examples', 'https://motion.dev/examples', ['motion']),
  S('lottiefiles', 'LottieFiles', 'https://lottiefiles.com', ['motion'], '', { use: 'mixed', license: 'Lottie Simple License, per file' }),
  S('pinterest', 'Pinterest', 'https://www.pinterest.com', ['moodboard'], 'https://www.pinterest.com/search/pins/?q={q}', { via: 'person', notes: 'Its terms forbid automated visits: the person opens it.' }),
  S('dribbble', 'Dribbble', 'https://dribbble.com', ['moodboard', 'motion'], 'https://dribbble.com/search/{q}', { via: 'person', notes: 'Its terms forbid scraping: the person opens it.' }),
  S('behance', 'Behance', 'https://www.behance.net', ['moodboard', 'brand'], 'https://www.behance.net/search/projects?search={q}', { via: 'person', notes: 'Turns AI agents away: the person opens it.' }),
  S('arena', 'Are.na', 'https://www.are.na', ['moodboard', 'brand', 'screens', 'sections', 'motion'], 'https://www.are.na/search/{q}', { limit: 10, notes: 'People’s saved boards: logos, app screens, sections, animations (GIFs), moods. Names are often file names: judge by the picture.' }),
  S('savee', 'Savee', 'https://savee.com', ['moodboard'], '', { via: 'signed-in', on: false }),
  S('cosmos', 'Cosmos', 'https://www.cosmos.so', ['moodboard'], '', { via: 'signed-in', on: false }),
  S('typewolf', 'Typewolf', 'https://www.typewolf.com', ['type'], '', { notes: 'Font pairings and fonts in use on real sites.' }),
  S('fontsinuse', 'Fonts In Use', 'https://fontsinuse.com', ['type'], 'https://fontsinuse.com/search?terms={q}', { next: 'https://fontsinuse.com/search?terms={q}&page={n}', notes: 'Typefaces in real use: search what it’s for (hotel, menu, wine).' }),
  S('google-fonts', 'Google Fonts', 'https://fonts.google.com', ['type'], 'https://fonts.google.com/?query={q}', { use: 'free', license: 'mostly SIL Open Font License' }),
  S('fontshare', 'Fontshare', 'https://www.fontshare.com', ['type'], '', { use: 'free', license: 'ITF Free Font License' }),
  S('coolors', 'Coolors', 'https://coolors.co/palettes/trending', ['color'], '', { use: 'free' }),
  S('realtime-colors', 'Realtime Colors', 'https://www.realtimecolors.com', ['color'], '', { use: 'free' }),
  S('happy-hues', 'Happy Hues', 'https://www.happyhues.co', ['color'], '', { use: 'free' }),
  S('unsplash', 'Unsplash', 'https://unsplash.com', ['photos'], 'https://unsplash.com/s/photos/{q}', { use: 'free', license: 'Unsplash License' }),
  S('pexels', 'Pexels', 'https://www.pexels.com', ['photos'], 'https://www.pexels.com/search/{q}/', { next: 'https://www.pexels.com/search/{q}/?page={n}', use: 'free', license: 'Pexels License' }),
  S('coverr', 'Coverr', 'https://coverr.co', ['photos'], '', { use: 'free', license: 'Coverr License', notes: 'Stock video.' }),
  S('mixkit', 'Mixkit', 'https://mixkit.co', ['photos'], '', { use: 'free', license: 'Mixkit License', notes: 'Stock video.' }),
  S('svgrepo', 'SVG Repo', 'https://www.svgrepo.com', ['icons'], 'https://www.svgrepo.com/vectors/{q}/', { next: 'https://www.svgrepo.com/vectors/{q}/{n}/', use: 'mixed', license: 'per icon, mostly free', limit: 10, notes: 'Icons from many sets, each with its picture.' }),
  S('lucide', 'Lucide', 'https://lucide.dev', ['icons'], 'https://lucide.dev/icons/?search={q}', { use: 'free', license: 'ISC' }),
  S('phosphor', 'Phosphor', 'https://phosphoricons.com', ['icons'], 'https://phosphoricons.com/?q={q}', { use: 'free', license: 'MIT' }),
  S('heroicons', 'Heroicons', 'https://heroicons.com', ['icons'], '', { use: 'free', license: 'MIT' }),
  S('undraw', 'unDraw', 'https://undraw.co', ['icons'], '', { use: 'free', license: 'unDraw License' }),
  S('poly-haven', 'Poly Haven', 'https://polyhaven.com', ['3d'], '', { use: 'free', license: 'CC0' }),
  S('sketchfab', 'Sketchfab', 'https://sketchfab.com', ['3d'], 'https://sketchfab.com/search?q={q}&type=models', { use: 'mixed', license: 'per model' }),
  S('spline', 'Spline community', 'https://community.spline.design', ['3d'], '', { use: 'mixed' }),
  S('brand-new', 'Brand New', 'https://www.underconsideration.com/brandnew/', ['brand']),
  S('bpando', 'BP&O', 'https://bpando.org', ['brand'], 'https://bpando.org/?s={q}', { next: 'https://bpando.org/page/{n}/?s={q}' }),
  S('logobook', 'Logobook', 'https://www.logobook.com', ['brand']),
  S('designsystems-surf', 'Design Systems Surf', 'https://designsystems.surf', ['systems']),
  S('storybook-showcase', 'Storybook showcase', 'https://storybook.js.org/showcase', ['systems']),
];

const who = (ctx) => (ctx.by.agent ? `${ctx.by.name} · ${ctx.by.agent}` : ctx.by.name);
const slug = (s, n) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, n || 40).replace(/-+$/, '');
const rnd = () => Math.random().toString(36).slice(2, 6);
const kindOk = (k) => {
  if (NOT_YET[k]) throw new Error(`Inspiration doesn’t look for ${NOT_YET[k]} yet. Kinds: ${SEARCHED.join(', ')}.`);
  if (!KINDS[k]) throw new Error(`“${k}” isn’t a kind. Kinds: ${SEARCHED.join(', ')}.`);
  return k;
};
const idOk = (id, what) => { if (!/^[a-z0-9-]{2,60}$/.test(String(id || ''))) throw new Error(`“${id}” isn’t a ${what} id.`); return id; };

async function sourcesOf(ctx) {
  const f = await ctx.data.read('sources.json', null);
  if (!f || !Array.isArray(f.sources)) return STARTER.map((s) => Object.assign({}, s));
  // A starter source that has since got a search address gets it, unless the person set their own.
  for (const x of f.sources) { const st = STARTER.find((y) => y.id === x.id); if (st && st.search && !x.search) x.search = st.search; if (st && st.next && !x.next && x.search === st.search) x.next = st.next; }
  return f.sources;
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
  // An SVG (icons): its size from the viewBox, or width/height.
  const head = String.fromCharCode(...b.subarray(0, 2048));
  if (/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(head)) {
    const v = /viewBox=["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(head);
    return { ext: 'svg', w: v ? Math.round(+v[1]) : 0, h: v ? Math.round(+v[2]) : 0 };
  }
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
     pages (whole sites), sections (heroes, pricing…), screens (app UI), motion, moodboard,
     type, photos (stock photo and video), icons (and illustration), 3d, brand (logos, identity).
     Not color palettes, components or design systems yet.
   A landing page: pages. An app's onboarding: screens. A logo: brand. A loader animation:
   motion. Almost always one kind. Add a second only when the ask names it ("…and a font for
   it", "a hero section"); never add ingredients (type, photos) it didn't ask for.
   What the ask says about mood or behavior ("calm", "scroll story") is what to look for in
   that kind, not another kind. Then:
     pyl inspiration plan --search <search> --kind <kind>
2. Gather: the fast first pass. One command searches every source that's on for the kind, all at
   once, and adds each result with its picture; the person sees them within seconds:
     pyl inspiration gather --search <search> --kind <kind> --words "<word>"
   Words are one or two words, as a gallery would tag what you want. By kind:
     pages, moodboard, photos, 3d: the subject. A craft brewery's site: "brewery". An
       architect's portfolio: "architect". For a product, the subject is what it does, not
       its category: an app that keeps passwords and keys for AI agents → "password manager",
       then "authentication", then "AI agent", never "developer tool", "SaaS" or "app".
     brand: the subject and what it is. A bakery's logo: "bakery logo", then "bakery".
     sections: the part. A SaaS pricing section: "pricing", then "pricing page".
     screens: the subject and the part. A meditation app's onboarding: "meditation onboarding",
       then "meditation app".
     motion: the effect. A loading animation for a music app: "loading animation", then "loader".
       Motion for a product's site: an effect that shows what it does (a lock or key turning,
       a hand-off, data flowing: "lock animation", "key animation"), then "hero animation".
     type: what it's for. A font for a luxury hotel: "hotel", then "luxury".
     icons: the subject. Weather app icons: "weather".
   Never a style word alone ("craft", "clean", "modern"): galleries match those to anything,
   so "craft brewery" finds a notes app called Craft. One idea per gather.
   For sources with no search address (pyl inspiration sources --kind <kind> shows them) you
   may add their list pages that fit: --page <url> (repeat it).
   Don't run helpers side by side and don't open sources one by one before this.
3. Prune, every time, right after each gather: gather lists what it added. Galleries' searches
   are loose, so expect a third or more to be off. Go down that list and drop every one that
   isn't clearly both the subject and the kind: for a yoga studio's logo, keep logos and
   identities for yoga or wellness, drop yoga photos, campaigns and ads; for icons, drop a
   company's logo. For a brewery: keep "Hopewell Brewing", "BERO
   non-alcoholic beer"; drop "Craft" (a notes app), "SYLVAIN Redesign", an agency or a portfolio.
   A name that doesn't say (a bare brand like "DOCK9", a file name like "1586771-800w.jpg"):
   look at its picture (Read it), and drop it unless the picture shows the subject. When in doubt, drop: a few right ones beat many mixed.
   Drop them all in one command: pyl inspiration drop --search <search> --item <id> --item <id> …
4. drop tells you how many of each kind are left. Fewer than 8 left in a kind? Don't stop: gather again with the next word from step 2's list (a close
   kin of the subject: "beer" after "brewery", "bread" after "bakery"), prune again, up to 3
   gathers in all. Still fewer than 8, or a kind gather can't reach (no pictures came back):
   open a few results yourself:
   a. Before each source you open: pyl inspiration look --search <search> --kind <kind> --source <id>
   b. pyl browse "<address>" links or text; open what looks right; judge it against the ask.
   c. Its picture: the source's own image of the work (pyl browse <image address> download
      --from <page> --out <name>), else pyl browse <address> screenshot, cropped to the work.
   d. pyl inspiration add --search <search> --kind <kind> --title "<its name>" --url <its page>
        --source <source id> --why "<one short line on why it fits>" --fit <1-10>
        --image @<file> [--moves] [--use free --license "<license>"]
5. Done, only once each kind has 8 or you've gathered 3 times for it:
     pyl inspiration look --search <search> --kind <kind> --done
   Not in the same command as a drop: read what drop says first.
Be quick: the person is watching. Stop after about 5 minutes in all.

If you were asked for more like one example, or for one kind only, skip the plan and gather for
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
  const progress = await ctx.data.read(`searches/${id}/progress.json`, {});
  return Object.assign({}, s, { items, progress });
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
  const add = kind.map(kindOk);
  if (!add.length) throw new Error('Give at least one --kind.');
  s.kinds = [...new Set([...s.kinds, ...add])]; // planning one kind at a time adds to the others
  await ctx.data.write(`searches/${s.id}/search.json`, s);
  ctx.emit('search.planned', { search: s.id, kinds: s.kinds });
  return `It looks for ${s.kinds.join(', ')}. Now look for each: pyl inspiration sources --kind <kind>.`;
};

// The fast first pass: search every source that's on for a kind at once (and any list pages
// given), and add each result's own picture as it comes in. Seconds, not minutes: the agent
// then only removes the weak ones and looks further where there are too few.
// A gallery's title, as a person would name it: no gallery suffix, no file name.
function cleanTitle(t) {
  let x = String(t || '').replace(/\s+/g, ' ').trim();
  x = x.replace(/\s*[-–|]\s*(landing|template|ecommerce|portfolio|website|web)?\s*design inspiration$/i, '')
    .replace(/\s+(3D Model|SVG File|SVG Vector)$/i, '').replace(/^Free\s+/, '').replace(/\s*\(\d+\s*[×x]\s*\d+\)\s*$/, '');
  if (/\.(gif|jpe?g|png|webp|mp4|mov|svg)(\b|$)/i.test(x) || (/[_]/.test(x) && !/\s/.test(x))) {
    x = x.replace(/\.(gif|jpe?g|png|webp|mp4|mov|svg)\b.*$/i, '').replace(/[-_]?(ezgif\.com|video-to-gif-converter|original|\d{3,4}x(\d{3,4})?|\d+w)\b/gi, ' ')
      .replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (x === x.toUpperCase()) x = x.toLowerCase(); // a file name in capitals
    x = x.charAt(0).toUpperCase() + x.slice(1);
  }
  return x.slice(0, 120) || String(t || '').slice(0, 120);
}
// One of each: "Granola" and "Granola — The AI Notepad for meetings" are the same site.
const nameKey = (t) => 'name:' + cleanTitle(t).toLowerCase().split(/\s+[—–|:]\s+|\s+-\s+/)[0].replace(/[^a-z0-9]+/g, ' ').trim();
const claimed = new Map();
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
// A gallery page's own results: its linked pictures, without home links, ads, the gallery's own
// pages (blog, newsletter, categories) or links off the site.
function galleryCards(pg, src, pageUrl) {
  const root = hostOf(src.url);
  return ((pg && pg.pics && pg.pics.cards) || []).filter((c) => {
    const p = (() => { try { return new URL(c.href); } catch (e) { return null; } })();
    if (!p || p.pathname.replace(/\/+$/, '') === '' || /\/(go|out|ad|ads|sponsor)\b|[?&](utm_|ref=)|sponsor/i.test(c.href)) return false;
    if (/\/(letters?|newsletter|blog|articles?|news|category|categories|tags?|authors?|users?|profile|collections?|jobs|pricing|about|login|signup|submit)(\/|$)/i.test(p.pathname)) return false;
    if (hostOf(c.href) !== root && hostOf(c.href) !== hostOf(pageUrl)) return false;
    return c.title && !/^(lapa ninja|land-?book|awwwards|one page love|siteinspire|webflow|framer)\b/i.test(c.title) && !/try ai|templates?$|sponsored/i.test(c.title);
  });
}
// The addresses and names already in a search (and being added), so nothing comes twice.
async function claimsOf(ctx, s) {
  if (!claimed.has(s.id)) {
    const have = new Set();
    for (const x of await itemsOf(ctx, `searches/${s.id}`)) { have.add(x.url.replace(/\/+$/, '')); have.add(nameKey(x.title)); }
    claimed.set(s.id, have);
  }
  return claimed.get(s.id);
}
const claim = (have, c) => { const k = c.href.replace(/\/+$/, ''), n = nameKey(c.title); if (have.has(k) || have.has(n)) return false; have.add(k); have.add(n); return true; };
// One example in, with its picture (already fetched).
async function addFound(ctx, s, kind, c, src, word, bytes, pic, fit) {
  const title = cleanTitle(c.title);
  const id = `${slug(title, 24) || 'item'}-${rnd()}`;
  const it = { id, kind, title, url: c.href, source: src.id, why: `In ${src.name}’s results${word ? ` for “${word}”` : ''}.`, fit, at: Date.now(), by: who(ctx), image: `${id}.${pic.ext}` };
  if (pic.w && pic.h) { it.w = pic.w; it.h = pic.h; }
  await ctx.data.write(`searches/${s.id}/images/${it.image}`, bytes);
  await ctx.data.write(`searches/${s.id}/items/${id}.json`, it);
  ctx.emit('item.added', { search: s.id, kind, item: id });
  return it;
} // search id → addresses being added, so gathers side by side don't add one twice
exports.gather = async ({ search, kind, words, page }, ctx) => {
  const s = await searchOf(ctx, search);
  kindOk(kind);
  words = String(words || '').trim();
  const pages = (page || []).map(String).filter((u) => /^https?:\/\//.test(u));
  if (!words && !pages.length) throw new Error('Give --words (a few words to search for) or --page <a list page>.');
  if (!s.kinds.includes(kind)) { s.kinds.push(kind); await ctx.data.write(`searches/${s.id}/search.json`, s); }
  const all = await sourcesOf(ctx);
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
  const on = all.filter((x) => x.on && !x.new && (x.via || 'browse') === 'browse' && x.kinds.includes(kind));
  const visits = [];
  for (const x of on) if (x.search && words) visits.push({ src: x, url: x.search.replace('{q}', encodeURIComponent(words)) });
  for (const u of pages) { const x = all.find((y) => host(y.url) === host(u)); visits.push({ src: x || { id: host(u), name: host(u), url: u, limit: 6 }, url: u }); }
  const have = await claimsOf(ctx, s);
  let added = 0, looked = 0;
  const t0 = Date.now();
  const progress = async (src) => {
    const p = await ctx.data.read(`searches/${s.id}/progress.json`, {});
    p[kind] = { at: Date.now(), source: src, done: false };
    await ctx.data.write(`searches/${s.id}/progress.json`, p);
    ctx.emit('search.looking', { search: s.id, kind, source: src, done: false });
  };
  await progress(visits.length > 1 ? `${visits.length} sites` : (visits[0] && visits[0].src.id) || '');
  await Promise.all(visits.map(async (v) => {
    let pg;
    try { pg = await ctx.web.page(v.url); } catch (e) { return; }
    looked++;
    const pick = galleryCards(pg, v.src, v.url).filter((c) => claim(have, c)).slice(0, v.src.limit || 6);
    await Promise.all(pick.map(async (c) => {
      let r;
      try { r = await ctx.web.fetch(c.src, { from: v.url }); } catch (e) { return; }
      if (!r || r.status >= 400 || !r.bytes || !r.bytes.length) return;
      const pic = picture(r.bytes);
      if (!pic) return;
      await addFound(ctx, s, kind, c, v.src, words, r.bytes, pic, 5);
      added++;
    }));
  }));
  const mine = (await itemsOf(ctx, `searches/${s.id}`)).filter((x) => x.kind === kind && x.at >= t0);
  return `Looked at ${looked} of ${visits.length} page${visits.length === 1 ? '' : 's'} and added ${added}:\n` +
    mine.map((x) => `  ${x.id}  ${x.title}  (${x.source})`).join('\n') +
    `\n\nNow drop every one of these that isn't clearly both about “${s.ask}” and ${kind}, in one command: pyl inspiration drop --search ${s.id} --item <id> --item <id> …` +
    `\nThen, if fewer than 8 ${kind} are left, gather again with the next word (up to 3 gathers), or open sources yourself where gather brings back nothing.`;
};

// ---- The search, run by the app: research the words, judge each source's results as they load,
// keep the good ones with their pictures. A model is asked only to choose and judge (ctx.ai).
const GOAL = 12;          // examples a kind aims for before it stops trying new words
const BUDGET = 75000;     // a hunt's time, under the 2 minutes a function may take
const FIT = {
  motion: 'an animation or motion effect that would suit the ask (the effect matters more than the topic)',
  type: 'a typeface, or type in use, that would suit the ask', color: 'a color palette that would suit the ask',
  photos: 'a photo of the ask’s subject', icons: 'an icon for the ask’s subject', moodboard: 'a picture that sets the mood the ask wants',
};
const fitOf = (kind) => FIT[kind] || `a ${KINDS[kind].toLowerCase()} example: clearly both a ${kind} and about the ask’s subject (for a logo: a logo or identity, not a photo or an ad)`;
const searchable = (all, kind) => all.filter((x) => x.on && !x.new && (x.via || 'browse') === 'browse' && x.search && x.kinds.includes(kind));
const stateFile = (s, kind) => `searches/${s.id}/research/${kind}.json`;
async function step(ctx, s, kind, text, done) {
  const p = await ctx.data.read(`searches/${s.id}/progress.json`, {});
  p[kind] = Object.assign({}, p[kind] || {}, { at: Date.now(), source: text, done: !!done });
  await ctx.data.write(`searches/${s.id}/progress.json`, p);
  ctx.emit('search.looking', { search: s.id, kind, source: text, done: !!done });
}
const quote = (ws) => ws.map((w) => `“${w}”`).join(', ');
const pageUrl = (src, word, n) => (n > 1 && src.next ? src.next.replace('{n}', n) : src.search).replace('{q}', encodeURIComponent(word));

// Picks the kinds of example and the first words to try for each.
exports.research = async ({ search }, ctx) => {
  const s = await searchOf(ctx, search);
  const p = await ctx.ai.ask(`Someone wants design examples for: “${s.ask}”
Kinds: ${SEARCHED.join(', ')}. Pick the kind(s) of the thing being made: usually one; a second only if the ask names it
("…and motion", "…and a font"). Never add ingredients it didn't ask for. If it asks only for something not among these
kinds (a color palette, a UI component, a design system), give no kinds.
For each kind, 4 search keywords for design galleries: 1-2 common words, as a gallery would tag its entries, most promising first.
For a product, what it does in everyday words (an app that keeps passwords: "password manager", "authentication"), never its
category ("SaaS", "developer tool") or coined phrases. For motion, the effect ("lock animation", "hero animation"). For brand,
the subject and "logo" ("bakery logo"). For screens, the subject and the part ("fitness onboarding").
JSON: {"kinds":[{"kind":"pages","words":["…","…","…","…"]}]}`, { system: 'You plan a design-inspiration search.', json: true });
  const kinds = (p.kinds || []).filter((k) => SEARCHED.includes(k.kind)).slice(0, 3);
  if (!kinds.length) throw new Error('Inspiration doesn’t look for color palettes, components or design systems yet.');
  s.kinds = [...new Set([...s.kinds, ...kinds.map((k) => k.kind)])];
  await ctx.data.write(`searches/${s.id}/search.json`, s);
  const all = await sourcesOf(ctx);
  for (const k of kinds) {
    await ctx.data.write(stateFile(s, k.kind), { words: (k.words || []).map(String).slice(0, 4), tried: {} });
    await step(ctx, s, k.kind, 'Choosing words', false);
  }
  ctx.emit('search.planned', { search: s.id, kinds: s.kinds });
  return { kinds: kinds.map((k) => ({ kind: k.kind, words: k.words, sources: searchable(all, k.kind).length })) };
};

// Visits pages and judges what each brings, as each loads: titles first (one model call for the
// pages that have come in), then pictures for the ones a title doesn't settle. Good ones are added.
function judging(ctx, s, kind, have, tally) {
  const pending = [], unclear = [];
  let titleBusy = 0, picBusy = 0, added = 0;
  const waiters = new Set();
  const idle = () => !pending.length && !unclear.length && !titleBusy && !picBusy;
  const wake = () => { if (idle()) for (const w of waiters) w(); };
  const fetchPic = async (c, from) => {
    try { const r = await ctx.web.fetch(c.src, { from }); if (!r || r.status >= 400 || !r.bytes || !r.bytes.length) return null; const pic = picture(r.bytes); return pic ? { bytes: r.bytes, pic } : null; } catch (e) { return null; }
  };
  const keep = async (x, got, fit) => {
    const it = await addFound(ctx, s, kind, x.c, x.src, x.word, got.bytes, got.pic, fit);
    added++; tally(x, 1); return it;
  };
  async function titles() {
    if (titleBusy >= 2 || !pending.length) return wake();
    const batch = pending.splice(0, pending.length).slice(0, 60);
    titleBusy++;
    try {
      const sheet = batch.map((x, i) => `${i} [${x.src.name}] ${cleanTitle(x.c.title).slice(0, 90)}`).join('\n');
      const v = await ctx.ai.ask(`Ask: “${s.ask}”. We want ${fitOf(kind)}.
Gallery search results (number, [source], title):
${sheet}
Mark each that fits: "yes" when the title shows it fits, "unclear" when it might but the title doesn't say (a bare brand,
a file name). Leave out the rest.
JSON: {"yes":[numbers],"unclear":[numbers]}`, { system: 'You pick design examples by their titles.', json: true });
      const num = (a) => new Set((a || []).map((n) => parseInt(String(n).replace(/\D/g, ''), 10)).filter((n) => n >= 0 && n < batch.length));
      const yes = num(v.yes), maybe = num(v.unclear);
      await Promise.all(batch.map(async (x, i) => {
        if (yes.has(i)) { const got = await fetchPic(x.c, x.from); if (got) await keep(x, got, 7); else tally(x, 0); }
        else if (maybe.has(i)) { const got = await fetchPic(x.c, x.from); if (got && got.pic.ext !== 'svg') { unclear.push(Object.assign(x, { got })); } else tally(x, 0); }
        else tally(x, 0);
      }));
    } catch (e) { for (const x of batch) tally(x, 0); }
    finally { titleBusy--; }
    pictures(); titles();
  }
  async function pictures() {
    if (picBusy >= 2 || !unclear.length) return wake();
    const batch = unclear.splice(0, 16);
    picBusy++;
    try {
      const v = await ctx.ai.ask(`Ask: “${s.ask}”. We want ${fitOf(kind)}. Above, each candidate's number and title, then its picture.
Keep one only if the picture shows it fits. JSON: {"keep":[numbers]}`,
      { system: 'You pick design examples by their pictures.', json: true, images: batch.map((x, i) => ({ label: `${i}: ${cleanTitle(x.c.title).slice(0, 70)}`, data: x.got.bytes })) });
      const ok = new Set((v.keep || []).map((n) => parseInt(String(n).replace(/\D/g, ''), 10)));
      await Promise.all(batch.map((x, i) => (ok.has(i) ? keep(x, x.got, 5) : tally(x, 0))));
    } catch (e) { for (const x of batch) tally(x, 0); }
    finally { picBusy--; }
    pictures(); wake();
  }
  return {
    // A page came in: its new results go to be judged.
    page(pg, src, word, from, limit) {
      const cards = galleryCards(pg, src, from).filter((c) => claim(have, c)).slice(0, limit);
      for (const c of cards) pending.push({ c, src, word, from });
      titles();
      return cards.length;
    },
    drained: () => (idle() ? Promise.resolve() : new Promise((r) => { waiters.add(r); })),
    get added() { return added; },
  };
}

// One kind's hunt: rounds of words until there are enough, or the time is up.
exports.hunt = async ({ search, kind }, ctx) => {
  const s = await searchOf(ctx, search);
  kindOk(kind);
  const t0 = Date.now();
  const all = await sourcesOf(ctx);
  const srcs = searchable(all, kind);
  if (!srcs.length) { await step(ctx, s, kind, '', false); return { agent: true }; } // nothing searchable: the agent looks
  const st = await ctx.data.read(stateFile(s, kind), { words: [], tried: {} });
  const have = await claimsOf(ctx, s);
  const yields = {}; // word → [kept, judged]
  const tally = (x, ok) => { const y = yields[x.word] = yields[x.word] || [0, 0]; y[0] += ok; y[1]++; const t = st.tried[`${x.src.id}|${x.word}`]; if (t && ok) t.kept = (t.kept || 0) + 1; };
  const J = judging(ctx, s, kind, have, tally);
  const count = async () => (await itemsOf(ctx, `searches/${s.id}`)).filter((x) => x.kind === kind).length;
  let words = st.words.length ? st.words : [s.ask.split(/\s+/).slice(0, 3).join(' ')];
  try {
    for (let round = 0; round < 3 && words.length; round++) {
      await step(ctx, s, kind, `Trying ${quote(words)} on ${srcs.length} site${srcs.length > 1 ? 's' : ''}`);
      const visits = srcs.flatMap((src) => words.filter((w) => !st.tried[`${src.id}|${w}`]).map((w) => ({ src, w })));
      for (const v of visits) st.tried[`${v.src.id}|${v.w}`] = { n: 1, kept: 0 };
      await Promise.all(visits.map(async (v) => {
        const u = pageUrl(v.src, v.w, 1);
        let pg; try { pg = await ctx.web.page(u); } catch (e) { return; }
        J.page(pg, v.src, v.w, u, 12);
      }));
      await step(ctx, s, kind, `Checking what ${quote(words)} found`);
      await J.drained();
      const n = await count();
      if (n >= GOAL || Date.now() - t0 > BUDGET * 0.6 || round === 2) break;
      const tally2 = Object.entries(yields).map(([w, [k, j]]) => `"${w}": ${k} of ${j} fit`).join(', ');
      const nw = await ctx.ai.ask(`Ask: “${s.ask}”. We want ${fitOf(kind)}. Gallery keywords tried so far and how many results fit: ${tally2}.
Suggest 3 other keywords to try (1-2 common words each, as galleries tag entries; build on what worked). JSON: {"words":["…"]}`,
      { system: 'You choose design-gallery search keywords.', json: true }).catch(() => ({ words: [] }));
      words = (nw.words || []).map(String).filter((w) => !st.words.includes(w)).slice(0, 3);
      st.words.push(...words);
    }
  } finally {
    st.yields = Object.assign(st.yields || {}, yields);
    await ctx.data.write(stateFile(s, kind), st);
    await step(ctx, s, kind, '', true);
  }
  return { added: J.added, total: await count(), seconds: Math.round((Date.now() - t0) / 1000) };
};

// More of a kind, for when the person scrolls to the end: the next page of the words that worked
// where a source pages; elsewhere, a word that worked on another source, not yet tried there.
exports.more = async ({ search, kind }, ctx) => {
  const s = await searchOf(ctx, search);
  kindOk(kind);
  const all = await sourcesOf(ctx);
  const srcs = searchable(all, kind);
  const st = await ctx.data.read(stateFile(s, kind), null);
  if (!st || !srcs.length) return { added: 0, more: false };
  const have = await claimsOf(ctx, s);
  const good = (w) => (st.yields && st.yields[w] ? st.yields[w][0] : 0);
  const byYield = [...st.words].sort((a, b) => good(b) - good(a)).filter((w) => good(w) > 0);
  const visits = [];
  for (const src of srcs) {
    const mine = st.words.map((w) => [w, st.tried[`${src.id}|${w}`]]).filter(([, t]) => t && t.kept > 0).sort((a, b) => b[1].kept - a[1].kept);
    if (src.next && mine.length) { const [w, t] = mine[0]; t.n += 1; visits.push({ src, w, n: t.n }); continue; }
    const fresh = byYield.find((w) => !st.tried[`${src.id}|${w}`]);
    if (fresh) { st.tried[`${src.id}|${fresh}`] = { n: 1, kept: 0 }; visits.push({ src, w: fresh, n: 1 }); }
  }
  if (!visits.length) return { added: 0, more: false };
  const yields = {};
  const tally = (x, ok) => { const y = yields[x.word] = yields[x.word] || [0, 0]; y[0] += ok; y[1]++; const t = st.tried[`${x.src.id}|${x.word}`]; if (t && ok) t.kept = (t.kept || 0) + 1; };
  const J = judging(ctx, s, kind, have, tally);
  await step(ctx, s, kind, 'Looking for more');
  let found = 0;
  try {
    await Promise.all(visits.map(async (v) => {
      const u = pageUrl(v.src, v.w, v.n);
      let pg; try { pg = await ctx.web.page(u); } catch (e) { return; }
      found += J.page(pg, v.src, v.w, u, 12);
    }));
    await J.drained();
  } finally {
    for (const [w, [k, j]] of Object.entries(yields)) { const y = (st.yields = st.yields || {})[w] = (st.yields[w] || [0, 0]); y[0] += k; y[1] += j; }
    await ctx.data.write(stateFile(s, kind), st);
    await step(ctx, s, kind, '', true);
  }
  return { added: J.added, more: found > 0 };
};

// Where an agent is looking, for the page's live line: one entry per kind.
exports.look = async ({ search, kind, source, done }, ctx) => {
  const s = await searchOf(ctx, search);
  kindOk(kind);
  const p = await ctx.data.read(`searches/${s.id}/progress.json`, {});
  p[kind] = Object.assign({}, p[kind] || {}, { at: Date.now() }, source ? { source: String(source).trim().slice(0, 60) } : {}, done ? { done: true } : { done: false });
  await ctx.data.write(`searches/${s.id}/progress.json`, p);
  ctx.emit('search.looking', { search: s.id, kind, source: p[kind].source || '', done: !!done });
  return done ? 'Marked done.' : 'OK.';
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
  const ids = [].concat(item || []).map(String);
  if (!ids.length) throw new Error('Give --item <id> (repeat it for several).');
  const gone = [], missing = [];
  for (const id of ids) {
    idOk(id, 'example');
    const it = await ctx.data.read(`searches/${search}/items/${id}.json`, null);
    if (!it) { missing.push(id); continue; }
    if (it.image) await ctx.data.remove(`searches/${search}/images/${it.image}`);
    await ctx.data.remove(`searches/${search}/items/${id}.json`);
    gone.push(id);
  }
  const s = await searchOf(ctx, search);
  const left = await itemsOf(ctx, `searches/${search}`);
  const count = (k) => left.filter((x) => x.kind === k).length;
  const few = s.kinds.filter((k) => count(k) < 8);
  return `Dropped ${gone.length}.` + (missing.length ? ` Not in that search: ${missing.join(', ')}.` : '') +
    `\nLeft: ${s.kinds.map((k) => `${count(k)} ${k}`).join(', ') || left.length}.` +
    (few.length ? `\nFewer than 8 in ${few.join(', ')}: gather again for ${few.length > 1 ? 'each' : 'it'} with the next word (up to 3 gathers a kind), then prune.` : '\nEnough: mark each kind done.');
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
