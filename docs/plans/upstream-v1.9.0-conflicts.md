# 官方 v1.9.0 整合：冲突与决策记录

## 基线与状态

- 本地已提交起点：`01c3742686e84867bab6e17a522a444bf661ba22`。
- 未提交源码修改已单独快照：`7123e4e537c4e6e25daea9fb6c4f4d0ea221107f`，包含 21 个已跟踪修改及 7 个新增源码/配置文件。原工作区保持原样。
- 合并分支：`codex/merge-upstream-v1.9.0`，使用独立工作树。
- 官方目标：`v1.9.0`，提交 `a2ecc6a083431886a9b78b5d78dce047fd7c6cc2`；标签对象 `12d26ac239a513cb699facaad4ae9763d6fdd6c8`，仅保存到 `refs/upstream-tags/v1.9.0`，未覆盖自有标签。
- 共同祖先：官方 v1.8.1 `8611fc0eb0dadf30f62db7b3e196a63301c68b28`；官方新增 340 个提交，初始差异 4,597 个路径。
- 历史 bundle、暂存/未暂存二进制补丁、28 个文件的原始副本及 SHA-256 清单已备份；bundle 校验及原工作区状态、文件哈希核对通过。备份与操作日志仅保存在本机私有目录。
- `merge-tree` 预检与 `merge --no-ff --no-commit` 已完成，使用足够的重命名检测上限并禁用历史 rerere 自动解冲突。
- 初始 529 个冲突路径已全部解除：UU 427、UD 81、DU 17、AA 4；其中 48 个二进制包/文件。初始清单保留，D-01–D-27 均已获得用户选择并落实，交付保留双方历史的本地合并提交。
- 本轮不推送、发布、创建版本标签、启动预览或升级既有业务数据库。

## 用户决策

用户已确认：固定合并 v1.9.0 正式版；冲突按业务模块逐批展示，由用户选择，不能以默认保留本地或采用官方代替决策。D-01、D-02、D-03 已明确按推荐组合方案处理；后续新的业务取舍通过弹窗询问。

| 编号 | 冲突 | 已展示的推荐方案 | 状态 |
| --- | --- | --- | --- |
| D-01 | 官方图片用量计费依赖官方价格换算，本地直接配置微积分 | 接入输入图和输出像素计费，沿用本地微积分、倍率、成本与授权/退款保护，不恢复官方货币换算 | 已确认并实现，等待最终验收 |
| D-02 | 官方限兑/专享积分与本地出资、到期结算及追溯相交 | 保留本地权限、出资和核销追溯，接入每账号限兑一次及图片/视频积分池；官方规则允许 Agent 推理在通用积分不足时使用专享积分，团队仅使用通用积分 | 已确认并实现，等待最终验收 |
| D-03 | 官方团队账户重构涉及本地个人余额、账单、返利与账户访问 | 接入团队/成员独立账户，保护历史个人余额和账单；划拨/回收不按充值重复触发返利 | 已确认并实现，等待最终验收 |
| D-04 | 官方统一钱包历史与本地账本展示、兑换码和返利追溯相交 | 接入统一历史视图，保留审计账本、兑换码关联、返利及消费去重 | 已确认并实现，等待最终验收 |
| D-05 | 本地删除了可配置皮肤，官方新增主题系统 | 保留本地主题与明暗模式，不恢复可配置皮肤；接入独立功能和可访问性修复 | 已确认并实现，等待最终验收 |
| D-06 | 官方删除旧内置技能源码并引入精选目录与退役规则 | 采用官方精选目录与退役规则，保留历史版本、安装引用及管理员修改；不清空业务数据 | 已确认并实现，等待最终验收 |
| D-07 | 本地删除动画包上传，官方引入个人形象配置 | 接入个人形象与动画包，保留站点默认形象、外观细分权限及归属校验；不恢复主题皮肤 | 已确认并实现，等待最终验收 |
| D-08 | 协议插件清单、文档及二进制包双方均有更新 | 组合官方协议更新与版本绑定，保留本地品牌、透明/SVG 扩展及 Midjourney 修正版，从合并源码重建包及校验和 | 已确认并实现，等待最终验收 |
| D-09 | 自有版本与官方版本号相交 | 自有源码候选使用 v1.9.1，注明官方 v1.9.0 基线；不创建标签、不发布 | 已确认并实现，等待最终验收 |
| D-10 | 本地个人技能导入与官方管理员专属上传相交 | 用户选择按官方：技能上传/导入及管理只允许管理员，普通用户仅使用现有技能；保留账号状态及平台细分权限校验 | 已确认并实现，等待最终验收 |
| D-11 | 本地损坏技能保留诊断与官方精选技能损坏阻止启动相交 | 用户选择按官方：精选 GitHub 技能包不完整时报错并阻止继续启动，保留现有内容和诊断 | 已确认并实现，等待最终验收 |
| D-12 | 管理员联动删除与官方历史/日志引用保护相交 | 画布历史/API 请求日志引用时拒绝删除，其余允许删除的资源继续本地联动清理 | 已确认并实现，等待最终验收 |
| D-13 | 删除画布时本地断开 Agent 关联，官方保留冻结身份 | 保留 Agent 根任务和会话原画布 ID，保护历史查询、幂等与跨画布续轮；其他本地业务关联照常清理 | 已确认并实现，等待最终验收 |
| D-14 | 插件通用图片参数推荐范围与官方模型配置优先策略相交 | 采用官方模型准入校验通用参数范围，不再由插件推荐范围二次限制；保留本地透明 PNG/SVG 与私有参数约束 | 已确认并实现，等待最终验收 |
| D-15 | 邮箱优先注册、邀请关系与官方注册策略/第三方登录相交 | 用户选择组合：保留邮箱优先及邀请关系原子绑定，接入微信/OIDC、新账号状态和登录验证 | 已确认并实现，等待最终验收 |
| D-16 | 本地已删除模型服务商目录向导，官方扩展该能力 | 用户选择按官方恢复目录、密钥验证与导入向导；沿用 D-01 微积分计价、渠道细分管理权限和协议版本绑定 | 已确认并实现，等待最终验收 |
| D-17 | 全站存储只读/扩容与本地逐写路径账号配额相交 | 保留本地配额机制，不恢复全站只读及独立存储扩容，补充团队、日志与个人形象等新增数据校验 | 已确认并实现，等待最终验收 |
| D-18 | 官方退役 Markdown、HTML、SVG、图表与对比展示节点 | 用户明确选择全部按官方退役：正文保留并转普通/Markdown 文本，对比改预览；保留原始媒体文件、透明输出与本地预演迁移 | 已确认并实现，等待最终验收 |
| D-19 | 独立 Agent 默认并发 30 与官方 8/会话上限相交 | 采用默认 8 及可配置会话上限，保留独立容器、独立 Token 和远程失败不回退内嵌进程 | 已确认并实现，等待最终验收 |
| D-20 | 灵感素材包独立在线更新与自有更新源边界相交 | 接入内置离线素材与素材包更新，固定到自有 Release；拒绝更新清单跨仓库指向其他素材 Release | 已确认并实现，等待最终验收 |
| D-21 | 官方移除旧时间线编辑/新建转写 API 与本地归属校验相交 | 采用官方新剪辑/导出流程，移除失效新建 API 和类型；保留历史转写任务执行及现有资源归属保护，不恢复旧时间线入口 | 已确认并实现，等待最终验收 |
| D-22 | 官方模型切换清理扩展参数与本地私有参数强校验相交 | 通用参数自动适配；未知或不兼容私有参数保留并提示修正，报价和提交继续拒绝非法值，不静默删除或替换 | 已确认并实现，等待最终验收 |
| D-23 | 官方云端创作历史元信息没有本地置顶与手动标题标记 | 组合实现：云端同步置顶、手动改名标记，保留 Markdown 导出、手机抽屉和游客草稿；追加迁移 146 | 已确认并实现，等待最终验收 |
| D-24 | 本地删除独立欢迎页，官方新增公开影片式欢迎页与后台开关 | 保留本地删除，不恢复独立欢迎页，保留定制创作首页和备案信息 | 已确认并实现，等待最终验收 |
| D-25 | 官方新增后台模块只校验管理员角色，本地采用细分授权 | 新增访问统计、协议管理、官方资源与推荐、MCP 独立权限，受限管理员默认无权；邮件日志沿用邮件服务权限 | 已确认并实现，等待最终验收 |
| D-26 | 普通用户素材彻底删除原可使历史引用失效，官方新增请求日志原始媒体保护 | 用户选择统一引用保护：单删、批量及回收站清理均在历史/日志引用时拒绝彻底删除并显示来源；不移除历史索引或原文件 | 已确认，单条/批量及日志保护专项通过 |
| D-27 | 本地轮询响应覆盖创建原始响应，官方保留创建任务回执 | 用户选择保留创建回执，轮询继续更新次数、状态、耗时和用量，不覆盖创建响应正文 | 已确认并实现，等待最终验收 |

