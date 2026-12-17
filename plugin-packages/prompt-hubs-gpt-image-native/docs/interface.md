# Prompt Hubs GPT Image 原生协议

## 请求合同

插件 `prompt-hubs-gpt-image-native` 1.0.1，格式 `yingce.plugin/v2`，无外部可执行程序或 `host:` 适配器。授权 `generation.run` 与 `media.read`，支持系统渠道、自定义渠道、画布、创作和 Agent 的图片任务。参数与校验直接使用基础 request 表达式，不依赖旧宿主不认识的 requestBindings 或 $countMatches。

默认域名 `https://newapi.prompt-hubs.com`，鉴权 `Authorization: Bearer <API Key>`。创建为 `POST /v1/images/generations`、`application/json`，始终携带 `Prefer: respond-async` 与宿主的 `Idempotency-Key`。端点从域名根路径解析，不重复拼接 `/v1`。

| 统一输入 | 上游字段与规则 |
| --- | --- |
| model | 仅 `gpt-image-2.6-sunburst`、`gpt-image-2.6-flare` |
| prompt | 保留提示词内容；拒绝空白 |
| aspectRatio / output.aspectRatio | `size`；16 种公开画幅或 WIDTHxHEIGHT，默认 auto |
| resolution / output.resolution | 小写 `resolution`；1k/2k/4k，auto 或留空时省略 |
| quality / output.quality | 小写 `quality`；五档，auto 或留空时省略 |
| imageCount / output.count | 校验为 0（未设置）或 1，上游固定 `n=1` |
| images | 按 order 排序；优先 dataUrl，其次 url；单图发 `image`，多图发 `images`，纯文生图省略两者 |
| transparentBackground | true 映射 `background=transparent`，仅允许 PNG/WebP |
| providerOptions 内 output_format | `output_format`，PNG/JPEG/WebP/GIF/SVG，默认 png；兼容 output.format |
| providerOptions 内 response_format | `response_format`，url/b64_json，默认 url |
| providerOptions 内 background | 可选 auto/opaque/transparent；透明开关开启时优先 transparent |

扩展字段位于 `providerOptions.prompt-hubs-gpt-image-native`。不透传未知字段；不发送文件表单、mask、压缩或审核参数。自定义像素尺寸与显式档位同时存在时拒绝请求，避免平台优先级导致尺寸或费用偏差。

## 异步与响应

创建支持 HTTP 202 的 `task_id/id`、`queued`；查询 `GET /v1/tasks/{taskId}`，同 Bearer 令牌。回查由宿主分离式调度控制，当前通常间隔 15 秒，上游 Retry-After 可延长间隔；插件不声明宿主不支持的图片轮询间隔字段。queued/submitted 映射待处理，processing 映射处理中，completed 只有存在图片 URL/Base64 时才成功，failed 保留错误。上游忽略异步头而同步返回 `data[]` 时也支持直接保存。

幂等创建使用宿主稳定提交键（最多 191 字节）；同键同请求体重试，上游 409 等失败不伪装成成功。声明 detachedPolling 让宿主提交后释放 worker 并按原任务回查。平台执行窗口最长 500 秒，排队时间另计；不要将排队时长当成生成超时后换键重新提交。

结果读取 `data[].url` 与 `data[].b64_json`，格式提示依次来自单项、响应和原任务的格式参数；保留 usage。URL 标记 ephemeral，沿用宿主下载与归属校验。GIF 保留原始动画数据；SVG 沿用宿主静态矢量检查。error/error_code/error_message 均保留失败语义；completed 但没有有效结果时返回失败。无取消和独立下载协议。

## 安装验收

先核对模型动态参数和参考图能力上限，再验证文生图、单参考图、多参考图、对象存储素材、五档质量和三个原生档位；补透明底、GIF/SVG、Base64、异步恢复及账户实际用量。包内不含密钥，也不修改业务数据库。离线测试通过不代表真实线路与收费已验收。

<!-- OPEN_AI_CANVAS_MANIFEST_CONTRACT_START -->
## Manifest 完整接口定义

以下 JSON 与插件包内实际 `manifest.json` 逐字段一致，覆盖插件身份、权限、配置、鉴权、参数、校验、创建、Agent、查询、取消、结果下载、响应和 Agent 响应映射。`documentation` 字段的值就是当前完整文档；为避免文档在自身内部无限递归，JSON 中仅用等义占位文本表示正文。

