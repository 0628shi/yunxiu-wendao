"use strict";

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");
const engine = require("../app/src/main/assets/www/engine.js");
const { Game, REALMS, TRAVELS, TRAIT_BY_ID } = engine;
const { startServer, stopServer } = require("./helpers/static-server.cjs");

const SAVE_KEY = "yunxiu-wendao-save-v1";
const SHOT_DIR = path.join(__dirname, "..", "test-results");
let server;
let baseUrl;
let browser;

before(async () => {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  const started = await startServer();
  server = started.server;
  baseUrl = started.baseUrl;
  const channel = process.env.PW_CHANNEL || (process.platform === "win32" ? "msedge" : "bundled");
  const launchOptions = { headless: true };
  if (channel !== "bundled") launchOptions.channel = channel;
  browser = await chromium.launch(launchOptions);
});

after(async () => {
  if (browser) await browser.close();
  if (server) await stopServer(server);
});

function makeSave(mutate) {
  const now = Date.now();
  const state = Game.createState(now);
  state.lastTick = now;
  // 大多数测试直接进入已有角色的状态；开局流程由专门的测试使用未择词条的存档。
  state.traits.chosen = true;
  state.traits.id = "swordbone";
  if (mutate) mutate(state, now, engine);
  return state;
}

async function openPage(options) {
  options = options || {};
  const context = await browser.newContext({
    viewport: options.viewport || { width: 393, height: 851 },
    deviceScaleFactor: 2,
    locale: "zh-CN",
    colorScheme: "light",
    reducedMotion: options.reducedMotion || "no-preference"
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push("pageerror: " + err.message));
  page.on("console", (msg) => { if (msg.type() === "error") errors.push("console: " + msg.text()); });
  page.on("requestfailed", (req) => errors.push("requestfailed: " + req.url()));
  await page.goto(baseUrl, { waitUntil: "load" });
  await page.waitForSelector("html[data-ready='true']");
  await page.evaluate(() => document.fonts.ready);
  return { context, page, errors };
}

async function settle(page, ms) {
  await page.waitForTimeout(ms === undefined ? 420 : ms);
}

async function seed(page, save, expectOffline) {
  // 旧页面在 pagehide 时会写回存档，所以把种子放在 sessionStorage，
  // 由下一次导航最早执行的初始化脚本写入 localStorage。
  await page.evaluate(([key, value]) => {
    sessionStorage.setItem("__yunxiu_e2e_seed__", JSON.stringify([key, value]));
  }, [SAVE_KEY, JSON.stringify(save)]);
  await page.addInitScript(() => {
    const raw = sessionStorage.getItem("__yunxiu_e2e_seed__");
    if (!raw) return;
    try {
      const [key, value] = JSON.parse(raw);
      localStorage.setItem(key, value);
      sessionStorage.removeItem("__yunxiu_e2e_seed__");
    } catch (err) { /* ignore malformed seed */ }
  });
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("html[data-ready='true']");
  await page.evaluate(() => document.fonts.ready);
  if (!expectOffline) {
    assert.equal(await page.locator(".modal-backdrop").count(), 0, "意外弹出了弹层");
  }
  await settle(page, 180);
}

async function tapBreath(page, times) {
  for (let i = 0; i < (times || 1); i++) {
    // 吐纳珠有持续的呼吸缩放动画，强制点击可避免等待 "元素静止"。
    await page.locator("#breathBtn").click({ force: true });
  }
}

async function completeOrigin(page, opts) {
  opts = opts || {};
  await page.waitForSelector(".origin-modal");
  if (opts.screenshot) await screenshot(page, opts.screenshot);
  if (opts.guards) {
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".origin-modal").isVisible(), true, "未择词条前，Esc 不应关闭开局弹层");
    await page.locator(".modal-backdrop").click({ position: { x: 5, y: 5 } });
    assert.equal(await page.locator(".origin-modal").isVisible(), true, "未择词条前，点击遮罩不应关闭开局弹层");
    await page.evaluate(() => window.handleAndroidBack());
    assert.equal(await page.locator(".origin-modal").isVisible(), true, "未择词条前，系统返回键不应跳过开局");
    assert.match(await page.locator("#toast").textContent(), /先择一词条/);
  }
  const traitId = await page.locator(".trait-card").first().getAttribute("data-trait");
  await page.locator(".trait-card").first().click();
  await settle(page, 180);
  if (opts.allocate) {
    for (const [attr, count] of Object.entries(opts.allocate)) {
      for (let i = 0; i < count; i++) {
        await page.locator(`[data-action="origin-attr"][data-attr="${attr}"][data-delta="1"]`).click();
        await settle(page, 100);
      }
    }
  }
  if (opts.selectedShot) await screenshot(page, opts.selectedShot);
  await page.locator('[data-action="confirm-origin"]').click();
  await page.waitForFunction(() => !document.querySelector("#modalRoot").children.length);
  await settle(page, 260);
  return traitId;
}

async function saved(page) {
  await page.evaluate(() => window.YunxiuApp.saveNow());
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)), SAVE_KEY);
}

async function nav(page, tab) {
  await page.locator(`.nav-btn[data-tab="${tab}"]`).click();
  await settle(page);
}

async function screenshot(page, name) {
  await page.screenshot({ path: path.join(SHOT_DIR, name), animations: "disabled" });
}

async function closeWithCleanErrors(ctx) {
  assert.deepEqual(ctx.errors, [], "页面不应出现脚本或资源错误");
  await ctx.context.close();
}

test("开局：三选一词条、初始属性点、首页吐纳与五页签", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await page.waitForSelector(".origin-modal");
  assert.equal(await page.locator(".origin-modal .modal-close").count(), 0, "开局弹层没有关闭按钮");
  assert.equal(await page.locator(".trait-card").count(), 3, "词条三选一");
  assert.equal(await page.locator(".origin-attr-row").count(), 4, "四维属性");
  assert.equal(await page.locator("[data-action='confirm-origin']").isDisabled(), true);
  assert.equal(await page.locator("[data-origin-remaining]").textContent(), "5");
  assert.match(await page.locator(".origin-modal").textContent(), /择一词条，定此世根骨/);
  await screenshot(page, "00-origin.png");
  const traitId = await completeOrigin(page, {
    guards: true,
    allocate: { physique: 1, spirit: 1 },
    selectedShot: "01-origin-selected.png"
  });
  let state = await saved(page);
  assert.equal(state.traits.chosen, true);
  assert.equal(state.traits.id, traitId, "应记录所选词条");
  assert.equal(state.attrs.free, 3);
  assert.equal(state.attrs.physique, 1);
  assert.equal(state.attrs.spirit, 1);
  assert.equal(state.attrEarned, 5);
  assert.match(state.journal[0].title, /^择缘 · /);
  assert.equal(await page.locator("#advBadge").isVisible(), true);
  assert.equal(await page.locator("#advBadge").textContent(), "3");
  assert.equal(await page.locator(".modal-backdrop").count(), 0);
  assert.equal(await page.locator(".nav-btn").count(), 5);
  await page.waitForTimeout(2200); // 等本命已定的轻提示淡去，再截干净的首屏

  assert.match(await page.title(), /云岫问道 · 炼气一层/);
  assert.equal(await page.locator("#realmName").textContent(), "炼气一层");
  assert.equal(await page.locator("#chapterLabel").textContent(), "炼气");
  assert.equal(await page.locator("#breakBtn").isDisabled(), true);
  assert.match(await page.locator("#breakBtn").textContent(), /修为未满 · 尚需/);
  assert.equal(await page.locator("#breathBtn").isVisible(), true);
  assert.equal(await page.locator("#guideTip").isVisible(), true);
  assert.equal(await page.evaluate(() => document.fonts.check('16px "Noto Serif SC"')), true);
  const metrics = await page.evaluate(() => {
    const rect = (sel) => document.querySelector(sel).getBoundingClientRect();
    return {
      innerWidth, innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      mainScrollWidth: document.querySelector("#mainScroll").scrollWidth,
      mainClientWidth: document.querySelector("#mainScroll").clientWidth,
      breakBottom: rect("#breakBtn").bottom,
      navTop: rect(".bottom-nav").top,
      orb: rect("#breathBtn"),
      guide: rect("#guideTip")
    };
  });
  assert.ok(metrics.scrollWidth <= metrics.innerWidth, "页面不应横向滚动");
  assert.ok(metrics.mainScrollWidth <= metrics.mainClientWidth, "主滚动区不应横向溢出");
  assert.ok(metrics.breakBottom <= metrics.navTop, "破境按钮在首屏内可见");
  assert.ok(metrics.orb.top >= 0 && metrics.orb.left >= 0 && metrics.orb.right <= metrics.innerWidth);
  await screenshot(page, "02-home-initial.png");

  // 炼气一层时，历练页可查看角色与后续玩法，但两座山门都未开启。
  await nav(page, "adventure");
  assert.equal(await page.locator(".adventurer-card").isVisible(), true);
  assert.match(await page.locator(".adventurer-head").textContent(), new RegExp(TRAIT_BY_ID[traitId].name));
  assert.equal(await page.locator("[data-adv-points]").textContent(), "可分配 3 点");
  assert.match(await page.locator("#adventureContent").textContent(), /山外有路，尚待出庐/);
  assert.equal(await page.locator("[data-chapter-card]").count(), 0);
  await nav(page, "sect");
  // 炼气一层即可在宗门接差事、看品阶与贡献阁；大比擂台仍要到炼气三层。
  assert.match(await page.locator(".sect-rank-card").textContent(), /记名弟子/);
  assert.equal(await page.locator(".sect-task").count(), 5, "任务榜应有五件差事");
  await page.locator('[data-action="sect-tab"][data-tab="shop"]').click();
  await settle(page);
  assert.equal(await page.locator("[data-shop-item]").count(), 5, "贡献阁应有五件独有宝物");
  await page.locator('[data-action="sect-tab"][data-tab="duels"]').click();
  await settle(page);
  assert.match(await page.locator("#sectContent").textContent(), /宗门大比，尚待启程/);
  await nav(page, "practice");

  await tapBreath(page, 5);
  await settle(page, 150);
  const afterTaps = await saved(page);
  assert.equal(afterTaps.taps, 5);
  assert.ok(afterTaps.qi >= 5, "五次吐纳应得灵气");
  assert.ok(afterTaps.cultivation >= 2.0, "五次吐纳应得修为");
  assert.match(await page.locator("#orbGain").textContent(), /^\+1 灵气/);

  // 刷新后进度仍在，且开局弹层不会再次出现。
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("html[data-ready='true']");
  await settle(page, 250);
  assert.equal((await saved(page)).taps, 5, "刷新后吐纳次数不丢失");
  assert.equal((await saved(page)).traits.chosen, true);
  assert.equal(await page.locator(".modal-backdrop").count(), 0);

  for (const [tab, textSelector, expectedText] of [
    ["character", "#characterTitle", "人物"],
    ["cave", "#caveContent", "竹隐小庐，尚待君开"],
    ["sect", "#sectContent", "记名弟子"],
    ["adventure", "#adventureContent", "山外有路，尚待出庐"],
    ["practice", "#realmName", "炼气一层"]
  ]) {
    await nav(page, tab);
    assert.equal(await page.locator(`.page[data-page="${tab}"]`).isVisible(), true, tab + " 页应显示");
    assert.equal(await page.locator(textSelector).isVisible(), true, tab + " 内容应可见");
    assert.match(await page.locator(textSelector).textContent(), new RegExp(expectedText));
    assert.equal(await page.locator(`.nav-btn[data-tab="${tab}"]`).getAttribute("aria-current"), "page");
  }
  await nav(page, "adventure");
  await page.locator('[data-action="adventure-mode"][data-mode="travel"]').click();
  await settle(page);
  assert.match(await page.locator("#travelContent").textContent(), /山外青山，尚待启程/);
  await page.locator('[data-action="adventure-mode"][data-mode="adventure"]').click();
  await settle(page);
  await nav(page, "character");
  await page.locator('[data-action="panel-tab"][data-tab="techniques"]').click();
  await settle(page);
  assert.equal(await page.locator("#upgradeList .upgrade-card").count(), 4);

  // Android 返回键调用：子页回首页，首页交还给系统。
  await nav(page, "adventure");
  assert.equal(await page.evaluate(() => window.handleAndroidBack()), true);
  assert.equal(await page.evaluate(() => window.YunxiuApp.getTab()), "practice");
  assert.equal(await page.evaluate(() => window.handleAndroidBack()), false);
  await closeWithCleanErrors(ctx);
});

