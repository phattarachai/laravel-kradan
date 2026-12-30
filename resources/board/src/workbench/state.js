/*
 * The workbench's review state in localStorage, read and written in the shape the old workbench kept
 * (`wb:<page path>:<data-dp title>`), so the answers carry over and the old index.html can still read them:
 *
 *   { picks: {n: [keys]}, notes: {n: text}, pins: [{type: 'pin'|'box', step: n, key, dev, crop, src, x, y, w?, h?,
 *     texts?, text, id, no, note}], edits: [{step: n, key, dev, crop, src, id, from, to}], seen: {n: true}, overall,
 *     tweaks: {n: {'*': {key: value}, <option>: {key: value}}},
 *     styles: [{step: n, key, dev, crop, src, id, at, sel, text, props?, move?}] }
 *   a comment or a pin may carry files: [{name, type, size, url, path}] (path: attachments/<name>, next to the page)
 *
 * Version 2 adds `comments` (every free comment, so a step can hold more than one) and keeps `notes` as their
 * joined text. Steps are numbered from 1, as before; the board's step keys map to them through the round's steps.
 * Everything here is pure, so node tests it without a browser.
 */
import { cleanTweaks, tweakLines } from '../board/tweaks.js';
import { cleanStyle } from '../board/styles.js';

export const ME = { id: 'me', name: 'คุณ', avatar: null };

export function emptyState() {
  return { v: 2, picks: {}, notes: {}, pins: [], edits: [], seen: {}, overall: '', comments: [], tweaks: {}, styles: [] };
}

/* an old (v1) state becomes v2: each step's note is its first comment */
export function upgrade(raw) {
  const s = { ...emptyState(), ...(raw || {}) };
  s.pins = Array.isArray(s.pins) ? s.pins : [];
  s.edits = Array.isArray(s.edits) ? s.edits : [];
  s.styles = Array.isArray(s.styles) ? s.styles : [];
  s.seen = s.seen || {};
  s.picks = s.picks || {};
  s.notes = s.notes || {};
  s.tweaks = s.tweaks && typeof s.tweaks === 'object' && !Array.isArray(s.tweaks) ? s.tweaks : {};
  if (raw?.v !== 2) {
    s.comments = Object.entries(s.notes).filter(([, body]) => String(body || '').trim())
      .map(([n, body]) => ({ id: +n, step: +n, body: String(body).trim(), at: raw?.savedAt || '' }));
    s.v = 2;
  }
  s.comments = Array.isArray(s.comments) ? s.comments : [];
  return s;
}

/* notes stay the joined comments of a step, for review.json and the old workbench */
export function syncNotes(s) {
  const notes = {};
  s.comments.filter(c => !c.parent && !c.item && c.body).forEach(c => { notes[c.step] = notes[c.step] ? `${notes[c.step]}\n\n${c.body}` : c.body; });
  s.notes = notes;
  return s;
}

const picksOf = (s, n) => { const v = s.picks[n]; return Array.isArray(v) ? v : v ? [v] : []; };
const tweaksOf = (s, n) => { const v = s.tweaks?.[n]; return v && typeof v === 'object' && Object.keys(v).length ? v : null; };
const optionKeys = st => (st?.options || []).map(o => o.key);
const iso = ms => (ms > 1e11 ? new Date(ms).toISOString() : '');

/*
 * Frame sources: the old state kept a frame's absolute URL (or `crop:<step index>:<option>`); the board keeps the
 * block's data-src as written (or "crop"). `ctx.abs(raw)` resolves a data-src against the page.
 */
