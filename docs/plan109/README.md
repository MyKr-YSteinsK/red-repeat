# 四首新歌，十一篇讲解

[RED-Plan-109](https://github.com/MyKr-YSteinsK/red-repeat/issues/24) · [候选 PR #18](https://github.com/MyKr-YSteinsK/red-repeat/pull/18) · [资料逐条核对](来源.md) · [音频与封面身份](recordings.json) · [浏览器结果](editions.json)

这次增加了 47 个练习组。从讲解读到织姬的告别，可以在原处听 9Lana 唱她想守住的那一天。要辨认《プルートー》第二遍副歌为什么突然停下，先听文章里的短句，再选第一遍或末遍作对照。

![在相同尺寸练习日英混唱和日文快歌](sing.webp)

![两篇讲解分别从告别和海啸开场](read.webp)

## 版本与输入

项目所有者确认具备四首素材的公开传播权并授权提交。音频使用提供的 MP3。封面按网易云音乐同一录音的专辑标识取原图，均逐字节保存。LRC 的 162 个时间行与网易云对应文本核对，空行不建练习。中文参照语境和网易云译文重新写作。附图为 393 × 852 浏览器截图，拼图左右分别为 Edge、WebKit 及 WebKit、Edge。

| 录音与网易云曲目 | 产品提交 | 封面 | 句型 / 演唱 | 练习组 | 讲解 / 引用 |
| --- | --- | --- | --- | --- | --- |
| [ELLEY · Burn It Out](https://music.163.com/song?id=2719716669) · 日版 OST Part.1 | `713b18f` | JPG 3000² | 16 / 22 | 7 | 2 / 8 |
| [9Lana · 螺旋](https://music.163.com/song?id=3415867798) · Acoustic Ver. | `1d131e3` | JPG 1417² | 38 / 46 | 13 | 3 / 14 |
| [illion · GASSHOW](https://music.163.com/song?id=26116350) · UBU | `7cf5556` | PNG 499² | 25 / 25 | 11 | 3 / 14 |
| [CLAN QUEEN · プルートー](https://music.163.com/song?id=2092199684) · 单曲 | `edbb124` | JPG 1500² | 39 / 59 | 16 | 3 / 14 |

合计 118 个 Segment、152 个 Occurrence、43 个 Section。395 个 Ruby 区间覆盖全部汉字及片假名。116 句提供罗马字，其余两句为纯英文。50 个歌词引用使用原句对象，19 个不同的资料地址在文章里出现 20 次。新增长期检查 `fecfd2a`，1.33.0 候选账本与本地验收构建 `6129e34a6ef0` 指向产品 `edbb124`。生产发布另行处理。

## 听到的边界与原稿差异

四首均为 **Provisional Timing**。本地解码和人声分离用于定位，比较分段能量、原录音和邻句进出片段，分开处理叠唱、呼吸和器乐。60 处起点相对 LRC 偏移至少 200 ms。没有任何一句直接取下一条 LRC 时间作终点。分析用的声轨未入库。未执行用户逐句听感校准，不能标为 Calibrated。

- 《Burn It Out》开头气声留在引子。副歌主次声部有 9 处短叠唱，保留各句收音并标注切换，重点复听 `o008 → o009` 的低声切入与 `o018` 英语延音。
- 《螺旋》排除 10 个无词时间标记。`o006` 收在 34.490 秒，`o007` 于 53.330 秒回来。另设第二次间奏和尾奏。括注的灯光和轨迹／奇迹各只唱一次，保留双写。
- 《プルートー》按来稿原字展示，不把其他版本文字整段贴回。`o042` 只取原行实际唱出的前半句作 `s039`，不在第二遍教唱未出现的「等我」。首尾两遍仍引用完整 `s024`。`o045` 起于 182.225 秒，比原标签晚 1.635 秒，前一句的感叹留在前句。三处「弄した」的起音与前一长音相连，仍值得细调。
- 源字形与[同版发行页](https://s.awa.fm/track/7c18b3ac0b06d7f7de96)不尽相同。欲念公寓、体罚、冥界裁判、吟诵、盘绕、咒语和第二遍形容词所在行保留 LRC 输入，听到的读法另作注音或跟唱提示。结尾的 `o056` 书面带否定形式，录音收在「れ」，中文保留书面义。本次入库时原字等待确认。后续已按所有者确认的口径[订正原文、读音和尾句译文](../plan113/README.md)。
- 《GASSHOW》的古写、同字异音和「真実」按发音标注。`o008` 的首音在 55.095 秒，上一句的「も」没有带入。初版末词写法与听到的 いらない 有别，后在 [Plan-113](../plan113/README.md) 按实唱订正。`o025` 结束后余下约 21 秒尾奏。最后的合声和波浪起句待日后听感精调。

## 验收

- 对照上轮 `1856c7639026`，六首旧歌的目录记录和 92 个独立文件逐一相同。目录新增四首、43 个独立文件，含目录合计 136 个。4 份音源 SHA-256 与 Timeline、原件一致，封面与网易云原图一致。Library 通过，仅 10 条可选 hero 图提示。
- `npm test -- --maxWorkers=2 src/library src/edition/ExplainLyricQuote.test.tsx src/edition/ExplainWorkspace.test.tsx src/edition/FeatureMarkdown.test.tsx src/runtime src/offline` 通过 19 文件 144 项。根路径和 `/red-repeat/` 分别构建与 PWA 静态检查通过，版本 80 条通过，仓库卫生通过，lint 无错误、8 条既有警告。
- 最终子路径预览在 4299 端口运行。用 `python -X utf8 scripts/qa/check-editions.py docs/delete/qa/editions 6129e34a6ef0` 复现。Edge 159 与桌面 WebKit 26.5 分别跑 393 × 852、320 × 570（根字号 20 px）、852 × 393。每轮逐篇核对标题、来源、可选位置和译文，检查引用没有注音相撞、试听按钮至少 44 px 高和页面没有水平溢出。
- 两引擎在 393 宽各实播 16 次，覆盖首句、全曲中段与末句、讲解选段和返回暂停。Edge 使用全新隔离上下文，先下载后断网重载，43/43 个资源命中，4 份运行时音频摘要吻合，全部四首见 Service Worker 的 206 响应。WebKit 在线。每个页面只使用一个音频对象。
- `check-continuity.py`、`check-startup.py`、`check-lyrics.py`、`check-queue.py` 和 `check-offline.py` 通过。清空搜索比对实际歌曲集合，6 条有效待练链接断言保留。旧曲断网原位返回偏移为 0 px。
- Real-device verification: not executed。未在 iPhone、iOS Safari、主屏安装版实测。自动化覆盖播放器状态与定位，不能替代人工听感。