## 阶段实施与验证

- Go 新增代码已适配本地模块路径，仅对模块路径归一后相等或一方等于共同祖先的冲突做机械合并，未对删除/修改冲突自动选边；39 个文件因此解除冲突。
- 已组合图片用量报价/成本快照、专享积分字段与本地退款恢复及实测媒体保护；兑换限兑在账户与批次锁内校验，保留模块管理员出资、到期结算和核销关联。
- 统一钱包历史保留兑换码/批次/支付订单关联及本地筛选，底层审计账本不被合并视图覆盖；账户读取按个人账户标识隔离团队账单。
- 按 D-05 去掉已删除的皮肤后端实现及外观提交中的主题包副作用；其他页面与主题入口尚待完整核对。
- 按 D-06 移除官方已退役的旧内置源码冲突，保留数据库历史与管理员修改；尚未运行技能目录初始化或真实数据库写操作。
- `go test ./internal/model ./internal/imagebilling` 已通过。首次运行发现自动合并后的技能启用常量重复，去掉重复声明后两包通过。该结果不代表账务集成或数据库升级已验证。
- 官方 90–119 无与本地主迁移同名的条目，已追加映射为本地 115–144；本地历史函数及身份保留。官方素材目录 4 项使用独立 `yingce_schema_migrations`，不执行官方旧账本搬移/重编号逻辑。隔离 Linux/CGO、禁用外网的容器中，迁移计划及建库/版本记录专项通过；历史 114 副本升级及 PostgreSQL 尚待验证。
- 38 个协议清单按结构三方合并，保留本地默认禁用与 H3 时长说明；AutoDL 2.5.1 保留本地所有已有工作流及参数，增加 u30。已从合并源码嵌入文档、重建 38 包并更新 126 包校验和索引；独立 Midjourney 包未改动。
- 按 D-14 调整 A6API 通用范围专项，保留数量 0 等非法值校验；`go test ./internal/protocol ./internal/kernel` 全包通过。
- 个人形象 API 和画布形象专项合计 24 项通过，尚未执行浏览器业务验收。
- 插件目录再生成专项由 Node 执行，5 项通过，覆盖人工清单/说明保留、混合 Provider、重复执行、视频回执与 Seedream 图层合同。Bun 默认超时曾中断同一脚本，未记为通过。
- Linux/CGO 隔离容器中模型服务商目录全包通过；账号与技能全包首次运行发现策略断言及夹具缺项，正在按确认决定修正，未记为全量通过。
- 更新器已组合分页、来源检测和镜像源功能，仍强制自有仓库资产完整正式 Release、三镜像同提交与 digest 验证；Windows 的 shell 夹具不适用，后续在隔离 Linux 容器验证。

## 本地定制核对表

当前汇总以本段及整合说明为准，前述阶段记录仅保留排查过程：529 个 Git 冲突路径已全部解除，D-01–D-27 均获得用户选择并落实。SQLite/PostgreSQL 各两套真实 Schema 114 导出夹具的升级、重复执行和 20 张表保护已通过；主账本 1–114 稳定，新增执行至 146。云端创作历史 24 项同步专项通过，手机抽屉、游客草稿、真实钱包、个人形象、技能权限、工作台图像/视频和新管理权限专项通过。D-26 单条/批量及日志引用保护、D-27 创建回执保留专项通过。

最终执行 `bun scripts/verify-before-push.mjs --all --jobs 4`，原始总结为「共 14 项，失败 8 项，用时 389.9s（并行 4）」。类型检查、改动文件格式、lint、gofmt、Chrome E2E 75 项通过。前端测试暴露的 Happy DOM 动画回调污染已改为独立进程夹具；随后完整 `bun run test` 复测 **4,067 项通过、0 失败、0 异步错误**。前端生产构建通过；46 份文档语法及 OpenAPI 314 路径、1,242 个本地引用检查通过，无未解析引用。

其余 7 个失败任务属于 Windows 平台差异：POSIX 私有目录/文件模式、Shell 夹具、SQLite 打开文件的回收，以及素材工具的 `syscall.Flock`。Linux 隔离副本已执行后端全包；发现的 5 项旧断言或副本配置缺项均已修复并专项复测通过。后续同一时钟刻度下的分镜复用保护也在 Windows、Linux 两端复测通过。Linux 更新器全包、独立素材工具及 PI 运行时 **18/18** 通过；未放松生产权限来迁就 Windows。因此不将原始 Windows 全量脚本记录为整体通过。

未覆盖：Docker 支付插件双架构运行门禁、golangci-lint v2.5.0、当前依赖 PostgreSQL/Redis 服务的用例；先前真实 Schema 114 四套隔离迁移夹具结果仍有效。支付插件 36 个跨平台二进制已从源码构建并重打包，但这不能代替 Docker 运行验收。文档站缺少 `docs/package.json`，仅完成语法和引用检查，未声称 Next.js 构建通过。原工作区 28 个文件哈希、分支、HEAD、暂存区及完整 Git 状态均与备份一致。

| 能力 | 保留边界与后续核对 |
| --- | --- |
| 计价与账务 | 人民币充值、微积分、现有倍率、两位小数价格、Token 时段与上下文快照、实测媒体授权、预留/退款/并发幂等 |
| 返利与运营 | 本地阶梯返利、双方身份、全站统计与排名、兑换码流水追溯、用户备注、控制预览图表及交互 |
| 权限与数据归属 | service 的细分权限、模块管理员资金来源、账号隔离、资源引用保护及管理员删除后的失效通知 |
| 页面 | 本地首页对话布局、手机历史抽屉、统一套餐中心、帮助/头像入口、管理员更新日志、品牌与 ICP/公安备案 |
| 模型与插件 | SVG 原文件、A6API 透明输出、图片工具原图缓存、本地 Kacang Midjourney 参数与已修正插件包 |
| 本机开发 | 固定端口和显式 PostgreSQL、Air、启停/快照脚本、独立前端 Bun 与 Agent Node 锁文件 |
| 部署与更新 | 自有匹配构建、独立 yingce-agent、既有 Compose、Host Updater、自有正式 Release 源；不恢复官方业务镜像与更新源 |
| 版本与历史 | 自有版本独立决策；保留双方 Git 祖先；历史 Schema 1–114 不被官方同号迁移覆盖 |

