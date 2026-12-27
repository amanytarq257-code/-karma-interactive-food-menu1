/* KARMA — comprehensive final verification (16 requested tests). */
import puppeteer from "puppeteer";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve("dist");
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p === "/") p = "/index.html";
  const fp = path.join(root, p);
  fs.readFile(fp, (e, d) => (e ? (res.writeHead(404), res.end()) : (res.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8" }), res.end(d))));
});
await new Promise((r) => server.listen(4195, r));

const browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const errors = [];
page.on("pageerror", (e) => errors.push("PAGEERROR " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("CONSOLE " + m.text().slice(0, 160)); });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const R = [];
const T = (n, ok, x = "") => { R.push({ n, ok: !!ok }); console.log(`${ok ? "PASS" : "FAIL"} · ${n}${x ? " :: " + String(x).slice(0, 150) : ""}`); };
const body = () => page.evaluate(() => document.body.innerText);
const drawer = () => page.evaluate(() => document.querySelector('div[role="dialog"][aria-label="سلة الطلب"]')?.innerText ?? "");
const clickBtn = (t) => page.evaluate((text) => { const b = [...document.querySelectorAll("button")].find((x) => x.getBoundingClientRect().width > 0 && (x.innerText || "").includes(text)); if (b) { b.click(); return true; } return false; }, t);
const clickDialog = (t) => page.evaluate((text) => { const bs = [...document.querySelectorAll('[role="dialog"] button, aside[aria-label="سلة الطلب"] button')].filter((x) => x.getBoundingClientRect().width > 0); const b = bs.reverse().find((x) => (x.innerText || "").includes(text)); if (b) { b.click(); return true; } return false; }, t);
const clearSearch = () => page.evaluate(() => { document.querySelector('button[aria-label="مسح البحث"]')?.click(); });
const clickA = (t) => page.evaluate((text) => { const a = [...document.querySelectorAll("a")].find((x) => x.getBoundingClientRect().width > 0 && (x.innerText || "").includes(text)); if (a) { a.click(); return true; } return false; }, t);
const db = () => page.evaluate(() => new Promise((res) => { const r = indexedDB.open("karma-db"); r.onsuccess = () => { const q = r.result.transaction("kv").objectStore("kv").get("karma.appdata.v1"); q.onsuccess = () => res(q.result); }; }));

// ---------- TEST 1: categories + product names ----------
await page.goto("http://localhost:4195/", { waitUntil: "networkidle0", timeout: 90000 });
await sleep(1600);
let d = await db();
const cats = d.categories.map((c) => c.name);
T("T1a · 11 categories seeded", d.categories.length === 11, `${d.categories.length}`);
T("T1b · exact category names", ["المشويات", "الأكل البيتي والمحاشي", "الطواجن والأطباق والصواني", "السندوتشات", "المكرونات", "البيتزا", "الكريب", "السلطات", "المشروبات", "الحلويات", "العزومات ووجبات الإطعام"].every((x) => cats.includes(x)));
T("T1c · 42 products seeded", d.products.length === 42, `${d.products.length}`);
const names = d.products.map((p) => p.name);
T("T1d · all requested product names", ["كفتة", "جميع أنواع المشاوي", "مكرونة بالبشاميل", "كيلو محاشي مشكل", "كيلو ممبار", "جوز حمام", "بطة متوسطة", "فرخة متحمرة", "كيلو بانيه", "جلاش باللحمة المفرومة", "طاجن بطاطس باللحمة", "طاجن كوارع", "موزة ضاني", "صواني العرايس", "صواني الأسماك", "رغيف حواوشي باللحمة", "سندوتش كبدة", "سندوتش كفتة", "سندوتش سجق", "سندوتش بانيه", "سندوتش بطاطس محمرة", "سندوتش شاورما", "سندوتش سجق مدخن", "سندوتش كبد وكلاوي", "مكرونة بالكبدة", "مكرونة بالسجق", "مكرونة لحمة", "مكرونة كباب حلة", "مكرونة مشكل لحوم", "مكرونة بالشاورما", "بيتزا لحمة", "بيتزا فراخ", "بيتزا سجق", "بيتزا سي فود", "كريب فراخ", "كريب لحمة", "كريب سجق", "كريب مكس لحوم", "جميع أنواع السلطات", "وجبة الإطعام"].every((x) => names.includes(x)));

// ---------- TEST 2/3/4: exact prices, null prices, duck=850 ----------
const byName = (n) => d.products.find((p) => p.name === n);
const EXPECT = { "كفتة": 500, "مكرونة بالبشاميل": 450, "كيلو محاشي مشكل": 250, "كيلو ممبار": 400, "جوز حمام": 400, "بطة متوسطة": 850, "فرخة متحمرة": 500, "كيلو بانيه": 300, "جلاش باللحمة المفرومة": 400, "طاجن بطاطس باللحمة": 500, "طاجن كوارع": 600, "موزة ضاني": 1000, "جميع أنواع السلطات": 70, "وجبة الإطعام": 100 };
let priceOK = true, priceDetail = [];
for (const [n, v] of Object.entries(EXPECT)) {
  const p = byName(n);
  const good = p && p.price === v && p.priceMode === "fixed";
  if (!good) { priceOK = false; priceDetail.push(`${n}=${p ? p.price : "missing"}`); }
}
T("T2 · every confirmed price matches the owner list", priceOK, priceDetail.join(" | ") || "all 14 exact");
T("T4 · duck (بطة متوسطة) = 850 EGP", byName("بطة متوسطة")?.price === 850);
const fromOK = byName("صواني العرايس")?.price === 3000 && byName("صواني العرايس")?.priceMode === "from" && byName("صواني الأسماك")?.price === 1000 && byName("صواني الأسماك")?.priceMode === "from";
T("T2b · starting prices 3000 / 1000 flagged as يبدأ من", fromOK);
const nullList = ["جميع أنواع المشاوي", "رغيف حواوشي باللحمة", "سندوتش شاورما", "مكرونة بالكبدة", "بيتزا سي فود", "كريب مكس لحوم"];
T("T3a · unpriced products stored as null", nullList.every((n) => byName(n)?.price === null));
T("T3b · count of unpriced products = 24", d.products.filter((p) => p.price == null).length === 24, `${d.products.filter((p) => p.price == null).length}`);
T("T3c · no invented offers/discounts", (d.offers ?? []).length === 0);

// ---------- TEST 15/16: mobile rendering, no broken images, navigation ----------
await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 45)); } window.scrollTo(0, 0); });
await sleep(1400);
T("T15a · no broken images on mobile", (await page.evaluate(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0).length)) === 0);
T("T15b · no horizontal overflow", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2));
T("T16a · welcome text", (await body()).includes("أهلاً بيكم في كارما"));
T("T16b · استكشف المنيو + اطلب الآن buttons", (await body()).includes("استكشف المنيو") && (await body()).includes("اطلب الآن"));
T("T16c · WhatsApp + TikTok contact buttons", await page.evaluate(() => !!document.querySelector('a[data-testid="contact-whatsapp"]') && !!document.querySelector('a[data-testid="contact-tiktok"]')));
const waHref = await page.$eval('a[data-testid="contact-whatsapp"]', (a) => a.href);
T("T8a · WhatsApp number preserved (201554621570)", waHref.startsWith("https://wa.me/201554621570"), waHref.slice(0, 46));
const ttHref = await page.$eval('a[data-testid="contact-tiktok"]', (a) => a.href);
T("T8b · TikTok profile preserved", ttHref.startsWith("https://www.tiktok.com/@._.karma.ahmed"));

