# 从傍晚唱到夜里

[RED-Plan-111](https://github.com/MyKr-YSteinsK/red-repeat/issues/26) · [候选 PR #18](https://github.com/MyKr-YSteinsK/red-repeat/pull/18) · [逐项读数](measurements.json)

《螺旋》唱到「記憶を辿って」时，手机切换到深色。底纸暗下来，蓝黑相间的封面保留原色，唱到的那一句留下酒红底和一道细线。日文、假名、中文译文和罗马字仍在原来的位置。继续往下读，从织姬的五辈子读到她想守住的今天。

以下对照的左边为日间，右边为夜间。曲库、学唱和讲解取自 WebKit，全曲和选段取自 Edge。截图宽 393、高 852 个 CSS 像素。系统偏好在同一页面切换，播放时间也在走。

![开场的唱片与搜索](catalog.webp)

![学唱的第一句](practice.webp)

![全曲选句播放](playing.webp)

![讲解的第一段](story.webp)

[查看选段面板](picker.webp) · [设置与无效备份](tools.webp) · [调整切口到保存完成](timing.webp)

## 哪些地方值得改

- [Apple 的深色界面示例](https://developer.apple.com/videos/play/wwdc2019/808/)用不同亮度区分底面和浮层。这里让纸面、卡片、选段与播放器逐层变亮。浮层保持实色，后面滚过的歌词不会和按钮叠字。整块选项直接变白会抢走注意力，常规夜间改用灰紫色。
- 依据 [WebKit 的外观说明](https://webkit.org/blog/8840/dark-mode-support-in-webkit/)，浏览器和表单使用 `color-scheme`，页面按系统偏好换色。输入焦点和播放器留在原页面，没有新主题开关、网络请求、收藏字段或本机记录。浏览器顶栏颜色只作提示，实际取色要结合 [Safari 的背景采样](https://bugs.webkit.org/show_bug.cgi?id=301756)观察。PWA manifest 和启动接管机制不变。
- [Apple 材质指南](https://developer.apple.com/design/human-interface-guidelines/materials)强调不同背景下的可读性。原图继续用于封面与大图。只给文字背后的副本加深遮罩。开启增强对比或减少透明时去掉这层图像，保留封面。强制颜色下用下划线、边线与系统色标示状态。

![从左到右依次为减少透明、增强对比、强制颜色](options.webp)

## 同口径的变化

对照为 `6441e4d53d20`，新的 1.33.0 候选账本与浏览器构建为 `235263f2e762`，产品提交为 `2f1bd84`。两者都在本机启动 `/red-repeat/` 子路径生产构建。下表按比值列出，保留两位小数，向下截断。旧版在两种偏好下均为亮底。

| 393 × 852 的文字与边界 | 旧版 | 新版日间 | 新版夜间 |
| --- | ---: | ---: | ---: |
| 搜索提示，WebKit | 2.35 | 6.05 | 8.03 |
| 搜索提示，Edge | 4.60 | 6.05 | 8.03 |
| 输入时外圈相对底纸 | 5.52 | 5.52 | 7.98 |
| 学唱当前句侧线相对选中底色 | 5.02 | 5.02 | 5.93 |
| 学唱播放键红色填充相对底栏 | 2.79 | 3.36 | 3.11 |
| 三模式选中底板相对底纸 | 16.48 | 16.48 | 3.34 |
| 《プルートー》歌页文字底色区域，双引擎最低 | 5.07 | 7.94 | 7.94 |
| 同区域改用纯白背景压力样本，双引擎最低 | 4.08 | 6.72 | 6.72 |

普通文字参考 [4.5∶1](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)，非文本状态参考 [3∶1](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)。实色样本按计算样式和祖先背景合成，选中导航计入滑动底板。渐变与图片在隔离页暂时隐藏文字，读取对应布局矩形的底色像素，叠加实际前景透明度再取最低值。歌手和标题按整块文字区域保守计算，返回取内部文字范围。纯白样本仅替换模糊背景层。未用抗锯齿边缘反推字色。这些抽样无法证明所有界面或所有封面满足无障碍标准。

## 检查与复跑

- Windows Edge 159.0.4402.55 和 WebKit 26.5，393 × 852 触摸、3 倍采样。另测 320 × 570、20 px 根字号与减少动态，852 × 393 触摸横屏，1366 × 850 桌面。每个引擎的 393 视口覆盖 20 对昼夜状态，其他各 7 对。两端都观察到增强对比和强制颜色媒体条件命中，减少透明另用 Edge 模拟。
- 候选合计 82 对外观切换，644 个实色文字样本最低 4.87，64 个状态样本最低 3.11。每次切换的页面纵向位移均为 0，焦点保留。抽查播放、导航、句子和选段控件最小高度 44 px。393 下《螺旋》首句仍在 y=416.2。切换期间同一媒体元素的时钟继续前进，Edge 1.22 秒、WebKit 2.80 秒，含截图时间，不能用来推断响应速度。
- 回归搜索、待练、选句、章节、出处和返回。隔离环境导入无效 JSON、调整并保存 +20 ms。禁用 Worker 时采集到设置的检查失败提示。另开启 Worker，完成《NIGHT DANCER》12/12 资源离线重载、外观切换、三模式单音频播放、206 响应与搜索筛选原位返回。
- 20 个文件的 238 项关联测试通过。两个部署路径的 PWA 构建通过。121 份曲库运行文件按相对路径与 SHA-256 一一相同。版本检查 80 项。仓库检查通过，lint 无错误，保留 8 条既有 Fast Refresh 提示。
- Real-device verification: not executed。iPhone 14 Pro 的实际 OLED 亮度、Safari 状态栏、主屏幕启动、系统手势和听感没有在本轮测量。浏览器桌面引擎模拟仅用于检查产品行为。

在有 Playwright Python、Edge 和 WebKit 的环境运行。旧产物放在 4298，新产物放在 4299。两个入口都绑定回环地址。复跑旧构建时给外观脚本追加 `--port 4298 --baseline --phone`，图层脚本追加 `--port 4298 --baseline`，同时替换预期构建和输出目录。下列示例对应本轮候选。

```powershell
$build = '235263f2e762'
$out = 'docs/delete/RED-Plan-111/after'
python -X utf8 scripts/qa/check-appearance.py $out $build
python -X utf8 scripts/qa/check-appearance-layers.py $out $build
python -X utf8 scripts/qa/check-offline.py $build --dark
python -X utf8 scripts/qa/check-continuity.py $out $build --edge 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
python -X utf8 scripts/qa/check-lyrics.py $out $build
python -X utf8 scripts/qa/check-reader.py $out $build
python -X utf8 scripts/qa/check-queue.py $out $build
```