## 后续审查与验证

- 继续处理最终检查发现的实现或夹具问题；新增业务取舍仍须单独交用户决定。
- 官方新增迁移 90–119 已对应本地 115–144，另有本地补充 145–146。SQLite 转库清单同时覆盖主账本与独立目录账本，空目标清理仅删除当前事务生成并核对身份的种子记录。
- 新增官方 Go 代码沿用本地模块路径及 service 别名边界；新增前端 API 沿用本地 `http`。这类必要协议/导入适配不得夹带业务取舍。
- 自动验证及隔离补验已完成，完整质量脚本的环境差异如上记录；浏览器业务验收仍由待测试清单跟踪。
- 全部决定落实后执行专项测试、SQLite/PostgreSQL 隔离迁移验证、完整质量检查、前端构建与相关文档检查；未做浏览器业务验收的项目进入待验收清单。

## 初始冲突清单

本节保留首次合并快照。UU 为双方修改，AA 为双方新增，UD 为本地修改/官方删除，DU 为本地删除/官方修改。后续解决情况与行为取舍以决策表及验证记录为准。

| 编号 | 初始状态 | 路径 |
| --- | --- | --- |
| C-001 | UU | `.github/workflows/quality.yml` |
| C-002 | UU | `.gitignore` |
| C-003 | UU | `CHANGELOG.md` |
| C-004 | UU | `Dockerfile` |
| C-005 | UU | `README.md` |
| C-006 | UU | `VERSION` |
| C-007 | UD | `backend/builtin/ai-表演实验室/SKILL.md` |
| C-008 | UD | `backend/builtin/freestyle-风格库/SKILL.md` |
| C-009 | UD | `backend/builtin/h三-视频提示词套件/SKILL.md` |
| C-010 | UD | `backend/builtin/seedance-二-五-导演工艺/SKILL.md` |
| C-011 | UD | `backend/builtin/seedance-提示词工程/SKILL.md` |
| C-012 | UD | `backend/builtin/一镜到底短剧流水线/SKILL.md` |
| C-013 | UD | `backend/builtin/体验设计五原则/SKILL.md` |
| C-014 | UD | `backend/builtin/决策思维模型格森/SKILL.md` |
| C-015 | UD | `backend/builtin/分镜语法/SKILL.md` |
| C-016 | UD | `backend/builtin/剧本工业化机器/SKILL.md` |
| C-017 | UD | `backend/builtin/剪辑节奏/SKILL.md` |
| C-018 | UD | `backend/builtin/发布片三件套/SKILL.md` |
| C-019 | UD | `backend/builtin/喜剧-mechanics/SKILL.md` |
| C-020 | UD | `backend/builtin/图片图层拆分/SKILL.md` |
| C-021 | UD | `backend/builtin/图片标注编辑/SKILL.md` |
| C-022 | UD | `backend/builtin/图片编辑工作流/SKILL.md` |
| C-023 | UD | `backend/builtin/定位与命名策略/SKILL.md` |
| C-024 | UD | `backend/builtin/对白工坊/SKILL.md` |
| C-025 | UD | `backend/builtin/广告全链路打法/SKILL.md` |
| C-026 | UD | `backend/builtin/广告文案四步系统/SKILL.md` |
| C-027 | UU | `backend/builtin/影策短剧制作工作流/SKILL.md` |
| C-028 | UD | `backend/builtin/影视剧作工坊/SKILL.md` |
| C-029 | UD | `backend/builtin/情景喜剧工坊/SKILL.md` |
| C-030 | UD | `backend/builtin/提示词工程模式/SKILL.md` |
| C-031 | UD | `backend/builtin/故事结构引擎/SKILL.md` |
| C-032 | UD | `backend/builtin/故事营销八阶段/SKILL.md` |
| C-033 | UD | `backend/builtin/散文质地工艺/SKILL.md` |
| C-034 | UD | `backend/builtin/模型路由交互/SKILL.md` |
| C-035 | UD | `backend/builtin/消费心理转化设计/SKILL.md` |
| C-036 | UD | `backend/builtin/相声手艺/SKILL.md` |
| C-037 | UD | `backend/builtin/短剧实战手册/SKILL.md` |
| C-038 | UD | `backend/builtin/短片五阶段结构/SKILL.md` |
| C-039 | UD | `backend/builtin/系列弧光规划/SKILL.md` |
| C-040 | UD | `backend/builtin/脱口秀手艺/SKILL.md` |
| C-041 | UD | `backend/builtin/视听理论基础/SKILL.md` |
| C-042 | UD | `backend/builtin/视觉基调设计/SKILL.md` |
| C-043 | UD | `backend/builtin/视觉提示词工程/SKILL.md` |
| C-044 | UD | `backend/builtin/角色锻造工坊/SKILL.md` |
| C-045 | UD | `backend/builtin/豆包音频提示词/SKILL.md` |
| C-046 | UD | `backend/builtin/选包门房/SKILL.md` |
| C-047 | UU | `backend/cmd/migrate-sqlite-postgres/main.go` |
| C-048 | UU | `backend/cmd/server/main.go` |
| C-049 | UU | `backend/internal/app/admin.go` |
| C-050 | UU | `backend/internal/app/admin_api_call_log.go` |
| C-051 | UU | `backend/internal/app/admin_audit.go` |
| C-052 | UU | `backend/internal/app/admin_channels.go` |
| C-053 | UU | `backend/internal/app/admin_login_logs.go` |
| C-054 | UU | `backend/internal/app/admin_users.go` |
| C-055 | UU | `backend/internal/app/analytics_api_logs.go` |
| C-056 | UU | `backend/internal/app/analytics_enrich.go` |
| C-057 | UU | `backend/internal/app/announcement_test.go` |
| C-058 | UU | `backend/internal/app/appearance.go` |
| C-059 | DU | `backend/internal/app/appearance_avatar_bundle.go` |
| C-060 | UU | `backend/internal/app/appearance_live2d.go` |
| C-061 | DU | `backend/internal/app/appearance_skins.go` |
| C-062 | UU | `backend/internal/app/appearance_test.go` |
| C-063 | UU | `backend/internal/app/auth_bridge.go` |
| C-064 | UU | `backend/internal/app/billing_auto_refund.go` |
| C-065 | UU | `backend/internal/app/billing_auto_refund_test.go` |
| C-066 | UU | `backend/internal/app/channel_models.go` |
| C-067 | UU | `backend/internal/app/channel_models_catalog.go` |
| C-068 | UU | `backend/internal/app/channel_models_pricing.go` |
| C-069 | UU | `backend/internal/app/channel_order.go` |
| C-070 | UU | `backend/internal/app/channel_transfer.go` |
| C-071 | UU | `backend/internal/app/cloud_agent.go` |
| C-072 | UU | `backend/internal/app/cloud_agent_canvas_state.go` |
| C-073 | UU | `backend/internal/app/cloud_agent_contract_test.go` |
| C-074 | UU | `backend/internal/app/cloud_agent_empty_output.go` |
| C-075 | UU | `backend/internal/app/cloud_agent_generation_contract.go` |
| C-076 | UU | `backend/internal/app/cloud_agent_previs.go` |
| C-077 | UU | `backend/internal/app/cloud_agent_runtime_e2e_test.go` |
| C-078 | UU | `backend/internal/app/cloud_agent_runtime_media.go` |
| C-079 | UU | `backend/internal/app/cloud_agent_skill_catalog.go` |
| C-080 | UU | `backend/internal/app/cloud_agent_step_timeout.go` |
| C-081 | UU | `backend/internal/app/credit_cost.go` |
| C-082 | UU | `backend/internal/app/drama_actions.go` |
| C-083 | UU | `backend/internal/app/drama_dispatch.go` |
| C-084 | UU | `backend/internal/app/drama_models.go` |
| C-085 | UU | `backend/internal/app/drama_orchestrator_test.go` |
| C-086 | UU | `backend/internal/app/drama_segment_duration_test.go` |
| C-087 | UU | `backend/internal/app/drama_segment_video.go` |
| C-088 | UU | `backend/internal/app/drama_storyboard_test.go` |
| C-089 | UU | `backend/internal/app/drama_task_persistence_test.go` |
| C-090 | UU | `backend/internal/app/ecommerce_agent_provider.go` |
| C-091 | UU | `backend/internal/app/ecommerce_skill_install.go` |
| C-092 | UU | `backend/internal/app/finance.go` |
| C-093 | UU | `backend/internal/app/finance_redeem_test.go` |
| C-094 | UU | `backend/internal/app/image_parameters.go` |
| C-095 | UU | `backend/internal/app/logical_model_quote.go` |
| C-096 | UU | `backend/internal/app/logical_models.go` |
| C-097 | UU | `backend/internal/app/logical_models_catalog.go` |
| C-098 | UU | `backend/internal/app/model_capability.go` |
| C-099 | UU | `backend/internal/app/model_catalog.go` |
| C-100 | UU | `backend/internal/app/payment.go` |
| C-101 | UU | `backend/internal/app/payment_export.go` |
| C-102 | UU | `backend/internal/app/price_validation.go` |
| C-103 | UU | `backend/internal/app/project_settings_test.go` |
| C-104 | UU | `backend/internal/app/protocol_plugins.go` |
| C-105 | UU | `backend/internal/app/protocol_registry.go` |
| C-106 | UU | `backend/internal/app/protocol_runtime_test.go` |
| C-107 | UU | `backend/internal/app/provider.go` |
| C-108 | DU | `backend/internal/app/provider_catalog.go` |
| C-109 | DU | `backend/internal/app/provider_catalog_test.go` |
| C-110 | UU | `backend/internal/app/provider_errors.go` |
| C-111 | UU | `backend/internal/app/provider_protocol_async.go` |
| C-112 | UU | `backend/internal/app/provider_task_recovery_test.go` |
| C-113 | UU | `backend/internal/app/provider_video.go` |
| C-114 | UU | `backend/internal/app/resource_delete.go` |
| C-115 | UU | `backend/internal/app/resource_offload_worker.go` |
| C-116 | UU | `backend/internal/app/storage_quota.go` |
| C-117 | UU | `backend/internal/app/storage_quota_test.go` |
| C-118 | UU | `backend/internal/app/task_api_call_log_test.go` |
| C-119 | UU | `backend/internal/app/task_execution_contract_test.go` |
| C-120 | UU | `backend/internal/app/task_output_test.go` |
| C-121 | UU | `backend/internal/app/user_groups.go` |
| C-122 | UU | `backend/internal/app/user_groups_test.go` |
| C-123 | UU | `backend/internal/auth/account.go` |
| C-124 | UU | `backend/internal/auth/auth.go` |
| C-125 | UU | `backend/internal/auth/email.go` |
| C-126 | UU | `backend/internal/auth/libtv.go` |
| C-127 | UU | `backend/internal/auth/linuxdo.go` |
| C-128 | UU | `backend/internal/auth/password_reset.go` |
| C-129 | UU | `backend/internal/auth/password_reset_test.go` |
| C-130 | UU | `backend/internal/auth/verification.go` |
| C-131 | UU | `backend/internal/canvas/canvas_share_test.go` |
| C-132 | UU | `backend/internal/canvas/operations_test.go` |
| C-133 | UU | `backend/internal/canvas/user_data.go` |
| C-134 | UU | `backend/internal/database/migrations.go` |
| C-135 | UU | `backend/internal/database/migrations_test.go` |
| C-136 | UU | `backend/internal/database/schema.go` |
| C-137 | UU | `backend/internal/ecommerceskills/catalog.go` |
| C-138 | UU | `backend/internal/handler/admin_update.go` |
| C-139 | UU | `backend/internal/handler/agent.go` |
| C-140 | UU | `backend/internal/handler/api.go` |
| C-141 | UU | `backend/internal/handler/api_test.go` |
| C-142 | DU | `backend/internal/handler/appearance_avatar_bundle.go` |
| C-143 | UU | `backend/internal/handler/appearance_live2d.go` |
| C-144 | UU | `backend/internal/handler/auth.go` |
| C-145 | UU | `backend/internal/handler/auth_profile_test.go` |
| C-146 | UU | `backend/internal/handler/credit_cost_routes_test.go` |
| C-147 | UU | `backend/internal/handler/ecommerce_managed_skills_test.go` |
| C-148 | UU | `backend/internal/handler/finance.go` |
| C-149 | UU | `backend/internal/handler/model_catalog.go` |
| C-150 | UU | `backend/internal/handler/openapi.yaml` |
| C-151 | UU | `backend/internal/handler/skills.go` |
| C-152 | DU | `backend/internal/handler/storage_guard.go` |
| C-153 | UU | `backend/internal/handler/user_data.go` |
| C-154 | UU | `backend/internal/hostupdate/manager.go` |
| C-155 | UU | `backend/internal/hostupdate/manager_ops.go` |
| C-156 | UU | `backend/internal/kernel/error_codes.go` |
| C-157 | UU | `backend/internal/model/models_channel.go` |
| C-158 | UU | `backend/internal/model/models_finance.go` |
| C-159 | UU | `backend/internal/prompts/agent-system-policy.md` |
| C-160 | DU | `backend/internal/providercatalog/catalog.go` |
| C-161 | DU | `backend/internal/providercatalog/catalog_test.go` |
| C-162 | UU | `backend/internal/repository/admin_storage_delete.go` |
| C-163 | UU | `backend/internal/repository/canvas_history.go` |
| C-164 | UU | `backend/internal/repository/canvas_project_read.go` |
| C-165 | UU | `backend/internal/repository/cloud_agent_canvas_activity_test.go` |
| C-166 | UU | `backend/internal/repository/ecommerce.go` |
| C-167 | UU | `backend/internal/repository/ecommerce_skill_install.go` |
| C-168 | UU | `backend/internal/repository/finance.go` |
| C-169 | UU | `backend/internal/repository/finance_billing.go` |
| C-170 | UU | `backend/internal/repository/finance_redeem.go` |
| C-171 | UU | `backend/internal/repository/finance_token_test.go` |
| C-172 | UU | `backend/internal/repository/logical_models.go` |
| C-173 | UU | `backend/internal/repository/repository_assets_canvases.go` |
| C-174 | UU | `backend/internal/repository/repository_drama_canvas.go` |
| C-175 | UU | `backend/internal/repository/resource_reference.go` |
| C-176 | UU | `backend/internal/repository/skill_packages.go` |
| C-177 | UU | `backend/internal/service/aliases_types.go` |
| C-178 | UU | `backend/internal/skills/seed/recommendations.json` |
| C-179 | UU | `backend/internal/skills/skill_curation.go` |
| C-180 | UU | `backend/internal/skills/skill_library_categories.go` |
| C-181 | UU | `backend/internal/skills/skill_library_categories_test.go` |
| C-182 | UU | `backend/internal/skills/skill_packages.go` |
| C-183 | UU | `backend/internal/skills/skills_admin.go` |
| C-184 | UU | `backend/internal/skills/skills_builtin.go` |
| C-185 | UU | `backend/internal/skills/skills_seed_test.go` |
| C-186 | UD | `backend/internal/skills/skills_yingshi_builtin_test.go` |
| C-187 | UU | `docker-compose.deploy.yml` |
| C-188 | UU | `docs/content/docs/backend/backend-database.mdx` |
| C-189 | UU | `docs/content/docs/backend/canvas-agent-appearance.mdx` |
| C-190 | UU | `docs/content/docs/backend/code-map.mdx` |
| C-191 | UU | `docs/content/docs/backend/http-api.mdx` |
| C-192 | UU | `docs/content/docs/backend/meta.json` |
| C-193 | UU | `docs/content/docs/backend/skill-curation.mdx` |
| C-194 | UU | `docs/content/docs/overview/features.mdx` |
| C-195 | UU | `docs/content/docs/progress/pending-test.mdx` |
| C-196 | UU | `docs/index.md` |
| C-197 | UU | `plugin-packages/agnes-video-25.yingce-plugin` |
| C-198 | UU | `plugin-packages/agnes-video-25/docs/interface.md` |
| C-199 | UU | `plugin-packages/agnes-video-25/manifest.json` |
| C-200 | UU | `plugin-packages/anthropic-messages.yingce-plugin` |
| C-201 | UU | `plugin-packages/anthropic-messages/docs/interface.md` |
| C-202 | UU | `plugin-packages/anthropic-messages/manifest.json` |
| C-203 | UU | `plugin-packages/autodl-comfyui.yingce-plugin` |
| C-204 | AA | `plugin-packages/autodl-comfyui/README.md` |
| C-205 | AA | `plugin-packages/autodl-comfyui/docs/interface.md` |
| C-206 | AA | `plugin-packages/autodl-comfyui/manifest.json` |
| C-207 | UU | `plugin-packages/aws-bedrock-converse.yingce-plugin` |
| C-208 | UU | `plugin-packages/aws-bedrock-converse/docs/interface.md` |
| C-209 | UU | `plugin-packages/aws-bedrock-converse/manifest.json` |
| C-210 | UU | `plugin-packages/aws-bedrock-invoke-model.yingce-plugin` |
| C-211 | UU | `plugin-packages/aws-bedrock-invoke-model/docs/interface.md` |
| C-212 | UU | `plugin-packages/aws-bedrock-invoke-model/manifest.json` |
| C-213 | UU | `plugin-packages/azure-openai.yingce-plugin` |
| C-214 | UU | `plugin-packages/azure-openai/docs/interface.md` |
| C-215 | UU | `plugin-packages/azure-openai/manifest.json` |
| C-216 | UU | `plugin-packages/build-packages.sh` |
| C-217 | UU | `plugin-packages/cohere-chat-v2.yingce-plugin` |
| C-218 | UU | `plugin-packages/cohere-chat-v2/docs/interface.md` |
| C-219 | UU | `plugin-packages/cohere-chat-v2/manifest.json` |
| C-220 | UU | `plugin-packages/coolhs-wan3-relay.yingce-plugin` |
| C-221 | UU | `plugin-packages/coolhs-wan3-relay/docs/interface.md` |
| C-222 | UU | `plugin-packages/coolhs-wan3-relay/manifest.json` |
| C-223 | UU | `plugin-packages/dashscope-minimax-video.yingce-plugin` |
| C-224 | UU | `plugin-packages/dashscope-minimax-video/manifest.json` |
| C-225 | UU | `plugin-packages/dashscope-qwen-native.yingce-plugin` |
| C-226 | UU | `plugin-packages/dashscope-qwen-native/docs/interface.md` |
| C-227 | UU | `plugin-packages/dashscope-qwen-native/manifest.json` |
| C-228 | UU | `plugin-packages/dashscope-wan-video.yingce-plugin` |
| C-229 | UU | `plugin-packages/dashscope-wan-video/docs/interface.md` |
| C-230 | UU | `plugin-packages/dashscope-wan-video/manifest.json` |
| C-231 | UU | `plugin-packages/dashscope-wan3-video.yingce-plugin` |
| C-232 | UU | `plugin-packages/dashscope-wan3-video/docs/interface.md` |
| C-233 | UU | `plugin-packages/dashscope-wan3-video/manifest.json` |
| C-234 | UU | `plugin-packages/doubao-streaming-tts.yingce-plugin` |
| C-235 | UU | `plugin-packages/doubao-streaming-tts/manifest.json` |
| C-236 | UU | `plugin-packages/generate-catalog.mjs` |
| C-237 | UU | `plugin-packages/google-gemini-generate-content.yingce-plugin` |
| C-238 | UU | `plugin-packages/google-gemini-generate-content/docs/interface.md` |
| C-239 | UU | `plugin-packages/google-gemini-generate-content/manifest.json` |
| C-240 | UU | `plugin-packages/image-tools.yingce-plugin` |
| C-241 | UU | `plugin-packages/image-tools/docs/interface.md` |
| C-242 | UU | `plugin-packages/image-tools/manifest.json` |
| C-243 | UU | `plugin-packages/km-kemei-video.yingce-plugin` |
| C-244 | UU | `plugin-packages/km-kemei-video/manifest.json` |
| C-245 | UU | `plugin-packages/lxmone-video-suite.yingce-plugin` |
| C-246 | UU | `plugin-packages/lxmone-video-suite/docs/interface.md` |
| C-247 | UU | `plugin-packages/lxmone-video-suite/manifest.json` |
| C-248 | UU | `plugin-packages/maxforai-video.yingce-plugin` |
| C-249 | UU | `plugin-packages/maxforai-video/manifest.json` |
| C-250 | UU | `plugin-packages/metaso-h3.yingce-plugin` |
| C-251 | UU | `plugin-packages/metaso-h3/manifest.json` |
| C-252 | UU | `plugin-packages/minimax-hailuo-video-v2.yingce-plugin` |
| C-253 | UU | `plugin-packages/minimax-hailuo-video-v2/docs/interface.md` |
| C-254 | UU | `plugin-packages/minimax-hailuo-video-v2/manifest.json` |
| C-255 | UU | `plugin-packages/minimax-text-native.yingce-plugin` |
| C-256 | UU | `plugin-packages/minimax-text-native/docs/interface.md` |
| C-257 | UU | `plugin-packages/minimax-text-native/manifest.json` |
| C-258 | UU | `plugin-packages/newapi-media-task-v1.yingce-plugin` |
| C-259 | UU | `plugin-packages/newapi-media-task-v1/manifest.json` |
| C-260 | UU | `plugin-packages/newapi-video-generations-v1.yingce-plugin` |
| C-261 | UU | `plugin-packages/newapi-video-generations-v1/manifest.json` |
| C-262 | UD | `plugin-packages/official-payment-alipay-page/backend/provider` |
| C-263 | UD | `plugin-packages/official-payment-alipay-page/backend/provider-darwin-amd64` |
| C-264 | UD | `plugin-packages/official-payment-alipay-page/backend/provider-darwin-arm64` |
| C-265 | UD | `plugin-packages/official-payment-alipay-page/backend/provider-linux-amd64` |
| C-266 | UD | `plugin-packages/official-payment-alipay-page/backend/provider-linux-arm64` |
| C-267 | UD | `plugin-packages/official-payment-alipay-page/backend/provider-windows-amd64.exe` |
| C-268 | UD | `plugin-packages/official-payment-alipay-page/backend/provider-windows-arm64.exe` |
| C-269 | UD | `plugin-packages/official-payment-epay/backend/provider` |
| C-270 | UD | `plugin-packages/official-payment-epay/backend/provider-darwin-amd64` |
| C-271 | UD | `plugin-packages/official-payment-epay/backend/provider-darwin-arm64` |
| C-272 | UD | `plugin-packages/official-payment-epay/backend/provider-linux-amd64` |
| C-273 | UD | `plugin-packages/official-payment-epay/backend/provider-linux-arm64` |
| C-274 | UD | `plugin-packages/official-payment-epay/backend/provider-windows-amd64.exe` |
| C-275 | UD | `plugin-packages/official-payment-epay/backend/provider-windows-arm64.exe` |
| C-276 | UD | `plugin-packages/official-payment-wechat-native/backend/provider` |
| C-277 | UD | `plugin-packages/official-payment-wechat-native/backend/provider-darwin-amd64` |
| C-278 | UD | `plugin-packages/official-payment-wechat-native/backend/provider-darwin-arm64` |
| C-279 | UD | `plugin-packages/official-payment-wechat-native/backend/provider-linux-amd64` |
| C-280 | UD | `plugin-packages/official-payment-wechat-native/backend/provider-linux-arm64` |
| C-281 | UD | `plugin-packages/official-payment-wechat-native/backend/provider-windows-amd64.exe` |
| C-282 | UD | `plugin-packages/official-payment-wechat-native/backend/provider-windows-arm64.exe` |
| C-283 | UD | `plugin-packages/official-payment-xunhupay/backend/provider` |
| C-284 | UD | `plugin-packages/official-payment-xunhupay/backend/provider-darwin-amd64` |
| C-285 | UD | `plugin-packages/official-payment-xunhupay/backend/provider-darwin-arm64` |
| C-286 | UD | `plugin-packages/official-payment-xunhupay/backend/provider-linux-amd64` |
| C-287 | UD | `plugin-packages/official-payment-xunhupay/backend/provider-linux-arm64` |
| C-288 | UD | `plugin-packages/official-payment-xunhupay/backend/provider-windows-amd64.exe` |
| C-289 | UD | `plugin-packages/official-payment-xunhupay/backend/provider-windows-arm64.exe` |
| C-290 | UD | `plugin-packages/official-payment-zhifufm/backend/provider` |
| C-291 | UD | `plugin-packages/official-payment-zhifufm/backend/provider-darwin-amd64` |
| C-292 | UD | `plugin-packages/official-payment-zhifufm/backend/provider-darwin-arm64` |
| C-293 | UD | `plugin-packages/official-payment-zhifufm/backend/provider-linux-amd64` |
| C-294 | UD | `plugin-packages/official-payment-zhifufm/backend/provider-linux-arm64` |
| C-295 | UD | `plugin-packages/official-payment-zhifufm/backend/provider-windows-amd64.exe` |
| C-296 | UD | `plugin-packages/official-payment-zhifufm/backend/provider-windows-arm64.exe` |
| C-297 | UU | `plugin-packages/ollama-chat.yingce-plugin` |
| C-298 | UU | `plugin-packages/ollama-chat/docs/interface.md` |
| C-299 | UU | `plugin-packages/ollama-chat/manifest.json` |
| C-300 | UU | `plugin-packages/openai-images.yingce-plugin` |
| C-301 | UU | `plugin-packages/openai-images/docs/interface.md` |
| C-302 | UU | `plugin-packages/openai-images/manifest.json` |
| C-303 | UU | `plugin-packages/openai-videos.yingce-plugin` |
| C-304 | UU | `plugin-packages/openai-videos/docs/interface.md` |
| C-305 | UU | `plugin-packages/openai-videos/manifest.json` |
| C-306 | UU | `plugin-packages/rolldek-wan-video.yingce-plugin` |
| C-307 | UU | `plugin-packages/rolldek-wan-video/docs/interface.md` |
| C-308 | UU | `plugin-packages/rolldek-wan-video/manifest.json` |
| C-309 | UU | `plugin-packages/seedance-videos-compatible.yingce-plugin` |
| C-310 | UU | `plugin-packages/seedance-videos-compatible/docs/interface.md` |
| C-311 | UU | `plugin-packages/seedance-videos-compatible/manifest.json` |
| C-312 | UU | `plugin-packages/verify-payment-packages.sh` |
| C-313 | UU | `plugin-packages/vertex-gemini.yingce-plugin` |
| C-314 | UU | `plugin-packages/vertex-gemini/docs/interface.md` |
| C-315 | UU | `plugin-packages/vertex-gemini/manifest.json` |
| C-316 | UU | `plugin-packages/volcengine-ark-agent-plan-seedance.yingce-plugin` |
| C-317 | UU | `plugin-packages/volcengine-ark-agent-plan-seedance/docs/interface.md` |
| C-318 | UU | `plugin-packages/volcengine-ark-agent-plan-seedance/manifest.json` |
| C-319 | UU | `plugin-packages/volcengine-ark-agent-plan-seedream.yingce-plugin` |
| C-320 | UU | `plugin-packages/volcengine-ark-agent-plan-seedream/docs/interface.md` |
| C-321 | UU | `plugin-packages/volcengine-ark-agent-plan-seedream/manifest.json` |
| C-322 | UU | `plugin-packages/volcengine-ark-seedance.yingce-plugin` |
| C-323 | UU | `plugin-packages/volcengine-ark-seedance/docs/interface.md` |
| C-324 | UU | `plugin-packages/volcengine-ark-seedance/manifest.json` |
| C-325 | UU | `plugin-packages/volcengine-ark-seedream.yingce-plugin` |
| C-326 | UU | `plugin-packages/volcengine-ark-seedream/docs/interface.md` |
| C-327 | UU | `plugin-packages/volcengine-ark-seedream/manifest.json` |
| C-328 | UU | `plugin-packages/volcengine-jimeng-image.yingce-plugin` |
| C-329 | UU | `plugin-packages/volcengine-jimeng-image/manifest.json` |
| C-330 | UU | `plugin-packages/volcengine-jimeng-video.yingce-plugin` |
| C-331 | UU | `plugin-packages/volcengine-jimeng-video/manifest.json` |
| C-332 | UU | `plugin-packages/volcengine-mediakit.yingce-plugin` |
| C-333 | UU | `plugin-packages/volcengine-mediakit/manifest.json` |
| C-334 | UU | `plugin-packages/wavespeed-image-edit.yingce-plugin` |
| C-335 | UU | `plugin-packages/wavespeed-image-edit/docs/interface.md` |
| C-336 | UU | `plugin-packages/wavespeed-image-edit/manifest.json` |
| C-337 | UU | `plugin-packages/xai-video.yingce-plugin` |
| C-338 | UU | `plugin-packages/xai-video/docs/interface.md` |
| C-339 | UU | `plugin-packages/xai-video/manifest.json` |
| C-340 | UU | `scripts/install-host-updater.sh` |
| C-341 | DU | `web/public/welcome/credits.html` |
| C-342 | UU | `web/src/components/audio-settings-panel.tsx` |
| C-343 | UD | `web/src/components/auth/auth-register-form.tsx` |
| C-344 | UU | `web/src/components/auth/require-feature.tsx` |
| C-345 | UU | `web/src/components/canvas/agent-avatar-video.tsx` |
| C-346 | UU | `web/src/components/canvas/canvas-agent-image-approval-settings.tsx` |
| C-347 | UU | `web/src/components/canvas/canvas-audio-settings-popover.tsx` |
| C-348 | UU | `web/src/components/canvas/canvas-character-reference-modal.tsx` |
| C-349 | UU | `web/src/components/canvas/canvas-cloud-agent-panel-parts.tsx` |
| C-350 | UU | `web/src/components/canvas/canvas-cloud-agent-panel.tsx` |
| C-351 | UU | `web/src/components/canvas/canvas-context-menu.tsx` |
| C-352 | UU | `web/src/components/canvas/canvas-drawing-editor-modal.tsx` |
| C-353 | UU | `web/src/components/canvas/canvas-drawing-excalidraw-editor.tsx` |
| C-354 | UU | `web/src/components/canvas/canvas-image-preview.tsx` |
| C-355 | UU | `web/src/components/canvas/canvas-image-toolbar-tools.tsx` |
| C-356 | UU | `web/src/components/canvas/canvas-node-generation.ts` |
| C-357 | UU | `web/src/components/canvas/canvas-node-toolbar.tsx` |
| C-358 | UU | `web/src/components/canvas/canvas-short-drama-entry.css` |
| C-359 | UU | `web/src/components/canvas/canvas-toolbar.tsx` |
| C-360 | UU | `web/src/components/canvas/canvas-video-enhance-dialog.tsx` |
| C-361 | UU | `web/src/components/canvas/canvas-video-prompt-tools.tsx` |
| C-362 | UU | `web/src/components/canvas/canvas-video-settings-popover.tsx` |
| C-363 | UU | `web/src/components/canvas/canvas-workspace-panel.tsx` |
| C-364 | UU | `web/src/components/canvas/canvas-zoom-controls.tsx` |
| C-365 | UU | `web/src/components/canvas/previs/canvas-previs-node-card.css` |
| C-366 | UU | `web/src/components/canvas/previs/canvas-previs-node-panel.tsx` |
| C-367 | UU | `web/src/components/canvas/previs/canvas-previs-workbench.tsx` |
| C-368 | UU | `web/src/components/canvas/previs/previs-sequencer.tsx` |
| C-369 | UU | `web/src/components/image-parameter-fields.tsx` |
| C-370 | UU | `web/src/components/image-size-picker.tsx` |
| C-371 | UU | `web/src/components/image-size-presets-editor.tsx` |
| C-372 | UU | `web/src/components/layout/app-providers.tsx` |
| C-373 | UU | `web/src/components/layout/app-top-nav.tsx` |
| C-374 | UU | `web/src/components/layout/workspace-account-card.css` |
| C-375 | UU | `web/src/components/layout/workspace-account-card.tsx` |
| C-376 | UU | `web/src/components/layout/workspace-command-palette.tsx` |
| C-377 | UU | `web/src/components/layout/workspace-page.tsx` |
| C-378 | UU | `web/src/components/layout/workspace-sidebar-nav.tsx` |
| C-379 | UU | `web/src/components/layout/workspace-top-bar.tsx` |
| C-380 | DU | `web/src/components/layout/workspace-wallet-modal.tsx` |
| C-381 | DU | `web/src/components/layout/workspace-wallet-topup.css` |
| C-382 | UU | `web/src/components/model-capability-editor.tsx` |
| C-383 | UU | `web/src/components/model-picker.tsx` |
| C-384 | UU | `web/src/components/payment/use-payment-order-flow.tsx` |
| C-385 | UU | `web/src/components/skills/skill-curation-browser.tsx` |
| C-386 | UU | `web/src/components/skills/skill-runtime-picker.tsx` |
| C-387 | UU | `web/src/i18n/index.ts` |
| C-388 | UU | `web/src/i18n/messages/areas/account/de-DE.ts` |
| C-389 | UU | `web/src/i18n/messages/areas/account/en-US.ts` |
| C-390 | UU | `web/src/i18n/messages/areas/account/fr-FR.ts` |
| C-391 | UU | `web/src/i18n/messages/areas/account/ja-JP.ts` |
| C-392 | UU | `web/src/i18n/messages/areas/account/ko-KR.ts` |
| C-393 | UU | `web/src/i18n/messages/areas/account/zh-CN.ts` |
| C-394 | UU | `web/src/i18n/messages/de-DE.ts` |
| C-395 | UU | `web/src/i18n/messages/en-US.ts` |
| C-396 | UU | `web/src/i18n/messages/fr-FR.ts` |
| C-397 | UU | `web/src/i18n/messages/ja-JP.ts` |
| C-398 | UU | `web/src/i18n/messages/ko-KR.ts` |
| C-399 | UU | `web/src/i18n/messages/zh-CN.ts` |
| C-400 | UU | `web/src/lib/canvas/agent-appearance.ts` |
| C-401 | UU | `web/src/lib/canvas/agent-approval-presentation.ts` |
| C-402 | UU | `web/src/lib/canvas/generation-contract.generated.ts` |
| C-403 | UU | `web/src/lib/canvas/generation-contract.ts` |
| C-404 | UU | `web/src/lib/generation-error.ts` |
| C-405 | UU | `web/src/lib/image-parameters.ts` |
| C-406 | UU | `web/src/lib/inspirations/catalog.ts` |
| C-407 | UU | `web/src/lib/model-capabilities.ts` |
| C-408 | UU | `web/src/lib/model-picker-groups.ts` |
| C-409 | UU | `web/src/lib/model-pricing.ts` |
| C-410 | UU | `web/src/lib/model-selection.ts` |
| C-411 | UU | `web/src/lib/plugins/builtin/eagle.ts` |
| C-412 | UD | `web/src/lib/plugins/builtin/editor/editor-shell.tsx` |
| C-413 | UU | `web/src/lib/plugins/plugin-registry.ts` |
| C-414 | UU | `web/src/lib/plugins/plugin-types.ts` |
| C-415 | UD | `web/src/lib/timeline/ai-command-schema.ts` |
| C-416 | UU | `web/src/lib/user-session.ts` |
| C-417 | UU | `web/src/lib/workspace-route-modules.ts` |
| C-418 | UU | `web/src/lib/workspace-wallet.ts` |
| C-419 | UU | `web/src/main.tsx` |
| C-420 | UU | `web/src/pages/admin/admin-context.tsx` |
| C-421 | UU | `web/src/pages/admin/channels/channels-page.tsx` |
| C-422 | UU | `web/src/pages/admin/components/access-settings-panel.tsx` |
| C-423 | UU | `web/src/pages/admin/components/admin-shell.tsx` |
| C-424 | UU | `web/src/pages/admin/components/admin-user-detail-drawer.tsx` |
| C-425 | UU | `web/src/pages/admin/components/api-log-detail-drawer.tsx` |
| C-426 | UU | `web/src/pages/admin/components/channel-model-cost-summary.tsx` |
| C-427 | UU | `web/src/pages/admin/components/channel-model-editor-form.ts` |
| C-428 | UU | `web/src/pages/admin/components/channel-model-editor.tsx` |
| C-429 | UU | `web/src/pages/admin/components/channel-model-manager.tsx` |
| C-430 | UU | `web/src/pages/admin/components/channel-model-price-tier-fields.tsx` |
| C-431 | UU | `web/src/pages/admin/components/channel-model-price-tier-form.ts` |
| C-432 | UU | `web/src/pages/admin/components/credit-operations-panel.tsx` |
| C-433 | UU | `web/src/pages/admin/components/feature-availability-panel.tsx` |
| C-434 | DU | `web/src/pages/admin/components/redemption-codes-modals.tsx` |
| C-435 | UU | `web/src/pages/admin/components/redemption-codes-panel.tsx` |
| C-436 | UU | `web/src/pages/admin/login-logs/login-log-detail-drawer.tsx` |
| C-437 | UU | `web/src/pages/admin/login-logs/login-log-display.ts` |
| C-438 | UU | `web/src/pages/admin/login-logs/login-logs-page.tsx` |
| C-439 | UU | `web/src/pages/admin/logs/logs-page.tsx` |
| C-440 | UU | `web/src/pages/admin/payments/payments-page.tsx` |
| C-441 | DU | `web/src/pages/admin/referral/referral-admin-page.tsx` |
| C-442 | UU | `web/src/pages/admin/settings/appearance-settings-page.tsx` |
| C-443 | UU | `web/src/pages/admin/settings/components/canvas-appearance-editor.tsx` |
| C-444 | UU | `web/src/pages/admin/settings/runtime-policy-settings-page.tsx` |
| C-445 | UU | `web/src/pages/admin/settings/system-update-page.tsx` |
| C-446 | UU | `web/src/pages/admin/user-groups/user-groups-page.tsx` |
| C-447 | UU | `web/src/pages/admin/users/users-columns.tsx` |
| C-448 | UU | `web/src/pages/admin/workbench-tools/workbench-tools-page.tsx` |
| C-449 | UU | `web/src/pages/assets/asset-batch-upload-modal.tsx` |
| C-450 | UU | `web/src/pages/assets/index.tsx` |
| C-451 | UU | `web/src/pages/canvas/canvas-project-selection-toolbar.tsx` |
| C-452 | UU | `web/src/pages/canvas/canvas-project-top-bar.tsx` |
| C-453 | UU | `web/src/pages/canvas/canvas-project-world-layers.tsx` |
| C-454 | UU | `web/src/pages/canvas/index.tsx` |
| C-455 | UU | `web/src/pages/canvas/list-mode-generator.ts` |
| C-456 | UU | `web/src/pages/canvas/project.tsx` |
| C-457 | UU | `web/src/pages/canvas/shared.tsx` |
| C-458 | UU | `web/src/pages/canvas/use-canvas-connection-controller.ts` |
| C-459 | UU | `web/src/pages/canvas/use-canvas-generation-retry.ts` |
| C-460 | UU | `web/src/pages/canvas/use-canvas-media-tools.ts` |
| C-461 | UU | `web/src/pages/canvas/use-canvas-node-editor.ts` |
| C-462 | UU | `web/src/pages/canvas/use-canvas-node-operations.ts` |
| C-463 | UU | `web/src/pages/canvas/use-canvas-selection-controller.ts` |
| C-464 | UD | `web/src/pages/canvas/use-canvas-timeline-asset-insert.ts` |
| C-465 | UU | `web/src/pages/canvas/use-canvas-viewport-controller.ts` |
| C-466 | UU | `web/src/pages/create/creation-agent-entry.tsx` |
| C-467 | UD | `web/src/pages/create/creation-inspiration-tunnel.tsx` |
| C-468 | UU | `web/src/pages/create/creation-product.css` |
| C-469 | UU | `web/src/pages/create/creation-workspace-messages.tsx` |
| C-470 | UU | `web/src/pages/create/creation-workspace.tsx` |
| C-471 | UU | `web/src/pages/create/index.tsx` |
| C-472 | UU | `web/src/pages/dev/previs-repro-lab.tsx` |
| C-473 | UU | `web/src/pages/inspirations/inspiration-detail-modal.tsx` |
| C-474 | UU | `web/src/pages/settings/index.tsx` |
| C-475 | DU | `web/src/pages/settings/profile-pane.css` |
| C-476 | DU | `web/src/pages/settings/profile-pane.tsx` |
| C-477 | UU | `web/src/pages/skills/index.tsx` |
| C-478 | UU | `web/src/pages/workbench/image-workbench-page.tsx` |
| C-479 | UU | `web/src/router.tsx` |
| C-480 | UU | `web/src/services/api/agent.ts` |
| C-481 | UU | `web/src/services/api/appearance.ts` |
| C-482 | UU | `web/src/services/api/auth.ts` |
| C-483 | UU | `web/src/services/api/error-codes.ts` |
| C-484 | UU | `web/src/services/api/generation-task.ts` |
| C-485 | UU | `web/src/services/api/login-logs.ts` |
| C-486 | UU | `web/src/services/api/profile.ts` |
| C-487 | UU | `web/src/services/api/resources.ts` |
| C-488 | UU | `web/src/services/api/skill-curation.ts` |
| C-489 | UU | `web/src/services/api/skills.ts` |
| C-490 | UU | `web/src/services/api/task-center.ts` |
| C-491 | UU | `web/src/services/api/user-data.ts` |
| C-492 | UU | `web/src/services/api/verification.ts` |
| C-493 | UU | `web/src/services/api/wallet.ts` |
| C-494 | UU | `web/src/services/creative-agent-controller.ts` |
| C-495 | UU | `web/src/services/inspiration-catalog.ts` |
| C-496 | UU | `web/src/services/resource-blob-cache.ts` |
| C-497 | UU | `web/src/services/skill-defaults.ts` |
| C-498 | UU | `web/src/services/user-data-sync.ts` |
| C-499 | UU | `web/src/stores/canvas/use-canvas-store.ts` |
| C-500 | UU | `web/src/stores/use-appearance-store.ts` |
| C-501 | UU | `web/src/stores/use-inspiration-store.ts` |
| C-502 | AA | `web/src/stores/use-model-catalog-store.ts` |
| C-503 | UU | `web/src/styles/globals.css` |
| C-504 | UU | `web/src/styles/shared/model-picker.css` |
| C-505 | UU | `web/src/styles/workspace-product.css` |
| C-506 | DU | `web/src/welcome-application.tsx` |
| C-507 | UU | `web/test/admin-ui-regressions.test.ts` |
| C-508 | UU | `web/test/agent-chat-node-links.test.tsx` |
| C-509 | UU | `web/test/agent-panel-layout.test.ts` |
| C-510 | UU | `web/test/asset-batch-upload-drop.test.ts` |
| C-511 | UU | `web/test/auth-entry.test.ts` |
| C-512 | UU | `web/test/auth-theme.test.ts` |
| C-513 | UU | `web/test/canvas-image-source.test.ts` |
| C-514 | UU | `web/test/canvas-sync-progress.test.ts` |
| C-515 | UU | `web/test/canvas-workspace-sidebar.test.ts` |
| C-516 | UU | `web/test/channel-model-pricing.test.ts` |
| C-517 | UU | `web/test/create-library-button.test.ts` |
| C-518 | UU | `web/test/director-template-mode-wiring.test.ts` |
| C-519 | UU | `web/test/fixtures/agent-image-approval.harness.tsx` |
| C-520 | UU | `web/test/fixtures/cloud-agent-panel-sync.harness.tsx` |
| C-521 | UU | `web/test/image-parameters.test.tsx` |
| C-522 | UU | `web/test/model-picker-groups.test.ts` |
| C-523 | UU | `web/test/model-picker-style-source.test.ts` |
| C-524 | UU | `web/test/model-pricing.test.ts` |
| C-525 | UD | `web/test/plugin-permission-check.test.ts` |
| C-526 | UU | `web/test/task-media-fallback.test.ts` |
| C-527 | DU | `web/test/welcome-title.test.mjs` |
| C-528 | UU | `web/test/workspace-credit-gift.test.ts` |
| C-529 | UU | `web/test/workspace-route-loading.test.ts` |

