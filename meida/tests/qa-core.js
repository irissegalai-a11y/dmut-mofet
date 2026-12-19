/* בדיקות המנוע של "מהאינטרנט לטקסט מידעי": node meida/tests/qa-core.js */
'use strict';
require('../core.js');
const M = globalThis.MEIDA;
const SAMPLE = require('./sample.js');
let bad = 0;
const seen = new Set();
const ok = (c, msg, key) => { if (!c) { bad++; console.log('✘ ' + msg); } else if (!key || !seen.has(key)) { if (key) seen.add(key); console.log('✔ ' + (key ? msg.split(':')[0] : msg)); } };

/* ניקוי */
ok(M.cleanLine('יונקים[1] ימיים[א] [דרוש מקור].') === 'יונקים ימיים.', 'מסיר הערות שוליים וסימני [דרוש מקור]');
ok(M.cleanLine('אבג ( ; ) דהו') === 'אבג דהו', 'מסיר סוגריים ריקים');
ok(M.cleanLine('א (; ב) ג') === 'א (ב) ג', 'מנקה פסיק/נקודה-פסיק בתחילת סוגריים');

/* פרקים */
const secs = M.parseWiki(SAMPLE.extract);
const titles = secs.map(s => s.t);
ok(titles[0] === 'פתיחה', 'הפתיחה נקראת "פתיחה"');
ok(titles.includes('מראה') && titles.includes('תזונה') && titles.includes('התנהגות'), 'הפרקים הרגילים נשמרים');
ok(titles.includes('תזונה – ציד בלהקה'), 'תת-פרק מקבל את שם הפרק שמעליו');
ok(!titles.some(t => /ראו גם|הערות שוליים|קישורים חיצוניים/.test(t)), 'פרקי ראו גם / הערות / קישורים מוסרים');
const all = JSON.stringify(secs);
ok(!/\[\d\]|דרוש מקור/.test(all), 'אין [1] ו-[דרוש מקור] בטקסט');

/* משפטים */
const s1 = M.sentences(secs[0].paras[0].text);
ok(s1.length === 3, 'הפתיחה מתחלקת ל-3 משפטים (גם עם נקודה בתוך שם מדעי ובסוגריים)');
const s2 = M.sentences('ע. כהן תיאר זאת לראשונה ב-1985. האורך 2.5 מטרים. נכון!');
ok(s2.length === 3 && s2[0].startsWith('ע. כהן'), 'לא חותך אחרי ראשי תיבות ובתוך מספר עשרוני');
const s3 = M.sentences('הם מתקשרים בשריקות! האם הם מבינים? כן.');
ok(s3.length === 3, 'סימני קריאה ושאלה מסיימים משפט');

/* סוגריים */
const pp = M.parenParts('דולפינים (שם מדעי (לטינית): X) הם יונקים (ימיים).');
ok(pp.filter(p => p.par).length === 2 && pp.map(p => p.t).join('') === 'דולפינים (שם מדעי (לטינית): X) הם יונקים (ימיים).', 'סוגריים מקוננים – קטע אחד, בלי לאבד טקסט');

/* טקסט מודבק */
const plain = M.parsePlain('הדולפין\nהדולפין הוא יונק ימי חכם מאוד שחי בכל האוקיינוסים בעולם ומתקשר בשריקות ובנקישות[2].\n\nמזון\nהדולפינים אוכלים בעיקר דגים ודיונונים, והם צדים יחד בלהקות גדולות במים פתוחים ועכורים.\n');
ok(plain.length === 2 && plain[1].t === 'מזון' && !/\[2\]/.test(JSON.stringify(plain)), 'טקסט מודבק: כותרות מזוהות, הערות מוסרות');

/* העתקה */
const idx = M.sourceIndex(secs.map(s => s.paras.map(p => p.text || p.items.join(' ')).join(' ')).join(' '));
const c1 = M.copyRuns('לדעתי הדולפינים ידועים בזכות האינטליגנציה הגבוהה שלהם וזה מדהים', idx);
ok(c1.runs.length === 1 && c1.runs[0].n === 6, 'מזהה רצף של 6 מילים שהועתק');
const c2 = M.copyRuns('הדולפין שוחה מהר כי הגוף שלו ארוך וחלק', idx);
ok(c2.runs.length === 0, 'ניסוח במילים שלי – בלי התראה');
const c3 = M.copyRuns('הדּוֹלְפִינִים יְדוּעִים בִּזְכוּת הָאִינְטֶלִיגֶנְצְיָה הַגְּבוֹהָה', idx);
ok(c3.runs.length === 1, 'ניקוד לא מסתיר העתקה');
const c4 = M.copyRuns('הדולפינים, ידועים — בזכות "האינטליגנציה" הגבוהה!', idx);
ok(c4.runs.length === 1, 'סימני פיסוק לא מסתירים העתקה');