test("破境：修为盈满后亲自叩问天门，炼气二层开启洗髓经", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave((s) => { s.cultivation = 23.7; s.qi = 30; }));
  await tapBreath(page);
  await page.waitForFunction(() => !document.querySelector("#breakBtn").disabled);
  assert.match(await page.locator("#breakLabel").textContent(), /叩问天门 · 破入炼气二层/);
  assert.equal(await page.locator("#cultivationCard").evaluate((el) => el.classList.contains("is-ready")), true);
  await screenshot(page, "02-break-ready.png");
  await page.locator("#breakBtn").click();
  await page.waitForSelector(".breakthrough-modal");
  assert.equal(await page.locator(".ceremony-title").textContent(), "炼气二层");
  assert.match(await page.locator(".ceremony-quote").textContent(), /经脉渐通/);
  assert.match(await page.locator(".ceremony-meta").textContent(), /第 2 境/);
  assert.match(await page.locator(".ceremony-reward").textContent(), /属性点 \+2/);
  assert.match(await page.locator(".ceremony-art").textContent(), /术法 · 「引气剑诀」/);
  await screenshot(page, "03-breakthrough-ceremony.png");
  assert.equal(await page.locator(".topbar").getAttribute("aria-hidden"), "true", "弹层打开时背景应被无障碍树隐藏");
  await page.locator(".breakthrough-modal .primary-btn").click();
  await page.waitForFunction(() => !document.querySelector("#modalRoot").children.length);
  await settle(page);
  assert.equal(await page.locator("#realmName").textContent(), "炼气二层");
  assert.equal(await page.locator("#chapterLabel").textContent(), "炼气");
  assert.equal(await page.locator("#guideTip").isVisible(), false, "首次破境后收起引导");
  assert.equal(await page.locator(".topbar").getAttribute("aria-hidden"), null);
  const state = await saved(page);
  assert.equal(state.realm, 1);
  assert.equal(state.breakthroughs, 1);
  assert.ok(state.cultivation < 2, "破境后扣除上一境所需修为");
  assert.equal(state.attrs.free, 7, "初始 5 点 + 首次破境 2 点");
  assert.equal(state.attrEarned, 7);
  assert.equal(state.journal[0].title, "破境 · 炼气二层");
  assert.deepEqual(state.arts.learned, ["qi_blade"], "首次破入炼气二层应自悟引气剑诀");
  assert.deepEqual(state.arts.equipped, ["qi_blade"], "新悟得的术法应自动填入术法栏");

  await nav(page, "character");
  await page.locator('[data-action="panel-tab"][data-tab="techniques"]').click();
  await settle(page);
  const wash = page.locator("[data-upgrade-card='marrow']");
  assert.equal(await wash.evaluate((el) => el.classList.contains("is-locked")), false);
  assert.equal(await wash.locator("[data-upgrade-level]").textContent(), "尚未参悟");
  assert.match(await wash.locator("[data-upgrade-effect]").textContent(), /修炼速度 ×1\.00 → ×1\.08（每重 \+8%）/);
  const turtle = page.locator("[data-upgrade-card='turtle']");
  assert.equal(await turtle.evaluate((el) => el.classList.contains("is-locked")), true);
  assert.match(await turtle.locator("[data-action='buy-upgrade']").textContent(), /炼气三层开启/);
  assert.equal(await turtle.locator("[data-action='buy-upgrade']").isDisabled(), true);
  await closeWithCleanErrors(ctx);
});

test("功法与灵田：参悟扣费、灵田收成续种、春雨诀升级", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave((s, now) => {
    s.realm = 1;
    s.qi = 500;
    s.herbs = 3;
    s.garden.plots = s.garden.plots.map(() => ({ plantedAt: now - 121000, readyAt: now - 1000 }));
  }));
  await nav(page, "character");
  await page.locator('[data-action="panel-tab"][data-tab="techniques"]').click();
  await settle(page);
  const breath = page.locator("[data-upgrade-card='breathing']");
  assert.match(await page.locator("#techniqueSpeedBanner").textContent(), /×1\.00/);
  assert.match(await breath.locator(".effect-line").textContent(), /修炼速度 ×1\.00 → ×1\.05（每重 \+5%）/);
  const buyBreath = breath.locator("[data-action='buy-upgrade']");
  assert.match(await buyBreath.textContent(), /参悟 · 12 灵气/);
  assert.equal(await buyBreath.isEnabled(), true);
  await buyBreath.click();
  await settle(page);
  let state = await saved(page);
  assert.equal(state.upgrades.breathing, 1);
  assert.ok(state.qi >= 488 && state.qi < 491, "参悟扣除 12 灵气，期间仍自行聚气");
  assert.equal(await breath.locator("[data-upgrade-level]").textContent(), "第 1 重");
  assert.match(await breath.locator("[data-upgrade-effect]").textContent(), /修炼速度 ×1\.05 → ×1\.10（每重 \+5%）/);
  assert.match(await breath.locator("[data-action='buy-upgrade']").textContent(), /参悟 · 19 灵气/);
  await screenshot(page, "04-scrolls.png");

  // 洗髓经在第 1 重后也买得起，且效果为每重修炼速度 +8%。
  const wash = page.locator("[data-upgrade-card='marrow']");
  await wash.locator("[data-action='buy-upgrade']").click();
  await settle(page);
  state = await saved(page);
  assert.equal(state.upgrades.marrow, 1);
  assert.ok(state.qi >= 416 && state.qi < 421, "洗髓经扣除 72 灵气");
  assert.ok(Math.abs(Game.getCultivationSpeed(state) - 1.13) < 1e-9, "两卷功法各按重数线性加成修炼速度");
  await nav(page, "cave");
  await page.locator('[data-action="cave-mode"][data-mode="cultivation"]').click();
  await settle(page);
  assert.equal(await page.locator("[data-plot][data-stage='ready']").count(), 3);
  assert.match(await page.locator("#tendBtn").textContent(), /收成并续种 · 3 畦可采/);
  await screenshot(page, "05-cave-ready.png");
  await page.locator("#tendBtn").click();
  await settle(page);
  state = await saved(page);
  assert.equal(state.herbs, 9, "原有 3 株 + 三畦共 6 株");
  assert.equal(state.garden.harvests, 3);
  assert.equal(await page.locator("[data-plot][data-stage='growing']").count(), 3);
  assert.match(await page.locator("#tendBtn").textContent(), /灵草生长中/);
  assert.equal(await page.locator("#tendBtn").isDisabled(), true);
  const upGarden = page.locator("[data-action='upgrade-garden']");
  assert.match(await upGarden.textContent(), /参悟 · 草 ×4/);
  await upGarden.click();
  await settle(page);
  state = await saved(page);
  assert.equal(state.garden.level, 1);
  assert.equal(state.herbs, 5);
  assert.equal(await page.locator("[data-garden-up-level]").textContent(), "春雨诀 · 第 1 重");
  assert.match(await page.locator("[data-garden-grow]").textContent(), /^110$/);
  assert.match(await page.locator("[data-herbs]").textContent(), /^5$/);
  await closeWithCleanErrors(ctx);
});

test("丹房与破境丹：永久药力、资源校验、筑基关口", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave((s) => { s.realm = 2; s.qi = 5000; s.herbs = 100; }));
  await nav(page, "cave");
  await page.locator('[data-action="cave-mode"][data-mode="forge"]').click();
  await settle(page);
  assert.equal(await page.locator("[data-action='craft-pill']").count(), 2);
  const qiRecipe = page.locator("[data-recipe='qi']");
  assert.match(await qiRecipe.locator("[data-pill-cost]").textContent(), /青元草 3 · 灵气 45/);
  await qiRecipe.locator("[data-action='craft-pill']").click();
  await settle(page);
  let state = await saved(page);
  assert.equal(state.pills.qi, 1);
  assert.ok(state.qi >= 4955 && state.qi < 4961, "炼制聚气丹扣除 45 灵气，在线聚气保留零头");
  assert.equal(state.herbs, 97);
  assert.equal(await qiRecipe.locator("[data-pill-count]").textContent(), "已服 1 枚");
  assert.equal(await qiRecipe.locator("[data-pill-bonus]").textContent(), "灵气产出 +2%");
  assert.match(await qiRecipe.locator("[data-pill-cost]").textContent(), /青元草 4 · 灵气 59/);
  const insightRecipe = page.locator("[data-recipe='insight']");
  await insightRecipe.locator("[data-action='craft-pill']").click();
  await settle(page);
  state = await saved(page);
  assert.equal(state.pills.insight, 1);
  assert.equal(state.cultivation > 0, true);
  assert.match(await insightRecipe.locator("[data-pill-bonus]").textContent(), /修为获取 \+2%/);
  await screenshot(page, "06-cave-alchemy.png");

  // 炼气九层：修为已满却没有筑基丹，破境按钮会把弟子引到丹房。
  await seed(page, makeSave((s, now, e) => {
    s.realm = 8; s.qi = 5000; s.herbs = 20;
    s.cultivation = e.REALMS[8].threshold;
    s.createdAt = now - 3 * 86400000;
  }));
  assert.match(await page.locator("#breakLabel").textContent(), /修为已满 · 需筑基丹，前往丹房/);
  await page.locator("#breakBtn").click();
  await settle(page, 500);
  assert.equal(await page.evaluate(() => window.YunxiuApp.getTab()), "cave");
  const pillCard = page.locator("[data-break-pill='zhuji']");
  await pillCard.waitFor({ state: "visible" });
  assert.match(await pillCard.textContent(), /筑基丹/);
  assert.match(await pillCard.locator("[data-break-cost]").textContent(), /青元草 15 · 灵气 3,500/);
  await screenshot(page, "07-breakthrough-pill.png");
  const craftPillBtn = pillCard.locator("[data-action='craft-break-pill']");
  assert.equal(await craftPillBtn.isEnabled(), true);
  await craftPillBtn.click();
  await settle(page);
  state = await saved(page);
  assert.equal(state.pills.breakthrough.zhuji, 1);
  assert.ok(state.qi >= 1500 && state.qi < 1515, "炼制筑基丹扣除 3500 灵气");
  assert.equal(state.herbs, 5);
  assert.match(await page.locator("[data-break-pill='zhuji'] [data-action='craft-break-pill']").textContent(), /已炼成 · 待破境/);
  assert.equal(await page.locator("[data-break-pill='zhuji'] [data-action='craft-break-pill']").isDisabled(), true);

  await nav(page, "practice");
  assert.match(await page.locator("#breakLabel").textContent(), /叩问天门 · 破入筑基初期/);
  await page.locator("#breakBtn").click();
  await page.waitForSelector(".breakthrough-modal");
  assert.equal(await page.locator(".ceremony-title").textContent(), "筑基初期");
  assert.match(await page.locator(".ceremony-meta").textContent(), /已服 筑基丹/);
  assert.match(await page.locator(".ceremony-eyebrow").textContent(), /丹成道基/);
  await page.locator(".breakthrough-modal .primary-btn").click();
  await page.waitForFunction(() => !document.querySelector("#modalRoot").children.length);
  await settle(page);
  state = await saved(page);
  assert.equal(state.realm, 9);
  assert.equal(state.pills.breakthrough.zhuji, 0, "筑基丹已被服用");
  assert.equal(await page.locator("#realmName").textContent(), "筑基初期");
  assert.equal(await page.locator("#chapterLabel").textContent(), "筑基");
  await closeWithCleanErrors(ctx);
});

test("云游：行程实时推进、归来的见闻与奖励、一次只访一处", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave((s, now) => {
    s.realm = 5; s.qi = 100;
    s.travel.active = { id: "shandong", startedAt: now - 297000, endsAt: now + 1600 };
  }));
  await nav(page, "adventure");
  await page.locator('[data-action="adventure-mode"][data-mode="travel"]').click();
  await settle(page);
  assert.equal(await page.locator(".travel-card").count(), 4);
  assert.match(await page.locator("#journeyCard").textContent(), /青岚山麓/);
  assert.match(await page.locator("[data-journey-status]").textContent(), /尚在途中/);
  assert.equal(await page.locator("[data-journey-btn]").isDisabled(), true);
  assert.match(await page.locator("[data-travel-card='shandong'] [data-travel-button]").textContent(), /正在此间/);
  assert.match(await page.locator("[data-travel-card='gudu'] [data-travel-button]").textContent(), /行囊未归/);
  await page.waitForFunction(() => {
    const b = document.querySelector("[data-journey-btn]");
    return b && !b.disabled && b.textContent.includes("收取行囊");
  }, null, { timeout: 6000 });
  assert.equal(await page.locator("#journeyCard").evaluate((el) => el.classList.contains("is-ready")), true);
  assert.match(await page.locator("[data-journey-kicker]").textContent(), /行囊已归/);
  await screenshot(page, "08-travel-returned.png");
  await page.locator("[data-journey-btn]").click();
  await page.waitForSelector(".reward-modal");
  assert.match(await page.locator("#rewardTitle").textContent(), /行囊里多了一页山水/);
  assert.match(await page.locator(".reward-note").textContent(), /松下问童/);
  assert.match(await page.locator(".reward-summary").textContent(), /青元草 \+2/);
  assert.match(await page.locator(".reward-summary").textContent(), /见闻 1 \/ 4/);
  await screenshot(page, "09-travel-reward.png");
  await page.locator(".reward-modal .primary-btn").click();
  await page.waitForFunction(() => !document.querySelector("#modalRoot").children.length);
  await settle(page);
  let state = await saved(page);
  assert.equal(state.travel.active, null);
  assert.equal(state.travel.trips, 1);
  assert.equal(state.travel.discovered.shandong, 1);
  assert.ok(state.herbs >= 2);
  assert.equal(state.journal[0].title, "见闻 · 松下问童");
  assert.ok(state.journal[0].text.includes("童子煮茶"));

  const startBtn = page.locator("[data-travel-card='shandong'] [data-travel-button]");
  assert.match(await startBtn.textContent(), /启程/);
  assert.equal(await startBtn.isEnabled(), true);
  await startBtn.click();
  await settle(page);
  state = await saved(page);
  assert.equal(state.travel.active.id, "shandong");
  assert.ok(state.travel.active.endsAt - state.travel.active.startedAt === 300000);
  assert.match(await page.locator("[data-journey-status]").textContent(), /尚在途中/);
  const activeBtn = page.locator("[data-travel-card='shandong'] [data-travel-button]");
  assert.equal(await activeBtn.isDisabled(), true);
  assert.match(await activeBtn.textContent(), /正在此间/);
  assert.match(await page.locator("[data-travel-card='gudu'] [data-travel-button]").textContent(), /行囊未归/);
  assert.equal(await page.locator("[data-travel-card='gudu'] [data-travel-button]").isDisabled(), true);
  assert.equal(await page.locator("[data-travel-card='yunmeng'] [data-travel-button]").isDisabled(), true);
  assert.match(await page.locator("[data-travel-card='yunmeng'] [data-travel-button]").textContent(), /筑基初期开启/);
  await screenshot(page, "10-travel-active.png");
  await closeWithCleanErrors(ctx);
});

