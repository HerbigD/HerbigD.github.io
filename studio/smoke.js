import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
const base = "http://127.0.0.1:4490";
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
  await click("#22");
  const body = page.locator(".write .prose");
  await body.waitFor();
  assert.equal(await body.getAttribute("contenteditable"), "true");
  console.log("lyric", await body.locator(".lyric").count());
  assert.equal(await body.locator(".lyric").count(), 1);
  await body.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("批量测试结尾");
  await click("加入待发布");
  await click("待发布 (1)");
  await click("退回草稿箱");
  await click("#22");
  assert.equal(await body.locator(".lyric").count(), 1);
  assert((await body.innerText()).includes("批量测试结尾"));
  await click("加入待发布");
  for (const name of ["一起发布", "留到下次"]) {
    await click("新建文章");
    await page.locator(".title").fill(name);
    await body.fill("批量测试");
    await click("加入待发布");
  }
  await click("待发布 (3)");
  await page
    .locator("article")
    .filter({ hasText: "留到下次" })
    .locator("input")
    .uncheck();
  await page
    .locator("article")
    .filter({ hasText: "#22" })
    .getByText("预览")
    .click();
  await page.waitForSelector(".preview .lyric");
  await click("返回待发布");
  await page.locator("summary").first().click();
  await page.waitForSelector(".changes .add");
  await click("本地发布 2 项");
  await page
    .getByText("待发布 (1)", { exact: true })
    .waitFor({ timeout: 20000 });
  await click("发布记录");
  assert.equal(
    await page
      .locator(".record")
      .first()
      .waitFor()
      .then(() => page.locator(".record").count()),
    2,
  );
  await click("写作台");
  await click("留到下次");
  await click("删除草稿");
  await page.waitForSelector(".entry");
  const rendered = await (
    await page.request.get("http://127.0.0.1:4491/diary/diary_26/")
  ).text();
  assert(
    rendered.includes("批量测试结尾") &&
      rendered.includes('class="lyric"') &&
      rendered.includes("Moonage Daydream") &&
      rendered.includes("测试结果"),
  );
  console.log("batch OK");
  // Only modify the throwaway articles in the test copy.
  await click("一起发布");
  const section = page.getByLabel("栏目", { exact: true });
  assert.equal(await section.inputValue(), "thoughts");
  await section.selectOption("diary");
  await page.getByLabel("分类", { exact: true }).selectOption("tennis");
  const urls = (await page.locator(".managePost span").innerText()).match(
    /\/(?:thoughts|diary)\/[^/]+\//g,
  );
  const request = (path) => page.request.get("http://127.0.0.1:4491" + path);
  assert.equal((await request(urls[0])).status(), 200);
  await click("加入待发布");
  await click("待发布 (1)");
  await click("本地发布 1 项");
  await page.getByText("待发布 (0)").waitFor({ timeout: 20000 });
  assert.equal((await request(urls[0])).status(), 404);
  assert((await (await request(urls[1])).text()).includes("批量测试"));
  await click("一起发布");
  assert.equal(
    await page.getByLabel("分类", { exact: true }).inputValue(),
    "tennis",
  );
  await click("删除已发布文章");
  await click("撤销删除");
  await click("一起发布");
  await click("删除已发布文章");
  await click("写作台");
  assert.equal((await request(urls[1])).status(), 200);
  await click("待发布 (1)");
  await click("本地发布 1 项");
  await page.getByText("待发布 (0)").waitFor({ timeout: 20000 });
  assert.equal((await request(urls[1])).status(), 404);
  assert(!(await (await request("/archive/")).text()).includes("一起发布"));
  console.log("move and delete OK");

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
    await page.locator("article img").evaluate(async (el) => {
      await el.decode();
      return el.naturalWidth > 0;
    }),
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
  await page.goto("http://127.0.0.1:4491/belongings/");
  assert(
    await page
      .locator(".media-cover-card")
      .filter({ hasText: itemTitle })
      .locator("img")
      .evaluate(async (el) => {
        await el.decode();
        return el.naturalWidth > 0;
      }),
  );
  await page.goto(base);
  await click(itemTitle);
  await click("删除已发布文章");
  await click("本地确认删除");
  await page.getByText("查看栏目 ↗").waitFor({ timeout: 20000 });
  assert.equal((await page.request.get(itemUrl)).status(), 404);
  await click("2026 List");
  assert.equal(await page.getByText("删除已发布文章").count(), 0);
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
