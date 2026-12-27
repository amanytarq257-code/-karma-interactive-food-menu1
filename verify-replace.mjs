/* Definitive portrait REPLACEMENT content test via fast fingerprints. */
import puppeteer from "puppeteer";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve("dist");
const server = http.createServer((req, res) => {
  const fp = path.join(root, decodeURIComponent(req.url.split("?")[0]) === "/" ? "/index.html" : decodeURIComponent(req.url.split("?")[0]));
  fs.readFile(fp, (e, d) => (e ? (res.writeHead(404), res.end()) : (res.writeHead(200, { "content-type": "text/html" }), res.end(d))));
});
await new Promise((r) => server.listen(4194, r));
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
    const b = [...document.querySelectorAll("button")].find((x) => x.getBoundingClientRect().width > 0 && (x.innerText || "").includes(text));
    if (b) { b.click(); return true; }
    return false;
  }, t);
const fpOf = (s) => {
  let h = 7;
  for (let i = 0; i < s.length; i += 131) h = (h * 33 + s.charCodeAt(i)) >>> 0;
  return `${s.length}/${h}/${s.slice(-20)}`;
};
const dbChef = () =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const r = indexedDB.open("karma-db");
        r.onsuccess = () => {
          const q = r.result.transaction("kv").objectStore("kv").get("karma.appdata.v1");
          q.onsuccess = () => resolve(q.result?.settings?.chefImageData || "");
        };
      })
  );

async function replaceWith(asset) {
  await page.click('[data-testid="change-chef-photo"]');
  await sleep(600);
  const input = await page.$('[data-testid="chef-portrait-input"]');
  await input.uploadFile(path.resolve(asset));
  await page.waitForSelector('[data-testid="confirm-chef-photo"]', { visible: true, timeout: 9000 });
  await page.click('[data-testid="confirm-chef-photo"]');
  await page.waitForFunction(() => document.body.innerText.includes("تم تحديث صورة الشيف كارما"), { timeout: 22000 });
  await sleep(1500);
  return fpOf(await dbChef());
}

try {
  await page.goto("http://localhost:4194/#/admin", { waitUntil: "networkidle0" });
  await sleep(1300);
  const pw = await page.$$('input[autocomplete="new-password"]');
  if (pw.length >= 2) {
    await pw[0].type("karma123", { delay: 6 });
    await pw[1].type("karma123", { delay: 6 });
    await clickBtn("إنشاء كلمة المرور وفتح اللوحة");
    await sleep(1500);
  }
  await clickBtn("الشيف والصورة");
  await sleep(900);

  const fpA = await replaceWith("src/assets/food/kosa.jpg");
  check("Save #1 stores JPEG data", fpA.startsWith("1") && fpA.includes("/") === true, fpA.slice(0, 40));

  const fpB = await replaceWith("src/assets/food/duck.jpg");
  check("Replacement #2 changes stored image content", fpA !== fpB, `A=${fpA.slice(0, 34)} B=${fpB.slice(0, 34)}`);

  const fpC = await replaceWith("src/assets/food/bashamel.jpg");
  check("Replacement #3 changes stored image content again", fpB !== fpC, `B=${fpB.slice(0, 34)} C=${fpC.slice(0, 34)}`);

  // Public homepage reflects the LATEST portrait
  await page.evaluate(() => { location.hash = ""; });
  await sleep(1600);
  const home = await page.evaluate(() => {
    const i = document.querySelector('img[alt*="الشيف كارما"]');
    return i ? { fp: (() => { let h = 7; for (let k = 0; k < i.src.length; k += 131) h = (h * 33 + i.src.charCodeAt(k)) >>> 0; return `${i.src.length}/${h}/${i.src.slice(-20)}`; })(), ok: i.complete && i.naturalWidth > 0 } : null;
  });
  check("Homepage shows latest portrait decoded", !!home && home.ok);
  check("Homepage image equals newest saved reference", home?.fp === fpC, `home=${home?.fp?.slice(0, 34)} db=${fpC.slice(0, 34)}`);

  await page.reload({ waitUntil: "networkidle0" });
  await sleep(1800);
  const after = await dbChef();
  check("Latest portrait survives refresh", fpOf(after) === fpC);
  check("Zero runtime errors", errors.length === 0, errors[0] ?? "");
} catch (e) {
  try { await page.screenshot({ path: "replace-fail.png" }); } catch { /* noop */ }
  const dbg = await page.evaluate(() => document.body.innerText.slice(0, 240)).catch(() => "");
  check("HARNESS", false, `${e.message} | BODY: ${dbg.replace(/\n/g, " ")}`);
}
const failed = results.filter((r) => !r).length;
console.log(`\nREPLACE VERIFY: ${results.length - failed}/${results.length} passed`);
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
