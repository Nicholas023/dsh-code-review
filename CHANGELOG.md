# Changelog

本文件遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [SemVer](https://semver.org/lang/zh-CN/)。

## [0.2.1] - 2026-12-18

**插件 0.2.1：DeepSeek Harness 0.3.0 适配版（官方对照源码与运行基线：`0.3.0-rc.2`）。**

### Changed（宿主与构建）

- **兼容声明**：`engines.dsh` 从 `>=0.2.0-rc.2 <0.3.0` 迁移到 `^0.3.0-rc.2`；0.3.0-rc.2 是适配下限，
  继续覆盖 0.3.x 补丁版，不再接受 0.2.x。本次发布把插件版本从 0.2.0 升至 0.2.1（适配的 DSH 版本为 0.3.0）。
- **Node 运行时**：`engines.node` 对齐宿主的 `^24.22.3 || >=26.13.1`（由 DSH 0.2.3-alpha.1 的安全基线引入），CI
  固定 Node.js 24.22.3。
- **React 19 Client 运行时**：`react` / `react-dom` 升到 `^19.3.1`，`@types/react` `~19.3.2`、`@types/react-dom` `~19.3.0`；
  `react`、`react-dom` 仍是可选 peer，浏览器产物继续把 React 交给宿主共享模块表提供，不内置 React 18 副本。
- **Client 构建依赖显式化**：构建脚本直接使用的 `esbuild` 从传递依赖提升为显式 devDependency（`^0.28.2`），
  并用配套的 React 19 类型重新生成客户端经典脚本 bundle；本插件只用行内样式，无额外 CSS 资源需要 `meta` 描述。
- **Client 启动分类**：移除 `dsh.client.immediately`。0.3.0 的 `immediately` 只供提前供给模块的基础设施包；普通功能插件改走默认 application batch，由 `inject: ['slots']` 等待宿主服务。

### Fixed（0.3.0 破坏面迁移）

- **工具执行上下文（关键）**：DSH 0.3.0 的 `ToolRunContext` 不再有 `exec.session`，Agent 的会话挂在
  `exec.agent.session`。`code_review` 改为从后者读取会话 id 与 `header.cwd`，恢复「省略 `repo_path` 时用会话工作目录兜底」
  以及任务卡 `requestor.sessionId` 的写入；回归测试同时确认旧形状不会被误用。
- **WebServer 认证**：0.2.2-rc.2 起 HTTP 路由默认要求认证。进度、取消、报告三个路由继续采用 `kind: 'exact'`，
  并显式声明 `auth: 'required'`，不会在升级中退化为匿名接口；浏览器端同源 `fetch` 继续携带准入 Cookie。
- **侧栏入口**：0.3.0 的 `sidebar.panellist` 已改为「侧栏拥有行按钮与可见文字，注册项提供图标组件」，
  并传入 `{ size, active }`。原 `() => null` 占位改为直接返回 `<svg>` 的代码审查图标，不再依赖缺失的图标视图；
  `id` 仍同时寻址 `main` 槽，`label` 字符串与 `order` 仍符合新版契约。
- **设置摘要视图（Fixed）**：0.3.0 渲染 `plugins.row.config` 的 `summary` 时不传 `form`，旧实现却从 `form.state.value` 读端点，必然误报「未配置端点」。`summary` 改为不读取配置快照的静态摘要；回归测试以 React 19 SSR 分别覆盖无 `form` 的 `summary` 与 `page` 各状态。
- **客户端兼容类型**：`PluginConfigViewProps` 对齐 0.3.0（只含 `view` 与 `form`，移除已不存在的 `t`），
  `SlotsService.register` 接受不同 props 形状的组件（配置页 `PluginConfigViewProps`、图标 `{ size, active }`），
  并允许 locale-aware 的 `label`。`ConfigFormSnapshot` 的 `status/value/base/user/revision/writable` 改为必有成员；`SettingsPathOp` 改为 `set` 带 `value`、`unset` 不带 `value` 的判别联合。配置表单沿用 `state + mutate` 与 `{ op, path[], value }` 语义，与 0.3.0 实际实现一致。
- **客户端冒烟脚本（Fixed）**：0.1.x 遗留的 `scripts/client-bundle-smoke.mjs` 已重写为检查当前构建产物（`__ModuleLoader__.load`、真实 React 19 渲染、三个真实 slot），并接入 `npm run smoke:client` / `verify` / `release:check`，避免旧契约的假验证。
- **raw ToolDefinition 入参校验（Fixed）**：0.3.0 只对 `defineTool()` 自动做入参校验；本插件以 raw 定义注册，新增 `src/plugin/tool-args.ts` 在三个 `execute` 入口先按声明的 JSON Schema 拒绝非对象根、错型字段、非法 `mode` 枚举与非字符串数组项，并拒绝非对象 `patch` 后再触碰任务簿、`configEditor` 或取消逻辑；调用被判非法时返回规范值 `{ ok: false, text }`，错误预览遇到 BigInt/循环引用也不抛异常。
- **被拒调用零副作用（Fixed）**：从 `submitReview` 拆出纯语义预检 `validateReviewArgs`；`code_review`/`/review` 在转发凭据缓存、写任务卡、拉内核之前先拒绝相对 `repo_path`、缺 commit SHA、模式冲突等错误，被拒调用不落任何凭据或任务状态；测试用可解析的假凭据验证拒绝时缓存为空、受理后才写入。

- **发行包目录结构（Fixed）**：`scripts/release.mjs --pack` 改用 `npm pack` 生成标准 npm/pnpm tarball（顶层 `package/`），不再把 `dist/` 内容直接放在归档根。修复 `pnpm` 从 `file:*.tar.gz` 安装时剥掉 `dist` 层、导致 main 指向的 `dist/plugin/index.js` 不存在并报 `ModuleNotFoundError` 的问题；归档名称仍为 `dsh-code-review-0.2.1.tar.gz`。

### Verification

- 以官方 `deepseek-harness-dsh-v0.3.0-rc.2` 源码核对 Tools、Commands、ConfigEditor、Credentials、WebServer、
  Client Modules/Slots/Sidebar/Plugin Manager/Settings 的实现。
- 用打包的运行中 DSH `0.3.0-rc.2` 在隔离 profile 中实际加载构建产物，观察 `tools/change` 列表注册
  `code_review`、`code_review_status`、`code_review_set_config`；未改动真实用户 profile。
- `npm run verify`：内核与客户端类型检查 + 构建 + `npm run smoke:client` + 全量测试全部通过（46 个测试文件 / 558 个测试）。新增回归覆盖 0.3.0 的 Host 注册/工具上下文、raw 工具入口入参校验与拒绝零副作用、Web 路由认证、配置摘要无 `form`、侧栏图标与客户端真实 bundle 加载。

### Not covered

- 未连接真实模型端点执行一次完整评审（无凭据；模型端到端由既有的本地假端点测试覆盖）；未验证桌面/网页实际视觉样式。
- 配置面板的真实浏览器交互（保存/拒绝并发修改）未在本轮用运行中 GUI 点击验证，仅按 0.3.0 源码契约核对并保留原逻辑测试。

## [0.2.0] - 2026-11-04

**重写版本：自研 Node/TypeScript 审查内核替换 Go/OCR 引擎。**

### Changed（架构）

- **内核自研且进程外**：不再 spawn `codecheck.exe`，改为独立 Node 进程。DSH 会话关闭、插件重载都不影响正在跑的评审；任务卡是唯一共享状态。
- **PTC 执行模式**：模型不逐个调用工具，而是写一段程序在沙箱里执行，工具结果不进上下文。对比多轮工具调用，上下文开销显著下降（本地基准见 `npm run bench`）。
- **主/子 agent 分层**：主 agent 看全局找跨文件问题，子 agent 深挖超阈值单元；派发 = 确定性规则打底 + 主 agent 追加。
- **只读 SDK + 子进程沙箱**：内核只有 read/glob/grep；模型代码在独立子进程运行，硬超时 + 内存上限，路径围栏拒绝逃逸。
- **双报告**：Markdown（人读）+ JSON（机器读），原子写入，同一 run 共用 basename。
- **配置 v2**：分区结构（review/execution/budget/report/sizing），带版本号与迁移链；**写入保留未知字段**，修掉 0.1.x「未知键剔除」的丢配置缺陷。
- **设置描述层**：字段描述（`meta.volatile` + Standard Schema）与页面结构（路径寻址 + 门控）分离，供宿主渲染。

### Removed

- `engine/`（Go，477 文件）与 `bin/codecheck.exe` 整体退役；源码归档于 `archive/0.1.3-go-engine` 标签。
- 旧插件外壳 `src/*.js`（17 个文件）、`client.js`、`std-facet.js`。
- `engine_bin` 配置字段（0.2.0 无外部引擎）；`concurrency` 语义改为「同时运行的评审任务数」。
- 运行时依赖 `@deepseek-ai/schemastery`、`js-yaml`。

### Known gaps（0.2.0 首发未覆盖）

- 设置面板目前只有**数据层**（字段描述 + 页面结构 + 门控），客户端 slots 组件尚未接入。
- 任务取消在领域层有状态字段，但没有工具入口暴露给用户。
- 真实端点的 token 基准需要人工配置 `BENCH_*` 环境变量后运行。

## [0.1.3] - 2026-10-21

### Fixed（issue #9–#24 汇集，含 4 路方案整合 #29）

- **评审超时口径（#9）**：`--timeout` 透传引擎、工具描述改准确；`timeoutMinutes` 亚分钟值按 1 分钟计、非有限值不加 `--timeout`
- **commit 模式 SHA 校验 fail-closed（#10）**：缺 SHA / 纯空白 SHA 均明确报错，杜绝静默降级 fail-open
- **敏感文件正则误报（#11）**：key.js / cert.js / pem.js 不再被误判——凭据扩展名必须独立成段（路径段内嵌不命中）
- **README unit 自检数量修正（#12）**：28 → 60
- **`.dsh` 硬编码迁移（#13）**：homedir()/.dsh 优先读取 DSH_HOME 环境变量（resolveDshRoot 统一）
- **js-yaml 加载静默失败（#21）**：评审模型解析失败输出**真实错误原因**（含依赖损坏提示），`return null` 契约不变、降级链零影响
- **e2e 无 key 环境误报（#22）**：key 缺失短路跳过引擎调用（skipped 独立计数，不计失败，末尾文案区分）；敏感断言提出嵌套 **防假绿**——报告缺失时逐条显式 FAIL 归因
- **权限声明与实现逐字一致（#23）**：report_dir 写入前校验（绝对路径 + **必须位于用户 home 下** + realpath 防符号链接逃逸）、engine_bin 校验（绝对路径 + 文件存在 + **非符号链接** + **非 setuid/setgid 位**）；被拒字段**字段级剔除**、拒绝原因回显，声明承诺（dsh-plugin.json）与码级校验同步实现——修复 sol-a/sol-b 历史「声明了未实现」假承诺
- **敏感名单收窄（#24）**：token/secret 独立词段词边界（`tokenizer.js` 等业务命名不再误点名）、凭据扩展名锚定、markdown 清洗补 `~#&`、正则重叠归一

### Changed

- **四路方案取舍整合**：issue #21–#24 由 4 路独立分治（PR #25–#28）分别修复，lead 实测比对（diff + worktree 源码核验）取各路精华整合为 PR #29 合并；4 路方案 PR 关闭存档可回溯

### Notes

- 发布后插件评审发现的 7 条 backlog（#30–#36，含 report_dir home 前缀守卫等）不影响正常使用，暂缓修复，记录在案
## [0.1.2] - 2026-10-18

### 引擎 fork 治理（#2–#7 合并）

- **死重清理（#3 PR-A）**：删除上游发布/社区死重设施（`examples/*_ci/`、`install.*`、`scripts/publish/*`、`scripts/github-actions/*`、`npm/*/package.json`、`internal/llm/gen/**`、`scripts/{install,update,version,platform}.js` 等 70 文件，净删约 2.9 万行）与指向已删目录的失效引用；`engine/AGENTS.md` 收敛为一句「沿用上游开发约定」
- **固定规则数据化（#2 PR-D）**：三条固定评审规则正文自 Go 常量迁至 `engine/internal/config/rules/rule_docs/fork_mandatory.md`（数据驱动，与同目录 54 个规则文档同构，`//go:embed` 读入）；项目规则 `.opencodereview/rule.json` 上移仓库根
- **fork 身份与版本可辨识（#4 PR-C）**：`codecheck --version` 输出 `<插件版本>+fork.<N> (g<sha>)`；构建单一真源 `engine/scripts/build-fork.sh`；新增 `engine/NOTICE`（Apache-2.0 §4 上游归属）与 `engine/FORK_NOTES.md`；`--version` 归属行保留
- **命令名收敛（#5 PR-B）**：用户可见文案 `ocr`→`codecheck`（135 处分类处置：改 101 / 契约保留 13 / 注释 19）；命令名唯一真源（`internal/buildinfo.CommandName`）+ 防漂移护栏测试
- **SPDX 双持有人合规（#6 PR-E）**：插件根 32 个 js/mjs 文件补 SPDX 头；`verify-license.sh`/`add-license.sh` 按路径分发持有人（engine/ → 上游 alibaba，插件根 → dsh-code-review contributors）
- **集成收尾（#7 PR-F）**：`engine/Makefile` 对齐 `build-fork.sh`（二进制名 `codecheck`、版本真源直读根 `package.json`、去 `/extensions/` 过期过滤器）；`root.go` 帮助文案 fork 身份化（保留 Apache-2.0 归属）；`verify-english-only.go` 豁免表清 4 条死条目；`.gitignore` 死条目清理；`engine/imgs/**` 孤儿图片（12 个，约 2.6 MB）整目录删除；CI 新增引擎 `go test -short` + `go build` 门禁；根 `README.md` 增加 `engine/FORK_NOTES.md` 指针

## [0.1.1] - 2026-10-18

### DSH 0.2.1 适配

面向 DeepSeek Harness **0.2.1**（npm `next` 线，如 `0.2.1-rc.2`；本插件原基线为 0.2.0）的适配。
0.2.1 在插件 API 面基本稳定，差异集中在数据语义与命令服务；本次逐条对齐，并修掉两个从未生效的历史接点。

- **兼容声明**：`package.json` 增补 `engines.dsh: ">=0.2.0-rc.2 <0.3.0"` —— 0.2.1 起插件版本兼容性
  以 `engines.dsh` 优先判定（`docs/upgrade-guide/v0.2.1-alpha.3/plugin-engines-dsh`），显式声明支持的
  宿主区间（含 0.2.0-rc.2 ~ 0.2.1 各 prerelease）。
- **斜杠命令接入 0.2.x 命令 API（Fixed）**：`/review`、`/review-status` 改走**复数 `commands` 服务**
  `ctx.commands.register({ name, description, input, handler })`；此前用**单数 `command` 服务** +
  链式 `.command().option().argument().action()`，该服务在 0.2.x 任一版本都不存在 →
  `ctx.inject(['command'], …)` 永不就绪、命令**从未注册成功**。命令名之后的原文改由命令自解析
  （`parseReviewInput`），发起会话与工作目录取自 `invocation.agent.session`（`session.id` /
  `session.header.cwd`），不再依赖已不存在的 `argv.session`。
- **设置卡片可写判定（Fixed）**：客户端 `ConfigFormSnapshot` 在 0.2.1 移除了 `mode` 字段
  （0.2.0 为 `'host' | 'memory'`）——快照形状校验与可写判定不再依赖 `mode`，否则快照被误判为坏形状、
  卡片永久只读（并连带使面板内的并发开关失效）。
- **凭据优先级对齐 0.2.1（Changed）**：评审 key 解析改为**存储凭据优先于导出环境变量**
  （此前 env 优先），对齐 DSH 0.2.1 的 stored-credentials-precedence
  （`docs/upgrade-guide/v0.2.1-alpha.2/stored-credentials-precedence`）；文件里存在非空值即采用，
  否则回退同名环境变量（覆盖 headless profile 无凭据存储、只用启动环境 / `.env` 的情形）。
- **评审模型取值口（Fixed）**：会话当前模型的读取改经 `ctx.get('agentDefaultModel')`
  （未在静态 `inject` 内的可选服务直接属性访问会落空 / 抛错），恢复「默认沿用会话模型」透传。
- **模型目录读法（Fixed）**：deepseek-account 路由 0.2.1 起不再接受 `models` 目录字段（模型改由账号
  端点列出、单模型调整迁 `modelOverrides`）——模型候选解析改为「数组 `models` 优先，缺失时回退
  `modelOverrides` 键集」，避免读到空目录。
- **自检增强**：Cordis 入口冒烟新增「/review 与 /review-status 已注册」断言；客户端冒烟的快照垫片
  去掉 `mode`，与 0.2.1 快照形状对齐。

## [0.1.0] - 2026-10-17

首个公开版本：Cordis 原生代码审查插件，把评审引擎 `codecheck`（open-code-review 的 fork 改造，Apache-2.0）
接入 DeepSeek Harness（DSH）——对仓库 diff / 全量扫描执行安全与脱敏、找 bug、冗余与任务无关代码
三个固定视角的评审，会话内返回问题清单并落一份报告文件留档。

### Added

- 双入口：原生工具 `code_review`（会话自然语言自动触发，日常主力）与斜杠命令 `/review`（手动精确传参：分支 / 提交 / 目录 / 重点）。
- 两种评审：`review`（工作区未提交 / 分支对比 / 指定提交）与 `scan`（整仓全量扫描）。
- 三个固定评审视角（引擎内置默认规则，零配置也生效）：① 安全审核——脱敏（硬编码密钥 / 口令 / PII / 内部信息）+ 安全漏洞；② 找 bug；③ 冗余与任务无关代码（scope creep / 死代码）。
- 评审模型：默认沿用会话模型（DSH 官方 `deepseek-flash` / DeepSeek-V41-Flash）；可另选异构模型（写码与审查不同模型，「错」不一起错），选项动态读取 DSH 模型配置体系（含 `thinkingFormat`），不硬编码。
- 后台评审任务：serve 按需拉起、单例多会话共享，任务簿走目录协议（`~/.dsh/dsh-code-review/tasks/<id>.json`，免端口、断线不丢）——不阻塞会话前台、慢模型不超时；`code_review_status` 查状态取结果，完成后推送回发起会话。
- GUI 可见性：插件页任务卡实时刷新（`/api/code-review/tasks`、`/api/code-review/events` 数据路由 + SSE）。
- 敏感文件点名：敏感 / 凭据类路径内容不送审（引擎内置排除），插件层自检待提交清单并逐文件点名列入报告，提示人工确认是否该提交——不许静默。
- 结果双给：会话内完整问题清单（文件 + 行号 + 类型 + 严重度 + 建议）+ 报告文件按日期 / 仓库存档（`<报告目录>/<YYYY-MM-DD>/<仓库名>-<时间戳>.md`），作为「发 GitHub 前已审过」的凭证。
- 并发评审开关与并发广度（范围 1–32，默认 8；开关默认关 = 单线顺序审查）——开启后并行审查提速、token 消耗增加，成本控制权在用户侧；设置面板保存经 `POST /api/code-review/config` 直落运行真源。
- 配置通道：运行真源为插件自有配置文件 `~/.dsh/dsh-code-review/plugin-config.json`，经 `code_review_set_config` 工具读写（写入即生效，无需重启）。
- 首次启用引导（确认评审模型沿用 / 报告目录等，见 `first_run`）。
- 仓库基础文件：README、LICENSE（Apache-2.0）、NOTICE（上游归属）、CONTRIBUTING、SECURITY、PR 模板、package-lock.json 锁依赖。
- GitHub Actions CI 门禁：JS `node --check` + 引擎 `gofmt`/`go vet`、冒烟矩阵、敏感扫描三组（ubuntu / windows 双平台矩阵）。

### Changed

- 评审通道红线：移除官方付费 API 兜底——会话模型拿不到 / 路由表为空 / 目标模型不存在时，回退用户配置路由表首或明确报错并提示配置，绝不静默发起外部调用产生未知账单。
- 评审超时语义：取消任务级严格超时（进程级兜底放宽至 6 小时，仅防引擎死循环占死 serve）；引擎侧 LLM 单请求超时独立（默认 600s，防端点悬挂）。
- 引擎参数组装恒带 `--concurrency`：关闭并发 = `1`（单线，行为确定，不随引擎默认并发漂移）、开启 = 用户广度（1..32 钳制）；报告正文含「并发: 单线 / N 路并行」注记，留档可复现当次怎么跑的。
- 引擎 fork 改造：全局改名 `ocr` → `codecheck`、内置三条固定评审规则、Windows 子进程隐藏窗口（`internal/sysproc`，全部运行期 exec 接点）、跨平台进程树终止、敏感内容排除、R1–R8 评审整改。
- 发布净化：内部开发文档移出公开仓库，仅保留最简可发布文件集；清除已入库的本机绝对路径；全仓零敏感重扫通过。

### Fixed

- 状态单查把 `lines` 声明为 `const` 却在分支里 `+=`，抛 `Assignment to constant variable`。
- `result-text` 的 `elapsedSec` 非有限值回退 0，避免渲染 `NaN`。
- 评审链路边界整改：并发配置传递、`--exclude` 单值语义、readBody 分片计数上限等（R8 剩余条目 / R9 评审）。

[Unreleased]: https://github.com/Nicholas023/dsh-code-review/compare/v0.1.3...HEAD
[0.1.3]: https://github.com/Nicholas023/dsh-code-review/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/Nicholas023/dsh-code-review/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/Nicholas023/dsh-code-review/releases/tag/v0.1.1
[0.1.0]: https://github.com/Nicholas023/dsh-code-review/releases/tag/v0.1.0
