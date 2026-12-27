/* KARMA final-turn verification: new homepage search, cart nav, admin readiness,
   and the "unavailable products cannot stay in the order" safety rule. */
import puppeteer from "puppeteer";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve("dist");
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".md": "text/markdown", ".sql": "text/plain", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p === "/") p = "/index.html";
  const fp = path.join(root, p);
  if (!fp.startsWith(root)) { res.writeHead(403); return res.end(); }
  fs.readFile(fp, (e, d) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { "content-type": mime[path.extname(fp)] || "application/octet-stream" }); res.end(d); });
});
await new Promise((r) => server.listen(4191, r));

const browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const results = [];
const check = (n, c, x = "") => { results.push(!!c); console.log(`${c ? "PASS" : "FAIL"} - ${n}${x ? " :: " + x : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const body = () => page.evaluate(() => document.body.innerText);
const clickBtn = (t) =>
  page.evaluate((text) => {
    const b = [...document.querySelectorAll("button")].find((x) => {
      const r = x.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && (x.innerText || "").includes(text);
    });
    if (b) { b.click(); return true; }
    return false;
  }, t);

try {
  await page.goto("http://localhost:4191/", { waitUntil: "networkidle0", timeout: 90000 });
  await sleep(1300);

  // 1) Homepage Arabic search routes into the menu with the query
  const heroInput = await page.$('input[aria-label="بحث عربي في قائمة طعام كارما"]');
  check("homepage hero Arabic search exists", !!heroInput);
  await heroInput.type("بشاميل", { delay: 18 });
  await page.click('form[role="search"] button[type="submit"]');
  await sleep(1000);
  const menuVal = await page.$eval('input[aria-label="بحث عربي في قائمة الطعام"]', (i) => i.value).catch(() => "");
  check("hero search carries Arabic query to menu", menuVal.includes("بشاميل"), `menuValue=${menuVal}`);
  check("hero search yields product cards", (await page.evaluate(() => document.querySelectorAll("article").length)) >= 1);

  // 2) Drawer includes سلة الطلبات and it opens the cart drawer
  await page.click('button[aria-label="فتح القائمة الرئيسية"]');
  await sleep(600);
  check("nav lists سلة الطلبات", (await body()).includes("سلة الطلبات"));
  await clickBtn("سلة الطلبات");
  await sleep(800);
  check("cart nav opens cart drawer", !!(await page.$('aside[aria-label="سلة الطلب"]')));
  await page.click('button[aria-label="إغلاق السلة"]').catch(() => {});
  await sleep(300);

  // 3) Admin readiness checklist + serving-count editor
  await page.evaluate(() => { location.hash = "#/admin"; });
  await sleep(1100);
  const pw = await page.$$('input[autocomplete="new-password"]');
  await pw[0].type("karma123", { delay: 8 });
  await pw[1].type("karma123", { delay: 8 });
  await clickBtn("إنشاء كلمة المرور وفتح اللوحة");
  await sleep(1400);
  let b = await body();
  check("launch readiness checklist", b.includes("جاهزية إطلاق موقع كارما"));
  check("preview-before-publish action", b.includes("معاينة الموقع قبل النشر"));
  await clickBtn("المنتجات والأسعار");
  await sleep(800);
  await page.click('button[aria-label="تعديل"]');
  await sleep(800);
  b = await body();
  check("serving-count field in product editor", b.includes("عدد الأفراد التقريبي (لحاسبة العزومات)"));
  await page.click('.fixed button[aria-label="إغلاق"]').catch(() => {});
  await sleep(400);

  // 4) Add بط بلدي via menu -> feast filter -> details -> add
  await page.evaluate(() => { location.hash = ""; });
  await sleep(900);
  await page.click('button[aria-label="فتح القائمة الرئيسية"]');
  await sleep(500);
  await clickBtn("قائمة الطعام");
  await sleep(1000);
  await clickBtn("العزومات والولائم");
  await sleep(900);
  await clickBtn("التفاصيل");
  await sleep(900);
  await clickBtn("أضيفي للطلب");
  await sleep(1000);
  b = await body();
  check("feast product added to cart", b.includes("سلة الطلب") && b.includes("بط بلدي"));

  // 5) Owner marks that product unavailable in the DB; after reload the cart line is purged
  const mutated = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const r = indexedDB.open("karma-db");
        r.onsuccess = () => {
          const db = r.result;
          const tx = db.transaction("kv", "readwrite");
          const st = tx.objectStore("kv");
          const g = st.get("karma.appdata.v1");
          g.onsuccess = () => {
            const d = g.result;
            const p = d.products.find((x) => x.id === "p-duck");
            if (!p) return resolve("no-product");
            p.available = false;
            const put = st.put(d, "karma.appdata.v1");
            put.onsuccess = () => resolve("ok");
            put.onerror = () => resolve("put-error");
          };
          g.onerror = () => resolve("get-error");
        };
      })
  );
  check("test DB mutation applied", mutated === "ok", mutated);
  await page.reload({ waitUntil: "networkidle0" });
  await sleep(1700);
  await page.click('button[aria-label="فتح سلة الطلب"]').catch(() => {});
  await sleep(900);
  const cartText = await page.evaluate(() => document.querySelector('aside[aria-label="سلة الطلب"]')?.innerText ?? "");
  check("unavailable product purged from restored cart", !cartText.includes("بط بلدي"), cartText.slice(0, 80).replace(/\n/g, " "));
  check("no runtime page errors", errors.length === 0, errors[0] ?? "");
} catch (e) {
  check("HARNESS", false, e.message);
  errors.push("HARNESS: " + e.message);
}

const failed = results.filter((r) => !r).length;
console.log("\nPAGE_ERRORS:", errors.length ? errors.slice(0, 4).join(" | ") : "(none)");
await browser.close();
server.close();
console.log(`\nFINAL VERIFY: ${results.length - failed}/${results.length} passed`);
process.exit(failed || errors.length ? 1 : 0);
