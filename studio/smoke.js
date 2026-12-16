import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
const base = "http://127.0.0.1:4390";
const server = spawn(process.execPath, ["local.js"], {
  env: { ...process.env, STUDIO_TEST: "1", STUDIO_KEY: "testing" },
  stdio: ["ignore", "pipe", "inherit"],
});
process.on("exit", () => server.kill());
await once(server.stdout, "data");
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1024, height: 780 },
  });
  page.setDefaultTimeout(5500);
  page.on("pageerror", (e) => console.log(e.message));
  page.on("dialog", (d) => d.accept());
  page.on("response", async (r) => {
    if (r.status() >= 400) console.log(r.url(), await r.text());
  });
  const click = (t) => page.getByText(t, { exact: true }).first().click();
  await page.goto(base);
  await page.locator("[name=key]").fill("testing");
  await click("进入写作台");
  await page.waitForSelector(".entry");
  await page.screenshot({ path: "/private/tmp/shelf.png" });
  await click("新建文章");
  const title = "写作测试 " + Date.now();
  await page.locator(".title").fill(title);
  await page.locator("select").first().selectOption("diary");
  await page.locator(".prose").fill("这篇文章只在本地。");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.locator("[title=加粗]").click();
  await page.keyboard.insertText("加粗的文字");
  await page
    .locator("input[type=file]")
    .setInputFiles("../public/image/avatar.jpg");
  await page.waitForSelector(".prose img");
  await page.waitForTimeout(1400);
  console.log(await page.locator(".bar").innerText());
  await page.screenshot({ path: "/private/tmp/desk.png" });
  await click("预览");
  await click("写作台");
  await click(title);
  await page.waitForSelector(".prose img");
  assert.equal(await page.locator(".prose strong").innerText(), "加粗的文字");
  await click("本地发布");
  const url = await page
    .getByText("查看文章 ↗")
    .evaluate((el) => el.href, null, { timeout: 20000 });
  console.log(url);
  await page.goto(url);
  assert.equal(await page.locator("h1").innerText(), title);
  assert(
    await page.locator("article img").evaluate((el) => el.naturalWidth > 0),
  );
  await page.goto(base);
  await page.setViewportSize({ width: 375, height: 780 });
  await page.waitForSelector(".entry");
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await click("2026-06-02");
  await page.waitForSelector(".prose img");
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await page.locator(".prose").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("追加一句测试");
  await click("写作台");
  await click("2026-06-02");
  await page.waitForSelector(".prose img");
  assert((await page.locator(".prose").innerText()).includes("追加一句测试"));
  await click("写作台");
  await page.locator(".filters").getByText("Belongings").click();
  await click("between the lines");
  assert.equal(await page.locator(".blocks section").count(), 5);
  await click("预览");
  assert.equal(await page.locator(".lyric").count(), 5);
  await click("写作台");
  await click("nownownow");
  assert.equal(await page.locator(".blocks section").count(), 6);
  await click("写作台");
  await click("新建物品");
  const itemTitle = "物品测试 " + Date.now();
  await page.locator(".title").fill(itemTitle);
  await page.getByPlaceholder("副标题（可选）").fill("副标题测试");
  await page.getByLabel("上传封面").setInputFiles("../public/image/avatar.jpg");
  await page.waitForSelector(".coverInput img");
  await page.locator(".prose").fill("物品正文");
  await click("本地发布");
  const posted = async () =>
    page
      .getByText("查看文章 ↗")
      .evaluate((el) => el.href, null, { timeout: 20000 });
  const itemUrl = await posted();
  assert(itemUrl.includes("/belongings/"));
  await page.goto(itemUrl);
  assert.equal(await page.locator(".post-subtitle").innerText(), "副标题测试");
  await page.goto("http://127.0.0.1:4391/belongings/");
  assert(
    await page
      .locator(".media-cover-card")
      .filter({ hasText: itemTitle })
      .locator("img")
      .evaluate((el) => el.naturalWidth > 0),
  );
  await page.goto(base);
  await click("2026 List");
  await page.waitForSelector(".blocks");
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  const movie = page.locator(".blocks section").first();
  const first = await movie.locator('[aria-label="条目"]').first().inputValue();
  await movie.getByTitle("下移").nth(1).click();
  assert.equal(
    await movie.locator('[aria-label="条目"]').nth(1).inputValue(),
    first,
  );
  await movie.getByTitle("上移").nth(2).click();
  const music = page.locator(".blocks section").last();
  await music.getByText("添加条目").click();
  const track = "测试音乐 " + Date.now();
  await music.locator('[aria-label="条目"]').last().fill(track);
  await music.locator("[type=checkbox]").last().check();
  await click("写作台");
  await click("2026 List");
  await click("预览");
  assert.equal(await page.locator("del").last().innerText(), track);
  await click("本地发布");
  const annual = await posted();
  assert(annual.endsWith("/2026-list/"));
  await page.goto(annual);
  assert.equal(await page.locator("del").last().innerText(), track);
  assert.equal(await page.locator(".list-page h2").count(), 4);
  assert((await page.locator(".list-page").innerText()).includes("东京八平米"));
  console.log("OK");
} finally {
  await browser.close();
  server.kill();
}
