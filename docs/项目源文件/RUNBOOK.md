# 运行手册

## 环境与命令

在 RED:REPEAT 仓库根执行。当前使用 Git、Node.js 24.x、npm 和 `package-lock.json`。
2026-11-23 在 Windows 下使用 Node `24.16.0`、npm `11.13.0`、Edge `158.0.4370.33` 验证。
CI 使用 Ubuntu 和 Node 24.x。音频与封面的生产构建依赖锁定的 `ffmpeg-static`、
`ffprobe-static` 和 `sharp`。运行时仅需静态 HTTP(S) 服务，没有数据库、账户、后端或必填密钥。

```sh
npm ci
npm run library:compile
npm run dev
```

在新机器从 `origin` 克隆并检出任务目标，按上面安装与生成。依赖树和生成物在每台机器复建。
开发路由与资源用 dev 服务地址。已安装 PWA 或离线验收使用构建产物和适合 Service Worker 的 origin；
普通 `dev` 不注册生产 Worker。

| 需要回答的问题 | 命令或入口 |
| --- | --- |
| 代码和回归 | `npm run lint`，`npm test -- <相关测试路径>`。完整测试用 `npm test`。 |
| Public Library 是否有效 | `npm run library:validate`。更换音源时 `npm run library:audio-hash -- <song-id>` 与 Timeline 对照。 |
| 干净构建及 TS | `npm run build` 包含 `library:compile`、`tsc -b` 与 Vite。 |
| Pages 子路径产物 | `npm run build -- --base=/red-repeat/`，再 `npm run pwa:inspect -- /red-repeat/`。 |
| 本地子路径浏览器 | 构建后 `npm run preview -- --host 127.0.0.1 --base=/red-repeat/`，打开终端显示的子路径地址。 |
| 构建输出与公开边界 | `npm run repo:hygiene`；生产只发布准确构建的 `dist/`。 |
| 版本和 tag 一致性 | `npm run release:verify`，版本、tag 与部署见[版本发布规范](../版本发布规范.md)。 |
| 生产身份 | 仅在授权发布边界用 `npm run release:smoke -- --url <url> --version <version> --commit <sha>`。 |

`library:validate` / `library:compile` 源根优先顺序为 `--source-root <path>`、
`RED_REPEAT_LIBRARY_ROOT`、仓库 `library/`。备用源编译仍会写默认 Runtime 输出目录。
用隔离工作树测试备用源，发布前保证生产来源为 canonical `library/`。

## iPhone 体验验收

