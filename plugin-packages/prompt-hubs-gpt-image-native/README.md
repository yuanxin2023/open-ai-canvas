# Prompt Hubs GPT Image 原生版 1.0.1

独立声明式协议插件，插件与 Provider ID 均为 `prompt-hubs-gpt-image-native`。适配 Prompt Hubs 的 `gpt-image-2.6-sunburst` 和 `gpt-image-2.6-flare`，支持文生图、单图及多图参考生成。此版本不包含其它型号。

## 安装与配置

1. 在后台「插件管理」上传 `prompt-hubs-gpt-image-native-1.0.1.yingce-plugin`，手动启用；已安装 1.0.0 时升级同 ID 插件即可，保留原渠道和模型。若当前源码构建已包含同 ID 内置插件，直接启用内置项，不上传覆盖。
2. 新建或复制图片渠道，协议选择「Prompt Hubs GPT Image 原生版」。Base URL 填 `https://newapi.prompt-hubs.com`，不要填写控制台网址或追加端点路径。密钥使用平台 API Key。
3. 上游模型 ID 精确填写 `gpt-image-2.6-sunburst`；也可另建 `gpt-image-2.6-flare`。显示名称可自行设置。
4. 在模型能力与参数中核对：分辨率 `auto/1k/2k/4k`、质量 `low/medium/high/xhigh/max`、输出数量固定 1；参考图最多 14 张，关闭蒙版支持。推荐先用 1k、medium、PNG。
5. 核对动态参数中的 16 种画幅、透明背景、输出格式及返回方式。旧模型复制后须检查保存的范围，不能沿用 OpenAI 旧档位限制。参考素材发送方式建议选 Base64，或协议默认；URL 方式需确保上游可访问且签名在排队期间有效。
6. 配置价格及公开模型关联，保存并刷新前台后使用。插件不会自动创建渠道、模型、价格或改动业务数据。

## 支持能力

- 1.0.1 去除对 `requestBindings` 和新增正则运算符的依赖，使用基础表达式直接读取请求。修复旧版宿主已选择 high 等合法质量仍报“图片质量仅支持……”的问题；未放宽质量、格式和引用数量限制。

- 原生 1K / 2K / 4K；质量 low / medium / high / xhigh / max。
- 16 种画幅（含 auto）；自定义 `WIDTHxHEIGHT` 时分辨率须选 auto，由平台推断档位，不承诺精确像素交付。
- 纯文字、单参考图、多参考图使用同一 JSON 生成接口。最多 14 张，建议不超过 4 张；按引用顺序发送，优先实际图片 data URL。
- PNG、JPEG、WebP、GIF、SVG；透明背景仅 PNG / WebP。GIF 帧尺寸由平台决定，文档为 960×960 或 1280×720，不承诺 4K 动画。SVG 只支持静态矢量，依赖宿主的 SVG 校验与保存能力。
- URL / Base64 结果；临时链接由宿主及时下载持久化，不把上游临时 URL 当作永久素材。
- 默认异步提交；由宿主分离式调度回查，当前通常间隔 15 秒，上游 Retry-After 可延长间隔。幂等键由宿主生成，网络重试复用同键同请求体。取得任务 ID 后恢复只查询原任务，不重新生成。

## 边界与验证

拒绝蒙版、超过 14 张参考图、多张输出、未知模型、不支持的参数和透明背景与格式冲突。已有标准 OpenAI Images 协议保持独立；本插件使用自己的协议 ID，不进入 OpenAI 对象存储参考图的专用策略。图片归属、读取权限、出站和保存检查仍由宿主执行。

平台没有公开取消接口；本地停止等待不代表上游取消。SVG 需要配套宿主支持，并受现有静态 SVG 安全校验约束；不把位图转换或改名伪装为 SVG。实际输出尺寸、参考图效果、GIF 动画、SVG 内容以及真实计费均需目标线路验收。

本次验证仅使用隔离副本和模拟响应；没有配置真实密钥、安装到业务后台或请求收费模型。真实账号能否使用型号须以平台 `/v1/models` 为准。

## 平台文档

- [GPT Image 2.6 Sunburst](https://console.prompt-hubs.com/docs/model/gpt-image-2.6-sunburst)
- [GPT Image 2.6 Flare](https://console.prompt-hubs.com/docs/model/gpt-image-2.6-flare)
- [异步图片任务、幂等键与参考素材](https://console.prompt-hubs.com/docs)
