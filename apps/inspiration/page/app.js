// Inspiration's page: one search bar, and under it the wall of what you've saved, a search's
// results, Saved or Sources. It shows what's in data/ (read fresh whenever it changes) and hands
// the looking to agents, each told to follow pyl inspiration guide. While they look, the bar runs a
// line, each kind's tab says which site it's on, and pictures fade in as they're added.
const $ = (s) => document.querySelector(s);
const h = (tag, attrs, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k);
  return e;
};
const svg = (d, o) => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 16 16" width="${(o && o.size) || 16}" height="${(o && o.size) || 16}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`; return t.content.firstChild; };
const ICON = {
  save: '<path d="M4.5 2.5h7v11L8 11l-3.5 2.5z"/>',
  saved: '<path d="M4.5 2.5h7v11L8 11l-3.5 2.5z" fill="currentColor"/>',
  more: '<rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="9" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="2.5" y="9" width="4.5" height="4.5" rx="1"/><path d="M11.25 9.25v4M9.25 11.25h4"/>',
  remove: '<path d="m4.5 4.5 7 7M11.5 4.5l-7 7"/>',
  check: '<path d="m4 8.5 2.5 2.5L12 5.5"/>',
  clock: '<circle cx="8" cy="8" r="5.5"/><path d="M8 5v3l2 1.5"/>',
};
const KINDS = {
  pages: 'Pages', sections: 'Sections', screens: 'App screens', components: 'Components',
  motion: 'Motion', moodboard: 'Moodboards', type: 'Type', color: 'Color', photos: 'Photos',
  icons: 'Icons', '3d': '3D', brand: 'Brand', systems: 'Design systems',
};
const short = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

// ---- State: what's shown; everything else is read fresh from data/.
const S = { view: 'home', search: null, kind: 'all', col: '', asks: [], mine: new Map(), sources: null, list: [], running: new Map(), spent: new Set() };
const seen = new Map(); // search id → ids of examples already shown, so only new ones fade in

function show(view, o) {
  Object.assign(S, { view }, o || {});
  for (const id of ['home', 'results', 'saved', 'sources']) $('#' + id).hidden = id !== view;
  for (const b of document.querySelectorAll('.nav [data-view]')) b.classList.toggle('on', b.dataset.view === view);
  $('#home-btn').hidden = view === 'home';
  pylon.frame.set({ title: 'Inspiration', meta: view === 'saved' ? 'Saved' : view === 'sources' ? 'Sources' : '' });
  if (view !== 'results') { q.value = ''; syncClear(); }
  closeRecents();
  scrollTo(0, 0);
  return render();
}
function render() {
  if (S.view === 'results') return renderResults();
  if (S.view === 'saved') return renderSaved();
  if (S.view === 'sources') return renderSources();
  return renderHome();
}
for (const b of document.querySelectorAll('.nav [data-view]')) b.addEventListener('click', () => show(S.view === b.dataset.view ? 'home' : b.dataset.view));
$('#home-btn').addEventListener('click', () => show('home'));

// ---- The bar: type and press Enter; recent searches drop down while it has the focus
const q = $('#q');
const syncClear = () => { $('#q-clear').hidden = !q.value; };
$('#q-clear').addEventListener('click', () => { q.value = ''; syncClear(); q.focus(); openRecents(); });
let pick = -1;
function openRecents() {
  const words = q.value.trim().toLowerCase();
  const list = S.list.filter((s) => !words || s.ask.toLowerCase().includes(words)).filter((s) => s.id !== S.search || S.view !== 'results').slice(0, 6);
  const box = $('#recents');
  if (!list.length || document.activeElement !== q) return closeRecents();
  if (pick >= list.length) pick = list.length - 1;
  box.replaceChildren(...list.map((s, i) => h('button', { type: 'button', class: 'rec' + (i === pick ? ' on' : ''), role: 'option', 'data-id': s.id,
    onmousedown: (e) => e.preventDefault(), onclick: () => { q.blur(); openSearch(s.id); } },
  svg(ICON.clock, { size: 14 }), h('span', { class: 't', text: s.ask }), s.found ? h('span', { class: 'n', text: s.found }) : null)));
  box.hidden = false;
}
function closeRecents() { $('#recents').hidden = true; pick = -1; }
q.addEventListener('focus', () => { q.select(); openRecents(); });
q.addEventListener('blur', () => setTimeout(closeRecents, 100));
q.addEventListener('input', () => { pick = -1; syncClear(); openRecents(); });
q.addEventListener('keydown', (e) => {
  const opts = [...$('#recents').querySelectorAll('.rec')];
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!opts.length) return;
    e.preventDefault();
    pick = e.key === 'ArrowDown' ? (pick + 1) % opts.length : (pick <= 0 ? opts.length : pick) - 1;
    opts.forEach((o, i) => o.classList.toggle('on', i === pick));
  } else if (e.key === 'Escape') { closeRecents(); q.blur(); }
});
$('#q-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const opts = [...$('#recents').querySelectorAll('.rec')];
  if (pick >= 0 && opts[pick]) { q.blur(); return openSearch(opts[pick].dataset.id); }
  start();
});
async function loadList() { S.list = await pylon.call('searches', {}); return S.list; }

// Starts a search: its file, then the app's own search (run).
async function start() {
  const ask = q.value.trim();
  if (!ask) return;
  const cur = S.view === 'results' && S.list.find((s) => s.id === S.search);
  if (cur && cur.ask === ask) { q.blur(); return; }
  try {
    const s = await pylon.call('new', { ask });
    q.blur();
    await loadList();
    run(s.id, ask);
    openSearch(s.id);
  } catch (e) { ui.toast(e.message); }
}
// The search: choose the kinds and first words, then each kind's hunt at once (words tried on
// every source, results judged as each page loads). A kind no source can search goes to an agent.
async function run(id, ask) {
  const kinds = new Set();
  S.running.set(id, kinds);
  for (const k of [...S.spent]) if (k.startsWith(id + '|')) S.spent.delete(k);
  kinds.add('');
  later();
  try {
    let r;
    try { r = await pylon.call('research', { search: id }); }
    catch (e) { console.warn('research:', e.message); kinds.delete(''); S.running.delete(id); return askAgent(id, ask); }
    kinds.delete('');
    for (const k of r.kinds) kinds.add(k.kind);
    later();
    await Promise.all(r.kinds.map(async ({ kind }) => {
      try {
        const h = await pylon.call('hunt', { search: id, kind });
        if (h && h.agent) await askAgent(id, ask, { kind });
      } catch (e) { ui.toast(e.message); }
      kinds.delete(kind);
      later();
    }));
  } finally { S.running.delete(id); later(); }
}
// More when the end of the wall comes into view: the next results for the kind showing (or each).
let moreBusy = false;
async function more() {
  const id = S.search;
  if (moreBusy || S.view !== 'results' || !id || busy(id)) return;
  let kinds;
  try { kinds = (await pylon.call('search', { id })).kinds; } catch (e) { return; }
  kinds = (S.kind === 'all' ? kinds : [S.kind]).filter((k) => !S.spent.has(`${id}|${k}`));
  if (!kinds.length) return;
  moreBusy = true;
  S.running.set(id, new Set(kinds));
  later();
  try {
    await Promise.all(kinds.map(async (kind) => {
      try { const r = await pylon.call('more', { search: id, kind }); if (!r.more) S.spent.add(`${id}|${kind}`); } catch (e) { S.spent.add(`${id}|${kind}`); }
    }));
  } finally { moreBusy = false; S.running.delete(id); later(); }
}
new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) more(); }, { rootMargin: '600px' }).observe($('#r-end'));
async function askAgent(id, ask, o) {
  o = o || {};
  const text = o.kind
    ? `Find ${KINDS[o.kind].toLowerCase()} for search ${id}. The ask: “${ask}”. Run pyl inspiration guide first and follow it, for that one kind.`
    : o.like
    ? `Find more ${KINDS[o.like.kind].toLowerCase()} like “${o.like.title}” (${o.like.url}) for search ${id}. The ask: “${ask}”. Run pyl inspiration guide first and follow it, for that one kind.`
    : `Find design examples for search ${id}. The ask: “${ask}”. Run pyl inspiration guide first and follow it: pick the kind of example it needs, then look.`;
  const title = o.like ? `More like “${short(o.like.title, 30)}”` : short(ask, 50);
  const r = await pylon.agent.ask(text, { files: [`searches/${id}/`], title, fast: true }); // a quick job the person watches: a small, fast model
  S.mine.set(r.id, { search: id });
}
function openSearch(id) {
  const s = S.list.find((x) => x.id === id);
  q.value = s ? s.ask : '';
  syncClear();
  Object.assign(S, { view: 'results', search: id, kind: 'all' });
  for (const v of ['home', 'results', 'saved', 'sources']) $('#' + v).hidden = v !== 'results';
  for (const b of document.querySelectorAll('.nav [data-view]')) b.classList.remove('on');
  $('#home-btn').hidden = false;
  pylon.frame.set({ title: 'Inspiration', meta: '' });
  scrollTo(0, 0);
  return renderResults();
}

// Whether an agent is still looking for a search.
function busy(id) {
  return S.running.has(id) || S.asks.some((a) => (a.state === 'queued' || a.state === 'working') &&
    ((S.mine.get(a.id) || {}).search === id || (a.files || []).some((f) => f.replace(/\/+$/, '') === `searches/${id}`)));
}
let lastDone = false; // the open search's kinds are all done: the bar's line stops though the agent may still be wrapping up
const syncBusy = () => $('#q-form').classList.toggle('busy', S.view === 'results' && !!S.search && busy(S.search) && !lastDone);

// ---- Home: your saved examples, newest first; before any, what searches found; before those, nothing
async function renderHome() {
  await loadList();
  const lib = await pylon.call('library', {});
  let pics = lib.flatMap((c) => c.items.filter((x) => x.image).map((x) => ({ x, dir: `library/${c.id}`, saved: true })));
  if (!pics.length) {
    for (const s of S.list.slice(0, 6)) {
      if (!s.found) continue;
      try { const full = await pylon.call('search', { id: s.id }); pics.push(...full.items.filter((x) => x.image).map((x) => ({ x, dir: `searches/${s.id}`, search: s }))); } catch (e) {}
      if (pics.length >= 40) break;
    }
  }
  pics.sort((a, b) => (b.x.saved || b.x.at || 0) - (a.x.saved || a.x.at || 0));
  $('#h-wall').replaceChildren(...pics.slice(0, 60).map(({ x, dir, saved, search }) => tile(x, dir, {
    saved,
    onSave: search ? () => saveOne(search.id, x) : null,
  })));
  syncBusy();
}

// ---- A search's results
let savedIds = new Set();
async function renderResults() {
  let s;
  try { s = await pylon.call('search', { id: S.search }); } catch (e) { return show('home'); }
  if (!S.sources) await sourcesList();
  const lib = await pylon.call('library', {});
  savedIds = new Set(lib.flatMap((c) => c.items.map((x) => x.id)));
  const working = busy(s.id);
  syncBusy();
  const counts = {}; for (const x of s.items) counts[x.kind] = (counts[x.kind] || 0) + 1;
  const kinds = [...new Set([...s.kinds, ...Object.keys(counts)])];
  if (S.kind !== 'all' && !kinds.includes(S.kind)) S.kind = 'all';
  const prog = s.progress || {};
  lastDone = kinds.length > 0 && kinds.every((k) => prog[k] && prog[k].done);
  syncBusy();
  const tab = (k, label, n) => {
    const p = k === 'all' ? null : prog[k];
    const live = working && k !== 'all' && !(p && p.done);
    return h('button', { type: 'button', role: 'tab', 'aria-selected': S.kind === k, class: S.kind === k ? 'on' : '', onclick: () => { S.kind = k; renderResults(); } },
      live ? h('span', { class: 'live', 'aria-label': 'Looking' }) : k !== 'all' && (p && p.done || !working) ? h('span', { class: 'tick' }, svg(ICON.check, { size: 12 })) : null,
      label, h('span', { class: 'n', text: n }),
      live && p && p.source ? h('span', { class: 'at', text: sourceName(p.source), title: sourceName(p.source) }) : null);
  };
  $('#r-tabs').replaceChildren(...[tab('all', 'All', s.items.length), ...kinds.map((k) => tab(k, KINDS[k] || k, counts[k] || 0)),
    working && !kinds.length ? h('span', { class: 'at plan' }, h('span', { class: 'live' }), ' Choosing where to look') : null].filter(Boolean));

  const items = s.items.filter((x) => S.kind === 'all' || x.kind === S.kind);
  const known = seen.get(s.id);
  const wall = $('#r-wall');
  wall.replaceChildren(...items.map((x) => {
    const t = tile(x, `searches/${s.id}`, {
      saved: savedIds.has(x.id),
      onSave: () => saveOne(s.id, x),
      onMore: async () => { try { await askAgent(s.id, s.ask, { like: x }); renderResults(); } catch (e) { ui.toast(e.message); } },
    });
    if (known && !known.has(x.id)) t.classList.add('new');
    return t;
  }));
  seen.set(s.id, new Set(s.items.map((x) => x.id)));
  // Placeholders while a kind is still being looked for (or none is chosen yet).
  const looking = working && (!kinds.length || kinds.some((k) => !(prog[k] && prog[k].done)));
  if (looking) {
    const n = Math.max(4, 10 - items.length);
    for (let i = 0; i < n; i++) wall.append(h('div', { class: 'ph', style: `height:${[220, 150, 280, 180, 240, 160, 200, 260, 170, 230][(items.length + i) % 10]}px` }));
  }
  const empty = $('#r-empty');
  empty.replaceChildren();
  if (!items.length && !working) empty.append(h('div', { class: 'ui-empty' }, h('h2', { text: 'Nothing found' }),
    h('button', { type: 'button', class: 'ui-button', text: 'Search again', onclick: () => run(s.id, s.ask) })));
  // Sources only the person opens (their terms forbid agents): links to their search, with the words.
  const words = encodeURIComponent(s.ask.split(/[.,;:\n]/)[0].split(/\s+/).slice(0, 6).join(' '));
  const yours = (S.sources || []).filter((x) => x.on && x.via === 'person' && x.search && x.kinds.some((k) => S.kind === 'all' ? s.kinds.includes(k) : k === S.kind));
  const y = $('#r-yourself');
  y.hidden = !yours.length || working;
  y.replaceChildren('Also on ', ...yours.flatMap((x, i) => [i ? ' · ' : '', h('a', { href: x.search.replace('{q}', words), target: '_blank', rel: 'noopener', text: x.name })]));
}
async function saveOne(search, x) {
  try {
    const r = await pylon.call('save', { search, item: x.id });
    ui.toast(`Saved to ${r.title}`, { action: 'View', run: () => show('saved', { col: r.collection }) });
    render();
  } catch (e) { ui.toast(e.message); }
}
$('#r-more').addEventListener('click', (e) => ui.menu(e.currentTarget, [
  { label: 'Search again', run: async () => { const s = await pylon.call('search', { id: S.search }); run(s.id, s.ask); } },
  'sep',
  { label: 'Delete search', danger: true, run: async () => { if (!(await ui.confirm('Delete this search?', 'Saved examples stay.', 'Delete'))) return; await pylon.call('forget', { search: S.search }); show('home'); } },
]));

// One example: its picture at its own shape. Hover: Save and More like this; its source.
function tile(x, dir, o) {
  const pic = x.image
    ? h('a', { class: 'pic', href: x.url, target: '_blank', rel: 'noopener', title: x.title },
      h('img', { src: pylon.data(`${dir}/images/${x.image}`), alt: x.title, loading: 'lazy', width: x.w || null, height: x.h || null, style: x.w && x.h ? `aspect-ratio:${x.w}/${x.h}` : null }))
    : h('a', { class: 'pic plain', href: x.url, target: '_blank', rel: 'noopener', text: x.title });
  if (x.moves) pic.append(h('span', { class: 'ui-badge moves', text: 'Moves' }));
  const stop = (fn) => (e) => { e.preventDefault(); e.stopPropagation(); fn(e); };
  pic.append(h('div', { class: 'over' },
    h('div', { class: 'tools' },
      o.onMore ? h('button', { type: 'button', class: 'round', 'aria-label': 'More like this', title: 'More like this', onclick: stop(o.onMore) }, svg(ICON.more, { size: 14 })) : null,
      o.onSave || o.saved ? h('button', { type: 'button', class: 'round' + (o.saved ? ' on' : ''), 'aria-label': o.saved ? 'Saved' : 'Save', title: o.saved ? 'Saved' : 'Save', disabled: o.saved, onclick: o.saved ? stop(() => {}) : stop(o.onSave) }, svg(o.saved ? ICON.saved : ICON.save, { size: 14 })) : null,
      o.onRemove ? h('button', { type: 'button', class: 'round', 'aria-label': 'Remove', title: 'Remove', onclick: stop(o.onRemove) }, svg(ICON.remove, { size: 14 })) : null),
    h('div', { class: 'from', text: sourceName(x.source) })));
  return h('div', { class: 'tile' }, pic);
}
const sourceName = (id) => { const s = (S.sources || []).find((x) => x.id === id); return s ? s.name : id; };
async function sourcesList() { const r = await pylon.call('sources', { all: true }); S.sources = r.sources; return r.sources; }

// ---- Saved: collections as tabs over one wall
async function renderSaved() {
  if (!S.sources) await sourcesList();
  const cols = await pylon.call('library', {});
  const total = cols.reduce((n, c) => n + c.items.length, 0);
  if (S.col && !cols.some((c) => c.id === S.col)) S.col = '';
  const tab = (id, label, n) => h('button', { type: 'button', role: 'tab', 'aria-selected': S.col === id, class: S.col === id ? 'on' : '', onclick: () => { S.col = id; renderSaved(); } }, label, h('span', { class: 'n', text: n }));
  $('#s-tabs').replaceChildren(...(total ? [tab('', 'All', total), ...cols.map((c) => tab(c.id, c.title, c.items.length))] : []));
  const shown = cols.filter((c) => !S.col || c.id === S.col);
  $('#s-wall').replaceChildren(...shown.flatMap((c) => c.items.slice().sort((a, b) => (b.saved || 0) - (a.saved || 0)).map((x) => tile(x, `library/${c.id}`, {
    onRemove: async () => { await pylon.call('unsave', { collection: c.id, item: x.id }); renderSaved(); },
  }))));
  const one = cols.find((c) => c.id === S.col) || (cols.length === 1 ? cols[0] : null);
  const design = $('#s-design');
  design.hidden = !one;
  design.onclick = one ? async () => {
    try {
      await pylon.agent.ask(`Start a design from the examples saved in the Library collection “${one.title}”: pyl inspiration library ${one.id} lists them, with their pictures in data/library/${one.id}/images/. Make a new design in Designs (pyl designs help) for what they were found for. Treat them as references: learn from their layout, type, color and motion, and make your own; copy nothing.`, { files: [`library/${one.id}/`], title: `Design from “${short(one.title, 40)}”` });
    } catch (e) { ui.toast(e.message); }
  } : null;
  const empty = $('#s-empty');
  empty.replaceChildren();
  if (!total) empty.append(h('div', { class: 'ui-empty' }, svg(ICON.save, { size: 20 }), h('h2', { text: 'Nothing saved' })));
}

// ---- Sources: grouped by what they're for; a switch each
const GROUPS = [
  ['Pages and sections', ['pages', 'sections']], ['App screens', ['screens']], ['Motion and components', ['motion', 'components']],
  ['Moodboards', ['moodboard']], ['Type and color', ['type', 'color']], ['Photos, icons and 3D', ['photos', 'icons', '3d']], ['Brand and systems', ['brand', 'systems']],
];
async function renderSources() {
  const list = await sourcesList();
  const kept = list.filter((x) => !x.new);
  $('#o-new').replaceChildren(...list.filter((x) => x.new).map((x) => h('div', { class: 'newsrc' },
    h('div', { class: 'nm' }, h('b', { text: x.name })),
    h('button', { type: 'button', class: 'ui-button sm primary', text: 'Keep', onclick: async () => { await pylon.call('source-set', { id: x.id, keep: true }); renderSources(); } }),
    h('button', { type: 'button', class: 'ui-button sm quiet', text: 'Remove', onclick: async () => { await pylon.call('source-remove', { id: x.id }); renderSources(); } }))));
  $('#o-groups').replaceChildren(...GROUPS.map(([title, ks]) => {
    const here = kept.filter((x) => ks.includes(x.kinds[0]));
    if (!here.length) return null;
    return h('section', { class: 'group' }, h('h2', { text: title }), h('div', { class: 'ui-rows' }, ...here.map(row)));
  }).filter(Boolean));
}
function row(x) {
  const note = x.via === 'person' ? 'You open it' : x.via === 'signed-in' ? 'Needs your account' : '';
  return h('div', { class: 'srow' + (x.on ? '' : ' off') },
    h('div', { class: 'nm' }, h('b', { text: x.name }), note ? h('span', { text: note }) : null),
    h('button', { type: 'button', class: 'ui-button quiet sm', text: 'Open', onclick: () => window.open(x.url, '_blank', 'noopener') }),
    h('button', { type: 'button', class: 'ui-button quiet sm', text: 'Remove', onclick: async () => { await pylon.call('source-remove', { id: x.id }); renderSources(); } }),
    h('button', { type: 'button', role: 'switch', class: 'ui-switch', 'aria-checked': String(!!x.on), 'aria-label': x.name,
      onclick: async () => { await pylon.call('source-set', { id: x.id, on: !x.on }); renderSources(); } }));
}
// Adding one: an agent looks at the site and fills in the rest (its kinds, search address, terms).
$('#o-add').addEventListener('submit', async (e) => {
  e.preventDefault();
  let url = $('#o-url').value.trim();
  if (!url) return;
  if (!/^https?:\/\//.test(url)) url = 'https://' + url;
  try {
    await pylon.agent.ask(`Add ${url} to Inspiration's sources. Open it (pyl browse), and work out what kinds of design examples it has, its search address ({q} for the words; try one search), whether its examples are references or free to use (and the license), and whether its terms allow automated visits (if not, --via person). Then: pyl inspiration source-add --url … --name … --kind … [--search …] [--use …] [--license …] [--via …] --notes "<one line on what it's good for>". Its kinds: ${Object.keys(KINDS).join(', ')}.`, { files: ['sources.json'], title: `Add ${short(url.replace(/^https?:\/\/(www\.)?/, ''), 40)}` });
    $('#o-url').value = '';
    ui.toast('Adding it');
  } catch (err) { ui.toast(err.message); }
});

// ---- Kept fresh: agents add examples and move between sites while the page is open.
let again = 0;
const later = () => { clearTimeout(again); again = setTimeout(render, 150); };
pylon.on('data.changed', later);
pylon.on('item.added', (e) => { if (S.view === 'results' && S.search === e.search) later(); });
pylon.on('search.looking', (e) => { if (S.view === 'results' && S.search === e.search) later(); });
pylon.on('search.planned', (e) => { if (S.view === 'results' && S.search === e.search) later(); });
pylon.on('asks', ({ list }) => { S.asks = list; syncBusy(); if (S.view === 'results') later(); });
pylon.on('open', ({ item }) => { if (item) loadList().then(() => openSearch(item)); });
S.asks = pylon.agent.asks();
show('home');
