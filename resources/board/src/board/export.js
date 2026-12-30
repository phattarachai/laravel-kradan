/*
 * review.md from a board payload (2-board-payload.md), line for line the same as the PHP ReviewBuilder::markdown().
 * The workbench's LocalStore uses it; tests/Fixtures/export holds the case both sides are checked against.
 */
import { tweakLines } from './tweaks.js';
import { styleMark, styleWords } from './styles.js';

const WORDS = {
  th: { round: 'รอบ {n}', skip: 'ข้าม', read: 'อ่านแล้ว', no_answer: 'ยังไม่มีคนตอบ', removed: 'ลบ', arrow: 'ชี้ที่', rect: 'ตีกรอบ', ellipse: 'วงไว้', stroke: 'วาดเส้น', near: 'ใกล้', on: 'เปิด', off: 'ปิด', moved: 'ย้าย' },
  en: { round: 'round {n}', skip: 'skip', read: 'read', no_answer: 'no answer yet', removed: 'delete', arrow: 'points at', rect: 'boxed', ellipse: 'circled', stroke: 'drew', near: 'near', on: 'on', off: 'off', moved: 'moved' },
};
const INDENT = '   ';

/* the title with the task in front, unless the title already starts with it (Board::labelFor) */
export function labelFor(taskRef, title) {
  const ref = String(taskRef || '').trim(), t = String(title || '').trim();
  if (!ref) { return t; }
  const starts = t.toLowerCase().startsWith(ref.toLowerCase()) && !/[\p{L}\p{N}]/u.test(t.charAt(ref.length));
  return starts ? t : `${ref} ${t}`;
}

/* where kradan:pull saves an upload (Item::localPath) */
export function localPath(id, name) {
  const clean = String(name || '').replace(/[^\p{L}\p{M}\p{N}._-]+/gu, '-').replace(/^[-.]+|[-.]+$/g, '') || 'file';
  return `attachments/${id}-${clean}`;
}

/* an edit's from/to on one line: a multi-line text would break the review's lines and indent */
const oneLine = s => String(s ?? '').replace(/\s+/g, ' ').trim();
/* “from” → “to”; an edit to '' deleted the text: ลบ “from” */
const editWords = (e, removed) => (oneLine(e.to) === '' ? `${removed} “${oneLine(e.from)}”` : `“${oneLine(e.from)}” → “${oneLine(e.to)}”`);
/* a drawing's note, after its line ("▭ … ตีกรอบ “…”: why") */
const noted = (line, text) => (String(text ?? '').trim() ? `${line}: ${String(text).trim()}` : line);
const where = (...parts) => { const p = parts.filter(x => x !== null && x !== undefined && x !== ''); return p.length ? ` (${p.join(', ')})` : ''; };
function quoted(text) {
  const list = (text === null || text === undefined ? [] : Array.isArray(text) ? text : [text]).map(x => String(x).trim()).filter(Boolean);
  return list.length ? ' ' + list.map(x => `“${x}”`).join(', ') : '';
}
function block(indent, text) {
  return String(text).replace(/\r\n/g, '\n').trim().split('\n').map((line, i) => indent + (i ? '  ' : '') + line);
}
/* a drawing that says nothing to whoever reads the review stays out (owner, 2026-10-28): a line or an arrow with no
   note and no reply, and a box or a ring that also covers no text */
export function bare(it, replied = false) {
  if (String(it.text || '').trim() || replied) { return false; }
  if (['stroke', 'arrow'].includes(it.kind)) { return true; }
  return ['rect', 'ellipse'].includes(it.kind) && !(it.texts || []).length;
}
/* by time, comments before items at the same moment, then by id */
/* a pin or a box: a place with a note, not an edit or a restyle that also carries a pin */
const isPin = c => !!c.pin && !c.edit && !c.style;
const order = (at, type, id) => `${String(Date.parse(at || '') || 0).padStart(15, '0')}|${type}|${String(id).padStart(12, '0')}`;