/* ספירות */
ok(M.countWords('אחת, שתיים - שלוש') === 3, 'ספירת מילים');
ok(M.countSentences('משפט ראשון כאן. משפט שני כאן! ועוד משהו') === 3, 'ספירת משפטים');
ok(M.countConnect('בנוסף, הם חכמים. לעומת זאת הכרישים לא. לכן') === 3, 'ספירת מילות קישור');
ok(M.countConnect('הלכנו לבית') === 0, '"לכ" בתוך מילה אינה מילת קישור');
ok(M.TYPES.every(t => t.cats.length >= 3), 'לכל סוג נושא לפחות 3 קטגוריות מוצעות');


/* משפטים כטווחים – מכסים את כל הטקסט ברצף */
for (const sec of secs) for (const u of M.units(sec)) {
  const r = M.sentenceRanges(u.text);
  ok(r.length && r[0][0] === 0 && r[r.length - 1][1] === u.text.length && r.every((x, i) => !i || x[0] === r[i - 1][1]), 'טווחי משפטים רציפים: ' + u.text.slice(0, 20), 'rng');
}

/* קטעים להצגה – הטקסט המחובר שווה בדיוק למקור, סימונים וסוגריים במקומם */
{
  const t = 'דולפינים (שם מדעי: X) הם יונקים. הם חיים בלהקות (קבוצות) גדולות! נכון?';
  const hls = [{ id: 'a', s: 4, e: 30, cat: 'c1' }, { id: 'b', s: 50, e: 60, cat: 'c2' }];
  const seg = M.segments(t, hls);
  const joined = seg.map(sn => sn.parts.map(p => t.slice(p.s, p.e)).join('')).join('');
  ok(joined === t, 'קטעים: הטקסט נשמר בדיוק');
  ok(seg.length === 3, 'קטעים: 3 משפטים');
  const hlText = seg.flatMap(sn => sn.parts).filter(p => p.hl && p.hl.id === 'a').map(p => t.slice(p.s, p.e)).join('');
  ok(hlText === t.slice(4, 30), 'קטעים: סימון שחוצה סוף משפט מתחלק נכון');
  ok(seg[0].parts.some(p => p.par && t.slice(p.s, p.e) === '(שם מדעי: X)'), 'קטעים: סוגריים מזוהים');
  // אקראי: 500 טקסטים וסימונים
  let okAll = true;
  for (let n = 0; n < 500; n++) {
    const u = M.units(secs[n % secs.length])[0].text;
    let list = [];
    for (let k = 0; k < 4; k++) { const a = Math.floor(Math.random() * u.length), b = Math.min(u.length, a + 1 + Math.floor(Math.random() * 40)); list = M.addHL(list, { id: 'h' + k, src: 't', sec: 0, u: 0, s: a, e: b, cat: 'c' }, u); }
    const sg = M.segments(u, list), j = sg.map(sn => sn.parts.map(p => u.slice(p.s, p.e)).join('')).join('');
    const ov = list.some((x, i) => list.some((y, k) => k > i && x.s < y.e && y.s < x.e));
    if (j !== u || ov || list.some(h => h.text !== u.slice(h.s, h.e) || /^\s|\s$/.test(h.text))) okAll = false;
  }
  ok(okAll, 'קטעים וסימונים אקראיים (500): טקסט שלם, בלי חפיפות, בלי רווחים בקצוות');
}

/* סימונים */
{
  const t = 'אחת שתיים שלוש ארבע חמש';
  let L = M.addHL([], { id: 1, src: 't', sec: 0, u: 0, s: 0, e: 9, cat: 'a' }, t);
  L = M.addHL(L, { id: 2, src: 't', sec: 0, u: 0, s: 4, e: 14, cat: 'b' }, t);
  ok(L.length === 1 && L[0].id === 2 && L[0].text === 'שתיים שלוש', 'סימון חדש מחליף סימון חופף');
  L = M.addHL(L, { id: 3, src: 't', sec: 0, u: 1, s: 4, e: 14, cat: 'b' }, t);
  ok(L.length === 2, 'סימון ביחידה אחרת לא נמחק');
  L = M.addHL(L, { id: 4, src: 't', sec: 0, u: 0, s: 3, e: 4, cat: 'b' }, t);
  ok(L.length === 2, 'סימון של רווח בלבד – לא נוסף');
  L = M.eraseHL(L, { src: 't', sec: 0, u: 0, s: 6, e: 7 });
  ok(L.length === 1 && L[0].id === 3, 'מחיקה בתוך סימון מוחקת אותו');
}

/* docx – קובץ zip תקין */
{
  const body = M.wP([{ t: 'כותרת & <בדיקה>', b: true }]) + M.wTable([[{ paras: [[{ t: 'קטגוריה' }]] }, { paras: [[{ t: 'טקסט 1' }]] }], [{ fill: 'FFE066', paras: [[{ t: 'ילדות' }]] }, { paras: [] }]], [2600, 6000]);
  const z = M.docx(body, { landscape: true });
  const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
  const f = path.join(os.tmpdir(), 'meida-qa.docx');
  fs.writeFileSync(f, z);
  const py = cp.spawnSync('python3', ['-I', '-c', 'import zipfile,sys,xml.dom.minidom as m;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;[m.parseString(z.read(n)) for n in z.namelist()];print(sorted(z.namelist()));print(z.read("word/document.xml").decode())', f], { encoding: 'utf8' });
  ok(py.status === 0 && py.stdout.includes('word/document.xml') && py.stdout.includes('כותרת &amp; &lt;בדיקה&gt;') && py.stdout.includes('w:bidiVisual'), 'docx: zip תקין, XML תקין, עברית ותווים מיוחדים, טבלה מימין לשמאל ' + (py.stderr || '').slice(0, 200));
  ok(M.crc32(new TextEncoder().encode('123456789')) === 0xcbf43926, 'CRC32 נכון');
}