test("闭关归来：按固定 4 小时 / 50% 结算，修为止于当前境界，关闭后不重复弹窗", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave((s, now) => {
    s.realm = 2; s.qi = 100; s.herbs = 3; s.upgrades.turtle = 2;
    s.lastTick = now - 2 * 3600 * 1000;
    s.garden.plots = s.garden.plots.map(() => ({ plantedAt: now - 3 * 3600 * 1000, readyAt: now - 2 * 3600 * 1000 }));
    s.travel.active = { id: "shandong", startedAt: now - 3 * 3600 * 1000, endsAt: now - 2 * 3600 * 1000 };
  }), true);
  await page.waitForSelector(".offline-modal");
  assert.equal(await page.locator("#offlineTitle").textContent(), "闭关归来");
  assert.match(await page.locator(".offline-duration").textContent(), /2 小时/);
  assert.match(await page.locator(".offline-modal").textContent(), /50%/);
  assert.match(await page.locator(".offline-modal").textContent(), /3 畦青元草成熟/);
  assert.match(await page.locator(".offline-modal").textContent(), /云游的行囊已经归来/);
  const tiles = await page.locator(".offline-modal .reward-tile").allTextContents();
  assert.equal(tiles.length, 2);
  assert.match(tiles[0], /灵气所得/);
  assert.match(tiles[1], /修为所悟/);
  await screenshot(page, "11-offline-return.png");
  assert.equal(await page.locator(".topbar").getAttribute("aria-hidden"), "true");
  await page.locator(".offline-modal .primary-btn").click();
  await page.waitForFunction(() => !document.querySelector("#modalRoot").children.length);
  assert.equal(await page.locator(".topbar").getAttribute("aria-hidden"), null);
  const state = await saved(page);
  assert.equal(state.realm, 2, "离线不会自动破境");
  assert.equal(state.cultivation, REALMS[2].threshold, "离线修为止于当前境界上限");
  const effects = Game.getEffects(state);
  assert.ok(state.qi > 100 + effects.qiPerSec * 3600, "两小时离线按 50% 结算（等效 3600 秒）并保留在线零头");
  assert.ok(state.qi < 100 + effects.qiPerSec * 5000, "离线收益不应按 100% 结算");
  await page.waitForTimeout(350);
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("html[data-ready='true']");
  await settle(page, 300);
  assert.equal(await page.locator(".offline-modal").count(), 0, "保存后刷新不再弹窗");
  await closeWithCleanErrors(ctx);
});

test("设置、声音开关、二次确认重修与弹层键盘焦点", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await completeOrigin(page);
  await tapBreath(page);
  await page.locator("#quickSoundBtn").click();
  assert.equal(await page.locator("#quickSoundBtn").getAttribute("aria-pressed"), "false");
  assert.equal(await page.locator("#quickSoundIcon").getAttribute("href"), "#icon-sound-off");
  await page.locator("[data-action='open-settings']").click();
  await page.waitForSelector(".modal-sheet");
  assert.equal(await page.locator("[data-action='setting-sound']").getAttribute("aria-checked"), "false");
  await page.locator("[data-action='setting-sound']").click();
  assert.equal(await page.locator("[data-action='setting-sound']").getAttribute("aria-checked"), "true");
  await page.locator("[data-action='setting-haptic']").click();
  assert.equal(await page.locator("[data-action='setting-haptic']").getAttribute("aria-checked"), "false");
  await screenshot(page, "12-settings.png");
  const beforeReset = await saved(page);
  assert.equal(beforeReset.settings.sound, true);
  assert.equal(beforeReset.settings.haptic, false);
  assert.equal(beforeReset.taps, 1);

  // Esc 只应关闭弹层，不误触其余界面。
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("#modalRoot").children.length);
  assert.equal(await page.locator(".topbar").getAttribute("aria-hidden"), null);

  await page.locator("[data-action='open-settings']").click();
  await page.waitForSelector(".modal-sheet");
  const reset = page.locator("[data-action='reset-save']");
  await reset.click();
  assert.equal(await reset.textContent(), "再点一次，散去此世修为");
  assert.equal(await reset.evaluate((el) => el.classList.contains("is-armed")), true);
  assert.equal(await page.locator(".modal-sheet").isVisible(), true, "第一次点击只是确认，不重置");
  await reset.click();
  await page.waitForSelector(".origin-modal");
  await settle(page, 200);
  const afterReset = await saved(page);
  assert.equal(afterReset.realm, 0);
  assert.equal(afterReset.taps, 0);
  assert.equal(afterReset.qi < 1, true);
  assert.equal(afterReset.settings.sound, true, "重修后设置回到默认");
  assert.equal(afterReset.settings.haptic, true);
  assert.equal(afterReset.traits.chosen, false, "重修后重新择词条");
  assert.equal(afterReset.attrs.free, 5);
  assert.match(await page.locator("#toast").textContent(), /前尘已散/);
  await completeOrigin(page);
  const afterOrigin = await saved(page);
  assert.equal(afterOrigin.traits.chosen, true);
  assert.equal(afterOrigin.realm, 0);
  assert.equal(await page.locator("#realmName").textContent(), "炼气一层");
  assert.equal(await page.locator("#quickSoundBtn").getAttribute("aria-pressed"), "true");
  await closeWithCleanErrors(ctx);
});

test("角色面板：四维属性、实时加点、未分配点角标与青囊传人灵田加成", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave((s) => {
    s.realm = 1;
    s.traits.id = "qingnang";
    s.attrs = { free: 1, physique: 2, spirit: 1, sense: 1, agility: 1 };
    s.attrEarned = 7;
  }));
  await nav(page, "adventure");
  assert.equal(await page.locator("#adventureContent .page-heading h2").textContent(), "山外地图");
  assert.match(await page.locator(".adventurer-head").textContent(), /修士 · 无名散修/);
  assert.match(await page.locator(".adventurer-head").textContent(), /青囊传人/);
  assert.equal(await page.locator("[data-adv-points]").textContent(), "可分配 1 点");
  assert.equal(await page.locator("[data-adv-attr='physique']").textContent(), "2");
  assert.equal(await page.locator("[data-adv-attr='spirit']").textContent(), "1");
  assert.match(await page.locator(".combat-summary").textContent(), /气血 140 · 攻击 22 · 护体 6/);
  assert.match(await page.locator(".combat-summary").textContent(), /会心 5\.6% · 闪避 0\.5%/);
  assert.equal(await page.locator("#advBadge").isVisible(), true);
  assert.equal(await page.locator("#advBadge").textContent(), "1");
  assert.equal(await page.locator('#adventureContent [data-action="allocate-attr"][data-attr="spirit"]').isEnabled(), true);
  await page.locator('#adventureContent [data-action="allocate-attr"][data-attr="spirit"]').click();
  await settle(page);
  const state = await saved(page);
  assert.deepEqual(state.attrs, { free: 0, physique: 2, spirit: 2, sense: 1, agility: 1 });
  assert.equal(await page.locator("[data-adv-attr='spirit']").textContent(), "2");
  assert.match(await page.locator(".combat-summary").textContent(), /攻击 25/);
  assert.equal(await page.locator("#advBadge").isVisible(), false, "没有未分配点时角标隐藏");
  assert.equal(await page.locator("#adventureContent [data-action='allocate-attr']").first().isDisabled(), true);
  await screenshot(page, "rich-adventure-attrs.png");
  await nav(page, "cave");
  await page.locator('[data-action="cave-mode"][data-mode="cultivation"]').click();
  await settle(page);
  assert.match(await page.locator("[data-garden-tag]").textContent(), /每畦 3 株/, "青囊传人使每畦产出 +1");
  await closeWithCleanErrors(ctx);
});

test("地图历练：随机遇怪按地图等级、初猎馈赠只发一次、后面的地图按修为解锁", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave((s) => {
    s.realm = 1;
    s.attrs = { free: 0, physique: 2, spirit: 3, sense: 1, agility: 1 };
    s.attrEarned = 7;
    s.traits.id = "swordbone";
    s.qi = 0; s.herbs = 0;
  }));
  await nav(page, "adventure");
  const firstCard = page.locator("[data-chapter-card='qinglan']");
  assert.equal(await firstCard.evaluate((el) => el.classList.contains("is-current")), true);
  assert.equal(await firstCard.getAttribute("data-map-level"), "1");
  assert.deepEqual(await firstCard.locator(".loc-btn > span").allTextContents(), ["静修", "寻宝", "猎杀妖兽"]);
  assert.equal(await firstCard.locator(".route-name").count(), 0, "不再显示三战路线/守关者");
  const facts = await firstCard.locator(".map-facts").textContent();
  assert.match(facts, /地图等级 Lv\.1/);
  assert.match(facts, /妖兽等级 Lv\.1–3/);
  assert.match(facts, /出没 4 种 · 随机遇怪/);
  const map = engine.MAPS[0];
  assert.equal(map.id, "qinglan");
  const chips = await firstCard.locator(".map-monster-chip").allTextContents();
  assert.equal(chips.length, 4);
  for (const enemy of map.monsters) {
    assert.ok(chips.some((text) => text.includes(enemy.name) && text.includes("Lv." + enemy.level)), "地图卡应列出 " + enemy.name + " 及其等级");
  }
  assert.equal(await firstCard.locator("[data-loc-hunt-note]").textContent(), "随机遇怪 · Lv.1–3");
  assert.match(await firstCard.locator(".chapter-reward").textContent(), /初猎馈赠 · 属性点 \+1 · 灵石 \+40 · 灵气 \+120 · 青元草 \+3/);
  const nextLocked = page.locator("[data-chapter-card='heishui'] [data-action='explore-adventure']");
  assert.equal(await nextLocked.isDisabled(), true);
  assert.match(await nextLocked.textContent(), /炼气五层开启/);
  assert.equal(await page.locator("[data-chapter-card]").count(), 6);

  const hpByName = {};
  map.monsters.forEach((enemy) => { hpByName[enemy.name] = enemy.hp; });
  const seen = new Set();
  for (let i = 0; i < 2; i++) {
    await page.locator("[data-chapter-card='qinglan'] [data-action='explore-adventure']").click();
    await page.waitForSelector(".battle-modal");
    const enemyName = await page.locator("#battleIntroTitle").textContent();
    assert.ok(map.monsters.some((enemy) => enemy.name === enemyName), "每次只能随机遇见青岚山四种妖兽之一，实际 " + enemyName);
    seen.add(enemyName);
    const kicker = await page.locator(".battle-modal .modal-kicker").textContent();
    assert.match(kicker, /边陲小镇 · 初见妖踪 · 地图 Lv\.1 · 妖兽 Lv\.[1-3]/);
    assert.ok(!/守关者|第 \d+ \/ 3 战|偶遇/.test(kicker), "不再使用副本式进度/守关文案");
    assert.equal(await page.locator(".duel-side").count(), 2);
    assert.match(await page.locator(".battle-story").textContent(), /。/, "战前应有妖兽故事文字");
    assert.match(await page.locator(".duel-arts").textContent(), /引气剑诀/, "战前应显示已运转的术法");
    const attackBtn = page.locator("[data-action='fight-adventure']");
    const fleeBtn = page.locator("[data-action='flee-adventure']");
    assert.equal(await attackBtn.textContent(), "攻击");
    assert.equal(await fleeBtn.textContent(), "逃跑");
    assert.equal(await attackBtn.isVisible(), true);
    assert.equal(await fleeBtn.isVisible(), true);
    assert.equal(await attackBtn.isEnabled(), true);
    assert.equal(await fleeBtn.isEnabled(), true);
    if (i === 0) await screenshot(page, "map-intro.png");
    await attackBtn.click();
    await page.waitForSelector(".battle-result-modal");
    const resultTitle = await page.locator("#battleResultTitle").textContent();
    if (i === 0) assert.equal(resultTitle, "初猎 · 青岚山");
    else assert.equal(resultTitle, "胜 · " + enemyName, "初猎之后再次获胜只显示普通胜利");
    assert.ok(await page.locator("#battleLog .log-line").count() > 0, "应有斗法实录");
    assert.equal(await page.locator(".duel-result-row.is-enemy strong").textContent(), "0 / " + hpByName[enemyName]);
    assert.match(await page.locator("#battleLog").textContent(), /引气剑诀/, "引气剑诀应自动运转并留下实录");
    assert.ok(await page.locator("#battleLog .log-line.is-art").count() > 0);
    const rewardText = await page.locator(".battle-reward-line").textContent();
    if (i === 0) {
      assert.match(await page.locator(".battle-ending").textContent(), /初猎归来，山民赠你/);
      assert.match(rewardText, /属性点 \+1/);
      assert.match(rewardText, /灵气 \+120/);
      assert.match(rewardText, /青元草 \+3/);
      assert.match(rewardText, /初猎灵石 \+40/);
      assert.match(rewardText, /灵石 \+10/);
      assert.match(rewardText, /战利灵气 \+15/);
      assert.match(rewardText, /术法 · 青木回春诀/);
      assert.match(rewardText, /宝物 · 赤狐尾穗/);
      await screenshot(page, "adventure-clear.png");
    } else {
      assert.ok(!/属性点|初猎灵石|青元草|术法 ·|赤狐尾穗/.test(rewardText), "再次猎杀不重复发初猎馈赠，只有战利品/凡品掉落");
      assert.match(rewardText, /灵石 \+10/, "每次猎杀获胜都有本图战利品");
      assert.match(rewardText, /战利灵气 \+15/);
      await screenshot(page, "battle-result.png");
    }
    await page.locator(".battle-result-modal .primary-btn").click();
    await page.waitForFunction(() => !document.querySelector("#modalRoot").children.length);
    await settle(page, 180);
    const mid = await saved(page);
    assert.equal(mid.adventure.explorations, i + 1);
    assert.equal(mid.adventure.attempts, i + 1);
    assert.equal(mid.adventure.wins, i + 1);
    assert.equal(mid.adventure.flees, 0);
    assert.equal(mid.adventure.gifted.qinglan, true, "第一次获胜后该图已领初猎馈赠");
    assert.equal(mid.adventure.progress, undefined, "不再存副本进度");
    assert.equal(mid.adventure.clears, undefined, "不再存副本通关计数");
  }
  assert.ok(seen.size >= 1);
  const state = await saved(page);
  assert.equal(state.adventure.wins, 2);
  assert.equal(state.adventure.attempts, 2);
  assert.equal(state.adventure.explorations, 2);
  assert.equal(state.adventure.gifted.qinglan, true);
  assert.equal(state.adventure.progress, undefined);
  assert.equal(state.adventure.clears, undefined);
  assert.ok(state.attrs.free >= 1, "初猎 +1 属性点（若机缘另有属性点只会更多）");
  assert.ok(state.qi >= 150, "两次猎杀战利品 30 + 初猎灵气 120");
  assert.ok(state.stones >= 60, "两次猎杀战利品 20 + 初猎灵石 40");
  assert.ok(state.herbs >= 3);
  assert.equal(state.journal.filter((j) => j.title === "初猎 · 青岚山").length, 1, "初猎纪事只写一次");
  assert.deepEqual(state.arts.learned, ["qi_blade", "spring_heal"]);
  assert.deepEqual(state.arts.equipped, ["qi_blade", "spring_heal"]);
  assert.ok(state.treasures.owned.includes("redfox_tassel"));
  assert.equal(state.treasures.equipped.accessory, "redfox_tassel", "初猎宝物先入空囊，之后的凡品/机缘不强行替换");
  assert.equal(await firstCard.evaluate((el) => el.classList.contains("is-gifted")), true);
  assert.equal(await firstCard.evaluate((el) => el.classList.contains("is-current")), false);
  assert.equal(await firstCard.locator('[data-action="explore-adventure"]').isEnabled(), true, "初猎后同一张地图仍可无限随机遇怪");
  assert.equal(await firstCard.locator("[data-loc-hunt-note]").textContent(), "随机遇怪 · Lv.1–3");
  assert.equal(await page.locator(".route-name").count(), 0);
  assert.equal(await page.locator("#advBadge").isVisible(), true);
  assert.equal(Number(await page.locator("#advBadge").textContent()), state.attrs.free);
  assert.match(await page.locator('[data-action="adventure-mode"][data-mode="adventure"] .subnav-count').textContent(), /1\/6/);
  assert.match(await firstCard.locator(".chapter-progress-note").textContent(), /初猎馈赠已领/);
  await closeWithCleanErrors(ctx);
});

