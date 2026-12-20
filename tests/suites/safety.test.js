/* מניעת אובדן עבודה (גרסה 1.7.1): מחיקה עם פירוט וביטול מלא (קטגוריה, קטע, טקסט, בועה, עבודה שלמה),
 * תקינות הסימונים (גם בעבודות פגומות מגרסאות קודמות), ביטול אחרי רענון, חיווי שמירה, כשל בשמירה + גיבוי,
 * ושתי לשוניות בלי דריסה שקטה. נתוני דוגמה: דמות מומצאת.
 * node tests/suites/safety.test.js */
'use strict';
if (!process.env.LANG) process.env.LANG = 'C.UTF-8';
const H = require('../lib/harness');
const fs = require('fs'), os = require('os'), path = require('path');

const T1 = `מרים אור (דמות לדוגמה) נולדה בשנת 1920 בעיר חיפה. אביה היה מורה לטבע ואמה הייתה אחות. בילדותה אהבה לטייל בכרמל ולאסוף צמחים.

לימודים
מרים למדה בבית ספר לבנות בחיפה, ואחר כך למדה רפואה באוניברסיטה בירושלים. היא הייתה אחת הנשים הראשונות שלמדו רפואה בארץ באותן שנים.

עבודה ותרומה
מרים הקימה מרפאה לילדים בשכונה ענייה. היא טיפלה בילדים בלי לבקש כסף מהמשפחות. בזכות עבודתה ירדה התמותה של תינוקות בשכונה.

קשיים
בשנות המלחמה חסרו תרופות, ומרים נאלצה למצוא פתרונות. למרות הקשיים היא לא סגרה את המרפאה אף יום.`;
const T2 = `מרים אור (דמות לדוגמה) נולדה בחיפה. אביה עבד כמורה, והיא גדלה בבית מלא ספרים. כבר כילדה חלמה להיות רופאה.

בגיל עשרים ושתיים סיימה מרים את לימודי הרפואה. היא עבדה שנים רבות במרפאה שהקימה, ופתחה גם בית ספר לאחיות.

מרים קיבלה פרס על מפעל חיים בשנת 1980. רחוב בחיפה נקרא על שמה, והיא נחשבת לדמות מופת בזכות המסירות והנתינה שלה.`;
const PARA = 'מרים נולדה בחיפה בשנת 1920. בנוסף, אביה היה מורה ואמה הייתה אחות.';

/* כמה סימונים לא תקינים: קטגוריה או טקסט שלא קיימים, או מיקום שלא מתאים לטקסט */
const BAD = () => {
  const S = MEIDAAPP.S;
  return S.hls.filter(h => {
    const src = S.srcs.find(s => s.id === h.src);
    if (!S.cats.some(c => c.id === h.cat) || !src || !src.secs[h.sec]) return true;
    const u = MEIDA.units(src.secs[h.sec])[h.u];
    return !u || u.text.slice(h.s, h.e) !== h.text;
  }).length;
};

