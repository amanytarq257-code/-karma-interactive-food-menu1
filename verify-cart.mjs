/* Targeted corrected verification: cart nav destination + unavailable-line purge. */
import puppeteer from "puppeteer";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve("dist");
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p === "/") p = "/index.html";
  const fp = path.join(root, p);
  fs.readFile(fp, (e, d) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8" }); res.end(d); });
});
await new Promise((r) => server.listen(4192, r));
const browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (n, c, x = "") => { results.push(!!c); console.log(`${c ? "PASS" : "FAIL"} - ${n}${x ? " :: " + x : ""}`); };
const clickBtn = (t) =>
  page.evaluate((text) => {
    const b = [...document.querySelectorAll("button")].find((x) => {
      const r = x.getBoundingClientRect();
      return r.width > 0 && (x.innerText || "").includes(text);
    });
    if (b) { b.click(); return true; }
    return false;
  }, t);

try {
  await page.goto("http://localhost:4192/", { waitUntil: "networkidle0" });
  await sleep(1500);

  // Seed a restored cart with p-duck AND mark p-duck unavailable, before reload
  const seed = await page.evaluate(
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
            const duck = d.products.find((x) => x.id === "p-duck");
            if (!duck) return resolve("no-duck");
            duck.available = false; // owner hid the dish
            const cart = [
              {
                key: "p-duck__dk-s__x",
                productId: "p-duck",
                sizeId: "dk-s",
                name: "بط بلدي",
                sizeLabel: duck.sizes[0].label,
                unitPrice: duck.sizes[0].price,
                qty: 2,
                addons: [],
              },
            ];
            const r1 = st.put(d, "karma.appdata.v1");
            const r2 = st.put(cart, "karma.cart.v1");
            let done = 0;
            const fin = (v) => { done += 1; if (done === 2) resolve(v); };
            r1.onsuccess = () => fin("ok");
            r2.onsuccess = () => fin("ok");
            r1.onerror = () => fin("err");
            r2.onerror = () => fin("err");
          };
        };
      })
  );
  check("seeded cart + unavailable product", seed === "ok", seed);

  await page.reload({ waitUntil: "networkidle0" });
  await sleep(1800);

  // Cart header button opens the dialog with the correct aria label
  await page.click('button[aria-label="فتح سلة الطلب"]');
  await sleep(900);
  const cartDialog = await page.$('div[role="dialog"][aria-label="سلة الطلب"]');
  check("header cart opens labeled dialog", !!cartDialog);
  let cartText = await page.evaluate(() => document.querySelector('div[role="dialog"][aria-label="سلة الطلب"]')?.innerText ?? "");
  check("unavailable line purged -> empty cart state", cartText.includes("السلة فاضية") && !cartText.includes("بط بلدي"), cartText.replace(/\n+/g, " | ").slice(0, 120));
  await page.click('button[aria-label="إغلاق السلة"]').catch(() => {});
  await sleep(400);

  // Drawer navigation «سلة الطلبات» opens the same dialog
  await page.click('button[aria-label="فتح القائمة الرئيسية"]');
  await sleep(600);
  const clicked = await clickBtn("سلة الطلبات");
  check("drawer cart nav clickable", clicked);
  await sleep(900);
  const cartDialog2 = await page.$('div[role="dialog"][aria-label="سلة الطلب"]');
  check("drawer «سلة الطلبات» opens cart", !!cartDialog2);

  check("zero page errors", errors.length === 0, errors[0] ?? "");
} catch (e) {
  check("HARNESS", false, e.message);
}
const failed = results.filter((r) => !r).length;
console.log(`\nCART SAFETY VERIFY: ${results.length - failed}/${results.length} passed`);
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
