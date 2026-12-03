/*
 * Tweaks: a few live levers a review page declares, so the reviewer adjusts a colour or a spacing instead of Claude
 * drawing an option for each (Claude's canvas data-props). A page or a step carries
 *
 *   <script type="application/json" data-dp-tweaks>[{"key": "accent", "label": "สีหลัก", "type": "color",
 *     "options": ["#36407A", "#1E9C72"], "default": "#36407A", "apply": "var:--accent"}, …]</script>
 *
 *   type   color (swatches from options; a free picker when there are none) | enum | boolean | range
 *   apply  var:--name  sets a custom property on the frame's :root
 *          attr        sets data-tweak-<key>="<value>" on the frame's <html>, so page CSS can branch on it
 *          query       adds ?<key>=<value> to the step's [data-dp-frames] and reloads them
 *
 * A step's block overrides (by key) and extends the page's. Values are kept per step and person, as
 * {"*": {key: value}, "<option>": {key: value}}: "*" for every option of the step, an option key for an override of
 * that option alone. A value at its default is not kept and not reported.
 * src/Support/Tweaks.php is the same rules on the server; tests/Fixtures/export holds the review lines both print.
 */
export const TWEAK_TYPES = ['color', 'enum', 'boolean', 'range'];
export const ALL = '*';
const MAX = 16;
const KEY = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/;
const VAR = /^--[A-Za-z0-9_-]{1,64}$/;
const HEX = /^#[0-9a-fA-F]{6}$/;
/* a colour the panel paints as a swatch: a hex, a name, rgb()/hsl()/oklch(), never a url() */
const COLOUR = /^[#A-Za-z0-9 (),.%/-]{1,64}$/;
const colour = v => (COLOUR.test(v) && !/url\s*\(/i.test(v) ? v : '');
const str = (v, max = 64) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '');
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v) ? +v : null);
const decimals = n => (String(n).split('.')[1] || '').length;

/* one entry as declared, or null when it can't be used */
function entry(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { return null; }
  const key = str(raw.key, 32), type = raw.type;
  if (!KEY.test(key) || !TWEAK_TYPES.includes(type)) { return null; }
  const applyRaw = str(raw.apply ?? 'attr', 80);
  const apply = applyRaw === 'attr' || applyRaw === 'query' ? applyRaw : applyRaw.startsWith('var:') && VAR.test(applyRaw.slice(4)) ? applyRaw : null;
  if (!apply) { return null; }
  const out = { key, label: str(raw.label, 60) || key, type, apply };
  const options = Array.isArray(raw.options) ? [...new Set(raw.options.map(o => (type === 'color' ? colour(str(o)) : str(o))).filter(Boolean))] : [];
  if (type === 'color') {
    if (options.length) { out.options = options; }
    const d = colour(str(raw.default));
    out.default = options.length ? (options.includes(d) ? d : options[0]) : d || '#000000';
  } else if (type === 'enum') {
    if (!options.length) { return null; }
    out.options = options;
    out.default = options.includes(str(raw.default)) ? str(raw.default) : options[0];
  } else if (type === 'boolean') {
    out.default = raw.default === true;
  } else {
    const min = num(raw.min), max = num(raw.max), step = num(raw.step) ?? 1;
    if (min === null || max === null || min >= max || !(step > 0)) { return null; }
    Object.assign(out, { min, max, step });
    if (str(raw.unit, 12)) { out.unit = str(raw.unit, 12); }
    out.default = snap(out, num(raw.default) ?? min);
  }
  return out;
}

/* a range value on the slider's grid, without float dust (0.30000000000000004 would print differently in PHP) */
function snap(d, v) {
  const clamped = Math.min(d.max, Math.max(d.min, v));
  const places = Math.max(decimals(d.step), decimals(d.min));
  const stepped = Math.min(d.max, d.min + Math.round((clamped - d.min) / d.step) * d.step);
  return +stepped.toFixed(places);
}

/* a declaration, from the script's JSON text or an array already parsed: the entries that can be used, by key */
export function parseTweaks(src) {
  let list = src;
  if (typeof src === 'string') { try { list = JSON.parse(src); } catch { return []; } }
  if (!Array.isArray(list)) { return []; }
  const out = [];
  list.map(entry).filter(Boolean).forEach(d => { const i = out.findIndex(x => x.key === d.key); if (i >= 0) { out[i] = d; } else { out.push(d); } });
  return out.slice(0, MAX);
}

