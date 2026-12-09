// Inspiration's page: the search box, a search's wall of examples, the Library and the Sources.
// It shows what's in data/ (read fresh whenever it changes) and hands the looking to agents:
// one per kind of example, side by side, each told to follow pyl inspiration guide.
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
  check: '<path d="m4 8.5 2.5 2.5L12 5.5"/>',
  search: '<circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3"/>',
  empty: '<rect x="2.5" y="3.5" width="11" height="9" rx="1.5"/><path d="m4.5 10.5 2.5-2.5 2 2 1.5-1.5 1.5 1.5"/>',
};

const KINDS = {
  pages: 'Whole pages', sections: 'Sections', screens: 'App screens', components: 'Components',
  motion: 'Motion', moodboard: 'Moodboards', type: 'Type', color: 'Color', photos: 'Photos',
  icons: 'Icons', '3d': '3D', brand: 'Brand', systems: 'Design systems',
};
// ---- State: what's shown; everything else is read fresh from data/.
const S = { view: 'search', search: null, kind: 'all', col: '', asks: [], mine: new Map(), sources: null, want: '' };
// The kinds offered under the search box; the agent picks for itself when none is chosen.
const PICK = [['', 'Any kind', '<path d="M8 2.5v2M8 11.5v2M2.5 8h2M11.5 8h2M4.1 4.1l1.4 1.4M10.5 10.5l1.4 1.4M4.1 11.9l1.4-1.4M10.5 5.5l1.4-1.4"/>'],
  ['pages', 'Pages', '<rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><path d="M2.5 6h11M6 6v7.5"/>'],
  ['motion', 'Motion', '<circle cx="8" cy="8" r="5.5"/><path d="M7 5.8v4.4L10.3 8z"/>'],
  ['type', 'Type', '<path d="M3.5 4.5v-1h9v1M8 3.5v9M6.5 12.5h3"/>'],
  ['color', 'Color', '<path d="M8 2.5a5.5 5.5 0 1 0 0 11c.8 0 1.2-.6 1-1.3-.3-.9.3-1.7 1.2-1.7h1.3a2 2 0 0 0 2-2A5.8 5.8 0 0 0 8 2.5z"/><circle cx="5.3" cy="7.3" r=".6"/><circle cx="7.5" cy="5.2" r=".6"/><circle cx="10.4" cy="5.8" r=".6"/>'],
  ['screens', 'App screens', '<rect x="4.5" y="1.5" width="7" height="13" rx="1.5"/><path d="M7 12.5h2"/>']];
const short = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };
const DATA_COLORS = ['--c-red', '--c-orange', '--c-yellow', '--c-green', '--c-teal', '--c-blue', '--c-indigo', '--c-purple', '--c-pink', '--c-gray'];
const colorOf = (s) => `var(${DATA_COLORS[[...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % DATA_COLORS.length]})`;

function show(view, o) {
  S.view = view;
  Object.assign(S, o || {});
  for (const b of document.querySelectorAll('.top [data-view]')) { const on = b.dataset.view === view; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); }
  $('#home').hidden = !(view === 'search' && !S.search);
  $('#search').hidden = !(view === 'search' && S.search);
  $('#library').hidden = view !== 'library';
  $('#sources').hidden = view !== 'sources';
  pylon.frame.set({ title: 'Inspiration', meta: view === 'search' ? '' : view === 'library' ? 'Library' : 'Sources' });
  return render();
}
for (const b of document.querySelectorAll('.top [data-view]')) b.addEventListener('click', () => show(b.dataset.view, b.dataset.view === 'search' ? { search: null } : {}));

function render() {
  if (S.view === 'library') return renderLibrary();
  if (S.view === 'sources') return renderSources();
  return S.search ? renderSearch() : renderHome();
}

// ---- Home: the box and recent searches
const askBox = $('#ask');
const syncStart = () => { $('#start').disabled = false; }; // never grayed out: an empty box just takes the focus
askBox.addEventListener('input', syncStart);
askBox.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); start(); } });
$('#start').addEventListener('click', () => start());

const fit = () => { askBox.style.height = 'auto'; askBox.style.height = Math.min(askBox.scrollHeight, 160) + 'px'; };
askBox.addEventListener('input', fit);
askBox.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.isComposing) { e.preventDefault(); start(); } });
$('#wall-all').addEventListener('click', () => show('library', { col: '' }));