test("地图猎杀：战败只显示退走提示，不扣资源、不发初猎馈赠", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave((s) => {
    s.realm = 1;
    s.traits.id = "qingnang";
    s.attrs = { free: 5, physique: 0, spirit: 0, sense: 0, agility: 0 };
    s.attrEarned = 7;
    s.qi = 50; s.herbs = 4;
  }));
  await nav(page, "adventure");
  const hunt = page.locator("[data-chapter-card='qinglan'] [data-action='explore-adventure']");
  assert.equal(await hunt.locator("[data-loc-hunt-note]").textContent(), "随机遇怪 · Lv.1–3");
  // 随机遇怪按地图等级给出四种妖兽；反复敛息退走，直到随机遇见白面狐妖再迎战。
  // 这也是新版本想验证的：任何一只妖物都能被随机遇到，不再要「先打两战才能遇守关者」。
  let enemyName = "";
  let fled = 0;
  for (let i = 0; i < 40 && enemyName !== "白面狐妖"; i++) {
    await hunt.click();
    await page.waitForSelector(".battle-modal");
    enemyName = await page.locator("#battleIntroTitle").textContent();
    assert.ok(["赤尾小狐", "守谷山魈", "白面狐妖", "迷路月兔"].includes(enemyName), "只能遇到青岚山地图的妖兽：" + enemyName);
    assert.match(await page.locator(".battle-modal .modal-kicker").textContent(), /地图 Lv\.1 · 妖兽 Lv\.[1-3]/);
    if (enemyName !== "白面狐妖") {
      await page.locator("[data-action='flee-adventure']").click();
      await page.waitForFunction(() => !document.querySelector("#modalRoot").children.length);
      await settle(page, 140);
      fled++;
    }
  }
  assert.equal(enemyName, "白面狐妖", "40 次随机遇怪内应能遇见白面狐妖");
  await page.locator("[data-action='fight-adventure']").click();
  await page.waitForSelector(".battle-result-modal");
  assert.equal(await page.locator("#battleResultTitle").textContent(), "且退一步");
  assert.match(await page.locator(".battle-ending").textContent(), /属性不变时，此战结局不会改变/);
  assert.equal(await page.locator(".battle-reward-line").count(), 0);
  assert.equal(await page.locator(".duel-result-row strong").first().textContent(), "0 / 112");
  await screenshot(page, "adventure-defeat.png");
  await page.locator(".battle-result-modal .primary-btn").click();
  await page.waitForFunction(() => !document.querySelector("#modalRoot").children.length);
  const state = await saved(page);
  assert.equal(state.adventure.gifted.qinglan, false, "战败不发初猎馈赠");
  assert.equal(state.adventure.progress, undefined);
  assert.equal(state.adventure.clears, undefined);
  assert.equal(state.adventure.wins, 0);
  assert.equal(state.adventure.attempts, 1, "仅白面狐妖这一场算斗法");
  assert.equal(state.adventure.explorations, fled + 1);
  assert.equal(state.adventure.flees, fled, "此前每次敛息退走记一次遁走");
  assert.equal(state.attrs.free, 5, "战败不扣属性点");
  assert.equal(state.qi >= 50, true, "战败不扣灵气");
  assert.equal(state.herbs, 4, "战败不扣灵草");
  assert.equal(state.stones, 0);
  await closeWithCleanErrors(ctx);
});

test("宗门大比：外门三连胜夺魁，称号入档并奖励属性点", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave((s) => {
    s.realm = 2;
    s.attrs = { free: 0, physique: 3, spirit: 3, sense: 2, agility: 1 };
    s.attrEarned = 9;
    s.traits.id = "swordbone";
    s.qi = 0; s.herbs = 0;
  }));
  await nav(page, "sect");
  assert.equal(await page.locator('.nav-btn[data-tab="sect"]').getAttribute("aria-current"), "page");
  assert.equal(await page.locator(".sect-task").count(), 5, "宗门默认显示任务榜");
  await page.locator('[data-action="sect-tab"][data-tab="duels"]').click();
  await settle(page);
  assert.equal(await page.locator("[data-sect-card]").count(), 5);
  assert.match(await page.locator("[data-sect-card='waimen'] .chapter-btn").textContent(), /登台切磋/);
  const lockedNext = page.locator("[data-sect-card='neimen'] .chapter-btn");
  assert.equal(await lockedNext.isDisabled(), true);
  assert.match(await lockedNext.textContent(), /炼气六层开启/);

  const names = ["陆青禾", "周铁山", "苏晚照"];
  for (let i = 0; i < 3; i++) {
    await page.locator("[data-sect-card='waimen'] .chapter-btn").click();
    await page.waitForSelector(".battle-modal");
    assert.equal(await page.locator("#battleIntroTitle").textContent(), names[i]);
    assert.match(await page.locator(".battle-modal .modal-kicker").textContent(), /宗门大比 · 外门小比/);
    if (i === 2) await screenshot(page, "sect-intro.png");
    await page.locator("[data-action='start-sect']").click();
    await page.waitForSelector(".battle-result-modal");
    assert.match(await page.locator("#battleResultTitle").textContent(), i < 2 ? new RegExp("^胜 · ") : /^夺魁 · 外门魁首$/);
    if (i === 2) {
      const rewards = await page.locator(".battle-reward-line").textContent();
      assert.match(rewards, /称号 · 外门魁首/);
      assert.match(rewards, /属性点 \+1/);
      assert.match(rewards, /灵气 \+150/);
      assert.match(rewards, /青元草 \+2/);
      assert.match(await page.locator(".battle-ending").textContent(), /苏晚照的剑尖/);
      await screenshot(page, "sect-clear.png");
    }
    await page.locator(".battle-result-modal .primary-btn").click();
    await page.waitForFunction(() => !document.querySelector("#modalRoot").children.length);
    await settle(page, 180);
    assert.equal((await saved(page)).sect.progress.waimen, i + 1);
  }
  // 每胜一场 +4 贡献；首夺魁另得 20 贡献。可回到夺魁结果当时验证，或在状态中核对总额。
  const state = await saved(page);
  assert.equal(state.sect.progress.waimen, 3);
  assert.equal(state.sect.clears, 1);
  assert.equal(state.sect.wins, 3);
  assert.equal(state.attrs.free, 1);
  assert.equal(state.attrEarned, 10);
  assert.equal(state.qi >= 150, true);
  assert.ok(state.herbs >= 2);
  assert.equal(state.sect.contribution, 3 * 4 + 20, "三场大比各 +4 贡献，外门夺魁再 +20");
  assert.equal(state.sect.earnedContribution, state.sect.contribution);
  assert.ok(state.treasures.owned.includes("outer_jade_token"), "夺魁应得外门青玉令");
  assert.equal(Game.getSectRank(state).name, "外门弟子");
  assert.equal(state.journal[0].title, "夺魁 · 外门魁首");
  assert.match(await page.locator(".adventurer-head").textContent(), /修士 · 外门魁首/);
  assert.equal(await page.locator("[data-sect-card='waimen']").evaluate((el) => el.classList.contains("is-complete")), true);
  assert.match(await page.locator("[data-sect-card='waimen'] .chapter-btn").textContent(), /已夺魁/);
  assert.equal(await page.locator("[data-sect-card='waimen'] .chapter-btn").isDisabled(), true);
  assert.equal(await page.locator(".sect-rank-card").evaluate((el) => el.getAttribute("data-sect-rank")), "outer");
  assert.match(await page.locator(".sect-rank-card").textContent(), /外门弟子/);
  assert.equal(await page.locator("#advBadge").isVisible(), true);
  await closeWithCleanErrors(ctx);
});

test("旧存档迁移：进入游戏先补选词条，按经历境界补齐属性点", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  const legacy = makeSave((s, now) => {
    s.createdAt = now - 4 * 86400000;
    s.realm = 5;
    s.qi = 900;
    s.herbs = 12;
    s.lastTick = now - 2 * 3600 * 1000;
  });
  delete legacy.attrs;
  delete legacy.attrEarned;
  delete legacy.traits;
  delete legacy.adventure;
  delete legacy.sect;
  legacy.version = 5;
  delete legacy.cultivating;
  await seed(page, legacy, true);
  await page.waitForSelector(".offline-modal");
  assert.match(await page.locator("#offlineTitle").textContent(), /闭关归来/);
  await page.locator(".offline-modal .primary-btn").click();
  await page.waitForSelector(".origin-modal");
  assert.equal(await page.locator(".offline-modal").count(), 0);
  await completeOrigin(page);
  const state = await saved(page);
  assert.equal(state.realm, 5, "旧存档境界保留");
  assert.equal(state.traits.chosen, true);
  assert.equal(state.attrEarned, Game.attrPointsByRealm(5));
  assert.equal(state.attrs.free, Game.attrPointsByRealm(5), "旧存档无已分配属性，全部补发为未分配点");
  assert.deepEqual(state.adventure.gifted, { qinglan: false, heishui: false, jianzhong: false, yunmeng: false, guixu: false, tianmen: false });
  assert.equal(state.adventure.progress, undefined);
  assert.equal(state.adventure.clears, undefined);
  assert.deepEqual(state.sect.progress, { waimen: 0, neimen: 0, zhenzhuan: 0, shouxi: 0, zhanglao: 0 });
  assert.ok(state.qi >= 900);
  assert.ok(state.herbs >= 12);
  assert.equal(await page.locator("#advBadge").isVisible(), true);
  assert.equal(await page.locator("#advBadge").textContent(), String(Game.attrPointsByRealm(5)));
  await nav(page, "adventure");
  assert.equal(await page.locator("[data-chapter-card]").count(), 6);
  assert.equal(await page.locator("[data-chapter-card='qinglan']").evaluate((el) => el.classList.contains("is-current")), true);
  // 旧档境界炼气六层：青岚山与黑水泽都直接可按等级进入，不用先了结前一图。
  assert.equal(await page.locator("[data-chapter-card='heishui'] [data-action='explore-adventure']").isEnabled(), true);
  const locked = page.locator("[data-chapter-card='jianzhong'] [data-action='explore-adventure']");
  assert.equal(await locked.isDisabled(), true);
  assert.match(await locked.textContent(), /炼气八层开启/);
  assert.equal(await page.locator("[data-chapter-card='heishui']").evaluate((el) => el.classList.contains("is-current")), true);
  assert.equal(state.version, 6);
  assert.equal(state.cultivating, true, "旧档没有停功字段，读入后默认仍在打坐");
  assert.equal(state.sect.contribution, 0);
  assert.equal(Game.getSectRank(state).name, "记名弟子");
  assert.equal(state.formation.level, 0);
  assert.equal(state.stones, 0);
  await closeWithCleanErrors(ctx);
});

