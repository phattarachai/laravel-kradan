/*
 * Pictures and files on a comment (caps.commentFiles, the local workbench): paste or drop anywhere and it goes into the
 * comment box in use, uploading at once, and is sent with the comment. A box has a key; its slot is
 * <div data-files="key">. Which box a paste belongs to is the board's to say; this keeps what each box holds.
 */
import { esc } from './util.js';

const isImage = f => /^image\//.test(f.type || '') && !/svg/.test(f.type);
/* does this paste bring files, or words? A spreadsheet cell or a Word paragraph brings its picture along with its text:
   in a text box the words win. A file copied in Finder brings its own name as text: the file wins */
export function wantsFiles(files, text, inBox) {
  if (!files.length) { return false; }
  const words = String(text || '').trim();
  return !words || !inBox || files.some(f => words.includes(f.name));
}

/* saved files under a comment: a picture as a thumb, anything else by its name; each opens in a new tab */
export const filesHtml = list => ((list || []).length
  ? `<div class="k-files">${list.map(f => `<a class="k-file ${isImage(f) ? 'img' : ''}" href="${esc(f.url)}" target="_blank" rel="noopener" title="${esc(f.name)}">${isImage(f) ? `<img src="${esc(f.url)}" alt="${esc(f.name)}">` : esc(f.name)}</a>`).join('')}</div>` : '');

export function createFiles({ upload, allowed, onFail, remove = 'ลบ', root = () => document }) {
  const held = new Map();
  let seq = 0;
  const of = key => held.get(key) || [];
  const inner = key => of(key).map(f => `<span class="k-file ${f.preview ? 'img' : ''} ${f.saved ? '' : 'pending'}" title="${esc(f.name)}">${f.preview ? `<img src="${esc(f.preview)}" alt="${esc(f.name)}">` : esc(f.name)}<button type="button" data-filex="${f.id}" aria-label="${esc(remove)}">×</button></span>`).join('');
  /* the slot a box renders; empty takes no room (CSS :empty) */
  const slot = key => `<div class="k-files" data-files="${esc(key)}">${inner(key)}</div>`;
  const paint = key => [...root().querySelectorAll('[data-files]')].filter(el => el.dataset.files === key).forEach(el => { el.innerHTML = inner(key); });
  const put = (key, list) => { if (list.length) { held.set(key, list); } else { held.delete(key); } paint(key); };
  const free = f => { if (f.preview) { URL.revokeObjectURL(f.preview); } };

  function add(key, list) {
    [...list].filter(allowed).forEach(file => {
      const f = { id: ++seq, name: file.name, preview: isImage(file) ? URL.createObjectURL(file) : null, saved: null };
      f.done = upload(file).then(saved => { f.saved = saved; paint(key); return saved; })
        .catch(() => { put(key, of(key).filter(x => x !== f)); free(f); onFail(file); return null; });
      put(key, [...of(key), f]);
    });
  }
  function drop(id) {
    for (const [key, list] of held) {
      const f = list.find(x => x.id === +id);
      if (f) { put(key, list.filter(x => x !== f)); free(f); return true; }
    }
    return false;
  }
  /* the box is being sent: it empties now, and this resolves with its files once they are up. `back` puts them back
     when the comment itself could not be saved */
  function take(key) {
    const list = of(key);
    put(key, []);
    return { any: list.length > 0, saved: Promise.all(list.map(f => f.done)).then(all => all.filter(Boolean)), back: () => put(key, [...list.filter(f => f.saved), ...of(key)]), done: () => list.forEach(free) };
  }
  const clear = key => { of(key).forEach(free); put(key, []); };
  return { add, drop, take, clear, slot, has: key => of(key).length > 0, keys: () => [...held.keys()] };
}