优先使用隔离的 WebKit 移动上下文，模拟 iPhone 14 Pro 竖屏 393 × 852 CSS px、3 倍像素密度、触摸和窄横屏。按影响缩短可见高度、放大文字或模拟非零安全区，检查首尾命中、焦点、滚动和减少动态效果。用 Edge 交叉检查。视口尺寸和测试注入值只用于复现，实际界面跟随浏览器提供的可用空间。桌面 WebKit 的版本不代表手机系统。真机信息仅在有实际证据时填写，正式版范围按 [Apple 更新记录](https://support.apple.com/en-us/100100)核对。

[续唱和待练](https://github.com/MyKr-YSteinsK/red-repeat/blob/5497b942e76ec314f94d628396089e1c98b1e65d/docs/plan108/README.md)使用 `check-queue.py` 生成合成记录，在空上下文里截断一次音频下载、恢复并断网验证指定句。返回到列表尾部时需等占位换回歌词。减少动态效果时对几何属性使用零过渡时长，0.01 ms 仍可能让滚动计算读到上一帧的高度。
[六页视觉对照与连续操作回归](https://github.com/MyKr-YSteinsK/red-repeat/blob/5497b942e76ec314f94d628396089e1c98b1e65d/docs/plan103/README.md) · [曲库和学唱代表操作](https://github.com/MyKr-YSteinsK/red-repeat/blob/5497b942e76ec314f94d628396089e1c98b1e65d/docs/plan95/README.md) · [全曲和讲解代表操作](https://github.com/MyKr-YSteinsK/red-repeat/blob/5497b942e76ec314f94d628396089e1c98b1e65d/docs/plan96/README.md) · [设置和播放切口代表操作](https://github.com/MyKr-YSteinsK/red-repeat/blob/5497b942e76ec314f94d628396089e1c98b1e65d/docs/plan97/README.md) · [跨页与性能测量](https://github.com/MyKr-YSteinsK/red-repeat/blob/5497b942e76ec314f94d628396089e1c98b1e65d/docs/plan98/README.md)

[曲目、播放与讲解联查](https://github.com/MyKr-YSteinsK/red-repeat/blob/5497b942e76ec314f94d628396089e1c98b1e65d/docs/plan109/README.md)用 `check-editions.py` 检查四首新增歌曲，加 `--all` 可遍历整个 `dist` 曲库。要求 4299 子路径预览与 `dist` 对应同一 build 和 catalog。脚本使用全新浏览器上下文，Edge 竖屏先下载再断网。显示标题、引用译文、选句位置与离线资源均从实际编译版本比对。

[歌曲导航和可读区](https://github.com/MyKr-YSteinsK/red-repeat/blob/5497b942e76ec314f94d628396089e1c98b1e65d/docs/plan112/README.md)用 `check-reach.py <输出目录> <build> --units` 对照两套预览，基线追加 `--port 4298 --baseline`。竖屏把导航、播放器与底部安全区合在一起，宽屏避开上方导航，只扣除压到正文的播放器。实测目标中心的命中、整块目标是否越过安全区和首尾句位置。检查返回时先按当前坐标点击，不能靠自动滚动把链接挪回屏幕。单独复查把根字号放大到 20 px 的 320 × 570 WebKit，换到《プルートー》第二篇，看歌词引用下第一行文字是否在导航上方。

[昼夜外观与辅助偏好](https://github.com/MyKr-YSteinsK/red-repeat/blob/5497b942e76ec314f94d628396089e1c98b1e65d/docs/plan111/README.md)用 `check-appearance.py` 和 `check-appearance-layers.py` 对比同一构建的两种系统偏好。前者记录同一页面切换时的焦点、滚动、播放时钟和实色对比。后者在隔离页面临时隐藏文字，从原图与白底压力样本按区域读像素。取文字区域，避免把 44 px 按钮的空白触控边缘和封面圆角也当成文字。调试深链先等滚动坐标稳定再切换。离线重载补跑 `check-offline.py <build> --dark`。

[六曲换稿演练](https://github.com/MyKr-YSteinsK/red-repeat/blob/5497b942e76ec314f94d628396089e1c98b1e65d/docs/plan110/README.md)使用 `scripts/qa/check-edition-upgrade.py <build> --old <旧构建目录>`。两份 `/red-repeat/` 产物只允许讲解变化。先用 Plan-109 的完整构建作旧目录，用 `--current <Plan-110 构建目录>` 指定另一份当时的产物，未指定时读取 `dist`。使用一次性上下文中的合成记录，禁用预览服务器的 HTTP 缓存，保留 Service Worker 和 Cache API。目录更新要等每次异步读取真正返回新 hash，再重载触发下载。只在 `wait_for_function` 中返回 Promise 可能过早通过。旧篇目复跑阅读脚本时使用 `--previous-corpus` 保留导航断言。

[歌词校订复测](https://github.com/MyKr-YSteinsK/red-repeat/blob/5497b942e76ec314f94d628396089e1c98b1e65d/docs/plan113/README.md)在上述升级脚本中追加 `--lyrics`，用校订前后分别构建的两份子路径产物。校订时保留 Segment ID、读音层、文章锚点及时间。脚本对每首改词歌曲分别拦截新版歌词、比对离线缓存中的原文、重试并验证旧校准只在原身份下可用。夹具使用第二篇首个引用、第 2 句进度和第 16 句待练，其他结构须替换相应样本。`check-editions.py --all` 在 393 宽遍历全部练习组，三种视口逐句比对全曲与引用，包括原字、可访问名称、注音区间和译文。英文字母的读音写入学习层或提示，纯拉丁字母不能单独作 ruby 底字。

[提示与歌曲进出](https://github.com/MyKr-YSteinsK/red-repeat/blob/5497b942e76ec314f94d628396089e1c98b1e65d/docs/plan114/README.md)从相同的子路径运行两份预览。4299 放当前构建，4298 放对照。用 `python -X utf8 scripts/qa/check-motion.py <输出目录> <当前构建> --previous <对照构建> --rounds 3` 交替取样，省略 `--previous` 可只测当前版。先结束其他浏览器回归。观察封面尺寸或说明透明度、按钮位置和中心命中。首个可读布局样本包含页面切换、首帧调度和布局耗时，不能据此推算设备刷新率。脚本还会在组件挂载时立即点原句，按键盘展开、收起提示，返回时滚动并立即切歌。全库提示另用 `check-editions.py <输出目录> <构建> --all`，按演唱位置逐个比对标题、正文与底栏遮挡。

[完整应用升级](https://github.com/MyKr-YSteinsK/red-repeat/blob/5497b942e76ec314f94d628396089e1c98b1e65d/docs/plan115/README.md)使用 `scripts/qa/check-pwa-upgrade.py <新构建> --old <旧 dist> --old-sha <旧构建> --current <新 dist>`。两份完整的子路径包分别是发布六曲与候选十曲。先确认应用版本、构建标识与曲库内容哈希。旧页继续可用、出现等待线程、最后一个受控页面关闭、新线程激活、新目录写入和歌曲更新是不同的检查点。在旧页面回听前先将该页切回前台。返回曲库会再触发一次目录更新，复现时拦截到该请求失败再放行，才可验证手动重试。下载与校验需要逐个比对清单、每份资源、Range 返回和实际播放。

默认 Edge 同时启用浏览器离线与回环服务器拒绝。Windows 的 Playwright WebKit 可加 `--engine webkit --cache-only`，保持引擎网络开关打开，让服务器拒绝所有请求，验证工作线程、缓存、身份、导出和分段内容。该模式没有原生实播结论。在这台机上，WebKit 媒体请求可由 NSPlayer 直接到达回环地址，即使浏览器显示离线也可能继续走网络。不要把单用网络开关的成功当作离线实播或 iOS 验收。

[更新提示对照](https://github.com/MyKr-YSteinsK/red-repeat/blob/5497b942e76ec314f94d628396089e1c98b1e65d/docs/plan116/README.md)使用 `scripts/qa/check-update-status.py <当前 SHA> --other <另一 dist> --other-sha <另一 SHA> --engine both`。两份 `/red-repeat/` 产物同版本、构建号不同，`--current` 默认 `dist`。当前包负责页面提示，另一份包只模拟线上发生变化。程序范围外的观察页记录 `updatefound`、`installing` 和 `waiting`。仅从 `version.json` 读到不同的构建号，尚无法证明新程序已安装。初装短暂经过 `installed`，要区分它和有另一个活动线程的真正等待。失败后先核对能否重试。出现等待后确认旧页面仍由原控制器管理，再关闭最后一页观察接管。不要在真实用户资料或生产站点运行故障测试。

[讲解长文与混排](https://github.com/MyKr-YSteinsK/red-repeat/blob/5497b942e76ec314f94d628396089e1c98b1e65d/docs/plan107/README.md)用 `check-reader.py` 在本地生产构建核对六首歌的文章、触控区和换篇。先确认压力句确实出现在文章的 Segment 引用里。桌面从页尾换篇时测量的是视口中的新标题位置，单看 scrollY 或选中项会漏掉标题跑出视野的问题。

[全曲播放与跟随](https://github.com/MyKr-YSteinsK/red-repeat/blob/5497b942e76ec314f94d628396089e1c98b1e65d/docs/plan106/README.md)用 `check-follow.py` 读取真实媒体时钟和主次句位置，`measure-full.py` 交替测量首切和再次切换，`check-continuity.py` 核对导航实际中间帧。WebKit 首次排版耗时可能覆盖滑块的整个过渡。遇到中间帧为零，核对首回调、帧间隔和减少动态偏好。只把指示器的视觉变化移到下一帧，模式、读屏状态与播放意图应即时生效。重叠句和短间隔的精确边界另用 `FullSongWorkspace.test.tsx` 检查。

检查搜索、选句或导航变化时，在干净浏览器上下文运行 `scripts/qa/check-continuity.py`。它先核对构建 SHA，然后用 Edge 和 WebKit 读取实际控件位置、焦点和模式切换帧。按上方对照页参数运行。首段取第一个正文段落，另记章节标题。选句比较同一歌词的文档坐标，横屏用实际命中点检查播放器与导航。离线流程另开允许 Service Worker 的上下文。

排查冷启动或进歌延迟时参考[启动复跑说明](https://github.com/MyKr-YSteinsK/red-repeat/blob/5497b942e76ec314f94d628396089e1c98b1e65d/docs/plan104/README.md)。用两个独立预览分别核对 `version.json`，运行 `scripts/qa/measure-startup.py` 交替测量。测试、编译与截图放在计时之外，不跨批次比较中位数。`check-startup.py` 拦截请求以验证延迟、取消、503 恢复与返回位置。`check-offline.py` 固定使用 4299 端口的子路径预览和全新 Edge 上下文，真实下载后断网重载，验证音频、筛选与返回。

[首句排版与冷暖对照](https://github.com/MyKr-YSteinsK/red-repeat/blob/5497b942e76ec314f94d628396089e1c98b1e65d/docs/plan105/README.md)给出同版噪声、交替计时和字体追踪命令。`profile-entry.py` 记录点击后资源、挂载、同步布局和平台字形，追踪开销与验收计时分开。`check-lyrics.py` 复跑两首歌在双引擎三档视口的原文、读音、末句及播放键命中。短屏首开允许对齐歌曲页头。回曲库时要等换行稳定后再核对位置。曾在 320 × 570、根字号 20px 时因歌页改变外壳宽度，返回第一帧曲名少折一行，最终少滚 27px。收窄边距时只改歌页自身，保留安全区和已有返回规则。

每次记录实际使用入口、iOS 版本与构建号、视口、显示／文字大小、减少动态效果设置与应用 build。
检查曲库搜索时的键盘、学唱选句与底部控件、长歌词及 Ruby、讲解滚动和返回。覆盖工具栏伸缩、
顶部灵动岛和底部安全区。设置与调试可用合成备份检查原生文件选择、确认区和大字号下的独立底栏滚动。
保存微调时使用隔离浏览器状态和安全 origin，普通局域网 HTTP 仅用于界面和播放预览。
播放或更新路径受影响时，实测切后台、离线重开或下一次自然启动。
实际设备记录与桌面 Edge 窄屏 smoke 分开保存。[升级路线与代表场景](升级审查与路线.md)

## 数据地图与恢复

| 位置 | 内容与恢复方式 |
| --- | --- |
| `library/<song-id>/` | 受版本控制的获批公开源。包含 manifest、lyrics、timeline、practice、Markdown、日本语层、MP3 和封面等。按[歌曲内容生成规范](../歌曲内容生成规范.md)写作与验证。 |
| `.private/` | 忽略的候选研究、材料来源和待验输入。由用户单独提供和保存。 |
| `public/library-runtime/`、`dist/`、`.cache/library-compiler/` | 生成的版本化资源、Web 产物、媒体缓存。用编译／构建恢复。 |
| 浏览器 `localStorage` | 练习、速度、最近会话、队列、显示偏好和 Timing。设置页导出备份或独立 Timing 历史，按身份匹配恢复。 |
| 浏览器 Cache Storage | 本地 Catalog、Worker 缓存和完整下载快照。换浏览器重新下载歌曲；先保护已有本机状态。 |
| `docs/delete/` | 本机待手动清理的旧文件。目录内的资料不参与运行、测试或提交。 |

## 活动实现入口

| 领域 | 代码 |
| --- | --- |
| 应用入口、曲库、页面导航 | `src/main.tsx`、`src/App.tsx`、`src/navigation.ts`。曲库主体、卡片、搜索和滑动在 `src/library/`。 |
| Canonical 源与编译 | `src/library/schema.ts`、`source-package.ts`、`validator.ts`、`compiler.ts`、`media.ts` 及对应入口。 |
| Catalog、Runtime 和 Edition 加载 | `src/runtime/runtime-client.ts`、`song-edition-loader.ts`、`song-edition.ts`、`src/library/runtime-schema.ts`、`src/edition/use-song-edition-core.ts`。 |
| 三模式、歌词和过渡 | `src/edition/SongEditionPage.tsx`、各 Workspace、`FeatureMarkdown.tsx`、`LyricDisplayPreferences.tsx`、`src/navigation/stable-context-transition.ts`、`src/App.css`。 |
| 音频生命期与有效区间 | `src/audio/audio-engine.ts`、`src/edition/song-playback-session.ts`、`use-song-edition-playback.ts`、`src/timeline/`。 |
| 本机状态、Timing、备份 | `src/practice/` 中各域 owner、`src/settings/SettingsPage.tsx`、`PersonalBackupPanel.tsx`、`timing-export.ts`、`src/debugger/TimingDebuggerPage.tsx`。 |
| 离线下载和后台更新 | `src/pwa/song-download.ts` 负责事务，`song-download-tasks.ts` 管当前 document 的任务；`cache-routes.ts`、`catalog-cache.ts`、`update-manager.ts`、`register-service-worker-options.ts`、`vite.config.ts` 管缓存与 Worker。 |
| 版本与部署 | `src/settings/ReleaseHistory.tsx` 展示日志，`src/release/` 管账本与分组，`scripts/` 管检查，`.github/workflows/ci.yml` 管质量与 Pages 部署。 |

## 常见定位

- 曲库在 dev 为空或报缺失，先看 `public/library-runtime/catalog.json` 和当前源根，再运行
  `library:compile`。Compiler 使用输出所在文件系统的 `.red-repeat-compiler/`，默认在项目根、公共目录外。
  Node 24 的 SQLite 写锁由操作系统在进程结束时释放。相同输出竞争时等待当前任务结束后重试。
  旧 Runtime 保留至完整 staging 通过引用、文件集合和内容校验。两次 rename 之间最终路径可能短时缺失；
  Windows 占用时释放文件句柄，重跑原命令会先恢复上一份备份，再验证输入。请保留事务目录直到恢复完成。
  若 `public/library-runtime` 重命名为 `previous` 报 EPERM，先核对本轮启动的 Vite 开发服务。Plan-103 在停止本项目开发服务、保留独立 dist 预览后重新编译成功。不要批量终止 Node 进程。
  遇到旧式 `public/library-runtime.tmp-*`，先确认归属并移出 public，再重建；
  `pwa:inspect` 在交付目录重新校验 Runtime。不同输出可以位于不同盘，单个事务的 staging、备份与目标需同文件系统。
- 若 Pages 上传成功但 `deploy-pages` 报找不到本次名称，先核对 run、尝试编号、上传名称与 ID、实际 `main` SHA、部署状态及线上 `version.json`。1.32.0 的前两次尝试在 REST 已列出正确产物时失败，第三次在同一 SHA 成功。[1.32.0 生产记录](https://github.com/MyKr-YSteinsK/red-repeat/actions/runs/45529735640/attempts/3)
- 1.32.1 首次在生产完成 `quality → pages_artifact → deploy`。上传日志、运行内 REST 记录和实际部署请求均指向 `github-pages-1`（ID `14992057039`），随后线上身份探针通过。[首次三阶段生产运行](https://github.com/MyKr-YSteinsK/red-repeat/actions/runs/45547549884)
- 恢复时核对 `pages_artifact` 成功，`deploy` 消费其输出，产物未过期且主线仍等于本次 SHA。确认错误发生在创建 Pages 部署前后，仅对可恢复的失败执行一次 `gh run rerun <run-id> --failed`，然后查询新尝试和线上身份。只重跑部署时沿用成功上传的确切名称与 ID。若产物过期、名称重复、主线已前进或部署结果不明，先核对当前状态，再决定是否为获批主线重新构建。PR 只跑质量门槛。[GitHub 重跑语义](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs)
- 线上显示旧版本，先核对 `version.json` 的版本与 SHA，接着按客户端区分当前 document 和等待 worker。
  检查实际 CI 记录与自然重开结果。保留本机 Cache Storage 和 localStorage 以便验证。
- 发现同曲 Timing 未套用，先对照完整 song／Edition／audio／Timeline 与当前 Occurrence，
  再在设置查看原身份归档。Timing correction 入库需要与当前源一致，备份恢复也按各域兼容规则检查。
- 需要调试 H1/H2、取消、丢失资源或多入口导航时，使用隔离的浏览器 profile 与独立构建；
  以 manifest、缓存响应、故障后可用性和最终读取的数据为证据。