```json
{
  "apiVersion": "yingce.plugin/v2",
  "id": "prompt-hubs-gpt-image-native",
  "name": "Prompt Hubs GPT Image 原生版",
  "version": "1.0.1",
  "author": "本地定制",
  "description": "Prompt Hubs GPT Image 2.6 Sunburst / Flare 原生模型，支持 JSON 参考图、异步任务和五档画质。",
  "permissions": [
    "generation.run",
    "media.read"
  ],
  "configuration": {
    "fields": [
      {
        "name": "apiKey",
        "type": "secret",
        "label": "API Key",
        "required": true
      }
    ]
  },
  "contributes": {
    "providers": [
      {
        "id": "prompt-hubs-gpt-image-native",
        "label": "Prompt Hubs GPT Image 原生版",
        "capabilities": [
          "image"
        ],
        "scopes": [
          "admin.system-channel",
          "user.custom-channel",
          "canvas",
          "creation",
          "agent"
        ],
        "baseUrl": "https://newapi.prompt-hubs.com",
        "requiresPublicMediaUrls": false,
        "detachedPolling": true,
        "idempotentCreate": true,
        "auth": {
          "type": "bearer",
          "field": "apiKey"
        },
        "imageParameters": [
          {
            "name": "size",
            "label": "画幅 / 尺寸",
            "type": "string",
            "binding": "aspectRatio",
            "encoding": "ratio",
            "values": [
              "auto",
              "1:1",
              "3:2",
              "2:3",
              "4:3",
              "3:4",
              "5:4",
              "4:5",
              "16:9",
              "9:16",
              "2:1",
              "1:2",
              "3:1",
              "1:3",
              "21:9",
              "9:21"
            ],
            "default": "auto",
            "pricing": true
          },
          {
            "name": "imageResolution",
            "label": "原生分辨率",
            "type": "string",
            "binding": "resolution",
            "values": [
              "auto",
              "1k",
              "2k",
              "4k"
            ],
            "default": "1k",
            "description": "auto 不发送 resolution，由平台根据尺寸推断。自定义像素尺寸请选 auto。",
            "pricing": true
          },
          {
            "name": "quality",
            "label": "图片质量",
            "type": "string",
            "binding": "quality",
            "values": [
              "low",
              "medium",
              "high",
              "xhigh",
              "max"
            ],
            "default": "medium",
            "pricing": true
          },
          {
            "name": "count",
            "label": "生成数量",
            "type": "integer",
            "binding": "imageCount",
            "min": 1,
            "max": 1,
            "step": 1,
            "default": 1
          },
          {
            "name": "transparentBackground",
            "label": "透明背景",
            "type": "boolean",
            "binding": "transparentBackground",
            "default": false,
            "description": "仅 PNG / WebP 支持透明背景。"
          },
          {
            "name": "outputFormat",
            "label": "输出格式",
            "type": "string",
            "binding": "providerOptions.prompt-hubs-gpt-image-native.output_format",
            "values": [
              "png",
              "jpeg",
              "webp",
              "gif",
              "svg"
            ],
            "default": "png",
            "description": "GIF 实际帧尺寸由平台决定；SVG 依赖宿主静态矢量校验与保存支持。"
          },
          {
            "name": "responseFormat",
            "label": "结果返回方式",
            "type": "string",
            "binding": "providerOptions.prompt-hubs-gpt-image-native.response_format",
            "values": [
              "url",
              "b64_json"
            ],
            "default": "url"
          }
        ],
        "parameters": [
          {
            "name": "model",
            "type": "string",
            "required": true,
            "mapping": "model",
            "values": [
              "gpt-image-2.6-sunburst",
              "gpt-image-2.6-flare"
            ],
            "description": "仅精确匹配 2.6 原生模型，不包含 1k2k4k 超分版、稳定版或官方通道。"
          },
          {
            "name": "prompt",
            "type": "string",
            "required": true,
            "mapping": "prompt",
            "description": "生成或参考图修改说明。"
          },
          {
            "name": "images",
            "type": "media[]",
            "mapping": "image/images",
            "description": "最多 14 张；按 order 排序，优先完整 data URL，其次公网 URL，不支持 mask。"
          },
          {
            "name": "resolution",
            "type": "string",
            "mapping": "resolution",
            "description": "1k / 2k / 4k 为原生档位，auto 省略字段。"
          },
          {
            "name": "quality",
            "type": "string",
            "mapping": "quality",
            "description": "low / medium / high / xhigh / max。"
          },
          {
            "name": "aspectRatio",
            "type": "string",
            "mapping": "size",
            "description": "公开画幅或 WIDTHxHEIGHT；自定义像素尺寸不能同时指定分辨率档位。"
          }
        ],
        "validations": [
          {
            "assert": {
              "$in": [
                {
                  "$ref": "request.model"
                },
                [
                  "gpt-image-2.6-sunburst",
                  "gpt-image-2.6-flare"
                ]
              ]
            },
            "message": "此协议仅支持 gpt-image-2.6-sunburst 和 gpt-image-2.6-flare 原生模型。"
          },
          {
            "assert": {
              "$gt": [
                {
                  "$len": {
                    "$trim": {
                      "$ref": "request.prompt"
                    }
                  }
                },
                0
              ]
            },
            "message": "请填写生成提示词。"
          },
          {
            "assert": {
              "$and": [
                {
                  "$in": [
                    {
                      "$ref": "request.imageCount"
                    },
                    [
                      0,
                      1
                    ]
                  ]
                },
                {
                  "$in": [
                    {
                      "$coalesce": [
                        {
                          "$ref": "request.output.count"
                        },
                        0
                      ]
                    },
                    [
                      0,
                      1
                    ]
                  ]
                }
              ]
            },
            "message": "原生 GPT Image 2.6 每个上游任务只能生成一张图片。"
          },
          {
            "assert": {
              "$in": [
                {
                  "$lower": {
                    "$trim": {
                      "$coalesce": [
                        {
                          "$ref": "request.quality"
                        },
                        {
                          "$ref": "request.output.quality"
                        }
                      ]
                    }
                  }
                },
                [
                  "",
                  "auto",
                  "low",
                  "medium",
                  "high",
                  "xhigh",
                  "max"
                ]
              ]
            },
            "message": "图片质量仅支持 low、medium、high、xhigh、max，auto 使用平台默认值。"
          },
          {
            "assert": {
              "$in": [
                {
                  "$lower": {
                    "$trim": {
                      "$coalesce": [
                        {
                          "$ref": "request.resolution"
                        },
                        {
                          "$ref": "request.output.resolution"
                        }
                      ]
                    }
                  }
                },
                [
                  "",
                  "auto",
                  "1k",
                  "2k",
                  "4k"
                ]
              ]
            },
            "message": "原生分辨率仅支持 1k、2k、4k 或 auto。"
          },
          {
            "assert": {
              "$or": [
                {
                  "$in": [
                    {
                      "$lower": {
                        "$trim": {
                          "$coalesce": [
                            {
                              "$ref": "request.aspectRatio"
                            },
                            {
                              "$ref": "request.output.aspectRatio"
                            },
                            "auto"
                          ]
                        }
                      }
                    },
                    [
                      "auto",
                      "1:1",
                      "3:2",
                      "2:3",
                      "4:3",
                      "3:4",
                      "5:4",
                      "4:5",
                      "16:9",
                      "9:16",
                      "2:1",
                      "1:2",
                      "3:1",
                      "1:3",
                      "21:9",
                      "9:21"
                    ]
                  ]
                },
                {
                  "$eq": [
                    {
                      "$if": {
                        "condition": {
                          "$and": [
                            {
                              "$eq": [
                                {
                                  "$len": {
                                    "$split": [
                                      {
                                        "$lower": {
                                          "$trim": {
                                            "$coalesce": [
                                              {
                                                "$ref": "request.aspectRatio"
                                              },
                                              {
                                                "$ref": "request.output.aspectRatio"
                                              },
                                              "auto"
                                            ]
                                          }
                                        }
                                      },
                                      "x"
                                    ]
                                  }
                                },
                                2
                              ]
                            },
                            {
                              "$gte": [
                                {
                                  "$toInt": {
                                    "$at": [
                                      {
                                        "$split": [
                                          {
                                            "$lower": {
                                              "$trim": {
                                                "$coalesce": [
                                                  {
                                                    "$ref": "request.aspectRatio"
                                                  },
                                                  {
                                                    "$ref": "request.output.aspectRatio"
                                                  },
                                                  "auto"
                                                ]
                                              }
                                            }
                                          },
                                          "x"
                                        ]
                                      },
                                      0
                                    ]
                                  }
                                },
                                10
                              ]
                            },
                            {
                              "$gte": [
                                {
                                  "$toInt": {
                                    "$at": [
                                      {
                                        "$split": [
                                          {
                                            "$lower": {
                                              "$trim": {
                                                "$coalesce": [
                                                  {
                                                    "$ref": "request.aspectRatio"
                                                  },
                                                  {
                                                    "$ref": "request.output.aspectRatio"
                                                  },
                                                  "auto"
                                                ]
                                              }
                                            }
                                          },
                                          "x"
                                        ]
                                      },
                                      1
                                    ]
                                  }
                                },
                                10
                              ]
                            },
                            {
                              "$lte": [
                                {
                                  "$toInt": {
                                    "$at": [
                                      {
                                        "$split": [
                                          {
                                            "$lower": {
                                              "$trim": {
                                                "$coalesce": [
                                                  {
                                                    "$ref": "request.aspectRatio"
                                                  },
                                                  {
                                                    "$ref": "request.output.aspectRatio"
                                                  },
                                                  "auto"
                                                ]
                                              }
                                            }
                                          },
                                          "x"
                                        ]
                                      },
                                      0
                                    ]
                                  }
                                },
                                99999
                              ]
                            },
                            {
                              "$lte": [
                                {
                                  "$toInt": {
                                    "$at": [
                                      {
                                        "$split": [
                                          {
                                            "$lower": {
                                              "$trim": {
                                                "$coalesce": [
                                                  {
                                                    "$ref": "request.aspectRatio"
                                                  },
                                                  {
                                                    "$ref": "request.output.aspectRatio"
                                                  },
                                                  "auto"
                                                ]
                                              }
                                            }
                                          },
                                          "x"
                                        ]
                                      },
                                      1
                                    ]
                                  }
                                },
                                99999
                              ]
                            },
                            {
                              "$eq": [
                                {
                                  "$lower": {
                                    "$trim": {
                                      "$coalesce": [
                                        {
                                          "$ref": "request.aspectRatio"
                                        },
                                        {
                                          "$ref": "request.output.aspectRatio"
                                        },
                                        "auto"
                                      ]
                                    }
                                  }
                                },
                                {
                                  "$concat": [
                                    {
                                      "$toString": {
                                        "$toInt": {
                                          "$at": [
                                            {
                                              "$split": [
                                                {
                                                  "$lower": {
                                                    "$trim": {
                                                      "$coalesce": [
                                                        {
                                                          "$ref": "request.aspectRatio"
                                                        },
                                                        {
                                                          "$ref": "request.output.aspectRatio"
                                                        },
                                                        "auto"
                                                      ]
                                                    }
                                                  }
                                                },
                                                "x"
                                              ]
                                            },
                                            0
                                          ]
                                        }
                                      }
                                    },
                                    "x",
                                    {
                                      "$toString": {
                                        "$toInt": {
                                          "$at": [
                                            {
                                              "$split": [
                                                {
                                                  "$lower": {
                                                    "$trim": {
                                                      "$coalesce": [
                                                        {
                                                          "$ref": "request.aspectRatio"
                                                        },
                                                        {
                                                          "$ref": "request.output.aspectRatio"
                                                        },
                                                        "auto"
                                                      ]
                                                    }
                                                  }
                                                },
                                                "x"
                                              ]
                                            },
                                            1
                                          ]
                                        }
                                      }
                                    }
                                  ]
                                }
                              ]
                            }
                          ]
                        },
                        "then": 1,
                        "else": 0
                      }
                    },
                    1
                  ]
                }
              ]
            },
            "message": "请选择支持的画幅，或填写 WIDTHxHEIGHT 像素尺寸。"
          },
          {
            "assert": {
              "$or": [
                {
                  "$eq": [
                    {
                      "$if": {
                        "condition": {
                          "$and": [
                            {
                              "$eq": [
                                {
                                  "$len": {
                                    "$split": [
                                      {
                                        "$lower": {
                                          "$trim": {
                                            "$coalesce": [
                                              {
                                                "$ref": "request.aspectRatio"
                                              },
                                              {
                                                "$ref": "request.output.aspectRatio"
                                              },
                                              "auto"
                                            ]
                                          }
                                        }
                                      },
                                      "x"
                                    ]
                                  }
                                },
                                2
                              ]
                            },
                            {
                              "$gte": [
                                {
                                  "$toInt": {
                                    "$at": [
                                      {
                                        "$split": [
                                          {
                                            "$lower": {
                                              "$trim": {
                                                "$coalesce": [
                                                  {
                                                    "$ref": "request.aspectRatio"
                                                  },
                                                  {
                                                    "$ref": "request.output.aspectRatio"
                                                  },
                                                  "auto"
                                                ]
                                              }
                                            }
                                          },
                                          "x"
                                        ]
                                      },
                                      0
                                    ]
                                  }
                                },
                                10
                              ]
                            },
                            {
                              "$gte": [
                                {
                                  "$toInt": {
                                    "$at": [
                                      {
                                        "$split": [
                                          {
                                            "$lower": {
                                              "$trim": {
                                                "$coalesce": [
                                                  {
                                                    "$ref": "request.aspectRatio"
                                                  },
                                                  {
                                                    "$ref": "request.output.aspectRatio"
                                                  },
                                                  "auto"
                                                ]
                                              }
                                            }
                                          },
                                          "x"
                                        ]
                                      },
                                      1
                                    ]
                                  }
                                },
                                10
                              ]
                            },
                            {
                              "$lte": [
                                {
                                  "$toInt": {
                                    "$at": [
                                      {
                                        "$split": [
                                          {
                                            "$lower": {
                                              "$trim": {
                                                "$coalesce": [
                                                  {
                                                    "$ref": "request.aspectRatio"
                                                  },
                                                  {
                                                    "$ref": "request.output.aspectRatio"
                                                  },
                                                  "auto"
                                                ]
                                              }
                                            }
                                          },
                                          "x"
                                        ]
                                      },
                                      0
                                    ]
                                  }
                                },
                                99999
                              ]
                            },
                            {
                              "$lte": [
                                {
                                  "$toInt": {
                                    "$at": [
                                      {
                                        "$split": [
                                          {
                                            "$lower": {
                                              "$trim": {
                                                "$coalesce": [
                                                  {
                                                    "$ref": "request.aspectRatio"
                                                  },
                                                  {
                                                    "$ref": "request.output.aspectRatio"
                                                  },
                                                  "auto"
                                                ]
                                              }
                                            }
                                          },
                                          "x"
                                        ]
                                      },
                                      1
                                    ]
                                  }
                                },
                                99999
                              ]
                            },
                            {
                              "$eq": [
                                {
                                  "$lower": {
                                    "$trim": {
                                      "$coalesce": [
                                        {
                                          "$ref": "request.aspectRatio"
                                        },
                                        {
                                          "$ref": "request.output.aspectRatio"
                                        },
                                        "auto"
                                      ]
                                    }
                                  }
                                },
                                {
                                  "$concat": [
                                    {
                                      "$toString": {
                                        "$toInt": {
                                          "$at": [
                                            {
                                              "$split": [
                                                {
                                                  "$lower": {
                                                    "$trim": {
                                                      "$coalesce": [
                                                        {
                                                          "$ref": "request.aspectRatio"
                                                        },
                                                        {
                                                          "$ref": "request.output.aspectRatio"
                                                        },
                                                        "auto"
                                                      ]
                                                    }
                                                  }
                                                },
                                                "x"
                                              ]
                                            },
                                            0
                                          ]
                                        }
                                      }
                                    },
                                    "x",
                                    {
                                      "$toString": {
                                        "$toInt": {
                                          "$at": [
                                            {
                                              "$split": [
                                                {
                                                  "$lower": {
                                                    "$trim": {
                                                      "$coalesce": [
                                                        {
                                                          "$ref": "request.aspectRatio"
                                                        },
                                                        {
                                                          "$ref": "request.output.aspectRatio"
                                                        },
                                                        "auto"
                                                      ]
                                                    }
                                                  }
                                                },
                                                "x"
                                              ]
                                            },
                                            1
                                          ]
                                        }
                                      }
                                    }
                                  ]
                                }
                              ]
                            }
                          ]
                        },
                        "then": 1,
                        "else": 0
                      }
                    },
                    0
                  ]
                },
                {
                  "$in": [
                    {
                      "$lower": {
                        "$trim": {
                          "$coalesce": [
                            {
                              "$ref": "request.resolution"
                            },
                            {
                              "$ref": "request.output.resolution"
                            }
                          ]
                        }
                      }
                    },
                    [
                      "",
                      "auto"
                    ]
                  ]
                }
              ]
            },
            "message": "使用像素尺寸时请将分辨率设为 auto，由平台推断档位，避免尺寸与档位冲突。"
          },
          {
            "assert": {
              "$in": [
                {
                  "$lower": {
                    "$trim": {
                      "$coalesce": [
                        {
                          "$ref": "request.providerOptions.prompt-hubs-gpt-image-native.output_format"
                        },
                        {
                          "$ref": "request.output.format"
                        },
                        "png"
                      ]
                    }
                  }
                },
                [
                  "png",
                  "jpeg",
                  "webp",
                  "gif",
                  "svg"
                ]
              ]
            },
            "message": "输出格式仅支持 png、jpeg、webp、gif、svg。"
          },
          {
            "assert": {
              "$in": [
                {
                  "$lower": {
                    "$coalesce": [
                      {
                        "$ref": "request.providerOptions.prompt-hubs-gpt-image-native.response_format"
                      },
                      "url"
                    ]
                  }
                },
                [
                  "url",
                  "b64_json"
                ]
              ]
            },
            "message": "返回方式仅支持 url 或 b64_json。"
          },
          {
            "assert": {
              "$in": [
                {
                  "$if": {
                    "condition": {
                      "$eq": [
                        {
                          "$ref": "request.extra.transparentBackground"
                        },
                        "true"
                      ]
                    },
                    "then": "transparent",
                    "else": {
                      "$lower": {
                        "$coalesce": [
                          {
                            "$ref": "request.providerOptions.prompt-hubs-gpt-image-native.background"
                          },
                          "auto"
                        ]
                      }
                    }
                  }
                },
                [
                  "auto",
                  "opaque",
                  "transparent"
                ]
              ]
            },
            "message": "背景仅支持 auto、opaque 或 transparent。"
          },
          {
            "assert": {
              "$or": [
                {
                  "$ne": [
                    {
                      "$if": {
                        "condition": {
                          "$eq": [
                            {
                              "$ref": "request.extra.transparentBackground"
                            },
                            "true"
                          ]
                        },
                        "then": "transparent",
                        "else": {
                          "$lower": {
                            "$coalesce": [
                              {
                                "$ref": "request.providerOptions.prompt-hubs-gpt-image-native.background"
                              },
                              "auto"
                            ]
                          }
                        }
                      }
                    },
                    "transparent"
                  ]
                },
                {
                  "$in": [
                    {
                      "$lower": {
                        "$trim": {
                          "$coalesce": [
                            {
                              "$ref": "request.providerOptions.prompt-hubs-gpt-image-native.output_format"
                            },
                            {
                              "$ref": "request.output.format"
                            },
                            "png"
                          ]
                        }
                      }
                    },
                    [
                      "png",
                      "webp"
                    ]
                  ]
                }
              ]
            },
            "message": "透明背景仅支持 PNG / WebP，请更改输出格式或关闭透明背景。"
          },
          {
            "assert": {
              "$lte": [
                {
                  "$len": {
                    "$ref": "request.images"
                  }
                },
                14
              ]
            },
            "message": "原生 GPT Image 2.6 最多支持 14 张参考图，建议不超过 4 张。"
          },
          {
            "assert": {
              "$eq": [
                {
                  "$len": {
                    "$filter": {
                      "from": {
                        "$ref": "request.images"
                      },
                      "as": "media",
                      "where": {
                        "$eq": [
                          {
                            "$lower": {
                              "$ref": "media.role"
                            }
                          },
                          "mask"
                        ]
                      }
                    }
                  }
                },
                0
              ]
            },
            "message": "该平台未公开此模型的蒙版接口，请移除蒙版后使用参考图生成。"
          },
          {
            "assert": {
              "$eq": [
                {
                  "$len": {
                    "$filter": {
                      "from": {
                        "$ref": "request.images"
                      },
                      "as": "media",
                      "where": {
                        "$not": {
                          "$coalesce": [
                            {
                              "$ref": "media.dataUrl"
                            },
                            {
                              "$ref": "media.url"
                            }
                          ]
                        }
                      }
                    }
                  }
                },
                0
              ]
            },
            "message": "参考图缺少图片数据或可用地址，请重新上传。"
          },
          {
            "assert": {
              "$eq": [
                {
                  "$len": {
                    "$filter": {
                      "from": {
                        "$map": {
                          "from": {
                            "$sortByOrder": {
                              "$ref": "request.images"
                            }
                          },
                          "as": "media",
                          "in": {
                            "$coalesce": [
                              {
                                "$ref": "media.dataUrl"
                              },
                              {
                                "$ref": "media.url"
                              }
                            ]
                          }
                        }
                      },
                      "as": "image",
                      "where": {
                        "$eq": [
                          {
                            "$if": {
                              "condition": {
                                "$or": [
                                  {
                                    "$and": [
                                      {
                                        "$and": [
                                          {
                                            "$gte": [
                                              {
                                                "$len": {
                                                  "$ref": "image"
                                                }
                                              },
                                              8
                                            ]
                                          },
                                          {
                                            "$eq": [
                                              {
                                                "$first": {
                                                  "$split": [
                                                    {
                                                      "$ref": "image"
                                                    },
                                                    "https://"
                                                  ]
                                                }
                                              },
                                              ""
                                            ]
                                          }
                                        ]
                                      },
                                      {
                                        "$gt": [
                                          {
                                            "$len": {
                                              "$ref": "image"
                                            }
                                          },
                                          8
                                        ]
                                      }
                                    ]
                                  },
                                  {
                                    "$and": [
                                      {
                                        "$and": [
                                          {
                                            "$gte": [
                                              {
                                                "$len": {
                                                  "$ref": "image"
                                                }
                                              },
                                              7
                                            ]
                                          },
                                          {
                                            "$eq": [
                                              {
                                                "$first": {
                                                  "$split": [
                                                    {
                                                      "$ref": "image"
                                                    },
                                                    "http://"
                                                  ]
                                                }
                                              },
                                              ""
                                            ]
                                          }
                                        ]
                                      },
                                      {
                                        "$gt": [
                                          {
                                            "$len": {
                                              "$ref": "image"
                                            }
                                          },
                                          7
                                        ]
                                      }
                                    ]
                                  },
                                  {
                                    "$and": [
                                      {
                                        "$and": [
                                          {
                                            "$gte": [
                                              {
                                                "$len": {
                                                  "$ref": "image"
                                                }
                                              },
                                              11
                                            ]
                                          },
                                          {
                                            "$eq": [
                                              {
                                                "$first": {
                                                  "$split": [
                                                    {
                                                      "$ref": "image"
                                                    },
                                                    "data:image/"
                                                  ]
                                                }
                                              },
                                              ""
                                            ]
                                          }
                                        ]
                                      },
                                      {
                                        "$eq": [
                                          {
                                            "$len": {
                                              "$split": [
                                                {
                                                  "$ref": "image"
                                                },
                                                ";base64,"
                                              ]
                                            }
                                          },
                                          2
                                        ]
                                      },
                                      {
                                        "$gt": [
                                          {
                                            "$len": {
                                              "$at": [
                                                {
                                                  "$split": [
                                                    {
                                                      "$ref": "image"
                                                    },
                                                    ";base64,"
                                                  ]
                                                },
                                                1
                                              ]
                                            }
                                          },
                                          0
                                        ]
                                      }
                                    ]
                                  }
                                ]
                              },
                              "then": 1,
                              "else": 0
                            }
                          },
                          0
                        ]
                      }
                    }
                  }
                },
                0
              ]
            },
            "message": "参考图必须为 HTTP(S) 图片地址或完整的 Base64 data:image 地址。"
          },
          {
            "assert": {
              "$eq": [
                {
                  "$add": [
                    {
                      "$len": {
                        "$ref": "request.videos"
                      }
                    },
                    {
                      "$len": {
                        "$ref": "request.audios"
                      }
                    }
                  ]
                },
                0
              ]
            },
            "message": "此协议只接受文字和参考图片。"
          },
          {
            "assert": {
              "$gt": [
                {
                  "$len": {
                    "$ref": "request.extra.idempotencyKey"
                  }
                },
                0
              ]
            },
            "message": "缺少宿主任务幂等键，请通过工作台任务入口提交。"
          },
          {
            "assert": {
              "$lte": [
                {
                  "$len": {
                    "$ref": "request.extra.idempotencyKey"
                  }
                },
                191
              ]
            },
            "message": "任务幂等键不得超过 191 字节。"
          }
        ],
        "create": {
          "method": "POST",
          "path": "/v1/images/generations",
          "originPath": true,
          "contentType": "application/json",
          "headers": {
            "Prefer": "respond-async",
            "Idempotency-Key": {
              "$ref": "request.extra.idempotencyKey"
            }
          },
          "body": {
            "model": {
              "$ref": "request.model"
            },
            "prompt": {
              "$ref": "request.prompt"
            },
            "n": 1,
            "size": {
              "$lower": {
                "$trim": {
                  "$coalesce": [
                    {
                      "$ref": "request.aspectRatio"
                    },
                    {
                      "$ref": "request.output.aspectRatio"
                    },
                    "auto"
                  ]
                }
              }
            },
            "resolution": {
              "$omitEmpty": {
                "$if": {
                  "condition": {
                    "$in": [
                      {
                        "$lower": {
                          "$trim": {
                            "$coalesce": [
                              {
                                "$ref": "request.resolution"
                              },
                              {
                                "$ref": "request.output.resolution"
                              }
                            ]
                          }
                        }
                      },
                      [
                        "",
                        "auto"
                      ]
                    ]
                  },
                  "then": null,
                  "else": {
                    "$lower": {
                      "$trim": {
                        "$coalesce": [
                          {
                            "$ref": "request.resolution"
                          },
                          {
                            "$ref": "request.output.resolution"
                          }
                        ]
                      }
                    }
                  }
                }
              }
            },
            "quality": {
              "$omitEmpty": {
                "$if": {
                  "condition": {
                    "$in": [
                      {
                        "$lower": {
                          "$trim": {
                            "$coalesce": [
                              {
                                "$ref": "request.quality"
                              },
                              {
                                "$ref": "request.output.quality"
                              }
                            ]
                          }
                        }
                      },
                      [
                        "",
                        "auto"
                      ]
                    ]
                  },
                  "then": null,
                  "else": {
                    "$lower": {
                      "$trim": {
                        "$coalesce": [
                          {
                            "$ref": "request.quality"
                          },
                          {
                            "$ref": "request.output.quality"
                          }
                        ]
                      }
                    }
                  }
                }
              }
            },
            "background": {
              "$if": {
                "condition": {
                  "$eq": [
                    {
                      "$ref": "request.extra.transparentBackground"
                    },
                    "true"
                  ]
                },
                "then": "transparent",
                "else": {
                  "$lower": {
                    "$coalesce": [
                      {
                        "$ref": "request.providerOptions.prompt-hubs-gpt-image-native.background"
                      },
                      "auto"
                    ]
                  }
                }
              }
            },
            "output_format": {
              "$lower": {
                "$trim": {
                  "$coalesce": [
                    {
                      "$ref": "request.providerOptions.prompt-hubs-gpt-image-native.output_format"
                    },
                    {
                      "$ref": "request.output.format"
                    },
                    "png"
                  ]
                }
              }
            },
            "response_format": {
              "$lower": {
                "$coalesce": [
                  {
                    "$ref": "request.providerOptions.prompt-hubs-gpt-image-native.response_format"
                  },
                  "url"
                ]
              }
            },
            "image": {
              "$omitEmpty": {
                "$if": {
                  "condition": {
                    "$eq": [
                      {
                        "$len": {
                          "$map": {
                            "from": {
                              "$sortByOrder": {
                                "$ref": "request.images"
                              }
                            },
                            "as": "media",
                            "in": {
                              "$coalesce": [
                                {
                                  "$ref": "media.dataUrl"
                                },
                                {
                                  "$ref": "media.url"
                                }
                              ]
                            }
                          }
                        }
                      },
                      1
                    ]
                  },
                  "then": {
                    "$first": {
                      "$map": {
                        "from": {
                          "$sortByOrder": {
                            "$ref": "request.images"
                          }
                        },
                        "as": "media",
                        "in": {
                          "$coalesce": [
                            {
                              "$ref": "media.dataUrl"
                            },
                            {
                              "$ref": "media.url"
                            }
                          ]
                        }
                      }
                    }
                  },
                  "else": null
                }
              }
            },
            "images": {
              "$omitEmpty": {
                "$if": {
                  "condition": {
                    "$gt": [
                      {
                        "$len": {
                          "$map": {
                            "from": {
                              "$sortByOrder": {
                                "$ref": "request.images"
                              }
                            },
                            "as": "media",
                            "in": {
                              "$coalesce": [
                                {
                                  "$ref": "media.dataUrl"
                                },
                                {
                                  "$ref": "media.url"
                                }
                              ]
                            }
                          }
                        }
                      },
                      1
                    ]
                  },
                  "then": {
                    "$map": {
                      "from": {
                        "$sortByOrder": {
                          "$ref": "request.images"
                        }
                      },
                      "as": "media",
                      "in": {
                        "$coalesce": [
                          {
                            "$ref": "media.dataUrl"
                          },
                          {
                            "$ref": "media.url"
                          }
                        ]
                      }
                    }
                  },
                  "else": null
                }
              }
            }
          }
        },
        "poll": {
          "method": "GET",
          "path": "/v1/tasks/{{taskId}}",
          "originPath": true
        },
        "response": {
          "taskIdPaths": [
            "task_id",
            "id"
          ],
          "status": {
            "$switch": {
              "cases": [
                {
                  "when": {
                    "$in": [
                      {
                        "$ref": "response.status"
                      },
                      [
                        "queued",
                        "submitted",
                        "processing",
                        "failed",
                        "cancelled"
                      ]
                    ]
                  },
                  "then": {
                    "$ref": "response.status"
                  }
                },
                {
                  "when": {
                    "$and": [
                      {
                        "$in": [
                          {
                            "$toString": {
                              "$ref": "response.status"
                            }
                          },
                          [
                            "",
                            "completed"
                          ]
                        ]
                      },
                      {
                        "$gt": [
                          {
                            "$len": {
                              "$filter": {
                                "from": {
                                  "$ref": "response.data"
                                },
                                "as": "item",
                                "where": {
                                  "$or": [
                                    {
                                      "$ref": "item.url"
                                    },
                                    {
                                      "$ref": "item.b64_json"
                                    }
                                  ]
                                }
                              }
                            }
                          },
                          0
                        ]
                      }
                    ]
                  },
                  "then": "succeeded"
                },
                {
                  "when": {
                    "$and": [
                      {
                        "$not": {
                          "$ref": "response.status"
                        }
                      },
                      {
                        "$coalesce": [
                          {
                            "$ref": "response.task_id"
                          },
                          {
                            "$ref": "response.id"
                          }
                        ]
                      }
                    ]
                  },
                  "then": "pending"
                }
              ],
              "default": "failed"
            }
          },
          "errorPaths": [
            "error",
            "error_code"
          ],
          "message": {
            "$coalesce": [
              {
                "$ref": "response.error.message"
              },
              {
                "$ref": "response.error_message"
              },
              {
                "$ref": "response.message"
              },
              {
                "$ref": "response.error"
              },
              {
                "$if": {
                  "condition": {
                    "$and": [
                      {
                        "$eq": [
                          {
                            "$ref": "response.status"
                          },
                          "completed"
                        ]
                      },
                      {
                        "$eq": [
                          {
                            "$len": {
                              "$filter": {
                                "from": {
                                  "$ref": "response.data"
                                },
                                "as": "item",
                                "where": {
                                  "$or": [
                                    {
                                      "$ref": "item.url"
                                    },
                                    {
                                      "$ref": "item.b64_json"
                                    }
                                  ]
                                }
                              }
                            }
                          },
                          0
                        ]
                      }
                    ]
                  },
                  "then": "上游任务已结束但未返回图片。",
                  "else": null
                }
              }
            ]
          },
          "resultEphemeral": true,
          "images": {
            "$map": {
              "from": {
                "$ref": "response.data"
              },
              "as": "item",
              "in": {
                "url": {
                  "$omitEmpty": {
                    "$ref": "item.url"
                  }
                },
                "output_format": {
                  "$coalesce": [
                    {
                      "$ref": "item.output_format"
                    },
                    {
                      "$ref": "response.output_format"
                    },
                    {
                      "$ref": "request.providerOptions.prompt-hubs-gpt-image-native.output_format"
                    },
                    {
                      "$ref": "request.output.format"
                    },
                    {
                      "$switch": {
                        "cases": [
                          {
                            "when": {
                              "$gt": [
                                {
                                  "$if": {
                                    "condition": {
                                      "$and": [
                                        {
                                          "$gte": [
                                            {
                                              "$len": {
                                                "$ref": "item.b64_json"
                                              }
                                            },
                                            11
                                          ]
                                        },
                                        {
                                          "$eq": [
                                            {
                                              "$first": {
                                                "$split": [
                                                  {
                                                    "$ref": "item.b64_json"
                                                  },
                                                  "iVBORw0KGgo"
                                                ]
                                              }
                                            },
                                            ""
                                          ]
                                        }
                                      ]
                                    },
                                    "then": 1,
                                    "else": 0
                                  }
                                },
                                0
                              ]
                            },
                            "then": "png"
                          },
                          {
                            "when": {
                              "$gt": [
                                {
                                  "$if": {
                                    "condition": {
                                      "$and": [
                                        {
                                          "$gte": [
                                            {
                                              "$len": {
                                                "$ref": "item.b64_json"
                                              }
                                            },
                                            4
                                          ]
                                        },
                                        {
                                          "$eq": [
                                            {
                                              "$first": {
                                                "$split": [
                                                  {
                                                    "$ref": "item.b64_json"
                                                  },
                                                  "/9j/"
                                                ]
                                              }
                                            },
                                            ""
                                          ]
                                        }
                                      ]
                                    },
                                    "then": 1,
                                    "else": 0
                                  }
                                },
                                0
                              ]
                            },
                            "then": "jpeg"
                          },
                          {
                            "when": {
                              "$gt": [
                                {
                                  "$if": {
                                    "condition": {
                                      "$or": [
                                        {
                                          "$and": [
                                            {
                                              "$gte": [
                                                {
                                                  "$len": {
                                                    "$ref": "item.b64_json"
                                                  }
                                                },
                                                8
                                              ]
                                            },
                                            {
                                              "$eq": [
                                                {
                                                  "$first": {
                                                    "$split": [
                                                      {
                                                        "$ref": "item.b64_json"
                                                      },
                                                      "R0lGODlh"
                                                    ]
                                                  }
                                                },
                                                ""
                                              ]
                                            }
                                          ]
                                        },
                                        {
                                          "$and": [
                                            {
                                              "$gte": [
                                                {
                                                  "$len": {
                                                    "$ref": "item.b64_json"
                                                  }
                                                },
                                                8
                                              ]
                                            },
                                            {
                                              "$eq": [
                                                {
                                                  "$first": {
                                                    "$split": [
                                                      {
                                                        "$ref": "item.b64_json"
                                                      },
                                                      "R0lGODdh"
                                                    ]
                                                  }
                                                },
                                                ""
                                              ]
                                            }
                                          ]
                                        }
                                      ]
                                    },
                                    "then": 1,
                                    "else": 0
                                  }
                                },
                                0
                              ]
                            },
                            "then": "gif"
                          },
                          {
                            "when": {
                              "$gt": [
                                {
                                  "$if": {
                                    "condition": {
                                      "$and": [
                                        {
                                          "$gte": [
                                            {
                                              "$len": {
                                                "$ref": "item.b64_json"
                                              }
                                            },
                                            5
                                          ]
                                        },
                                        {
                                          "$eq": [
                                            {
                                              "$first": {
                                                "$split": [
                                                  {
                                                    "$ref": "item.b64_json"
                                                  },
                                                  "UklGR"
                                                ]
                                              }
                                            },
                                            ""
                                          ]
                                        }
                                      ]
                                    },
                                    "then": 1,
                                    "else": 0
                                  }
                                },
                                0
                              ]
                            },
                            "then": "webp"
                          },
                          {
                            "when": {
                              "$ref": "item.b64_json"
                            },
                            "then": "svg"
                          }
                        ],
                        "default": null
                      }
                    }
                  ]
                },
                "dataUrl": {
                  "$omitEmpty": {
                    "$if": {
                      "condition": {
                        "$ref": "item.b64_json"
                      },
                      "then": {
                        "$if": {
                          "condition": {
                            "$eq": [
                              {
                                "$first": {
                                  "$split": [
                                    {
                                      "$ref": "item.b64_json"
                                    },
                                    "data:"
                                  ]
                                }
                              },
                              ""
                            ]
                          },
                          "then": {
                            "$ref": "item.b64_json"
                          },
                          "else": {
                            "$concat": [
                              "data:",
                              {
                                "$if": {
                                  "condition": {
                                    "$eq": [
                                      {
                                        "$lower": {
                                          "$coalesce": [
                                            {
                                              "$ref": "item.output_format"
                                            },
                                            {
                                              "$ref": "response.output_format"
                                            },
                                            {
                                              "$ref": "request.providerOptions.prompt-hubs-gpt-image-native.output_format"
                                            },
                                            {
                                              "$ref": "request.output.format"
                                            },
                                            {
                                              "$switch": {
                                                "cases": [
                                                  {
                                                    "when": {
                                                      "$gt": [
                                                        {
                                                          "$if": {
                                                            "condition": {
                                                              "$and": [
                                                                {
                                                                  "$gte": [
                                                                    {
                                                                      "$len": {
                                                                        "$ref": "item.b64_json"
                                                                      }
                                                                    },
                                                                    11
                                                                  ]
                                                                },
                                                                {
                                                                  "$eq": [
                                                                    {
                                                                      "$first": {
                                                                        "$split": [
                                                                          {
                                                                            "$ref": "item.b64_json"
                                                                          },
                                                                          "iVBORw0KGgo"
                                                                        ]
                                                                      }
                                                                    },
                                                                    ""
                                                                  ]
                                                                }
                                                              ]
                                                            },
                                                            "then": 1,
                                                            "else": 0
                                                          }
                                                        },
                                                        0
                                                      ]
                                                    },
                                                    "then": "png"
                                                  },
                                                  {
                                                    "when": {
                                                      "$gt": [
                                                        {
                                                          "$if": {
                                                            "condition": {
                                                              "$and": [
                                                                {
                                                                  "$gte": [
                                                                    {
                                                                      "$len": {
                                                                        "$ref": "item.b64_json"
                                                                      }
                                                                    },
                                                                    4
                                                                  ]
                                                                },
                                                                {
                                                                  "$eq": [
                                                                    {
                                                                      "$first": {
                                                                        "$split": [
                                                                          {
                                                                            "$ref": "item.b64_json"
                                                                          },
                                                                          "/9j/"
                                                                        ]
                                                                      }
                                                                    },
                                                                    ""
                                                                  ]
                                                                }
                                                              ]
                                                            },
                                                            "then": 1,
                                                            "else": 0
                                                          }
                                                        },
                                                        0
                                                      ]
                                                    },
                                                    "then": "jpeg"
                                                  },
                                                  {
                                                    "when": {
                                                      "$gt": [
                                                        {
                                                          "$if": {
                                                            "condition": {
                                                              "$or": [
                                                                {
                                                                  "$and": [
                                                                    {
                                                                      "$gte": [
                                                                        {
                                                                          "$len": {
                                                                            "$ref": "item.b64_json"
                                                                          }
                                                                        },
                                                                        8
                                                                      ]
                                                                    },
                                                                    {
                                                                      "$eq": [
                                                                        {
                                                                          "$first": {
                                                                            "$split": [
                                                                              {
                                                                                "$ref": "item.b64_json"
                                                                              },
                                                                              "R0lGODlh"
                                                                            ]
                                                                          }
                                                                        },
                                                                        ""
                                                                      ]
                                                                    }
                                                                  ]
                                                                },
                                                                {
                                                                  "$and": [
                                                                    {
                                                                      "$gte": [
                                                                        {
                                                                          "$len": {
                                                                            "$ref": "item.b64_json"
                                                                          }
                                                                        },
                                                                        8
                                                                      ]
                                                                    },
                                                                    {
                                                                      "$eq": [
                                                                        {
                                                                          "$first": {
                                                                            "$split": [
                                                                              {
                                                                                "$ref": "item.b64_json"
                                                                              },
                                                                              "R0lGODdh"
                                                                            ]
                                                                          }
                                                                        },
                                                                        ""
                                                                      ]
                                                                    }
                                                                  ]
                                                                }
                                                              ]
                                                            },
                                                            "then": 1,
                                                            "else": 0
                                                          }
                                                        },
                                                        0
                                                      ]
                                                    },
                                                    "then": "gif"
                                                  },
                                                  {
                                                    "when": {
                                                      "$gt": [
                                                        {
                                                          "$if": {
                                                            "condition": {
                                                              "$and": [
                                                                {
                                                                  "$gte": [
                                                                    {
                                                                      "$len": {
                                                                        "$ref": "item.b64_json"
                                                                      }
                                                                    },
                                                                    5
                                                                  ]
                                                                },
                                                                {
                                                                  "$eq": [
                                                                    {
                                                                      "$first": {
                                                                        "$split": [
                                                                          {
                                                                            "$ref": "item.b64_json"
                                                                          },
                                                                          "UklGR"
                                                                        ]
                                                                      }
                                                                    },
                                                                    ""
                                                                  ]
                                                                }
                                                              ]
                                                            },
                                                            "then": 1,
                                                            "else": 0
                                                          }
                                                        },
                                                        0
                                                      ]
                                                    },
                                                    "then": "webp"
                                                  },
                                                  {
                                                    "when": {
                                                      "$ref": "item.b64_json"
                                                    },
                                                    "then": "svg"
                                                  }
                                                ],
                                                "default": null
                                              }
                                            }
                                          ]
                                        }
                                      },
                                      "svg"
                                    ]
                                  },
                                  "then": "image/svg+xml",
                                  "else": {
                                    "$concat": [
                                      "image/",
                                      {
                                        "$lower": {
                                          "$coalesce": [
                                            {
                                              "$ref": "item.output_format"
                                            },
                                            {
                                              "$ref": "response.output_format"
                                            },
                                            {
                                              "$ref": "request.providerOptions.prompt-hubs-gpt-image-native.output_format"
                                            },
                                            {
                                              "$ref": "request.output.format"
                                            },
                                            {
                                              "$switch": {
                                                "cases": [
                                                  {
                                                    "when": {
                                                      "$gt": [
                                                        {
                                                          "$if": {
                                                            "condition": {
                                                              "$and": [
                                                                {
                                                                  "$gte": [
                                                                    {
                                                                      "$len": {
                                                                        "$ref": "item.b64_json"
                                                                      }
                                                                    },
                                                                    11
                                                                  ]
                                                                },
                                                                {
                                                                  "$eq": [
                                                                    {
                                                                      "$first": {
                                                                        "$split": [
                                                                          {
                                                                            "$ref": "item.b64_json"
                                                                          },
                                                                          "iVBORw0KGgo"
                                                                        ]
                                                                      }
                                                                    },
                                                                    ""
                                                                  ]
                                                                }
                                                              ]
                                                            },
                                                            "then": 1,
                                                            "else": 0
                                                          }
                                                        },
                                                        0
                                                      ]
                                                    },
                                                    "then": "png"
                                                  },
                                                  {
                                                    "when": {
                                                      "$gt": [
                                                        {
                                                          "$if": {
                                                            "condition": {
                                                              "$and": [
                                                                {
                                                                  "$gte": [
                                                                    {
                                                                      "$len": {
                                                                        "$ref": "item.b64_json"
                                                                      }
                                                                    },
                                                                    4
                                                                  ]
                                                                },
                                                                {
                                                                  "$eq": [
                                                                    {
                                                                      "$first": {
                                                                        "$split": [
                                                                          {
                                                                            "$ref": "item.b64_json"
                                                                          },
                                                                          "/9j/"
                                                                        ]
                                                                      }
                                                                    },
                                                                    ""
                                                                  ]
                                                                }
                                                              ]
                                                            },
                                                            "then": 1,
                                                            "else": 0
                                                          }
                                                        },
                                                        0
                                                      ]
                                                    },
                                                    "then": "jpeg"
                                                  },
                                                  {
                                                    "when": {
                                                      "$gt": [
                                                        {
                                                          "$if": {
                                                            "condition": {
                                                              "$or": [
                                                                {
                                                                  "$and": [
                                                                    {
                                                                      "$gte": [
                                                                        {
                                                                          "$len": {
                                                                            "$ref": "item.b64_json"
                                                                          }
                                                                        },
                                                                        8
                                                                      ]
                                                                    },
                                                                    {
                                                                      "$eq": [
                                                                        {
                                                                          "$first": {
                                                                            "$split": [
                                                                              {
                                                                                "$ref": "item.b64_json"
                                                                              },
                                                                              "R0lGODlh"
                                                                            ]
                                                                          }
                                                                        },
                                                                        ""
                                                                      ]
                                                                    }
                                                                  ]
                                                                },
                                                                {
                                                                  "$and": [
                                                                    {
                                                                      "$gte": [
                                                                        {
                                                                          "$len": {
                                                                            "$ref": "item.b64_json"
                                                                          }
                                                                        },
                                                                        8
                                                                      ]
                                                                    },
                                                                    {
                                                                      "$eq": [
                                                                        {
                                                                          "$first": {
                                                                            "$split": [
                                                                              {
                                                                                "$ref": "item.b64_json"
                                                                              },
                                                                              "R0lGODdh"
                                                                            ]
                                                                          }
                                                                        },
                                                                        ""
                                                                      ]
                                                                    }
                                                                  ]
                                                                }
                                                              ]
                                                            },
                                                            "then": 1,
                                                            "else": 0
                                                          }
                                                        },
                                                        0
                                                      ]
                                                    },
                                                    "then": "gif"
                                                  },
                                                  {
                                                    "when": {
                                                      "$gt": [
                                                        {
                                                          "$if": {
                                                            "condition": {
                                                              "$and": [
                                                                {
                                                                  "$gte": [
                                                                    {
                                                                      "$len": {
                                                                        "$ref": "item.b64_json"
                                                                      }
                                                                    },
                                                                    5
                                                                  ]
                                                                },
                                                                {
                                                                  "$eq": [
                                                                    {
                                                                      "$first": {
                                                                        "$split": [
                                                                          {
                                                                            "$ref": "item.b64_json"
                                                                          },
                                                                          "UklGR"
                                                                        ]
                                                                      }
                                                                    },
                                                                    ""
                                                                  ]
                                                                }
                                                              ]
                                                            },
                                                            "then": 1,
                                                            "else": 0
                                                          }
                                                        },
                                                        0
                                                      ]
                                                    },
                                                    "then": "webp"
                                                  },
                                                  {
                                                    "when": {
                                                      "$ref": "item.b64_json"
                                                    },
                                                    "then": "svg"
                                                  }
                                                ],
                                                "default": null
                                              }
                                            }
                                          ]
                                        }
                                      }
                                    ]
                                  }
                                }
                              },
                              ";base64,",
                              {
                                "$ref": "item.b64_json"
                              }
                            ]
                          }
                        }
                      },
                      "else": null
                    }
                  }
                }
              }
            }
          },
          "usage": {
            "$ref": "response.usage"
          }
        }
      }
    ]
  },
  "documentation": "<当前插件的完整 documentation，由 README.md 与 docs/interface.md 拼接而成；为避免 JSON 递归，此处不重复展开正文。>"
}
```
<!-- OPEN_AI_CANVAS_MANIFEST_CONTRACT_END -->