test("高境界与多视口：五页、人物栏目、洞府两别院、宗门与云游无横向溢出，截图留档", async () => {
  function richSave() {
    return makeSave((s, now, e) => {
      s.createdAt = now - 17 * 86400000;
      s.realm = 12;
      s.qi = 2345678;
      s.herbs = 128;
      s.stones = 2400;
      s.formation.level = 6;
      s.cultivation = e.REALMS[12].threshold * 0.36;
      s.upgrades = { breathing: 18, marrow: 10, turtle: 6, dayan: 4 };
      s.pills.qi = 12; s.pills.insight = 8;
      s.traits.id = "huigen";
      s.attrs = { free: 5, physique: 7, spirit: 6, sense: 7, agility: 3 };
      s.attrEarned = e.Game.attrPointsByRealm(12);
      s.adventure.gifted = { qinglan: true, heishui: true, jianzhong: false, yunmeng: false, guixu: false, tianmen: false };
      s.adventure.attempts = 8; s.adventure.wins = 8; s.adventure.explorations = 12; s.adventure.flees = 2;
      s.adventure.trainings = 6; s.adventure.seeks = 5; s.adventure.fortunes = 2;
      s.adventure.trainReadyAt = now - 1000; s.adventure.seekReadyAt = now - 1000;
      s.sect.progress = { waimen: 3, neimen: 1, zhenzhuan: 0, shouxi: 0, zhanglao: 0 };
      s.sect.attempts = 4; s.sect.wins = 4; s.sect.clears = 1;
      s.sect.contribution = 62; s.sect.earnedContribution = 130; s.sect.tasksCompleted = 4;
      s.sect.tasks.patrol = { active: true, progress: 1 };
      s.sect.tasks.forage = { active: true, progress: 1 };
      s.arts.learned = ["qi_blade", "spring_heal", "tortoise_guard"];
      s.arts.equipped = ["spring_heal", "tortoise_guard"];
      s.treasures.owned = ["bamboo_charm", "spirit_seal", "redfox_tassel", "blackwater_scale", "outer_jade_token", "sect_crest", "legacy_sword", "danxia_gourd"];
      s.treasures.equipped = { weapon: "legacy_sword", armor: "blackwater_scale", accessory: "redfox_tassel" };
      s.garden.level = 4; s.garden.harvests = 55;
      s.garden.plots = [
        { plantedAt: now - 120000, readyAt: now - 5000 },
        { plantedAt: now - 30000, readyAt: now + 56000 },
        { plantedAt: null, readyAt: null }
      ];
      s.travel.discovered = { shandong: 4, gudu: 2, yunmeng: 1, guixu: 0 };
      s.travel.trips = 7;
      s.travel.active = { id: "gudu", startedAt: now - 300000, endsAt: now + 420000 };
      s.flags.guideDismissed = true;
      s.taps = 12345; s.breakthroughs = 12;
      e.Game.addJournal(s, "realm", "破境 · 金丹初期", REALMS[12].quote, now - 2 * 3600 * 1000, "破境");
      e.Game.addJournal(s, "travel", "见闻 · 残桥", TRAVELS[1].notes[2].text, now - 5 * 3600 * 1000, "落霞古渡");
      e.Game.addJournal(s, "pill", "丹成 · 结金丹", "一点金性，凝作丹田明珠。", now - 9 * 3600 * 1000, "丹房");
      e.Game.addJournal(s, "adventure", "初猎 · 黑水泽", e.MAPS[1].giftText, now - 14 * 3600 * 1000, "山外初猎");
      e.Game.addJournal(s, "sect", "夺魁 · 外门魁首", e.SECT_TIERS[0].outro, now - 20 * 3600 * 1000, "宗门大比");
    });
  }

  async function checkLayout(page, pageName, label) {
    const layout = await page.evaluate((currentTab) => {
      const pageEl = document.querySelector(`.page[data-page="${currentTab}"]`);
      const main = document.querySelector("#mainScroll");
      const bad = [...pageEl.querySelectorAll("button")]
        .filter((b) => b.offsetParent !== null)
        .map((b) => ({ action: b.getAttribute("data-action"), rect: b.getBoundingClientRect() }))
        .filter((x) => x.rect.left < -1 || x.rect.right > innerWidth + 1);
      return {
        docOverflow: document.documentElement.scrollWidth - innerWidth,
        pageOverflow: pageEl.scrollWidth - pageEl.clientWidth,
        mainOverflow: main.scrollWidth - main.clientWidth,
        badButtons: bad.map((b) => b.action)
      };
    }, pageName);
    assert.ok(layout.docOverflow <= 1, `${label}: 文档横向溢出 ${layout.docOverflow}`);
    assert.ok(layout.pageOverflow <= 1, `${label}: 页面横向溢出 ${layout.pageOverflow}`);
    assert.ok(layout.mainOverflow <= 1, `${label}: 主区横向溢出 ${layout.mainOverflow}`);
    assert.deepEqual(layout.badButtons, [], `${label}: 按钮超出视口`);
  }

  const viewports = [{ width: 360, height: 740 }, { width: 393, height: 851 }, { width: 430, height: 932 }];
  for (const vp of viewports) {
    const ctx = await openPage({ viewport: vp });
    const { page } = ctx;
    await seed(page, richSave());
    const wide = vp.width === 393;

    await nav(page, "practice");
    await checkLayout(page, "practice", `${vp.width}px 修行`);
    if (wide) {
      assert.equal(await page.locator("#realmName").textContent(), "金丹初期");
      assert.match(await page.locator("#breakLabel").textContent(), /尚需/);
      assert.ok((await page.locator("#cultValue").textContent()).length > 0);
      await screenshot(page, "rich-393-practice.png");
    }
    if (vp.width === 360) await screenshot(page, "rich-360-practice.png");

    await nav(page, "character");
    assert.equal(await page.locator("#characterTitle").textContent(), "人物");
    for (const ptab of ["overview", "techniques", "arts", "treasures"]) {
      await page.locator(`[data-action="panel-tab"][data-tab="${ptab}"]`).click();
      await settle(page, 180);
      await checkLayout(page, "character", `${vp.width}px 人物/${ptab}`);
      if (wide) {
        if (ptab === "overview") assert.match(await page.locator(".character-card .profile-head").textContent(), /外门魁首/);
        if (ptab === "techniques") {
          assert.equal(await page.locator("#upgradeList .upgrade-card").count(), 4);
          assert.match(await page.locator("[data-upgrade-card='turtle'] [data-upgrade-level]").textContent(), /第 6 重/);
          assert.match(await page.locator("#techniqueSpeedBanner").textContent(), /×/);
        }
        if (ptab === "treasures") {
          assert.match(await page.locator("#panelBody").textContent(), /已得 8 \/ 22/);
        }
        await screenshot(page, `rich-393-character-${ptab}.png`);
      }
      if (vp.width === 360 && ptab === "overview") await screenshot(page, "rich-360-character.png");
    }

    await nav(page, "cave");
    await checkLayout(page, "cave", `${vp.width}px 洞府/选择`);
    assert.equal(await page.locator("[data-action='cave-mode']").count(), 2);
    await page.locator("[data-action='cave-mode'][data-mode='cultivation']").click();
    await settle(page, 200);
    await checkLayout(page, "cave", `${vp.width}px 洞府/修炼`);
    if (wide) {
      assert.equal(await page.locator("[data-plot][data-stage='ready']").count(), 1);
      assert.equal(await page.locator("[data-plot][data-stage='growing']").count(), 1);
      assert.equal(await page.locator("[data-plot][data-stage='empty']").count(), 1);
      assert.match(await page.locator("[data-garden-tag]").textContent(), /每畦 3 株/);
      await screenshot(page, "rich-393-cave-cultivation.png");
    }
    if (vp.width === 360) await screenshot(page, "rich-360-cave.png");
    await page.locator("[data-action='cave-mode'][data-mode='choose']").click();
    await settle(page, 160);
    await page.locator("[data-action='cave-mode'][data-mode='forge']").click();
    await settle(page, 200);
    await checkLayout(page, "cave", `${vp.width}px 洞府/炼器`);
    assert.equal(await page.locator("[data-forge-card]").count(), 4);
    assert.equal(await page.locator("[data-action='craft-pill']").count(), 2, "炼丹保留在炼器页");
    if (wide) await screenshot(page, "rich-393-cave-forge.png");
    if (vp.width === 360) await screenshot(page, "rich-360-cave-forge.png");

    await nav(page, "sect");
    await checkLayout(page, "sect", `${vp.width}px 宗门`);
    for (const sectTab of ["tasks", "shop", "duels"]) {
      await page.locator(`[data-action="sect-tab"][data-tab="${sectTab}"]`).click();
      await settle(page, 200);
      await checkLayout(page, "sect", `${vp.width}px 宗门/${sectTab}`);
      if (wide) {
        if (sectTab === "tasks") {
          assert.match(await page.locator(".sect-rank-card").textContent(), /内门弟子/);
          assert.equal(await page.locator(".sect-task").count(), 5);
          await screenshot(page, "rich-393-sect-tasks.png");
        } else if (sectTab === "shop") {
          assert.equal(await page.locator("[data-shop-item]").count(), 5);
          await screenshot(page, "rich-393-sect-shop.png");
        } else {
          assert.equal(await page.locator("[data-sect-card]").count(), 5);
          assert.equal(await page.locator("[data-sect-card='waimen']").evaluate((el) => el.classList.contains("is-complete")), true);
          assert.equal(await page.locator("[data-sect-card='neimen']").evaluate((el) => el.classList.contains("is-current")), true);
          assert.match(await page.locator("[data-sect-card='neimen'] .chapter-btn").textContent(), /再登擂台/);
          assert.match(await page.locator("[data-sect-card='zhenzhuan'] .chapter-btn").textContent(), /先夺前魁/);
          await screenshot(page, "rich-393-sect.png");
        }
      }
    }
    if (wide) await screenshot(page, "rich-393-sect.png");

    await nav(page, "adventure");
    await checkLayout(page, "adventure", `${vp.width}px 历练/山外地图`);
    if (wide) {
      assert.match(await page.locator(".adventurer-head").textContent(), /修士 · 外门魁首/);
      assert.match(await page.locator(".adventurer-head").textContent(), /慧根/);
      assert.equal(await page.locator("[data-adv-points]").textContent(), "可分配 5 点");
      assert.equal(await page.locator("[data-adv-attr='sense']").textContent(), "9", "神识 7 点 + 慧根 2 点");
      assert.equal(await page.locator("[data-chapter-card]").count(), 6);
      assert.equal(await page.locator("[data-chapter-card='qinglan']").evaluate((el) => el.classList.contains("is-gifted")), true);
      assert.equal(await page.locator("[data-chapter-card='jianzhong']").evaluate((el) => el.classList.contains("is-current")), true);
      assert.match(await page.locator("[data-chapter-card='jianzhong']").textContent(), /地图等级 Lv\.7/);
      assert.match(await page.locator("[data-chapter-card='jianzhong'] [data-loc-hunt-note]").textContent(), /随机遇怪 · Lv\.7–9/);
      assert.equal(await page.locator("[data-chapter-card='jianzhong'] .map-monster-chip").count(), 4);
      const lockedNext = page.locator("[data-chapter-card='guixu']");
      assert.equal(await lockedNext.locator("[data-action='explore-adventure']").isDisabled(), true);
      assert.match(await lockedNext.locator("[data-action='explore-adventure']").textContent(), /金丹中期开启/);
      await screenshot(page, "rich-393-adventure.png");
    }
    await page.locator('[data-action="adventure-mode"][data-mode="travel"]').click();
    await settle(page, 200);
    await checkLayout(page, "adventure", `${vp.width}px 历练/云游`);
    if (wide) {
      assert.match(await page.locator("#journeyCard").textContent(), /落霞古渡/);
      assert.match(await page.locator("[data-discovery-count]").first().textContent(), /4 \/ 4/);
      await screenshot(page, "rich-393-travel.png");
    }
    if (vp.width === 360) await screenshot(page, "rich-360-travel.png");
    await closeWithCleanErrors(ctx);
  }
});

async function panelStats(page) {
  return page.locator("[data-profile-stats] .panel-stat").evaluateAll((nodes) => {
    const out = {};
    for (const node of nodes) out[node.children[0].textContent] = node.children[1].textContent;
    return out;
  });
}