/* a step's tweaks: the page's, then the step's, a step entry replacing the page's of the same key */
export function mergeTweaks(page = [], step = []) {
  const out = [...page];
  step.forEach(d => { const i = out.findIndex(x => x.key === d.key); if (i >= 0) { out[i] = d; } else { out.push(d); } });
  return out.slice(0, MAX);
}

/* a value the reviewer set, made valid for its entry, or undefined */
export function tweakValue(d, v) {
  if (!d) { return undefined; }
  if (d.type === 'boolean') { return typeof v === 'boolean' ? v : undefined; }
  if (d.type === 'range') { const n = num(v); return n === null ? undefined : snap(d, n); }
  const s = str(v);
  if (d.type === 'enum') { return d.options.includes(s) ? s : undefined; }
  if (d.options) { return d.options.includes(s) ? s : undefined; }
  return HEX.test(s) || s === d.default ? s : undefined;
}

/*
 * The values to keep for a step: only declared keys with a valid value, "*" only where it differs from the default,
 * an option only when the step has it. {} when nothing is set.
 */
export function cleanTweaks(decls = [], values = {}, optionKeys = []) {
  const out = {};
  if (!values || typeof values !== 'object' || Array.isArray(values)) { return out; }
  Object.entries(values).forEach(([scope, map]) => {
    if (scope !== ALL && !optionKeys.includes(scope)) { return; }
    if (!map || typeof map !== 'object' || Array.isArray(map)) { return; }
    const kept = {};
    decls.forEach(d => {
      if (!(d.key in map)) { return; }
      const v = tweakValue(d, map[d.key]);
      if (v !== undefined && !(scope === ALL && v === d.default)) { kept[d.key] = v; }
    });
    if (Object.keys(kept).length) { out[scope] = kept; }
  });
  return out;
}

/* what one option shows: its override, else the step-wide value, else the default */
export function effectiveTweaks(decls = [], values = {}, option = '') {
  const all = values?.[ALL] || {}, own = (option && values?.[option]) || {};
  return Object.fromEntries(decls.map(d => [d.key, d.key in own ? own[d.key] : d.key in all ? all[d.key] : d.default]));
}

/*
 * What a frame of one option gets: custom properties and query keys only where the value differs from the default
 * (the page shows its own look until someone moves a lever); attributes always, so page CSS can branch on any value.
 */
export function tweakPlan(decls = [], values = {}, option = '') {
  const eff = effectiveTweaks(decls, values, option);
  const plan = { vars: {}, attrs: {}, query: {} };
  decls.forEach(d => {
    const v = eff[d.key], text = String(v);
    if (d.apply === 'attr') { plan.attrs[`data-tweak-${d.key.toLowerCase()}`] = text; }
    if (v === d.default) { return; }
    if (d.apply === 'query') { plan.query[d.key] = text; } else if (d.apply.startsWith('var:')) { plan.vars[d.apply.slice(4)] = d.type === 'range' && d.unit ? `${text}${d.unit}` : text; }
  });
  return plan;
}

/* a frame's URL with the query tweaks added before its hash */
export function withQuery(src, query = {}) {
  const keys = Object.keys(query);
  if (!keys.length) { return src; }
  try {
    const u = new URL(src);
    keys.forEach(k => u.searchParams.set(k, query[k]));
    return u.href;
  } catch { return src; }
}

/* how a value reads in the review and the panel: เปิด/ปิด, a number with its unit */
export function tweakText(d, v, words = { on: 'on', off: 'off' }) {
  if (d.type === 'boolean') { return v ? words.on : words.off; }
  if (d.type === 'range') { return `${v}${d.unit || ''}`; }
  return String(v);
}

/*
 * The changed values, as the review prints them: the step-wide ones in declaration order, then each option's
 * overrides in the step's option order. An override is reported only where it differs from what the option would
 * show without it.
 */
export function tweakLines(decls = [], values = {}, optionKeys = [], words) {
  const list = parseTweaks(decls);
  const v = cleanTweaks(list, values, optionKeys);
  const all = v[ALL] || {};
  const line = (option, d, value) => ({ option, key: d.key, label: d.label, value, text: tweakText(d, value, words) });
  return [
    ...list.filter(d => d.key in all).map(d => line(null, d, all[d.key])),
    ...optionKeys.flatMap(o => list.filter(d => v[o] && d.key in v[o] && v[o][d.key] !== (d.key in all ? all[d.key] : d.default)).map(d => line(o, d, v[o][d.key]))),
  ];
}