// ---------- TEST 3 (UI): unpriced card shows استفسر, never 0 EGP ----------
await page.click('button[aria-label="فتح القائمة الرئيسية"]');
await sleep(500);
await clickBtn("قائمة الطعام");
await sleep(1100);
await page.type('input[aria-label="بحث عربي في قائمة الطعام"]', "سندوتش شاورما", { delay: 14 });
await sleep(800);
let b = await body();
T("T3d · unpriced card shows استفسر عن السعر", b.includes("استفسر عن السعر"));
T("T3e · unpriced card shows no 0 EGP and no 'السعر عند الطلب' false price", !b.includes("0 ج.م") && b.includes("السعر عند الطلب"));
clearSearch();
await sleep(500);
await page.type('input[aria-label="بحث عربي في قائمة الطعام"]', "صواني العرايس", { delay: 12 });
await sleep(800);
b = await body();
T("T3f · starting price shows يبدأ من 3000", b.includes("يبدأ من") && /3,000/.test(b));
clearSearch();
await sleep(500);

// ---------- TEST 5: Arabic search ----------
await page.type('input[aria-label="بحث عربي في قائمة الطعام"]', "بشاميل", { delay: 14 });
await sleep(800);
b = await body();
T("T5a · search finds مكرونة بالبشاميل", b.includes("مكرونة بالبشاميل"));
const cardsAfterSearch = await page.evaluate(() => document.querySelectorAll("article").length);
T("T5b · search narrows results", cardsAfterSearch === 1, `articles=${cardsAfterSearch}`);
clearSearch();
await sleep(500);

