# 续唱、待练与下载

[RED-Plan-108](https://github.com/MyKr-YSteinsK/red-repeat/issues/23) · 1.33.0 候选 · 基线 `84d0c17ea2fc` → `1856c7639026`

回来想继续唱，点封面。要找自己收下的句子，点「待练」。同一首歌的两句即使文字一样，也能通过第几段、第几句分辨。歌词旁没有常驻的移除按钮，只有点「整理」才会出现。歌曲的下载仍在歌曲行操作。

![同一首歌的继续入口。左为之前，右为现在](webkit-393-start.webp)

## 为什么把继续放在封面

[Apple Music 队列](https://support.apple.com/guide/iphone/queue-up-your-music-ipha4521ef7d/ios)与 [Spotify 播放队列](https://support.spotify.com/us/article/play-queue/)都把调序和移出放在队列内。这里的队列存的是用户挑出的歌词。点它只定位到句子，保留原来的播放意图和下载状态。

在同一曲库试过三种排法。393 × 852 下在搜索框下加一行会把第一首歌的上沿从 306 推到 382 px。底部悬浮入口能保持原上沿，但会挡住列表末尾。把入口放进原封套，在 393 × 620 的试排中能直接点到四首歌的中心，另外两种各三首。没有续读记录时仍显示原来的三张唱片。真正的歌曲和位置在打开时按身份核验。

| 视口 | 继续上沿 | 待练上沿 | 搜索框上沿 | 第一首上沿 | 首个待练行高 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 393 × 852 | 835 → 68 | 917 → 249 | 188 → 188 | 306 → 306 | 127.9 → 77.8 |
| 320 × 570，根字号 20px | 989 → 64 | 1096 → 226 | 154 → 155 | 285 → 286 | 198.9 → 138.9 |
| 852 × 393 | 550 → 89 | 631 → 219 | 161 → 162 | 275 → 276 | 69 → 77.8 |
| 1440 × 920 | 721 → 115 | 802 → 390 | 329 → 329 | 446 → 446 | 69 → 77.8 |

Edge 159 和桌面 WebKit 26.5 使用相同的四组窗口，单位为 CSS px。上沿取整。新旧均点一次继续，手机上省去的是向下滚动找入口。短屏多用 1 px 高度保证首次打开和有续读记录时搜索框齐平。宽屏每行多出约 9 px，换来了完整上下文。触控区两版最小都为 44 px。

![相同的八条记录，左为旧版，右为现在](webkit-393-queue.webp)

[整理前后](webkit-393-edit.webp) · [放大文字后从队尾返回](webkit-320-back.webp) · [短横屏](edge-852-queue.webp) · [桌面](edge-1440-queue.webp)

## 操作与失败恢复

- 八条合成记录涉及四首在库歌曲和一首已移除的歌，含同歌多句与旧版本。仅六条能打开。旧版会在调序后重验所有记录，WebKit 下按回车后立即取样，四组都暂时只剩零条链接。现在 8/8 组仍保有六条，移动的行接住焦点。排序后点新第一行，进入 NIGHT DANCER 第五段的 `o016`，不会误开第一段的 `o001`。继续上次独立定位到另一首歌的 `o008`。
- 旧版从歌词返回时队列收起。现在返回队头或末句仍在原行，焦点落在该行，队尾上沿变化 0 px。曾复现异步占位换回长歌词时队尾偏移，减少动态效果下的极短过渡又会让几何测量晚一帧。如今只为同宽下正在核验的行保留旧高度，离页前解绑列表滚动监听，收到结果时不再补滚动。
- 在慢读取时改搜、清空、改筛选、主动滚动、打开待练或移出刚点开的行，以更新的操作为准。存储写入失败、记录无法解析、版本不一致均有独立回归。重复歌词共用歌曲核验，入口与实际打开共用同一次演唱的身份检查。
- 两个引擎均在新上下文将一次音频请求停在 14/15，再返回 503，重试后下载完成。断网只剩该歌的三条待练可用。选中第二条、返回、联网重试另一歌、移出一条待练后下载仍在。再移除下载，七条待练原样保留。首次构建 `83e37fbbc403` 禁用 Service Worker 并断网后，WebKit 曾显示破图。现在缺图用本地唱片代替，重新联网后加载真实封面。图像失败不会触发歌曲下载。

![下载进行中、失败重试和独立的封面失败场景](edge-states.webp)

[首次候选破图与修复后联网恢复](webkit-cover.webp)

## 复跑

在两个独立的生产预览中分别提供基线与候选，base 均为 `/red-repeat/`，端口为 4298 与 4299。候选构建前把 `RED_REPEAT_BUILD_SHA` 设为账本提交的完整 SHA。运行时的六曲 93 个文件逐一比对未变。所有持久状态均由公开歌曲生成，仅写入一次性浏览器配置。

```powershell
$d = 'docs/delete/RED-Plan-108'
python -X utf8 scripts/qa/check-queue.py "$d/before" 84d0c17ea2fc --port 4298 --baseline
python -X utf8 scripts/qa/check-queue.py "$d/after" 1856c7639026
python -X utf8 scripts/qa/check-startup.py "$d/after" 1856c7639026
python -X utf8 scripts/qa/check-lyrics.py "$d/after" 1856c7639026
python -X utf8 scripts/qa/check-continuity.py "$d/after" 1856c7639026 --edge 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
python -X utf8 scripts/qa/check-offline.py 1856c7639026
```

[基线](before.json) · [候选](after.json) · [跨页操作](continuity.json) · [离线记录](offline.json)

待练脚本禁用 Service Worker，便于单独验证缓存回退与缺图。另用 Edge 启用真实 Service Worker，核对 15/15 个资源、离线重载、单音频实例、三种模式的播放时钟和返回位置。Real-device verification: not executed。未测实体 iPhone、已安装 PWA、系统键盘和主观听感。
