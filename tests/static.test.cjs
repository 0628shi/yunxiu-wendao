"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const web = path.join(root, "app", "src", "main", "assets", "www");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const exists = (p) => fs.existsSync(path.join(root, p));

const html = read("app/src/main/assets/www/index.html");
const css = read("app/src/main/assets/www/styles.css");
const appJs = read("app/src/main/assets/www/app.js");
const engineJs = read("app/src/main/assets/www/engine.js");
const manifest = read("app/src/main/AndroidManifest.xml");
const activity = read("app/src/main/java/com/yunxiu/wendao/MainActivity.java");

test("网页资源完整：字体、脚本、样式与本地资源都存在", () => {
  for (const file of ["index.html", "styles.css", "app.js", "engine.js"]) {
    assert.ok(fs.statSync(path.join(web, file)).size > 100);
  }
  for (const weight of ["400", "600", "700"]) {
    const rel = `assets/fonts/noto-serif-sc-${weight}.woff2`;
    assert.ok(exists("app/src/main/assets/www/" + rel), rel + " 应存在");
    assert.ok(fs.statSync(path.join(web, rel)).size > 100000, rel + " 应包含完整中文子集");
    assert.ok(css.includes(rel), "CSS 应引用 " + rel);
  }
  assert.ok(exists("app/src/main/assets/www/assets/fonts/OFL.txt"));
  assert.ok(fs.statSync(path.join(web, "assets/fonts/OFL.txt")).size > 1000);
});

