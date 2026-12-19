/* מהאינטרנט לטקסט מידעי – מנוע בלבד (בלי ממשק). עובד גם ב-node (בדיקות).
 * ניקוי ערך ויקיפדיה / טקסט מודבק, חלוקה לפרקים ולמשפטים, סוגריים, סימונים בצבעים, בדיקת העתקה, קובץ Word (docx). */
(function (root) {
  'use strict';

  /* פרקים שאינם טקסט רציף – לא מציגים לתלמידים */
  const DROP = /^(הערות שוליים|הערות|קישורים חיצוניים|לקריאה נוספת|ראו גם|מקורות|ביבליוגרפיה|גלריה|גלריית תמונות|פרסים ואותות|פרסים|דיסקוגרפיה|פילמוגרפיה|ספריו|ספריה|ספרים|כתביו|כתביה|יצירותיו|יצירותיה|תוכן עניינים)$/;

  function cleanLine(s) {
    return String(s || '')
      .replace(/\{\\displaystyle[^}]*\}/g, '')
      .replace(/\[(\d+|[א-ת]|עריכה[^\]]*|עריכת קוד מקור[^\]]*|דרוש מקור|מקור\?|הערה \d+|\s*)\]/g, '')
      .replace(/\u200f|\u200e|\u202a|\u202b|\u202c|\u00ad/g, '')
      .replace(/\(\s*[,;:·–\-]*\s*\)/g, '')
      .replace(/\(\s*[;,]\s*/g, '(').replace(/\s*[;,]\s*\)/g, ')')
      .replace(/\(\s*\)/g, '')
      .replace(/[ \t\u00a0]+/g, ' ')
      .replace(/ ([,.;:!?)])/g, '$1').replace(/\( /g, '(')
      .trim();
  }

  /* שורה קצרה בלי סימן סוף – פריט רשימה */
  const listy = s => s.length < 90 && !/[.!?]$/.test(s);

  function mkParas(lines) {
    const paras = [];
    let list = null;
    for (const l of lines) {
      if (listy(l)) {
        if (!list) { list = { list: true, items: [] }; paras.push(list); }
        list.items.push(l);
      } else { list = null; paras.push({ text: l }); }
    }
    return paras.map(p => p.list && p.items.length === 1 ? { text: p.items[0] } : p);
  }

  /* תמצית בטקסט פשוט מה-API של ויקיפדיה (explaintext + exsectionformat=wiki) */
  function parseWiki(extract) {
    const secs = [];
    let cur = { t: '', lv: 1, lines: [] }, stack = [];
    for (const raw of String(extract || '').split('\n')) {
      const h = raw.match(/^\s*(={2,6})\s*(.*?)\s*\1\s*$/);
      if (h) {
        secs.push(cur);
        const lv = h[1].length;
        stack = stack.filter(x => x.lv < lv);
        cur = { t: cleanLine(h[2]), lv, lines: [], parent: stack.length ? stack[stack.length - 1].t : '' };
        stack.push({ lv, t: cur.t });
        continue;
      }
      const l = cleanLine(raw);
      if (l && !/\\[a-z]+\{/.test(l)) cur.lines.push(l);
    }
    secs.push(cur);
    return finish(secs);
  }

  function finish(secs) {
    const out = [];
    let dropLv = 0;
    for (const s of secs) {
      if (dropLv && s.lv > dropLv) continue;
      dropLv = 0;
      if (s.t && DROP.test(s.t)) { dropLv = s.lv; continue; }
      const paras = mkParas(s.lines);
      if (!paras.length) continue;
      if (paras.every(p => p.list) && paras.reduce((a, p) => a + p.items.length, 0) > 6) continue;
      const t = s.t ? (s.parent && s.lv > 2 ? s.parent + ' – ' + s.t : s.t) : '';
      out.push({ t: t || 'פתיחה', paras });
    }
    return out;
  }

  /* טקסט שהודבק מאתר / ממסמך */
  function parsePlain(text) {
    const lines = String(text || '').replace(/\r/g, '').split('\n').map(cleanLine);
    const secs = [];
    let cur = { t: '', lv: 2, lines: [] };
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l) continue;
      const next = lines.slice(i + 1).find(x => x) || '';
      const isHead = l.length < 50 && !/[.!?,:;]$/.test(l) && next.length >= 50 && l.split(' ').length <= 7;
      if (isHead) { secs.push(cur); cur = { t: l, lv: 2, lines: [] }; continue; }
      cur.lines.push(l);
    }
    secs.push(cur);
    return finish(secs);
  }

  /* יחידות קריאה בפרק: כל פסקה וכל פריט ברשימה */
  const units = sec => sec.paras.flatMap(p => p.list ? p.items.map(t => ({ text: t, li: true })) : [{ text: p.text }]);

  /* משפטים כטווחים צמודים [s, e) שמכסים את כל הטקסט (הרווח אחרי משפט שייך לו).
   * לא חותכים בתוך סוגריים, אחרי ראשי תיבות של אות אחת, או בתוך מספר עשרוני */
  function sentenceRanges(text) {
    const s = String(text || ''), cuts = [0];
    let depth = 0, wordStart = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (/\s/.test(c)) { wordStart = i + 1; continue; }
      if (c === '(') depth++;
      else if (c === ')') depth = Math.max(0, depth - 1);
      else if ((c === '.' || c === '!' || c === '?') && depth === 0) {
        let j = i + 1;
        while (j < s.length && /["״”'’)]/.test(s[j])) j++;
        if (j < s.length && !/\s/.test(s[j])) continue;
        if (c === '.') {
          const word = s.slice(wordStart, i);
          if (/^[א-תA-Za-z]$/.test(word)) continue;
          if (/^\d+$/.test(word) && /^\s*\d/.test(s.slice(j))) continue;
        }
        while (j < s.length && /\s/.test(s[j])) j++;
        if (j < s.length) cuts.push(j);
      }
    }
    cuts.push(s.length);
    const out = [];
    for (let k = 0; k + 1 < cuts.length; k++) if (cuts[k + 1] > cuts[k]) out.push([cuts[k], cuts[k + 1]]);
    return out;
  }
  const sentences = text => sentenceRanges(text).map(([a, b]) => String(text).slice(a, b).trim()).filter(Boolean);

  /* טווחי סוגריים (החיצוניים בלבד) */
  function parenRanges(text) {
    const s = String(text || ''), out = [];
    let depth = 0, st = 0;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '(') { if (!depth) st = i; depth++; }
      else if (s[i] === ')' && depth) { depth--; if (!depth) out.push([st, i + 1]); }
    }
    if (depth) out.push([st, s.length]);
    return out;
  }
  function parenParts(text) {
    const s = String(text || ''), out = [];
    let at = 0;
    for (const [a, b] of parenRanges(s)) { if (a > at) out.push({ t: s.slice(at, a), par: false }); out.push({ t: s.slice(a, b), par: true }); at = b; }
    if (at < s.length) out.push({ t: s.slice(at), par: false });
    return out;
  }

  /* חלוקת יחידה לקטעים להצגה: משפט ← (סוגריים / סימון). מחזיר [{sn, parts:[{s, e, par, hl}]}]
   * hls = [{id, s, e, cat}] של היחידה (לא חופפים). הטקסט המוצג = בדיוק הטקסט המקורי (כדי שהמיקומים יתאימו לבחירה) */
  function segments(text, hls) {
    const s = String(text || ''), pr = parenRanges(s), H = (hls || []).slice().sort((a, b) => a.s - b.s);
    return sentenceRanges(s).map(([a, b], sn) => {
      const cuts = new Set([a, b]);
      for (const [x, y] of pr) { if (x > a && x < b) cuts.add(x); if (y > a && y < b) cuts.add(y); }
      for (const h of H) { if (h.s > a && h.s < b) cuts.add(h.s); if (h.e > a && h.e < b) cuts.add(h.e); }
      const cs = [...cuts].sort((x, y) => x - y), parts = [];
      for (let k = 0; k + 1 < cs.length; k++) {
        const x = cs[k], y = cs[k + 1];
        const hl = H.find(h => h.s <= x && h.e >= y) || null;
        parts.push({ s: x, e: y, par: pr.some(([p, q]) => p <= x && q >= y), hl });
      }
      return { sn, s: a, e: b, parts };
    });
  }

  /* הוספת סימון: מקצצים רווחים, מוחקים סימונים חופפים באותה יחידה. מחזיר רשימה חדשה */
  function addHL(list, h, text) {
    let { s, e } = h;
    while (s < e && /\s/.test(text[s])) s++;
    while (e > s && /[\s,;:]/.test(text[e - 1])) e--;
    if (e - s < 2) return list;
    const same = x => x.src === h.src && x.sec === h.sec && x.u === h.u;
    const out = list.filter(x => !(same(x) && x.s < e && x.e > s));
    out.push(Object.assign({}, h, { s, e, text: text.slice(s, e) }));
    return out;
  }
  function eraseHL(list, h) {
    const same = x => x.src === h.src && x.sec === h.sec && x.u === h.u;
    return list.filter(x => !(same(x) && x.s < h.e && x.e > h.s));
  }

  /* ---- בדיקת העתקה ---- */
  const normWord = w => String(w).replace(/[\u0591-\u05C7]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  function tokens(text) {
    const out = [];
    for (const w of String(text || '').replace(/[\u05BE\-–—/]/g, ' ').split(/\s+/)) {
      const n = normWord(w);
      if (n) out.push({ w, n });
    }
    return out;
  }
  const N = 5;   /* רצף של 5 מילים זהות למקור = העתקה */
  function sourceIndex(text) {
    const t = tokens(text).map(x => x.n), set = new Set();
    for (let i = 0; i + N <= t.length; i++) set.add(t.slice(i, i + N).join(' '));
    return set;
  }
  function copyRuns(text, idx) {
    const t = tokens(text), cov = new Array(t.length).fill(false);
    for (let i = 0; i + N <= t.length; i++) {
      if (idx.has(t.slice(i, i + N).map(x => x.n).join(' '))) for (let k = i; k < i + N; k++) cov[k] = true;
    }
    const runs = [];
    for (let i = 0; i < t.length; i++) {
      if (!cov[i]) continue;
      let j = i;
      while (j + 1 < t.length && cov[j + 1]) j++;
      runs.push({ n: j - i + 1, text: t.slice(i, j + 1).map(x => x.w).join(' ') });
      i = j;
    }
    const copied = cov.filter(Boolean).length;
    return { runs, words: t.length, copied, share: t.length ? copied / t.length : 0 };
  }

  const countWords = s => tokens(s).length;
  const countSentences = s => sentences(String(s || '').trim()).filter(x => countWords(x) >= 2).length;

  const CONNECT = ['בנוסף,', 'כמו כן,', 'למשל,', 'לדוגמה,', 'לעומת זאת,', 'אבל', 'לכן', 'כתוצאה מכך,', 'בגלל ש', 'בזכות', 'לאחר מכן', 'בסופו של דבר,', 'לסיכום,', 'חשוב לדעת ש'];
  /* מאגר תכונות של דמויות מופת – שמות עצם (מתאימים לכל מגדר: "בזכות האומץ שלה / שלו") */
  const TRAITS = [
    ['💪 אומץ וגבורה', ['אומץ', 'גבורה', 'תעוזה', 'עמידה מול פחד', 'הקרבה', 'נכונות לסכן את עצמו/ה']],
    ['🧗 נחישות והתמדה', ['נחישות', 'התמדה', 'עקשנות', 'סבלנות', 'כוח רצון', 'אי-ויתור', 'עמידה בקשיים']],
    ['🤝 נתינה ואכפתיות', ['נתינה', 'אכפתיות', 'רגישות', 'חמלה', 'עזרה לזולת', 'צניעות', 'נדיבות']],
    ['💡 חוכמה ויצירתיות', ['סקרנות', 'יצירתיות', 'חוכמה', 'דמיון', 'חשיבה מקורית', 'אהבת למידה', 'כישרון']],
    ['🧭 מנהיגות וחזון', ['מנהיגות', 'חזון', 'אחריות', 'יוזמה', 'השראה', 'פריצת דרך', 'אמונה בדרך']],
    ['⚖️ ערכים', ['יושר', 'צדק', 'אהבת הארץ', 'אהבת אדם', 'נאמנות', 'שוויון', 'חופש']],
  ];
  const CONNECT_RE = /(^|[\s,.])(בנוסף|כמו כן|למשל|לדוגמה|לדוגמא|לעומת זאת|אבל|אך|לכן|כתוצאה מכך|בגלל|משום ש|מכיוון ש|בזכות|בסופו של דבר|לסיכום|חשוב לדעת|מעניין לדעת|יתר על כן|יתרה מזו|כך ש|ואילו|אולם|על כן|עם זאת|קודם כול|לאחר מכן|אחר כך|בעקבות)(?=[\s,.]|$)/g;
  const countConnect = s => (String(s || '').match(CONNECT_RE) || []).length;

  /* צבעי המרקרים: רקע הסימון ומסגרת */
  const COLORS = [
    { bg: '#ffe066', bd: '#c99a00', n: 'צהוב' }, { bg: '#b2f2bb', bd: '#2f9e44', n: 'ירוק' }, { bg: '#a5d8ff', bd: '#1c7ed6', n: 'כחול' },
    { bg: '#fcc2d7', bd: '#d6336c', n: 'ורוד' }, { bg: '#ffc078', bd: '#e8590c', n: 'כתום' }, { bg: '#d0bfff', bd: '#7048e8', n: 'סגול' },
    { bg: '#96f2d7', bd: '#0ca678', n: 'טורקיז' }, { bg: '#e9d8a6', bd: '#8d6e2f', n: 'חום' },
  ];
  const MAX_CATS = COLORS.length, MAX_SRC = 3;

  /* סוגי נושא → קטגוריות מוצעות */
  const TYPES = [
    /* פרויקט דמויות מופת: 4 הראשונות הן ברירת המחדל, השאר – רעיונות */
    { id: 'person', ic: '🧑‍🔬', t: 'דמות', cats: ['ילדות ומשפחה', 'מה עשה / עשתה?', 'קשיים ואתגרים', 'למה היא דמות מופת / פורצת דרך / גיבורה?', 'תכונות וערכים', 'לימודים ודרך', 'פרסים והוקרה', 'עובדות מעניינות'] },
    { id: 'animal', ic: '🦒', t: 'בעל חיים או צמח', cats: ['מראה', 'בית גידול', 'מזון', 'רבייה', 'סכנות ושמירה'] },
    { id: 'place', ic: '🗺️', t: 'מקום', cats: ['מיקום', 'היסטוריה', 'אנשים ותושבים', 'מה מיוחד שם?'] },
    { id: 'event', ic: '📜', t: 'אירוע', cats: ['מתי ואיפה?', 'סיבות', 'מה קרה?', 'תוצאות'] },
    { id: 'thing', ic: '🔭', t: 'תופעה או המצאה', cats: ['מה זה?', 'איך זה עובד?', 'איפה זה קורה / משתמשים?', 'למה זה חשוב?'] },
    { id: 'other', ic: '💡', t: 'משהו אחר', cats: ['מה זה?', 'פרטים חשובים', 'עובדות מעניינות'] },
  ];

  /* ---------- בקרת סימונים: רמז לפי מילים אופייניות לכל קטגוריה ----------
   * רק רמז לילד – הוא מחליט. עובד לפי שם הקטגוריה (גם קטגוריה שהילד כתב, אם השם דומה).
   * מילים בלי ניקוד; תחיליות (ו, ה, ב, ל, מ, ש, כ) מורדות לבד. */
  const HINTS = [
    { re: /ילדות|משפח|נעור/, w: 'נולד נולדה לידה לידתו לידתה הורים הוריו הוריה אב אבא אביו אביה אם אמא אמו אמה אחיו אחיה אחותו אחותה ילדות ילדותו ילדותה ילד ילדה גדל גדלה משפחה משפחת משפחתו משפחתה בגיל התחתן התחתנה נישא נישאה נשוי נשואה אשתו בעלה ילדיו ילדיה בנו בתו נכדים סבא סבתא צעיר צעירה עלה עלתה התגורר התגוררה' },
    { re: /עשה|עשתה|הישג|תרומ|פעל|עבוד/, w: 'הקים הקימה ייסד ייסדה יסד יסדה כתב כתבה המציא המציאה המצאה גילה גילתה תגלית פיתח פיתחה עבד עבדה שימש שימשה הוביל הובילה ניהל ניהלה יצר יצרה בנה בנתה פעל פעלה חיבר חיברה תרם תרמה הצליח הצליחה הישג הישגים ספרים מחקר חקר חקרה הלחין הלחינה צייר ציירה הופיע הופיעה ארגן ארגנה טיפל טיפלה לימד לימדה' },
    { re: /קש|אתגר|מכשול/, w: 'קשה קשים קשיים קושי מחלה מחלתו מחלתה חלה חלתה חולה נפצע נפצעה פציעה מלחמה מלחמת עוני עני ענייה סבל סבלה נכשל נכשלה כישלון נדחה נדחתה התנגד התנגדו התנגדות נאסר נאסרה כלא נכלא נכלאה מאבק נאבק נאבקה איבד איבדה נפטר נפטרה מות יתום יתומה רדיפה נרדף ברח ברחה מגבלה נכות עיוור עיוורת חירש למרות' },
    { re: /מופת|גיבור|פורצ|השרא|ערכ|תכונ|לומד/, w: 'אומץ אמיץ אמיצה נדיב נדיבה עזר עזרה התנדב התנדבה התנדבות השראה ערך ערכים מסירות התמדה נחוש נחושה אכפתיות למען הציל הצילה מסר דוגמה ישר ישרה צנוע צנועה חרוץ חרוצה סבלנות נאמנות מנהיג מנהיגה' },
    { re: /לימוד|למד|השכל|דרך/, w: 'למד למדה לימודים לימודיו לימודיה סטודנט סטודנטית אוניברסיטה אוניברסיטת תואר דוקטורט הוסמך הוסמכה טכניון אקדמיה סיים סיימה ספר תיכון גימנסיה מכללה הכשרה' },
    { re: /פרס|הוקר|כבוד/, w: 'פרס פרסים זכה זכתה הוענק הוענקה כבוד אות מדליה אזרח הוקרה הנצחה שמו שמה נקרא נקראה מונצח נבחר נבחרה תואר' },
  ].map(g => ({ re: g.re, w: new Set(g.w.split(' ')) }));
  const PREF = /^[והבלמשכ]{1,2}/;
  function hintWords(text, catName) {
    const g = HINTS.find(x => x.re.test(String(catName || '')));
    if (!g) return null;
    const out = [];
    for (const { w, n } of tokens(text)) {
      const hit = g.w.has(n) || (n.length > 3 && g.w.has(n.replace(PREF, '')));
      if (hit && !out.includes(w.replace(/[^\p{L}]/gu, ''))) out.push(w.replace(/[^\p{L}]/gu, ''));
    }
    return out;
  }
  /* cats: [{id, t}]. מחזיר { known, fit: [מילים שמתאימות לקטגוריה הנוכחית], other: {id, words} | null } */
  function catHint(text, catId, cats) {
    const cur = cats.find(c => c.id === catId), fit = cur ? hintWords(text, cur.t) : null;
    let other = null;
    for (const c of cats) {
      if (c.id === catId) continue;
      const w = hintWords(text, c.t);
      if (w && w.length && (!other || w.length > other.words.length)) other = { id: c.id, words: w };
    }
    return { known: fit !== null, fit: fit || [], other: fit && fit.length >= (other ? other.words.length : 0) ? null : other };
  }

  /* ---------- קובץ Word (docx) בלי ספריות: zip בלי דחיסה ---------- */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const utf8 = s => new TextEncoder().encode(s);
  function zip(files) {
    const parts = [], central = [];
    let off = 0;
    const u16 = v => [v & 255, (v >>> 8) & 255], u32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
    for (const f of files) {
      const name = utf8(f.name), data = typeof f.data === 'string' ? utf8(f.data) : f.data, crc = crc32(data);
      const head = [...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)];
      parts.push(new Uint8Array([...u32(0x04034b50), ...head]), name, data);
      central.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...head, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), name);
      off += 30 + name.length + data.length;
    }
    const cdSize = central.reduce((a, b) => a + b.length, 0);
    const end = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(cdSize), ...u32(off), ...u16(0)]);
    const all = [...parts, ...central, end], out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
    let p = 0; for (const a of all) { out.set(a, p); p += a.length; }
    return out;
  }
  const xe = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  /* פסקה מימין לשמאל. runs = [{t, b, sz, fill, color}] */
  function wP(runs, o = {}) {
    const rs = (Array.isArray(runs) ? runs : [{ t: runs }]).map(r => `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${r.b ? '<w:b/><w:bCs/>' : ''}${r.color ? `<w:color w:val="${r.color}"/>` : ''}<w:sz w:val="${r.sz || 24}"/><w:szCs w:val="${r.sz || 24}"/>${r.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${r.fill}"/>` : ''}<w:rtl/></w:rPr><w:t xml:space="preserve">${xe(r.t)}</w:t></w:r>`).join('');
    return `<w:p><w:pPr><w:bidi/>${o.center ? '<w:jc w:val="center"/>' : ''}<w:spacing w:after="${o.after == null ? 120 : o.after}" w:line="${o.line || 300}" w:lineRule="auto"/></w:pPr>${rs}</w:p>`;
  }
  /* טבלה: rows = [[{paras:[runs...], fill}]] ; הטבלה מוצגת מימין לשמאל (העמודה הראשונה מימין) */
  function wTable(rows, widths) {
    const bd = '<w:top w:val="single" w:sz="8" w:color="777777"/><w:left w:val="single" w:sz="8" w:color="777777"/><w:bottom w:val="single" w:sz="8" w:color="777777"/><w:right w:val="single" w:sz="8" w:color="777777"/><w:insideH w:val="single" w:sz="6" w:color="999999"/><w:insideV w:val="single" w:sz="6" w:color="999999"/>';
    return `<w:tbl><w:tblPr><w:bidiVisual/><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${bd}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="80" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rows.map((r, ri) => `<w:tr>${ri === 0 ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${r.map((c, ci) => `<w:tc><w:tcPr><w:tcW w:w="${widths[ci]}" w:type="dxa"/>${c.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${c.fill}"/>` : ''}</w:tcPr>${(c.paras.length ? c.paras : [[{ t: '' }]]).map(p => wP(p, { after: 60 })).join('')}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;
  }
  /* body = מחרוזת של פסקאות/טבלאות; landscape לטבלה רחבה */
  function docx(body, o = {}) {
    const W = o.landscape ? [16838, 11906] : [11906, 16838];
    const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="${W[0]}" w:h="${W[1]}"${o.landscape ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000" w:header="500" w:footer="500" w:gutter="0"/><w:bidi/></w:sectPr></w:body></w:document>`;
    return zip([
      { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>' },
      { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
      { name: 'word/document.xml', data: doc },
    ]);
  }
  const hex = c => c.replace('#', '').toUpperCase();

  /* ---------- קישור לוויקיפדיה ---------- */
  /* מחזיר null (לא קישור) / {other: url} (קישור לאתר אחר) / {lang, title, anchor} */
  function wikiLink(q) {
    let t = String(q || '').trim();
    if (!/^(https?:\/\/|www\.|[a-z-]+(\.m)?\.wikipedia\.org\/)/i.test(t)) return null;
    if (!/^https?:\/\//i.test(t)) t = 'https://' + t;
    let u;
    try { u = new URL(t); } catch (e) { return null; }
    const m = u.hostname.toLowerCase().match(/^([a-z-]+)(\.m)?\.wikipedia\.org$/);
    if (!m) return { other: u.href };
    const dec = x => { try { return decodeURIComponent(x); } catch (e) { return x; } };
    let title = u.pathname.startsWith('/wiki/') ? dec(u.pathname.slice(6)) : (u.searchParams.get('title') || '');
    title = title.replace(/_/g, ' ').trim();
    const anchor = dec(u.hash.slice(1)).replace(/_/g, ' ').trim();
    return { lang: m[1], title, anchor };
  }
  /* הפרק שמתאים לעוגן (#ילדות) – אינדקס או 0 */
  function secByAnchor(secs, anchor) {
    if (!anchor) return 0;
    const i = secs.findIndex(s => s.t === anchor || s.t.endsWith(' – ' + anchor));
    return i < 0 ? 0 : i;
  }

  /* ---------- קריאת קובץ Word (docx) – טקסט בלבד ---------- */
  async function unzipEntry(buf, want) {
    const b = new Uint8Array(buf), v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let e = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('not zip');
    let p = v.getUint32(e + 16, true);
    const n = v.getUint16(e + 10, true);
    for (let k = 0; k < n; k++) {
      if (v.getUint32(p, true) !== 0x02014b50) break;
      const meth = v.getUint16(p + 10, true), csz = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
      const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl));
      if (name === want) {
        const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true), data = b.subarray(start, start + csz);
        if (meth === 0) return new TextDecoder().decode(data);
        if (meth !== 8 || typeof DecompressionStream === 'undefined') throw new Error('method');
        const out = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
        return new TextDecoder().decode(out);
      }
      p += 46 + nl + xl + cl;
    }
    throw new Error('no ' + want);
  }
  const unXml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, '&');
  /* XML של document.xml → שורות טקסט (פסקה = שורה, שורה ריקה בין פסקאות) */
  function docxXmlText(xml) {
    const out = [];
    for (const m of String(xml).matchAll(/<w:p[ >][\s\S]*?<\/w:p>|<w:p\/>/g)) {
      const p = m[0];
      const t = (p.match(/<w:t(?: [^>]*)?>[^<]*<\/w:t>|<w:tab\/>|<w:br\/>/g) || []).map(x => x.startsWith('<w:t') && !x.startsWith('<w:tab') ? unXml(x.replace(/<[^>]+>/g, '')) : ' ').join('');
      if (t.trim()) out.push(t.trim());
    }
    return out.join('\n\n');
  }
  async function docxText(buf) { return docxXmlText(await unzipEntry(buf, 'word/document.xml')); }

  root.MEIDA = { cleanLine, parseWiki, parsePlain, units, sentenceRanges, sentences, parenRanges, parenParts, segments, addHL, eraseHL, tokens, sourceIndex, copyRuns, countWords, countSentences, countConnect, CONNECT, TRAITS, COLORS, MAX_CATS, MAX_SRC, TYPES, N, DROP, zip, crc32, docx, wP, wTable, hex, wikiLink, hintWords, catHint, secByAnchor, unzipEntry, docxXmlText, docxText };
})(typeof window !== 'undefined' ? window : globalThis);