test("个人面板：顶栏入口、根骨加点、术法运转与宝物更换", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave((s) => {
    s.realm = 1;
    s.traits.id = "swordbone";
    s.attrs = { free: 1, physique: 2, spirit: 3, sense: 1, agility: 1 };
    s.attrEarned = 8;
    s.qi = 200;
    s.arts.learned = ["qi_blade", "spring_heal", "tortoise_guard"];
    s.arts.equipped = ["qi_blade", "spring_heal"];
    s.treasures.owned = ["bamboo_charm", "spirit_seal", "redfox_tassel"];
    s.treasures.equipped = { weapon: null, armor: "bamboo_charm", accessory: "redfox_tassel" };
    s.adventure.gifted.qinglan = true;
    s.adventure.wins = 3; s.adventure.attempts = 3;
    s.adventure.explorations = 5; s.adventure.flees = 2;
  }));
  await nav(page, "adventure");
  assert.equal(await page.locator(".adventurer-card .panel-link").isVisible(), true);
  await page.locator(".adventurer-card .panel-link").click();
  await settle(page, 200);
  assert.equal(await page.locator('.page[data-page="character"]').isVisible(), true, "人物面板是独立页面");
  assert.equal(await page.locator(".profile-modal").count(), 0, "个人面板不再以弹层打开");
  assert.equal(await page.locator("#profileTitle").textContent(), "无名散修");
  assert.equal(await page.locator("#profileBtn").isVisible(), true);
  await page.locator("#profileBtn").click();
  await settle(page, 200);
  assert.equal(await page.locator('.page[data-page="character"]').isVisible(), true);
  assert.equal(await page.locator(".modal-backdrop").count(), 0, "顶栏人物入口不弹窗");
  assert.equal(await page.locator("#profileTitle").textContent(), "无名散修");
  assert.match(await page.locator(".profile-sub").textContent(), /炼气二层/);
  assert.match(await page.locator(".profile-sub").textContent(), /剑骨/);
  assert.equal(await page.locator(".character-tabs .panel-tab").count(), 4);
  assert.equal(await page.locator(".character-tabs .panel-tab[aria-selected='true']").getAttribute("data-tab"), "overview");
  assert.equal(await page.locator(".panel-attr").count(), 4);
  assert.equal(await page.locator("[data-profile-attr='spirit']").textContent(), "5", "灵性 3 点 + 剑骨 2 点");
  assert.equal(await page.locator("[data-panel-free]").textContent(), "可分配 1 点");
  let stats = await panelStats(page);
  assert.equal(stats["气血上限"], "147", "体魄 2、炼气二层并计青竹护符 5% 气血");
  assert.equal(stats["攻击"], "37");
  assert.equal(stats["护体"], "6");
  assert.equal(stats["会心"], "8.6%", "基础 5.6% + 赤狐尾穗 3%");
  assert.equal(stats["会心伤害"], "×1.6");
  assert.equal(stats["闪避"], "1.5%");
  assert.equal(await page.locator(".tech-effect").count(), 4);
  assert.match(await page.locator(".tech-effect-list").textContent(), /吐纳诀第 0 重 · \+0% 修炼速度/);
  assert.match(await page.locator(".speed-breakdown").textContent(), /当前修炼速度×1\.00/, "基础 1.00；此角色尚未参悟功法与布阵");
  assert.equal(await page.locator("[data-profile-records] .panel-record").count(), 12);
  const recordText = await page.locator("[data-profile-records]").textContent();
  assert.match(recordText, /已探地图1 \/ 6/);
  assert.match(recordText, /遁走次数2/);
  assert.match(recordText, /已学术法3 \/ 7/);
  assert.match(recordText, /已得宝物3 \/ 22/);
  assert.match(recordText, /宗门品阶记名弟子/);
  assert.ok((await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, "个人面板不应横向溢出");
  await screenshot(page, "profile-overview.png");

  // 在人物页直接加点；页面应即时刷新并留在人物页。
  await page.locator("#characterContent [data-action='allocate-attr'][data-attr='spirit']").click();
  await settle(page, 220);
  assert.equal(await page.locator("[data-profile-attr='spirit']").textContent(), "6");
  assert.equal(await page.locator("[data-panel-free]").textContent(), "暂无空闲点");
  assert.equal(await page.locator('.page[data-page="character"]').isVisible(), true);
  assert.equal(await page.locator("#characterContent [data-action='allocate-attr']").first().isDisabled(), true);
  let state = await saved(page);
  assert.equal(state.attrs.spirit, 4);
  assert.equal(state.attrs.free, 0);
  stats = await panelStats(page);
  assert.equal(stats["攻击"], "40", "灵性再加 1 点后攻击应即时更新");
  await screenshot(page, "profile-attrs.png");

  // 术法：已运转两门；第三门直接运转会被拒绝；收功一门后可替换。
  await page.locator(".panel-tab[data-tab='arts']").click();
  await settle(page, 200);
  assert.equal(await page.locator("[data-profile-stats]").count(), 0);
  assert.equal(await page.locator(".art-entry").count(), 7);
  assert.equal(await page.locator(".art-entry.is-locked").count(), 4);
  assert.equal(await page.locator("[data-art-entry='qi_blade'] .entry-btn").textContent(), "收功");
  assert.equal(await page.locator("[data-art-entry='tortoise_guard'] .entry-btn").textContent(), "运转");
  assert.equal(await page.locator("[data-art-entry='star_sword'] .entry-btn").isDisabled(), true);
  assert.match(await page.locator(".equip-slots").textContent(), /引气剑诀.*青木回春诀/);
  await page.locator("[data-art-entry='tortoise_guard'] .entry-btn").click();
  await settle(page, 180);
  assert.match(await page.locator("#toast").textContent(), /术法栏已满，先收功一门/);
  state = await saved(page);
  assert.deepEqual(state.arts.equipped, ["qi_blade", "spring_heal"]);
  await page.locator("[data-art-entry='qi_blade'] .entry-btn").click();
  await settle(page, 180);
  state = await saved(page);
  assert.deepEqual(state.arts.equipped, ["spring_heal"]);
  assert.equal(await page.locator("[data-art-entry='qi_blade'] .entry-btn").textContent(), "运转");
  await page.locator("[data-art-entry='tortoise_guard'] .entry-btn").click();
  await settle(page, 180);
  state = await saved(page);
  assert.deepEqual(state.arts.equipped, ["spring_heal", "tortoise_guard"]);
  assert.equal(await page.locator("[data-art-entry='tortoise_guard'] .entry-btn").textContent(), "收功");
  assert.match(await page.locator(".equip-slots").textContent(), /青木回春诀.*玄龟护体诀/);
  await screenshot(page, "profile-arts.png");

  // 宝物：同类替换、卸下、再装备，面板应即时更新。
  await page.locator(".panel-tab[data-tab='treasures']").click();
  await settle(page, 200);
  assert.equal(await page.locator(".treasure-entry").count(), 3);
  assert.equal(await page.locator(".equip-slots.three .equip-slot").count(), 3);
  assert.match(await page.locator(".equip-slots.three").textContent(), /虚位以待.*青竹护符.*赤狐尾穗/);
  await page.locator("[data-action='toggle-treasure'][data-treasure='spirit_seal']").click();
  await settle(page, 180);
  state = await saved(page);
  assert.equal(state.treasures.equipped.accessory, "spirit_seal", "聚灵小印替换了饰物栏的赤狐尾穗");
  assert.equal(state.treasures.equipped.armor, "bamboo_charm");
  assert.equal(await page.locator("[data-treasure-entry='spirit_seal'] .entry-btn").textContent(), "卸下");
  assert.equal(await page.locator("[data-treasure-entry='redfox_tassel'] .entry-btn").textContent(), "装备");
  await page.locator("[data-action='toggle-treasure'][data-treasure='bamboo_charm']").click();
  await settle(page, 180);
  state = await saved(page);
  assert.equal(state.treasures.equipped.armor, null, "再次点击已装备的护身法宝应卸下");
  assert.equal(await page.locator(".equip-slots.three .equip-slot.is-empty").count(), 2, "法器与护身两栏为空");
  await page.locator("[data-action='toggle-treasure'][data-treasure='redfox_tassel']").click();
  await settle(page, 180);
  state = await saved(page);
  assert.equal(state.treasures.equipped.accessory, "redfox_tassel");
  assert.equal(state.treasures.equipped.weapon, null);
  assert.match(await page.locator(".equip-slots.three").textContent(), /虚位以待.*虚位以待.*赤狐尾穗/);
  await screenshot(page, "profile-treasures.png");

  await page.locator(".panel-tab[data-tab='overview']").click();
  await settle(page, 200);
  stats = await panelStats(page);
  assert.equal(stats["气血上限"], "140", "卸下青竹护符后失去 5% 气血");
  assert.equal(stats["攻击"], "40");
  assert.equal(stats["会心"], "8.6%", "赤狐尾穗仍提供 3% 会心");
  state = await saved(page);
  assert.deepEqual(state.arts.equipped, ["spring_heal", "tortoise_guard"]);
  assert.equal(state.treasures.equipped.accessory, "redfox_tassel");
  assert.equal(state.treasures.equipped.armor, null);
  await closeWithCleanErrors(ctx);
});

test("地图历练：随机遇怪后敛息退走，不扣资源、不发初猎馈赠", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave((s) => {
    s.realm = 1;
    s.attrs = { free: 0, physique: 2, spirit: 3, sense: 1, agility: 1 };
    s.attrEarned = 7;
    s.traits.id = "swordbone";
    s.qi = 100; s.herbs = 1;
  }));
  await nav(page, "adventure");
  const firstCard = page.locator("[data-chapter-card='qinglan']");
  const hunt = firstCard.locator("[data-action='explore-adventure']");
  assert.equal(await hunt.locator("[data-loc-hunt-note]").textContent(), "随机遇怪 · Lv.1–3");
  await hunt.click();
  await page.waitForSelector(".battle-modal");
  const firstEnemy = await page.locator("#battleIntroTitle").textContent();
  assert.ok(["赤尾小狐", "守谷山魈", "白面狐妖", "迷路月兔"].includes(firstEnemy), "应随机遇到青岚山妖兽池里的妖兽");
  assert.match(await page.locator(".battle-modal .modal-kicker").textContent(), /地图 Lv\.1 · 妖兽 Lv\.[1-3]/);
  assert.equal(await page.locator(".encounter-tip").isVisible(), true);
  await screenshot(page, "adventure-encounter.png");
  const qiBefore = (await saved(page)).qi;
  await page.locator("[data-action='flee-adventure']").click();
  await page.waitForFunction(() => !document.querySelector("#modalRoot").children.length);
  await settle(page, 200);
  assert.match(await page.locator("#toast").textContent(), /敛息退走，未动干戈/);
  let state = await saved(page);
  assert.equal(state.adventure.gifted.qinglan, false, "逃跑不触发初猎馈赠");
  assert.equal(state.adventure.progress, undefined);
  assert.equal(state.adventure.wins, 0);
  assert.equal(state.adventure.attempts, 0, "逃跑不算一场斗法");
  assert.equal(state.adventure.explorations, 1);
  assert.equal(state.adventure.flees, 1);
  assert.ok(state.qi >= qiBefore, "逃跑不扣灵气");
  assert.equal(state.herbs, 1, "逃跑不扣灵草");
  assert.equal(await firstCard.locator("[data-action='explore-adventure']").isEnabled(), true);
  assert.equal(await firstCard.locator("[data-loc-hunt-note]").textContent(), "随机遇怪 · Lv.1–3");

  await firstCard.locator("[data-action='explore-adventure']").click();
  await page.waitForSelector(".battle-modal");
  const secondEnemy = await page.locator("#battleIntroTitle").textContent();
  assert.ok(["赤尾小狐", "守谷山魈", "白面狐妖", "迷路月兔"].includes(secondEnemy));
  await page.locator("[data-action='fight-adventure']").click();
  await page.waitForSelector(".battle-result-modal");
  assert.equal(await page.locator("#battleResultTitle").textContent(), "初猎 · 青岚山", "逃跑后第一次获胜才发初猎馈赠");
  await page.locator(".battle-result-modal .primary-btn").click();
  await page.waitForFunction(() => !document.querySelector("#modalRoot").children.length);
  await settle(page, 180);
  state = await saved(page);
  assert.equal(state.adventure.gifted.qinglan, true);
  assert.equal(state.adventure.progress, undefined);
  assert.equal(state.adventure.wins, 1);
  assert.equal(state.adventure.attempts, 1);
  assert.equal(state.adventure.explorations, 2);
  assert.equal(state.adventure.flees, 1, "此前逃跑次数应保留");
  await closeWithCleanErrors(ctx);
});

test("修炼速度：初始 1，四卷功法只加修炼速度，功法页与个人面板显示一致", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave((s) => {
    s.realm = 3;
    s.attrs = { free: 0, physique: 2, spirit: 2, sense: 1, agility: 1 };
    s.attrEarned = 11;
    s.traits.id = "swordbone";
    s.upgrades = { breathing: 10, marrow: 6, turtle: 4, dayan: 0 };
    s.formation.level = 2;
  }));
  await nav(page, "character");
  await page.locator('[data-action="panel-tab"][data-tab="techniques"]').click();
  await settle(page);
  const banner = await page.locator("#techniqueSpeedBanner").textContent();
  assert.match(banner, /当前修炼速度×2\.86/, "1 + 吐纳诀 50% + 洗髓经 48% + 坐忘篇 48% + 二阶聚灵阵 40%");
  assert.match(banner, /功法 \+146%/);
  assert.match(banner, /聚灵阵 \+40%/);
  assert.equal(await page.locator("#resSpeed").textContent(), "×2.86");
  assert.equal(await page.locator("[data-upgrade-extra]").count(), 0, "功法不再显示战斗附加特效");
  assert.match(await page.locator("[data-upgrade-card='breathing'] .effect-line").textContent(), /修炼速度 ×2\.86 → ×2\.91（每重 \+5%）/);
  assert.match(await page.locator("[data-upgrade-card='marrow'] .effect-line").textContent(), /修炼速度 ×2\.86 → ×2\.94（每重 \+8%）/);
  assert.match(await page.locator("[data-upgrade-card='turtle'] .effect-line").textContent(), /修炼速度 ×2\.86 → ×2\.98（每重 \+12%）/);
  assert.match(await page.locator("[data-upgrade-card='turtle'] [data-upgrade-level]").textContent(), /第 4 重/);
  assert.match(await page.locator("[data-upgrade-card='dayan'] .effect-line").textContent(), /参悟后 · 修炼速度 ×2\.86 → ×3\.04（每重 \+18%）/);
  assert.match(await page.locator("[data-upgrade-card='dayan'] [data-action='buy-upgrade']").textContent(), /炼气七层开启/);
  await screenshot(page, "scrolls.png");
  await page.locator("#profileBtn").click();
  await settle(page, 180);
  await page.locator('[data-action="panel-tab"][data-tab="overview"]').click();
  await settle(page, 180);
  const techText = await page.locator(".tech-effect-list").textContent();
  assert.match(techText, /吐纳诀第 10 重 · \+50% 修炼速度/);
  assert.match(techText, /洗髓经第 6 重 · \+48% 修炼速度/);
  assert.match(techText, /坐忘篇第 4 重 · \+48% 修炼速度/);
  assert.match(techText, /大衍诀第 0 重 · \+0% 修炼速度/);
  const speedText = await page.locator(".speed-breakdown").textContent();
  assert.match(speedText, /当前修炼速度×2\.86/);
  assert.match(speedText, /功法 \+146%/);
  assert.match(speedText, /聚灵阵 2阶 \+40%/);
  const stats = await panelStats(page);
  assert.equal(stats["会心"], "5.6%", "功法不再增加会心");
  assert.equal(stats["护体"], "9", "功法不再增加护体");
  assert.equal(stats["攻击"], "49", "剑骨 +8% 攻击仍生效；功法不影响攻击");
  assert.equal(stats["闪避"], "0.5%", "功法不再增加闪避");
  assert.equal(stats["气血上限"], "184");
  await closeWithCleanErrors(ctx);
});

