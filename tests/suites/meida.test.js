/* מהאינטרנט לטקסט מידעי (meida.html): כל המסלול – קטגוריות, שני טקסטים (ויקיפדיה מדומה + הדבקה), סימון במרקרים
 * (לחיצה על משפט, גרירה / בחירה בטלפון, החלפת צבע, מחיקה, ביטול, מילה קשה), טבלת המיפוי והורדת Word, כתיבה עם זיהוי העתקה
 * ושני מקורות, בדיקה, הורדת הטקסט, קובץ עבודה (שמירה ופתיחה), שמירה במכשיר, בלי רשת חוץ מוויקיפדיה; מחשב וטלפון.
 * node tests/suites/meida.test.js [--shots=/path] */
'use strict';
/* בלי LANG הדפדפן מחליף שם קובץ בעברית ב-download (רק בסביבת הבדיקה) */
if (!process.env.LANG) process.env.LANG = 'C.UTF-8';
const H = require('../lib/harness');
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const SAMPLE = require('../../meida/tests/sample.js');
const SHOTS = (process.argv.find(a => a.startsWith('--shots=')) || '').slice(8);
const PASTE = 'הדולפין הוא יונק ימי[3] חכם מאוד. הוא חי בכל האוקיינוסים בעולם ומתקשר בשריקות ובנקישות.\n\nמזון\nהדולפינים אוכלים בעיקר דגים ודיונונים. הם צדים יחד בלהקות גדולות במים פתוחים ועכורים.';

async function fakeWiki(p, log) {
  await p.route(/^https:\/\/he\.wikipedia\.org\/w\/api\.php/, route => {
    const u = new URL(route.request().url());
    log.push(u.searchParams.get('gsrsearch') || u.searchParams.get('titles'));
    const body = u.searchParams.get('generator') === 'search'
      ? { query: { pages: [{ title: 'פירושון', index: 0, pageprops: { disambiguation: '' }, extract: 'דף פירושונים' }, { title: SAMPLE.title, index: 1, extract: 'דולפינאים הם משפחה של יונקים ימיים.' }, { title: 'דולפין הנהרות', index: 2, extract: 'משפחה אחרת.' }] } }
      : { query: { pages: [{ title: SAMPLE.title, extract: SAMPLE.extract, fullurl: 'https://he.wikipedia.org/wiki/x' }] } };
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  });
}
/* בחירת טקסט בקורא: המחרוזת needle בתוך היחידה – מחזיר את המחרוזת שנבחרה */
async function selectText(p, needle) {
  return p.evaluate(nd => {
    const units = [...document.querySelectorAll('#reader .unit')], u = units.find(x => x.textContent.includes(nd));
    const at = u.textContent.indexOf(nd), w = document.createTreeWalker(u, NodeFilter.SHOW_TEXT);
    let n, pos = 0, sN, sO, eN, eO;
    while ((n = w.nextNode())) {
      const L = n.textContent.length;
      if (sN == null && at < pos + L) { sN = n; sO = at - pos; }
      if (sN != null && at + nd.length <= pos + L) { eN = n; eO = at + nd.length - pos; break; }
      pos += L;
    }
    const r = document.createRange(); r.setStart(sN, sO); r.setEnd(eN, eO);
    getSelection().removeAllRanges(); getSelection().addRange(r);
    return String(getSelection());
  }, needle);
}
const catOf0 = st => st.cats.some(c => c.id === st.active);
function checkDocx(file, must) {
  const py = cp.spawnSync('python3', ['-I', '-c', 'import zipfile,sys,xml.dom.minidom as m;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;[m.parseString(z.read(n)) for n in z.namelist()];print(z.read("word/document.xml").decode())', file], { encoding: 'utf8' });
  return py.status === 0 && must.every(t => py.stdout.includes(t));
}