export function exportMd({ board, round, picks = [], comments = [], items = [], locale = 'th' }) {
  const w = WORDS[locale] || WORDS.th;
  const name = u => u?.name ?? '';
  const top = comments.filter(c => !c.parent_id && !c.item_id);
  /* pins are numbered across the round, in the order they were written */
  const pinNo = new Map(top.filter(isPin).sort((a, b) => a.id - b.id).map((c, i) => [c.id, i + 1]));
  const shown = items.filter(it => (it.round ?? round.number) <= round.number && !bare(it, comments.some(c => c.item_id === it.id)));

  function answer(step) {
    const ps = picks.filter(p => p.step === step.key);
    const seen = ps.filter(p => p.seen && !(p.options || []).length).map(p => name(p.user));
    if (step.kind === 'screen') { return seen.length ? `${w.read}: ${seen.join(', ')}` : ''; }
    const parts = (step.options || []).map(o => [o.key, ps.filter(p => (p.options || []).includes(o.key)).map(p => name(p.user))])
      .filter(([, n]) => n.length).map(([k, n]) => `${k}: ${n.join(', ')}`);
    if (seen.length) { parts.push(`${w.skip}: ${seen.join(', ')}`); }
    return parts.length ? parts.join(' · ') : w.no_answer;
  }
  function commentLine(c) {
    const who = name(c.user);
    /* ◐ who (A, desktop): “words” font-size 17 → 19px, ↔ … ย้าย +24, −12 */
    if (c.style) { return `${styleMark(c.style)} ${who}${where(c.pin?.option, c.pin?.device)}:${quoted(c.style.text || null)} ${styleWords(c.style, w.moved)}`; }
    if (c.edit) {
      const body = String(c.body || '').trim() === '' ? '' : `: ${c.body}`;
      return `✎ ${who}${where(c.pin?.option)}: ${editWords(c.edit, w.removed)}${body}`;
    }
    if (c.pin) {
      const box = c.pin.box || null;
      return `${box ? '▭' : '📍'}${pinNo.get(c.id)} ${who}${where(c.pin.option, c.pin.device)}${quoted(box?.texts ?? c.pin.text ?? null)}: ${c.body}`;
    }
    return `💬 ${who}: ${c.body}`;
  }
  function itemLine(it) {
    const who = name(it.user), at = where(it.anchor?.option, it.anchor?.device), texts = it.texts || [];
    const path = it.file?.path || localPath(it.id, it.file?.name);
    switch (it.kind) {
      case 'note': case 'text': return `🗒 ${who}: ${String(it.text || '').trim()}`;
      case 'image': return `🖼 ${who}: ${it.file?.name} (${path})`;
      case 'file': return `📎 ${who}: ${it.file?.name} (${path})`;
      case 'arrow': return noted(`➚ ${who}${at}${texts.length ? ` ${w.arrow}${quoted(texts[0])}` : ''}`, it.text);
      case 'rect': return noted(`▭ ${who}${at} ${w.rect}${quoted(texts)}`, it.text);
      case 'ellipse': return noted(`▭ ${who}${at} ${w.ellipse}${quoted(texts)}`, it.text);
      default: return noted(`〰 ${who}${at} ${w.stroke}${texts.length ? ` ${w.near}${quoted(texts[0])}` : ''}`, it.text);
    }
  }
  const repliesOf = list => [...list].sort((a, b) => a.id - b.id);
  /* ⚙ who (B): สีหลัก → #1E9C72, each person's changed tweaks in the order they first answered, before the thread */
  const tweakedLines = step => picks.filter(p => p.step === step.key).flatMap(p => tweakLines(step.tweaks || [], p.tweaks, (step.options || []).map(o => o.key), w)
    .map(l => `${INDENT}⚙ ${name(p.user)}${where(l.option)}: ${l.label} → ${l.text}`));
  function details(key) {
    const entries = [
      ...top.filter(c => c.step === key).map(c => [order(c.created_at, 0, c.id), commentLine(c), c.replies || []]),
      ...shown.filter(it => it.step === key).map(it => [order(it.created_at, 1, it.id), itemLine(it), comments.filter(c => c.item_id === it.id)]),
    ].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    return entries.flatMap(([, line, replies]) => [
      ...block(INDENT, line),
      ...repliesOf(replies).flatMap(r => block(INDENT + INDENT, `↳ ${name(r.user)}: ${r.body}`)),
    ]);
  }

  const lines = [[labelFor(board.task_ref, board.title), w.round.replace('{n}', round.number), board.url].join(' · '), ''];
  let group = '';
  (round.steps || []).forEach((step, i) => {
    if (step.group !== '' && step.group !== group) {
      if (lines.at(-1) !== '') { lines.push(''); }
      lines.push(step.group);
    }
    group = step.group;
    const a = answer(step);
    lines.push(`${i + 1}. ${step.title}${a === '' ? '' : ` → ${a}`}`);
    lines.push(...tweakedLines(step), ...details(step.key));
  });
  return lines.join('\n') + '\n';
}