async function renderHome() {
  syncStart();
  const srcs = S.sources || (await sourcesList());
  const on = srcs.filter((x) => x.on && !x.new).length;
  $('#lede').textContent = on ? `Agents look across ${on} source${on === 1 ? '' : 's'}` : '';
  $('#kinds').replaceChildren(...PICK.map(([k, label, d]) => h('button', { type: 'button', role: 'radio', 'aria-checked': S.want === k, class: 'chip' + (S.want === k ? ' on' : ''), onclick: () => { S.want = k; renderHome(); } }, svg(d, { size: 14 }), label)));
  // The wall: the Library's newest saves; before any, what searches found; before those, soft blocks.
  const lib = await pylon.call('library', {});
  const list = await pylon.call('searches', {});
  let pics = lib.flatMap((c) => c.items.filter((x) => x.image).map((x) => ({ x, dir: `library/${c.id}` })));
  let from = 'lib';
  if (!pics.length) {
    from = 'found';
    for (const s of list.slice(0, 6)) {
      if (!s.found) continue;
      try { const full = await pylon.call('search', { id: s.id }); pics.push(...full.items.filter((x) => x.image).map((x) => ({ x, dir: `searches/${s.id}` }))); } catch (e) {}
      if (pics.length >= 15) break;
    }
  }
  pics.sort((a, b) => (b.x.saved || b.x.at || 0) - (a.x.saved || a.x.at || 0));
  pics = pics.slice(0, 15);
  $('#wall-h').textContent = !pics.length ? 'Your Library' : from === 'lib' ? 'From your Library' : 'Recently found';
  $('#wall-all').hidden = from !== 'lib' || !pics.length;
  $('#h-wall').classList.toggle('ghost', !pics.length);
  $('#h-wall').replaceChildren(...(pics.length
    ? pics.map(({ x, dir }) => h('a', { class: 'pic', href: x.url, target: '_blank', rel: 'noopener', title: x.title },
      h('img', { src: pylon.data(`${dir}/images/${x.image}`), alt: x.title, loading: 'lazy', width: x.w || null, height: x.h || null, style: x.w && x.h ? `aspect-ratio:${x.w}/${x.h}` : null })))
    : [150, 96, 120, 180, 110, 140, 90, 160, 124, 100].map((ht) => h('div', { class: 'ph', style: `height:${ht}px` }))));
  if (!pics.length) $('#h-wall').append(h('p', { class: 'wall-note', text: 'Examples you save show here.' }));
  $('#recent').hidden = !list.length;
  $('#recent-list').replaceChildren(...list.slice(0, 12).map((s) => h('button', { type: 'button', class: 'ui-row recent', onclick: () => show('search', { search: s.id, kind: 'all' }) },
    svg(ICON.search), h('span', { class: 'ui-name', text: s.ask }), h('span', { class: 'ui-count', text: `${s.found} found · ${ago(s.at)}` }))));
}

// Starts a search: its file, then an agent that picks the kinds of example it needs and looks.
async function start() {
  const ask = askBox.value.trim();
  if (!ask) { askBox.focus(); return; }
  $('#start').disabled = true;
  try {
    const s = await pylon.call('new', { ask });
    await askAgent(s.id, ask, { only: S.want });
    askBox.value = ''; fit(); S.want = '';
    show('search', { search: s.id, kind: 'all' });
  } catch (e) { ui.toast(e.message); syncStart(); }
}
async function askAgent(id, ask, o) {
  o = o || {};
  const text = o.like
    ? `Find more ${KINDS[o.like.kind].toLowerCase()} like “${o.like.title}” (${o.like.url}) for search ${id}. The ask: “${ask}”. Run pyl inspiration guide first and follow it, for that one kind.`
    : o.only ? `Find design examples for search ${id}. The ask: “${ask}”. Run pyl inspiration guide first and follow it, for one kind only: ${o.only} (plan just that kind).`
    : `Find design examples for search ${id}. The ask: “${ask}”. Run pyl inspiration guide first and follow it: pick the kinds of example it needs, then look for each.`;
  const title = o.like ? `More like “${short(o.like.title, 30)}”` : short(ask, 50);
  const r = await pylon.agent.ask(text, { files: [`searches/${id}/`], title });
  S.mine.set(r.id, { search: id });
}