export function createMapper(steps, abs) {
  const keyOf = n => steps[n - 1]?.key;
  const stepOf = n => steps[n - 1];
  const nOf = key => steps.findIndex(s => s.key === key) + 1;
  const raws = new Map();
  steps.forEach(s => [s, ...(s.options || [])].forEach(o => (o.frames || []).forEach(f => { if (f.src) { raws.set(abs(f.src), f.src); } })));
  const rawOf = src => (src?.startsWith('crop:') ? 'crop' : raws.get(src) ?? src);
  const absOf = (src, n, option) => (src === 'crop' ? `crop:${n - 1}:${option || ''}` : abs(src));
  const pinOf = p => ({
    option: p.key || null, device: p.dev, src: p.crop ? 'crop' : rawOf(p.src), x: Math.round(+p.x || 0), y: Math.round(+p.y || 0),
    text: p.text || '', box: p.type === 'box' ? { w: Math.round(+p.w || 0), h: Math.round(+p.h || 0), texts: p.texts || [] } : null,
  });
  return { keyOf, nOf, rawOf, absOf, pinOf, stepOf };
}

/* the files a comment carries, in the shape kept */
const cleanFiles = list => (Array.isArray(list) ? list : []).filter(f => f?.url).map(f => ({ name: String(f.name || 'file'), type: f.type || '', size: +f.size || 0, url: f.url, path: f.path || '' }));
const withFiles = x => (x.files?.length ? { files: x.files } : {});

/* the board's picks and comments for one round's state */
export function toPayload(s, map, me = ME) {
  const picks = [];
  Object.keys({ ...s.picks, ...s.seen, ...s.tweaks }).forEach(n => {
    const key = map.keyOf(+n), options = picksOf(s, n), seen = !!s.seen[n] && !options.length, tweaks = tweaksOf(s, n);
    if (key && (options.length || seen || tweaks)) { picks.push({ step: key, user: me, options, seen, ...(tweaks ? { tweaks } : {}), updated_at: '' }); }
  });
  const base = { user: me, mine: true, replies: [], item_id: null, parent_id: null };
  const repliesOf = id => s.comments.filter(r => r.parent === id).map(r => ({ ...base, id: r.id, step: map.keyOf(r.step), body: r.body, ...withFiles(r), parent_id: id, created_at: r.at || '', updated_at: r.upd || r.at || '' }));
  const free = s.comments.filter(c => !c.parent).map(c => ({
    ...base, id: c.id, step: map.keyOf(c.step) ?? c.key, body: c.body, ...withFiles(c), pin: null, edit: null, item_id: c.item ?? null,
    created_at: c.at || '', updated_at: c.upd || c.at || '',
    replies: repliesOf(c.id),
  }));
  const pins = s.pins.map(p => ({ ...base, id: p.id, step: map.keyOf(p.step), body: p.note || '', ...withFiles(p), replies: repliesOf(p.id), pin: map.pinOf(p), edit: null, created_at: p.at || iso(p.id), updated_at: p.upd || p.at || iso(p.id) }));
  const edits = s.edits.map(x => ({ ...base, id: x.id, step: map.keyOf(x.step), body: '', pin: { ...map.pinOf({ ...x, x: 0, y: 0, text: '' }), box: null }, edit: { from: x.from, to: x.to }, created_at: x.at || iso(x.id), updated_at: x.at || iso(x.id) }));
  const styles = s.styles.map(x => ({ ...base, id: x.id, step: map.keyOf(x.step), body: '', pin: { ...map.pinOf({ ...x, x: 0, y: 0, text: '' }), box: null }, edit: null,
    style: cleanStyle(x), created_at: x.at || iso(x.id), updated_at: x.at || iso(x.id) })).filter(c => c.style);
  const comments = [...free, ...pins, ...edits, ...styles].filter(c => c.step).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || a.id - b.id);
  return { picks, comments };
}

