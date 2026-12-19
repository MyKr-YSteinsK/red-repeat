# 当前状态

## 1.33.0 · 从找到歌，到唱好这一句

[线上曲库](https://mykr-ysteinsk.github.io/red-repeat/) · [当前部署身份](https://mykr-ysteinsk.github.io/red-repeat/version.json) · [发布记录](https://github.com/MyKr-YSteinsK/red-repeat/releases/tag/v1.33.0) · [发布核验与收口](https://github.com/MyKr-YSteinsK/red-repeat/issues/32)

项目用于个人 iPhone 14 Pro。以 `main` 为唯一长期分支。阶段升级覆盖曲库、学唱、全曲、讲解、设置和微调，支持跟随系统昼夜外观与减少动态效果。版本账本指向产品提交 `f346c08`，部署构建取实际主线 SHA。线上身份与已安装应用的当前版本需分别核对。

## 曲库

| 歌曲 | 歌词段 | 演唱次数 | 章节 | 练习组 | 讲解 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Burn It Out | 16 | 22 | 8 | 7 | 2 |
| どうして | 26 | 33 | 9 | 9 | 4 |
| GASSHOW | 25 | 25 | 8 | 11 | 3 |
| 妄想感傷代償連盟 | 46 | 57 | 16 | 16 | 5 |
| NIGHT DANCER | 34 | 49 | 11 | 11 | 4 |
| プルートー | 39 | 59 | 15 | 16 | 3 |
| 螺旋 · Acoustic Ver. | 38 | 46 | 12 | 13 | 3 |
| 千本桜 | 30 | 45 | 10 | 6 | 5 |
| 深海少女 | 43 | 43 | 12 | 12 | 5 |
| Ｗ●ＲＫ | 61 | 61 | 11 | 10 | 6 |
| **合计** | **358** | **440** | **112** | **111** | **40** |

[四曲音源与封面](https://github.com/MyKr-YSteinsK/red-repeat/blob/5497b942e76ec314f94d628396089e1c98b1e65d/docs/plan109/recordings.json) · [旧稿与新篇目](https://github.com/MyKr-YSteinsK/red-repeat/blob/5497b942e76ec314f94d628396089e1c98b1e65d/docs/plan110/篇目.md) · [实唱校订](https://github.com/MyKr-YSteinsK/red-repeat/blob/5497b942e76ec314f94d628396089e1c98b1e65d/docs/plan113/README.md)

四首新歌为 Provisional Timing。旧曲历史校准覆盖与身份边界见[历史摘要](HISTORY.md)。校订、译文和资料出处按[歌曲规范](../歌曲内容生成规范.md)维护。

## 升级与个人数据

- 旧版断网重开可能先看到原六首。联网刷新目录后再次打开，新曲逐首下载。失败时保留上一份完整歌曲。
- 同一首歌可延续进度和速度。旧六曲的讲解重写后内容身份变化，失配的待练、最近位置和校准不会自动套用。原校准可在设置中单独导出保留的 Timing JSON，普通个人备份另存。不要清空网站数据。
- 已完成[浏览器升级演练](https://github.com/MyKr-YSteinsK/red-repeat/blob/5497b942e76ec314f94d628396089e1c98b1e65d/docs/plan115/README.md)和[更新提示复测](https://github.com/MyKr-YSteinsK/red-repeat/blob/5497b942e76ec314f94d628396089e1c98b1e65d/docs/plan116/README.md)。Edge 严格断网实播通过，Windows WebKit 可验证缓存分段，原生离线媒体存在平台限制。iPhone 真机、已安装应用与逐句人工听审未执行。

## 维护

[集成 PR #18](https://github.com/MyKr-YSteinsK/red-repeat/pull/18) 汇总本阶段提交与验收。后续根据实际问题或新委托建立 Issue，按[工程约定](GOVERNANCE.md)推进。使用[运行手册](RUNBOOK.md)复测与恢复，体验取舍见[升级审查与路线](升级审查与路线.md)。