// קישורים
{
  const L = q => JSON.stringify(M.wikiLink(q));
  ok(M.wikiLink('חנה סנש') === null, 'שם (לא קישור) – חיפוש רגיל');
  ok(L('https://he.wikipedia.org/wiki/%D7%97%D7%A0%D7%94_%D7%A1%D7%A0%D7%A9#%D7%99%D7%9C%D7%93%D7%95%D7%AA') === JSON.stringify({ lang: 'he', title: 'חנה סנש', anchor: 'ילדות' }), 'קישור לערך עם פרק');
  ok(M.wikiLink('he.m.wikipedia.org/wiki/חנה_סנש').title === 'חנה סנש', 'קישור מהטלפון בלי https');
  ok(M.wikiLink('https://he.wikipedia.org/w/index.php?title=%D7%97%D7%A0%D7%94&oldid=1').title === 'חנה', 'קישור index.php?title=');
  ok(M.wikiLink('https://en.wikipedia.org/wiki/X').lang === 'en', 'ויקיפדיה בשפה אחרת');
  ok(M.wikiLink('www.example.org/a').other === 'https://www.example.org/a', 'אתר אחר');
  const sx = M.parseWiki(SAMPLE.extract);
  ok(sx[M.secByAnchor(sx, 'מראה')].t === 'מראה' && M.secByAnchor(sx, 'אין כזה') === 0 && M.secByAnchor(sx, '') === 0, 'פרק לפי עוגן');
}
// בקרת סימונים – רמזים לפי מילים
{
  const cats = ['ילדות ומשפחה', 'מה עשה / עשתה?', 'קשיים ואתגרים', 'למה היא דמות מופת / פורצת דרך / גיבורה?'].map((t, i) => ({ id: 'c' + i, t }));
  let h = M.catHint('היא נולדה בכפר קטן ליד הים, ואביה היה דייג.', 'c1', cats);
  ok(h.known && !h.fit.length && h.other && h.other.id === 'c0' && h.other.words.includes('נולדה'), 'רמז: לידה ואבא → ילדות ומשפחה');
  h = M.catHint('בשנת 1950 הקימה את בית הספר הראשון לאחיות.', 'c1', cats);
  ok(h.fit.includes('הקימה') && !h.other, 'רמז: "הקימה" מתאים ל"מה עשתה"');
  h = M.catHint('למרות מחלתה, המשיכה לעבוד.', 'c2', cats);
  ok(h.fit.length === 2 && !h.other, 'רמז: תחיליות ("למרות", "מחלתה") → קשיים');
  h = M.catHint('הבית היה כחול.', 'c0', cats);
  ok(h.known && !h.fit.length && !h.other, 'רמז: בלי מילים מוכרות – בלי רמז');
  h = M.catHint('היא נולדה בכפר.', 'x', [{ id: 'x', t: 'מראה' }, { id: 'y', t: 'מזון' }]);
  ok(!h.known && !h.other, 'רמז: קטגוריה לא מוכרת – בלי רמז');
}
// קריאת Word: בלי דחיסה (מהכלי עצמו) ועם דחיסה (python zipfile)
(async () => {
  const z = M.docx(M.wP([{ t: 'ילדות' }]) + M.wP([{ t: 'היא נולדה ' }, { t: 'בעיר & גדלה.' }]));
  ok(await M.docxText(z) === 'ילדות\n\nהיא נולדה בעיר & גדלה.', 'Word בלי דחיסה');
  const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
  const f = path.join(os.tmpdir(), 'meida-qa-defl.docx');
  const xml = '<w:document xmlns:w="x"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>ילדות</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">היא נולדה </w:t></w:r><w:r><w:tab/><w:t>&amp; גדלה &#1488;.</w:t></w:r></w:p><w:p/></w:body></w:document>';
  const py = cp.spawnSync('python3', ['-I', '-c', 'import zipfile,sys;z=zipfile.ZipFile(sys.argv[1],"w",zipfile.ZIP_DEFLATED);z.writestr("[Content_Types].xml","<a/>");z.writestr("word/document.xml",sys.argv[2]);z.close()', f, xml]);
  ok(py.status === 0 && await M.docxText(fs.readFileSync(f)) === 'ילדות\n\nהיא נולדה  & גדלה א.', 'Word עם דחיסה, טאב וישויות');
  let threw = false; try { await M.docxText(new TextEncoder().encode('not a zip')); } catch (e) { threw = true; }
  ok(threw, 'קובץ שאינו Word – שגיאה (לא קריסה שקטה)');
  console.log(bad ? `\n✘ ${bad} נכשלו` : '\n✔ הכול עבר');
  process.exit(bad ? 1 : 0);
})();