// Whether an agent is still looking for a search.
function busy(id) {
  return S.asks.some((a) => (a.state === 'queued' || a.state === 'working') &&
    ((S.mine.get(a.id) || {}).search === id || (a.files || []).some((f) => f.replace(/\/+$/, '') === `searches/${id}`)));
}

// ---- A search: its wall
let savedIds = new Set();
async function renderSearch() {
  let s;
  try { s = await pylon.call('search', { id: S.search }); } catch (e) { return show('search', { search: null }); }
  if (!S.sources) await sourcesList();
  const lib = await pylon.call('library', {});
  savedIds = new Set(lib.flatMap((c) => c.items.map((x) => x.id)));
  const working = busy(s.id);
  $('#s-title').textContent = s.ask;
  $('#s-title').title = s.ask;
  $('#s-count').textContent = s.items.length ? `${s.items.length} found` : '';
  const counts = {}; for (const x of s.items) counts[x.kind] = (counts[x.kind] || 0) + 1;
  const kinds = [...new Set([...s.kinds, ...Object.keys(counts)])];
  if (S.kind !== 'all' && !kinds.includes(S.kind)) S.kind = 'all';
  $('#s-kinds').replaceChildren(
    h('button', { type: 'button', class: 'chip' + (S.kind === 'all' ? ' on' : ''), onclick: () => { S.kind = 'all'; renderSearch(); } }, 'All', h('span', { class: 'n', text: s.items.length })),
    ...kinds.map((k) => h('button', { type: 'button', class: 'chip' + (S.kind === k ? ' on' : ''), onclick: () => { S.kind = k; renderSearch(); } },
      KINDS[k] || k, h('span', { class: 'n', text: counts[k] || 0 }))));
  $('#s-kinds').hidden = kinds.length < 2;

  const items = s.items.filter((x) => S.kind === 'all' || x.kind === S.kind);
  const wall = $('#s-wall');
  wall.replaceChildren(...items.map((x) => tile(x, `searches/${s.id}`, {
    saved: savedIds.has(x.id),
    onSave: async () => { try { const r = await pylon.call('save', { search: s.id, item: x.id }); ui.toast(`Saved to ${r.title}`, { action: 'Library', run: () => show('library', { col: r.collection }) }); renderSearch(); } catch (e) { ui.toast(e.message); } },
    onMore: async () => { try { await askAgent(s.id, s.ask, { like: x }); renderSearch(); } catch (e) { ui.toast(e.message); } },
  })));
  if (working && items.length < 6) for (let i = 0; i < 6 - items.length; i++) wall.append(h('div', { class: 'skel' }, h('div', { class: 'ui-skeleton', style: `height:${[180, 120, 240, 150, 200, 130][i]}px` })));
  const empty = $('#s-empty');
  empty.replaceChildren();
  if (!items.length && !working) empty.append(h('div', { class: 'ui-empty' }, svg(ICON.empty, { size: 20 }), h('h2', { text: 'Nothing found yet' }), h('p', { text: 'Search again, or try other words.' }),
    h('button', { type: 'button', class: 'ui-button', text: 'Search again', onclick: async () => { await askAgent(s.id, s.ask); renderSearch(); } })));
  // Sources only the person opens (their terms forbid agents): links to their search, with the words.
  const srcs = await sourcesList();
  const words = encodeURIComponent(s.ask.split(/[.,;:\n]/)[0].split(/\s+/).slice(0, 6).join(' '));
  const yours = srcs.filter((x) => x.on && x.via === 'person' && x.search && x.kinds.some((k) => S.kind === 'all' ? s.kinds.includes(k) : k === S.kind));
  const y = $('#s-yourself');
  y.hidden = !yours.length;
  y.replaceChildren('Also look yourself: ', ...yours.flatMap((x, i) => [i ? ' · ' : '', h('a', { href: x.search.replace('{q}', words), target: '_blank', rel: 'noopener', text: x.name })]));
}
$('#back').addEventListener('click', () => show('search', { search: null }));
$('#s-more').addEventListener('click', (e) => ui.menu(e.currentTarget, [
  { label: 'Search again', run: async () => { const s = await pylon.call('search', { id: S.search }); await askAgent(s.id, s.ask); renderSearch(); } },
  'sep',
  { label: 'Delete search', danger: true, run: async () => { if (!(await ui.confirm('Delete this search?', 'What it found goes. Saved examples stay in the Library.', 'Delete'))) return; await pylon.call('forget', { search: S.search }); show('search', { search: null }); } },
]));