(async () => {
  const R = H.reporter('מניעת אובדן עבודה');
  const s = await H.serve(), b = await H.browser();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'meida-safe-'));

  const ctx = await H.context(b, { width: 1280, height: 900 });
  const p = await H.page(ctx);
  const S = () => p.evaluate(() => JSON.parse(JSON.stringify(MEIDAAPP.S)));
  const bad = () => p.evaluate(BAD);
  const text = () => p.evaluate(() => MEIDAAPP.plainText());
  const goStep = async n => { await p.click(`.st[data-go="${n}"]`); };
  const mark = async (cid, needle) => { await p.click(`[data-mk="${cid}"]`); await p.locator('#reader .sn', { hasText: needle }).first().click(); };
  const sec = async name => { await p.locator('.toc .chip', { hasText: name }).click(); };
  const yes = () => p.click('#askDlg [data-a="1"]');

  await p.goto(s.url + '/meida.html'); await p.waitForSelector('#topic');
  await p.fill('#topic', 'מרים אור (דמות לדוגמה)');
  await p.click('.rnav [data-go="2"]');
  await p.click('[data-tab="paste"]');
  await p.fill('#pTitle', 'אתר א׳'); await p.fill('#pSrc', 'אתר לדוגמה'); await p.fill('#pText', T1); await p.click('#pGo');
  await p.selectOption('#pTo', ''); await p.fill('#pTitle', 'אתר ב׳'); await p.fill('#pText', T2); await p.click('#pGo');
  let st = await S();
  R.ok(st.srcs.length === 2 && st.srcs[0].secs.length === 4, 'הכנה: שני טקסטים, בטקסט 1 ארבעה קטעים');
  R.ok((await p.textContent('#saveSt')).includes('נשמר'), 'חיווי שמירה: "נשמר" בראש המסך');
  const C = st.cats.map(c => c.id);

  // סימונים בשני הטקסטים
  await p.click('.rnav [data-go="3"]');
  await mark(C[0], 'נולדה בשנת 1920'); await mark(C[0], 'אביה היה מורה');
  await sec('עבודה ותרומה'); await mark(C[1], 'הקימה מרפאה'); await mark(C[1], 'טיפלה בילדים');
  await sec('קשיים'); await mark(C[2], 'חסרו תרופות'); await mark(C[3], 'לא סגרה');
  await p.click('[data-cur]:nth-child(2)');
  await mark(C[0], 'נולדה בחיפה'); await mark(C[3], 'נחשבת לדמות');
  st = await S();
  R.ok(st.hls.length === 8 && await bad() === 0, 'הכנה: 8 סימונים תקינים');
  // אשכול, פסקה, כותרת ותבנית לקטגוריה הראשונה
  await goStep(4); await p.click('[data-v4="clu"]');
  for (const w of ['חיפה', 'אבא מורה']) { await p.fill(`[data-badd="${C[0]}"]`, w); await p.click(`[data-bgo="${C[0]}"]`); }
  await goStep(5);
  await p.fill(`#h${C[0]}`, 'המשפחה של מרים');
  await p.fill(`[data-d="p:${C[0]}"]`, PARA);
  await p.click(`[data-use="${C[0]}|${st.srcs[1].id}"]`);
  await p.click(`[data-tfd="${C[0]}"] summary`); await p.fill(`[data-tf="${C[0]}|open"]`, 'מרים גדלה בחיפה');
  await p.waitForTimeout(500);
  const before = await S();
  R.ok((await text()).includes(PARA), 'הכנה: הפסקה בטקסט הסופי');

  /* ===== 1. מחיקת קטגוריה: פירוט, ביטול בחלון, מחיקה, ביטול (גם אחרי רענון) ===== */
  await goStep(1);
  await p.click(`[data-cdel="${C[0]}"]`);
  await p.waitForSelector('#askDlg');
  const dtx = await p.textContent('#askDlg');
  R.ok(/3 סימונים/.test(dtx) && dtx.includes('טקסט 1: 2') && dtx.includes('טקסט 2: 1'), 'מחיקת קטגוריה – הפירוט מציג סימונים לפי טקסט: ' + dtx.replace(/\s+/g, ' ').slice(0, 160));
  R.ok(dtx.includes('הפסקה שכתבתם') && dtx.includes('המשפחה של מרים') && dtx.includes('מילים'), 'מחיקת קטגוריה – הפירוט מזהיר על הפסקה שנכתבה');
  R.ok(dtx.includes('2 מילים באשכול') && dtx.includes('תבנית'), 'מחיקת קטגוריה – הפירוט כולל אשכול ותבנית');
  R.ok(await p.evaluate(() => document.activeElement && document.activeElement.dataset.a === '0'), 'בחלון – הפוקוס על "לא, להשאיר"');
  await p.keyboard.press('Escape');
  R.ok(!(await p.$('#askDlg')) && (await S()).cats.length === 4 && (await text()).includes(PARA), 'Esc / "לא" – שום דבר לא נמחק');
  await p.click(`[data-cdel="${C[0]}"]`); await yes();
  st = await S();
  R.ok(st.cats.length === 3 && !st.hls.some(h => h.cat === C[0]) && st.hls.length === 5 && await bad() === 0, 'מחיקת קטגוריה – הסימונים שלה נמחקו, השאר תקינים');
  R.ok(!(await text()).includes(PARA) && !st.draft.paras[C[0]] && !st.clu[C[0]], 'מחיקת קטגוריה – הפסקה יצאה מהתוצר (בידיעה, אחרי אישור)');
  R.ok(await p.isVisible('#undoMsg #undoGo'), 'אחרי מחיקה – הודעה עם "↶ ביטול" גם בשלב 1');
  // רענון: המחיקה נשמרה, וה"ביטול" עדיין זמין
  await p.reload(); await p.waitForSelector('#topic');
  R.ok((await S()).cats.length === 3, 'רענון אחרי מחיקה – המחיקה נשמרה');
  await goStep(3);
  R.ok(!(await p.isDisabled('#undo')), 'רענון אחרי מחיקה – "↶ ביטול" עדיין זמין');
  await p.click('#undo');
  st = await S();
  const cat0 = st.cats.find(c => c.id === C[0]);
  R.ok(st.cats.length === 4 && st.cats[0].id === C[0] && cat0.c === before.cats[0].c && cat0.t === before.cats[0].t, 'ביטול – הקטגוריה חזרה באותו מקום ובאותו צבע');
  R.ok(st.hls.length === 8 && st.hls.filter(h => h.cat === C[0]).length === 3 && await bad() === 0, 'ביטול – כל הסימונים חזרו, תקינים');
  R.ok(st.draft.paras[C[0]] === PARA && st.draft.heads[C[0]] === 'המשפחה של מרים' && (st.draft.used[C[0]] || []).includes(st.srcs[1].id) && st.draft.tf[C[0]].open === 'מרים גדלה בחיפה', 'ביטול – הפסקה, הכותרת, "השתמשתי במידע מ" והתבנית חזרו');
  R.ok((st.clu[C[0]] || []).map(x => x.t).join('|') === 'חיפה|אבא מורה', 'ביטול – בועות האשכול חזרו');
  R.ok((await text()).includes(PARA), 'ביטול – הפסקה חזרה לטקסט הסופי');
  await p.reload(); await p.waitForSelector('#reader');
  R.ok((await S()).draft.paras[C[0]] === PARA && await bad() === 0, 'רענון אחרי ביטול – השחזור נשמר');
  // ביטול ישר מההודעה; קטגוריה בלי שום דבר – נמחקת בלי שאלה, אבל אפשר לבטל
  await goStep(1);
  await p.click(`[data-cdel="${C[2]}"]`); await yes();
  await p.click('#undoMsg #undoGo');
  R.ok((await S()).cats.length === 4 && (await S()).hls.filter(h => h.cat === C[2]).length === 1 && !(await p.isVisible('#undoMsg')), 'ביטול מתוך ההודעה – הקטגוריה וסימוניה חזרו');
  await p.click('[data-cadd=""]'); st = await S();
  const empty = st.cats[4].id;
  await p.click(`[data-cdel="${empty}"]`);
  R.ok(!(await p.$('#askDlg')) && (await S()).cats.length === 4 && await p.isVisible('#undoMsg #undoGo'), 'קטגוריה ריקה – נמחקת בלי חלון, עם "ביטול"');
  await p.click('#undoMsg .x');

  /* ===== 2. מחיקת קטע + ביטול: הסימונים חוזרים למקום הנכון (התקלה מגרסה 1.7) ===== */
  await goStep(2);
  const id1 = (await S()).srcs[0].id;
  await p.click('.srccard >> nth=0 >> summary');
  await p.click(`[data-pdel="${id1}|2"]`);
  const ptx = await p.textContent('#askDlg');
  R.ok(ptx.includes('עבודה ותרומה') && /2 סימונים/.test(ptx), 'מחיקת קטע – הפירוט: שם הקטע וכמה סימונים');
  await yes();
  st = await S();
  R.ok(st.srcs[0].secs.length === 3 && st.hls.length === 6 && await bad() === 0, 'מחיקת קטע – הסימונים בקטע שאחריו עברו למקום הנכון');
  // סימון חדש אחרי המחיקה, ואז שני "ביטול" ברצף
  await goStep(3); await p.click('[data-cur]:nth-child(1)'); await sec('לימודים'); await mark(C[1], 'למדה בבית ספר');
  R.ok((await S()).hls.length === 7 && await bad() === 0, 'סימון חדש אחרי מחיקת קטע – תקין');
  await p.click('#undo');
  R.ok((await S()).hls.length === 6 && await bad() === 0, 'ביטול 1 – הסימון החדש בוטל, הכול תקין');
  await p.reload(); await p.waitForSelector('#reader');
  await p.click('#undo');
  st = await S();
  R.ok(st.srcs[0].secs.length === 4 && st.srcs[0].secs[2].t === 'עבודה ותרומה' && st.hls.length === 8 && await bad() === 0, 'ביטול 2 (אחרי רענון) – הקטע חזר למקומו, כל 8 הסימונים תקינים');
  R.ok(st.hls.filter(h => h.text.includes('לא סגרה'))[0].sec === 3, 'ביטול – סימון בקטע שאחרי הקטע שנמחק חזר לקטע שלו');

  /* ===== 3. הסרת טקסט + ביטול ===== */
  await goStep(2);
  await p.click(`[data-srm="${id1}"]`);
  const stx = await p.textContent('#askDlg');
  R.ok(/6 סימונים/.test(stx) && stx.includes('טקסט 2 יהיה טקסט 1'), 'הסרת טקסט – הפירוט: סימונים ומספור מחדש');
  await yes();
  R.ok((await S()).srcs.length === 1 && (await S()).hls.length === 2 && await bad() === 0, 'הסרת טקסט – הסימונים שלו יצאו, השאר תקינים');
  await p.click('#undoMsg #undoGo');
  st = await S();
  R.ok(st.srcs.length === 2 && st.srcs[0].id === id1 && st.hls.length === 8 && await bad() === 0 && (st.draft.used[C[0]] || []).includes(st.srcs[1].id), 'ביטול הסרת טקסט – הטקסט חזר כטקסט 1 עם הסימונים');

  /* ===== 4. בועה באשכול + ביטול ===== */
  await goStep(4); await p.click('[data-v4="clu"]');
  await p.click(`[data-bdel^="${C[0]}|"] >> nth=0`);
  R.ok((await S()).clu[C[0]].length === 1, 'מחיקת בועה');
  await p.click('#undoMsg #undoGo');
  R.ok((await S()).clu[C[0]].map(x => x.t).join('|') === 'חיפה|אבא מורה', 'ביטול מחיקת בועה – חזרה למקומה');
  await p.click('[data-v4="tbl"]');
  await p.click('[data-hdel] >> nth=0');
  R.ok((await S()).hls.length === 7 && await p.isVisible('#undoMsg #undoGo'), 'מחיקה מהטבלה – הודעה עם ביטול');
  await p.click('#undoMsg #undoGo');
  R.ok((await S()).hls.length === 8, 'ביטול מחיקה מהטבלה');

  /* ===== 5. עבודה חדשה – פירוט וביטול ===== */
  const full = await S();
  await goStep(1); await p.click('#newWork');
  const ntx = await p.textContent('#askDlg');
  R.ok(ntx.includes('2 טקסטים') && ntx.includes('8 סימונים') && ntx.includes('מה שכתבתם'), 'עבודה חדשה – הפירוט מציג מה יימחק');
  await yes();
  R.ok((await S()).srcs.length === 0, 'עבודה חדשה – מתחילים מאפס');
  await p.click('#undoMsg #undoGo');
  st = await S();
  R.ok(st.srcs.length === 2 && st.hls.length === 8 && st.draft.paras[C[0]] === PARA, 'ביטול "עבודה חדשה" – הכול חזר');
  R.ok(JSON.stringify(st.cats) === JSON.stringify(full.cats), 'ביטול "עבודה חדשה" – הקטגוריות זהות');

  /* ===== 6. תאימות: עבודה וקובץ פגומים מגרסה קודמת מתוקנים בטעינה ===== */
  const broken = JSON.parse(JSON.stringify(st));
  const hT = broken.hls.find(h => h.text.includes('לא סגרה'));
  hT.sec = 2; hT.u = 0;                                                   // מיקום שגוי (כמו אחרי "ביטול" בגרסה 1.7)
  broken.hls.push(Object.assign({}, broken.hls[0], { id: 'hX', cat: 'c-deleted' }));   // סימון יתום
  broken.hls.push(Object.assign({}, broken.hls[0], { id: 'hY', src: 't-deleted' }));   // טקסט שהוסר
  broken.hls.push(Object.assign({}, broken.hls[0], { id: 'hZ', text: 'משפט שלא קיים בטקסט' }));
  broken.topic = 'קובץ ישן';
  delete broken.clu; delete broken.v4; delete broken.one; delete broken.draft.tf;       // שדות שלא היו בגרסאות ישנות
  const fBroken = path.join(tmp, 'broken.json'); fs.writeFileSync(fBroken, JSON.stringify(broken));
  await goStep(1);
  await p.setInputFiles('#openWork', fBroken); await p.waitForFunction(() => MEIDAAPP.S.topic === 'קובץ ישן');
  st = await S();
  R.ok(st.hls.length === 8 && await bad() === 0, 'קובץ עבודה פגום – נפתח, ויש בו 8 סימונים תקינים בלבד');
  R.ok(st.hls.find(h => h.id === hT.id).sec === 3, 'קובץ עבודה פגום – סימון במקום שגוי הוחזר לקטע הנכון');
  R.ok(st.draft.paras[C[0]] === PARA && typeof st.clu === 'object', 'קובץ מגרסה ישנה (בלי שדות חדשים) – הטיוטה נשמרה');
  await p.evaluate(b => localStorage.setItem('meida-v2', JSON.stringify(b)), broken);
  await p.reload(); await p.waitForSelector('.st.cur');
  R.ok((await S()).hls.length === 8 && await bad() === 0, 'שמירה פגומה במחשב – מתוקנת בטעינה');

  /* ===== 7. כשל בשמירה: חיווי, הורדת גיבוי, ניסיון חוזר ===== */
  await goStep(2);
  await p.evaluate(() => { window.__set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'meida-v2') throw new DOMException('full', 'QuotaExceededError'); return window.__set.call(this, k, v); }; });
  await goStep(1); await p.fill('#topic', 'מרים אור – שם חדש'); await goStep(2);
  R.ok(await p.isVisible('#saveFail') && (await p.textContent('#saveFail')).includes('לא נשמרה'), 'כשל בשמירה – הודעה ברורה');
  R.ok((await p.textContent('#saveSt')).includes('לא נשמר'), 'כשל בשמירה – החיווי בראש המסך מתעדכן');
  const [dlB] = await Promise.all([p.waitForEvent('download'), p.click('#saveFailDl')]);
  const fB = path.join(tmp, 'backup.json'); await dlB.saveAs(fB);
  const back = JSON.parse(fs.readFileSync(fB, 'utf8'));
  R.ok(back.topic === 'מרים אור – שם חדש' && back.hls.length === 8 && back.srcs.length === 2, 'כשל בשמירה – גיבוי מיידי עם כל העבודה (כולל השינוי שלא נשמר)');
  await p.evaluate(() => { Storage.prototype.setItem = window.__set; });
  await p.click('#saveFailRetry');
  R.ok(!(await p.isVisible('#saveFail')) && (await p.textContent('#saveSt')).includes('✓ נשמר'), 'אחרי שהבעיה נפתרה – "נשמר" וההודעה נעלמת');
  R.ok(await p.evaluate(() => JSON.parse(localStorage.getItem('meida-v2')).topic) === 'מרים אור – שם חדש', 'אחרי ניסיון חוזר – השינוי נשמר במחשב');
  R.ok(p.errors.length === 0, 'שגיאות: ' + p.errors.join(' | '));

  /* ===== 8. שתי לשוניות: בלי דריסה שקטה ===== */
  const A = p, B = await H.page(ctx);
  await B.goto(s.url + '/meida.html'); await B.waitForSelector('.st.cur');
  await A.evaluate(() => MEIDAAPP.go(1)); await A.fill('#topic', 'נכתב בלשונית א');
  await A.waitForTimeout(600);
  await B.waitForSelector('#tabMsg:not([hidden])', { timeout: 3000 }).catch(() => {});
  R.ok(await B.isVisible('#tabMsg'), 'שתי לשוניות – הלשונית השנייה מקבלת הודעה כשהראשונה שומרת');
  await B.evaluate(() => { MEIDAAPP.S.topic = 'נכתב בלשונית ב'; MEIDAAPP.render(); });
  R.ok(await A.evaluate(() => JSON.parse(localStorage.getItem('meida-v2')).topic) === 'נכתב בלשונית א', 'שתי לשוניות – הלשונית השנייה לא דורסת את מה שנשמר');
  R.ok((await B.textContent('#saveSt')).includes('לא נשמר'), 'שתי לשוניות – חיווי "לא נשמר" בלשונית שנעצרה');
  const [dlT] = await Promise.all([B.waitForEvent('download'), B.click('#tabDl')]);
  const fT = path.join(tmp, 'tab.json'); await dlT.saveAs(fT);
  R.ok(JSON.parse(fs.readFileSync(fT, 'utf8')).topic === 'נכתב בלשונית ב', 'שתי לשוניות – אפשר להוריד גיבוי של מה שבלשונית שנעצרה');
  await B.click('#tabLoad');
  R.ok(await B.evaluate(() => MEIDAAPP.S.topic) === 'נכתב בלשונית א' && !(await B.isVisible('#tabMsg')), 'שתי לשוניות – "לטעון את העדכנית" מביא את העבודה מהלשונית האחרת');
  // ב ממשיכה לעבוד – עכשיו א נעצרת; א בוחרת להמשיך אצלה (בידיעה)
  await B.evaluate(() => MEIDAAPP.go(1)); await B.fill('#topic', 'ב אחרי טעינה'); await B.waitForTimeout(600);
  await A.waitForSelector('#tabMsg:not([hidden])', { timeout: 3000 }).catch(() => {});
  R.ok(await A.isVisible('#tabMsg') && await A.evaluate(() => JSON.parse(localStorage.getItem('meida-v2')).topic) === 'ב אחרי טעינה', 'שתי לשוניות – עכשיו הלשונית הראשונה נעצרת');
  await A.click('#tabKeep');
  R.ok(await A.evaluate(() => JSON.parse(localStorage.getItem('meida-v2')).topic) === 'נכתב בלשונית א', 'שתי לשוניות – "להמשיך כאן" שומר בכוונה');
  await B.waitForSelector('#tabMsg:not([hidden])', { timeout: 3000 }).catch(() => {});
  R.ok(await B.isVisible('#tabMsg'), 'שתי לשוניות – והלשונית האחרת נעצרת (לא דורסת חזרה)');
  R.ok(B.errors.length === 0 && A.errors.length === 0, 'שתי לשוניות – שגיאות: ' + A.errors.concat(B.errors).join(' | '));
  await ctx.close();

  /* ===== 9. טלפון: חלון המחיקה נכנס במסך ===== */
  { const c2 = await H.context(b, { width: 390, height: 820, mobile: true, touch: true }); const q = await H.page(c2);
    await q.goto(s.url + '/meida.html'); await q.waitForSelector('#topic');
    await q.evaluate(st0 => { MEIDAAPP.S.cats = st0.cats; MEIDAAPP.S.srcs = st0.srcs; MEIDAAPP.S.hls = st0.hls; MEIDAAPP.S.draft = st0.draft; MEIDAAPP.render(); }, await (async () => full)());
    await q.click(`[data-cdel="${C[0]}"]`); await q.waitForSelector('#askDlg');
    const box = await q.$eval('#askDlg .dlg', e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; });
    const btns = await q.$eval('#askDlg .dlg', e => [...e.querySelectorAll('button')].every(x => { const r = x.getBoundingClientRect(); return r.height >= 40 && r.bottom <= innerHeight; }));
    R.ok(box && btns, 'טלפון: חלון המחיקה וכפתוריו נכנסים במסך');
    R.ok(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'טלפון: בלי גלילה אופקית');
    R.ok(q.errors.length === 0, 'טלפון – שגיאות: ' + q.errors.join(' | '));
    await c2.close(); }

  await b.close(); s.close();
  const r = R.done();
  process.exit(r.fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
