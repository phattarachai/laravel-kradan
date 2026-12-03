/* Every string the board shows. Thai is the default; `locale: "en"` in the boot payload switches. */
const th = {
  tweaks: 'ปรับ', tweak_scope: 'ใช้กับ', tweak_all: 'ทุกแบบ', tweak_only: 'เฉพาะแบบ {k}', tweak_reset: 'กลับเป็นค่าเดิม', tweak_on: 'เปิด', tweak_off: 'ปิด', tweak_own: 'แบบ {k}: {v}',
  tweak_only_sub: 'ค่าที่ปรับตอนนี้ใช้กับแบบ {k} อย่างเดียว', tweak_free: 'เลือกสีเอง',
  side: 'รายการข้อ', panel: 'ตัวเลือกและความเห็น', prev: 'ก่อนหน้า', next: 'ถัดไป',
  mode_options: 'เทียบแบบ', mode_sizes: 'เทียบขนาดจอ', mode_real: 'ขนาดจริง ลากขอบขวาปรับความกว้าง', mode_real_short: 'ขนาดจริง',
  view_menu: 'มุมมองและขนาดจอ', view_mode: 'มุมมอง', view_device: 'ขนาดจอ',
  zoom_out: 'ย่อ', zoom_in: 'ขยาย', zoom_100: 'กดเพื่อดู 100%', fit: 'พอดีจอ (Shift 1)', arrange: 'วางข้างกัน หรือบนล่าง',
  sync: 'เลื่อนและแตะพร้อมกัน', mini: 'แผนที่ย่อ (M)',
  tool_style: 'จัดวาง', style_hint: 'คลิกชิ้นในจอเพื่อปรับขนาด สี ระยะ ลากเพื่อขยับ (ทีละ 4px, Shift ทีละ 8px)', style_up: 'เลือกกล่องที่ครอบ', style_close: 'เลิกเลือก',
  style_no_vars: 'หน้านี้ไม่ได้ประกาศสีเป็นตัวแปร (--ชื่อสี) จึงเปลี่ยนสีไม่ได้', style_moved: 'ย้าย', style_drag: 'ลากหรือกดลูกศร',
  st_font_size: 'ขนาดตัวอักษร', st_font_weight: 'น้ำหนัก', st_color: 'สีตัวอักษร', st_background_color: 'สีพื้น', st_margin_top: 'ระยะด้านบน', st_margin_bottom: 'ระยะด้านล่าง',
  st_padding_block: 'ระยะในแนวตั้ง', st_padding_inline: 'ระยะในแนวนอน', st_gap: 'ช่องไฟ', st_width: 'ความกว้าง', st_text_align: 'จัดแนว', st_move: 'ขยับ',
  align_left: 'ซ้าย', align_center: 'กลาง', align_right: 'ขวา',
  tool_hand: 'มือจับ', tool_use: 'กดในจอ', tool_edit: 'แก้คำ', tool_pin: 'ปักโน้ต',
  tool_note: 'โน้ต', tool_text: 'ข้อความ', tool_pen: 'ปากกา', tool_arrow: 'ลูกศร', tool_rect: 'สี่เหลี่ยม', tool_ellipse: 'วงรี', colour: 'สี',
  points_at: 'ชี้ที่ {what}', arrow: 'ลูกศร', boxed: 'ตีกรอบ {what}', box_drawn: 'ตีกรอบ', circled: 'วงไว้ {what}', ellipse: 'วงรี', stroke: 'วาดเส้น',
  uploading: 'กำลังอัปโหลด', download: 'ดาวน์โหลด', too_big: '{name} ใหญ่เกิน {max}', type_not_allowed: 'วางไฟล์ชนิดของ {name} ไม่ได้', upload_failed: 'อัปโหลด {name} ไม่ได้',
  item_of: 'ของ{name} {date} ย้ายได้ แก้ไม่ได้', on_option: 'บน {o}', drawings: 'ภาพวาด', undo: 'เลิกทำ', redo: 'ทำอีกครั้ง', recolor: 'เปลี่ยนสี', add_note: 'ใส่โน้ต', edit_note: 'แก้โน้ต', duplicate: 'ทำซ้ำ', drop_here: 'วางไฟล์ตรงนี้',
  added_note: 'โน้ต', added_text: 'ข้อความ', added_image: 'วางรูป', added_file: 'วางไฟล์', added_arrow: 'ลูกศร', added_rect: 'ตีกรอบ', added_ellipse: 'วงรี', added_stroke: 'วาดเส้น',
  copy: 'คัดลอกให้ Claude', copied: 'คัดลอกแล้ว', copy_manual: 'กด ⌘C เพื่อคัดลอก', close: 'ปิด', cancel: 'ยกเลิก',
  archive: 'จัดเก็บ', decided_on: 'ตัดสินใจแล้ว {date}', archived_on: 'จัดเก็บแล้ว {date}', archive_title: 'จัดเก็บกระดานนี้',
  archive_decision: 'ย้ายไปประวัติเป็นตัดสินใจแล้ว เลือกตัวเลือกเพิ่มไม่ได้ ความเห็นยังเขียนต่อได้', product: 'กระดาน',
  old_round: 'รอบเก่า ดูอย่างเดียว', latest_round: 'กลับไปรอบล่าสุด', rounds: 'รอบของกระดานนี้', all_rounds: 'ดูทุกรอบ',
  round_n: 'รอบ {n}', open_round: 'เปิดรอบนี้', steps_n: '{n} ข้อ', answered_people: 'ตอบแล้ว {n} คน', loading: 'กำลังโหลด',
  fresh: 'มีอัปเดต โหลดใหม่', fresh_tip: 'Claude ส่งรอบนี้มาใหม่ตอนเปิดอยู่',
  updated: 'มีอัปเดต', new_step: 'ข้อใหม่', updated_since: 'มีอัปเดตตั้งแต่ที่ดูครั้งก่อน', new_since: 'ข้อนี้เพิ่มมาใหม่',
  pick: 'เลือก', picked: 'เลือกแล้ว', pick_all: 'เลือกทั้งหมด', clear: 'ล้าง', all: 'ทั้งหมด',
  skip: 'ข้ามข้อนี้', skip_sub: 'ไม่เลือก ให้ Claude เลือกเอง', skipped: 'ข้าม', read: 'อ่านแล้ว', read_box: 'อ่านแล้ว ไม่มีความเห็น',
  not_picked: 'ยังไม่เลือก', not_read: 'ยังไม่อ่าน', has_notes: 'มีความเห็น', comments_n: 'ความเห็น {n}',
  comment_ph: 'เขียนความเห็น', reply_ph: 'ตอบกลับ', send: 'ส่ง', reply: 'ตอบกลับ', edit: 'แก้', delete: 'ลบ', save: 'บันทึก',
  edited: 'แก้แล้ว', pin_ph: 'โน้ตตรงนี้', no_note: 'ไม่ใส่โน้ต', pin_ok: 'ปักโน้ต', box_ok: 'บันทึก', no_comments: 'ยังไม่มีความเห็น', no_drawings: 'ยังไม่มีภาพวาด', comments: 'ความเห็น',
  delete_q: 'ลบความเห็นนี้', edits_n: 'แก้คำ {n} ที่', edit_removed: 'ลบ “{text}”',
  pin_here: 'ปักโน้ตตรงนี้', edit_here: 'แก้คำตรงนี้', zoom_here: 'ซูมไปที่จอนี้', dblclick: 'ดับเบิลคลิก', unpick: 'เอา {k} ออก', pick_k: 'เลือก {k}',
  view_100: 'ดู 100%', browser_menu: '⇧ + คลิกขวา เปิดเมนูของเบราว์เซอร์',
  hint: 'ซูม ⌘ หรือ Ctrl + เลื่อน ดับเบิลคลิกจอเพื่อซูมไปที่จอนั้น',
  width: 'กว้าง', page_width: 'หน้ากว้าง {w}', drag_width: 'ลากเพื่อปรับความกว้าง',
  dev_desktop: 'เดสก์ท็อป', dev_laptop: 'โน้ตบุ๊ก', dev_tablet: 'แท็บเล็ต', dev_phone: 'มือถือ',
  last_seen: 'ดูล่าสุด {date}', here_now: 'เปิดอยู่ตอนนี้', viewing: 'กำลังดู: {title}', follow: 'กดเพื่อตาม', unfollow: 'กำลังตาม กดเพื่อเลิก', you: 'คุณ',
  cant_open: 'เปิดกระดานนี้ไม่ได้ ({why})', save_failed: 'บันทึกไม่ได้ ลองอีกครั้ง', offline: 'ต่อเซิร์ฟเวอร์ไม่ได้',
  read_only: 'ดูอย่างเดียว', steps_here: 'ข้อในกระดานนี้', answered_n: 'ตอบแล้ว {done} / {total}', boards: 'กระดาน', all_boards: 'ทุกกระดาน', waiting: 'รอตอบ', text_only: 'มีแต่คำตอบ', text_only_sub: 'มีแต่คำตอบ หน้าจอของรอบนี้ไม่ได้เก็บไว้', boards_more: 'กระดานอื่น {n}', open_new_tab: 'เปิดในแท็บใหม่', archived_board: 'ย้าย {name} ไปประวัติแล้ว',
  /* decks */
  slides: 'สไลด์', present: 'นำเสนอ', present_tip: 'นำเสนอเต็มจอ (F)', fullscreen: 'เต็มจอ (F)', present_end: 'ออกจากการนำเสนอ (Esc)',
  share_links: 'ลิงก์สาธารณะ', share_sub: 'ใครมีลิงก์ก็ดูได้โดยไม่ต้องล็อกอิน เปิดเป็นโหมดนำเสนออย่างเดียว ไม่เห็นความเห็นและเครื่องมือของกระดาน',
  share_round: 'รอบ', share_latest: 'รอบล่าสุดเสมอ', share_expires: 'หมดอายุ', share_days: '{n} วัน', share_forever: 'ไม่หมดอายุ',
  share_create: 'สร้างลิงก์', share_once: 'คัดลอกลิงก์ไว้ตอนนี้ ลิงก์นี้แสดงครั้งเดียว', copy_link: 'คัดลอกลิงก์', share_none: 'ยังไม่มีลิงก์',
  share_until: 'ใช้ได้ถึง {date}', share_expired: 'หมดอายุแล้ว', share_revoked: 'ยกเลิกแล้ว', share_revoke: 'ยกเลิก',
  share_used: 'เปิดล่าสุด {date}', share_unused: 'ยังไม่มีคนเปิด', decks: 'สไลด์',
  share: 'แชร์', share_deck_only: 'ลิงก์สาธารณะใช้ได้กับสไลด์เท่านั้น',
  pdf_tip: 'บันทึกเป็น PDF: เปิดหน้าพิมพ์ แล้วเลือก Save as PDF', pdf_save: 'บันทึกเป็น PDF',
  /* index */
  search: 'ค้นหาชื่อ เลขงาน หรือหัวข้อ', open: 'เปิดอยู่', history: 'ประวัติ', board: 'กระดาน', last_push: 'อัปเดตล่าสุด',
  answered: 'ตอบแล้ว', viewers: 'คนดู', no_boards: 'ยังไม่มีกระดาน', no_match: 'ไม่พบกระดานที่ตรงกับ “{q}”',
  people_n: '{n} คน', nobody: 'ยังไม่มีคนตอบ',
};