// One example: its picture at its own shape; hover for why, Save and More like this.
function tile(x, dir, o) {
  const pic = x.image
    ? h('a', { class: 'pic', href: x.url, target: '_blank', rel: 'noopener', title: x.title },
      h('img', { src: pylon.data(`${dir}/images/${x.image}`), alt: x.title, loading: 'lazy', width: x.w || null, height: x.h || null, style: x.w && x.h ? `aspect-ratio:${x.w}/${x.h}` : null }))
    : h('a', { class: 'pic plain', href: x.url, target: '_blank', rel: 'noopener', text: x.title });
  if (x.moves) pic.append(h('span', { class: 'ui-badge badge-moves', text: 'Moves' }));
  if (o.saved) pic.append(h('span', { class: 'mark', 'aria-label': 'Saved' }, svg(ICON.saved, { size: 12 })));
  const stop = (fn) => (e) => { e.preventDefault(); e.stopPropagation(); fn(e); };
  pic.append(h('div', { class: 'over' },
    h('div', { class: 'tools' },
      o.onMore ? h('button', { type: 'button', class: 'ui-button sm', text: 'More like this', onclick: stop(o.onMore) }) : null,
      o.onSave ? h('button', { type: 'button', class: 'ui-button sm' + (o.saved ? '' : ' primary'), text: o.saved ? 'Saved' : 'Save', disabled: o.saved, onclick: stop(o.onSave) }) : null,
      o.onRemove ? h('button', { type: 'button', class: 'ui-button sm', text: 'Remove', onclick: stop(o.onRemove) }) : null),
    h('div', { class: 'why', text: x.why })));
  return h('div', { class: 'tile' }, pic, h('div', { class: 'meta' },
    h('span', { class: 't', text: x.title }), h('span', { class: 's', text: '· ' + sourceName(x.source) }),
    x.use === 'free' ? h('span', { class: 'ui-badge ok', text: 'Free', title: x.license || 'Free to use' }) : null));
}
const sourceName = (id) => { const s = (S.sources || []).find((x) => x.id === id); return s ? s.name : id; };
async function sourcesList() { const r = await pylon.call('sources', { all: true }); S.sources = r.sources; return r.sources; }

// ---- Library: collections of saved examples
async function renderLibrary() {
  if (!S.sources) await sourcesList();
  const cols = await pylon.call('library', {});
  const total = cols.reduce((n, c) => n + c.items.length, 0);
  if (S.col && !cols.some((c) => c.id === S.col)) S.col = '';
  $('#l-count').textContent = total ? `${total} saved` : '';
  $('#l-cols').replaceChildren(...(cols.length > 1 ? [
    h('button', { type: 'button', class: 'chip' + (!S.col ? ' on' : ''), onclick: () => { S.col = ''; renderLibrary(); } }, 'All', h('span', { class: 'n', text: total })),
    ...cols.map((c) => h('button', { type: 'button', class: 'chip' + (S.col === c.id ? ' on' : ''), onclick: () => { S.col = c.id; renderLibrary(); } }, c.title, h('span', { class: 'n', text: c.items.length }))),
  ] : []));
  const shown = cols.filter((c) => !S.col || c.id === S.col);
  $('#l-wall').replaceChildren(...shown.flatMap((c) => c.items.map((x) => tile(x, `library/${c.id}`, {
    onRemove: async () => { await pylon.call('unsave', { collection: c.id, item: x.id }); renderLibrary(); },
  }))));
  const design = $('#l-design');
  design.hidden = !(S.col || cols.length === 1);
  const one = cols.find((c) => c.id === S.col) || (cols.length === 1 ? cols[0] : null);
  design.onclick = one ? async () => {
    try {
      await pylon.agent.ask(`Start a design from the examples saved in the Library collection “${one.title}”: pyl inspiration library ${one.id} lists them, with their pictures in data/library/${one.id}/images/. Make a new design in Designs (pyl designs help) for what they were found for. Treat them as references: learn from their layout, type, color and motion, and make your own; copy nothing.`, { files: [`library/${one.id}/`], title: `Design from “${short(one.title, 40)}”` });
    } catch (e) { ui.toast(e.message); }
  } : null;
  const empty = $('#l-empty');
  empty.replaceChildren();
  if (!total) empty.append(h('div', { class: 'ui-empty' }, svg(ICON.save, { size: 20 }), h('h2', { text: 'Nothing saved yet' }), h('p', { text: 'Save examples from a search to keep them here.' }),
    h('button', { type: 'button', class: 'ui-button', text: 'Search', onclick: () => show('search', { search: null }) })));
}