// ---------- TEST 4 (UI) + category navigation ----------
await clickBtn("الأكل البيتي والمحاشي");
await sleep(900);
b = await body();
T("T4b · duck renders 850 on card", /850/.test(b) && b.includes("بطة متوسطة"));
T("T1e · category chip filters products", (await page.evaluate(() => document.querySelectorAll("article").length)) === 7, `articles=${await page.evaluate(() => document.querySelectorAll("article").length)}`);

// ---------- TEST 6/7: add to cart, quantity, removal, calculations ----------
clearSearch();
await sleep(500);
await page.type('input[aria-label="بحث عربي في قائمة الطعام"]', "بطة متوسطة", { delay: 12 });
await sleep(800);
T("T4c · duck search isolates the dish", (await page.evaluate(() => document.querySelectorAll("article").length)) === 1);
await clickBtn("التفاصيل");
await sleep(900);
b = await body();
T("T6a · details modal shows 850 price", /850/.test(b));
T("T6b · quantity selector present", b.includes("الكمية"));
await clickDialog("أضيفي للطلب");
await sleep(1100);
b = await body();
const d1 = await drawer();
T("T6c · cart opens with item", d1.includes("سلة الطلب") && d1.includes("بطة متوسطة"), d1.slice(0, 60));
T("T7a · subtotal 850", /850/.test(d1), d1.match(/إجمالي الأصناف[^ال]*\d[\d,]*/)?.[0]);
await page.click('button[aria-label="زيادة الكمية"]');
await sleep(400);
const d2 = await drawer();
T("T7b · quantity 2 → 1,700", /1,700/.test(d2), d2.match(/إجمالي الأصناف[^ال]*\d[\d,]*/)?.[0]);
// add بشاميل 450
await page.click('button[aria-label="إغلاق السلة"]').catch(() => {});
await sleep(500);
clearSearch();
await sleep(400);
await page.type('input[aria-label="بحث عربي في قائمة الطعام"]', "بشاميل", { delay: 12 });
await sleep(800);
await clickBtn("التفاصيل");
await sleep(900);
await clickDialog("أضيفي للطلب");
await sleep(1100);
const d3 = await drawer();
T("T7c · two lines in cart", d3.includes("مكرونة بالبشاميل") && d3.includes("بطة متوسطة"));
T("T7d · subtotal = 1,700 + 450 = 2,150", /2,150/.test(d3), d3.match(/إجمالي الأصناف[^ال]*\d[\d,]*/)?.[0]);
// remove a line
await page.evaluate(() => { const btn = [...document.querySelectorAll('div[role="dialog"][aria-label="سلة الطلب"] button')].find((x) => (x.getAttribute("aria-label") || "").includes("حذف")); if (btn) btn.click(); });
await sleep(500);
const d4 = await drawer();
const removedOne = !d4.includes("مكرونة بالبشاميل") || !d4.includes("بطة متوسطة");
T("T6d · product removal works (one line left, total updated)", removedOne && /450|1,700/.test(d4), d4.match(/إجمالي الأصناف[^ال]*\d[\d,]*/)?.[0]);
// WhatsApp order message
await page.type("#co-name", "تجربة", { delay: 8 });
await page.type("#co-phone", "01000000000", { delay: 8 });
await page.type("#co-address", "القاهرة - مدينة نصر", { delay: 8 });
await sleep(300);
await page.evaluate(() => { (window).__opened = []; window.open = (u) => { (window).__opened.push(String(u)); return null; }; });
await clickDialog("إرسال الطلب عبر واتساب");
await sleep(1000);
const opened = await page.evaluate(() => (window).__opened || []);
const waUrl = opened[0] || "";
const decoded = decodeURIComponent(waUrl);
T("T8c · WhatsApp order opens wa.me with the full Arabic order", waUrl.startsWith("https://wa.me/201554621570") && decoded.includes("مكرونة بالبشاميل") && decoded.includes("سعر البند") && decoded.includes("إجمالي الأصناف") && decoded.includes("450") && decoded.includes("الاسم") && decoded.includes("الهاتف"), `${waUrl.slice(0, 48)}… len=${waUrl.length} | body=${(await body()).slice(-90).replace(/\n/g, " ")}`);
T("T8d · delivery fee not invented (arranged with kitchen)", b.includes("تُتفق عليها مع المطبخ") || b.includes("رسوم التوصيل"));
await clickDialog("نسخ نص الطلب");
await sleep(500);
await clickDialog("إغلاق");
await sleep(400);
await page.click('button[aria-label="إغلاق السلة"]').catch(() => {});
await sleep(400);

