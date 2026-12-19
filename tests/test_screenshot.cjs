// Browser integration test. Requires Playwright and local Google Chrome.
const assert = require("node:assert/strict");
const path = require("node:path");
const { test } = require("node:test");

test("desktop screenshot captures just the player and toggles frozen captions", {timeout:30000}, async t => {
  try { require.resolve("playwright"); } catch { return t.skip("Install Playwright to run capture tests"); }
  const { chromium } = require("playwright");
  const browser = await chromium.launch({channel:"chrome", headless:true, args:["--auto-accept-this-tab-capture","--window-size=1280,900","--force-device-scale-factor=1"]});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:1280,height:900},screen:{width:1280,height:900}});
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.host !== "localhost" || !/^\/[\w.-]+\.(js|html)$/.test(url.pathname)) return route.abort();
    return route.fulfill({path:path.join(__dirname,"..",url.pathname)});
  });
  await page.goto("http://localhost/index.html?v=abcdefghijk");
  await page.evaluate(() => {
    player = {getVideoData:()=>({video_id:"abcdefghijk"}),getPlayerState:()=>2,getCurrentTime:()=>205};
    document.querySelector("#player").style.background = "#008040";
    subtitleEl.textContent = "測試字幕";
    subtitleTopEl.textContent = "上方字卡";
    hideVideoCover();
  });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.click("#takeShotBtn");
  await page.waitForSelector("#shotDialog[open]");
  const pixels = () => page.evaluate(()=>{
    const c = document.getElementById("shotPreview");
    const data = c.getContext("2d").getImageData(0,0,c.width,c.height).data;
    return [c.width,c.height,data.filter((v,i)=>i%4===0 && v>100).length,data.filter((v,i)=>i%4===1 && Math.abs(v-128)>4).length];
  });
  assert.ok((await pixels())[2] > 100);
  await page.click("#copyShot");
  await page.getByText("已複製圖片").waitFor();
  assert.ok(await page.evaluate(async () => (await navigator.clipboard.read())[0].types.includes("image/png")));
  await page.uncheck("#shotCaptions");
  const [w,h,white,other] = await pixels();
  assert.ok(Math.abs(w/h - 16/9) < 0.01);
  assert.equal(white, 0);
  assert.ok(other <= 2*(w+h), "only edge pixels may differ after scaling");
  const download = page.waitForEvent("download");
  await page.click("#saveShot");
  const file = await download;
  assert.equal(file.suggestedFilename(), "abcdefghijk_00-03-25.png");
  assert.equal(require("node:fs").readFileSync(await file.path()).subarray(0,8).toString("hex"), "89504e470d0a1a0a");
  await page.keyboard.press("Escape");
  await page.click("#toggleFullscreenBtn");
  await page.waitForSelector(".player-wrap.is-fullscreen");
  await page.evaluate(() => {
    subtitleEl.textContent = subtitleTopEl.textContent = "";
    videoAspectRatio = 9/16;
    syncPlayerContentGeometry();
  });
  await page.click("#takeShotBtn");
  await page.waitForSelector("#shotDialog[open]");
  const [pw,ph,letters,artifacts] = await pixels();
  assert.ok(Math.abs(pw/ph - 9/16) < 0.01);
  assert.equal(letters, 0);
  assert.ok(artifacts <= 2*(pw+ph));
  assert.equal(await page.isDisabled("#shotCaptions"), true);
  await page.click("#closeShot");
  await page.click("#stopCaptureBtn");
  assert.equal(await page.isVisible("#stopCaptureBtn"), false);
  assert.deepEqual(errors, []);
});
