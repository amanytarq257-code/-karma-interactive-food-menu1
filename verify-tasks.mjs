/* KARMA — Task verification: official WhatsApp/TikTok contacts + portrait replacement flow. */
import puppeteer from "puppeteer";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve("dist");
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p === "/") p = "/index.html";
  const fp = path.join(root, p);
  fs.readFile(fp, (e, d) => {
    if (e) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8" });
    res.end(d);
  });
});
await new Promise((r) => server.listen(4193, r));

const browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (n, c, x = "") => { results.push(!!c); console.log(`${c ? "PASS" : "FAIL"} - ${n}${x ? " :: " + String(x).slice(0, 140) : ""}`); };
const clickBtn = (t) =>
  page.evaluate((text) => {
    const b = [...document.querySelectorAll("button")].find((x) => {
      const r = x.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && (x.innerText || "").includes(text);
    });
    if (b) { b.click(); return true; }
    return false;
  }, t);
const chefFromDb = () =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const r = indexedDB.open("karma-db");
        r.onsuccess = () => {
          const q = r.result.transaction("kv").objectStore("kv").get("karma.appdata.v1");
          q.onsuccess = () =>
            resolve({
              len: (q.result?.settings?.chefImageData || "").length,
              head: (q.result?.settings?.chefImageData || "").slice(0, 22),
              at: q.result?.settings?.chefImageUpdatedAt || 0,
              wa: q.result?.settings?.whatsappNumber || "",
            });
        };
      })
  );