const en = {
  tweaks: 'Tweaks', tweak_scope: 'Apply to', tweak_all: 'All options', tweak_only: 'Only option {k}', tweak_reset: 'Back to default', tweak_on: 'on', tweak_off: 'off', tweak_own: 'Option {k}: {v}',
  tweak_only_sub: 'Changes here apply to option {k} only', tweak_free: 'Pick a colour',
  side: 'Steps', panel: 'Options and comments', prev: 'Previous', next: 'Next',
  mode_options: 'Compare options', mode_sizes: 'Compare screen sizes', mode_real: 'Real size, drag the right edge to resize', mode_real_short: 'Real size',
  view_menu: 'View and screen size', view_mode: 'View', view_device: 'Screen',
  zoom_out: 'Zoom out', zoom_in: 'Zoom in', zoom_100: 'Click for 100%', fit: 'Fit (Shift 1)', arrange: 'Side by side or stacked',
  sync: 'Scroll and tap together', mini: 'Minimap (M)',
  tool_style: 'Layout', style_hint: 'Click an element to change its size, colour or spacing; drag to nudge it (4px steps, 8px with Shift)', style_up: 'Select the box around it', style_close: 'Deselect',
  style_no_vars: 'This page declares no colour variables (--name), so colours can’t change', style_moved: 'moved', style_drag: 'Drag or use the arrows',
  st_font_size: 'Font size', st_font_weight: 'Weight', st_color: 'Text colour', st_background_color: 'Background', st_margin_top: 'Space above', st_margin_bottom: 'Space below',
  st_padding_block: 'Padding top/bottom', st_padding_inline: 'Padding left/right', st_gap: 'Gap', st_width: 'Width', st_text_align: 'Align', st_move: 'Nudge',
  align_left: 'Left', align_center: 'Center', align_right: 'Right',
  tool_hand: 'Hand', tool_use: 'Interact', tool_edit: 'Edit text', tool_pin: 'Pin a note',
  tool_note: 'Sticky note', tool_text: 'Text', tool_pen: 'Pen', tool_arrow: 'Arrow', tool_rect: 'Rectangle', tool_ellipse: 'Ellipse', colour: 'Colour',
  points_at: 'points at {what}', arrow: 'Arrow', boxed: 'boxed {what}', box_drawn: 'Box', circled: 'circled {what}', ellipse: 'Ellipse', stroke: 'Drawing',
  uploading: 'Uploading', download: 'Download', too_big: '{name} is over {max}', type_not_allowed: '{name}: this file type is not allowed', upload_failed: 'Could not upload {name}',
  item_of: "{name}'s, {date}: you can move it, not edit it", on_option: 'on {o}', drawings: 'Drawings', undo: 'Undo', redo: 'Redo', recolor: 'Colour', add_note: 'Add a note', edit_note: 'Edit the note', duplicate: 'Duplicate', drop_here: 'Drop files here',
  added_note: 'note', added_text: 'text', added_image: 'image', added_file: 'file', added_arrow: 'arrow', added_rect: 'box', added_ellipse: 'ellipse', added_stroke: 'drawing',
  copy: 'Copy for Claude', copied: 'Copied', copy_manual: 'Press ⌘C to copy', close: 'Close', cancel: 'Cancel',
  archive: 'Archive', decided_on: 'Decided {date}', archived_on: 'Archived {date}', archive_title: 'Archive this board',
  archive_decision: 'It moves to history as decided. Picks lock; comments stay open.', product: 'Kradan',
  old_round: 'Old round, read only', latest_round: 'Back to the latest round', rounds: 'Rounds of this board', all_rounds: 'All rounds',
  round_n: 'Round {n}', open_round: 'Open this round', steps_n: '{n} steps', answered_people: '{n} answered', loading: 'Loading',
  fresh: 'Updated, reload', fresh_tip: 'Claude pushed this round again while it was open',
  updated: 'Updated', new_step: 'New', updated_since: 'Updated since you last looked', new_since: 'This step is new',
  pick: 'Pick', picked: 'Picked', pick_all: 'Pick all', clear: 'Clear', all: 'All',
  skip: 'Skip this one', skip_sub: 'No preference, Claude picks', skipped: 'Skipped', read: 'Read', read_box: 'Read, no comment',
  not_picked: 'Not picked', not_read: 'Not read', has_notes: 'Has comments', comments_n: 'Comments {n}',
  comment_ph: 'Write a comment', reply_ph: 'Reply', send: 'Send', reply: 'Reply', edit: 'Edit', delete: 'Delete', save: 'Save',
  edited: 'edited', pin_ph: 'Note here', no_note: 'No note', pin_ok: 'Pin', box_ok: 'Save', no_comments: 'No comments yet', no_drawings: 'No drawings yet', comments: 'Comments',
  delete_q: 'Delete this comment', edits_n: '{n} text edits', edit_removed: 'delete “{text}”',
  pin_here: 'Pin a note here', edit_here: 'Edit text here', zoom_here: 'Zoom to this screen', dblclick: 'Double-click', unpick: 'Unpick {k}', pick_k: 'Pick {k}',
  view_100: 'View 100%', browser_menu: '⇧ + right-click opens the browser menu',
  hint: 'Zoom with ⌘ or Ctrl + scroll. Double-click a screen to zoom to it.',
  width: 'Width', page_width: 'Page width {w}', drag_width: 'Drag to resize',
  dev_desktop: 'Desktop', dev_laptop: 'Laptop', dev_tablet: 'Tablet', dev_phone: 'Phone',
  last_seen: 'Last seen {date}', here_now: 'Here now', viewing: 'Viewing: {title}', follow: 'Click to follow', unfollow: 'Following, click to stop', you: 'You',
  cant_open: 'Could not open this board ({why})', save_failed: 'Could not save, try again', offline: 'Cannot reach the server',
  read_only: 'Read only', steps_here: 'Steps on this board', answered_n: 'Answered {done} / {total}', boards: 'Boards', all_boards: 'All boards', waiting: 'Waiting', text_only: 'answers only', text_only_sub: 'answers only, the screens of this round weren’t kept', boards_more: '{n} more', open_new_tab: 'Open in a new tab', archived_board: '{name} moved to history',
  slides: 'Slides', present: 'Present', present_tip: 'Present full screen (F)', fullscreen: 'Fullscreen (F)', present_end: 'End the show (Esc)',
  share_links: 'Public links', share_sub: 'Anyone with the link can watch without signing in, in present mode only: no comments, no board tools.',
  share_round: 'Round', share_latest: 'Always the latest', share_expires: 'Expires', share_days: '{n} days', share_forever: 'Never',
  share_create: 'Create link', share_once: 'Copy the link now: it is shown only once', copy_link: 'Copy link', share_none: 'No links yet',
  share_until: 'works until {date}', share_expired: 'expired', share_revoked: 'revoked', share_revoke: 'Revoke',
  share_used: 'last opened {date}', share_unused: 'not opened yet', decks: 'Decks',
  share: 'Share', share_deck_only: 'Public links are for decks only',
  pdf_tip: 'Save as PDF: opens the print view, then choose Save as PDF', pdf_save: 'Save as PDF',
  search: 'Search title, task or step', open: 'Open', history: 'History', board: 'Board', last_push: 'Last updated',
  answered: 'Answered', viewers: 'Viewers', no_boards: 'No boards yet', no_match: 'No board matches “{q}”',
  people_n: '{n} people', nobody: 'No answers yet',
};

const MAPS = { th, en };
let current = th;
export const LOCALE = { code: 'th' };

export function setLocale(code) {
  current = MAPS[code] || th;
  LOCALE.code = MAPS[code] ? code : 'th';
}

export function t(key, vars = {}) {
  const s = current[key] ?? th[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
}

export const strings = MAPS;
