/* תשתית לבדיקות: שרת קבצים מקומי, דפדפן, חסימת רשת ורישום כל מה שהדף מנסה לשלוח.
 * כל בקשה החוצה נחסמת; בקשה ששולחת מידע (לא GET) נרשמת – כדי לבדוק פרטיות. */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };

function serve() {
  return new Promise(res => {
    const srv = http.createServer((req, rsp) => {
      let p = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
      if (p.endsWith('/')) p += 'index.html';
      const f = path.join(ROOT, p);
      if (!f.startsWith(ROOT)) { rsp.writeHead(403); return rsp.end(); }
      fs.readFile(f, (err, buf) => {
        if (err) { rsp.writeHead(404); return rsp.end('not found'); }
        rsp.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
        rsp.end(buf);
      });
    });
    srv.listen(0, '127.0.0.1', () => res({ url: 'http://127.0.0.1:' + srv.address().port, close: () => srv.close() }));
  });
}

let pw;
function playwright() {
  if (!pw) {
    try { pw = require('playwright'); } catch (e) { console.error('חסר playwright. התקנה: npm i -D playwright && npx playwright install chromium'); process.exit(2); }
  }
  return pw;
}
async function browser() {
  const { chromium } = playwright();
  const opt = {};
  if (process.env.CHROME_PATH) opt.executablePath = process.env.CHROME_PATH;
  return chromium.launch(opt);
}

// הקשר דפדפן: רוחב, מגע, וכל בקשה החוצה נחסמת
async function context(b, o = {}) {
  const ctx = await b.newContext({ viewport: { width: o.width || 1280, height: o.height || 900 }, deviceScaleFactor: 1, hasTouch: !!o.touch, isMobile: !!o.mobile });
  const sent = [];
  ctx.sent = sent;
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, async route => {
    const r = route.request();
    if (r.method() !== 'GET' && r.method() !== 'HEAD') sent.push({ url: r.url(), method: r.method(), body: r.postData() || '' });
    return route.abort();
  });
  if (o.storage) await ctx.addInitScript(st => { try { if (!sessionStorage.getItem('__t_init')) { Object.entries(st.local || {}).forEach(([k, v]) => localStorage.setItem(k, v)); Object.entries(st.session || {}).forEach(([k, v]) => sessionStorage.setItem(k, v)); sessionStorage.setItem('__t_init', '1'); } } catch (e) { /* */ } }, o.storage);
  return ctx;
}
async function page(ctx) {
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', e => p.errors.push(String(e && e.message || e)));
  p.on('console', m => { if (m.type() === 'error' && !/net::ERR_FAILED|Failed to load resource|ERR_BLOCKED/.test(m.text())) p.errors.push('console: ' + m.text()); });
  return p;
}


// דיווח
function reporter(name) {
  const fails = [], notes = [], groups = new Map();
  let checks = 0;
  // כשל חוזר עם אותו מפתח (למשל אותו מחולל ואותו סוג תקלה) – נספר פעם אחת עם מונה ודוגמה
  const add = (msg, key) => { const k = key || msg; const g = groups.get(k); if (g) { g.n++; return; } const o = { msg, n: 1 }; groups.set(k, o); fails.push(o); };
  return {
    ok(cond, msg, key) { checks++; if (!cond) add(msg, key); return !!cond; },
    fail(msg, key) { checks++; add(msg, key); },
    note(msg) { notes.push(msg); },
    get fails() { return fails; },
    done() {
      const total = fails.reduce((a, f) => a + f.n, 0);
      const head = `${fails.length ? '✘' : '✔'} ${name}: ${checks} בדיקות, ${total} כשלים${total !== fails.length ? ` (${fails.length} סוגים)` : ''}`;
      console.log(head);
      notes.forEach(n => console.log('   · ' + n));
      fails.slice(0, 60).forEach(f => console.log('   ✘ ' + f.msg.replace(/\n/g, ' ') + (f.n > 1 ? `  [×${f.n}]` : '')));
      if (fails.length > 60) console.log(`   … ועוד ${fails.length - 60} סוגים`);
      return { name, checks, fails: total, failList: fails.map(f => f.msg + (f.n > 1 ? ` [×${f.n}]` : '')), notes };
    }
  };
}
module.exports = { ROOT, serve, browser, context, page, reporter };