try {
  await page.goto("http://localhost:4193/", { waitUntil: "networkidle0", timeout: 90000 });
  await sleep(1400);

  // ---- TASK 1: contact buttons on homepage ----
  const waHref = await page.$eval('a[data-testid="contact-whatsapp"]', (a) => a.href).catch(() => "");
  const expectedMsg = encodeURIComponent("السلام عليكم يا شيف كارما، حابة أستفسر عن الأكل والطلبات.");
  check("WhatsApp anchor uses exact owner number", waHref.startsWith("https://wa.me/201554621570"), waHref.slice(0, 60));
  check("WhatsApp pre-filled Arabic message encoded", waHref.includes(expectedMsg));
  check("WhatsApp exact Arabic label on homepage", await page.evaluate(() => document.body.innerText.includes("تواصلي مع الشيف كارما على واتساب")));
  const ttHref = await page.$eval('a[data-testid="contact-tiktok"]', (a) => a.href).catch(() => "");
  check("TikTok anchor uses exact profile URL", ttHref.startsWith("https://www.tiktok.com/@._.karma.ahmed"), ttHref.slice(0, 70));
  check("TikTok Arabic label", await page.evaluate(() => document.body.innerText.includes("تابعونا على تيك توك")));

  const waCount = await page.$$eval('a[data-testid="contact-whatsapp"]', (els) => els.length);
  const ttCount = await page.$$eval('a[data-testid="contact-tiktok"]', (els) => els.length);
  check("Both contacts appear in homepage AND footer", waCount >= 2 && ttCount >= 2, `wa=${waCount} tt=${ttCount}`);

  // The contact action is a real anchor -> works on Android/desktop without JS handlers
  const waAnchor = await page
    .$eval('a[data-testid="contact-whatsapp"]', (a) => ({ target: a.target, rel: a.rel }))
    .catch(() => null);
  check(
    "WhatsApp anchor opens safely (target=_blank, noopener)",
    !!waAnchor && waAnchor.target === "_blank" && /noopener/.test(waAnchor.rel),
    JSON.stringify(waAnchor)
  );

  // ---- TASK 2: admin portrait replacement manager ----
  await page.goto("http://localhost:4193/#/admin", { waitUntil: "networkidle0" });
  await sleep(1300);
  const pw = await page.$$('input[autocomplete="new-password"]');
  if (pw.length >= 2) {
    await pw[0].type("karma123", { delay: 8 });
    await pw[1].type("karma123", { delay: 8 });
    await clickBtn("إنشاء كلمة المرور وفتح اللوحة");
    await sleep(1500);
  }
  await clickBtn("الشيف والصورة");
  await sleep(900);
  check("Manager entry labelled تغيير صورة الشيف كارما", !!(await page.$('[data-testid="change-chef-photo"]')));

  // Open manager, choose first photo, preview, then CANCEL -> nothing saved
  await page.click('[data-testid="change-chef-photo"]');
  await sleep(600);
  const input = await page.$('[data-testid="chef-portrait-input"]');
  check("Gallery file input exists", !!input);
  await input.uploadFile(path.resolve("src/assets/food/kosa.jpg"));
  await page.waitForSelector('[data-testid="confirm-chef-photo"]', { visible: true, timeout: 9000 });
  check("Preview before save appears", !!(await page.$('img[alt="معاينة صورة الشيف الجديدة"]')));
  await page.click('[data-testid="cancel-chef-photo"]');
  await sleep(700);
  const before = await chefFromDb();
  check("Cancel does not persist a photo", before.len === 0, `len=${before.len}`);

  // Re-open and SAVE first portrait
  await page.click('[data-testid="change-chef-photo"]');
  await sleep(600);
  const input2 = await page.$('[data-testid="chef-portrait-input"]');
  await input2.uploadFile(path.resolve("src/assets/food/kosa.jpg"));
  await page.waitForSelector('[data-testid="confirm-chef-photo"]', { visible: true, timeout: 9000 });
  await page.click('[data-testid="confirm-chef-photo"]');
  await page.waitForFunction(() => document.body.innerText.includes("تم تحديث صورة الشيف كارما"), { timeout: 12000 });
  const first = await chefFromDb();
  check("First portrait saved durably (JPEG + timestamp)", first.head === "data:image/jpeg;base64," && first.at > 0, JSON.stringify(first));

  // REPLACE with a second, different photo
  await sleep(1500); // let success modal auto-close
  await page.click('[data-testid="change-chef-photo"]');
  await sleep(700);
  const input3 = await page.$('[data-testid="chef-portrait-input"]');
  await input3.uploadFile(path.resolve("src/assets/food/duck.jpg"));
  await page.waitForSelector('[data-testid="confirm-chef-photo"]', { visible: true, timeout: 9000 });
  await page.click('[data-testid="confirm-chef-photo"]');
  await sleep(2800);
  const second = await chefFromDb();
  check("Replacement overwrites previous portrait", second.head === "data:image/jpeg;base64," && second.len !== first.len, `len1=${first.len} len2=${second.len}`);

  // Public homepage shows the NEW portrait and it decodes
  await page.evaluate(() => { location.hash = ""; });
  await sleep(1500);
  const heroImg = await page.evaluate(() => {
    const i = document.querySelector('img[alt*="الشيف كارما"]');
    return i ? { head: i.src.slice(0, 22), len: i.src.length, ok: i.complete && i.naturalWidth > 0 } : null;
  });
  check("Homepage displays saved portrait", !!heroImg && heroImg.head === "data:image/jpeg;base64," && heroImg.ok, JSON.stringify(heroImg && { head: heroImg.head, len: heroImg.len, ok: heroImg.ok }));
  check("Homepage portrait matches latest saved reference", !!heroImg && heroImg.len === second.len, `dom=${heroImg && heroImg.len} db=${second.len}`);

  // Refresh -> still there
  await page.reload({ waitUntil: "networkidle0" });
  await sleep(1800);
  const afterReload = await page.evaluate(() => {
    const i = document.querySelector('img[alt*="الشيف كارما"]');
    return i ? { len: i.src.length, ok: i.complete && i.naturalWidth > 0 } : null;
  });
  const dbReload = await chefFromDb();
  check("Portrait remains after refresh", !!afterReload && afterReload.ok && afterReload.len === dbReload.len, `dom=${afterReload && afterReload.len} db=${dbReload.len}`);
  check("Owner WhatsApp persisted in settings", (await chefFromDb()).wa === "201554621570");

  check("Zero runtime page errors", errors.length === 0, errors[0] ?? "");
} catch (e) {
  check("HARNESS", false, e.message);
  errors.push("HARNESS: " + e.message);
}

const failed = results.filter((r) => !r).length;
console.log("\nPAGE_ERRORS:", errors.length ? errors.slice(0, 4).join(" | ") : "(none)");
await browser.close();
server.close();
console.log(`\nTASK VERIFY: ${results.length - failed}/${results.length} passed`);
process.exit(failed || errors.length ? 1 : 0);