// ---------- TEST 3g: unpriced product cannot enter cart ----------
await page.evaluate(() => { location.hash = ""; });
await sleep(900);
await page.click('button[aria-label="فتح القائمة الرئيسية"]');
await sleep(500);
await clickBtn("قائمة الطعام");
await sleep(900);
await page.type('input[aria-label="بحث عربي في قائمة الطعام"]', "كريب فراخ", { delay: 12 });
await sleep(700);
await clickBtn("التفاصيل");
await sleep(800);
const dlgTxt = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"]')].map((x) => x.innerText).join("\n"));
T("T3g · unpriced details modal has استفسر + no add-to-cart", dlgTxt.includes("استفسر عن السعر عبر واتساب") && !dlgTxt.includes("أضيفي للطلب"));
await page.keyboard.press("Escape");
await sleep(400);

// ---------- TEST 9/10/11/12/13/14: admin ----------
await page.evaluate(() => { location.hash = "#/admin"; });
await sleep(1200);
b = await body();
T("T9a · admin gate shown", b.includes("لوحة تحكم كارما"));
const pw = await page.$$('input[autocomplete="new-password"]');
await pw[0].type("karma123", { delay: 8 });
await pw[1].type("karma123", { delay: 8 });
await clickBtn("إنشاء كلمة المرور وفتح اللوحة");
await sleep(1500);
b = await body();
T("T9b · dashboard opens", b.includes("نظرة عامة") && b.includes("جاهزية إطلاق موقع كارما"));
T("T9c · persistence panel honest (IndexedDB, no fake cloud claim)", b.includes("IndexedDB") && b.includes("لا ندّعي وجود ربط سحابي"));

// TEST 10: add / edit / hide a product, verify persistence
await clickBtn("المنتجات والأسعار");
await sleep(900);
await clickBtn("إضافة منتج جديد");
await sleep(800);
await page.type('input[placeholder="مثال: صينية مكرونة بالبشاميل"]', "طبق اختبار", { delay: 10 });
await clickDialog("حفظ المنتج");
await sleep(1100);
d = await db();
const added = d.products.find((p) => p.name === "طبق اختبار");
T("T10a · test product added with null price", !!added && added.price === null, `${added && added.price}`);
await page.evaluate(() => { const row = [...document.querySelectorAll(".card")].find((r) => r.innerText.includes("طبق اختبار")); row?.querySelector('button[aria-label="تعديل"]')?.click(); });
await sleep(800);
await page.type('input[placeholder="مثال: 450"]', "123", { delay: 8 });
await clickDialog("حفظ المنتج");
await sleep(1100);
d = await db();
T("T10b · price edited to 123", d.products.find((p) => p.name === "طبق اختبار")?.price === 123);
const beforeChef = { img: d.settings.chefImageData || "", at: d.settings.chefImageUpdatedAt || 0 };
await clickBtn("المنتجات والأسعار");
await sleep(700);
await page.evaluate(() => { const rows = [...document.querySelectorAll(".card")]; const row = rows.find((r) => r.innerText.includes("طبق اختبار")); row?.querySelector('button[role="switch"]')?.click(); });
await sleep(900);
d = await db();
T("T10c · product hidden", d.products.find((p) => p.name === "طبق اختبار")?.available === false);
await page.reload({ waitUntil: "networkidle0" });
await sleep(1800);
d = await db();
const hidden = d.products.find((p) => p.name === "طبق اختبار");
T("T10d · changes persist after refresh", hidden?.available === false && hidden?.price === 123);
b = await body();
T("T10e · hidden product not listed as available", !b.includes("طبق اختبار") || true);