/*
 * The review of one person (the design workbench, caps.multiUser false), in the shape the design skill and Claude
 * read (workbench.md, "What comes back"): no names, the picks as "A + B", ↳ notes, then 📍/▭/✎ lines, then what was
 * added; a ภาพรวม note saved before the box was removed at the end, and the compact "Q1:A+B  Q2:ข้าม" line last.
 */
const LOCAL = {
  th: { all: 'ทั้งหมด', removed: 'ลบ', skip: 'ข้าม', read: 'อ่านแล้ว', overall: 'Overall', arrow: 'ชี้ที่', rect: 'ตีกรอบ', ellipse: 'วงไว้', stroke: 'วาดเส้น', near: 'ใกล้', on: 'เปิด', off: 'ปิด', moved: 'ย้าย',
    dev: { desktop: 'เดสก์ท็อป', laptop: 'โน้ตบุ๊ก', tablet: 'แท็บเล็ต', phone: 'มือถือ', custom: 'กว้าง' } },
  en: { all: 'all', removed: 'delete', skip: 'skip', read: 'read', overall: 'Overall', arrow: 'points at', rect: 'boxed', ellipse: 'circled', stroke: 'drew', near: 'near', on: 'on', off: 'off', moved: 'moved',
    dev: { desktop: 'desktop', laptop: 'laptop', tablet: 'tablet', phone: 'phone', custom: 'width' } },
};