test("聚灵阵：花灵石自己布置或请阵师，修炼速度即时提升并有境界/灵石门槛", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave((s) => {
    s.realm = 1;
    s.stones = 1000;
    s.attrs = { free: 0, physique: 2, spirit: 2, sense: 2, agility: 1 };
    s.attrEarned = 7;
    s.traits.id = "swordbone";
  }));
  await nav(page, "cave");
  await page.locator('[data-action="cave-mode"][data-mode="cultivation"]').click();
  await settle(page);
  assert.equal(await page.locator("#resStones").textContent(), "1,000");
  assert.equal(await page.locator("#resSpeed").textContent(), "×1.00");
  assert.equal(await page.locator("[data-formation-bonus]").textContent(), "+0%");
  assert.match(await page.locator("#formationCard").textContent(), /尚未布置/);
  assert.match(await page.locator("#formationCard").textContent(), /一阶聚灵阵/);
  await page.locator('[data-action="build-formation"][data-method="self"]').click();
  await settle(page, 260);
  let state = await saved(page);
  assert.equal(state.formation.level, 1, "自己布置一阶聚灵阵");
  assert.equal(state.stones, 920);
  assert.ok(Math.abs(Game.getCultivationSpeed(state) - 1.2) < 1e-9);
  assert.equal(await page.locator("#resStones").textContent(), "920");
  assert.equal(await page.locator("#resSpeed").textContent(), "×1.20");
  assert.equal(await page.locator("[data-formation-bonus]").textContent(), "+20%");
  assert.match(await page.locator("#toast").textContent(), /阵成 · 一阶聚灵阵 · 亲自布置/);
  assert.equal(state.journal[0].title, "布阵 · 一阶聚灵阵");
  assert.equal(state.journal[0].type, "formation");
  // 二阶「自己布置」需炼气三层（当前炼气二层），但可花更多灵石请阵师。
  assert.equal(await page.locator('[data-action="build-formation"][data-method="self"]').isDisabled(), true);
  assert.equal(await page.locator('[data-action="build-formation"][data-method="hire"]').isEnabled(), true);
  assert.match(await page.locator("#formationCard").textContent(), /灵石 360 · 无境界门槛/);
  await page.locator('[data-action="build-formation"][data-method="hire"]').click();
  await settle(page, 260);
  state = await saved(page);
  assert.equal(state.formation.level, 2, "请阵师代布二阶聚灵阵");
  assert.equal(state.stones, 560);
  assert.ok(Math.abs(Game.getCultivationSpeed(state) - 1.4) < 1e-9);
  assert.equal(await page.locator("#resStones").textContent(), "560");
  assert.equal(await page.locator("#resSpeed").textContent(), "×1.40");
  assert.equal(await page.locator("[data-formation-bonus]").textContent(), "+40%");
  assert.match(await page.locator("#toast").textContent(), /阵成 · 二阶聚灵阵 · 请阵师代布/);
  assert.equal(state.journal[0].title, "布阵 · 二阶聚灵阵");
  assert.match(await page.locator("#formationCard").textContent(), /三阶聚灵阵/);
  assert.equal(await page.locator('[data-action="build-formation"][data-method="self"]').isDisabled(), true, "三阶自己布置需更高境界");
  assert.equal(await page.locator('[data-action="build-formation"][data-method="hire"]').isDisabled(), true, "三阶请阵师需 920 灵石，当前不足");
  await screenshot(page, "cave-formation.png");
  await closeWithCleanErrors(ctx);
});

test("地点历练：静修与寻宝各有奖励，弹层可收下，冷却期间按钮禁用且刷新后仍保留", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave((s) => {
    s.realm = 1;
    s.attrs = { free: 0, physique: 2, spirit: 3, sense: 1, agility: 1 };
    s.attrEarned = 7;
    s.traits.id = "swordbone";
    s.qi = 100; s.herbs = 1;
    s.upgrades = { breathing: 2, marrow: 0, turtle: 0, dayan: 0 };
  }));
  await nav(page, "adventure");
  const card = page.locator("[data-chapter-card='qinglan']");
  assert.equal(await card.locator('[data-action="train-location"]').isEnabled(), true);
  assert.equal(await card.locator('[data-action="seek-location"]').isEnabled(), true);
  const before = await saved(page);
  const beforeCult = before.cultivation;
  await card.locator('[data-action="train-location"]').click();
  await page.waitForSelector(".action-result-modal");
  await settle(page, 220);
  assert.equal(await page.locator("#actionResultTitle").textContent(), "静修所得");
  assert.match(await page.locator(".action-result-modal .modal-kicker").textContent(), /静修/);
  let chips = await page.locator(".action-result-modal .action-rewards .reward-pill").allTextContents();
  assert.ok(chips.some((t) => /^修为 \+/.test(t)), "静修应显示修为奖励");
  assert.ok(chips.some((t) => /^灵气 \+/.test(t)), "静修应显示灵气奖励");
  if (await page.locator(".action-result-modal .fortune-box").count()) {
    assert.match(await page.locator(".fortune-box .fortune-kicker").textContent(), /机缘 ·/);
    await screenshot(page, "location-fortune.png");
  }
  await screenshot(page, "location-train.png");
  await page.locator(".action-result-modal .primary-btn").click();
  await page.waitForFunction(() => !document.querySelector("#modalRoot").children.length);
  await settle(page, 200);
  let state = await saved(page);
  assert.equal(state.adventure.trainings, 1);
  assert.ok(state.adventure.trainReadyAt > Date.now(), "静修后开始 2 分钟调息");
  assert.ok(state.cultivation > beforeCult || state.cultivation === Game.getRequirement(state), "静修应增加修为（或已至当前境界上限）");
  assert.equal(await card.locator('[data-action="train-location"]').isDisabled(), true);
  assert.match(await card.locator("[data-loc-cd='train']").textContent(), /调息/);
  assert.match(await card.locator("[data-loc-cd='train']").textContent(), /^调息 \d/);
  assert.equal(await card.locator('[data-action="seek-location"]').isEnabled(), true, "寻宝冷却与静修独立");

  const stonesBefore = state.stones;
  await card.locator('[data-action="seek-location"]').click();
  await page.waitForSelector(".action-result-modal");
  await settle(page, 220);
  assert.equal(await page.locator("#actionResultTitle").textContent(), "寻宝归来");
  chips = await page.locator(".action-result-modal .action-rewards .reward-pill").allTextContents();
  assert.ok(chips.some((t) => /^灵石 \+/.test(t)), "寻宝必得灵石");
  await screenshot(page, "location-seek.png");
  await page.locator(".action-result-modal .primary-btn").click();
  await page.waitForFunction(() => !document.querySelector("#modalRoot").children.length);
  await settle(page, 200);
  state = await saved(page);
  assert.equal(state.adventure.seeks, 1);
  assert.ok(state.adventure.seekReadyAt > Date.now(), "寻宝后开始 3 分钟气机恢复");
  assert.ok(state.stones > stonesBefore, "寻宝必得灵石");
  assert.equal(await card.locator('[data-action="seek-location"]').isDisabled(), true);
  assert.match(await card.locator("[data-loc-cd='seek']").textContent(), /气机未定/);

  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("html[data-ready='true']");
  await settle(page, 300);
  await nav(page, "adventure");
  assert.equal(await page.locator("[data-chapter-card='qinglan'] [data-action='train-location']").isDisabled(), true, "刷新后静修冷却仍保留");
  assert.match(await page.locator("[data-chapter-card='qinglan'] [data-loc-cd='seek']").textContent(), /气机未定/);
  await closeWithCleanErrors(ctx);
});

test("宗门：弟子品阶、接取与交差任务、贡献阁兑换宝物", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave((s) => {
    s.realm = 2;
    s.traits.id = "swordbone";
    s.attrs = { free: 0, physique: 2, spirit: 3, sense: 1, agility: 1 };
    s.attrEarned = 9;
    s.sect.earnedContribution = 70;
    s.sect.contribution = 50;
    s.sect.clears = 1;
    s.sect.progress.waimen = 3;
    s.sect.wins = 3; s.sect.attempts = 3;
    s.sect.tasks.forage = { active: true, progress: 1 };
    s.sect.tasks.patrol = { active: true, progress: 2 };
  }));
  await nav(page, "sect");
  assert.equal(await page.locator(".sect-rank-card").getAttribute("data-sect-rank"), "outer");
  assert.match(await page.locator(".sect-rank-card").textContent(), /外门弟子/);
  assert.match(await page.locator(".sect-rank-next").textContent(), /内门弟子/);
  const forage = page.locator("[data-task-card='forage']");
  assert.match(await forage.locator(".sect-task-status").textContent(), /可交差/);
  assert.match(await forage.locator(".task-btn").textContent(), /交差 · \+12 贡献/);
  await forage.locator(".task-btn").click();
  await settle(page, 240);
  let state = await saved(page);
  assert.equal(state.sect.contribution, 62, "50 + 任务贡献 12");
  assert.equal(state.sect.earnedContribution, 82, "累计贡献达到 80");
  assert.equal(state.sect.tasks.forage.active, false);
  assert.equal(state.sect.tasksCompleted, 1);
  assert.equal(state.journal[0].title, "交差 · 入山寻宝");
  assert.equal(state.journal[0].type, "task");
  assert.equal(await page.locator(".sect-rank-card").getAttribute("data-sect-rank"), "inner");
  assert.match(await page.locator(".sect-rank-card").textContent(), /内门弟子/);
  assert.match(await page.locator("#toast").textContent(), /晋升内门弟子/);
  await screenshot(page, "sect-tasks.png");

  const study = page.locator("[data-task-card='study']");
  assert.equal(await study.locator(".task-btn").textContent(), "接取");
  await study.locator(".task-btn").click();
  await settle(page, 200);
  state = await saved(page);
  assert.equal(state.sect.tasks.study.active, true);
  assert.equal(state.sect.tasks.study.progress, 0);
  assert.equal(await study.locator(".task-btn").isDisabled(), true);
  assert.match(await study.locator(".sect-task-status").textContent(), /进行中 0 \/ 1/);

  await page.locator('[data-action="sect-tab"][data-tab="shop"]').click();
  await settle(page, 220);
  assert.equal(await page.locator("[data-shop-item]").count(), 5);
  assert.equal(await page.locator("[data-shop-item='sect_crest'] [data-action='exchange-treasure']").isEnabled(), true);
  await page.locator("[data-shop-item='sect_crest'] [data-action='exchange-treasure']").click();
  await settle(page, 240);
  state = await saved(page);
  assert.equal(state.sect.contribution, 2, "62 - 青岚宗徽 60");
  assert.equal(state.sect.earnedContribution, 82, "消费不影响累计贡献");
  assert.ok(state.treasures.owned.includes("sect_crest"));
  assert.equal(state.treasures.equipped.accessory, "sect_crest", "空余饰物栏自动佩戴兑换的宝物");
  assert.equal(state.journal[0].title, "兑换 · 青岚宗徽");
  assert.equal(state.journal[0].type, "exchange");
  assert.equal(await page.locator("[data-shop-item='sect_crest'] [data-action='exchange-treasure']").isDisabled(), true);
  assert.equal(await page.locator("[data-shop-item='sect_crest'] .entry-btn").textContent(), "已拥有");
  assert.match(await page.locator("[data-shop-item='legacy_sword'] .entry-btn").textContent(), /贡献不足/);
  await screenshot(page, "sect-shop.png");
  await closeWithCleanErrors(ctx);
});

test("地图选择：境界足够时可自由选择高等级地图，随机遇怪只来自该地图的妖兽池", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave((s, now, e) => {
    s.realm = 7;
    s.traits.id = "swordbone";
    s.attrs = { free: 0, physique: 5, spirit: 6, sense: 4, agility: 4 };
    s.attrEarned = e.Game.attrPointsByRealm(7);
  }));
  await nav(page, "adventure");
  assert.equal(await page.locator("[data-chapter-card]").count(), 6);
  const qinglan = page.locator("[data-chapter-card='qinglan']");
  const heishui = page.locator("[data-chapter-card='heishui']");
  const jianzhong = page.locator("[data-chapter-card='jianzhong']");
  assert.equal(await qinglan.evaluate((el) => el.classList.contains("is-current")), true, "青岚山尚未初猎");
  assert.equal(await heishui.evaluate((el) => el.classList.contains("is-current")), true, "境界够即可直接选择黑水泽");
  assert.equal(await jianzhong.evaluate((el) => el.classList.contains("is-current")), true, "落霞古战场也按境界直接开放");
  assert.equal(await page.locator("[data-chapter-card='yunmeng']").evaluate((el) => el.classList.contains("is-locked")), true);
  assert.match(await heishui.locator(".map-facts").textContent(), /地图等级 Lv\.4/);
  assert.match(await heishui.locator(".map-facts").textContent(), /妖兽等级 Lv\.4–6/);
  assert.match(await heishui.locator(".chapter-reward").textContent(), /初猎馈赠 · 属性点 \+1 · 灵石 \+120 · 灵气 \+900 · 青元草 \+5/);
  assert.equal(await heishui.locator(".map-monster-chip").count(), 4);
  assert.equal(await heishui.locator("[data-loc-hunt-note]").textContent(), "随机遇怪 · Lv.4–6");

  const map = engine.MAP_BY_ID.heishui;
  const names = map.monsters.map((enemy) => enemy.name);
  await heishui.locator("[data-action='explore-adventure']").click();
  await page.waitForSelector(".battle-modal");
  const enemyName = await page.locator("#battleIntroTitle").textContent();
  assert.ok(names.includes(enemyName), "选择黑水泽后只能遇见黑水泽的妖兽，实际 " + enemyName);
  assert.ok(!["赤尾小狐", "守谷山魈", "白面狐妖", "迷路月兔"].includes(enemyName));
  assert.match(await page.locator(".battle-modal .modal-kicker").textContent(), /魔兽山野 · 毒瘴泽地 · 地图 Lv\.4 · 妖兽 Lv\.[4-6]/);
  await page.locator("[data-action='fight-adventure']").click();
  await page.waitForSelector(".battle-result-modal");
  assert.equal(await page.locator("#battleResultTitle").textContent(), "初猎 · 黑水泽");
  const rewards = await page.locator(".battle-reward-line").textContent();
  assert.match(rewards, /属性点 \+1/);
  assert.match(rewards, /初猎灵石 \+120/);
  assert.match(rewards, /灵石 \+22/);
  assert.match(rewards, /战利灵气 \+45/);
  assert.match(rewards, /灵气 \+900/);
  assert.match(rewards, /青元草 \+5/);
  assert.match(rewards, /术法 · 玄龟护体诀/);
  assert.match(rewards, /宝物 · 玄水鳞甲/);
  await page.locator(".battle-result-modal .primary-btn").click();
  await page.waitForFunction(() => !document.querySelector("#modalRoot").children.length);
  await settle(page, 220);
  const state = await saved(page);
  assert.equal(state.adventure.gifted.heishui, true);
  assert.equal(state.adventure.gifted.qinglan, false, "没有先初猎青岚山，也能独立领取黑水泽的初猎馈赠");
  assert.equal(state.adventure.progress, undefined);
  assert.equal(state.adventure.clears, undefined);
  assert.equal(state.adventure.wins, 1);
  assert.ok(state.arts.learned.includes("tortoise_guard"));
  assert.ok(state.treasures.owned.includes("blackwater_scale"));
  assert.equal(await heishui.evaluate((el) => el.classList.contains("is-gifted")), true);
  assert.equal(await qinglan.evaluate((el) => el.classList.contains("is-current")), true, "未选择的青岚山保持待初猎");
  assert.match(await page.locator('[data-action="adventure-mode"][data-mode="adventure"] .subnav-count').textContent(), /1\/6/);
  await screenshot(page, "adventure-map-heishui.png");
  await closeWithCleanErrors(ctx);
});