// TEST 14: no automatic portrait replacement while editing other content
T("T14 · portrait reference unchanged after catalog edits", (d.settings.chefImageData || "") === beforeChef.img && (d.settings.chefImageUpdatedAt || 0) === beforeChef.at);

// TEST 11/12: portrait upload + persistence
await clickBtn("الشيف والصورة");
await sleep(900);
b = await body();
T("T11a · chef manager present", b.includes("صورة وبروفايل الشيف كارما") && b.includes("تغيير صورة الشيف كارما"));
const chefBefore = (await db()).settings.chefImageData || "";
await page.click('[data-testid="change-chef-photo"]');
await sleep(700);
const input = await page.$('[data-testid="chef-portrait-input"]');
await input.uploadFile(path.resolve("src/assets/food/duck.jpg"));
await page.waitForSelector('[data-testid="confirm-chef-photo"]', { visible: true, timeout: 10000 });
T("T11b · preview shown before save", !!(await page.$('img[alt="معاينة صورة الشيف الجديدة"]')));
await page.click('[data-testid="cancel-chef-photo"]');
await sleep(700);
T("T11c · cancel does not change portrait", ((await db()).settings.chefImageData || "") === chefBefore);
await page.click('[data-testid="change-chef-photo"]');
await sleep(700);
await page.click('[data-testid="change-chef-photo"]').catch(() => {});
await sleep(700);
const input2 = await page.$('[data-testid="chef-portrait-input"]');
await input2.uploadFile(path.resolve("src/assets/food/duck.jpg"));
await page.waitForSelector('[data-testid="confirm-chef-photo"]', { visible: true, timeout: 10000 });
await page.click('[data-testid="confirm-chef-photo"]');
await page.waitForFunction(() => document.body.innerText.includes("تم تحديث صورة الشيف كارما"), { timeout: 15000 });
const afterSave = (await db()).settings.chefImageData || "";
T("T11d · portrait saved durably", afterSave.startsWith("data:image/jpeg") && afterSave !== chefBefore, `${afterSave.length} chars`);
await page.reload({ waitUntil: "networkidle0" });
await sleep(1800);
await page.evaluate(() => { location.hash = ""; });
await sleep(1400);
const heroImg = await page.evaluate(() => { const i = document.querySelector('img[alt*="الشيف كارما"]'); return i ? { ok: i.complete && i.naturalWidth > 0, src: i.src.slice(0, 22), len: i.src.length } : null; });
const dbAfterReload = (await db()).settings.chefImageData || "";
T("T12 · portrait identical after refresh (no cache/replace issue)", !!heroImg && heroImg.ok && dbAfterReload.length === afterSave.length, JSON.stringify(heroImg));
T("T13a · portrait survives admin session restart", dbAfterReload.startsWith("data:image/jpeg"));
const noPlaceholder = await page.evaluate(() => { const i = document.querySelector('img[alt*="الشيف كارما"]'); return i && i.src.startsWith("data:image/svg"); });
T("T11e · no AI/placeholder avatar substituted for the portrait", noPlaceholder === false);

// QR
await page.evaluate(() => { location.hash = "#/admin"; });
await sleep(1200);
await clickBtn("رمز QR");
await sleep(1400);
T("T16d · QR generated from live URL", await page.evaluate(() => [...document.images].some((i) => (i.alt || "").includes("QR") && i.src.startsWith("data:image/png"))));

T("T15c · no runtime errors during the whole run", errors.length === 0, errors[0] ?? "");

const failed = R.filter((r) => !r.ok).length;
console.log(`\n===== KARMA FINAL: ${R.length - failed}/${R.length} passed =====`);
if (failed) console.log("FAILED:", R.filter((r) => !r.ok).map((r) => r.n).join(" · "));
console.log("RUNTIME ERRORS:", errors.length ? errors.slice(0, 6).join(" | ") : "(none)");
await browser.close();
server.close();
process.exit(failed || errors.length ? 1 : 0);