test("完全离线：页面与脚本不请求任何外部 URL", () => {
  const stripXmlns = (text) => text.replace(/xmlns(?::\w+)?="http:\/\/www\.w3\.org\/[^"]*"/g, "");
  for (const [name, content] of [["index.html", html], ["styles.css", css], ["app.js", appJs], ["engine.js", engineJs]]) {
    assert.doesNotMatch(stripXmlns(content), /https?:\/\//i, name + " 不应引用外部地址");
  }
  assert.doesNotMatch(html, /<script[^>]+\bsrc="https?:/i);
  assert.doesNotMatch(css, /@import\s+url/i);
  assert.doesNotMatch(css, /url\(\s*["']?https?:/i);
});

test("Android 权限最小化：不申请网络，只保留震动", () => {
  const permissions = [...manifest.matchAll(/<uses-permission\s+android:name="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(permissions, ["android.permission.VIBRATE"]);
  assert.doesNotMatch(manifest, /INTERNET|ACCESS_NETWORK_STATE|WRITE_EXTERNAL_STORAGE|READ_EXTERNAL_STORAGE|CAMERA|RECORD_AUDIO/);
  assert.match(manifest, /android:usesCleartextTraffic="false"/);
  assert.match(manifest, /android:allowBackup="false"/);
  assert.match(manifest, /android:exported="true"/);
  assert.match(manifest, /android:screenOrientation="portrait"/);
});

test("Android 外壳锁定本地页面，并暴露与 JS 匹配的桥接方法", () => {
  assert.match(activity, /START_URL\s*=\s*"file:\/\/\/android_asset\/www\/index\.html"/);
  assert.match(activity, /addJavascriptInterface\(new AndroidBridge\(.*?\), "YunxiuAndroid"\)/);
  assert.match(activity, /url\.startsWith\("file:\/\/\/android_asset\/www\/"\)/);
  assert.match(activity, /setAllowFileAccessFromFileURLs\(false\)/);
  assert.match(activity, /setAllowUniversalAccessFromFileURLs\(false\)/);
  assert.match(activity, /setMixedContentMode\(WebSettings\.MIXED_CONTENT_NEVER_ALLOW\)/);
  for (const method of ["loadGame", "saveGame", "clearGame", "vibrate"]) {
    assert.match(appJs, new RegExp(`bridge\\("${method}"`), "app.js 应调用 " + method);
    assert.match(activity, new RegExp(`@JavascriptInterface\\s+public\\s+\\w+\\s+${method}\\(`), "AndroidBridge 应实现 " + method);
  }
  assert.match(activity, /json\.length\(\) > 2000000/, "桥接层应限制存档大小");
  assert.match(activity, /window\.handleAndroidBack/, "返回键应先交给游戏内处理");
  assert.match(activity, /再按一次，暂别山门/, "首页返回应二次确认");
});

test("脚本语法有效，浏览器与 Node 都能加载核心模块", () => {
  assert.doesNotThrow(() => new Function(appJs), "app.js 语法");
  assert.doesNotThrow(() => new Function(engineJs), "engine.js 语法");
  const api = require(path.join(web, "engine.js"));
  for (const name of ["createState", "load", "tap", "sync", "buyUpgrade", "breakthrough", "tendGarden", "craftPill", "startTravel", "claimTravel", "stopCultivation", "resumeCultivation", "forgeArtifact", "getForgeInfo"]) {
    assert.equal(typeof api.Game[name], "function", "缺少 Game." + name);
  }
});

test("app.js 引用的静态与模板 ID 都真实存在", () => {
  const allMarkup = html + "\n" + appJs;
  const ids = new Set([...allMarkup.matchAll(/\bid="([a-zA-Z][\w-]*)"/g)].map((m) => m[1]));
  const referenced = new Set([...appJs.matchAll(/byId\("([^"]+)"\)/g)].map((m) => m[1]));
  for (const id of referenced) assert.ok(ids.has(id), `byId("${id}") 找不到对应元素`);
  assert.ok(referenced.size > 15);
});

test("界面动作都有处理分支；五个页签的入口和容器对应", () => {
  const actions = new Set([...(html + appJs).matchAll(/data-action=["']([a-z-]+)["']/g)].map((m) => m[1]));
  const handled = new Set([...appJs.matchAll(/case "([a-z-]+)":/g)].map((m) => m[1]));
  // data-action 的按钮若由属性选择器动态匹配，也同样在 switch 中处理。
  for (const action of actions) assert.ok(handled.has(action), `动作 ${action} 没有处理分支`);
  for (const tab of ["practice", "character", "cave", "sect", "adventure"]) {
    assert.ok(html.includes(`data-page="${tab}"`), "缺少页面 " + tab);
    assert.ok(html.includes(`data-tab="${tab}"`), "缺少导航 " + tab);
  }
  assert.equal((html.match(/class="nav-btn/g) || []).length, 5);
});

test("WebView 83 兼容：未使用 inset 简写，并为旧内核补充了 flex 间距", () => {
  const withoutGate = css.replace(/@supports\s+not\s*\(inset:\s*0px\)\s*\{[\s\S]*?\n\}/, "");
  assert.doesNotMatch(withoutGate, /\binset\s*:/, "WebView 83 不支持 inset 简写");
  assert.match(css, /@supports not \(inset: 0px\)/);
  assert.match(html, /name="viewport"[^>]*width=device-width/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /safe-area-inset-bottom/);
});

test("界面包含无障碍与防误触的基本约定", () => {
  assert.match(html, /<html lang="zh-CN">/);
  assert.match(html, /aria-live="polite"/);
  assert.match(html, /role="progressbar"/);
  assert.match(appJs, /role="dialog" aria-modal="true"/);
  assert.match(appJs, /aria-checked/);
  assert.match(appJs, /event\.key === "Escape"/);
  assert.match(appJs, /event\.key === "Tab"/);
  assert.match(css, /-webkit-user-select: none/);
  assert.match(html, /aria-label="吐纳：轻触引气入体"/);
  assert.match(html, /<noscript>/);
});

test("首页主视觉：修士盘膝打坐，灵气流带与光点不断向丹田汇聚", () => {
  assert.match(html, /class="meditator"/, "应有一位打坐修士");
  assert.match(html, /class="meditator-body"/);
  assert.match(html, /class="meditator-hands"/);
  assert.match(html, /class="dantian-glow"/);
  assert.match(html, /class="qi-streams"/);
  assert.match(html, /class="qi-flow" id="qiFlow"/);
  assert.match(html, /aria-label="[^"]*修士[^"]*盘膝打坐[^"]*灵气[^"]*丹田/, "主视觉的无障碍描述应说明修士与灵气汇聚");
  assert.match(css, /@keyframes qiStream/);
  assert.match(css, /@keyframes meditatorBreathe/);
  assert.match(css, /@keyframes dantianPulse/);
  assert.match(css, /\.qi-stream\s*\{[\s\S]*?animation:\s*qiStream/);
  assert.match(appJs, /function initHeroQi\(/);
  assert.match(appJs, /function startQiFlow\(/);
  assert.match(appJs, /window\.requestAnimationFrame\(qiFlowStep\)/);
  assert.match(appJs, /if \(name === "practice" && app\.state\.cultivating !== false\) startQiFlow\(\)/);
  assert.match(appJs, /document\.addEventListener\("visibilitychange"/);
});

test("v1.6 页面结构：人物独立成页含功法，宗门独立，洞府先选修炼或炼器", () => {
  assert.match(html, /data-page="character"[\s\S]*?id="characterContent"/);
  assert.match(html, /data-page="sect"[\s\S]*?id="sectContent"/);
  assert.match(appJs, /function buildCharacter\(/);
  assert.match(appJs, /function buildSect\(/);
  assert.match(appJs, /id: "techniques", label: "功法"/);
  assert.match(appJs, /data-action="panel-tab" data-tab="/);
  assert.match(appJs, /data-action="switch-tab" data-tab="character"/);
  assert.doesNotMatch(html, /data-page="scrolls"/, "旧功法页不再是独立页");
  assert.doesNotMatch(html, /data-page="travel"/, "云游并入历练页");
  assert.doesNotMatch(html, /data-action="switch-tab" data-tab="scrolls"/);
  assert.doesNotMatch(html, /data-action="switch-tab" data-tab="travel"/);
  assert.doesNotMatch(appJs, /data-mode="sect"/);
  assert.match(html, /data-action="switch-tab" data-tab="character"[\s\S]*?<span>人物<\/span>/);
  assert.match(html, /data-action="switch-tab" data-tab="sect"[\s\S]*?<span>宗门<\/span>/);
  assert.match(appJs, /data-action="adventure-mode"/);
  assert.match(appJs, /id: "travel", label: "云游"/);
  assert.match(appJs, /data-action="cave-mode" data-mode="cultivation"/);
  assert.match(appJs, /data-action="cave-mode" data-mode="forge"/);
  assert.match(appJs, /function setCaveMode\(/);
  assert.match(appJs, /if \(name === "cave" && previous !== "cave"\) app\.caveMode = "choose"/);
  assert.match(appJs, /data-forge-card="/);
  assert.match(appJs, /data-action="forge-artifact"/);
  assert.doesNotMatch(appJs, /openProfileModal|profile-modal/);
});

test("v1.6 停功逻辑：外事包装、被动速率与首页续修入口存在", () => {
  assert.match(engineJs, /passiveQiPerSec: cultivating \? qiPerSec : 0/);
  assert.match(engineJs, /passiveCultivationPerSec: cultivating \? cultivationPerSec : 0/);
  assert.match(engineJs, /function stopCultivation\(state, now\)/);
  assert.match(engineJs, /function resumeCultivation\(state, now\)/);
  assert.match(engineJs, /var offline = dt >= OFFLINE_MIN_SECONDS && state\.cultivating !== false/);
  assert.match(engineJs, /"startTravel", "claimTravel"/);
  assert.match(engineJs, /"craftPill", "craftBreakPill", "buildFormation", "forgeArtifact"/);
  assert.match(engineJs, /result && result\.ok && state && state\.cultivating !== undefined/);
  assert.match(html, /id="meditationState"/);
  assert.match(html, /data-action="resume-cultivation"/);
  assert.match(appJs, /case "resume-cultivation": doResumeCultivation\(\)/);
  assert.match(appJs, /heroWrap\.classList\.toggle\("is-paused", !cultivating\)/);
  assert.match(css, /\.hero-wrap\.is-paused \.qi-flow \{ display: none; \}/);
  assert.match(css, /\.meditation-state\.is-paused/);
});

test("版本号一致：APP_VERSION、package、Android 与构建脚本同为 1.6.0", () => {
  const pkg = JSON.parse(read("package.json"));
  const gradle = read("app/build.gradle.kts");
  const script = read("scripts/build-apk.ps1");
  const appVersion = (appJs.match(/var APP_VERSION = "([^"]+)"/) || [])[1];
  assert.equal(pkg.version, "1.6.0");
  assert.equal(appVersion, "1.6.0", "app.js 的版本号必须随包版本更新");
  assert.match(gradle, /versionCode = 7\b/);
  assert.match(gradle, /versionName = "1\.6\.0"/);
  assert.match(activity, /return "1\.6\.0";/);
  assert.match(script, /\$version = "1\.6\.0"/);
});

test("发布资产：许可证、说明和构建包装器就位", () => {
  for (const file of [
    "LICENSE", "README.md", ".gitignore", "gradlew", "gradlew.bat",
    "gradle/wrapper/gradle-wrapper.properties", "gradle/wrapper/gradle-wrapper.jar",
    "scripts/build-apk.ps1", ".github/workflows/android.yml"
  ]) {
    assert.ok(exists(file), file + " 应存在");
  }
  const gradleWrapper = read("gradle/wrapper/gradle-wrapper.properties");
  assert.match(gradleWrapper, /gradle-8\.7-bin\.zip/);
  assert.doesNotMatch(read("app/build.gradle.kts"), /signingConfigs|storePassword|keyPassword/);
});