test("首页主视觉：修士盘膝打坐，灵气光点与流带不断汇入丹田，切页时暂停", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave(() => {}));
  assert.match(await page.locator(".hero-art").getAttribute("aria-label"), /修士[^"]*盘膝打坐[^"]*灵气[^"]*丹田/);
  assert.equal(await page.locator(".meditator .meditator-body").count(), 1);
  assert.equal(await page.locator(".meditator .meditator-hands").count(), 1);
  assert.equal(await page.locator(".dantian-glow").count(), 1);
  assert.equal(await page.locator(".qi-stream").count(), 8);
  assert.equal(await page.locator("#qiFlow .qi-mote-flow").count(), 28, "应生成向丹田汇聚的灵气光点");
  const positions = () => page.evaluate(() => Array.prototype.slice.call(document.querySelectorAll("#qiFlow .qi-mote-flow"), 0, 8)
    .map((node) => [node.getAttribute("cx"), node.getAttribute("cy"), node.getAttribute("opacity")]));
  const before = await positions();
  const dashBefore = await page.locator(".qi-stream").first().evaluate((node) => getComputedStyle(node).strokeDashoffset);
  assert.equal(await page.locator(".meditator-body").evaluate((node) => getComputedStyle(node).animationName), "meditatorBreathe");
  await settle(page, 650);
  const after = await positions();
  const dashAfter = await page.locator(".qi-stream").first().evaluate((node) => getComputedStyle(node).strokeDashoffset);
  assert.notDeepEqual(before, after, "灵气光点应持续移动");
  assert.notEqual(dashBefore, dashAfter, "灵气流带应持续流动");
  await screenshot(page, "home-v15-cultivator.png");

  await nav(page, "character");
  await settle(page, 250);
  const pausedA = await positions();
  await settle(page, 500);
  const pausedB = await positions();
  assert.deepEqual(pausedA, pausedB, "离开修行页后应停止刷新光点，避免浪费性能");
  await nav(page, "practice");
  await settle(page, 450);
  const resumed = await positions();
  assert.notDeepEqual(pausedB, resumed, "回到修行页后光点应继续汇聚");
  await closeWithCleanErrors(ctx);
});

test("首页主视觉尊重减少动态偏好：光点静止、流带不持续动画", async () => {
  const ctx = await openPage({ reducedMotion: "reduce" });
  const { page } = ctx;
  await seed(page, makeSave(() => {}));
  assert.equal(await page.locator("#qiFlow .qi-mote-flow").count(), 28, "减少动态时仍应显示静态灵气光点");
  const positions = () => page.evaluate(() => Array.prototype.slice.call(document.querySelectorAll("#qiFlow .qi-mote-flow"), 0, 6)
    .map((node) => [node.getAttribute("cx"), node.getAttribute("cy")]));
  const before = await positions();
  await settle(page, 500);
  const after = await positions();
  assert.deepEqual(before, after, "减少动态时不应持续刷新光点位置");
  const animation = await page.locator(".qi-stream").first().evaluate((node) => {
    const style = getComputedStyle(node);
    return { name: style.animationName, duration: style.animationDuration, iterations: style.animationIterationCount };
  });
  assert.equal(animation.name, "qiStream");
  assert.ok(parseFloat(animation.duration) <= 0.001, "减少动态时 CSS 动画应被压缩到可忽略的时长");
  assert.equal(animation.iterations, "1");
  await closeWithCleanErrors(ctx);
});

test("停功与续修：洞府布阵后停功，回修行页手动继续，吐纳也可恢复", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave((s) => {
    s.realm = 2;
    s.stones = 1000;
    s.qi = 500;
    s.attrs = { free: 0, physique: 2, spirit: 3, sense: 2, agility: 2 };
    s.attrEarned = 9;
    s.traits.id = "swordbone";
  }));
  const motePositions = () => page.evaluate(() => Array.from(document.querySelectorAll("#qiFlow .qi-mote-flow"), (node) => [node.getAttribute("cx"), node.getAttribute("cy")]));
  assert.equal((await saved(page)).cultivating, true);
  const activeA = await motePositions();
  await settle(page, 600);
  assert.notDeepEqual(await motePositions(), activeA, "打坐时灵气光点在汇聚");

  await nav(page, "cave");
  assert.equal(await page.locator("[data-action='cave-mode']").count(), 2, "进洞府先选修炼或炼器");
  await page.locator("[data-action='cave-mode'][data-mode='cultivation']").click();
  await settle(page, 200);
  await page.locator("[data-action='build-formation'][data-method='self']").click();
  await settle(page, 300);
  let state = await saved(page);
  assert.equal(state.formation.level, 1);
  assert.equal(state.stones, 920);
  assert.equal(state.cultivating, false, "布置聚灵阵后应停功");

  await nav(page, "practice");
  await settle(page, 250);
  assert.equal(await page.locator(".hero-wrap").evaluate((el) => el.classList.contains("is-paused")), true);
  assert.equal(await page.locator("#meditationState").isDisabled(), false, "停功后可以手动继续修炼");
  assert.match(await page.locator("#meditationState").textContent(), /已停功 · 点此继续修炼/);
  assert.equal(await page.locator("#resQiRate").textContent(), "+0 / 息");
  assert.equal(await page.locator("#cultRate").textContent(), "+0");
  assert.match(await page.locator("#cultSpeed").textContent(), /×1\.20 · 已停功/, "修炼速度账目仍在，但已停功");
  const pausedA = await motePositions();
  const qiBefore = (await saved(page)).qi;
  await settle(page, 650);
  assert.deepEqual(await motePositions(), pausedA, "停功后光点不再飞向丹田");
  assert.ok(Math.abs((await saved(page)).qi - qiBefore) < 0.01, "停功期间不再自行聚气");
  await screenshot(page, "home-v16-paused.png");

  await page.locator("#meditationState").click();
  await settle(page, 450);
  state = await saved(page);
  assert.equal(state.cultivating, true, "点继续修炼恢复");
  assert.equal(await page.locator(".hero-wrap").evaluate((el) => el.classList.contains("is-paused")), false);
  assert.equal(await page.locator("#meditationState").isDisabled(), true);
  assert.notEqual(await page.locator("#resQiRate").textContent(), "+0 / 息");
  const resumedA = await motePositions();
  await settle(page, 550);
  assert.notDeepEqual(await motePositions(), resumedA, "恢复后灵气继续汇聚");

  // 再做一次外事（请阵师布二阶阵）→ 再次停功；轻触吐纳珠也能恢复。
  await nav(page, "cave");
  await page.locator("[data-action='cave-mode'][data-mode='cultivation']").click();
  await settle(page, 180);
  await page.locator("[data-action='build-formation'][data-method='hire']").click();
  await settle(page, 300);
  state = await saved(page);
  assert.equal(state.formation.level, 2);
  assert.equal(state.cultivating, false);
  await nav(page, "practice");
  await settle(page, 250);
  assert.equal(await page.locator("#meditationState").isDisabled(), false);
  await tapBreath(page, 1);
  await settle(page, 400);
  state = await saved(page);
  assert.equal(state.cultivating, true, "轻触吐纳珠也会恢复修炼");
  assert.equal(state.taps, 1);
  assert.equal(await page.locator(".hero-wrap").evaluate((el) => el.classList.contains("is-paused")), false);
  await closeWithCleanErrors(ctx);
});

test("炼器：洞府→炼器，以灵石青元草打造青岚桃木剑，自动佩戴并校验材料与重复打造", async () => {
  const ctx = await openPage();
  const { page } = ctx;
  await seed(page, makeSave((s) => {
    s.realm = 2;
    s.stones = 160;
    s.herbs = 6;
    s.qi = 500;
    s.attrs = { free: 0, physique: 2, spirit: 3, sense: 2, agility: 2 };
    s.attrEarned = 9;
    s.traits.id = "swordbone";
  }));
  await nav(page, "cave");
  assert.equal(await page.locator("[data-action='cave-mode']").count(), 2, "洞府入口先给修炼/炼器两择");
  await page.locator("[data-action='cave-mode'][data-mode='forge']").click();
  await settle(page, 250);
  assert.match(await page.locator("#caveContent .page-heading h2").textContent(), /炼器/);
  assert.equal(await page.locator("[data-forge-card]").count(), 4, "炼器炉有四个器方");
  assert.equal(await page.locator("[data-action='craft-pill']").count(), 2, "炼丹保留在炼器页");
  assert.match(await page.locator("[data-forge-wallet]").textContent(), /灵石 160 · 青元草 6/);
  const peach = page.locator("[data-forge-card='peachwood_sword']");
  assert.equal(await peach.locator(".entry-glyph").textContent(), "桃");
  assert.match(await peach.textContent(), /攻击 \+6%；术法威力 \+8%/);
  assert.match(await peach.locator(".forge-cost").textContent(), /灵石 160 · 青元草 6/);
  const lockedIron = page.locator("[data-forge-card='iron_heart_mirror'] [data-action='forge-artifact']");
  assert.equal(await lockedIron.isDisabled(), true, "炼气六层才开玄铁护心镜");
  assert.match(await lockedIron.textContent(), /炼气六层开启/);
  const forgeBtn = peach.locator("[data-action='forge-artifact']");
  assert.equal(await forgeBtn.isEnabled(), true);
  assert.equal(await forgeBtn.textContent(), "开炉炼器");
  await forgeBtn.click();
  await settle(page, 400);
  let state = await saved(page);
  assert.equal(state.stones, 0, "炼器扣 160 灵石");
  assert.equal(state.herbs, 0, "炼器扣 6 青元草");
  assert.ok(state.treasures.owned.includes("peachwood_sword"));
  assert.equal(state.treasures.equipped.weapon, "peachwood_sword", "空余本命法器栏自动佩戴");
  assert.equal(state.cultivating, false, "炼器成功也会停功");
  assert.equal(state.journal[0].title, "炼器 · 青岚桃木剑");
  assert.equal(state.journal[0].type, "forge");
  assert.match(await page.locator("#toast").textContent(), /器成 · 青岚桃木剑 · 已自动佩戴/);
  assert.equal(await peach.locator("[data-action='forge-artifact']").textContent(), "已炼成");
  assert.equal(await peach.locator("[data-action='forge-artifact']").isDisabled(), true, "每件宝物只可炼成一次");
  assert.match(await page.locator("[data-forge-wallet]").textContent(), /灵石 0 · 青元草 0/);
  await screenshot(page, "cave-forge-v16.png");

  await nav(page, "character");
  await page.locator('[data-action="panel-tab"][data-tab="treasures"]').click();
  await settle(page, 180);
  const entry = page.locator('[data-treasure-entry="peachwood_sword"]');
  assert.equal(await entry.evaluate((el) => el.classList.contains("is-equipped")), true);
  assert.match(await entry.textContent(), /青岚桃木剑/);
  assert.equal(await entry.locator("[data-action='toggle-treasure']").textContent(), "卸下");
  await screenshot(page, "character-forge-treasure.png");

  // 材料不足时按钮禁用，失败的尝试不停功、不扣料。
  await seed(page, makeSave((s) => {
    s.realm = 9;
    s.stones = 10;
    s.herbs = 100;
    s.traits.id = "swordbone";
  }));
  await nav(page, "cave");
  await page.locator("[data-action='cave-mode'][data-mode='forge']").click();
  await settle(page, 200);
  const poorPeach = page.locator("[data-forge-card='peachwood_sword'] [data-action='forge-artifact']");
  assert.equal(await poorPeach.isDisabled(), true);
  assert.match(await poorPeach.textContent(), /灵石不足 · 160/);
  state = await saved(page);
  assert.equal(state.stones, 10);
  assert.equal(state.herbs, 100);
  assert.equal(state.cultivating, true, "失败的炼器尝试不会停功");
  assert.equal(state.treasures.owned.length, 0);
  await closeWithCleanErrors(ctx);
});