// ---- Sources: grouped by what they're for; tap to turn one on or off
const GROUPS = [
  ['Pages and sections', ['pages', 'sections']], ['App screens', ['screens']], ['Motion and components', ['motion', 'components']],
  ['Moodboards', ['moodboard']], ['Type and color', ['type', 'color']], ['Photos, icons and 3D', ['photos', 'icons', '3d']], ['Brand and systems', ['brand', 'systems']],
];
async function renderSources() {
  const list = await sourcesList();
  const kept = list.filter((x) => !x.new);
  $('#o-count').textContent = `${kept.filter((x) => x.on).length} of ${kept.length} on`;
  $('#o-new').replaceChildren(...list.filter((x) => x.new).map((x) => h('div', { class: 'newsrc' },
    h('span', { class: 'ui-badge accent', text: 'New' }),
    h('div', { class: 'txt' }, h('b', { text: x.name + ' ' }), h('span', { text: `· ${x.kinds.map((k) => KINDS[k]).join(', ')}${x.added && x.added.by ? ' · added by ' + x.added.by : ''}` })),
    h('button', { type: 'button', class: 'ui-button sm primary', text: 'Keep', onclick: async () => { await pylon.call('source-set', { id: x.id, keep: true }); renderSources(); } }),
    h('button', { type: 'button', class: 'ui-button sm quiet', text: 'Remove', onclick: async () => { await pylon.call('source-remove', { id: x.id }); renderSources(); } }))));
  $('#o-groups').replaceChildren(...GROUPS.map(([title, ks]) => {
    const here = kept.filter((x) => ks.includes(x.kinds[0]));
    if (!here.length) return null;
    return h('section', { class: 'group' }, h('h2', { text: title }), h('div', { class: 'cards' }, ...here.map(card)));
  }).filter(Boolean));
}
function card(x) {
  const note = !x.on ? 'Off' : x.via === 'person' ? 'You open it' : x.via === 'signed-in' ? 'Needs your account' : x.use === 'free' ? 'Free to use' : 'Looks only';
  const el = h('button', { type: 'button', class: 'src' + (x.on ? '' : ' off'), 'aria-pressed': x.on, title: x.notes || x.url,
    onclick: async () => { await pylon.call('source-set', { id: x.id, on: !x.on }); renderSources(); } },
  h('span', { class: 'tile-l', style: `background:${colorOf(x.id)}`, text: x.name[0] }),
  h('span', { class: 'txt' }, h('b', { text: x.name }), h('span', { class: x.on && x.via === 'person' ? 'you' : '', text: note })),
  h('span', { class: 'check' }, svg(ICON.check, { size: 12 })));
  el.addEventListener('contextmenu', (e) => { e.preventDefault(); ui.menu({ x: e.clientX, y: e.clientY }, [
    { label: 'Open site', run: () => window.open(x.url, '_blank', 'noopener') },
    'sep',
    { label: 'Remove', danger: true, run: async () => { await pylon.call('source-remove', { id: x.id }); renderSources(); } },
  ]); });
  return el;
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
  } catch (err) { ui.toast(err.message); }
});

// ---- Kept fresh: agents add examples while the page is open.
let again = 0;
const later = () => { clearTimeout(again); again = setTimeout(render, 150); };
pylon.on('data.changed', later);
pylon.on('item.added', (e) => { if (S.view === 'search' && S.search === e.search) later(); });
pylon.on('asks', ({ list }) => { S.asks = list; if (S.view === 'search' && S.search) later(); });
pylon.on('open', ({ item }) => { if (item) show('search', { search: item }); });
S.asks = pylon.agent.asks();
show('search');
