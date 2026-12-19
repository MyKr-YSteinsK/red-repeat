# 当前状态

## 当前工作

2026-12-12 起由 Codex 全程负责连续体验升级。按[全站复审与路线](升级审查与路线.md)和[工程约定](GOVERNANCE.md)依次发布 Issue、开发、自动验收、自审与回填。工作分支为 `codex/experience-continuity`。生产版本仍为 1.32.1。

### 1.33.0 候选

| 开发记录 | 对应提交 | 交付内容 |
| --- | --- | --- |
| [Plan-99](https://github.com/MyKr-YSteinsK/red-repeat/issues/13) | `649f208` | 全站复审、设计资料与连续开发规则 |
| [Plan-100](https://github.com/MyKr-YSteinsK/red-repeat/issues/14) | `9ee89b6` | 曲库封套、搜索位置、下载状态与慢请求取消 |
| [Plan-101](https://github.com/MyKr-YSteinsK/red-repeat/issues/15) | `5b3df40` | 三模式阅读、当前句、跨页操作、封面与焦点 |
| [Plan-102](https://github.com/MyKr-YSteinsK/red-repeat/issues/16) | `90bfd8e` | 更新日志、备份提示、微调与导出 |
| [Plan-103](https://github.com/MyKr-YSteinsK/red-repeat/issues/17) | `a1e9db4`、`a74d861` | 排版、横屏、动效、封面占位与返回歌词的可见性 |
| [Plan-104](https://github.com/MyKr-YSteinsK/red-repeat/issues/19) | `b5b768b`、`627cb72` | 列表未到时先搜索，慢进歌可取消，失败重试，复用缩略图和校正滚动。讲解引用首帧选中指定位置 |
| [Plan-105](https://github.com/MyKr-YSteinsK/red-repeat/issues/20) | `59cd95b`、`2356411` | 首句与播放键在短屏同屏可见。合并重复字重、对齐读音续行，修正返回曲库一行的偏移 |
| [Plan-106](https://github.com/MyKr-YSteinsK/red-repeat/issues/21) | `b4c041f`、`78c465f` | 区分主次句与手选目标，跟随间奏，远距离直接定位，修正首切全曲时滑块跳帧 |
| [Plan-107](https://github.com/MyKr-YSteinsK/red-repeat/issues/22) | `6f54627`、`3331f04` | 讲解换篇与章节共用一行，段末来源可展开，修复长文末尾切换侧栏篇目后看不到新标题 |
| [Plan-108](https://github.com/MyKr-YSteinsK/red-repeat/issues/23) | `95c166c`、`c7e3ccf` | 用封套接续上次，待练改按歌词定位。排序后可以直接进歌，返回保留位置。断网缺图使用唱片占位。 |
| [Plan-109](https://github.com/MyKr-YSteinsK/red-repeat/issues/24) | `713b18f`、`1d131e3`、`7cf5556`、`edbb124` | 新增四曲、47 组练习和 11 篇讲解。初校时间和来稿字形差异随曲记录。 |
| [Plan-110](https://github.com/MyKr-YSteinsK/red-repeat/issues/25) | `5abbdd1`、`22f205d`、`b20c31b`、`fb42117` | 重写原六曲全部 44 篇，精编为 29 篇，含 163 个不同的回听目标。保留四首新歌的 11 篇。 |
| [Plan-111](https://github.com/MyKr-YSteinsK/red-repeat/issues/26) | `2f1bd84` | 曲库、歌词、讲解、设置和调试跟随系统昼夜外观。保留原图，提升浅色封面上的文字和搜索提示对比。 |
| [Plan-112](https://github.com/MyKr-YSteinsK/red-repeat/issues/27) | `76ba158`、`17a4533`、`b3ae3f0`、`7b9c5bc` | 歌页底部可以切换模式和回曲库，相关讲解保留「回原句」。横屏播放器靠右，短屏换篇给开头留出空间。 |
| [Plan-113](https://github.com/MyKr-YSteinsK/red-repeat/issues/28) | `74076b9`、`9b7ce0d` | 核对四首录音，订正《プルートー》《GASSHOW》的 10 个歌词段，保留双关和异文。 |
| [Plan-114](https://github.com/MyKr-YSteinsK/red-repeat/issues/29) | `660bf81`、`a76742b`、`95554aa` | 提示避开播放器，进歌与返回用同一张封面标示位置，修复歌词刚出现时点唱被忽略。 |
| [Plan-115](https://github.com/MyKr-YSteinsK/red-repeat/issues/30) | `81ca944` | 从六首旧版升级到十首。两次 503 后恢复，核对自然接管和合成的进度、速度、校准、最近位置及待练。 |
| [Plan-116](https://github.com/MyKr-YSteinsK/red-repeat/issues/31) | `f346c08` | 设置按实际安装状态区分发现版本、正在准备、失败重试和下次启动生效，首次打开不再误报。 |

主要交互改变按 MINOR 合批。Plan-103 的版本账本 `3593efa` 指向产品提交 `a74d861`。[六页对照与录像](../plan103/README.md)记录首轮候选。Plan-104 以 `14d646c96566` 测量启动，首次 CI 发现讲解引用首帧偶发选错重复句。修复后同一候选的账本更新到 `b45185f79451`，对应产品 `627cb72`。[Plan-104 回执](https://github.com/MyKr-YSteinsK/red-repeat/issues/19)留存当时的 CI。

[启动与进歌实测](../plan104/README.md)确认输入框提前可用。[首句与读音实测](../plan105/README.md)记录了冷暖交替计时、字体追踪和三种屏幕。Plan-105 首次测量构建 `affeb7657f9f`，短屏返回修正后的复跑构建为 `414f8039af61`，对应产品 `2356411`。见 [Plan-105 回执](https://github.com/MyKr-YSteinsK/red-repeat/issues/20)。

2026-12-19 [全曲跟随与切换实测](../plan106/README.md)在首次构建 `072003de09f9` 发现 WebKit 滑块中间帧偶发缺失。修复后的产品提交为 `78c465f`，1.33.0 账本与浏览器构建为 `f8d78b2e713d`。最终分支与 CI 见 [Plan-106 回执](https://github.com/MyKr-YSteinsK/red-repeat/issues/21)和[草稿 PR #18](https://github.com/MyKr-YSteinsK/red-repeat/pull/18)。未执行生产发布。

[六曲讲解对照](../plan107/README.md)在 `a31f926c8e7e` 发现并排时部分试听选项看不见时间。调整次数和时间顺序并让窄屏分行，最终 1.33.0 候选构建 `84d0c17ea2fc`，产品 `3331f04`。最终检查与分支头见 [Plan-107 回执](https://github.com/MyKr-YSteinsK/red-repeat/issues/22)。生产仍为 1.32.1。

[曲库续唱、待练与下载对照](../plan108/README.md)在首次构建 `83e37fbbc403` 发现禁用 Service Worker 且断网时 WebKit 出现破图，修复后以 `1856c7639026` 复测。1.33.0 候选账本指向产品 `c7e3ccf`。分支与 CI 见 [Plan-108 回执](https://github.com/MyKr-YSteinsK/red-repeat/issues/23)。

[四首新歌与来源](../plan109/README.md)在 `6129e34a6ef0` 验收，1.33.0 候选账本对应产品 `edbb124`。旧六曲身份保持不变。新曲均为 Provisional Timing，当时保留的疑字已在 Plan-113 复核。CI 与分支头见 [Plan-109 回执](https://github.com/MyKr-YSteinsK/red-repeat/issues/24)。

[篇目、听读与升级演练](../plan110/README.md)覆盖全库 10 首、40 篇。初稿 `9207adfec8e0` 的连续回听卡片把部分正文推到首屏以外。该轮 1.33.0 候选账本 `6441e4d53d20` 指向产品 `fb42117`，六曲新身份及旧稿去向见[篇目](../plan110/篇目.md)。旧校准保持原身份，最近会话、待练与普通备份不自动迁移。分支与 CI 见 [Plan-110 回执](https://github.com/MyKr-YSteinsK/red-repeat/issues/25)。

[昼夜外观、辅助偏好和对比测量](../plan111/README.md)对应 1.33.0 候选账本 `235263f2e762`，产品 `2f1bd84`。本轮保留 121 份曲库运行文件。分支与 CI 见 [Plan-111 回执](https://github.com/MyKr-YSteinsK/red-repeat/issues/26)。

[单手导航、首尾句和手势区](../plan112/README.md)的 1.33.0 候选账本与验收构建为 `2d6dd667f59f`，产品 `7b9c5bc`。针对大字首句、横屏全曲播放键和引用开篇的短屏阅读做了三次修正。分支与 CI 见 [Plan-112 回执](https://github.com/MyKr-YSteinsK/red-repeat/issues/27)。

[四曲校订与回听](../plan113/README.md)的 1.33.0 候选账本与验收构建为 `dccc6e91b7df`，产品 `9b7ce0d`。两首歌的 Edition 身份更新，音频、时间、练习及另外八首均未改变。按同版发行资料和实际演唱订正明确错字，保留有意双关，逐项记录差异与录音位置。分支与 CI 见 [Plan-113 回执](https://github.com/MyKr-YSteinsK/red-repeat/issues/28)。

[进出歌曲、提示与首帧点唱](../plan114/README.md)的 1.33.0 候选账本与验收构建为 `9a5483521fc4`，产品 `95554aa`。普通曲目从列表进入和返回采用可打断的局部动效，保留减少动态偏好。十曲共 98 处提示按演唱位置检查。分支与 CI 见 [Plan-114 回执](https://github.com/MyKr-YSteinsK/red-repeat/issues/29)。

[旧版六曲升级演练](../plan115/README.md)用主线 `74dd7c5df104` 的本地重建和 1.33.0 候选 `9a5483521fc4`。测试与文档不升版本，产品仍为 `95554aa`。Edge 断网实播 10/10，Windows WebKit 验证服务器不可用时的缓存和分段读取。分支与 CI 见 [Plan-115 回执](https://github.com/MyKr-YSteinsK/red-repeat/issues/30)。

[应用更新提示](../plan116/README.md)已修正旧候选的初装误报、安装失败和重试提示。当前 1.33.0 候选产品 `f346c08`，版本账本与双浏览器实测构建 `d677f923f95b`。正常更新仍等最后一张旧页面关闭后才切换。单独断开版本查询不会取消已经就绪的更新。从六曲升级到十曲已复测。原 1.32.1 页面在切换前仍按旧逻辑显示。分支头与 CI 见 [Plan-116 回执](https://github.com/MyKr-YSteinsK/red-repeat/issues/31)。生产仍为 1.32.1。

项目所有者只使用 iPhone 14 Pro，目标为这台设备支持的最新正式版 iOS。先核对在途 Issue，本轮[设备体验方向](升级审查与路线.md#iphone-14-pro-体验升级)已覆盖昼夜、单手与动效。本轮十曲、四十篇讲解和升级回归已纳入[草稿 PR #18](https://github.com/MyKr-YSteinsK/red-repeat/pull/18)。生产发布需独立授权。后续体验改进先据实际问题或新的任务发 Issue。常规开发不设人工验收阶段。

## 生产基线

**1.32.1 已正式发布。** 2026-11-25，PR #12 将已审阅的 `ed306a18f137` 合入 `main@ebcc348fa5f9`。首次上线回读为 `1.32.1 / ebcc348fa5f9`。线上产品、远端 `v1.32.1` 和版本账本均指向 `7c5521c`，79 条版本及 tag 校验通过。文档同步后生产构建为 `74dd7c5df104`。[Release](https://github.com/MyKr-YSteinsK/red-repeat/releases/tag/v1.32.1) · [Plan-98](https://github.com/MyKr-YSteinsK/red-repeat/issues/11)

三阶段生产流程首次执行即通过。质量检查通过 54 个文件、475 项测试和双路径 PWA 检查。上传和部署日志均记录产物 `github-pages-1`（ID `14992057039`），部署请求使用相同 ID，Pages 环境部署 `8048530100` 成功。此前 1.32.0 设置和逐句微调的发布与重试记录保存在 Plan-97。[1.32.1 生产 CI](https://github.com/MyKr-YSteinsK/red-repeat/actions/runs/45547549884) · [1.32.0 发布回执](https://github.com/MyKr-YSteinsK/red-repeat/issues/9#issuecomment-7150439143)

Plan-98 收尾时进入真实使用反馈阶段。曲库、学唱、全曲、讲解、设置和逐句微调均已上线。iPhone 14 Pro Safari／主屏幕 PWA 的日常阅读、触控和自然启动接管留待使用时记录。常规真机观察与当前自动验收分开。[观察入口](RUNBOOK.md#iphone-体验验收)

发布前对照使用浏览器构建 `b314e4899f8d`。393×570 样本的讲解返回栏减少 48 px，微调底栏减少 53 px。十轮密集歌词四次选播和暂停的脚本时间中位数由 174.5 ms 降至 100.3 ms。[截图、测量与复跑入口](../plan98/README.md)

六曲 93 个运行时文件与升级前逐字节一致。Zod 4.6.6 下生产审计为零告警，全量仍有 21 项开发工具链告警。
[升级审查与路线](升级审查与路线.md)记录解析入口、审计分组和 iPhone 14 Pro 设计方向。
初次工程升级的本地与 Ubuntu 证据见历史回执。
[RED-Plan-93](https://github.com/MyKr-YSteinsK/red-repeat/issues/2) · [RED-Plan-94](https://github.com/MyKr-YSteinsK/red-repeat/issues/3)

### 1.29.1 候选实测

元数据提交 `e650f7d` 指向上面的 94 产品提交。Windows 使用 Node 24.16.0 / npm 11.13.0 从该锁文件
干净安装。54 个测试文件共 464 项通过，lint 为零错误、8 条既有告警，类型检查、六曲源校验、
仓库卫生和 75 条版本记录检查通过。两个 base 的构建与 PWA 产物检查通过，六条源警告均为可选 hero 缺失。
Edge 158.0.4370.33（390×844）在本地子路径验证六曲曲库、下载 NIGHT DANCER、断网三模式与返回恢复筛选，
并用错误歌词响应检验格式提示与重试恢复。真实 Windows 文件占用及跨盘自定义输出也已验收。
Ubuntu 首轮 quality 通过，部署 job 跳过。[首轮 CI](https://github.com/MyKr-YSteinsK/red-repeat/actions/runs/45322064113)

93／94 的 PR 质量结果见上述 Issue 回执。1.29.1 线上身份已在发布时核实，已安装客户端跨版本接管按实际设备记录。

## 现行能力

- 曲库优先读取可用的本地 Catalog 并在后台刷新缓存。有标题／歌手／专辑／songId 搜索及显式别名，
  以实际完成的快照筛选离线歌曲。手动下载与曲库的 H1→H2 刷新共享每首歌的任务，可看进度、取消和重试。
  任务状态跨页面保留在当前 App document 内。
- 进入歌曲时先解析活动 manifest。已准备的 Core 可复用，Practice 的就绪独立于可选讲解正文。
  三模式共享播放会话和有效时序，支持响应式歌词、Ruby、罗马字、译文和最近学习位置。
- 进度、速度、队列和歌词显示是本地状态。设置可进行白名单备份预览及恢复，也可独立导出 Timing 历史。
  Timing Debugger 的保存和导出按完整身份作用。
- 更新由后台探测和准备。用户在自然下次启动使用已准备的新 build。现有 Workbox 路由按需缓存资源，
  手动离线下载按 manifest 维护可用性。

## 已发布歌曲源

2026-11-23 从六个当前源包的 JSON 与 Feature 文件核对清单。

| Song ID | Segment | Occurrence | Section | Practice Unit | Feature |
| --- | ---: | ---: | ---: | ---: | ---: |
| `work-millennium-parade` | 61 | 61 | 11 | 10 | 7 |
| `senbonzakura` | 30 | 45 | 10 | 6 | 6 |
| `night-dancer-imase` | 34 | 49 | 11 | 11 | 7 |
| `shinkai-shoujo` | 43 | 43 | 12 | 12 | 8 |
| `mousou-kanshou-daishou-renmei` | 46 | 57 | 16 | 16 | 8 |
| `doushite-takase-toya` | 26 | 33 | 9 | 9 | 8 |
| **合计** | **240** | **288** | **69** | **64** | **44** |

`Ｗ●ＲＫ` 和 `千本桜` 的历史校准覆盖与适用身份见[历史归档摘要](HISTORY.md)。
NIGHT DANCER、深海少女、妄想感傷代償連盟、どうして仍按现有记录为 Provisional Timing。

## 维护基线 97ac404 的历史验收

本轮把孵化入口、仓库运维和历史证据整理为本目录，退役无活动入口的旧 Practice、Catalog resume、
预热和旧范围辅助模块及其专用测试。曲库主体与卡片、设置更新日志已从页面拆出。歌曲源、Runtime schema、
音频命令、存储键、PWA 配置和 CI 随当前合同维护。

- 相关测试 74 项通过。完整 Vitest 为 53 个文件、456 项通过。Lint 有 8 条既有
  `react-refresh/only-export-components` 警告，零错误。
- Library validation 为六个 Edition 与六条既有可选 hero artwork 警告。子路径 build 产出 93 个 Runtime 文件。
  `repo:hygiene`、`release:verify` 和 `pwa:inspect -- /red-repeat/` 通过。
- 隔离 Edge `158.0.4370.33`（390×844）验证曲库搜索、下载与离线筛选、断网进入已下载的 NIGHT DANCER 并切换
  三种模式、回曲库保存筛选、设置日志与 Timing Debugger 入口。iOS 真机、installed-PWA 跨版本激活、
  新的听感校准及生产部署验收本轮未执行。

接手维护已随 `codex/incubator-refresh` 纳入升级分支历史。95–98 已发布的体验改动与真实使用观察项见[升级审查与路线](升级审查与路线.md)。历史审稿中的 HOLD 和旧验证结论按对应快照使用。
