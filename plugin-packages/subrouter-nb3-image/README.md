# SubRouter Nano Banana 3 v1.0.0

适配 [4k-image 线路](https://subrouter.ai/docs?tab=channels&source=self&model=gemini-nano-banana-3&provider=4k-image)。协议标识为 `subrouter-nb3-image`，独立于 OpenAI Images 和 Gemini 原生协议。不含可执行代码、渠道地址或密钥。

1. 在「插件管理」上传 `.yingce-plugin` 文件并确认启用。已有该插件时不必再通过「请求协议」发布同一版本。
2. 使用已经能文生图的 SubRouter 渠道地址和密钥组。给测试模型绑定 `SubRouter Nano Banana 3`，上游模型 ID 填 `gemini-nano-banana-3`，核对价格、图片能力和参考图数量上限，关闭蒙版。
3. 图片参考素材发送方式选「协议默认」，不要强制 URL 或 Base64。建议先选 `1024x1024`，用一张已上传的参考图新建任务，查看日志是否为 `POST /v1/images/edits`。真实调用可能收费。
4. 原有模型不会自动切换。验证通过后再切换业务模型，回退时重新绑定原协议并新建任务。

仅在不能上传插件时使用「请求协议 → 新建协议 → 高级 JSON」：粘贴完整 `manifest.json`，基本信息中的协议标识另填 `subrouter-nb3-image`。不要修改表单中显示的默认路径或请求格式。第 4 步选择创建阶段，使用下面两段示例分别替换示例请求和响应，校验后发布并绑定。示例校验不调用供应商。

示例请求：

```json
{"capability":"image","model":"gemini-nano-banana-3","prompt":"保留主体，更换背景","aspectRatio":"1024x1024","images":[{"kind":"image","role":"edit_source","name":"reference.png","url":"https://example.com/reference.png"}]}
```

示例响应：

```json
{"data":[{"url":"https://example.com/result.png"}]}
```
