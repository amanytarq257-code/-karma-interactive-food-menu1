/* KARMA smoke v3 — corrected selectors, focuses on critical flows + photo persistence. */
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
await new Promise((r) => server.listen(4190, r));

const browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));
const results = [];
const check = (n, c, x = "") => { results.push(!!c); console.log(`${c ? "PASS" : "FAIL"} - ${n}${x ? " :: " + x : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bodyText = () => page.evaluate(() => document.body.innerText);
const clickBtn = (label) =>
  page.evaluate((text) => {
    const b = [...document.querySelectorAll("button")].find((x) => {
      const r = x.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && (x.innerText || "").includes(text);
    });
    if (b) { b.click(); return true; }
    return false;
  }, label);
const dbState = () =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const r = indexedDB.open("karma-db");
        r.onsuccess = () => {
          const q = r.result.transaction("kv").objectStore("kv").get("karma.appdata.v1");
          q.onsuccess = () =>
            resolve({
              hash: !!q.result?.settings?.adminPasswordHash,
              products: q.result?.products?.length,
              chef: (q.result?.settings?.chefImageData || "").slice(0, 22),
              wa: q.result?.settings?.whatsappNumber,
            });
          q.onerror = () => resolve({ err: 1 });
        };
      })
  );

try {
  await page.goto("http://localhost:4190/", { waitUntil: "networkidle0", timeout: 90000 });
  await sleep(1300);
  let body = await bodyText();
  check("hero Arabic identity", body.includes("كارما") && body.includes("أكل بيتي بطعم زمان") && body.includes("من مطبخنا لحد باب بيتك") && body.includes("الشيف كارما"));
  check("requested menu content", ["صواني الفرن", "المحاشي", "اللحوم والفراخ", "العزومات والولائم", "مكرونة بالبشاميل", "رقاق باللحمة", "جلاش باللحمة", "محشي كرنب", "ورق عنب", "محشي كوسة", "محشي باذنجان", "محشي فلفل", "تشكيلة محاشي", "بط بلدي", "حمام محشي", "فراخ مشوية", "فراخ محمرة"].every((x) => body.includes(x)));
  check("home interactive sections", ["نفسك في إيه النهارده؟", "اختاري لي", "عزومتك علينا", "العروض"].every((x) => body.includes(x)));

  await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 50)); } window.scrollTo(0, 0); });
  await sleep(1500);
  check("no broken images", (await page.evaluate(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0).length)) === 0);

  // Drawer contains every required nav destination incl. exact تواصل معنا
  await page.click('button[aria-label="فتح القائمة الرئيسية"]');
  await sleep(600);
  body = await bodyText();
  check("drawer nav has all destinations", ["الصفحة الرئيسية", "قائمة الطعام", "مختارات كارما", "الأقسام", "نفسك في إيه النهارده؟", "اختاري لي", "العروض", "تواصل معنا"].every((x) => body.includes(x)));
  check("drawer opens menu", await clickBtn("قائمة الطعام"));
  await sleep(1000);
  check("menu search mounted", !!(await page.$('input[aria-label="بحث عربي في قائمة الطعام"]')));

  await page.type('input[aria-label="بحث عربي في قائمة الطعام"]', "محشي كوسة", { delay: 12 });
  await sleep(700);
  check("Arabic search returns result", (await page.evaluate(() => document.querySelectorAll("article").length)) >= 1);
  await clickBtn("مسح");
  await sleep(400);

  await clickBtn("العزومات والولائم");
  await sleep(800);
  check("feast filter = 4 dishes", (await page.evaluate(() => document.querySelectorAll("article").length)) === 4);

  await clickBtn("التفاصيل");
  await sleep(800);
  body = await bodyText();
  check("product customization modal", body.includes("الإجمالي") && body.includes("اختياري"));
  await clickBtn("أضيفي للطلب");
  await sleep(900);
  body = await bodyText();
  check("cart line + total", body.includes("سلة الطلب") && body.includes("بط بلدي") && /الإجمالي النهائي/.test(body));

  await page.type("#co-name", "أحمد", { delay: 8 });
  await page.type("#co-phone", "01000000000", { delay: 8 });
  await page.type("#co-address", "القاهرة مدينة نصر", { delay: 8 });
  await sleep(200);
  await clickBtn("إرسال الطلب عبر واتساب");
  await sleep(800);
  body = await bodyText();
  check("WhatsApp message + honest missing-number state", body.includes("عايز أطلب من المنيو") && body.includes("رقم واتساب كارما غير مضاف بعد"));
  await clickBtn("إغلاق");
  await sleep(300);
  await page.click('button[aria-label="إغلاق السلة"]').catch(() => {});
  await sleep(300);

  // Banquet via drawer
  await page.click('button[aria-label="فتح القائمة الرئيسية"]');
  await sleep(500);
  await clickBtn("عزومتك علينا");
  await sleep(1100);
  body = await bodyText();
  check("banquet planner works", body.includes("حدّدي عدد الضيوف") && body.includes("الإجمالي التقديري") && body.includes("السفرة المقترحة"));

  // Pick for me via bottom center button
  await page.click('button[aria-label="اختاري لي"]').catch(() => {});
  await sleep(2300);
  check("pick-for-me result", (await bodyText()).includes("اختيار كارما ليكِ"));
  await page.keyboard.press("Escape");
  await sleep(400);

  // Admin first-run setup + persistence
  await page.evaluate(() => { location.hash = "#/admin"; });
  await sleep(1100);
  body = await bodyText();
  check("admin first-run gate", body.includes("لوحة تحكم كارما") && body.includes("إنشاء كلمة المرور"));
  const pw = await page.$$('input[autocomplete="new-password"]');
  await pw[0].type("karma123", { delay: 10 });
  await pw[1].type("karma123", { delay: 10 });
  await clickBtn("إنشاء كلمة المرور وفتح اللوحة");
  await sleep(1400);
  body = await bodyText();
  check("admin dashboard", body.includes("نظرة عامة") && body.includes("IndexedDB") && body.includes("مراجعة أسعار"));
  const s1 = await dbState();
  check("IndexedDB has hash + 19 products", s1.hash && s1.products === 19, JSON.stringify(s1));

  // Upload chef photo through the real gallery input
  await clickBtn("الشيف والصورة");
  await sleep(800);
  const fileInput = await page.$('input[type=file][accept="image/*"]');
  check("gallery file input", !!fileInput);
  await fileInput.uploadFile(path.resolve("src/assets/food/kosa.jpg"));
  await sleep(2300);
  const s2 = await dbState();
  check("photo saved durably in IndexedDB", s2.chef.startsWith("data:image/jpeg"), s2.chef);

  // QR tab
  await clickBtn("رمز QR");
  await sleep(1400);
  check("live QR PNG", await page.evaluate(() => [...document.images].some((i) => (i.alt || "").includes("QR") && i.src.startsWith("data:image/png"))));

  // Reload -> restored
  await page.reload({ waitUntil: "networkidle0" });
  await sleep(1700);
  check("admin persists across reload", (await bodyText()).includes("نظرة عامة"));
  await clickBtn("الشيف والصورة");
  await sleep(1000);
  check("uploaded photo restored in admin", await page.evaluate(() => [...document.images].some((i) => i.src.startsWith("data:image/jpeg"))));
  await page.evaluate(() => { location.hash = ""; });
  await sleep(1300);
  check("homepage shows saved chef photo", (await page.evaluate(() => document.querySelector('img[alt*="الشيف كارما"]')?.src.startsWith("data:image/jpeg"))) === true);
} catch (e) {
  check("HARNESS", false, e.message);
  pageErrors.push("HARNESS: " + e.message);
}

console.log("\nPAGE ERRORS:", pageErrors.length ? "\n" + pageErrors.slice(0, 5).join("\n") : "(none)");
const failed = results.filter((r) => !r).length;
await browser.close();
server.close();
console.log(`\nSMOKE V3: ${results.length - failed}/${results.length} passed; pageErrors=${pageErrors.length}`);
process.exit(failed || pageErrors.length ? 1 : 0);
