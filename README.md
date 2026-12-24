# 云岫问道

> 松风入定，一念长生。  
> 一款以传统修仙为题材、**刻意放慢节奏**的安卓增量放置游戏。

[![Android CI](https://github.com/0628shi/yunxiu-wendao/actions/workflows/android.yml/badge.svg)](https://github.com/0628shi/yunxiu-wendao/actions/workflows/android.yml)
[![Android 8.0+](https://img.shields.io/badge/Android-8.0%2B-3d5c4c)](https://developer.android.com/about/versions/oreo)
[![Offline](https://img.shields.io/badge/权限-仅震动-A04A35)](#隐私与离线)
[![License: MIT](https://img.shields.io/badge/代码-MIT-b0925e)](LICENSE)

<p align="center">
  <img src="preview/home.png" width="260" alt="云岫问道 · 修行首页">
  <img src="preview/cave.png" width="260" alt="云岫问道 · 洞府灵田">
  <img src="preview/travel.png" width="260" alt="云岫问道 · 云游途中">
</p>

## 这是什么

你于青岚山竹隐小庐前坐下，从**炼气一层**开始吐纳。

没有战斗数值、没有每日签到压力、没有体力限制，也没有“点一下暴涨十倍”的爽感。这里只有一条被拉长的修行路：一息一息聚气，一重一重参悟功法，等三畦青元草慢慢长成，开炉炼丹，再叩问下一重天门。

游戏本体在一个离线 WebView 中运行，由一层很薄的 Android 原生外壳打包：只有一个 Activity、无第三方运行时库、不申请网络权限。安装包约 **4.7 MB**。

### 截图

| 破境典仪 | 闭关归来 | 云游见闻 |
| --- | --- | --- |
| <img src="preview/breakthrough.png" width="240" alt="破境典仪"> | <img src="preview/offline.png" width="240" alt="闭关归来"> | <img src="preview/travel-reward.png" width="240" alt="云游归来见闻"> |

## 下载与安装

- **安装包**：[`dist/yunxiu-wendao-v1.0.0.apk`](dist/yunxiu-wendao-v1.0.0.apk)（4.7 MB）
- SHA-256：`bb21641b714acebf82ab1bc1576d5e00b54158f6a9775e24e01bf138c5dbcb6e`
- 支持 **Android 8.0（API 26）及以上**，目标 API 34，竖屏。
- 这是**使用 Android 调试签名**的安装包，适合直接安装体验，不用于应用商店上架。
- 首次安装需在系统设置中允许“安装未知来源应用”。

```powershell
adb install -r dist\yunxiu-wendao-v1.0.0.apk
```


## 怎么玩

1. **吐纳**：轻触首页的墨绿圆珠，同时获得灵气与修为。修为满一格后，亲手点「叩问天门」破境。
2. **参悟功法**：灵气用来参悟四卷功法——吐纳诀（点击收益）、聚灵阵（自动聚气）、洗髓经（修为获取，炼气二层开启）、龟息术（离线收益，炼气三层开启）。灵气**不会**被破境消耗。
3. **打理洞府**：炼气二层开灵田。三畦青元草会按真实时间生长，离线也在长；收成时顺手续种。炼气三层开丹炉。
4. **炼丹**：聚气丹、洗髓丹炼成即服，药力永久生效，不设时限。每枚的成本都会上涨。
5. **云游**：炼气三层起可去青岚山麓，之后随境界开放落霞古渡、云梦泽、归墟海眼。一次只访一处，归来得灵草、灵气与一页山水见闻。没有任何战斗与失败判定。
6. **大破境**：炼气九层、筑基后期、金丹后期、元婴后期这四个关口，修为满后还须在丹房炼制并服用对应的**筑基丹 / 结金丹 / 化婴丹 / 化神丹**，才能进入下一个大境界。

> 前路提示：炼气九层要筑基丹，需要 15 株青元草和 3500 灵气。药翁说得对——慢些走，药才有力气长。

## 为什么说“进度不要太快”

所有门槛都写死在 [`engine.js`](app/src/main/assets/www/engine.js) 的 `REALMS` 表里，没有隐藏的动态加速：

| 境界 | 所需修为 | 说明 |
| --- | ---: | --- |
| 炼气一层 → 二层 | 24 | 熟悉吐纳 |
| 炼气二层 → 三层 | 72 | 开启灵田、丹炉、洗髓经 |
| 炼气三层 → 四层 | 200 | 开启云游、龟息术 |
| 炼气四层 → 五层 | 520 | — |
| 炼气五层 → 六层 | 1,300 | — |
| 炼气六层 → 七层 | 3,200 | 云游·落霞古渡 |
| 炼气七层 → 八层 | 7,800 | — |
| 炼气八层 → 九层 | 19,000 | — |
| 炼气九层 → 筑基初期 | 46,000 | 需**筑基丹** |
| 筑基初期 → 中期 | 110,000 | — |
| 筑基中期 → 后期 | 260,000 | — |
| 筑基后期 → 金丹初期 | 620,000 | 需**结金丹** |
| 金丹初期 → 中期 | 1,450,000 | 云游·归墟海眼 |
| 金丹中期 → 后期 | 3,400,000 | — |
| 金丹后期 → 元婴初期 | 8,000,000 | 需**化婴丹** |
| 元婴初期 → 中期 | 19,000,000 | — |
| 元婴中期 → 后期 | 44,000,000 | — |
| 元婴后期 → 化神初期 | 102,000,000 | 需**化神丹**，此界圆满 |

每个小境界的门槛约是上一重的 2.2 倍，前期第一重到第二重则刻意设成 3 倍（24 → 72），把新手引导放在半分钟内能完成的位置。

### 节奏模拟

仓库自带一个不考虑云游、每 3 秒“见好就买”的策略模拟器：

```bash
node tools/simulate.cjs 1.5 14   # 每秒吐纳 1.5 次，模拟 14 天
```

一次实测输出（所有版本共用同一套数值）：

| 到达境界 | 主动节奏：每秒 1.5 次吐纳 + 自动消费 | 纯挂机：不吐纳（前 4 日模拟） |
| --- | ---: | ---: |
| 炼气二层 | 30 秒 | 5.2 分 |
| 炼气三层 | 1.4 分 | 13.3 分 |
| 炼气四层 | 3.0 分 | 25.6 分 |
| 炼气五层 | 6.0 分 | 44.4 分 |
| 炼气六层 | 11.5 分 | 1.2 小时 |
| 炼气七层 | 21.3 分 | 1.9 小时 |
| 炼气八层 | 38.5 分 | 3.1 小时 |
| 炼气九层 | 1.14 小时 | 4.8 小时 |
| 筑基初期 | 2.03 小时 | 7.6 小时 |
| 筑基中期 | 3.56 小时 | 12.0 小时 |
| 筑基后期 | 6.19 小时 | 19.1 小时 |
| 金丹初期 | 10.8 小时 | 1.28 日 |
| 金丹中期 | 18.6 小时 | 2.04 日 |
| 金丹后期 | 1.33 日 | 3.27 日 |
| 元婴初期 | 2.31 日 | — |
| 元婴中期 | 4.01 日 | — |
| 元婴后期 | 6.96 日 | — |
| 化神初期 | 12.06 日 | — |

这些数字是**策略模拟的参考值**，不是硬性计时：实际速度取决于你参悟功法的选择、是否按时采药炼丹、云游和离线时长。但方向是明确的——第一次破境在几十秒内，第一座大境界以小时计，金丹以日计，元婴以周计。

### 离线规则

- 离线超过 **90 秒**才触发「闭关归来」，按真实离线时长结算。
- 基础：最多累计 **4 小时**，效率 **50%**。
- 每参悟一重「龟息术」：上限 +1 小时、效率 +3%；最高 15 重 → **19 小时 / 95%**。
- 离线只结算灵气与修为；**修为止于当前境界上限，不会自动破境**，破境丹也必须由你亲手炼制。
- 灵田按时间戳自然成熟（不会被自动收走），云游行囊也会继续计时。
- 未超过上限时不会克扣时间；超出上限的部分只留下“山中听风”的说明，不重复结算。

## 功能一览

- **四页**：修行、功法、洞府、云游；底部导航，单手可玩。
- **十九重境界**：炼气九层 → 筑基初/中/后 → 金丹初/中/后 → 元婴初/中/后 → 化神初期。
- **四卷功法**：每卷上限、成本曲线、下一重收益都直接显示。
- **灵田三畦 + 春雨诀**：最高 12 重，成熟时间从 120 息缩短到 45 息，每畦产出从 2 株升到 6 株。
- **五种丹方**：聚气丹、洗髓丹（无限，永久 +2%/枚）与四种破境丹。
- **云游**：四处目的地、16 则原创山水见闻（按顺序收录，集满可重游）、行旅小计。
- **道途纪事**：最近 48 则自动纪事（界面显示近 20 则）；破境、初收灵草、初炼丹药、云游见闻都会落笔。
- **清音与震动**：WebAudio 合成的五声音阶回响、无障碍轻震动，均可在「庐中杂记」里关闭。
- **水墨视觉**：手绘 SVG 山景（远山、朱日、松枝、小庐、流动云岚）；字体使用开源 Noto Serif SC 的 400 / 600 / 700 三个中文子集文件，随 APK 离线携带。
- **完整本机存档**：Android SharedPreferences 为主、localStorage 为备；读档时清洗所有数值、数组与字符串。

## 隐私与离线

- `AndroidManifest.xml` 只声明 `android.permission.VIBRATE`；**没有 `INTERNET`、网络状态、存储、相机或录音权限**。
- 所有页面、脚本、字体、图标均在 APK 的 `assets/www/` 中；CSP 层面的“无外链”由静态测试保证。
- WebView 禁用文件跨源访问、内容访问、混合内容与通用文件 URL；只允许 `file:///android_asset/www/` 留在 WebView 中。
- 不需要账号，没有统计 SDK、广告、内购或云同步；数据只写在本机。
- `allowBackup="false"`，不参与系统云备份；卸载应用会一并清除进度。

## 项目结构

```text
yunxiu-wendao/
├─ app/
│  ├─ build.gradle.kts
│  └─ src/main/
│     ├─ AndroidManifest.xml
│     ├─ java/com/yunxiu/wendao/MainActivity.java   # 离线 WebView 外壳、存档桥、返回键
│     ├─ res/                                       # 主题、朱砂印章图标
│     └─ assets/www/
│        ├─ index.html                              # 四页结构与手绘 SVG 山景
│        ├─ styles.css                              # 水墨视觉、动效、WebView 83 回退
│        ├─ engine.js                               # 纯 JS 游戏核心（Node 可直接 require）
│        ├─ app.js                                  # 界面、弹层、音效、存档
│        └─ assets/fonts/                           # Noto Serif SC（SIL OFL）
├─ tests/
│  ├─ engine.test.cjs                               # 20 个核心数值、离线、存档测试
│  ├─ static.test.cjs                               # 10 个静态完整性/安全/无障碍测试
│  ├─ e2e.test.cjs                                  # 8 个真实浏览器交互测试
│  └─ helpers/static-server.cjs
├─ tools/
│  ├─ simulate.cjs                                  # 数值节奏模拟器
│  └─ android-e2e.cjs                               # Android WebView CDP 冒烟脚本
├─ scripts/build-apk.ps1                            # 本机一键构建 APK
├─ preview/                                         # README 截图
├─ dist/yunxiu-wendao-v1.0.0.apk                    # 可安装的 APK
├─ .github/workflows/android.yml                    # CI：测试、构建、上传 artifact
├─ LICENSE                                          # MIT（代码）
└─ CHANGELOG.md
```

## 本地开发与构建

### 环境

- JDK 17
- Android SDK：Platform 34、Build-Tools 34.0.0
- Node.js 20+（仅运行测试/模拟器需要，游戏本身不依赖 Node）
- 可选：Microsoft Edge（浏览器 E2E 默认使用；也可 `PW_CHANNEL=bundled` 使用 Playwright 自带 Chromium）

### 构建 APK

```powershell
# Windows 开发机：如果脚本执行策略禁止运行 .ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\build-apk.ps1

# 或在任意平台使用 Gradle Wrapper
./gradlew assembleDebug
```

Windows 脚本会自动寻找仓库上一级的 `environment/.tools`（本开发机环境），否则沿用 `JAVA_HOME` / `ANDROID_HOME`。产物在 `app/build/outputs/apk/debug/app-debug.apk`，构建脚本会复制一份到 `dist/yunxiu-wendao-v1.0.0.apk`。

> `local.properties` 是机器相关文件，已在 `.gitignore` 中忽略，不进入版本库。

### 运行测试

```bash
npm ci
npm test                 # 20 个引擎测试 + 10 个静态测试
npm run test:e2e         # 8 个浏览器端到端测试
npm run test:all         # 全部
npm run simulate         # 现行数值节奏（默认每秒 1.5 次吐纳、14 天）
```

浏览器 E2E 会启动本地静态服务器，在 393×851（2x）视口操作真实页面，覆盖：首屏、字体、四页签、吐纳、破境、功法扣费、灵田、炼丹、筑基关口、云游启程与领奖、离线归来、设置、重修二次确认、高境界与 360/393/430 三档视口无横向溢出。测试截图输出到 `test-results/`（已忽略）。

### Android 真机 / 模拟器冒烟

debug 构建会在可调试设备上打开 WebView DevTools。脚本不依赖 Playwright：

```powershell
# 全新安装后
adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>
node tools/android-e2e.cjs first

# 强制停止、重新打开并重新转发端口后
node tools/android-e2e.cjs persist
```

`first` 会真实点击墨珠 16 次、切到功法页并参悟吐纳诀第一重；`persist` 验证应用被强停重开后从原生 SharedPreferences 读回同一份进度。

### 本次验证环境

| 项目 | 结果 |
| --- | --- |
| Node 引擎测试 | 20 / 20 通过 |
| 静态完整性、安全、兼容性测试 | 10 / 10 通过 |
| 浏览器 E2E（Microsoft Edge，Chromium 内核） | 8 / 8 通过 |
| Android 11 模拟器（1080×2340，440dpi，WebView **83.0.4103.120**） | 安装、冷启动、首屏、吐纳 16 次、参悟功法、强停重开原生存档、系统返回键二次确认、后台离线归来均实测通过 |
| 视口 | 360×740、393×851、430×932 均无横向溢出；393×851 首屏可见吐纳与破境按钮 |
| 发布权限 | `aapt dump permissions` 仅 `android.permission.VIBRATE` |

> 未在实体手机上测试；Android 11 的 WebView 83 是比现代机型更旧的基线，新系统 WebView 只会多支持样式与 API。由于本机没有 Mac，未做 iOS 构建（也不在范围内）。

<p align="center">
  <img src="preview/android-home.png" width="270" alt="Android 11 模拟器实拍：云岫问道修行首页">
</p>

<p align="center"><sub>Android 11 模拟器（1080×2340 / 440dpi / WebView 83）实拍。离线 1 分 41 秒归来后，按 50% 结算灵气 +7.6、修为 +3.9；首屏完整显示吐纳与破境按钮。</sub></p>

## 设计取舍

- **为什么用 WebView 而不是 Compose**：水墨排版、手绘 SVG 山景、过渡动效和字体子集用 Web 技术能以更小的安装体积做得更细腻；Android 11 自带 WebView 83 的兼容性（`inset`、flex `gap`）已专门处理。代价是复杂画面在极旧低端机上可能掉帧。
- **为什么没有“转世重修”**：这一版想先把一条安静、完整的长线打磨好。破境丹、灵田、云游已经承担了节奏闸门的作用，再叠加转世倍率会让“慢”失效。
- **为什么离线不自动破境**：破境是玩家亲手完成的小仪式；离线可以聚气、长草、走完行程，但不会替玩家做决定。
- **为什么没有每日奖励**：不想用“今天不来就亏了”的方式绑架玩家。离线结算本身已经是回来的理由。

## 已知限制

- 终境为「化神初期」，到达后仍可继续吐纳与云游，但暂无更高境界。
- 仅单机单存档；不支持云同步、多设备迁移或手动导入导出。
- 包体使用调试签名，上架应用商店需自行配置发布签名。
- 离线收益用设备本地时钟计算；大幅拨快时钟可“刷”离线收益，本作是单人离线游戏，不设防作弊。
- 非简体中文界面与横屏布局不在这一版范围内。

## 许可与致谢

- 游戏代码与原创文案、SVG 画面：**MIT**，见 [LICENSE](LICENSE)。
- 字体 **Noto Serif SC**：SIL Open Font License 1.1，许可全文见 [`app/src/main/assets/www/assets/fonts/OFL.txt`](app/src/main/assets/www/assets/fonts/OFL.txt)。
- 没有使用任何付费素材、第三方图片或运行时网络服务。

---

> 山中无甲子，寒尽不知年。  
> 若你只记住一句：**慢些走，药才有力气长。**