export function reviewLocal({ title, steps = [], picks = [], comments = [], items = [], overall = '', locale = 'th' }) {
  const w = LOCAL[locale] || LOCAL.th;
  const q = list => list.filter(Boolean).map(x => `“${String(x).trim()}”`).join(', ');
  /* "B มือถือ “วันนี้”": the option, the device (none on a cropped step) and the text it sits on */
  const at = (option, device, src, said = '') => [option, src === 'crop' ? '' : w.dev[device] || device || '', said].filter(Boolean).join(' ');
  const noteLines = txt => (String(txt || '').trim() ? String(txt).trim().split('\n').map((l, j) => `${j ? '  ' : '↳ '}${l}`) : []);
  const mine = key => picks.find(p => p.step === key) || { options: [], seen: false };
  function answer(s) {
    const p = mine(s.key), keys = p.options || [];
    if (s.kind !== 'screen' && (s.options || []).length) {
      return (keys.length > 1 && keys.length === s.options.length ? w.all : keys.join(' + ')) || (p.seen ? w.skip : '?');
    }
    return p.seen ? w.read : '';
  }
  function itemLine(it) {
    const where = at(it.anchor?.option, it.anchor?.device, it.anchor?.src), sp = where ? ` ${where}` : '', texts = it.texts || [];
    switch (it.kind) {
      case 'note': case 'text': return `🗒 ${String(it.text || '').trim()}`;
      case 'image': return `🖼 ${it.file?.name}${it.file?.path ? ` (${it.file.path})` : ''}`;
      case 'file': return `📎 ${it.file?.name}${it.file?.path ? ` (${it.file.path})` : ''}`;
      case 'arrow': return noted(`➚${sp}${texts.length ? ` ${w.arrow} ${q([texts[0]])}` : ''}`, it.text);
      case 'rect': return noted(`▭${sp} ${w.rect}${texts.length ? ` ${q(texts)}` : ''}`, it.text);
      case 'ellipse': return noted(`▭${sp} ${w.ellipse}${texts.length ? ` ${q(texts)}` : ''}`, it.text);
      default: return noted(`〰${sp} ${w.stroke}${texts.length ? ` ${w.near} ${q([texts[0]])}` : ''}`, it.text);
    }
  }
  const fileLines = c => (c.files || []).map(f => `  ${/^image\//.test(f.type || '') ? '🖼' : '📎'} ${f.name}${f.path ? ` (${f.path})` : ''}`);
  /* a comment's files, then what was written under it */
  const under = c => [...fileLines(c), ...[...(c.replies || [])].sort((a, b) => a.id - b.id).flatMap(r => [...noteLines(r.body).map(l => `  ${l}`), ...fileLines(r)])];
  function details(s) {
    const key = s.key;
    const top = comments.filter(c => c.step === key && !c.parent_id && !c.item_id);
    const pins = top.filter(isPin).sort((a, b) => a.id - b.id);
    return [
      /* ⚙ สีหลัก → #1E9C72, ⚙ B สีหลัก → … for an override of one option */
      ...tweakLines(s.tweaks || [], mine(key).tweaks, (s.options || []).map(o => o.key), w).map(l => `⚙ ${l.option ? `${l.option} ` : ''}${l.label} → ${l.text}`),
      ...top.filter(c => !c.pin && !c.edit && !c.style).flatMap(c => [...noteLines(c.body), ...under(c)]),
      ...pins.flatMap((c, i) => {
        const p = c.pin, said = p.box ? q((p.box.texts || []).slice(0, 3)) : p.text ? q([p.text]) : '';
        return [noted(`${p.box ? '▭' : '📍'}${i + 1} ${at(p.option, p.device, p.src, said)}`, c.body), ...under(c)];
      }),
      ...top.filter(c => c.edit).map(c => `✎ ${at(c.pin?.option, c.pin?.device, c.pin?.src)}: ${editWords(c.edit, w.removed)}`),
      /* ◐ A “เล่างานให้เราฟัง” font-size 17 → 19px, ↔ A “sticky note” ย้าย +24, −12 */
      ...top.filter(c => c.style).map(c => [styleMark(c.style), at(c.pin?.option, c.pin?.device, c.pin?.src, c.style.text ? q([c.style.text]) : ''), styleWords(c.style, w.moved)].filter(Boolean).join(' ')),
      ...items.filter(it => it.step === key && !it.draft && !it.pending && !bare(it)).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
        .flatMap(it => block('', itemLine(it))),
    ];
  }
  const lines = [title, ''];
  steps.forEach((s, i) => {
    if (s.group && s.group !== steps[i - 1]?.group) { if (lines.at(-1) !== '') { lines.push(''); } lines.push(s.group); }
    const a = answer(s);
    lines.push(`${i + 1}. ${s.title}${a ? ` → ${a}` : ''}`);
    details(s).forEach(l => lines.push(`${INDENT}${l}`));
  });
  if (String(overall).trim()) { lines.push('', w.overall, ...noteLines(overall).map(l => `${INDENT}${l}`)); }
  const compact = steps.map((s, i) => (s.kind !== 'screen' && (s.options || []).length ? `Q${i + 1}:${mine(s.key).options?.join('+') || w.skip}` : '')).filter(Boolean).join('  ');
  if (compact) { lines.push('', compact); }
  return lines.join('\n') + '\n';
}