/* ---------- writes, each in place on the state; they return what the board API would ---------- */
/* a pick, a ข้าม/อ่านแล้ว tick and the step's tweaks; tweaks left out stay as they were */
export function setPick(s, map, key, { options = [], seen = false, tweaks }, me = ME) {
  const n = map.nOf(key);
  if (!n) { return { picks: [] }; }
  s.picks[n] = options;
  if (options.length || !seen) { delete s.seen[n]; } else { s.seen[n] = true; }
  if (tweaks !== undefined) {
    const st = map.stepOf?.(n), kept = cleanTweaks(st?.tweaks || [], tweaks, optionKeys(st));
    s.tweaks = s.tweaks || {};
    if (Object.keys(kept).length) { s.tweaks[n] = kept; } else { delete s.tweaks[n]; }
  }
  const t = tweaksOf(s, n), shown = !options.length && seen;
  return { picks: options.length || seen || t ? [{ step: key, user: me, options, seen: shown, ...(t ? { tweaks: t } : {}), updated_at: new Date().toISOString() }] : [] };
}

export function nextId(s, now = Date.now()) {
  const ids = [...s.comments, ...s.pins, ...s.edits, ...(s.styles || [])].map(x => +x.id || 0);
  return Math.max(now, ...ids.map(x => x + 1));
}

/* a comment: a free one, a pin or box (pin set), an edit (edit set), a restyle or a move (style set), a reply
   (parent_id) or an item reply (item_id) */
export function addComment(s, map, body, me = ME, now = Date.now()) {
  const n = map.nOf(body.step);
  if (!n) { throw Object.assign(new Error('unknown step'), { status: 422 }); }
  const id = nextId(s, now), at = new Date(now).toISOString(), files = cleanFiles(body.files);
  if (body.style) {
    const style = cleanStyle(body.style), p = body.pin || {};
    if (!style) { throw Object.assign(new Error('nothing to restyle'), { status: 422 }); }
    s.styles.push({ step: n, key: p.option || '', dev: p.device, crop: p.src === 'crop', src: map.absOf(p.src, n, p.option), id, at, ...style });
  } else if (body.edit) {
    const p = body.pin || {};
    const x = { step: n, key: p.option || '', dev: p.device, crop: p.src === 'crop', src: map.absOf(p.src, n, p.option), id, at, from: body.edit.from, to: body.edit.to };
    s.edits.push(x);
  } else if (body.pin) {
    const p = body.pin;
    const no = Math.max(0, ...s.pins.filter(q => q.step === n).map(q => +q.no || 0)) + 1;
    s.pins.push({ type: p.box ? 'box' : 'pin', step: n, key: p.option || '', dev: p.device, crop: p.src === 'crop', src: map.absOf(p.src, n, p.option),
      x: p.x, y: p.y, ...(p.box ? { w: p.box.w, h: p.box.h, texts: p.box.texts || [] } : {}), text: p.text || '', id, no, note: body.body || '', at, ...withFiles({ files }) });
  } else {
    s.comments.push({ id, step: n, body: body.body, at, ...withFiles({ files }), ...(body.parent_id ? { parent: body.parent_id } : {}), ...(body.item_id ? { item: body.item_id } : {}) });
  }
  syncNotes(s);
  return toPayload(s, map, me).comments.flatMap(c => [c, ...c.replies]).find(c => c.id === id);
}

/* `more`: files added while editing, after the ones it has */
export function editComment(s, map, id, text, me = ME, more = []) {
  const at = new Date().toISOString();
  const c = s.comments.find(x => x.id === id), p = s.pins.find(x => x.id === id);
  if (c) { c.body = text; c.upd = at; } else if (p) { p.note = text; p.upd = at; } else { throw Object.assign(new Error('not found'), { status: 404 }); }
  const added = cleanFiles(more);
  if (added.length) { (c || p).files = [...((c || p).files || []), ...added]; }
  syncNotes(s);
  return toPayload(s, map, me).comments.flatMap(x => [x, ...x.replies]).find(x => x.id === id);
}

export function deleteComment(s, id) {
  s.comments = s.comments.filter(c => c.id !== id && c.parent !== id);
  s.pins = s.pins.filter(p => p.id !== id);
  s.edits = s.edits.filter(x => x.id !== id);
  s.styles = (s.styles || []).filter(x => x.id !== id);
  syncNotes(s);
  return null;
}

/* answered: a pick, a note, a pin, an edit, a restyle or a move, a changed tweak, or ข้าม / อ่านแล้ว (the old
   workbench's rule) */
