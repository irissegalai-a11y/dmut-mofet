/* מהאינטרנט לטקסט מידעי – ממשק. נשען על MEIDA (core.js).
 * שלבים: נושא וקטגוריות · טקסטים (עד 3) · סימון במרקרים · טבלת מיפוי · כתיבה · בדיקה.
 * שמירה רק במכשיר (localStorage['meida-v2']) ובקבצים שהתלמיד מוריד. רשת: רק ויקיפדיה. בלי דיווח ובלי שם. */
(function () {
  'use strict';
  const M = window.MEIDA;
  const KEY = 'meida-v2';
  const API = 'https://he.wikipedia.org/w/api.php';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const app = $('#app'), printArea = $('#printArea');
  const touch = matchMedia('(pointer: coarse)').matches;

  const STEPS = ['נושא וקטגוריות', 'הטקסטים', 'מסמנים', 'טבלת המיפוי', 'כותבים', 'בודקים ומדפיסים'];

  const catsFor = type => (M.TYPES.find(t => t.id === type) || M.TYPES[0]).cats.slice(0, 4).map((t, i) => ({ id: uid('c'), t, c: i }));
  function fresh() {
    const cats = catsFor('person');
    return {
      v: 2, step: 1, maxStep: 1, topic: '', type: 'person', cats, catsTouched: false, active: cats[0].id, mode: 'mark',
      srcs: [], cur: '', hls: [], words: [],
      draft: { title: '', intro: '', paras: {}, heads: {}, used: {}, sum: '', more: '' },
      view: { fs: 1, sent: false, nopar: false }, opts: { img: true, gloss: true }, manual: {}, clu: {}, v4: 'tbl',
    };
  }
  function load(o) {
    const S0 = Object.assign(fresh(), o || {});
    S0.draft = Object.assign(fresh().draft, S0.draft || {});
    ['paras', 'heads', 'used'].forEach(k => { if (!S0.draft[k] || typeof S0.draft[k] !== 'object') S0.draft[k] = {}; });
    ['srcs', 'hls', 'words'].forEach(k => { if (!Array.isArray(S0[k])) S0[k] = []; });
    if (!Array.isArray(S0.cats) || !S0.cats.length) S0.cats = catsFor('person');
    if (!S0.clu || typeof S0.clu !== 'object') S0.clu = {};
    repair(S0);
    return S0;
  }
  /* תקינות הסימונים – גם בעבודות ובקבצים מגרסאות קודמות:
   * סימון של קטגוריה או טקסט שכבר לא קיימים – יוצא; סימון שהמיקום שלו לא מתאים לטקסט (תקלת "ביטול" בגרסאות קודמות)
   * – מחפשים את המשפט שלו באותו טקסט ומחזירים אותו למקום הנכון; לא נמצא – יוצא. מחזיר כמה סימונים תוקנו / הוסרו */
  function repair(st) {
    const unitsOf = src => src.secs.map(sec => M.units(sec).map(u => u.text));
    const kept = [], out = { moved: 0, dropped: 0 };
    const clash = h => kept.some(x => x.src === h.src && x.sec === h.sec && x.u === h.u && x.s < h.e && x.e > h.s);
    for (const h of st.hls) {
      const src = h && st.cats.some(c => c.id === h.cat) && st.srcs.find(s => s.id === h.src);
      if (!src || !Array.isArray(src.secs)) { out.dropped++; continue; }
      const U = unitsOf(src), t = U[h.sec] && U[h.sec][h.u];
      if (typeof h.text !== 'string' && typeof t === 'string' && h.e > h.s) h.text = t.slice(h.s, h.e);
      if (typeof t === 'string' && t.slice(h.s, h.e) === h.text && !clash(h)) { kept.push(h); continue; }
      /* חיפוש המשפט בטקסט – המופע הקרוב ביותר למקום הקודם */
      let best = null;
      if (h.text) U.forEach((us, si) => us.forEach((ut, ui) => { for (let i = ut.indexOf(h.text); i >= 0; i = ut.indexOf(h.text, i + 1)) { const d = Math.abs(si - h.sec) * 1000 + Math.abs(ui - h.u); const c = { sec: si, u: ui, s: i, e: i + h.text.length }; if (!clash(Object.assign({}, h, c)) && (!best || d < best.d)) best = Object.assign(c, { d }); } }));
      if (!best) { out.dropped++; continue; }
      Object.assign(h, { sec: best.sec, u: best.u, s: best.s, e: best.e });
      kept.push(h); out.moved++;
    }
    st.hls = kept;
    if (!st.cats.some(c => c.id === st.active)) st.active = st.cats[0].id;
    return out;
  }

  /* ---------- שמירה במכשיר ----------
   * מיד בכל ציור מחדש, ובהקלדה – אחרי הפסקה קצרה; תמיד גם ביציאה מהדף.
   * חיווי: "✓ נשמר" / "⚠️ לא נשמר" + הורדת גיבוי מיד.
   * שתי לשוניות: כל שמירה רושמת "גרסה" (REV). לשונית שרואה שמישהו אחר שמר – עוצרת את השמירה ושואלת (לא דורסת בשקט). */
  const REV = 'meida-v2-rev', TAB = uid('tab');
  let saveT = 0, saveState = 'ok', savedAt = 0, stale = false, revN = 0, seenRev = null, lastData = null;
  const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  let S;
  {
    const raw = lsGet(KEY);
    try { S = load(JSON.parse(raw || 'null')); }
    catch (e) {
      /* שמירה פגומה – לא דורסים אותה: מעבירים אותה הצידה ומתחילים מחדש */
      S = fresh();
      try { if (raw) localStorage.setItem(KEY + '-bad', raw); } catch (e2) { /* */ }
    }
    seenRev = lsGet(REV); lastData = raw;
  }
  const saveNow = () => {
    clearTimeout(saveT); saveT = 0;
    if (stale) { paintSave(); return; }
    const cur = lsGet(REV);
    if (cur !== seenRev) { goStale(); return; }
    const data = JSON.stringify(S);
    if (data === lastData && saveState !== 'fail') { saveState = 'ok'; savedAt = savedAt || Date.now(); paintSave(); return; }   /* אין שינוי – לא כותבים */
    const rev = TAB + ':' + (++revN);
    const write = () => { localStorage.setItem(KEY, data); localStorage.setItem(REV, rev); };
    try { write(); }
    catch (e) {
      /* אין מקום? מפנים את תמונות הבאנר השמורות ומנסים שוב */
      try { localStorage.removeItem(PKEY); write(); }
      catch (e2) { saveState = 'fail'; paintSave(); return; }
    }
    seenRev = rev; lastData = data; saveState = 'ok'; savedAt = Date.now(); paintSave();
  };
  const saveSoon = () => { clearTimeout(saveT); if (saveState === 'ok' && !stale) { saveState = 'wait'; paintSave(); } saveT = setTimeout(saveNow, 400); };
  addEventListener('pagehide', () => { if (saveT) saveNow(); stopSpeak(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && saveT) saveNow(); });
  /* לשונית אחרת שמרה את העבודה */
  addEventListener('storage', e => {
    if (stale) return;
    if (e.key === null || (e.key === REV && e.newValue !== seenRev) || (e.key === KEY && lsGet(REV) !== seenRev)) goStale();
  });
  const hhmm = t => new Date(t).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  function paintSave() {
    const st = $('#saveSt');
    if (st) {
      st.className = 'savest ' + (stale || saveState === 'fail' ? 'bad' : saveState);
      st.textContent = stale ? '⚠️ לא נשמר – העבודה פתוחה גם בלשונית אחרת' : saveState === 'fail' ? '⚠️ לא נשמר במחשב!' : saveState === 'wait' ? '… שומר' : `✓ נשמר במחשב הזה${savedAt ? ' (' + hhmm(savedAt) + ')' : ''}. עוברים מחשב או מסיימים להיום? שומרים קובץ.`;
    }
    let f = document.getElementById('saveFail');
    if (saveState === 'fail' && !stale) {
      if (!f) {
        f = document.createElement('div'); f.id = 'saveFail'; f.setAttribute('role', 'alert');
        f.innerHTML = `<b>⚠️ העבודה לא נשמרה במחשב הזה.</b> אולי אין מקום, או שהדפדפן חוסם שמירה (למשל בחלון גלישה בסתר).<br>כדי לא לאבד אותה – הורידו גיבוי עכשיו, ופתחו אותו אחר כך בשלב 1 ("📂 פתיחת קובץ עבודה").
          <div class="acts row"><button class="btn" id="saveFailDl">💾 הורדת גיבוי עכשיו</button><button class="btn sec" id="saveFailRetry">לנסות לשמור שוב</button></div>`;
        app.before(f);   /* בראש הדף, בתוך הזרימה – לא מכסה כפתורים */
        f.querySelector('#saveFailDl').onclick = saveWork;
        f.querySelector('#saveFailRetry').onclick = saveNow;
      }
      f.hidden = false;
    } else if (f) f.hidden = true;
  }
  function goStale() {
    stale = true; clearTimeout(saveT); saveT = 0; paintSave();
    let m = document.getElementById('tabMsg');
    if (!m) { m = document.createElement('div'); m.id = 'tabMsg'; m.className = 'dlgback'; document.body.appendChild(m); }
    m.innerHTML = `<div class="dlg" role="alertdialog" aria-modal="true" aria-labelledby="tabMsgH">
      <h2 id="tabMsgH">⚠️ העבודה פתוחה בשתי לשוניות</h2>
      <p>העבודה נשמרה עכשיו מלשונית (או חלון) אחרת. כדי שאף עבודה לא תימחק – <b>השמירה בלשונית הזו נעצרה</b>.</p>
      <p class="muted small">כדאי לעבוד רק בלשונית אחת. מה לעשות כאן?</p>
      <div class="dlgbtns">
        <button class="btn" id="tabLoad">📂 לטעון את העבודה העדכנית (מהלשונית האחרת)</button>
        <button class="btn sec" id="tabDl">💾 להוריד גיבוי של מה שבלשונית הזו</button>
        <button class="btn sec" id="tabKeep">✋ להמשיך כאן – מה שבלשונית האחרת יוחלף</button>
      </div></div>`;
    m.hidden = false;
    $('#tabLoad', m).onclick = () => {
      const raw = lsGet(KEY);
      try { S = load(JSON.parse(raw || 'null')); } catch (e) { S = fresh(); }
      seenRev = lsGet(REV); lastData = raw; stale = false; m.hidden = true; undoStack = []; keepUndo(); toast('');
      saveState = 'ok'; savedAt = Date.now(); render(); scrollTo(0, 0);
    };
    $('#tabDl', m).onclick = saveWork;
    $('#tabKeep', m).onclick = () => { seenRev = lsGet(REV); lastData = null; stale = false; m.hidden = true; saveNow(); };
    $('#tabLoad', m).focus();
  }

  /* מצב טקסט אחד (S.one): עד טקסט אחד, בלי דרישה לשני מקורות ובלי הנחיית שילוב */
  const maxSrc = () => S.one ? 1 : M.MAX_SRC;
  const srcOf = id => S.srcs.find(s => s.id === id);
  const srcNo = id => S.srcs.findIndex(s => s.id === id) + 1;
  const catOf = id => S.cats.find(c => c.id === id);
  const col = c => M.COLORS[c.c % M.COLORS.length];

  /* אינדקס העתקה מכל הטקסטים */
  let IDX = null, IDXkey = '';
  const allSrcText = () => S.srcs.map(s => s.secs.map(sec => M.units(sec).map(u => u.text).join('\n')).join('\n')).join('\n');
  const idx = () => { const k = S.srcs.map(s => s.id + ':' + s.secs.length).join(','); if (k !== IDXkey) { IDX = M.sourceIndex(allSrcText()); IDXkey = k; } return IDX; };

  /* ---------- מסגרת ---------- */
  function can(n) {
    if (n <= 2) return true;
    if (!S.srcs.length) return false;
    if (n === 3) return true;
    return S.hls.length > 0 || n <= S.maxStep;
  }
  const stepper = () => `<nav class="steps" aria-label="שלבי העבודה">${STEPS.map((t, i) => { const n = i + 1; return `<button class="st${n === S.step ? ' cur' : ''}${n < S.step ? ' done' : ''}" data-go="${n}" ${can(n) ? '' : 'disabled'} ${n === S.step ? 'aria-current="step"' : ''}><b>${n}</b><span>${t}</span></button>`; }).join('')}</nav>`;

  function render() {
    stopSpeak();
    if (S.step > 2 && !S.srcs.length) S.step = 2;
    S.maxStep = Math.max(S.maxStep || 1, S.step);
    const body = [null, stepTopic, stepSources, stepMark, stepTable, stepWrite, stepCheck][S.step]();
    const saveBar = S.step > 1 ? `<div class="savebar"><span id="saveSt" class="savest" role="status" aria-live="polite"></span><button class="btn sec sm" id="saveTop">💾 שמירה לקובץ</button></div>` : '';
    app.innerHTML = stepper() + saveBar + `<div class="stage s${S.step}">${body}</div>`;
    const cl = S.step === 4 && S.v4 === 'clu';
    printArea.innerHTML = S.step === 2 && S.srcs.length ? srcsPrintHTML() : S.step === 4 ? (cl ? cluHTML(true) : tableHTML(true)) : S.step === 6 ? finalHTML(true) : '';
    printArea.className = S.step === 4 && !cl ? 'land' : '';
    wire();
    saveNow();
    paintSave();
  }
  function go(n) { S.step = n; if (n !== 4) rv = null; if (n !== 3) catEdit = false; toast(""); render(); scrollTo(0, 0); }
  function keep() { const y = scrollY; render(); scrollTo(0, y); }

  function download(name, data, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type }));
    a.download = name.replace(/[\\/:*?"<>|]+/g, ' ').trim();
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const topicName = () => S.topic.trim() || (S.srcs[0] && S.srcs[0].title) || 'הנושא שלי';
  const driveTip = '<p class="muted small">☁️ שמירה בדרייב: מורידים את הקובץ, ואז בדרייב לוחצים <b>➕ חדש</b> ← <b>העלאת קובץ</b>.</p>';
  /* אחרי שמירת קובץ עבודה – הסבר מה עושים איתו (ילדים פותחים אותו בלחיצה כפולה ומתבלבלים) */
  function saveWork() {
    download(`עבודה – ${topicName()}.json`, JSON.stringify(S), 'application/json');
    let m = document.getElementById('savedMsg');
    if (!m) { m = document.createElement('div'); m.id = 'savedMsg'; m.setAttribute('role', 'status'); document.body.appendChild(m); }
    m.innerHTML = `<button class="x" aria-label="סגירה">✕</button><b>💾 קובץ העבודה נשמר בתיקיית ההורדות.</b>
      <ul><li><b>לא פותחים אותו בלחיצה כפולה</b> – הוא נפתח רק בתוך האתר.</li>
      <li>כדי להמשיך: באתר, בשלב 1 ← <b>📂 פתיחת קובץ עבודה</b> ← בוחרים את הקובץ.</li>
      <li>☁️ אפשר לשמור אותו בדרייב: <b>➕ חדש ← העלאת קובץ</b>. כדי להמשיך – מורידים אותו מהדרייב ופותחים כאן.</li></ul>`;
    m.hidden = false;
    m.querySelector('.x').onclick = () => { m.hidden = true; };
  }

  /* ---------- דיוקנאות בבאנר: דמויות מופת יהודיות. התמונות נטענות מוויקיפדיה העברית (כמו תמונות הערכים),
     נשמרות במכשיר לשבוע; בלי רשת – צללית בצבע. ---------- */
  /* [ערך בוויקיפדיה, שם להצגה, צבע הצללית, תמונה מקומית (meida/img) אם יש] */
  const HEROES = [['בנימין זאב הרצל', 'הרצל', '#2f6f6a', 'herzl.jpg'], ['אליעזר בן-יהודה', 'אליעזר בן־יהודה', '#2c5fa8', 'benyehuda.jpg'], ['רחל המשוררת', 'רחל המשוררת', '#8a5a9e', 'rachel.jpg'],
    ['חנה סנש', 'חנה סנש', '#c9963b', 'szenes.jpg'], ['גולדה מאיר', 'גולדה מאיר', '#3d5a98', 'golda.jpg'], ['אילן רמון', 'אילן רמון', '#1f6f68', 'ramon.jpg']];
  const PKEY = 'meida-portraits';
  let heroImg = (() => { try { const o = JSON.parse(localStorage.getItem(PKEY) || 'null'); return o && Date.now() - o.t < 7 * 864e5 ? o.m : null; } catch (e) { return null; } })();
  let heroAsked = false;
  const silhouette = c => `<svg viewBox="0 0 60 76" aria-hidden="true"><rect width="60" height="76" fill="#f6efe1"/><circle cx="30" cy="30" r="12" fill="${c}"/><path d="M10 76c2-16 10-24 20-24s18 8 20 24z" fill="${c}"/></svg>`;
  const heroFrames = () => `<div class="frames" role="list" aria-label="דמויות מופת">${HEROES.map(([t, name, c, loc]) => `<figure class="pf" role="listitem"><span class="ph">${loc || (heroImg && heroImg[t]) ? `<img src="${esc(loc ? 'meida/img/' + loc : heroImg[t])}" alt="" loading="lazy">` : silhouette(c)}</span><figcaption>${esc(name)}</figcaption></figure>`).join('')}</div>`;
  async function loadHeroes() {
    if (heroImg || heroAsked || HEROES.every(h => h[3])) return; heroAsked = true;
    try {
      const d = await wikiApi({ action: 'query', titles: HEROES.filter(h => !h[3]).map(h => h[0]).join('|'), redirects: '1', prop: 'pageimages', piprop: 'thumbnail', pithumbsize: '200', pilimit: '10' });
      const q = d && d.query; if (!q || !q.pages) return;
      const back = {}; [].concat(q.normalized || [], q.redirects || []).forEach(r => { back[r.to] = back[r.from] || r.from; });
      const m = {};
      q.pages.forEach(pg => { const t = back[pg.title] || pg.title; if (pg.thumbnail && /^https:\/\/upload\.wikimedia\.org\//.test(pg.thumbnail.source) && HEROES.some(h => h[0] === t)) m[t] = pg.thumbnail.source; });
      if (!Object.keys(m).length) return;
      heroImg = m;
      try { localStorage.setItem(PKEY, JSON.stringify({ t: Date.now(), m })); } catch (e) { /* אין מקום – לא נורא */ }
      const f = document.querySelector('#app .hero .frames'); if (f) f.outerHTML = heroFrames();
    } catch (e) { /* בלי רשת – נשארות הצלליות */ }
  }

  /* ---------- שלב 1: נושא וקטגוריות ---------- */
  /* עריכת קטגוריות – אותו עורך בשלב 1 ובמסך הסימון */
  function catsEditor() {
    const type = M.TYPES.find(t => t.id === S.type) || M.TYPES[0];
    const sugg = type.cats.filter(t => !S.cats.some(c => c.t === t));
    return `<div class="cats">${S.cats.map((c, i) => `<div class="catrow"><span class="sw" style="background:${col(c).bg};border-color:${col(c).bd}" aria-hidden="true"></span><input class="inp" data-cat="${c.id}" value="${esc(c.t)}" aria-label="קטגוריה ${i + 1}" placeholder="שם הקטגוריה"><button class="x" data-cdel="${c.id}" aria-label="מחיקת הקטגוריה" ${S.cats.length <= 1 ? 'disabled' : ''}>✕</button></div>`).join('')}</div>
      ${S.cats.length < M.MAX_CATS ? `<div class="sugg"><span class="muted small">רעיונות:</span> ${sugg.map(t => `<button class="chip" data-cadd="${esc(t)}">+ ${esc(t)}</button>`).join('')}<button class="chip" data-cadd="">+ קטגוריה משלי</button></div>` : ''}`;
  }
  function stepTopic() {
    const has = S.srcs.length || S.hls.length;
    return `
    <section class="hero">
      <svg class="medal" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="gm" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe7a1"/><stop offset=".55" stop-color="#e7b43c"/><stop offset="1" stop-color="#b9821c"/></linearGradient></defs><circle cx="50" cy="50" r="46" fill="none" stroke="url(#gm)" stroke-width="3" opacity=".7"/><path d="M50 12l10.6 23.4 25.6 2.8-19.1 17.3 5.4 25.2L50 67.9 27.5 80.7l5.4-25.2L13.8 38.2l25.6-2.8z" fill="url(#gm)"/></svg>
      ${heroFrames()}
      <h1>דמויות <span class="gold">מופת</span></h1>
      <p class="kicker">אנשים שחלמו, העזו ושינו את העולם – ואתם תספרו את הסיפור שלהם</p>
      <ul class="traits" aria-label="מה הופך דמות למופת"><li>אומץ</li><li>נחישות</li><li>חזון</li><li>נתינה</li><li>פריצת דרך</li></ul>
      <p class="sub">קוראים כמה טקסטים על הדמות, מסמנים מידע במרקרים צבעוניים, מסדרים אותו בטבלה – וכותבים טקסט מידעי משלכם.</p>
      <div class="resume">
        ${has ? `<span>📂 עבודה שמורה: <b>${esc(topicName())}</b></span><button class="btn" data-go="${Math.min(Math.max(S.maxStep, 2), 6)}">ממשיכים מאיפה שהפסקתי</button><button class="btn sec" id="newWork">🗑️ עבודה חדשה</button>` : ''}${!has && S.topic.trim() ? '<button class="btn sec" id="newWork">🗑️ עבודה חדשה</button>' : ''}
        <label class="btn sec file">📂 פתיחת קובץ עבודה<input type="file" id="openWork" accept=".json,application/json" hidden></label>
      </div>
    </section>
    <div class="card">
      <h2>1. על איזו דמות אני כותב/ת?</h2>
      <input class="inp big" id="topic" value="${esc(S.topic)}" placeholder="שם הדמות" aria-label="שם הדמות">
    </div>
    <div class="card">
      <h2>2. על כמה טקסטים אני עובד/ת?</h2>
      <div class="onepick" role="radiogroup" aria-label="כמה טקסטים">
        <button class="chip${S.one ? ' on' : ''}" role="radio" aria-checked="${!!S.one}" data-one="1" ${!S.one && S.srcs.length > 1 ? 'disabled' : ''}>📄 טקסט אחד</button>
        <button class="chip${S.one ? '' : ' on'}" role="radio" aria-checked="${!S.one}" data-one="0">📚 שניים או שלושה טקסטים (משלבים ביניהם)</button>
      </div>
      ${!S.one && S.srcs.length > 1 ? '<p class="muted small">כבר יש בעבודה יותר מטקסט אחד. כדי לעבור לטקסט אחד – מסירים טקסטים בשלב 2.</p>' : ''}
    </div>
    <div class="card">
      <h2>3. קטגוריות – מה אני רוצה לדעת על הדמות?</h2>
      <p class="muted small">לכל קטגוריה מרקר בצבע משלה. בטקסטים תסמנו בצבע הזה כל מידע ששייך לקטגוריה. (2–${M.MAX_CATS} קטגוריות)</p>
      ${catsEditor()}
    </div>
    <div class="rnav end"><button class="btn" data-go="2" ${S.cats.some(c => c.t.trim()) ? '' : 'disabled'}>לבחירת הטקסטים ←</button></div>
    <p class="note">מה שאתם כותבים לא נשלח לשום מקום. העבודה נשמרת רק במכשיר הזה ובקבצים שאתם מורידים.</p>`;
  }

  /* ---------- שלב 2: הטקסטים ---------- */
  /* מצב לוח ההוספה (לא נשמר): לשונית, לאן מוסיפים (טקסט קיים = קטע נוסף), הודעה, והשדות שהוקלדו */
  let addTab = 'wiki', addTo = '', addMsg = '';
  const pd = { title: '', src: '', head: '', text: '' };
  const wordsOf = sec => M.units(sec).reduce((b, u) => b + M.countWords(u.text), 0);
  function stepSources() {
    const full = S.srcs.length >= maxSrc();
    const pasted = S.srcs.filter(s => s.kind !== 'wiki');
    if (addTo && !pasted.some(s => s.id === addTo)) addTo = '';
    if (full && !addTo && pasted.length) addTo = pasted[0].id;
    const canAdd = !full || pasted.length;
    if (full && addTab === 'wiki') addTab = 'paste';
    const tabBtn = (k, t) => `<button role="tab" class="tab${addTab === k ? ' on' : ''}" data-tab="${k}" aria-selected="${addTab === k}">${t}</button>`;
    return `
    <h1>הטקסטים שלי</h1>
    <p class="muted">${S.one ? 'עובדים על <b>טקסט אחד</b> על הדמות. (רוצים כמה טקסטים? משנים בשלב 1.)' : `אפשר עד ${M.MAX_SRC} טקסטים על הדמות. <b>לטקסט המסכם צריך מידע משני טקסטים לפחות.</b>`}</p>
    <div class="srcs">${S.srcs.map((s, i) => `<div class="srccard">
      <span class="num">${i + 1}</span>
      ${s.img ? `<img src="${esc(s.img)}" alt="">` : '<span class="noimg">📄</span>'}
      <div class="si"><b>טקסט ${i + 1}: ${esc(s.title)}</b><span class="muted small">${s.kind === 'wiki' ? 'ויקיפדיה' : esc(s.url || 'טקסט שהודבק')} · ${s.secs.reduce((a, x) => a + wordsOf(x), 0)} מילים · ${s.secs.length} ${s.kind === 'wiki' ? 'פרקים' : s.secs.length === 1 ? 'קטע' : 'קטעים'} · ${S.hls.filter(h => h.src === s.id).length} סימונים</span>
        ${s.kind !== 'wiki' && s.secs.length > 1 ? `<details class="parts"><summary>הקטעים בטקסט</summary><ol>${s.secs.map((x, k) => `<li><span>${esc(x.t)} <span class="muted small">· ${wordsOf(x)} מילים</span></span><button class="x sm" data-pdel="${s.id}|${k}" aria-label="מחיקת הקטע ${esc(x.t)}">✕</button></li>`).join('')}</ol></details>` : ''}
      </div>
      <div class="sbtns">
        ${s.kind !== 'wiki' ? `<button class="tb sm" data-addto="${s.id}">➕ עוד קטע</button>` : ''}
        <button class="tb sm" data-read="${s.id}">לסימון</button>
        <button class="x" data-srm="${s.id}" aria-label="הסרת הטקסט">🗑️</button>
      </div>
    </div>`).join('') || '<p class="muted">עוד לא הוספתם טקסט.</p>'}</div>
    ${S.srcs.length ? `<div class="card manual">
      <h2>🖨️ עובדים על דף? הטקסטים נקיים להדפסה</h2>
      <p class="muted small">כל הטקסטים שהוספתם – בלי פרסומות, קישורים והערות שוליים, בכתב גדול ומרווח ועם שוליים רחבים לסימון במרקר ולהערות. בסוף – טבלת מיפוי ריקה למילוי ביד.</p>
      <label class="tg"><input type="checkbox" id="mTable" ${S.opts.mTable === false ? '' : 'checked'}> להוסיף טבלת מיפוי ריקה</label>
      <div class="acts row"><button class="btn" id="prSrcs">🖨️ הדפסת הטקסטים</button><button class="btn sec" id="dlSrcs">⬇️ הורדה כקובץ Word</button></div>
    </div>` : ''}
    ${canAdd ? `<div class="card" id="addCard">
      <h2>➕ ${full ? 'הוספת קטע לטקסט שכבר יש' : `הוספת טקסט ${S.srcs.length + 1}`}</h2>
      <div id="addMsg" aria-live="polite">${addMsg}</div>
      <div class="tabs" role="tablist">
        ${full ? '' : tabBtn('wiki', '🔎 ויקיפדיה – שם או קישור')}${tabBtn('paste', '📋 הדבקה (אפשר כמה קטעים)')}${tabBtn('file', '📄 קובץ Word')}
      </div>
      ${full ? '' : `<div id="srcWiki" ${addTab === 'wiki' ? '' : 'hidden'}>
        <p class="muted small">כותבים את שם הדמות – <b>או מדביקים קישור לערך בוויקיפדיה</b> (מעתיקים אותו משורת הכתובת בדפדפן). הערך ייטען נקי, מחולק לפרקים.</p>
        <form id="wikiForm" class="search">
          <input class="inp" id="wq" type="search" placeholder="שם הדמות או קישור לערך" value="${esc(S.lastQ || S.topic)}" aria-label="שם הדמות או קישור לערך בוויקיפדיה" autocomplete="off">
          <button class="btn" type="submit">טעינה</button>
        </form>
        <div id="results" aria-live="polite"></div>
      </div>`}
      <div id="srcPaste" ${addTab === 'paste' ? '' : 'hidden'}>
        <div class="how small">📋 <b>אפשר להדביק כמה פעמים.</b> מעתיקים קטע (למשל פרק אחד מוויקיפדיה או מאתר), מדביקים ולוחצים "הוספה". אחר כך מעתיקים את הקטע הבא – והוא נכנס לאותו טקסט.</div>
        <label class="lbl" for="pTo">לאן להוסיף?</label>
        <select class="inp" id="pTo">${full ? '' : `<option value="">טקסט חדש (טקסט ${S.srcs.length + 1})</option>`}${pasted.map(s => `<option value="${s.id}" ${addTo === s.id ? 'selected' : ''}>קטע נוסף לטקסט ${srcNo(s.id)}: ${esc(s.title)}</option>`).join('')}</select>
        <div id="pNew" ${addTo ? 'hidden' : ''}>
          <input class="inp" id="pTitle" value="${esc(pd.title)}" placeholder="שם הטקסט (למשל: חנה סנש – אתר מורשת)" aria-label="שם הטקסט">
          <input class="inp" id="pSrc" value="${esc(pd.src)}" placeholder="מאיפה הטקסט? (שם האתר או הקישור)" aria-label="מאיפה הטקסט">
        </div>
        <input class="inp" id="pHead" value="${esc(pd.head)}" placeholder="שם הקטע – לא חובה (למשל: ילדות)" aria-label="שם הקטע">
        <textarea class="inp" id="pText" rows="7" placeholder="הדביקו כאן את הטקסט (Ctrl+V, או לחיצה ארוכה ← הדבקה)" aria-label="הטקסט">${esc(pd.text)}</textarea>
        <div class="row"><button class="btn" id="pGo">${addTo ? 'הוספת הקטע' : 'הוספת הטקסט'}</button></div>
      </div>
      <div id="srcFile" ${addTab === 'file' ? '' : 'hidden'}>
        <p class="muted small">קובץ Word (‎.docx) או קובץ טקסט (‎.txt). הטקסט מהקובץ יופיע בלשונית ההדבקה – שם בודקים אותו ומוסיפים.<br>מסמך של Google Docs: בתפריט "קובץ ← הורדה ← Microsoft Word", ואז בוחרים אותו כאן (או פשוט מעתיקים ומדביקים).</p>
        <label class="btn file">📄 בחירת קובץ<input type="file" id="pFile" accept=".docx,.txt,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden></label>
      </div>
    </div>` : `<p class="fb">${S.one ? 'יש כבר טקסט. כדי להחליף אותו – מסירים אותו (🗑️) ומוסיפים אחר.' : `יש כבר ${M.MAX_SRC} טקסטים. כדי להחליף טקסט – מסירים אחד (🗑️) ומוסיפים אחר.`}</p>`}
    <div class="rnav"><button class="btn sec" data-go="1">→ נושא וקטגוריות</button><button class="btn" data-go="3" ${S.srcs.length ? '' : 'disabled'}>לסימון בטקסטים ←</button></div>`;
  }
  /* הדפסה ידנית: הטקסטים נקיים + טבלת מיפוי ריקה */
  const showHead = (src, sec) => src.secs.length > 1 || (sec.t && sec.t !== 'פתיחה');
  function srcsPrintHTML() {
    const blank = S.opts.mTable !== false;
    return `<div class="pname">שם: ____________________ &nbsp; כיתה: ______ &nbsp; הדמות: ${esc(S.topic || '____________')}</div>
    ${S.srcs.map((src, i) => `<section class="ptext${i ? ' pbreak' : ''}"><h1 class="ptitle">טקסט ${i + 1}: ${esc(src.title)}</h1><p class="psrc">מקור: ${srcLine(src)}</p>
      ${src.secs.map(sec => { let out = showHead(src, sec) ? `<h2>${esc(sec.t)}</h2>` : '', inList = false;
        M.units(sec).forEach(u => { if (u.li && !inList) { out += '<ul>'; inList = true; } if (!u.li && inList) { out += '</ul>'; inList = false; } out += u.li ? `<li>${esc(u.text)}</li>` : `<p>${esc(u.text)}</p>`; });
        return out + (inList ? '</ul>' : ''); }).join('')}
    </section>`).join('')}
    ${blank ? `<section class="ptext pbreak"><h1 class="ptitle">טבלת מיפוי – ${esc(S.topic || '')}</h1>
      <table class="map blank"><thead><tr><th class="cat">קטגוריה</th>${S.srcs.map((x, i) => `<th>טקסט ${i + 1}</th>`).join('')}</tr></thead>
      <tbody>${S.cats.map(c => `<tr><th class="cat" style="--hb:${col(c).bg};--hd:${col(c).bd}">${esc(c.t)}</th>${S.srcs.map(() => '<td></td>').join('')}</tr>`).join('')}</tbody></table></section>` : ''}`;
  }
  function srcsDocx() {
    const PB = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
    let body = M.wP([{ t: `שם: ____________________   כיתה: ______   הדמות: ${S.topic || '____________'}`, sz: 22 }], { after: 240 });
    S.srcs.forEach((src, i) => {
      if (i) body += PB;
      body += M.wP([{ t: `טקסט ${i + 1}: ${src.title}`, b: true, sz: 34 }], { after: 80 }) + M.wP([{ t: 'מקור: ' + srcPlain(src), sz: 20, color: '555555' }], { after: 240 });
      src.secs.forEach(sec => {
        if (showHead(src, sec)) body += M.wP([{ t: sec.t, b: true, sz: 28 }], { after: 100 });
        M.units(sec).forEach(u => { body += M.wP([{ t: (u.li ? '• ' : '') + u.text, sz: 28 }], { after: 160, line: 420 }); });
      });
    });
    if (S.opts.mTable !== false) {
      const n = S.srcs.length, widths = [2400, ...S.srcs.map(() => Math.floor(7500 / n))];
      body += PB + M.wP([{ t: `טבלת מיפוי – ${S.topic || ''}`, b: true, sz: 34 }], { center: true, after: 200 })
        + M.wTable([[{ fill: 'E3F1F4', paras: [[{ t: 'קטגוריה', b: true }]] }, ...S.srcs.map((x, i) => ({ fill: 'E3F1F4', paras: [[{ t: `טקסט ${i + 1}`, b: true }]] }))],
          ...S.cats.map(c => [{ fill: M.hex(col(c).bg), paras: [[{ t: c.t, b: true }], [{ t: '' }], [{ t: '' }], [{ t: '' }], [{ t: '' }]] }, ...S.srcs.map(() => ({ paras: [] }))])], widths);
    }
    download(`הטקסטים – ${topicName()}.docx`, M.docx(body), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  }

  async function wikiApi(params) {
    const u = API + '?' + new URLSearchParams(Object.assign({ format: 'json', formatversion: '2', origin: '*' }, params));
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 12000);
    try {
      const r = await fetch(u, { signal: ctl.signal });
      if (!r.ok) throw new Error('http ' + r.status);
      return await r.json();
    } finally { clearTimeout(t); }
  }
  const netFail = `<div class="fb bad">לא הצלחנו להתחבר לוויקיפדיה (אולי אין אינטרנט, או שהגישה חסומה במחשב הזה).<br>אפשר לפתוח את הערך בדפדפן, להעתיק את הטקסט ולהדביק אותו: <button class="lnk" data-tab="paste">📋 הדבקה</button></div>`;

  async function search(q) {
    const box = $('#results');
    q = q.trim();
    if (!q) return;
    S.lastQ = q; saveSoon();
    box.innerHTML = '<p class="muted">מחפשים…</p>';
    try {
      const d = await wikiApi({ action: 'query', generator: 'search', gsrsearch: q, gsrlimit: '8', gsrnamespace: '0', prop: 'pageimages|extracts|pageprops', piprop: 'thumbnail', pithumbsize: '120', pilimit: '8', exintro: '1', explaintext: '1', exsentences: '2', exlimit: '8', ppprop: 'disambiguation' });
      const pages = ((d.query && d.query.pages) || []).filter(p => !(p.pageprops && 'disambiguation' in p.pageprops)).sort((a, b) => a.index - b.index);
      if (!pages.length) { box.innerHTML = '<div class="fb">לא מצאנו ערך כזה. נסו מילה אחרת או כתיב אחר.</div>'; return; }
      box.innerHTML = `<p class="muted small">בחרו את הערך המתאים:</p><div class="res">${pages.map(p => `
        <button class="ri" data-title="${esc(p.title)}" ${S.srcs.some(s => s.title === p.title) ? 'disabled' : ''}>
          ${p.thumbnail ? `<img src="${esc(p.thumbnail.source)}" alt="" loading="lazy">` : '<span class="noimg">📄</span>'}
          <span><b>${esc(p.title)}${S.srcs.some(s => s.title === p.title) ? ' ✓ כבר נוסף' : ''}</b><span class="ex">${esc(M.cleanLine(p.extract || '').slice(0, 150))}${(p.extract || '').length > 150 ? '…' : ''}</span></span>
        </button>`).join('')}</div>`;
      $$('.ri', box).forEach(b => b.onclick = () => loadWiki(b.dataset.title));
    } catch (e) { box.innerHTML = netFail; wireTabs(box); }
  }
  async function loadWiki(title, anchor) {
    const box = $('#results');
    box.innerHTML = '<p class="muted">טוענים את הערך…</p>';
    try {
      const d = await wikiApi({ action: 'query', prop: 'extracts|pageimages|info', explaintext: '1', exsectionformat: 'wiki', titles: title, redirects: '1', piprop: 'thumbnail', pithumbsize: '480', inprop: 'url' });
      const p = d.query.pages[0];
      if (!p || p.missing) { box.innerHTML = '<div class="fb">לא מצאנו ערך כזה בוויקיפדיה. בדקו את הקישור, או כתבו את שם הדמות.</div>'; return; }
      if (S.srcs.some(s => s.kind === 'wiki' && s.title === p.title)) { box.innerHTML = `<div class="fb">הערך "${esc(p.title)}" כבר נמצא בטקסטים שלכם.</div>`; return; }
      const secs = M.parseWiki(p.extract || '');
      if (!secs.length) { box.innerHTML = '<div class="fb">בערך הזה אין כמעט טקסט. נסו ערך אחר.</div>'; return; }
      const sec = M.secByAnchor(secs, anchor);
      addSource({ kind: 'wiki', title: p.title, url: p.fullurl || ('https://he.wikipedia.org/wiki/' + encodeURIComponent(p.title)), img: p.thumbnail ? p.thumbnail.source : '', secs, sec },
        `✓ הערך "${esc(p.title)}" נוסף כטקסט ${S.srcs.length + 1} (${secs.length} פרקים)${sec ? ` – בסימון הוא ייפתח בפרק "${esc(secs[sec].t)}"` : ''}.`);
    } catch (e) { box.innerHTML = netFail; wireTabs(box); }
  }
  /* קישור שהודבק בתיבת החיפוש */
  function linkTo(L) {
    const box = $('#results');
    if (L.other) {
      box.innerHTML = `<div class="fb">🔗 זה קישור לאתר אחר (לא ויקיפדיה). מאתרים אחרים אי אפשר לטעון טקסט אוטומטית – אבל אפשר להעתיק ממנו:
        <ol class="small"><li><a href="${esc(L.other)}" target="_blank" rel="noopener noreferrer">פותחים את האתר</a> (בלשונית חדשה)</li><li>מסמנים את הטקסט ומעתיקים (Ctrl+C)</li><li>חוזרים לכאן ומדביקים. אפשר להדביק כמה קטעים.</li></ol>
        <button class="btn" id="toPaste">📋 להדבקה – הקישור יירשם כמקור</button></div>`;
      $('#toPaste').onclick = () => { pd.src = L.other; addTo = ''; addTab = 'paste'; addMsg = ''; keep(); $('#pText').focus(); };
    } else if (L.lang !== 'he') box.innerHTML = '<div class="fb">זה קישור לוויקיפדיה בשפה אחרת. הכלי עובד עם ויקיפדיה בעברית – כתבו את שם הדמות בעברית.</div>';
    else if (!L.title) box.innerHTML = '<div class="fb">לא מצאנו בקישור שם של ערך. פתחו את הערך בוויקיפדיה והעתיקו את הכתובת שלו.</div>';
    else loadWiki(L.title, L.anchor);
  }
  function addSource(src, msg) {
    if (S.srcs.length >= maxSrc()) return;
    src.id = uid('t'); src.sec = src.sec || 0;
    S.srcs.push(src);
    if (!S.cur || !srcOf(S.cur)) S.cur = src.id;
    if (!S.topic.trim()) S.topic = src.title;
    addMsg = `<div class="fb ok">${msg}</div>`;
    if (src.kind !== 'wiki') addTo = src.id;
    keep();
    const c = $$('.srccard').pop(); if (c) { c.classList.add('new'); c.scrollIntoView({ block: 'center' }); }
  }
  /* קטע נוסף לטקסט שכבר יש (הדבקה בכמה פעמים) */
  function addPart() {
    const t = pd.text, target = addTo && srcOf(addTo), head = pd.head.trim();
    if (M.countWords(t) < (target ? 8 : 20)) { alert(target ? 'הדביקו קטע ארוך יותר (לפחות משפט או שניים).' : 'הדביקו טקסט ארוך יותר (לפחות כמה משפטים).'); return; }
    const secs = M.parsePlain(t);
    if (!secs.length) { alert('לא מצאנו טקסט להוסיף.'); return; }
    if (head && secs[0].t === 'פתיחה') secs[0].t = head;
    if (!target) {
      addSource({ kind: 'paste', title: pd.title.trim() || `טקסט ${S.srcs.length + 1}`, url: pd.src.trim(), img: '', secs },
        `✓ נוסף טקסט ${S.srcs.length + 1}. <b>יש עוד קטעים מאותו מקור?</b> מעתיקים, מדביקים כאן ולוחצים "הוספת הקטע" – והם ייכנסו לאותו טקסט.`);
      Object.assign(pd, { title: '', src: '', head: '', text: '' }); keep(); return;
    }
    if (!head && secs[0].t === 'פתיחה') secs[0].t = 'קטע ' + (target.secs.length + 1);
    const have = new Set(target.secs.flatMap(x => M.units(x).map(u => u.text)));
    if (secs.every(x => M.units(x).every(u => have.has(u.text)))) { alert('הקטע הזה כבר נמצא בטקסט.'); return; }
    target.secs.push(...secs);
    addMsg = `<div class="fb ok">✓ הקטע "${esc(secs[0].t)}" נוסף לטקסט ${srcNo(target.id)} (עכשיו יש בו ${target.secs.length} קטעים). אפשר להעתיק את הקטע הבא ולהדביק אותו כאן.</div>`;
    pd.head = ''; pd.text = '';
    keep(); $('#pText').focus();
  }
  async function readFile(f) {
    const nm = f.name.replace(/\.[^.]+$/, ''), done = text => {
      pd.text = text; if (!addTo && !pd.title) pd.title = nm;
      addTab = 'paste'; addMsg = `<div class="fb ok">✓ הטקסט מהקובץ "${esc(f.name)}" מוכן למטה. בדקו אותו ולחצו "${addTo ? 'הוספת הקטע' : 'הוספת הטקסט'}".</div>`; keep();
    }, bad = t => { addMsg = `<div class="fb bad">${t}</div>`; keep(); };
    if (/\.docx$/i.test(f.name)) {
      try { const t = await M.docxText(await f.arrayBuffer()); if (M.countWords(t) < 5) throw 0; done(t); }
      catch (e) { bad('לא הצלחנו לקרוא את קובץ ה-Word. פתחו אותו, העתיקו את הטקסט והדביקו אותו.'); }
    } else if (/\.doc$/i.test(f.name)) bad('זה קובץ Word ישן (‎.doc). פתחו אותו ושמרו בשם כ-‎.docx – או העתיקו את הטקסט והדביקו.');
    else if (/\.pdf$/i.test(f.name)) bad('מקובץ PDF אי אפשר לקרוא כאן. פתחו אותו, העתיקו את הטקסט והדביקו.');
    else { const rd = new FileReader(); rd.onload = () => done(String(rd.result)); rd.onerror = () => bad('לא הצלחנו לקרוא את הקובץ.'); rd.readAsText(f); }
  }


  /* ---------- שלב 3: סימון ---------- */
  function unitHTML(text, si, ui, src) {
    const hls = S.hls.filter(h => h.src === src.id && h.sec === si && h.u === ui);
    return M.segments(text, hls).map(sn => `<span class="sn" data-sn="${sn.sn}" tabindex="0">${sn.parts.map(p => {
      const t = esc(text.slice(p.s, p.e));
      if (!p.hl && !p.par) return t;
      const c = p.hl && catOf(p.hl.cat);
      const st = c ? ` data-h="${p.hl.id}" style="--hb:${col(c).bg};--hd:${col(c).bd}" title="${esc(c.t)}"` : '';
      return `<span class="seg${p.par ? ' par' : ''}${c ? ' hl' : ''}"${st}>${t}</span>`;
    }).join('')}</span>`).join('');
  }
  function secHTML(src, si) {
    const us = M.units(src.secs[si]);
    let out = '', inList = false;
    us.forEach((u, ui) => {
      if (u.li && !inList) { out += '<ul class="plist">'; inList = true; }
      if (!u.li && inList) { out += '</ul>'; inList = false; }
      out += `<${u.li ? 'li' : 'p'} class="unit${u.li ? '' : ' para'}" data-u="${ui}">${unitHTML(u.text, si, ui, src)}</${u.li ? 'li' : 'p'}>`;
    });
    return out + (inList ? '</ul>' : '');
  }

  function stepMark() {
    if (!srcOf(S.cur)) S.cur = S.srcs[0].id;
    const src = srcOf(S.cur), si = Math.min(src.sec || 0, src.secs.length - 1), sec = src.secs[si];
    const w = M.units(sec).reduce((a, u) => a + M.countWords(u.text), 0);
    const mine = S.hls.filter(h => h.src === src.id);
    return `
    <div class="srctabs" role="tablist" aria-label="הטקסטים">${S.srcs.map((s, i) => `<button role="tab" aria-selected="${s.id === src.id}" class="stab${s.id === src.id ? ' on' : ''}" data-cur="${s.id}"><b>טקסט ${i + 1}</b> ${esc(s.title)}</button>`).join('')}${S.srcs.length < maxSrc() ? '<button class="stab add" data-go="2">+ טקסט</button>' : ''}</div>
    <div class="markers" role="toolbar" aria-label="מרקרים">
      ${S.cats.map(c => `<button class="mk${S.mode === 'mark' && S.active === c.id ? ' on' : ''}" data-mk="${c.id}" style="--hb:${col(c).bg};--hd:${col(c).bd}" aria-pressed="${S.mode === 'mark' && S.active === c.id}"><span class="sw"></span>${esc(c.t || '(בלי שם)')} <span class="cnt">${mine.filter(h => h.cat === c.id).length}</span></button>`).join('')}
      <span class="sep"></span>
      <button class="mk tool${S.mode === 'word' ? ' on' : ''}" data-mode="word" aria-pressed="${S.mode === 'word'}">📖 מילה קשה</button>
      <button class="mk tool${S.mode === 'erase' ? ' on' : ''}" data-mode="erase" aria-pressed="${S.mode === 'erase'}">🧽 מחיקה</button>
      <button class="mk tool" id="undo" ${undoStack.length ? '' : 'disabled'}>↶ ביטול</button>
      <button class="mk tool${catEdit ? ' on' : ''}" id="catEdit" aria-expanded="${catEdit}">✏️ עריכת קטגוריות</button>
    </div>
    ${catEdit ? `<div class="box catpanel"><h3>✏️ הקטגוריות שלי</h3><p class="muted small">משנים שם, מוחקים (✕) או מוסיפים קטגוריה. הסימונים נשארים בקטגוריה שלהם גם אחרי שינוי שם.</p>${catsEditor()}<div class="acts row"><button class="btn sm" id="catDone">סיום עריכה</button></div></div>` : ''}
    <div class="how small">${S.mode === 'erase' ? '🧽 <b>מצב מחיקה:</b> לוחצים על סימון כדי למחוק אותו.' : S.mode === 'word' ? '📖 <b>מילה קשה:</b> מסמנים מילה בטקסט – והיא נכנסת לרשימת המילים.' : `🖍️ בוחרים מרקר, ואז ${touch ? '<b>לוחצים על משפט</b> – או לוחצים לחיצה ארוכה, בוחרים קטע ולוחצים "🖍️ סימון"' : '<b>גוררים עם העכבר על הקטע</b> – או לוחצים על משפט שלם'}. כל סימון נכנס לבד לטבלת המיפוי.`}</div>
    <div class="rlayout">
      <div class="rmain">
        <div class="rhead">
          <div><h1>${esc(src.title)}</h1><p class="muted small">טקסט ${srcNo(src.id)} · מקור: ${src.kind === 'wiki' ? `<a href="${esc(src.url)}" target="_blank" rel="noopener">ויקיפדיה</a>` : esc(src.url || 'טקסט שהודבק')}${src.kind !== 'wiki' ? ` · <button class="lnk" data-addmore="${src.id}">➕ הוספת קטע לטקסט הזה</button>` : ''}</p></div>
          ${src.img ? `<img class="rimg" src="${esc(src.img)}" alt="${esc(src.title)}">` : ''}
        </div>
        <div class="tools" role="toolbar" aria-label="כלי קריאה">
          <button class="tb" id="fsM" aria-label="כתב קטן יותר">א−</button><button class="tb" id="fsP" aria-label="כתב גדול יותר">א+</button>
          <label class="tg"><input type="checkbox" id="vSent" ${S.view.sent ? 'checked' : ''}> משפט בכל שורה</label>
          <label class="tg"><input type="checkbox" id="vPar" ${S.view.nopar ? 'checked' : ''}> בלי סוגריים</label>
          ${'speechSynthesis' in window ? '<button class="tb" id="say">🔊 הקראה</button>' : ''}
        </div>
        <div class="fb bad small" id="sayMsg" role="status" hidden></div>
        ${src.secs.length > 1 ? `<nav class="toc" aria-label="פרקים">${src.secs.map((s, i) => `<button class="chip${i === si ? ' on' : ''}" data-sec="${i}">${esc(s.t)}${mine.some(h => h.sec === i) ? ' <span class="dot" aria-label="יש סימונים">●</span>' : ''}</button>`).join('')}</nav>` : ''}
        <article class="reader fs${S.view.fs}${S.view.sent ? ' sent' : ''}${S.view.nopar ? ' nopar' : ''} m-${S.mode}" id="reader">
          <h2>${esc(sec.t)} <span class="muted small">· ${w} מילים · כ-${Math.max(1, Math.round(w / 90))} דק' קריאה</span></h2>
          ${secHTML(src, si)}
        </article>
        <div class="rnav">
          ${si > 0 ? `<button class="btn sec" data-sec="${si - 1}">→ הפרק הקודם</button>` : '<span></span>'}
          ${si < src.secs.length - 1 ? `<button class="btn sec" data-sec="${si + 1}">הפרק הבא ←</button>` : ''}
        </div>
      </div>
      <aside class="rside">
        <div class="box"><h3>📊 מה סימנתי</h3>
          <table class="mini"><tr><th></th>${S.srcs.map((s, i) => `<th>טקסט ${i + 1}</th>`).join('')}</tr>
          ${S.cats.map(c => `<tr><th><span class="sw sm" style="background:${col(c).bg};border-color:${col(c).bd}"></span>${esc(c.t)}</th>${S.srcs.map(s => `<td>${S.hls.filter(h => h.src === s.id && h.cat === c.id).length || '·'}</td>`).join('')}</tr>`).join('')}</table>
          ${S.hls.length ? `<p class="small rvline">✅ בדקתי ${S.hls.filter(h => h.ok).length} מתוך ${S.hls.length} סימונים</p><button class="btn sec wide" id="rvStart">✅ בודקים את הסימונים</button>` : ''}
        </div>
        <div class="box"><h3>📖 מילים קשות</h3>
          ${S.words.length ? S.words.map((x, i) => `<div class="wrow"><b>${esc(x.w)}</b><input class="inp sm" data-wm="${i}" value="${esc(x.m)}" placeholder="מה זה אומר? (נחשו מההקשר)"><button class="x" data-wdel="${i}" aria-label="מחיקת המילה">✕</button></div>`).join('') : '<p class="muted small">אין עדיין.</p>'}
          <div class="wadd"><input class="inp sm" id="wNew" placeholder="הוספת מילה" aria-label="הוספת מילה"><button class="tb sm" id="wAdd">הוספה</button></div>
        </div>
        <button class="btn wide" data-go="4" ${S.hls.length ? '' : 'disabled'}>לטבלת המיפוי ←</button>
      </aside>
    </div>
    <button id="selBtn" class="selbtn" hidden>🖍️ סימון</button>`;
  }

  /* מיקום בתוך יחידה = אורך הטקסט מתחילת היחידה עד הנקודה (הטקסט המוצג זהה לטקסט המקורי) */
  function offsetIn(unit, node, off) { const r = document.createRange(); r.setStart(unit, 0); r.setEnd(node, off); return r.toString().length; }
  let catEdit = false;

  /* ---------- ביטול (↶) ----------
   * סימונים ומילים: שומרים את הרשימות לפני השינוי ({t:'hl'}).
   * מחיקות (קטגוריה, קטע, טקסט, בועה, עבודה שלמה): שומרים בדיוק מה נמחק ומחזירים אותו – עם כל הקשרים
   * (סימונים, פסקה, אשכול, "השתמשתי במידע מ") – בלי לבטל דברים אחרים שנעשו בינתיים.
   * הרשימה נשמרת ב-sessionStorage: "ביטול" עובד גם אחרי רענון של אותה לשונית. */
  const UKEY = 'meida-undo', UMAX = 30;
  let undoStack = (() => { try { const a = JSON.parse(sessionStorage.getItem(UKEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } })();
  function keepUndo() {
    for (;;) {
      try { sessionStorage.setItem(UKEY, JSON.stringify(undoStack)); return; }
      catch (e) { if (!undoStack.length) return; undoStack.shift(); /* אין מקום – מוותרים על הישן ביותר */ }
    }
  }
  function pushU(entry) { undoStack.push(entry); if (undoStack.length > UMAX) undoStack.shift(); keepUndo(); toast(''); }
  const pushUndo = () => pushU({ t: 'hl', hls: JSON.parse(JSON.stringify(S.hls)), words: JSON.parse(JSON.stringify(S.words)) });
  const freeColor = () => { const used = new Set(S.cats.map(c => c.c)); return [...Array(M.MAX_CATS).keys()].find(k => !used.has(k)); };
  /* מחזיר הודעה (מחרוזת) אם אי אפשר לבטל */
  function undoOne(u) {
    if (u.t === 'hl') { S.hls = u.hls; S.words = u.words; return ''; }
    if (u.t === 'all') { S = load(u.S); return ''; }
    if (u.t === 'cat') {
      if (S.cats.length >= M.MAX_CATS) return `יש כבר ${M.MAX_CATS} קטגוריות. כדי להחזיר את "${u.cat.t}" – מחקו קודם קטגוריה אחרת.`;
      const c = Object.assign({}, u.cat); if (S.cats.some(x => x.c === c.c)) c.c = freeColor();
      S.cats.splice(Math.min(u.i, S.cats.length), 0, c);
      S.hls.push(...u.hls);
      const d = S.draft; ['paras', 'heads', 'used'].forEach(k => { if (u.d[k] !== undefined) d[k][c.id] = u.d[k]; });
      if (u.d.tf !== undefined) (d.tf || (d.tf = {}))[c.id] = u.d.tf;
      if (u.d.tfOpen !== undefined) (d.tfOpen || (d.tfOpen = {}))[c.id] = u.d.tfOpen;
      if (u.clu) S.clu[c.id] = u.clu;
      return '';
    }
    if (u.t === 'part') {
      const src = srcOf(u.src); if (!src) return 'הטקסט של הקטע כבר לא קיים.';
      S.hls.forEach(h => { if (h.src === u.src && h.sec >= u.k) h.sec++; });
      src.secs.splice(u.k, 0, u.sec); S.hls.push(...u.hls); src.sec = u.cur;
      return '';
    }
    if (u.t === 'src') {
      if (S.srcs.length >= maxSrc()) return S.one ? 'בעבודה על טקסט אחד כבר יש טקסט. כדי להחזיר את הטקסט שנמחק – מסירים קודם את הטקסט הנוכחי.' : `יש כבר ${M.MAX_SRC} טקסטים. כדי להחזיר את הטקסט שנמחק – מסירים קודם טקסט אחר.`;
      S.srcs.splice(Math.min(u.i, S.srcs.length), 0, u.src); S.hls.push(...u.hls);
      Object.entries(u.used).forEach(([cid, pos]) => { const a = S.draft.used[cid] || (S.draft.used[cid] = []); if (!a.includes(u.src.id)) a.splice(Math.min(pos, a.length), 0, u.src.id); });
      if (!srcOf(S.cur)) S.cur = u.src.id;
      return '';
    }
    if (u.t === 'bub') { const c = catOf(u.cid); if (!c) return ''; bubs(c).splice(Math.min(u.i, bubs(c).length), 0, u.b); return ''; }
    return '';
  }
  function undo() {
    const u = undoStack.pop(); if (!u) return;
    const err = undoOne(u);
    if (err) { undoStack.push(u); toast(err, false); keepUndo(); return; }
    repair(S);
    keepUndo(); toast(''); keep();
  }

  /* הודעה בתחתית המסך עם "ביטול" (אחרי מחיקה – בכל שלב) */
  function toast(html, withUndo = true) {
    let t = document.getElementById('undoMsg');
    if (!html) { if (t) t.hidden = true; return; }
    if (!t) { t = document.createElement('div'); t.id = 'undoMsg'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.innerHTML = `<span>${html}</span>${withUndo && undoStack.length ? '<button class="btn sm" id="undoGo">↶ ביטול</button>' : ''}<button class="x" aria-label="סגירה">✕</button>`;
    t.hidden = false;
    const g = t.querySelector('#undoGo'); if (g) g.onclick = undo;
    t.querySelector('.x').onclick = () => { t.hidden = true; };
  }

  /* חלון אישור עם פירוט מה יימחק. items = [מחרוזות HTML]. מחזיר Promise<boolean> */
  function ask(title, items, okLabel, note) {
    return new Promise(res => {
      const back = document.createElement('div'); back.className = 'dlgback'; back.id = 'askDlg';
      back.innerHTML = `<div class="dlg" role="alertdialog" aria-modal="true" aria-labelledby="askH" aria-describedby="askB">
        <h2 id="askH">${title}</h2>
        <div id="askB">${items.length ? `<p>מה יימחק:</p><ul class="dlglist">${items.map(x => `<li>${x}</li>`).join('')}</ul>` : ''}${note ? `<p class="muted small">${note}</p>` : ''}</div>
        <div class="dlgbtns"><button class="btn sec" data-a="0">לא, להשאיר</button><button class="btn danger" data-a="1">${okLabel}</button></div></div>`;
      const prev = document.activeElement;
      const done = v => { back.remove(); document.removeEventListener('keydown', key, true); if (prev && prev.focus) prev.focus({ preventScroll: true }); res(v); };
      const key = e => {
        if (e.key === 'Escape') { e.preventDefault(); done(false); }
        if (e.key === 'Tab') { const b = $$('button', back), i = b.indexOf(document.activeElement); e.preventDefault(); b[(i + (e.shiftKey ? -1 : 1) + b.length) % b.length].focus(); }
      };
      document.addEventListener('keydown', key, true);
      $$('[data-a]', back).forEach(b => b.onclick = () => done(b.dataset.a === '1'));
      back.onclick = e => { if (e.target === back) done(false); };
      document.body.appendChild(back);
      $('[data-a="0"]', back).focus();
    });
  }
  const nW = n => `${n} ${n === 1 ? 'מילה' : 'מילים'}`;
  const nH = n => n === 1 ? 'סימון אחד' : `${n} סימונים`;

  /* ---------- מחיקות: פירוט, מחיקה, ואפשרות ביטול ---------- */
  async function delCat(id) {
    const c = catOf(id); if (!c || S.cats.length <= 1) return;
    const i = S.cats.indexOf(c), hs = S.hls.filter(h => h.cat === id), d = S.draft, tf = (d.tf || {})[id] || {};
    const para = d.paras[id] || '', head = d.heads[id], bs = S.clu[id] || [], tfN = Object.values(tf).filter(x => String(x || '').trim()).length;
    const items = [];
    if (hs.length) items.push(`🖍️ ${nH(hs.length)} בצבע של הקטגוריה (${S.srcs.map((s, k) => [k, hs.filter(h => h.src === s.id).length]).filter(x => x[1]).map(([k, n]) => `טקסט ${k + 1}: ${n}`).join(', ')}) – גם מהטבלה`);
    if (para.trim()) items.push(`✍️ <b>הפסקה שכתבתם</b> על "${esc(headOf(c))}" (${nW(M.countWords(para))}) – היא תצא מהטקסט הסופי`);
    if (tfN) items.push(`🧩 ${tfN} תיבות שמילאתם בתבנית הכתיבה של הפסקה`);
    if (bs.length) items.push(`🫧 ${bs.length === 1 ? "מילה אחת" : bs.length + " מילים"} באשכול`);
    if (items.length && !await ask(`למחוק את הקטגוריה "${esc(c.t || '(בלי שם)')}"?`, items, '🗑️ כן, למחוק', 'אם תתחרטו – אפשר ללחוץ "↶ ביטול" מיד אחרי המחיקה.')) return;
    const u = { t: 'cat', cat: Object.assign({}, c), i, hls: hs, d: {}, clu: S.clu[id] };
    ['paras', 'heads', 'used'].forEach(k => { if (d[k][id] !== undefined) u.d[k] = d[k][id]; delete d[k][id]; });
    if (d.tf && d.tf[id] !== undefined) { u.d.tf = d.tf[id]; delete d.tf[id]; }
    if (d.tfOpen && d.tfOpen[id] !== undefined) { u.d.tfOpen = d.tfOpen[id]; delete d.tfOpen[id]; }
    pushU(u);
    S.cats = S.cats.filter(x => x !== c); S.hls = S.hls.filter(h => h.cat !== id); delete S.clu[id]; S.catsTouched = true;
    if (!catOf(S.active)) S.active = S.cats[0].id;
    keep(); toast(`🗑️ הקטגוריה "${esc(c.t || '(בלי שם)')}" נמחקה.`);
  }
  async function delPart(id, k) {
    const src = srcOf(id); if (!src || src.secs.length < 2) return;
    const sec = src.secs[k], hs = S.hls.filter(h => h.src === id && h.sec === k);
    const items = [`📄 הקטע "${esc(sec.t)}" מטקסט ${srcNo(id)} (${nW(wordsOf(sec))})`];
    if (hs.length) items.push(`🖍️ ${nH(hs.length)} בקטע הזה – גם מהטבלה ומהחומר לכתיבה`);
    if (!await ask(`למחוק את הקטע "${esc(sec.t)}"?`, items, '🗑️ כן, למחוק', 'מה שכבר כתבתם בפסקאות נשאר. אפשר ללחוץ "↶ ביטול" מיד אחרי המחיקה.')) return;
    pushU({ t: 'part', src: id, k, sec, hls: hs, cur: src.sec || 0 });
    src.secs.splice(k, 1);
    S.hls = S.hls.filter(h => !(h.src === id && h.sec === k));
    S.hls.forEach(h => { if (h.src === id && h.sec > k) h.sec--; });
    src.sec = Math.min(src.sec || 0, src.secs.length - 1);
    addMsg = ''; keep(); toast(`🗑️ הקטע "${esc(sec.t)}" נמחק.`);
  }
  async function delSrc(id) {
    const src = srcOf(id); if (!src) return;
    const i = S.srcs.indexOf(src), n = i + 1, hs = S.hls.filter(h => h.src === id);
    const usedIn = S.cats.filter(c => (S.draft.used[c.id] || []).includes(id));
    const items = [`📄 טקסט ${n}: "${esc(src.title)}"`];
    if (hs.length) items.push(`🖍️ ${nH(hs.length)} בטקסט הזה – גם מהטבלה ומהחומר לכתיבה`);
    if (usedIn.length) items.push(`✔️ הסימון "השתמשתי במידע מטקסט ${n}" ב${usedIn.length === 1 ? 'פסקה אחת' : `-${usedIn.length} פסקאות`}`);
    if (i < S.srcs.length - 1) items.push(`🔢 הטקסטים שאחריו יקבלו מספר חדש (טקסט ${n + 1} יהיה טקסט ${n})`);
    if (!await ask(`להסיר את טקסט ${n}?`, items, '🗑️ כן, להסיר', 'מה שכבר כתבתם בפסקאות נשאר. אפשר ללחוץ "↶ ביטול" מיד אחרי ההסרה.')) return;
    const used = {}; Object.entries(S.draft.used).forEach(([cid, a]) => { const p = a.indexOf(id); if (p >= 0) { used[cid] = p; a.splice(p, 1); } });
    pushU({ t: 'src', src, i, hls: hs, used });
    S.srcs = S.srcs.filter(s => s !== src); S.hls = S.hls.filter(h => h.src !== id);
    keep(); toast(`🗑️ טקסט ${n} ("${esc(src.title)}") הוסר.`);
  }
  async function newWork() {
    const words = M.countWords([S.draft.title, S.draft.intro, ...Object.values(S.draft.paras), S.draft.sum].join(' '));
    const items = [];
    if (S.topic.trim()) items.push(`🧑 הדמות: ${esc(S.topic)}`);
    if (S.srcs.length) items.push(`📄 ${S.srcs.length === 1 ? 'טקסט אחד' : S.srcs.length + ' טקסטים'}`);
    if (S.hls.length) items.push(`🖍️ ${nH(S.hls.length)} והטבלה`);
    if (Object.values(S.clu).some(a => a && a.length)) items.push('🫧 האשכולות');
    if (words) items.push(`✍️ מה שכתבתם (${nW(words)})`);
    if (!await ask('למחוק את העבודה ולהתחיל מחדש?', items, '🗑️ כן, להתחיל מחדש', 'כדאי קודם לשמור קובץ עבודה (💾). אפשר ללחוץ "↶ ביטול" מיד אחרי המחיקה.')) return;
    pushU({ t: 'all', S: JSON.parse(JSON.stringify(S)) });
    S = fresh(); render(); scrollTo(0, 0);
    toast('🗑️ העבודה נמחקה ומתחילים מחדש.');
  }

  function applyRange(range) {
    const reader = $('#reader'), src = srcOf(S.cur), si = src.sec || 0;
    const txt = range.toString().trim();
    if (!txt) return;
    if (S.mode === 'word') { if (txt.split(/\s+/).length <= 6) addWord(txt); return; }
    const us = $$('.unit', reader).filter(u => range.intersectsNode(u));
    if (!us.length) return;
    pushUndo();
    for (const el of us) {
      const ui = +el.dataset.u, text = M.units(src.secs[si])[ui].text;
      const s = el.contains(range.startContainer) ? offsetIn(el, range.startContainer, range.startOffset) : 0;
      const e = el.contains(range.endContainer) ? offsetIn(el, range.endContainer, range.endOffset) : text.length;
      const h = { id: uid('h'), src: src.id, sec: si, u: ui, s, e, cat: S.active };
      S.hls = S.mode === 'erase' ? M.eraseHL(S.hls, h) : M.addHL(S.hls, h, text);
    }
    getSelection().removeAllRanges();
    keep();
  }
  function clickUnit(e) {
    if (String(getSelection()).trim()) return;
    const hEl = e.target.closest('[data-h]'), sn = e.target.closest('.sn');
    if (hEl) {
      const h = S.hls.find(x => x.id === hEl.dataset.h);
      if (!h || S.mode === 'word') return;
      pushUndo();
      if (S.mode === 'erase' || h.cat === S.active) S.hls = S.hls.filter(x => x !== h);
      else { h.cat = S.active; delete h.ok; }
      keep(); return;
    }
    if (!sn || S.mode !== 'mark') return;
    const unit = sn.closest('.unit'), src = srcOf(S.cur), si = src.sec || 0, ui = +unit.dataset.u;
    const text = M.units(src.secs[si])[ui].text, [s, en] = M.sentenceRanges(text)[+sn.dataset.sn];
    pushUndo();
    S.hls = M.addHL(S.hls, { id: uid('h'), src: src.id, sec: si, u: ui, s, e: en, cat: S.active }, text);
    keep();
  }
  function addWord(w) {
    w = M.cleanLine(w).replace(/^[\s,.;:()"'״]+|[\s,.;:()"'״]+$/g, '');
    if (!w || S.words.some(x => x.w === w)) return;
    pushUndo();
    S.words.push({ w, m: '' });
    getSelection().removeAllRanges();
    keep();
    const inp = $(`[data-wm="${S.words.length - 1}"]`); if (inp) inp.focus({ preventScroll: true });
  }

  let speaking = false;
  function stopSpeak() { if (speaking && window.speechSynthesis) speechSynthesis.cancel(); speaking = false; const b = $('#say'); if (b) b.textContent = '🔊 הקראה'; }
  /* קולות נטענים אצל חלק מהדפדפנים רק אחרי רגע – מחכים עד שנייה וחצי */
  function heVoices() {
    const pick = () => speechSynthesis.getVoices().filter(v => /^(he|iw)\b/i.test(v.lang));
    return new Promise(res => {
      if (speechSynthesis.getVoices().length) return res(pick());
      const t = setTimeout(() => res(pick()), 1500);
      speechSynthesis.addEventListener('voiceschanged', () => { clearTimeout(t); res(pick()); }, { once: true });
    });
  }
  const NO_VOICE = `<b>🔇 במחשב הזה אין קול שמקריא בעברית</b>, ולכן ההקראה לא עובדת.<br>
    מה אפשר לעשות: לפתוח את הכלי בדפדפן <b>Microsoft Edge</b> (יש בו קולות בעברית), או להוסיף קול עברי למחשב:
    ב-Windows – הגדרות ← זמן ושפה ← דיבור ← "הוספת קולות" ← עברית. בטלפון אנדרואיד – הגדרות ← "המרת טקסט לדיבור" ← עברית.`;
  function sayMsg(html) { const m = $('#sayMsg'); if (m) { m.innerHTML = html; m.hidden = !html; } }
  async function speak() {
    if (speaking) { stopSpeak(); return; }
    const vs = await heVoices();
    if (!vs.length) { sayMsg(NO_VOICE); return; }
    sayMsg('');
    /* עדיפות לקול "טבעי" / מקוון כשיש */
    const voice = vs.find(v => /natural|online|google/i.test(v.name)) || vs[0];
    const src = srcOf(S.cur);
    let txt = M.units(src.secs[src.sec || 0]).map(u => u.text).join(' ');
    if (S.view.nopar) txt = M.parenParts(txt).filter(x => !x.par).map(x => x.t).join('');
    const parts = M.sentences(txt);
    speechSynthesis.cancel();
    speaking = true; $('#say').textContent = '⏹ עצירת הקראה';
    let i = 0;
    const next = () => {
      if (!speaking || i >= parts.length) { stopSpeak(); return; }
      const u = new SpeechSynthesisUtterance(parts[i++]);
      u.lang = voice.lang || 'he-IL'; u.voice = voice; u.rate = .95; u.onend = next;
      u.onerror = e => { const err = e && e.error; stopSpeak(); if (err && err !== 'interrupted' && err !== 'canceled') sayMsg(err === 'not-allowed' ? '🔇 הדפדפן לא מרשה להקריא כאן. נסו לפתוח את הכלי בחלון רגיל של הדפדפן.' : NO_VOICE); };
      speechSynthesis.speak(u);
    };
    next();
  }

  /* ---------- שלב 4: טבלת המיפוי ---------- */
  const posKey = h => [h.sec, h.u, h.s];
  const cell = (cat, src) => S.hls.filter(h => h.cat === cat && h.src === src).sort((a, b) => { const x = posKey(a), y = posKey(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; });
  function tableHTML(print) {
    return `${print ? `<h1 class="ptitle">טבלת מיפוי – ${esc(topicName())}</h1><div class="pname">שם: ____________________ &nbsp; כיתה: ______</div>` : ''}
    <div class="tblwrap"><table class="map">
      <thead><tr><th class="cat">קטגוריה</th>${S.srcs.map((s, i) => `<th>טקסט ${i + 1}<span>${esc(s.title)}</span></th>`).join('')}</tr></thead>
      <tbody>${S.cats.map(c => `<tr><th class="cat" style="--hb:${col(c).bg};--hd:${col(c).bd}">${esc(c.t)}</th>${S.srcs.map(s => {
        const hs = cell(c.id, s.id);
        return `<td>${hs.length ? `<ul>${hs.map(h => `<li style="--hb:${col(c).bg};--hd:${col(c).bd}"><span>${esc(h.text)}</span>${print || !h.ok ? '' : '<span class="okm" title="נבדק">✓</span>'}${print ? '' : `<button class="x" data-hdel="${h.id}" aria-label="מחיקה מהטבלה">✕</button>`}</li>`).join('')}</ul>` : '<span class="muted">—</span>'}</td>`;
      }).join('')}</tr>`).join('')}</tbody>
    </table></div>
    ${print ? `<p class="srcs"><b>הטקסטים:</b> ${S.srcs.map((s, i) => `טקסט ${i + 1} – ${srcLine(s)}`).join(' · ')}</p>` : ''}`;
  }
  /* ---------- בקרת סימונים: עוברים על כל סימון ושואלים אם הוא בקטגוריה הנכונה ---------- */
  let rv = null;   /* null = טבלה; {id, move} = בודקים סימון; {done:1} = סיימנו */
  const rvList = () => S.cats.flatMap(c => S.srcs.flatMap(s => cell(c.id, s.id)));
  function rvNext(fromId) {
    const L = rvList(), i = L.findIndex(h => h.id === fromId);
    const n = L.slice(i + 1).find(h => !h.ok) || L.find(h => !h.ok);
    rv = n ? { id: n.id } : { done: 1 };
  }
  function stepReview() {
    const L = rvList(), done = L.filter(h => h.ok).length;
    const bar = `<div class="rvbar" role="progressbar" aria-label="כמה סימונים נבדקו" aria-valuemin="0" aria-valuemax="${L.length}" aria-valuenow="${done}"><span style="width:${L.length ? Math.round(done / L.length * 100) : 0}%"></span></div><p class="muted small center">בדקתם ${done} מתוך ${L.length} סימונים</p>`;
    if (rv.done || !L.length) return `<h1>בודקים את הסימונים</h1>${bar}
      <div class="rvcard rvdone"><p class="rvbig">🎉 בדקתם את כל הסימונים!</p><p>כל מידע נמצא בקטגוריה שבחרתם. עכשיו אפשר לכתוב.</p>
      <div class="acts row"><button class="btn" data-go="5">לכתיבת הטקסט ←</button><button class="btn sec" id="rvClose">חזרה לטבלה</button></div></div>`;
    const i = Math.max(0, L.findIndex(h => h.id === rv.id)), h = L[i]; rv.id = h.id;
    const c = catOf(h.cat), src = srcOf(h.src), sec = src.secs[h.sec], u = M.units(sec)[h.u];
    const t = u ? u.text : h.text, a = u ? h.s : 0, z = u ? h.e : t.length;
    const ctxS = Math.max(0, a - 140), ctxE = Math.min(t.length, z + 140);
    const hint = M.catHint(h.text, h.cat, S.cats), oc = hint.other && catOf(hint.other.id);
    const wl = ws => ws.map(w => `<b>${esc(w)}</b>`).join(', ');
    return `<h1>בודקים את הסימונים</h1>${bar}
    <div class="rvcard" style="--hb:${col(c).bg};--hd:${col(c).bd}">
      <p class="muted small">טקסט ${srcNo(src.id)} · ${esc(src.title)}${src.secs.length > 1 ? ' · ' + esc(sec.t) : ''}${h.ok ? ' · ✓ כבר בדקתם' : ''}</p>
      <blockquote class="rvtext">${ctxS ? '…' : ''}<span class="muted">${esc(t.slice(ctxS, a))}</span><mark>${esc(t.slice(a, z))}</mark><span class="muted">${esc(t.slice(z, ctxE))}</span>${ctxE < t.length ? '…' : ''}</blockquote>
      <p class="rvq">סימנתם את זה בקטגוריה <span class="pill">${esc(c.t)}</span><br>האם המידע הזה באמת מספר על <b>${esc(c.t)}</b>${/[?؟]$/.test(c.t.trim()) ? "" : "?"}</p>
      ${oc ? `<div class="fb rvhint">💡 יש כאן מילים כמו ${wl(hint.other.words)} – אולי זה מתאים יותר ל<b>${esc(oc.t)}</b>? קראו שוב ותחליטו.</div>` : hint.fit.length ? `<div class="fb ok rvhint">👍 יש כאן מילים שמתאימות ל${esc(c.t)}: ${wl(hint.fit)}.</div>` : ''}
      ${rv.move ? `<p><b>לאיזו קטגוריה זה שייך?</b></p><div class="rvcats">${S.cats.filter(x => x.id !== c.id).map(x => `<button class="mk" data-rvto="${x.id}" style="--hb:${col(x).bg};--hd:${col(x).bd}"><span class="sw"></span>${esc(x.t)}</button>`).join('')}</div>
        <div class="acts row"><button class="btn sec" id="rvBack">ביטול</button></div>`
      : `<div class="acts row"><button class="btn" id="rvYes">✓ כן, זה מתאים</button><button class="btn sec" id="rvMove">🔀 זה שייך לקטגוריה אחרת</button><button class="btn sec" id="rvDel">🗑️ לא חשוב – למחוק</button></div>`}
    </div>
    <div class="rnav">${i > 0 ? `<button class="btn sec" data-rvgo="${L[i - 1].id}">→ הקודם</button>` : '<span></span>'}<button class="btn sec" id="rvClose">סיום הבדיקה</button>${i < L.length - 1 ? `<button class="btn sec" data-rvgo="${L[i + 1].id}">הבא ←</button>` : '<span></span>'}</div>`;
  }
  /* ---------- אשכולות חשיבה: הקטגוריה במרכז, מילים קצרות (במילים שלי) מסביב ---------- */
  const CLU_MAX = 12, CLU_WORDS = 12;
  const bubs = c => (S.clu[c.id] || (S.clu[c.id] = []));
  let cluMsg = {};
  /* מאגר תכונות: kind = 'ins' (הכנסה לטקסט) או 'bub' (בועה באשכול של cid) */
  const traitsHTML = (kind, cid) => `<details class="traitbank"><summary>🌟 מאגר תכונות</summary>${M.TRAITS.map(([g, ws]) => `<div class="tgrp"><b class="small">${g}</b> ${ws.map(w => kind === 'ins' ? `<button class="chip" data-ins="${esc(w + ' ')}">${esc(w)}</button>` : `<button class="chip" data-btrait="${cid}|${esc(w)}">${esc(w)}</button>`).join('')}</div>`).join('')}<p class="muted small">${kind === 'ins' ? 'לחיצה מכניסה את התכונה למקום שבו כתבתם. כדאי להסביר במשפט: איך רואים את התכונה בסיפור של הדמות?' : 'לחיצה מוסיפה את התכונה כבועה. ליד כל תכונה כדאי להוסיף בועה עם דוגמה מהסיפור.'}</p></details>`;
  function cluOne(c, print) {
    const bs = bubs(c), n = bs.length;
    /* מיקום על אליפסה סביב המרכז, באחוזים; הקווים ב-SVG באותן יחידות */
    const pos = bs.map((b, i) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(n, 1); return [50 + 38 * Math.cos(a), 50 + 38 * Math.sin(a)]; });
    return `<div class="clucard" style="--hb:${col(c).bg};--hd:${col(c).bd}">
      <div class="clu">
        <svg class="clulines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${pos.map(([x, y]) => `<line x1="50" y1="50" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`).join('')}</svg>
        <div class="cluc">${esc(c.t)}</div>
        ${bs.map((b, i) => `<div class="bub" style="left:${pos[i][0].toFixed(1)}%;top:${pos[i][1].toFixed(1)}%"><span>${esc(b.t)}</span>${print ? '' : `<button class="x" data-bdel="${c.id}|${b.id}" aria-label="מחיקה">✕</button>`}</div>`).join('')}
        ${!n && !print ? '<p class="cluempty muted small">עוד אין מילים באשכול</p>' : ''}
      </div>
      ${print ? '' : `<div class="cluadd">
        <input class="inp" data-badd="${c.id}" placeholder="מילה או ביטוי קצר – במילים שלכם" aria-label="הוספה לאשכול ${esc(c.t)}" maxlength="60" ${n >= CLU_MAX ? 'disabled' : ''}>
        <button class="btn sm" data-bgo="${c.id}" ${n >= CLU_MAX ? 'disabled' : ''}>➕ הוספה</button>
      </div>
      ${cluMsg[c.id] ? `<p class="fb bad small">${cluMsg[c.id]}</p>` : ''}
      ${print ? '' : traitsHTML('bub', c.id)}
      ${S.hls.some(h => h.cat === c.id) ? `<details class="cluidea"><summary>💡 מה סימנתי בקטגוריה הזו</summary><ul>${S.hls.filter(h => h.cat === c.id).map(h => `<li><button class="lnk" data-bidea="${c.id}|${h.id}">${esc(h.text)}</button></li>`).join('')}</ul><p class="muted small">לחיצה מעבירה את המשפט לתיבה – ושם מקצרים אותו למילה או לביטוי קצר.</p></details>` : ''}`}
    </div>`;
  }
  function cluHTML(print) {
    return `${print ? `<h1 class="ptitle">אשכולות חשיבה – ${esc(topicName())}</h1><div class="pname">שם: ____________________ &nbsp; כיתה: ______</div>` : ''}
    <div class="clus">${S.cats.map(c => cluOne(c, print)).join('')}</div>`;
  }
  function addBub(cid, txt) {
    const t = M.cleanLine(String(txt || '')).replace(/[.,;:]+$/, '').trim();
    cluMsg = {};
    if (!t) return;
    const w = M.countWords(t);
    if (w > CLU_WORDS) { cluMsg[cid] = `ארוך מדי (${w} מילים). באשכול כותבים מילה, ביטוי או משפט קצר – עד ${CLU_WORDS} מילים.`; keep(); const i = $(`[data-badd="${cid}"]`); if (i) { i.value = t; i.focus(); } return; }
    const c = catOf(cid);
    if (bubs(c).some(b => b.t === t)) { cluMsg[cid] = 'המילה הזו כבר באשכול.'; keep(); return; }
    bubs(c).push({ id: uid('b'), t });
    keep();
    const i = $(`[data-badd="${cid}"]`); if (i) i.focus({ preventScroll: true });
  }
  function cluDocx() {
    const rows = S.cats.map(c => [{ fill: M.hex(col(c).bg), paras: [[{ t: c.t, b: true }]] }, { paras: bubs(c).map(b => [{ t: '• ' + b.t }]) }]);
    const body = M.wP([{ t: `אשכולות חשיבה – ${topicName()}`, b: true, sz: 36 }], { center: true, after: 200 })
      + M.wTable([[{ fill: 'E3F1F4', paras: [[{ t: 'קטגוריה', b: true }]] }, { fill: 'E3F1F4', paras: [[{ t: 'מילים באשכול', b: true }]] }], ...rows], [3000, 6906]);
    download(`אשכולות חשיבה – ${topicName()}.docx`, M.docx(body), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  }
  /* ---------- הורדה כתמונה (PNG) – למשל כדי להעלות לקנבה. ציור על canvas, בלי ספריות ---------- */
  const FONT = "'Assistant', 'Segoe UI', Arial, sans-serif";
  function wrapLines(ctx, text, maxW) {
    const out = []; let line = '';
    for (const w of String(text).split(/\s+/).filter(Boolean)) {
      const t = line ? line + ' ' + w : w;
      if (line && ctx.measureText(t).width > maxW) { out.push(line); line = w; } else line = t;
    }
    if (line) out.push(line);
    return out.length ? out : [''];
  }
  function rrect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function mix(hex, a) { /* צבע בהיר יותר: ערבוב עם לבן */ const n = parseInt(hex.slice(1), 16), f = v => Math.round(v * a + 255 * (1 - a)); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; }
  function canvasOf(w, h) {
    const k = 2, cv = document.createElement('canvas'); cv.width = w * k; cv.height = h * k;
    const ctx = cv.getContext('2d'); ctx.scale(k, k); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
    ctx.direction = 'rtl'; ctx.textBaseline = 'middle';
    return [cv, ctx];
  }
  async function savePNG(cv, name) {
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    if (blob) download(name, blob, 'image/png');
  }
  function drawTitle(ctx, W, t) { ctx.fillStyle = '#1b2530'; ctx.textAlign = 'center'; ctx.font = `800 34px ${FONT}`; ctx.fillText(t, W / 2, 44); }
  async function cluPNG() {
    try { await document.fonts.ready; } catch (e) { /* */ }
    const cats = S.cats, cols = cats.length > 1 ? 2 : 1, CW = 820, CH = 640, TOP = 90;
    const W = CW * cols, H = TOP + CH * Math.ceil(cats.length / cols);
    const [cv, ctx] = canvasOf(W, H);
    drawTitle(ctx, W, `אשכולות חשיבה – ${topicName()}`);
    cats.forEach((c, i) => {
      const cl = col(c), ox = W - CW * ((i % cols) + 1), oy = TOP + CH * Math.floor(i / cols), cx = ox + CW / 2, cy = oy + CH / 2;
      const bs = bubs(c), n = bs.length;
      ctx.strokeStyle = '#555'; ctx.lineWidth = 2;
      const pos = bs.map((b, k) => { const a = -Math.PI / 2 + (k * 2 * Math.PI) / Math.max(n, 1); return [cx + 300 * Math.cos(a), cy + 220 * Math.sin(a)]; });
      pos.forEach(([x, y]) => { ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y); ctx.stroke(); });
      /* העיגול במרכז */
      ctx.beginPath(); ctx.arc(cx, cy, 105, 0, Math.PI * 2); ctx.fillStyle = cl.bg; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = cl.bd; ctx.stroke();
      ctx.fillStyle = '#1b2530'; ctx.textAlign = 'center'; ctx.font = `800 24px ${FONT}`;
      const tl = wrapLines(ctx, c.t, 170); tl.forEach((l, k) => ctx.fillText(l, cx, cy + (k - (tl.length - 1) / 2) * 30));
      /* הבועות */
      ctx.font = `700 21px ${FONT}`;
      bs.forEach((b, k) => {
        const ls = wrapLines(ctx, b.t, 210), w = Math.max(...ls.map(l => ctx.measureText(l).width)) + 28, h = ls.length * 27 + 16;
        let [x, y] = pos[k]; x = Math.min(Math.max(x, ox + w / 2 + 8), ox + CW - w / 2 - 8); y = Math.min(Math.max(y, oy + h / 2 + 8), oy + CH - h / 2 - 8);
        rrect(ctx, x - w / 2, y - h / 2, w, h, 12); ctx.fillStyle = mix(cl.bg, .55); ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = cl.bd; ctx.stroke();
        ctx.fillStyle = '#1b2530'; ls.forEach((l, j) => ctx.fillText(l, x, y + (j - (ls.length - 1) / 2) * 27));
      });
    });
    await savePNG(cv, `אשכולות חשיבה – ${topicName()}.png`);
  }
  async function tablePNG() {
    try { await document.fonts.ready; } catch (e) { /* */ }
    const n = S.srcs.length, CAT = 250, COL = Math.max(380, Math.round(1100 / Math.max(n, 1))), W = CAT + COL * n + 40, PAD = 12, LH = 26;
    const [cv0, m] = canvasOf(10, 10); m.font = `400 19px ${FONT}`;
    const lines = (t, w) => wrapLines(m, t, w);
    const rows = S.cats.map(c => { const cells = S.srcs.map(s => cell(c.id, s.id).map(h => lines('• ' + h.text, COL - 2 * PAD))); m.font = `800 21px ${FONT}`; const cl = lines(c.t, CAT - 2 * PAD); m.font = `400 19px ${FONT}`; return { c, cl, cells, h: Math.max(cl.length * 28, ...cells.map(x => x.reduce((a, l) => a + l.length * LH + 6, 0)), 30) + 2 * PAD }; });
    const HEAD = 64, TOP = 90, H = TOP + HEAD + rows.reduce((a, r) => a + r.h, 0) + 30;
    const [cv, ctx] = canvasOf(W, H);
    drawTitle(ctx, W, `טבלת מיפוי – ${topicName()}`);
    const R = W - 20, xCol = k => R - CAT - COL * (k + 1);
    ctx.textAlign = 'right'; ctx.strokeStyle = '#8fa3ab'; ctx.lineWidth = 1.5;
    /* כותרות */
    ctx.fillStyle = '#e3f1f4'; ctx.fillRect(20, TOP, W - 40, HEAD); ctx.strokeRect(20, TOP, W - 40, HEAD);
    ctx.fillStyle = '#1b2530'; ctx.font = `800 21px ${FONT}`; ctx.fillText('קטגוריה', R - PAD, TOP + HEAD / 2);
    S.srcs.forEach((s, k) => { ctx.font = `800 21px ${FONT}`; ctx.fillText(`טקסט ${k + 1}`, xCol(k) + COL - PAD, TOP + 22); ctx.font = `400 16px ${FONT}`; ctx.fillText(wrapLines(ctx, s.title, COL - 2 * PAD)[0], xCol(k) + COL - PAD, TOP + 46); });
    let y = TOP + HEAD;
    rows.forEach(r => {
      const cl = col(r.c);
      ctx.fillStyle = cl.bg; ctx.fillRect(R - CAT, y, CAT, r.h);
      ctx.fillStyle = cl.bd; ctx.fillRect(R - 6, y, 6, r.h);
      ctx.fillStyle = '#1b2530'; ctx.font = `800 21px ${FONT}`; r.cl.forEach((l, j) => ctx.fillText(l, R - PAD - 6, y + PAD + 14 + j * 28));
      ctx.font = `400 19px ${FONT}`;
      r.cells.forEach((items, k) => {
        let yy = y + PAD;
        items.forEach(ls => {
          ctx.fillStyle = mix(cl.bg, .45); ctx.fillRect(xCol(k) + 6, yy - 2, COL - 12, ls.length * LH + 4);
          ctx.fillStyle = '#1b2530'; ls.forEach((l, j) => ctx.fillText(l, xCol(k) + COL - PAD, yy + 13 + j * LH)); yy += ls.length * LH + 6;
        });
        if (!items.length) { ctx.fillStyle = '#8a959e'; ctx.fillText('—', xCol(k) + COL - PAD, y + PAD + 13); }
      });
      ctx.strokeStyle = '#8fa3ab'; ctx.strokeRect(20, y, W - 40, r.h);
      y += r.h;
    });
    ctx.beginPath(); for (let k = 0; k < n; k++) { ctx.moveTo(xCol(k) + COL, TOP); ctx.lineTo(xCol(k) + COL, y); } ctx.stroke();
    await savePNG(cv, `טבלת מיפוי – ${topicName()}.png`);
  }
  function stepTable() {
    if (rv) return stepReview();
    const v4 = `<div class="v4" role="tablist" aria-label="תצוגה"><button role="tab" class="chip${S.v4 !== 'clu' ? ' on' : ''}" data-v4="tbl" aria-selected="${S.v4 !== 'clu'}">📋 טבלה</button><button role="tab" class="chip${S.v4 === 'clu' ? ' on' : ''}" data-v4="clu" aria-selected="${S.v4 === 'clu'}">🫧 אשכולות חשיבה</button></div>`;
    if (S.v4 === 'clu') return `
    <h1>אשכולות חשיבה</h1>${v4}
    <p class="muted">לכל קטגוריה אשכול: הקטגוריה במרכז, ומסביב – <b>מילים או ביטויים קצרים במילים שלכם</b> (למשל תכונות, מקומות, הישגים). אחר כך, בכתיבה, הופכים כל אשכול לפסקה.</p>
    ${cluHTML(false)}
    <div class="acts row">
      <button class="btn" id="pngClu">🖼️ הורדה כתמונה (לקנבה)</button>
      <button class="btn sec" id="dlClu">⬇️ הורדה כקובץ Word</button>
      <button class="btn sec" id="prTable">🖨️ הדפסה</button>
      <button class="btn sec" id="dlWork">💾 שמירת קובץ עבודה</button>
    </div>
    <div class="rnav"><button class="btn sec" data-go="3">→ חזרה לסימון</button><button class="btn" data-go="5">לכתיבת הטקסט ←</button></div>`;
    const unchecked = S.hls.filter(h => !h.ok).length;
    const empty = S.cats.filter(c => !S.hls.some(h => h.cat === c.id));
    return `
    <h1>טבלת המיפוי</h1>${v4}
    <p class="muted">כל מה שסימנתם – מסודר לפי קטגוריות (מימין) ולפי טקסטים. אפשר למחוק פריט בלחיצה על ✕.</p>
    ${empty.length ? `<div class="fb">📌 עוד אין מידע בקטגוריות: <b>${empty.map(c => esc(c.t)).join(', ')}</b>. <button class="lnk" data-go="3">חזרה לסימון</button></div>` : ''}
    ${unchecked ? `<div class="fb">✅ ${unchecked === S.hls.length ? 'עוד לא בדקתם את הסימונים' : `עוד ${unchecked} סימונים לא נבדקו`}: האם כל מידע נמצא בקטגוריה הנכונה? <button class="btn sm" id="rvStart">✅ בודקים את הסימונים</button></div>` : `<div class="fb ok">✅ בדקתם את כל הסימונים.</div>`}
    ${S.srcs.length < 2 && !S.one ? `<div class="fb bad">לטקסט המסכם צריך מידע משני טקסטים לפחות. <button class="lnk" data-go="2">הוספת טקסט</button></div>` : ''}
    ${tableHTML(false)}
    <div class="acts row">
      <button class="btn" id="dlTable">⬇️ הורדה כקובץ Word</button>
      <button class="btn sec" id="pngTable">🖼️ הורדה כתמונה (לקנבה)</button>
      <button class="btn sec" id="prTable">🖨️ הדפסה</button>
      <button class="btn sec" id="dlWork">💾 שמירת קובץ עבודה</button>
    </div>
    ${driveTip}
    <p class="muted small">"קובץ עבודה" שומר הכול (הטקסטים, הסימונים והטבלה). פותחים אותו בשלב 1 כדי להמשיך במחשב אחר.</p>
    <div class="rnav"><button class="btn sec" data-go="3">→ חזרה לסימון</button><button class="btn" data-go="5">לכתיבת הטקסט ←</button></div>`;
  }
  function tableDocx() {
    const total = 14838, first = 2600, rest = Math.floor((total - first) / Math.max(1, S.srcs.length));
    const widths = [first, ...S.srcs.map(() => rest)];
    const head = [{ fill: 'E3F1F4', paras: [[{ t: 'קטגוריה', b: true }]] }, ...S.srcs.map((s, i) => ({ fill: 'E3F1F4', paras: [[{ t: `טקסט ${i + 1}`, b: true }], [{ t: s.title, sz: 20 }]] }))];
    const rows = S.cats.map(c => [{ fill: M.hex(col(c).bg), paras: [[{ t: c.t, b: true }]] }, ...S.srcs.map(s => ({ paras: cell(c.id, s.id).map(h => [{ t: '• ' }, { t: h.text, fill: M.hex(col(c).bg) }]) }))]);
    const body = M.wP([{ t: `טבלת מיפוי – ${topicName()}`, b: true, sz: 36 }], { center: true, after: 200 })
      + M.wTable([head, ...rows], widths)
      + M.wP([{ t: 'הטקסטים: ', b: true, sz: 20 }, { t: S.srcs.map((s, i) => `טקסט ${i + 1} – ${srcPlain(s)}`).join(' · '), sz: 20 }], { after: 0 });
    download(`טבלת מיפוי – ${topicName()}.docx`, M.docx(body, { landscape: true }), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  }

  /* ---------- שלב 5: כתיבה ---------- */
  const STARTERS = {
    intro: ['האם שמעתם על ', 'בטקסט הזה נכיר את ', 'כולם מכירים את ', 'דמיינו '],
    sum: ['לסיכום, ', 'מכל מה שלמדתי אפשר לראות ש', 'הדבר שהכי הפתיע אותי הוא ש', 'לדעתי, '],
  };
  function copyWarn(text) {
    if (!S.srcs.length || M.countWords(text) < M.N) return '';
    const r = M.copyRuns(text, idx());
    if (!r.runs.length) return '';
    const top = r.runs.sort((a, b) => b.n - a.n)[0];
    return `<div class="cw bad">⚠️ ${top.n} מילים ברצף זהות לטקסט המקורי: <q>${esc(top.text)}</q><br>כתבו את זה במילים שלכם – שנו את סדר המילים, השתמשו במילים פשוטות או קצרו.</div>`;
  }
  const metaHTML = v => `<span class="muted small">${M.countWords(v)} מילים · ${M.countSentences(v)} משפטים</span>${copyWarn(v)}`;
  const area = (key, val, rows, ph) => `<textarea class="inp wr" data-d="${key}" rows="${rows}" placeholder="${esc(ph)}">${esc(val)}</textarea><div class="meta" data-meta="${key}">${metaHTML(val)}</div>`;
  const setD = (k, v) => { if (k.startsWith('p:')) S.draft.paras[k.slice(2)] = v; else if (k.startsWith('h:')) S.draft.heads[k.slice(2)] = v; else S.draft[k] = v; };
  const headOf = c => (S.draft.heads[c.id] ?? '') || c.t;
  const usedOf = c => (S.draft.used[c.id] || []).filter(id => srcOf(id));
  const srcLine = s => s.kind === 'wiki' ? `ויקיפדיה, הערך "${esc(s.title)}"` : `${esc(s.title)}${s.url ? ' – ' + esc(s.url) : ''}`;
  const srcPlain = s => s.kind === 'wiki' ? `ויקיפדיה, הערך "${s.title}"` : `${s.title}${s.url ? ' – ' + s.url : ''}`;

  /* הנחיה: איך משלבים מידע משני טקסטים (דוגמה עם דמות מומצאת) */
  const MERGE_HOW = `<details class="card merge" open><summary>🧩 איך מחברים שני טקסטים לפסקה אחת? 3 צעדים</summary>
    <ol class="msteps">
      <li>🔁 <b>מה דומה?</b> מידע שמופיע בשני הטקסטים – כותבים <b>פעם אחת</b>.</li>
      <li>➕ <b>מה חדש?</b> מה שמופיע רק בטקסט השני – מוסיפים, ומתחילים ב"<b>בנוסף,</b>" או "<b>כמו כן,</b>".</li>
      <li>✍️ <b>במילים שלי.</b> לא מעתיקים – כותבים מחדש.</li>
    </ol>
    <div class="mex"><p class="muted small">דוגמה (דמות מומצאת):</p>
      <div class="mexg">
        <div><b>טקסט 1:</b> מרים אור נולדה בשנת 1920 בחיפה.</div>
        <div><b>טקסט 2:</b> מרים נולדה בחיפה. אביה היה מורה.</div>
      </div>
      <p>✍️ מרים אור נולדה בשנת 1920 בחיפה. <u>בנוסף</u>, אביה עבד כמורה.</p>
      <p class="muted small">"נולדה בחיפה" מופיע בשניהם – נכתב פעם אחת. "אביה היה מורה" חדש – נוסף עם "בנוסף".</p>
    </div>
    <p class="small">💡 קשה? פתחו בכל פסקה את <b>"🧩 כתיבה בעזרת תבנית"</b> – היא מובילה אתכם צעד אחרי צעד.</p>
  </details>`;
  /* רמז קטן ליד כל פסקה: מאילו טקסטים יש מידע בקטגוריה */
  function mergeTip(c) {
    const has = S.srcs.map((s, k) => cell(c.id, s.id).length ? k + 1 : 0).filter(Boolean);
    if (has.length >= 2) return `<p class="mtip">🧩 יש כאן מידע מ${has.map(k => 'טקסט ' + k).join(' ומ')}. מה דומה? (כותבים פעם אחת) · מה חדש? (מוסיפים)</p>`;
    if (has.length === 1 && S.srcs.length > 1) return `<p class="mtip">💡 יש כאן מידע רק מטקסט ${has[0]}. אולי יש עוד מידע על זה בטקסט אחר? <button class="lnk" data-go="3">חזרה לסימון</button></p>`;
    return '';
  }
  /* תבנית כתיבה לפסקה: משפט פותח · מה למדתי מטקסט א' · "בנוסף," מה טקסט ב' מוסיף · משפט סיום */
  const tfOf = c => { const t = S.draft.tf || (S.draft.tf = {}); return t[c.id] || (t[c.id] = {}); };
  function tfHTML(c) {
    const t = tfOf(c), withInfo = S.srcs.map((s, k) => ({ s, k, hs: cell(c.id, s.id) })).filter(x => x.hs.length);
    const box = (key, label, ph, items) => `<div class="tfrow"><label class="small" for="tf-${c.id}-${key}"><b>${label}</b></label>
      <input class="inp" id="tf-${c.id}-${key}" data-tf="${c.id}|${key}" value="${esc(t[key] || '')}" placeholder="${esc(ph)}">
      ${items && items.length ? `<div class="tfitems">${items.map(h => `<span>${esc(h.text)}</span>`).join('')}</div>` : ''}</div>`;
    const steps = [box('open', '1. משפט פותח – על מה הפסקה?', `למשל: ${headOf(c).replace(/\?$/, '')} של ${topicName()}…`)];
    withInfo.forEach((x, i) => steps.push(box('s' + x.s.id, i === 0 ? `${steps.length + 1}. מה למדתי ${S.one ? 'מהטקסט' : `מטקסט ${x.k + 1}`}? (במילים שלי)` : `${steps.length + 1}. מה טקסט ${x.k + 1} מוסיף? (רק מה שחדש)`, i === 0 ? 'כתבו את המידע החשוב במילים שלכם' : 'בנוסף, …', x.hs)));
    if (withInfo.length < 2 && S.srcs.length > 1) steps.push(`<p class="mtip">💡 בקטגוריה הזו יש מידע רק מטקסט אחד. אפשר לחזור לסימון ולחפש עוד בטקסט האחר.</p>`);
    steps.push(box('end', `${steps.filter(x => x.startsWith('<div')).length + 1}. משפט סיום (לא חובה)`, 'למשל: כך / לכן / בזכות זה…'));
    return `<details class="tf"${S.draft.tfOpen && S.draft.tfOpen[c.id] ? ' open' : ''} data-tfd="${c.id}"><summary>🧩 כתיבה בעזרת תבנית</summary>${steps.join('')}
      <button class="btn sm" data-tfgo="${c.id}">⬇️ מחברים לפסקה</button></details>`;
  }
  function tfBuild(cid) {
    const c = catOf(cid), t = tfOf(c), el = $(`[data-d="p:${cid}"]`);
    const fin = x => { x = String(x || '').trim(); return !x || /^בנוסף,?$/.test(x) ? '' : /[.!?]$/.test(x) ? x : x + '.'; };
    const parts = ['open', ...S.srcs.map(s => 's' + s.id), 'end'].map(k => fin(t[k])).filter(Boolean);
    if (!parts.length || !el) return;
    const txt = parts.join(' ');
    el.value = el.value.trim() ? el.value.trim() + ' ' + txt : txt;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    S.srcs.forEach(s => { if (fin(t['s' + s.id])) markUsed(cid, s.id); });
    el.focus({ preventScroll: true }); lastField = el;
  }
  function stepWrite() {
    const d = S.draft;
    return `
    <h1>כותבים טקסט מידעי על ${esc(topicName())}</h1>
    <div class="how">🧱 <b>כותרת</b> ← <b>פתיחה</b> ← <b>פסקה לכל קטגוריה</b> (כותרת משנה, משפט פותח ופרטים) ← <b>סיכום</b>. ${S.one ? 'משתמשים במידע מהטקסט' : 'משלבים מידע <b>משני טקסטים לפחות</b>'}, וכותבים במילים שלכם – לא מעתיקים מהטבלה.</div>
    ${S.one ? '' : MERGE_HOW}
    <div class="connect" role="toolbar" aria-label="מילות קישור"><span class="muted small">מילות קישור:</span> ${M.CONNECT.map(c => `<button class="chip" data-ins="${esc(c + (/[,ש]$/.test(c) ? '' : ' '))}">${esc(c.replace(/,$/, ''))}</button>`).join('')}</div>
    ${traitsHTML('ins')}
    <div class="card wcard">
      <label class="lbl big" for="dTitle">כותרת</label>
      <input class="inp wr ttl" id="dTitle" data-d="title" value="${esc(d.title)}" placeholder="כותרת קצרה שמזמינה לקרוא (אפשר גם שאלה)">
    </div>
    <div class="card wcard">
      <label class="lbl big">פתיחה</label>
      <p class="muted small">משפט או שניים: מי / מה הנושא, ולמה כדאי לקרוא עליו?</p>
      <div class="starters">${STARTERS.intro.map(s => `<button class="chip" data-start="intro|${esc(s)}">${esc(s)}…</button>`).join('')}</div>
      ${area('intro', d.intro, 3, 'כתבו כאן את הפתיחה')}
    </div>
    ${S.cats.map((c, i) => {
      const used = usedOf(c);
      return `<div class="card wcard" style="border-inline-start:6px solid ${col(c).bd}">
        <div class="phead"><span class="sw" style="background:${col(c).bg};border-color:${col(c).bd}"></span><label class="lbl big" for="h${c.id}">פסקה ${i + 1} – כותרת משנה</label>
          <span class="ord">${i > 0 ? `<button class="tb sm" data-up="${c.id}" aria-label="להזיז למעלה">▲</button>` : ''}${i < S.cats.length - 1 ? `<button class="tb sm" data-dn="${c.id}" aria-label="להזיז למטה">▼</button>` : ''}</span></div>
        <input class="inp wr sub" id="h${c.id}" data-d="h:${c.id}" value="${esc(headOf(c))}">
        <div class="pgrid">
          <div>${tfHTML(c)}${area('p:' + c.id, d.paras[c.id] || '', 6, 'משפט פותח: על מה הפסקה? ואחריו – הפרטים מהטקסטים')}
            <div class="used"><span class="small">השתמשתי במידע מ:</span>${S.srcs.map((s, k) => `<button class="chip${used.includes(s.id) ? ' on' : ''}" data-use="${c.id}|${s.id}" aria-pressed="${used.includes(s.id)}">טקסט ${k + 1}</button>`).join('')}</div>
          </div>
          <div class="raw">${bubs(c).length ? `<h3>🫧 מהאשכול</h3><div class="rawbub">${bubs(c).map(b => `<button class="chip" data-bins="${c.id}|${esc(b.t)}">${esc(b.t)}</button>`).join('')}</div>` : ''}<h3>🗂️ מהטבלה</h3>${mergeTip(c)}${S.hls.some(h => h.cat === c.id) ? `<p class="muted small pullhow">👆 לחיצה על משפט מכניסה אותו לפסקה${touch ? '' : ' (או גוררים אותו לתיבה)'}. אחר כך כותבים אותו במילים שלכם.</p>` : ''}${S.srcs.map((s, k) => { const hs = cell(c.id, s.id); return hs.length ? `<div class="rawsrc"><b>טקסט ${k + 1}:</b><ul>${hs.map(h => `<li class="rawi${pulled(c, h) ? ' in' : ''}" role="button" tabindex="0" draggable="true" data-pull="${c.id}|${h.id}" title="לחיצה מכניסה את המשפט לפסקה">${esc(h.text)}</li>`).join('')}</ul></div>` : ''; }).join('') || '<p class="muted small">אין מידע בקטגוריה הזו. אפשר לדלג על הפסקה או לחזור לסימון.</p>'}</div>
        </div>
      </div>`;
    }).join('')}
    <div class="card wcard">
      <label class="lbl big">סיכום</label>
      <p class="muted small">חזרו על הרעיון המרכזי, או כתבו מה למדתם ומה דעתכם.</p>
      <div class="starters">${STARTERS.sum.map(s => `<button class="chip" data-start="sum|${esc(s)}">${esc(s)}…</button>`).join('')}</div>
      ${area('sum', d.sum, 3, 'כתבו כאן את הסיכום')}
    </div>
    <div class="card wcard">
      <label class="lbl big">מקורות</label>
      <ol class="src1">${S.srcs.map(s => `<li>${srcLine(s)}</li>`).join('')}</ol>
      <input class="inp wr" data-d="more" value="${esc(d.more)}" placeholder="השתמשתם במקור נוסף? כתבו את שמו">
    </div>
    <div class="rnav"><button class="btn sec" data-go="4">→ לטבלת המיפוי</button><button class="btn" data-go="6">לבדיקה ←</button></div>`;
  }

  /* ---------- שלב 6: בדיקה ---------- */
  function autoChecks() {
    const d = S.draft;
    const paras = S.cats.map(c => ({ c, t: d.paras[c.id] || '', h: headOf(c).trim() }));
    const real = paras.filter(p => M.countWords(p.t) >= 8);
    const body = [d.intro, ...paras.map(p => p.t), d.sum].join('\n');
    const runs = S.srcs.length ? M.copyRuns(body, idx()) : { runs: [] };
    const used = new Set(real.flatMap(p => usedOf(p.c)));
    const short = real.find(p => M.countSentences(p.t) < 2);
    const first = paras[0] && 'p:' + paras[0].c.id;
    return [
      { ok: !!d.title.trim(), t: 'יש כותרת', fix: 'title' },
      { ok: M.countWords(d.intro) >= 6, t: 'יש פתיחה שמציגה את הנושא', fix: 'intro' },
      { ok: real.length >= 2, t: 'יש לפחות 2 פסקאות', fix: first },
      { ok: real.length > 0 && real.every(p => p.h), t: 'לכל פסקה יש כותרת משנה', fix: paras[0] && 'h:' + paras[0].c.id },
      { ok: real.length > 0 && !short, t: 'בכל פסקה לפחות 2 משפטים', fix: short ? 'p:' + short.c.id : first },
      { ok: M.countWords(d.sum) >= 6, t: 'יש סיכום', fix: 'sum' },
      ...(S.one ? [] : [{ ok: used.size >= 2, t: 'שילבתי מידע משני טקסטים לפחות', fix: first, more: used.size < 2 ? 'סמנו מתחת לכל פסקה מאיזה טקסט לקחתם את המידע.' : '' }]),
      { ok: M.countConnect(body) >= 2, t: 'השתמשתי במילות קישור (לפחות 2)', fix: first },
      { ok: !runs.runs.length && M.countWords(body) > 20, t: 'כתבתי במילים שלי (בלי רצפים שהועתקו)', fix: first, more: runs.runs.length ? `נמצאו ${runs.runs.length} רצפים שהועתקו – הם מסומנים בכתום בשלב "כותבים".` : '' },
    ];
  }
  const MANUAL = ['קראתי את הטקסט שלי מההתחלה עד הסוף ותיקנתי טעויות', 'כל פסקה עוסקת בנושא אחד', 'המידע מחובר לטקסט אחד שלם – לא רשימה של משפטים', 'בדקתי שהמידע נכון – לפי הטקסטים'];

  function finalHTML(print) {
    const d = S.draft, gl = S.words.filter(x => x.m.trim());
    const ps = S.cats.filter(c => (d.paras[c.id] || '').trim());
    const img = S.opts.img && (S.srcs.find(s => s.img) || {}).img;
    const pp = t => esc(t.trim()).split(/\n{2,}/).map(x => `<p>${x.replace(/\n/g, '<br>')}</p>`).join('');
    return `<article class="final">
      ${print ? '<div class="pname">שם: ____________________ &nbsp; כיתה: ______ &nbsp; תאריך: __________</div>' : ''}
      <h1>${esc(d.title || topicName())}</h1>
      ${img ? `<figure><img src="${esc(img)}" alt="${esc(topicName())}"><figcaption>${esc(topicName())} (תמונה מוויקיפדיה)</figcaption></figure>` : ''}
      ${d.intro.trim() ? `<div class="intro">${pp(d.intro)}</div>` : ''}
      ${ps.map(c => `<h2>${esc(headOf(c))}</h2>${pp(d.paras[c.id])}`).join('')}
      ${d.sum.trim() ? `<h2>סיכום</h2>${pp(d.sum)}` : ''}
      ${S.opts.gloss && gl.length ? `<aside class="gloss"><h3>מילון מונחים</h3><dl>${gl.map(x => `<div><dt>${esc(x.w)}</dt><dd>${esc(x.m)}</dd></div>`).join('')}</dl></aside>` : ''}
      <div class="srcs"><b>מקורות:</b><ol>${S.srcs.map(s => `<li>${srcLine(s)}</li>`).join('')}${d.more.trim() ? `<li>${esc(d.more)}</li>` : ''}</ol></div>
    </article>`;
  }
  function stepCheck() {
    const ch = autoChecks(), okN = ch.filter(c => c.ok).length;
    const all = [S.draft.intro, ...S.cats.map(c => S.draft.paras[c.id] || ''), S.draft.sum].join('\n');
    return `
    <h1>בודקים ומדפיסים</h1>
    <div class="cgrid">
      <div class="card">
        <h2>✅ בדיקה אוטומטית <span class="muted small">${okN} מתוך ${ch.length}</span></h2>
        <ul class="chk">${ch.map(c => `<li class="${c.ok ? 'ok' : 'no'}"><span class="ic">${c.ok ? '✓' : '✗'}</span><span>${c.t}${c.more ? `<br><span class="small">${c.more}</span>` : ''}</span>${c.ok || !c.fix ? '' : `<button class="tb sm" data-fix="${c.fix}">תיקון ←</button>`}</li>`).join('')}</ul>
        <h2>🙋 בדיקה עצמית</h2>
        <ul class="chk man">${MANUAL.map((t, i) => `<li><label><input type="checkbox" data-man="${i}" ${S.manual[i] ? 'checked' : ''}> ${t}</label></li>`).join('')}</ul>
        <p class="muted small">אורך הטקסט: ${M.countWords(all)} מילים.</p>
        <h2>🧩 רכיבים בטקסט</h2>
        ${S.srcs.some(s => s.img) ? `<label class="tg"><input type="checkbox" id="oImg" ${S.opts.img ? 'checked' : ''}> תמונה וכיתוב</label>` : ''}
        <label class="tg"><input type="checkbox" id="oGl" ${S.opts.gloss ? 'checked' : ''}> מילון מונחים (${S.words.filter(x => x.m.trim()).length} מילים עם הסבר)</label>
        <div class="acts">
          <button class="btn" id="dlFinal">⬇️ הורדה כקובץ Word</button>
          <button class="btn sec" id="doPrint">🖨️ הדפסה / שמירה כ-PDF</button>
          <button class="btn sec" id="doCopy">📋 העתקת הטקסט</button>
          <button class="btn sec" id="dlWork">💾 שמירת קובץ עבודה</button>
        </div>
        ${driveTip}
        <p id="copyMsg" class="muted small" aria-live="polite"></p>
      </div>
      <div class="preview">${finalHTML(false)}</div>
    </div>`;
  }
  function finalParts() {
    const d = S.draft, gl = S.words.filter(x => x.m.trim());
    return {
      title: d.title.trim() || topicName(), intro: d.intro.trim(),
      paras: S.cats.filter(c => (d.paras[c.id] || '').trim()).map(c => ({ h: headOf(c), t: d.paras[c.id].trim() })),
      sum: d.sum.trim(), gloss: S.opts.gloss ? gl : [], srcs: [...S.srcs.map(srcPlain), ...(d.more.trim() ? [d.more.trim()] : [])],
    };
  }
  function plainText() {
    const f = finalParts(), out = [f.title, ''];
    if (f.intro) out.push(f.intro, '');
    f.paras.forEach(p => out.push(p.h, p.t, ''));
    if (f.sum) out.push('סיכום', f.sum, '');
    if (f.gloss.length) out.push('מילון מונחים', ...f.gloss.map(x => `${x.w} – ${x.m}`), '');
    out.push('מקורות:', ...f.srcs.map((s, i) => `${i + 1}. ${s}`));
    return out.join('\n');
  }
  function finalDocx() {
    const f = finalParts(), P = t => t.split(/\n+/).map(x => M.wP([{ t: x }])).join('');
    let b = M.wP([{ t: 'שם: ____________   כיתה: ______', sz: 20 }]) + M.wP([{ t: f.title, b: true, sz: 40, color: '10505F' }], { center: true, after: 240 });
    if (f.intro) b += P(f.intro);
    f.paras.forEach(p => { b += M.wP([{ t: p.h, b: true, sz: 30, color: '10505F' }], { after: 60 }) + P(p.t); });
    if (f.sum) b += M.wP([{ t: 'סיכום', b: true, sz: 30, color: '10505F' }], { after: 60 }) + P(f.sum);
    if (f.gloss.length) { b += M.wP([{ t: 'מילון מונחים', b: true, sz: 26 }], { after: 60 }); f.gloss.forEach(x => { b += M.wP([{ t: x.w + ' – ', b: true }, { t: x.m }], { after: 40 }); }); }
    b += M.wP([{ t: 'מקורות:', b: true, sz: 20 }], { after: 40 }) + f.srcs.map((s, i) => M.wP([{ t: `${i + 1}. ${s}`, sz: 20 }], { after: 20 })).join('');
    download(`${f.title}.docx`, M.docx(b), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  }

  /* ---------- חיבורים ---------- */
  let lastField = null;
  /* משפט מהטבלה כבר בפסקה? (בדיקה גסה – לפי תחילת המשפט) */
  const pulled = (c, h) => { const t = S.draft.paras[c.id] || ''; return !!t && t.includes(String(h.text).slice(0, 25)); };
  function markUsed(cid, sid) {
    const a = S.draft.used[cid] || (S.draft.used[cid] = []);
    if (!a.includes(sid)) a.push(sid);
    const b = $(`[data-use="${cid}|${sid}"]`); if (b) { b.classList.add('on'); b.setAttribute('aria-pressed', 'true'); }
  }
  /* מכניסים משפט מהטבלה לפסקה: במקום הסמן אם עבדו בתיבה הזו, אחרת בסוף */
  function pullTo(cid, hid, into) {
    const h = S.hls.find(x => x.id === hid), el = into || $(`[data-d="p:${cid}"]`);
    if (!h || !el) return;
    if (el.dataset.d.startsWith('p:')) cid = el.dataset.d.slice(2);
    let txt = h.text.trim(); if (!/[.!?:;]$/.test(txt)) txt += '.';
    if (lastField !== el) { el.focus({ preventScroll: true }); el.setSelectionRange(el.value.length, el.value.length); lastField = el; }
    insertAt(el, txt + ' ');
    if (el.dataset.d.startsWith('p:')) markUsed(cid, h.src);
    const b = $(`[data-pull$="|${hid}"]`); if (b) b.classList.add('in');
  }
  function insertAt(el, txt) {
    if (!el) return;
    const a = el.selectionStart ?? el.value.length, b = el.selectionEnd ?? a;
    const before = el.value.slice(0, a), pre = before && !/\s$/.test(before) ? ' ' : '';
    el.value = before + pre + txt + el.value.slice(b);
    const pos = a + pre.length + txt.length;
    el.focus(); el.setSelectionRange(pos, pos);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function wireTabs(r) { $$('[data-tab]', r).forEach(b => b.onclick = () => srcTab(b.dataset.tab)); }
  function srcTab(k) {
    $$('.tab').forEach(t => { const on = t.dataset.tab === k; t.classList.toggle('on', on); t.setAttribute('aria-selected', on); });
    addTab = k; [['#srcWiki', 'wiki'], ['#srcPaste', 'paste'], ['#srcFile', 'file']].forEach(([sel, t]) => { const el = $(sel); if (el) el.hidden = k !== t; });
  }

  function wireCats() {
    $$('[data-cat]').forEach(i => {
      i.oninput = () => {
        catOf(i.dataset.cat).t = i.value; S.catsTouched = true; saveSoon();
        /* במסך הסימון – השם מתעדכן מיד על המרקר (בלי לצייר מחדש, כדי לא לאבד את מקום ההקלדה) */
        const mk = $(`[data-mk="${i.dataset.cat}"]`);
        if (mk && mk.childNodes[1]) mk.childNodes[1].textContent = (i.value || '(בלי שם)') + ' ';
      };
    });
    $$('[data-cdel]').forEach(b => b.onclick = () => delCat(b.dataset.cdel));
    $$('[data-cadd]').forEach(b => b.onclick = () => {
      const used = new Set(S.cats.map(c => c.c)), c = [...Array(M.MAX_CATS).keys()].find(k => !used.has(k));
      const nc = { id: uid('c'), t: b.dataset.cadd, c };
      S.cats.push(nc); S.catsTouched = true;
      if (S.step === 3) { S.active = nc.id; S.mode = 'mark'; }
      keep();
      if (!b.dataset.cadd) { const ins = $$('[data-cat]'); ins[ins.length - 1].focus(); }
    });
  }
  function wire() {
    wireCats();
    $$('[data-go]').forEach(b => b.onclick = () => go(+b.dataset.go));
    $$('#dlWork').forEach(b => b.onclick = saveWork);
    $$('#saveTop').forEach(b => b.onclick = saveWork);
    if (S.step === 1) {
      $('#topic').oninput = e => { S.topic = e.target.value; saveSoon(); };
      loadHeroes();
      $$('[data-one]').forEach(b => b.onclick = () => { S.one = b.dataset.one === '1'; keep(); });
      $$('[data-type]').forEach(b => b.onclick = () => {
        S.type = b.dataset.type;
        if (!S.catsTouched && !S.hls.length) { S.cats = catsFor(S.type); S.active = S.cats[0].id; }
        keep();
      });
      const nw = $('#newWork');
      if (nw) nw.onclick = newWork;
      $('#openWork').onchange = e => {
        const f = e.target.files[0]; if (!f) return;
        const rd = new FileReader();
        rd.onload = () => {
          try { const o = JSON.parse(rd.result); if (o.v !== 2 || !Array.isArray(o.srcs) || !Array.isArray(o.cats)) throw 0; S = load(o); undoStack = []; keepUndo(); toast(''); go(Math.min(Math.max(S.maxStep, 2), 6)); }
          catch (err) { alert('זה לא קובץ עבודה של הכלי הזה.'); }
        };
        rd.readAsText(f);
      };
    }
    if (S.step === 2) {
      wireTabs(app);
      if ($('#prSrcs')) {
        $('#prSrcs').onclick = () => print();
        $('#dlSrcs').onclick = srcsDocx;
        $('#mTable').onchange = e => { S.opts.mTable = e.target.checked; printArea.innerHTML = srcsPrintHTML(); saveNow(); };
      }
      $$('[data-read]').forEach(b => b.onclick = () => { S.cur = b.dataset.read; go(3); });
      $$('[data-srm]').forEach(b => b.onclick = () => delSrc(b.dataset.srm));
      $$('[data-addto]').forEach(b => b.onclick = () => { addTo = b.dataset.addto; addTab = 'paste'; addMsg = ''; keep(); $('#addCard').scrollIntoView({ block: 'start' }); $('#pText').focus(); });
      $$('[data-pdel]').forEach(b => b.onclick = () => { const [id, k] = b.dataset.pdel.split('|'); delPart(id, +k); });
      if ($('#wikiForm')) $('#wikiForm').onsubmit = e => { e.preventDefault(); const q = $('#wq').value, L = M.wikiLink(q); if (L) linkTo(L); else search(q); };
      if ($('#pTo')) {
        $('#pTo').onchange = e => { addTo = e.target.value; $('#pNew').hidden = !!addTo; $('#pGo').textContent = addTo ? 'הוספת הקטע' : 'הוספת הטקסט'; };
        [['#pTitle', 'title'], ['#pSrc', 'src'], ['#pHead', 'head'], ['#pText', 'text']].forEach(([sel, k]) => { $(sel).oninput = e => { pd[k] = e.target.value; }; });
        $('#pGo').onclick = addPart;
        $('#pFile').onchange = e => { const f = e.target.files[0]; if (f) readFile(f); };
      }
    }
    if (S.step === 3) {
      const reader = $('#reader'), src = srcOf(S.cur), selBtn = $('#selBtn');
      $$('[data-cur]').forEach(b => b.onclick = () => { S.cur = b.dataset.cur; render(); });
      $$('[data-addmore]').forEach(b => b.onclick = () => { addTo = b.dataset.addmore; addTab = 'paste'; addMsg = ''; go(2); $('#addCard').scrollIntoView({ block: 'start' }); $('#pText').focus(); });
      $$('[data-sec]').forEach(b => b.onclick = () => { src.sec = +b.dataset.sec; render(); if (b.closest('.rnav')) $('#reader').scrollIntoView({ block: 'start' }); });
      $$('[data-mk]').forEach(b => b.onclick = () => { S.active = b.dataset.mk; S.mode = 'mark'; keep(); });
      $$('[data-mode]').forEach(b => b.onclick = () => { S.mode = S.mode === b.dataset.mode ? 'mark' : b.dataset.mode; keep(); });
      $('#catEdit').onclick = () => { catEdit = !catEdit; keep(); };
      $$('#catDone').forEach(b => b.onclick = () => { catEdit = false; keep(); });
      $('#undo').onclick = undo;
      reader.addEventListener('click', clickUnit);
      reader.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('.sn')) { e.preventDefault(); clickUnit(e); } });
      const selRange = () => { const s = getSelection(); return s.rangeCount && !s.isCollapsed && reader.contains(s.getRangeAt(0).commonAncestorContainer) && String(s).trim() ? s.getRangeAt(0) : null; };
      if (!touch) reader.addEventListener('mouseup', () => setTimeout(() => { const r = selRange(); if (r) applyRange(r); }, 0));
      document.onselectionchange = () => {
        if (!$('#selBtn')) return;
        const r = touch && selRange();
        if (!r) { selBtn.hidden = true; return; }
        const b = r.getBoundingClientRect();
        selBtn.textContent = S.mode === 'word' ? '📖 הוספת מילה' : S.mode === 'erase' ? '🧽 מחיקה' : '🖍️ סימון';
        selBtn.style.top = (scrollY + b.bottom + 10) + 'px';
        selBtn.style.left = Math.max(8, Math.min(innerWidth - 130, b.left + b.width / 2 - 55)) + 'px';
        selBtn.hidden = false;
      };
      selBtn.onpointerdown = e => e.preventDefault();
      selBtn.onclick = () => { const r = selRange(); selBtn.hidden = true; if (r) applyRange(r); };
      $('#fsM').onclick = () => { S.view.fs = Math.max(0, S.view.fs - 1); keep(); };
      $('#fsP').onclick = () => { S.view.fs = Math.min(3, S.view.fs + 1); keep(); };
      $('#vSent').onchange = e => { S.view.sent = e.target.checked; reader.classList.toggle('sent', S.view.sent); saveNow(); };
      $('#vPar').onchange = e => { S.view.nopar = e.target.checked; reader.classList.toggle('nopar', S.view.nopar); saveNow(); };
      if ($('#say')) $('#say').onclick = speak;
      $$('[data-wm]').forEach(i => i.oninput = () => { S.words[+i.dataset.wm].m = i.value; saveSoon(); });
      $$('[data-wdel]').forEach(b => b.onclick = () => { pushUndo(); S.words.splice(+b.dataset.wdel, 1); keep(); });
      $('#wAdd').onclick = () => addWord($('#wNew').value);
      $('#wNew').onkeydown = e => { if (e.key === 'Enter') addWord($('#wNew').value); };
    }
    $$('#rvStart').forEach(b => b.onclick = () => { rvNext(null); go(4); });
    if (S.step === 4 && rv) {
      const cur = () => S.hls.find(h => h.id === rv.id);
      const show = () => { render(); scrollTo(0, 0); };
      $$('#rvClose').forEach(b => b.onclick = () => { rv = null; show(); });
      $$('[data-rvgo]').forEach(b => b.onclick = () => { rv = { id: b.dataset.rvgo }; show(); });
      if ($('#rvYes')) $('#rvYes').onclick = () => { const h = cur(); h.ok = true; rvNext(h.id); show(); };
      if ($('#rvMove')) $('#rvMove').onclick = () => { rv.move = 1; show(); };
      if ($('#rvBack')) $('#rvBack').onclick = () => { rv.move = 0; show(); };
      if ($('#rvDel')) $('#rvDel').onclick = () => { const h = cur(); pushUndo(); S.hls = S.hls.filter(x => x !== h); rvNext(h.id); show(); toast('🗑️ הסימון נמחק.'); };
      $$('[data-rvto]').forEach(b => b.onclick = () => { const h = cur(); pushUndo(); h.cat = b.dataset.rvto; h.ok = true; rvNext(h.id); show(); });
    }
    if (S.step === 4 && !rv) {
      $$('[data-v4]').forEach(b => b.onclick = () => { S.v4 = b.dataset.v4; cluMsg = {}; keep(); });
      $$('[data-badd]').forEach(i => i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); addBub(i.dataset.badd, i.value); } });
      $$('[data-btrait]').forEach(b => b.onclick = () => { const i = b.dataset.btrait.indexOf('|'); addBub(b.dataset.btrait.slice(0, i), b.dataset.btrait.slice(i + 1)); });
      $$('[data-bgo]').forEach(b => b.onclick = () => addBub(b.dataset.bgo, $(`[data-badd="${b.dataset.bgo}"]`).value));
      $$('[data-bdel]').forEach(b => b.onclick = () => { const [cid, id] = b.dataset.bdel.split('|'), a = bubs(catOf(cid)), i = a.findIndex(x => x.id === id); if (i < 0) return; pushU({ t: 'bub', cid, i, b: a[i] }); a.splice(i, 1); cluMsg = {}; keep(); toast('🗑️ המילה נמחקה מהאשכול.'); });
      $$('[data-bidea]').forEach(b => b.onclick = () => { const [cid, hid] = b.dataset.bidea.split('|'), h = S.hls.find(x => x.id === hid), i = $(`[data-badd="${cid}"]`); if (h && i && !i.disabled) { i.value = h.text; i.focus(); i.select(); } });
      if ($('#dlClu')) $('#dlClu').onclick = cluDocx;
      if ($('#pngClu')) $('#pngClu').onclick = cluPNG;
      if ($('#pngTable')) $('#pngTable').onclick = tablePNG;
      $$('[data-hdel]').forEach(b => b.onclick = () => { pushUndo(); S.hls = S.hls.filter(h => h.id !== b.dataset.hdel); keep(); toast('🗑️ הסימון נמחק מהטבלה ומהטקסט.'); });
      if ($('#dlTable')) $('#dlTable').onclick = tableDocx;
      $('#prTable').onclick = () => print();
    }
    if (S.step === 5) {
      $$('.wr').forEach(el => {
        el.addEventListener('focus', () => { if (el.tagName === 'TEXTAREA') lastField = el; });
        el.oninput = () => { setD(el.dataset.d, el.value); const m = $(`[data-meta="${el.dataset.d}"]`); if (m) m.innerHTML = metaHTML(el.value); saveSoon(); };
      });
      $$('[data-ins]').forEach(b => { b.onmousedown = e => e.preventDefault(); b.onclick = () => insertAt(lastField || $('[data-d="intro"]'), b.dataset.ins); });
      $$('[data-bins]').forEach(b => { b.onmousedown = e => e.preventDefault(); b.onclick = () => { const i = b.dataset.bins.indexOf('|'), cid = b.dataset.bins.slice(0, i), el = $(`[data-d="p:${cid}"]`); if (!el) return; if (lastField !== el) { el.focus({ preventScroll: true }); el.setSelectionRange(el.value.length, el.value.length); lastField = el; } insertAt(el, b.dataset.bins.slice(i + 1) + ' '); }; });
      $$('[data-tf]').forEach(i => {
        i.oninput = () => { const [cid, k] = i.dataset.tf.split('|'); tfOf(catOf(cid))[k] = i.value; saveSoon(); };
        i.onfocus = () => { if (!i.value && /\|s/.test(i.dataset.tf) && i.closest('.tf').querySelectorAll('[data-tf*="|s"]')[0] !== i) { i.value = 'בנוסף, '; i.dispatchEvent(new Event('input')); } };
      });
      $$('[data-tfd]').forEach(dt => dt.ontoggle = () => { (S.draft.tfOpen || (S.draft.tfOpen = {}))[dt.dataset.tfd] = dt.open; saveSoon(); });
      $$('[data-tfgo]').forEach(b => b.onclick = () => tfBuild(b.dataset.tfgo));
      let dragH = null;
      $$('[data-pull]').forEach(b => {
        const [cid, hid] = b.dataset.pull.split('|');
        b.onclick = () => pullTo(cid, hid);
        b.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pullTo(cid, hid); } };
        b.ondragstart = e => { const h = S.hls.find(x => x.id === hid); if (!h) return; dragH = h; e.dataTransfer.setData('text/plain', h.text.trim() + ' '); e.dataTransfer.effectAllowed = 'copy'; };
        b.ondragend = () => { dragH = null; $$('.wr.drop').forEach(x => x.classList.remove('drop')); };
      });
      $$('textarea.wr').forEach(el => {
        el.addEventListener('dragover', e => { if (dragH) { e.preventDefault(); el.classList.add('drop'); } });
        el.addEventListener('dragleave', () => el.classList.remove('drop'));
        /* שחרור על התיבה: מכניסים בעצמנו (במקום הסמן אם עבדו בתיבה, אחרת בסוף) – כך זה עובד בכל דפדפן */
        el.addEventListener('drop', e => {
          el.classList.remove('drop');
          const h = dragH; if (!h) return;
          e.preventDefault(); dragH = null;
          pullTo(h.cat, h.id, el);
        });
      });
      $$('[data-start]').forEach(b => b.onclick = () => { const [k, s] = b.dataset.start.split('|'); insertAt($(`[data-d="${k}"]`), s); });
      $$('[data-use]').forEach(b => b.onclick = () => {
        const [cid, sid] = b.dataset.use.split('|'), a = S.draft.used[cid] || (S.draft.used[cid] = []), i = a.indexOf(sid);
        if (i >= 0) a.splice(i, 1); else a.push(sid);
        b.classList.toggle('on', i < 0); b.setAttribute('aria-pressed', i < 0); saveNow();
      });
      $$('[data-up],[data-dn]').forEach(b => b.onclick = () => {
        const id = b.dataset.up || b.dataset.dn, i = S.cats.findIndex(c => c.id === id), j = i + (b.dataset.up ? -1 : 1);
        [S.cats[i], S.cats[j]] = [S.cats[j], S.cats[i]]; keep();
      });
      if (S.focus) { const f = $(`[data-d="${S.focus}"]`); S.focus = null; if (f) { f.scrollIntoView({ block: 'center' }); f.focus({ preventScroll: true }); } }
    }
    if (S.step === 6) {
      $$('[data-fix]').forEach(b => b.onclick = () => { S.focus = b.dataset.fix; go(5); });
      $$('[data-man]').forEach(c => c.onchange = () => { S.manual[c.dataset.man] = c.checked; saveNow(); });
      if ($('#oImg')) $('#oImg').onchange = e => { S.opts.img = e.target.checked; keep(); };
      $('#oGl').onchange = e => { S.opts.gloss = e.target.checked; keep(); };
      $('#dlFinal').onclick = finalDocx;
      $('#doPrint').onclick = () => print();
      $('#doCopy').onclick = async () => {
        const msg = $('#copyMsg');
        try { await navigator.clipboard.writeText(plainText()); msg.textContent = '✓ הטקסט הועתק. אפשר להדביק אותו במסמך (Ctrl+V).'; }
        catch (e) { msg.textContent = 'לא הצלחנו להעתיק אוטומטית – סמנו את הטקסט בתצוגה ולחצו Ctrl+C.'; }
      };
    }
  }

  window.MEIDAAPP = { get S() { return S; }, render, go, plainText, autoChecks, tableDocx, finalDocx };
  render();
})();