(async () => {
  const R = H.reporter('מהאינטרנט לטקסט מידעי');
  const s = await H.serve(), b = await H.browser();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'meida-'));

  for (const dev of [{ name: 'מחשב', w: 1280, h: 900 }, { name: 'טלפון', w: 390, h: 820, m: 1 }]) {
    const ctx = await H.context(b, { width: dev.w, height: dev.h, mobile: !!dev.m, touch: !!dev.m });
    const p = await H.page(ctx), log = [], other = [];
    p.on('request', r => { const u = r.url(); if (!u.startsWith(s.url) && !/he\.wikipedia\.org|fonts\.(googleapis|gstatic)\.com/.test(u)) other.push(u); });
    await fakeWiki(p, log);
    await p.goto(s.url + '/meida.html'); await p.waitForSelector('#topic');
    const T = dev.name + ': ';
    const hScroll = async where => R.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), T + 'גלילה אופקית – ' + where);
    const S = () => p.evaluate(() => JSON.parse(JSON.stringify(MEIDAAPP.S)));
    let st0;

    // 1. נושא וקטגוריות
    await hScroll('נושא');
    const def = await p.$$eval('[data-cat]', x => x.map(e => e.value));
    R.ok(def.join('|') === 'ילדות ומשפחה|מה עשה / עשתה?|קשיים ואתגרים|למה היא דמות מופת / פורצת דרך / גיבורה?', T + 'ברירת מחדל – קטגוריות של דמות מופת: ' + def.join('|'));
    R.ok(await p.isVisible('[data-cadd="תכונות וערכים"]') && !(await p.$('.types')), T + 'רעיונות לקטגוריות, בלי בחירת סוג נושא');
    await p.fill('#topic', 'הדולפין');
    const names = ['מראה', 'בית גידול', 'מזון', 'רבייה'];
    for (let i = 0; i < 4; i++) await p.fill(`[data-cat] >> nth=${i}`, names[i]);
    const cats0 = await p.$$eval('[data-cat]', x => x.map(e => e.value));
    R.ok((await S()).cats.map(c => c.t).join('|') === names.join('|'), T + 'שינוי שמות הקטגוריות: ' + cats0.join('|'));
    await p.click('[data-cadd=""]'); await p.keyboard.type('התנהגות');
    R.ok((await S()).cats.length === 5, T + 'הוספת קטגוריה משלי');
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/meida-1-${dev.name}.png`, fullPage: true });
    await p.click('.rnav [data-go="2"]');

    // 2. טקסטים
    await p.fill('#wq', 'דולפין'); await p.click('#wikiForm button[type=submit]');
    await p.waitForSelector('.ri');
    const titles = await p.$$eval('.ri b', x => x.map(e => e.textContent));
    R.ok(titles.length === 2 && !titles.includes('פירושון'), T + 'תוצאות בלי דף פירושונים: ' + titles);
    await p.click('.ri >> nth=0'); await p.waitForSelector('.srccard');
    // קישור לאתר אחר → הסבר והעברה להדבקה עם הקישור כמקור
    await p.click('[data-tab="wiki"]');
    await p.fill('#wq', 'https://www.example.org/dolphins'); await p.click('#wikiForm button[type=submit]');
    await p.waitForSelector('#toPaste');
    R.ok((await p.textContent('#results')).includes('אי אפשר לטעון טקסט אוטומטית'), T + 'קישור לאתר אחר – הסבר');
    await p.click('#toPaste');
    R.ok(await p.isVisible('#pText') && await p.inputValue('#pSrc') === 'https://www.example.org/dolphins', T + 'הקישור נרשם כמקור בהדבקה');
    await p.fill('#pTitle', 'הדולפין – אתר החי'); await p.fill('#pSrc', 'אתר החי'); await p.fill('#pText', PASTE);
    await p.click('#pGo');
    await p.waitForFunction(() => document.querySelectorAll('.srccard').length === 2);
    // הדבקה בכמה פעמים: הקטע הבא נכנס לאותו טקסט
    R.ok(await p.isVisible('#pText') && await p.inputValue('#pTo') === (await S()).srcs[1].id && await p.inputValue('#pText') === '', T + 'אחרי הוספה – מוכן לקטע נוסף לאותו טקסט');
    const n0 = (await S()).srcs[1].secs.length;
    await p.fill('#pHead', 'משחק'); await p.fill('#pText', 'דולפינים אוהבים לשחק עם גלים ועם אצות. לפעמים הם קופצים מעל המים כמה פעמים ברצף.');
    await p.click('#pGo');
    await p.waitForFunction(n => MEIDAAPP.S.srcs[1].secs.length === n + 1, n0);
    st0 = await S();
    R.ok(st0.srcs.length === 2 && st0.srcs[1].secs[n0].t === 'משחק' && (await p.textContent('#addMsg')).includes('נוסף לטקסט 2'), T + 'קטע נוסף נכנס לאותו טקסט: ' + st0.srcs[1].secs.map(x => x.t).join(' | '));
    await p.fill('#pText', 'דולפינים אוהבים לשחק עם גלים ועם אצות. לפעמים הם קופצים מעל המים כמה פעמים ברצף.');
    p.once('dialog', d => d.accept()); await p.click('#pGo');
    R.ok((await S()).srcs[1].secs.length === n0 + 1, T + 'אותו קטע פעמיים – לא נוסף');
    await p.click('.srccard >> nth=1 >> summary');
    await p.click(`[data-pdel="${st0.srcs[1].id}|${n0}"]`); await p.click('#askDlg [data-a="1"]');
    R.ok((await S()).srcs[1].secs.length === n0, T + 'מחיקת קטע');
    await hScroll('טקסטים');
    // הדפסה ידנית: הטקסטים נקיים + טבלת מיפוי ריקה
    { const [dls] = await Promise.all([p.waitForEvent('download'), p.click('#dlSrcs')]);
      const fs2 = path.join(tmp, (dev.m ? 'm' : 'd') + '-srcs.docx'); await dls.saveAs(fs2);
      R.ok(checkDocx(fs2, ['טקסט 1', 'טקסט 2', 'w:br w:type="page"', 'טבלת מיפוי']) && !/\[\d\]/.test(require('child_process').execFileSync('python3', ['-I', '-c', 'import zipfile,sys;print(zipfile.ZipFile(sys.argv[1]).read("word/document.xml").decode())', fs2]).toString()), T + 'הטקסטים כקובץ Word נקי');
      await p.emulateMedia({ media: 'print' });
      const pp = await p.evaluate(() => ({ n: document.querySelectorAll('#printArea .ptext').length, blank: document.querySelectorAll('#printArea table.blank tbody tr').length, txt: document.querySelector('#printArea').textContent }));
      R.ok(pp.n === 3 && pp.blank === 5 && !/\[\d\]|דרוש מקור/.test(pp.txt), T + 'הדפסת הטקסטים: ' + JSON.stringify({ n: pp.n, blank: pp.blank }));
      await p.emulateMedia({ media: 'screen' });
      await p.uncheck('#mTable');
      R.ok(await p.evaluate(() => !document.querySelector('#printArea table.blank')), T + 'הדפסה בלי טבלה ריקה');
      await p.check('#mTable'); }
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/meida-2-${dev.name}.png`, fullPage: true });
    await p.click('.rnav [data-go="3"]');

    // 3. סימון
    await p.waitForSelector('#reader');
    await hScroll('סימון');
    const toc = await p.$$eval('.toc .chip', x => x.map(e => e.textContent.trim()));
    R.ok(toc[0] === 'פתיחה' && !toc.some(t => /ראו גם|הערות/.test(t)), T + 'פרקים: ' + toc.join(' | '));
    R.ok(!/\[\d\]|דרוש מקור/.test(await p.textContent('#reader')), T + 'נשארו הערות שוליים');
    const catId = async name => (await S()).cats.find(c => c.t === name).id;
    await p.click('#reader .sn >> nth=0');
    let st = await S();
    R.ok(st.hls.length === 1 && st.hls[0].cat === await catId('מראה') && st.hls[0].text.startsWith('דולפינאים'), T + 'לחיצה על משפט מסמנת אותו במרקר הפעיל');
    R.ok(await p.$$eval('#reader .seg.hl', x => x.length) >= 1, T + 'הסימון נצבע');
    await p.click(`[data-mk="${await catId('התנהגות')}"]`);
    await p.click('#reader .seg.hl >> nth=0');
    R.ok((await S()).hls[0].cat === await catId('התנהגות'), T + 'החלפת צבע של סימון');
    await p.click('#reader .seg.hl >> nth=0');
    R.ok((await S()).hls.length === 0, T + 'לחיצה עם אותו מרקר מוחקת');
    await p.click('#undo');
    R.ok((await S()).hls.length === 1, T + '"ביטול" מחזיר את הסימון');
    await p.click(`[data-mk="${await catId('מראה')}"]`);
    await p.click('.toc .chip:has-text("מראה")');
    const want = await selectText(p, 'גוף ארוך וחלק');
    if (dev.m) {
      await p.waitForSelector('#selBtn:not([hidden])', { timeout: 3000 }).catch(() => {});
      R.ok(await p.isVisible('#selBtn'), T + 'כפתור "סימון" לא הופיע אחרי בחירה בטלפון');
      await p.click('#selBtn');
    } else await p.dispatchEvent('#reader', 'mouseup');
    await p.waitForTimeout(150);
    st = await S();
    R.ok(st.hls.some(h => h.text === want), T + 'סימון קטע שנבחר: ' + JSON.stringify(st.hls.map(h => h.text)));
    await p.click('[data-mode="word"]');
    await p.click('.toc .chip:has-text("תזונה")');
    await selectText(p, 'אקולוקציה');
    if (dev.m) { await p.waitForSelector('#selBtn:not([hidden])', { timeout: 3000 }).catch(() => {}); await p.click('#selBtn'); } else await p.dispatchEvent('#reader', 'mouseup');
    await p.waitForTimeout(150);
    R.ok((await S()).words.some(w => w.w === 'אקולוקציה'), T + 'מילה קשה נוספה');
    await p.fill('[data-wm="0"]', 'מציאת דברים בעזרת הד');
    await p.click(`[data-mk="${await catId('מזון')}"]`);
    await p.click('#reader .sn >> nth=0');
    await p.click('.stab >> nth=1');
    const rt2 = await p.textContent('#reader');
    R.ok(rt2.includes('יונק ימי חכם') && !rt2.includes('[3]'), T + 'טקסט 2 נקי');
    await p.click(`[data-mk="${await catId('בית גידול')}"]`);
    await p.click('#reader .sn >> nth=1');
    await p.click('.toc .chip:has-text("מזון")');
    await p.click(`[data-mk="${await catId('מזון')}"]`);
    await p.click('#reader .sn >> nth=0');
    st = await S();
    R.ok(st.hls.length === 5 && new Set(st.hls.map(h => h.src)).size === 2, T + '5 סימונים משני טקסטים: ' + st.hls.length);
    R.ok(await p.$$eval('table.mini tr', x => x.length) === 6, T + 'טבלה קטנה בצד: שורה לכל קטגוריה');
    // הקראה בלי קול עברי – הודעה ברורה (בדפדפן הבדיקה אין קולות)
    if (await p.$('#say')) {
      await p.evaluate(() => { speechSynthesis.getVoices = () => []; });
      await p.click('#say');
      await p.waitForSelector('#sayMsg:not([hidden])', { timeout: 4000 }).catch(() => {});
      R.ok((await p.textContent('#sayMsg')).includes('אין קול שמקריא בעברית'), T + 'הקראה בלי קול עברי – הודעה');
    }
    // עריכת קטגוריות במסך הסימון: שינוי שם, הוספה, מחיקה
    await p.click('#catEdit');
    await p.waitForSelector('.catpanel');
    const mzon = await catId('מזון');
    await p.fill(`.catpanel [data-cat="${mzon}"]`, 'מה הם אוכלים'); await p.press(`.catpanel [data-cat="${mzon}"]`, 'Tab');
    st = await S();
    R.ok(st.cats.find(c => c.id === mzon).t === 'מה הם אוכלים' && (await p.textContent(`[data-mk="${mzon}"]`)).includes('מה הם אוכלים') && st.hls.filter(h => h.cat === mzon).length === 2, T + 'עריכת קטגוריות: שינוי שם מעדכן את המרקר והסימונים נשארים');
    await p.fill(`.catpanel [data-cat="${mzon}"]`, 'מזון'); await p.press(`.catpanel [data-cat="${mzon}"]`, 'Tab');
    const nCats = st.cats.length;
    await p.click('.catpanel [data-cadd]:not([data-cadd=""]) >> nth=0');
    st = await S();
    const added = st.cats[st.cats.length - 1];
    R.ok(st.cats.length === nCats + 1 && st.active === added.id && await p.isVisible(`[data-mk="${added.id}"]`), T + 'עריכת קטגוריות: הוספה – מרקר חדש ופעיל');
    await p.click(`.catpanel [data-cdel="${added.id}"]`);
    st = await S();
    R.ok(st.cats.length === nCats && !(await p.$(`[data-mk="${added.id}"]`)) && catOf0(st), T + 'עריכת קטגוריות: מחיקה');
    await hScroll('עריכת קטגוריות');
    await p.click('#catDone');
    R.ok(!(await p.$('.catpanel')), T + 'עריכת קטגוריות: סיום סוגר את הלוח');
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/meida-3-${dev.name}.png`, fullPage: !dev.m });
    await p.click('.rside [data-go="4"]');

    // 4. טבלת המיפוי
    await p.waitForSelector('table.map');
    await hScroll('טבלה');
    const head = await p.$$eval('#app table.map thead th', x => x.map(e => e.textContent));
    R.ok(head.length === 3 && head[0] === 'קטגוריה' && head[1].startsWith('טקסט 1') && head[2].startsWith('טקסט 2'), T + 'כותרות הטבלה: ' + head.join(' | '));
    const rows = await p.$$eval('#app table.map tbody tr', x => x.map(r => [...r.children].map(c => c.textContent.trim())));
    const rowOf = n => rows.find(r => r[0] === n) || ['', '', ''];
    R.ok(rows.length === 5 && rows[0][0] === 'מראה', T + 'שורה לכל קטגוריה');
    R.ok(rowOf('מזון')[1].includes('הדולפינים ניזונים') && rowOf('מזון')[2].includes('הדולפינים אוכלים'), T + 'מזון – מידע משני הטקסטים בעמודות הנכונות');
    R.ok(rowOf('בית גידול')[2].includes('הוא חי בכל האוקיינוסים') && rowOf('בית גידול')[1] === '—', T + 'בית גידול – רק בטקסט 2');
    R.ok(rowOf('מראה')[1].includes('גוף ארוך וחלק') && rowOf('התנהגות')[1].includes('דולפינאים'), T + 'מראה והתנהגות בטקסט 1');
    R.ok(await p.$eval('#app table.map tbody tr', r => { const th = r.children[0].getBoundingClientRect(); return [...r.children].slice(1).every(td => td.getBoundingClientRect().right <= th.left + 1); }), T + 'הקטגוריות בצד ימין');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#dlTable')]);
    const f1 = path.join(tmp, (dev.m ? 'm' : 'd') + '-table.docx'); await dl.saveAs(f1);
    R.ok(/\.docx$/.test(dl.suggestedFilename()) && checkDocx(f1, ['טבלת מיפוי – הדולפין', 'w:bidiVisual', 'הדולפינים ניזונים', 'w:orient="landscape"', 'FFE066']), T + 'קובץ Word של הטבלה: ' + dl.suggestedFilename());
    await p.emulateMedia({ media: 'print' });
    const pv = await p.evaluate(() => ({ app: getComputedStyle(document.querySelector('#app')).display, pa: getComputedStyle(document.querySelector('#printArea')).display, t: document.querySelectorAll('#printArea table.map tbody tr').length }));
    R.ok(pv.app === 'none' && pv.pa === 'block' && pv.t === 5, T + 'הדפסת הטבלה: ' + JSON.stringify(pv));
    if (!dev.m) { const pdf = path.join(tmp, 'table.pdf'); await p.pdf({ path: pdf, preferCSSPageSize: true }); R.ok(fs.statSync(pdf).size > 3000, T + 'PDF של הטבלה'); }
    await p.emulateMedia({ media: 'screen' });
    // בקרת סימונים: עוברים על כל סימון – מתאים / קטגוריה אחרת
    R.ok((await p.textContent('.stage')).includes('עוד לא בדקתם את הסימונים'), T + 'הודעה: עוד לא בדקתם את הסימונים');
    await p.click('#rvStart');
    await p.waitForSelector('.rvcard');
    await hScroll('בדיקת סימונים');
    let rs = await S();
    const firstTxt = await p.textContent('.rvtext mark');
    R.ok(rs.hls.some(h => h.text === firstTxt) && (await p.textContent('.rvq')).includes('מראה'), T + 'בדיקה: מוצג הסימון הראשון והקטגוריה שלו: ' + firstTxt.slice(0, 30));
    await p.click('#rvYes');
    rs = await S();
    R.ok(rs.hls.filter(h => h.ok).length === 1 && rs.hls.find(h => h.text === firstTxt).ok, T + 'בדיקה: "כן, מתאים" מסמן כנבדק');
    const secondTxt = await p.textContent('.rvtext mark');
    const h2 = rs.hls.find(h => h.text === secondTxt), cat2 = h2 && h2.cat;
    R.ok(h2 && secondTxt !== firstTxt, T + 'בדיקה: עוברים לסימון הבא');
    await p.click('#rvMove');
    const to = (await p.$$eval('[data-rvto]', x => x.map(e => e.dataset.rvto)))[0];
    await p.click(`[data-rvto="${to}"]`);
    rs = await S();
    R.ok(rs.hls.find(h => h.id === h2.id).cat === to && rs.hls.find(h => h.id === h2.id).ok, T + 'בדיקה: העברה לקטגוריה אחרת');
    await p.click('[data-rvgo] >> text=הקודם');
    for (let k = 0; k < 6 && (await p.textContent('.rvtext mark')) !== secondTxt; k++) await p.click('[data-rvgo] >> text=הקודם');
    await p.click('#rvMove'); await p.click(`[data-rvto="${cat2}"]`);
    R.ok((await S()).hls.find(h => h.id === h2.id).cat === cat2, T + 'בדיקה: אפשר לחזור לסימון ולהחזיר אותו');
    for (let k = 0; k < 6 && await p.$('#rvYes'); k++) await p.click('#rvYes');
    await p.waitForSelector('.rvdone');
    rs = await S();
    R.ok(rs.hls.length === 5 && rs.hls.every(h => h.ok), T + 'בדיקה: כל הסימונים נבדקו – ' + rs.hls.filter(h => h.ok).length);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/meida-4b-${dev.name}.png`, fullPage: true });
    await p.click('#rvClose');
    await p.waitForSelector('table.map');
    R.ok(await p.$$eval('#app table.map .okm', x => x.length) === 5 && (await p.textContent('.stage')).includes('בדקתם את כל הסימונים'), T + 'בדיקה: ✓ בטבלה לכל סימון');
    // אשכולות חשיבה
    await p.click('[data-v4="clu"]');
    await p.waitForSelector('.clu');
    const cMr = await catId('מראה');
    R.ok(await p.$$eval('#app .clucard', x => x.length) === 5, T + 'אשכולות: אשכול לכל קטגוריה');
    await p.fill(`[data-badd="${cMr}"]`, 'גוף חלק'); await p.press(`[data-badd="${cMr}"]`, 'Enter');
    await p.fill(`[data-badd="${cMr}"]`, 'שוחה מהר'); await p.click(`[data-bgo="${cMr}"]`);
    await p.fill(`[data-badd="${cMr}"]`, 'זה משפט ארוך מאוד מאוד מדי בשביל אשכול חשיבה קצר שיש בו הרבה יותר משתים עשרה מילים'); await p.press(`[data-badd="${cMr}"]`, 'Enter');
    let sc = await S();
    R.ok(sc.clu[cMr].map(b => b.t).join('|') === 'גוף חלק|שוחה מהר' && (await p.textContent('.stage')).includes('ארוך מדי'), T + 'אשכולות: הוספה, ומשפט ארוך נחסם');
    R.ok(await p.$$eval('#app .bub', x => x.length) === 2, T + 'אשכולות: הבועות מוצגות');
    await hScroll('אשכולות');
    await p.click(`[data-bdel^="${cMr}|"] >> nth=1`);
    sc = await S();
    R.ok(sc.clu[cMr].length === 1, T + 'אשכולות: מחיקה');
    { const n0 = await p.evaluate(c => (MEIDAAPP.S.clu[c] || []).length, cMr);
      await p.click(`#app .clucard:has([data-badd="${cMr}"]) details.traitbank summary`); await p.click(`#app [data-btrait^="${cMr}|"] >> nth=0`);
      R.ok(await p.evaluate(c => MEIDAAPP.S.clu[c].some(b => b.t === 'אומץ'), cMr) && await p.evaluate(c => MEIDAAPP.S.clu[c].length, cMr) === n0 + 1, T + 'מאגר תכונות: לחיצה מוסיפה בועה');
      }
    const [dlc] = await Promise.all([p.waitForEvent('download'), p.click('#dlClu')]);
    const fc = path.join(tmp, (dev.m ? 'm' : 'd') + '-clu.docx'); await dlc.saveAs(fc);
    R.ok(checkDocx(fc, ['אשכולות חשיבה', 'גוף חלק', 'w:bidiVisual']), T + 'אשכולות: קובץ Word');
    const isPng = f => { const b = fs.readFileSync(f); return b.length > 5000 && b.slice(1, 4).toString() === 'PNG'; };
    const [dlp] = await Promise.all([p.waitForEvent('download'), p.click('#pngClu')]);
    const fp = path.join(tmp, (dev.m ? 'm' : 'd') + '-clu.png'); await dlp.saveAs(fp);
    R.ok(/\.png$/.test(dlp.suggestedFilename()) && isPng(fp), T + 'אשכולות: תמונה PNG: ' + dlp.suggestedFilename());
    if (SHOTS) fs.copyFileSync(fp, `${SHOTS}/clu-${dev.name}.png`);
    await p.emulateMedia({ media: 'print' });
    R.ok(await p.evaluate(() => document.querySelectorAll('#printArea .clucard').length) === 5, T + 'אשכולות: הדפסה');
    await p.emulateMedia({ media: 'screen' });
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/meida-4c-${dev.name}.png`, fullPage: true });
    await p.click('[data-v4="tbl"]'); await p.waitForSelector('table.map');
    { const [dlt] = await Promise.all([p.waitForEvent('download'), p.click('#pngTable')]);
      const ft = path.join(tmp, (dev.m ? 'm' : 'd') + '-table.png'); await dlt.saveAs(ft);
      const b = fs.readFileSync(ft); R.ok(b.length > 5000 && b.slice(1, 4).toString() === 'PNG', T + 'טבלה: תמונה PNG');
      if (SHOTS) fs.copyFileSync(ft, `${SHOTS}/table-${dev.name}.png`); }
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/meida-4-${dev.name}.png`, fullPage: true });
    await p.click('.rnav [data-go="5"]');

    // 5. כתיבה
    await p.waitForSelector('#dTitle');
    await hScroll('כתיבה');
    st = await S();
    const id = n => st.cats.find(c => c.t === n).id;
    R.ok(await p.isVisible('details.merge .msteps') && (await p.textContent('details.merge')).includes('מה דומה?'), T + 'הנחיה לשילוב שני טקסטים מוצגת');
    // תבנית כתיבה: מזון (מידע משני טקסטים)
    { const cid = id('מזון'), ta = `[data-d="p:${cid}"]`;
      await p.click(`[data-tfd="${cid}"] summary`);
      const ins = await p.$$(`[data-tf^="${cid}|s"]`);
      R.ok(ins.length === 2, T + 'תבנית: תיבה לכל טקסט עם מידע');
      await p.fill(`[data-tf="${cid}|open"]`, 'הדולפין אוכל בעיקר דגים');
      await ins[0].fill('הוא צד דגים ודיונונים'); await ins[1].click();
      R.ok((await ins[1].inputValue()) === 'בנוסף, ', T + 'תבנית: התיבה השנייה מתחילה ב"בנוסף,"');
      await ins[1].fill('בנוסף, דולפינים צדים יחד בקבוצה');
      await p.click(`[data-tfgo="${cid}"]`);
      const v = await p.inputValue(ta), stt = await S();
      R.ok(v === 'הדולפין אוכל בעיקר דגים. הוא צד דגים ודיונונים. בנוסף, דולפינים צדים יחד בקבוצה.' && (stt.draft.used[cid] || []).length === 2, T + 'תבנית: מחברים לפסקה: ' + v);
      await p.fill(ta, ''); await p.evaluate(c => { MEIDAAPP.S.draft.used[c] = []; MEIDAAPP.S.draft.tf = {}; }, cid); }
    const tipOf = async n => (await p.textContent(`[data-d="p:${id(n)}"] >> xpath=ancestor::div[contains(@class,"pgrid")]`)) || '';
    // לחיצה על משפט מהטבלה מכניסה אותו לפסקה ומסמנת "השתמשתי במידע מ"
    { const cid = id('בית גידול'), b = `[data-pull^="${cid}|"]`;
      const tx = (await p.textContent(b)).trim();
      await p.click(b);
      const v = await p.inputValue(`[data-d="p:${cid}"]`), stp = await S();
      R.ok(v.startsWith(tx) && stp.draft.paras[cid] === v && (stp.draft.used[cid] || []).length === 1 && await p.$eval(b, e => e.classList.contains('in')), T + 'לחיצה על משפט מהטבלה – נכנס לפסקה: ' + v.slice(0, 30));
      await p.fill(`[data-d="p:${cid}"]`, ''); await p.evaluate(c => { MEIDAAPP.S.draft.used[c] = []; }, cid); }
    { const cid = id('מראה'); await p.click(`[data-bins^="${cid}|"]`); R.ok((await p.inputValue(`[data-d="p:${cid}"]`)).includes('גוף חלק'), T + 'מילה מהאשכול נכנסת לפסקה'); await p.fill(`[data-d="p:${cid}"]`, ''); }
    if (!dev.m) { const cid = id('מזון'), b = `[data-pull^="${cid}|"] >> nth=1`, ta = `[data-d="p:${cid}"]`;
      const tx = (await p.textContent(b)).trim();
      await p.dragAndDrop(b, ta);
      R.ok((await p.inputValue(ta)).includes(tx.slice(0, 20)), T + 'גרירת משפט מהטבלה לפסקה');
      await p.fill(ta, ''); await p.evaluate(c => { MEIDAAPP.S.draft.used[c] = []; }, cid); }
    R.ok((await tipOf('מזון')).includes('מידע מטקסט 1 ומטקסט 2') && (await tipOf('בית גידול')).includes('רק מטקסט 2'), T + 'רמז שילוב ליד כל פסקה');
    await p.fill('#dTitle', 'הדולפין – החבר החכם של הים');
    await p.click('[data-start="intro|האם שמעתם על "]');
    await p.keyboard.type('הדולפין? זה אחד מבעלי החיים החכמים בעולם, ובואו נכיר אותו.');
    await p.fill(`[data-d="p:${id('מראה')}"]`, 'לדולפין יש גוף חלק שעוזר לו לשחות מהר.');
    await p.click(`[data-d="p:${id('מראה')}"]`); await p.keyboard.press('End');
    await p.click('[data-ins="בנוסף,"]'); await p.keyboard.type(' הוא נושם אוויר דרך נחיר על הראש.');
    R.ok((await p.inputValue(`[data-d="p:${id('מראה')}"]`)).includes('מהר. בנוסף, הוא נושם'), T + 'מילת קישור נכנסה למקום הכתיבה');
    await p.fill(`[data-d="p:${id('מזון')}"]`, 'הדולפינים ניזונים בעיקר מדגים ומדיונונים והם צדים בלהקות. לכן הם עובדים יחד.');
    R.ok((await p.textContent(`[data-meta="p:${id('מזון')}"]`)).includes('זהות לטקסט המקורי'), T + 'זיהוי העתקה בפסקה');
    await p.click(`[data-use="${id('מראה')}|${st.srcs[0].id}"]`);
    await p.click(`[data-use="${id('מזון')}|${st.srcs[1].id}"]`);
    await p.fill('[data-d="sum"]', 'לסיכום, הדולפין הוא יונק חכם וחברותי שחשוב לשמור עליו ועל הים.');
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/meida-5-${dev.name}.png`, fullPage: true });
    await p.click('.rnav [data-go="6"]');

    // 6. בדיקה
    await p.waitForSelector('.chk');
    await hScroll('בדיקה');
    let fails = await p.$$eval('.chk:not(.man) li.no', x => x.map(e => e.textContent));
    R.ok(fails.length === 1 && fails[0].includes('במילים שלי'), T + 'רק ההעתקה נכשלת: ' + fails.join(' | '));
    await p.click('.chk li.no [data-fix]'); await p.waitForSelector('#dTitle');
    await p.fill(`[data-d="p:${id('מזון')}"]`, 'הדולפינים אוכלים דגים ודיונונים. הם מוצאים אותם בעזרת הד, גם במים עכורים.');
    await p.click(`[data-use="${id('מראה')}|${st.srcs[0].id}"]`);
    await p.click('.rnav [data-go="6"]'); await p.waitForSelector('.chk');
    fails = await p.$$eval('.chk:not(.man) li.no', x => x.map(e => e.textContent));
    R.ok(fails.length === 1 && fails[0].includes('משני טקסטים'), T + 'בלי שני מקורות – הבדיקה מזהה: ' + fails.join(' | '));
    await p.click('.chk li.no [data-fix]'); await p.waitForSelector('#dTitle');
    await p.click(`[data-use="${id('מראה')}|${st.srcs[0].id}"]`);
    await p.click('.rnav [data-go="6"]'); await p.waitForSelector('.chk');
    R.ok(await p.$$eval('.chk:not(.man) li.no', x => x.length) === 0, T + 'אחרי התיקון כל הבדיקות עוברות');
    const fin = await p.textContent('.preview');
    R.ok(fin.includes('החבר החכם') && fin.includes('מילון מונחים') && fin.includes('ויקיפדיה, הערך "דולפינאים"') && fin.includes('אתר החי'), T + 'תצוגה: כותרת, מילון, שני מקורות');
    const heads = await p.$$eval('.preview h2', x => x.map(e => e.textContent));
    R.ok(heads.join('|') === 'מראה|מזון|סיכום', T + 'כותרות משנה: ' + heads.join('|'));
    const [dl2] = await Promise.all([p.waitForEvent('download'), p.click('#dlFinal')]);
    const f2 = path.join(tmp, (dev.m ? 'm' : 'd') + '-final.docx'); await dl2.saveAs(f2);
    R.ok(checkDocx(f2, ['הדולפין – החבר החכם של הים', 'מילון מונחים', 'אקולוקציה', 'מקורות:']), T + 'קובץ Word של הטקסט');
    await p.emulateMedia({ media: 'print' });
    R.ok(await p.evaluate(() => getComputedStyle(document.querySelector('#printArea')).display === 'block' && !!document.querySelector('#printArea .final .pname')), T + 'הדפסת הטקסט');
    await p.emulateMedia({ media: 'screen' });
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/meida-6-${dev.name}.png`, fullPage: true });

    await p.reload(); await p.waitForSelector('.chk');
    R.ok((await p.textContent('.preview')).includes('החבר החכם'), T + 'העבודה נשמרה אחרי רענון');
    const [dl3] = await Promise.all([p.waitForEvent('download'), p.click('#dlWork')]);
    const f3 = path.join(tmp, (dev.m ? 'm' : 'd') + '-work.json'); await dl3.saveAs(f3);
    await p.click('.st[data-go="1"]'); await p.waitForSelector('#newWork');
    await p.click('#newWork'); await p.click('#askDlg [data-a="1"]');
    R.ok((await S()).srcs.length === 0, T + 'עבודה חדשה מתחילה מאפס');
    await p.setInputFiles('#openWork', f3); await p.waitForSelector('.chk');
    R.ok((await S()).hls.length === 5 && (await p.textContent('.preview')).includes('החבר החכם'), T + 'פתיחת קובץ עבודה מחזירה הכול');

    R.ok(log.length >= 2, T + 'פניות לוויקיפדיה: ' + log.length);
    R.ok(other.length === 0, T + 'בקשות רשת אחרות: ' + other.join(' '));
    R.ok(ctx.sent.length === 0, T + 'נשלח מידע החוצה: ' + ctx.sent.map(x => x.url).join(' '));
    R.ok(p.errors.length === 0, T + 'שגיאות: ' + p.errors.join(' | '));
    await ctx.close();
  }

  { const ctx = await H.context(b); const p = await H.page(ctx);
    await p.goto(s.url + '/meida.html'); await p.click('.rnav [data-go="2"]');
    await p.fill('#wq', 'דולפין'); await p.click('#wikiForm button[type=submit]');
    await p.waitForSelector('.fb.bad');
    R.ok((await p.textContent('.fb.bad')).includes('לא הצלחנו להתחבר'), 'בלי רשת – הודעה ברורה');
    await p.click('.fb.bad [data-tab="paste"]');
    R.ok(await p.isVisible('#pText'), 'הקישור בהודעה עובר להדבקה');
    R.ok(p.errors.length === 0, 'בלי רשת – שגיאות: ' + p.errors.join(' | '));
    await ctx.close(); }

  // מצב טקסט אחד: אין דרישה לשני מקורות, אין הנחיית שילוב, אפשר רק טקסט אחד
  { const ctx = await H.context(b); const p = await H.page(ctx);
    await p.goto(s.url + '/meida.html'); await p.waitForSelector('#topic');
    R.ok(!(await p.$('#newWork')), 'בלי עבודה – אין "עבודה חדשה"');
    await p.fill('#topic', 'מרים אור (דמות לדוגמה)'); await p.click('[data-one="0"]');
    R.ok(!!(await p.$('#newWork')), 'יש רק שם דמות – יש "עבודה חדשה"');
    await p.click('#newWork'); await p.click('#askDlg [data-a="1"]');
    R.ok(await p.inputValue('#topic') === '', 'עבודה חדשה מנקה את שם הדמות');
    await p.click('[data-one="1"]');
    R.ok(await p.evaluate(() => MEIDAAPP.S.one === true), 'טקסט אחד: נבחר');
    await p.click('.rnav [data-go="2"]');
    await p.click('[data-tab="paste"]');
    await p.fill('#pTitle', 'מרים אור (דמות לדוגמה)');
    await p.fill('#pText', 'מרים אור נולדה בכפר קטן ליד הים, והייתה הבת הצעירה במשפחה גדולה. בשנת 1950 הקימה בית ספר לאחיות, ועבדה בו שנים רבות. היא לימדה מאות תלמידות, ורבות מהן עובדות היום בבתי חולים בכל הארץ.');
    await p.click('#pGo'); await p.waitForFunction(() => MEIDAAPP.S.srcs.length === 1);
    { const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#saveTop')]);
      const f = path.join(tmp, 'one-work.json'); await dl.saveAs(f);
      R.ok(JSON.parse(fs.readFileSync(f, 'utf8')).srcs.length === 1, 'שמירה לקובץ מראש המסך'); }
    R.ok(await p.isVisible('#savedMsg') && (await p.textContent('#savedMsg')).includes('פתיחת קובץ עבודה'), 'אחרי שמירה – הסבר איך ממשיכים');
    await p.click('#savedMsg .x'); R.ok(!(await p.isVisible('#savedMsg')), 'ההסבר נסגר');
    R.ok(!(await p.$('[data-tab="wiki"]')) && !(await p.$('#pTo option[value=""]')),'טקסט אחד: אי אפשר להוסיף טקסט שני');
    await p.click('.rnav [data-go="3"]'); await p.waitForSelector('#reader');
    R.ok(!(await p.$('.stab.add')), 'טקסט אחד: אין "+ טקסט" בסימון');
    await p.click('#reader .sn >> nth=0');
    await p.click('.rside [data-go="4"]'); await p.waitForSelector('table.map');
    R.ok(!(await p.textContent('.stage')).includes('משני טקסטים'), 'טקסט אחד: בלי אזהרת שני טקסטים בטבלה');
    await p.click('.rnav [data-go="5"]'); await p.waitForSelector('#dTitle');
    R.ok(!(await p.$('details.merge')), 'טקסט אחד: בלי הנחיית שילוב');
    await p.click('details.traitbank summary'); await p.focus('[data-d="intro"]'); await p.click('details.traitbank [data-ins="נחישות "]');
    R.ok((await p.inputValue('[data-d="intro"]')).includes('נחישות'), 'מאגר תכונות: לחיצה מכניסה לטקסט');
    await p.click('.st[data-go="6"]'); await p.waitForSelector('.chk');
    R.ok(!(await p.textContent('.stage')).includes('שילבתי מידע משני טקסטים'), 'טקסט אחד: בבדיקה אין דרישה לשני טקסטים');
    R.ok(p.errors.length === 0, 'טקסט אחד – שגיאות: ' + p.errors.join(' | '));
    await ctx.close(); }

  // קישור לערך בוויקיפדיה (עם פרק), קובץ Word, ושלושה טקסטים – אז רק קטעים נוספים
  { const ctx = await H.context(b); const p = await H.page(ctx), log = [];
    await fakeWiki(p, log);
    await p.goto(s.url + '/meida.html'); await p.click('.rnav [data-go="2"]');
    await p.fill('#wq', 'https://he.wikipedia.org/wiki/%D7%93%D7%95%D7%9C%D7%A4%D7%99%D7%A0%D7%90%D7%99%D7%9D#%D7%9E%D7%A8%D7%90%D7%94'); await p.click('#wikiForm button[type=submit]');
    await p.waitForSelector('.srccard');
    let st = await p.evaluate(() => MEIDAAPP.S);
    R.ok(log.includes('דולפינאים') && st.srcs[0].kind === 'wiki' && st.srcs[0].secs[st.srcs[0].sec].t === 'מראה', 'קישור לערך עם # – נטען ונפתח בפרק: ' + log.join(','));
    await p.fill('#wq', 'he.m.wikipedia.org/wiki/דולפינאים'); await p.click('#wikiForm button[type=submit]');
    await p.waitForSelector('#results .fb');
    R.ok((await p.textContent('#results')).includes('כבר נמצא'), 'אותו ערך פעמיים – הודעה');
    await p.fill('#wq', 'https://en.wikipedia.org/wiki/Dolphin'); await p.click('#wikiForm button[type=submit]');
    R.ok((await p.textContent('#results')).includes('בשפה אחרת'), 'ויקיפדיה באנגלית – הודעה');
    // קובץ Word
    const M = require('../../meida/core.js') || globalThis.MEIDA, MM = globalThis.MEIDA;
    const dx = Buffer.from(MM.docx(MM.wP([{ t: 'ילדות' }]) + MM.wP([{ t: 'היא נולדה בכפר קטן ליד הים, ובילדותה אהבה מאוד לקרוא ספרים ולטפס על עצים. ' }, { t: 'בגיל עשר כתבה את השיר הראשון שלה.' }])));
    await p.click('[data-tab="file"]');
    await p.setInputFiles('#pFile', { name: 'ילדות.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: dx });
    await p.waitForSelector('#srcPaste:not([hidden])');
    const tx = await p.inputValue('#pText');
    R.ok(tx.includes('נולדה בכפר קטן') && tx.includes('השיר הראשון') && await p.inputValue('#pTitle') === 'ילדות', 'קובץ Word נקרא לתיבת ההדבקה: ' + tx.slice(0, 40));
    await p.click('#pGo'); await p.waitForFunction(() => MEIDAAPP.S.srcs.length === 2);
    st = await p.evaluate(() => MEIDAAPP.S);
    R.ok(st.srcs[1].secs[0].t === 'ילדות', 'כותרת מהקובץ = שם הקטע');
    await p.setInputFiles('#pFile', { name: 'x.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') });
    R.ok((await p.textContent('#addMsg')).includes('PDF'), 'PDF – הסבר');
    // טקסט שלישי – ואז אפשר רק להוסיף קטעים
    await p.click('[data-tab="paste"]'); await p.selectOption('#pTo', '');
    await p.fill('#pText', PASTE); await p.click('#pGo');
    await p.waitForFunction(() => MEIDAAPP.S.srcs.length === 3);
    R.ok(!(await p.$('[data-tab="wiki"]')) && await p.isVisible('#pText') && (await p.$$eval('#pTo option', o => o.map(x => x.value))).every(v => v), 'שלושה טקסטים – רק קטעים נוספים');
    // מהסימון: "הוספת קטע לטקסט הזה"
    await p.click('.rnav [data-go="3"]'); await p.click('.stab >> nth=1');
    await p.click('[data-addmore]');
    R.ok(await p.isVisible('#pText') && await p.inputValue('#pTo') === st.srcs[1].id, 'מהסימון – הוספת קטע לאותו טקסט');
    R.ok(p.errors.length === 0, 'קישור / קובץ – שגיאות: ' + p.errors.join(' | '));
    await ctx.close(); }

  await b.close(); s.close();
  const r = R.done(); process.exit(r.fails ? 1 : 0);
})();