export function answered(s, n, step = null) {
  const tweaked = step ? tweakLines(step.tweaks || [], s.tweaks?.[n], optionKeys(step)).length > 0 : !!tweaksOf(s, n);
  return picksOf(s, n).length > 0 || s.comments.some(c => c.step === n && !c.parent) || s.pins.some(p => p.step === n)
    || s.edits.some(x => x.step === n) || (s.styles || []).some(x => x.step === n) || !!s.seen[n] || tweaked;
}

/*
 * review.json for inbox.py, in the old workbench's shape. It also carries what rebuilds the state on another device
 * (fromReviewJson): each step's comments as kept (replies too) and its raw tweak values, every item on the canvas, and
 * stateAt, when this state was last written. Frame positions (wb:layout) never go in.
 */
export function reviewJson(s, { slug, page, title, steps, missing, text, sent, items = null }) {
  return {
    slug, page, title, sent, savedAt: new Date().toISOString(), stateAt: s.savedAt || '', text,
    steps: steps.map((st, i) => ({
      n: i + 1, group: st.group, title: st.title, options: (st.options || []).map(o => o.key), picks: picksOf(s, i + 1),
      note: s.notes[i + 1] || '', pins: s.pins.filter(p => p.step === i + 1), edits: s.edits.filter(x => x.step === i + 1),
      styles: (s.styles || []).filter(x => x.step === i + 1), seen: !!s.seen[i + 1],
      tweaks: tweakLines(st.tweaks || [], s.tweaks?.[i + 1], optionKeys(st)).map(({ option, key, label, value, text }) => ({ option, key, label, value, text })),
      comments: s.comments.filter(c => c.step === i + 1),
      tweakValues: tweaksOf(s, i + 1) || {},
    })),
    missing, overall: s.overall || '',
    ...(items ? { items } : {}),
  };
}

/*
 * A round's answers as review.json filed them, in the shape of the state. One written by this core rebuilds exactly
 * (comments, tweakValues); an older one keeps a step's note as one comment and its tweaks as their lines. `rebase`
 * moves a frame's URL from the folder it was written in to this one (another origin, the design gateway).
 */
export function fromReviewJson(rv, { rebase = x => x } = {}) {
  const s = emptyState();
  s.overall = rv?.overall || '';
  if (rv?.stateAt) { s.savedAt = rv.stateAt; }
  const refiled = x => (x?.files?.length ? { ...x, files: x.files.map(f => (typeof f?.url === 'string' ? { ...f, url: rebase(f.url) } : f)) } : x);
  const moved = list => (Array.isArray(list) ? list : []).map(x => refiled(typeof x?.src === 'string' ? { ...x, src: rebase(x.src) } : x));
  (rv?.steps || []).forEach(x => {
    if (Array.isArray(x.picks) && x.picks.length) { s.picks[x.n] = x.picks; }
    if (x.note) { s.notes[x.n] = x.note; }
    if (Array.isArray(x.comments)) { s.comments.push(...x.comments.map(refiled)); } else if (x.note) { s.comments.push({ id: x.n, step: x.n, body: x.note, at: rv.savedAt || '' }); }
    if (x.seen) { s.seen[x.n] = true; }
    s.pins.push(...moved(x.pins));
    s.edits.push(...moved(x.edits));
    s.styles.push(...moved(x.styles));
    if (x.tweakValues && typeof x.tweakValues === 'object' && !Array.isArray(x.tweakValues)) {
      if (Object.keys(x.tweakValues).length) { s.tweaks[x.n] = x.tweakValues; }
    } else {
      (Array.isArray(x.tweaks) ? x.tweaks : []).forEach(tw => {
        const scope = tw.option || '*';
        s.tweaks[x.n] = { ...s.tweaks[x.n], [scope]: { ...s.tweaks[x.n]?.[scope], [tw.key]: tw.value } };
      });
    }
  });
  return s;
}
