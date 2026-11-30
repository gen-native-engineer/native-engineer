# DSH Plan — Native Engineer 产研测运能力建设规划

> **状态：** 设计与建设计划（V1.0）  
> **所属项目：** [native-engineer](https://github.com/gen-native-engineer/native-engineer)  
> **目标：** 基于 DeepSeek Harness（DSH）建设四个可安装、可复用、可评测的工程角色插件，并支持 Codex 插件或适配器。  
> **实践项目：** [inventory-core](https://github.com/gen-native-engineer/inventory-core)、[inventory-simulation](https://github.com/gen-native-engineer/inventory-simulation)

## 1. 建设目标与范围

Native Engineer 的研发侧不重新实现通用 Agent Harness，而是在 DSH 的基础上沉淀软件工程知识、角色技能、工具和研发流程，使工程师能够借助 AI 完成从需求探索到发布运营的完整生命周期。

本计划仅覆盖四个软件工程角色：产品经理、研发工程师、测试工程师、运维工程师。采销、库管、门店店长等 Python LangChain 业务角色不属于本文建设范围。两类角色可以共享业务知识和受控 MCP 工具。

| 角色插件 | 核心责任 | 主要交付物 |
| --- | --- | --- |
| `product-manager` | 定义正确的问题与产品 | 需求分析、PRD、原型、验收标准 |
| `developer` | 实现可靠的技术方案 | 技术方案、代码、迁移脚本、PR |
| `qa-engineer` | 独立验证需求与质量 | 测试分析、用例、自动化代码、测试报告 |
| `devops-engineer` | 可靠交付与持续运营 | 部署方案、发布记录、监控、故障复盘 |

### 1.1 工程原则

- **Skill 优先，插件负责组织能力。** 能通过文档、模板、脚本和现有工具解决的问题，不重复开发运行时。
- **角色边界明确。** 研发自测不能代替独立 QA 验证；AI 的自评不能代替真实执行证据。
- **业务规则以需求和已确认知识为依据。** 不将现有代码行为自动视为正确需求。
- **以交付物衔接角色。** 每次交接记录版本、输入、产出、未决问题及验收标准。
- **权限最小化。** 密钥、生产数据、发布权限与个人开发环境隔离；未经授权不得连接或修改真实测试库、生产库。
- **通用能力与项目知识分离。** 四个插件不能依赖 inventory 项目特有的表名、目录、技术栈或业务规则才能运行。

## 2. 总体架构

```mermaid
flowchart TB
    H[Human Engineer] --> DSH[DSH Runtime]
    subgraph R[四个角色插件]
        PM[Product Manager]
        DEV[Developer]
        QA[QA Engineer]
        OPS[DevOps Engineer]
    end
    DSH --> R
    R --> S[Role Skills / Shared Skills]
    R --> W[Workflow / Handoff / Quality Gates]
    S --> K[Knowledge Base]
    S --> T[Native Tools / MCP]
    W --> E[Evaluation / Trace / Artifacts]
    DSH --> C[Codex Adapter / Plugin Compatibility]
    C --> T
    T --> G[Git / Terminal / Browser / CI / Logs]
    G --> I[inventory-core]
    G --> J[inventory-simulation]
```

### 2.1 能力层级

| 层级 | 定位 | 建设内容 |
| --- | --- | --- |
| Harness | 通用执行环境 | 复用 DSH 的 Agent、会话、工具调用与扩展能力 |
| Role Plugin | 角色入口与能力注册 | 角色配置、Skill 发现、工作流入口、权限策略、项目绑定 |
| Skill | 可复用的岗位 SOP | 触发条件、执行步骤、输入输出、检查项、模板、示例 |
| Knowledge | 可检索的事实与经验 | 业务文档、架构、需求、规则、历史缺陷与规范 |
| Tool / MCP | 执行或查询能力 | Git、代码搜索、终端、浏览器、API、日志、CI 等 |
| Workflow | 跨角色协作 | 状态流转、交付物引用、阻塞处理、人工门禁 |
| Evaluation | 持续评测 | 固定任务、断言、执行证据、权限测试、模型回归 |

## 3. 四个角色 Skill 建设清单

优先级：**P0** = 首条端到端研发闭环必需；**P1** = 第二阶段增强；**P2** = 高级能力。全部为待建设项，不代表已实现。

每张表中的 Skill ID 同时作为建议目录名；实际名称可按 DSH/Codex 的命名限制适配。

### 3.1 产品经理插件 — `product-manager`

**目标：** 将模糊业务问题转化为可开发、可测试、有明确价值的产品需求。

| 状态 | 优先级 | Skill ID | 能力与执行内容 | 标准产出 |
| --- | --- | --- | --- | --- |
| ☐ | P0 | `requirement-discovery` | 探索业务目标、用户角色、现状、痛点、变更范围；通过知识库、服务端及前端走查识别信息缺口；区分事实、假设与待确认项 | `requirement-discovery.md` |
| ☐ | P0 | `business-analysis` | 梳理业务流程、对象关系、状态流转、规则、异常与上下游影响 | `business-analysis.md` |
| ☐ | P0 | `prd-design` | 定义目标、范围、非目标、功能需求、业务规则、交互要求、边界及非功能需求 | `PRD.md` |
| ☐ | P0 | `acceptance-criteria` | 将每条需求拆成有唯一 ID、可执行、可观察的验收标准，覆盖正常及异常路径 | `acceptance-criteria.md` |
| ☐ | P0 | `requirement-review` | 组织需求评审，检查歧义、矛盾、缺失场景、可行性和可测性；输出是否具备研发条件 | `requirement-review.md` |
| ☐ | P1 | `prototype-design` | 生成低/中保真 HTML 原型、页面结构、核心操作、加载/空/错误状态；必要时通过浏览器验证 | `prototype.html` + 页面说明 |
| ☐ | P1 | `user-journey` | 分析用户任务、关键路径、交互流程、角色权限与操作成本 | `user-journey.md` |
| ☐ | P1 | `requirement-change` | 对比需求版本、分析影响范围、更新验收标准、记录变更与评审结果 | `change-impact.md` |
| ☐ | P1 | `product-backlog` | 拆分 Epic / Story、排序优先级、定义 MVP 与迭代范围 | `backlog.md` |
| ☐ | P2 | `product-analysis` | 根据真实反馈和经营指标分析需求价值、发现改进机会、设计对照实验 | `product-analysis.md` |

**重点 Skill：`requirement-discovery`**

- 输入：原始需求、业务知识、项目范围、已有页面或代码（可选）。
- 步骤：明确目标 → 梳理现状 → 确认变更点 → 区分服务端/前端影响 → 补齐异常与边界 → 列出待确认问题。
- 验收：业务目标、用户、影响范围、需求规则、非目标明确；所有关键歧义已确认或标记阻塞；不编造不存在的接口和业务规则。

**插件专属能力：** 需求工作台、需求 ID 与版本管理、PRD/原型模板、验收标准映射、需求评审入口、变更影响提示；原型文件可预览。V1 可先用命令入口 + Markdown 交付物，Web 面板后置。

### 3.2 研发工程师插件 — `developer`

**目标：** 基于已确认需求完成架构设计、编码、自测和可审查的代码交付。

| 状态 | 优先级 | Skill ID | 能力与执行内容 | 标准产出 |
| --- | --- | --- | --- | --- |
| ☐ | P0 | `codebase-exploration` | 分析目录、依赖、调用链、数据流、运行方式、已有测试；定位变更入口 | `codebase-analysis.md` |
| ☐ | P0 | `technical-design` | 设计模块、接口、数据模型、算法、异常、兼容性、灰度与回滚方案；比较可选方案 | `technical-design.md` |
| ☐ | P0 | `implementation-plan` | 拆分任务、明确修改文件与依赖、定义每个任务的验收方式 | `implementation-plan.md` |
| ☐ | P0 | `feature-implementation` | 在独立分支或 worktree 中按任务实现功能；保持变更范围、处理错误、同步文档 | 代码 Diff + 实现记录 |
| ☐ | P0 | `unit-test` | 为核心业务逻辑补充单元测试、边界测试和必要的 Mock；运行构建与测试 | 单测代码 + 执行结果 |
| ☐ | P0 | `code-review` | 检查正确性、可维护性、兼容性、安全、性能、并发、异常和测试覆盖；按严重程度输出证据 | `code-review.md` |
| ☐ | P0 | `bug-fix` | 复现缺陷、定位根因、设计最小修复、增加回归用例并验证 | 修复 Diff + 根因及回归证据 |
| ☐ | P0 | `pull-request` | 整理需求引用、提交摘要、测试证据、风险与回滚说明，生成 PR 草稿或经授权提交 | `PR.md` / PR |
| ☐ | P1 | `api-design` | 设计 OpenAPI、字段约束、错误码、分页、幂等与兼容契约 | `openapi.yaml` |
| ☐ | P1 | `database-design` | 设计数据模型、索引、约束、事务边界、迁移与数据校验 | ER 图 + Migration |
| ☐ | P1 | `refactoring` | 识别技术债务，基于现有测试保护行为，实施小步重构 | 重构方案 + Diff + 回归证据 |
| ☐ | P1 | `performance-optimization` | 建立性能基线，定位瓶颈，实施优化并进行前后对照 | `performance-report.md` |
| ☐ | P2 | `architecture-evolution` | 评估单体拆分、SQLite 到 MySQL、TS 到 Java、ES/Kafka 引入等方案及迁移成本 | ADR + 演进方案 |

**重点 Skill：`technical-design`**

- 输入：已确认 PRD、验收标准、现有代码和架构知识。
- 步骤：分析现状 → 明确模块职责与变更点 → 设计接口与数据结构 → 描述规则与状态机 → 处理异常、事务和兼容性 → 确定验证方案。
- 验收：每个需求 ID 有技术落点；关键业务规则可单独验证；接口、数据变更、异常、灰度/回滚和影响范围可审查。

**插件专属能力：** 绑定 Git workspace、代码检索、开发任务管理、Codex 执行适配、Diff 查看、构建/单测证据采集、PR 草稿及人工审批。默认禁止直接提交到受保护分支。

### 3.3 测试工程师插件 — `qa-engineer`

**目标：** 独立验证业务正确性、接口契约、数据一致性、系统稳定性和发布风险。

| 状态 | 优先级 | Skill ID | 能力与执行内容 | 标准产出 |
| --- | --- | --- | --- | --- |
| ☐ | P0 | `test-analysis` | 结合 PRD、技术方案、代码和数据流，分析模块影响、业务规则、风险、测试范围及测试层级 | `test-analysis.md` |
| ☐ | P0 | `test-case-design` | 使用等价类、边界值、判定表、状态迁移、场景组合；关联需求 ID 和预期结果 | `test-cases.md` / JSON |
| ☐ | P0 | `test-data-design` | 构造最小、边界、异常、历史及随机测试数据；可复现且隔离；明确数据来源和清理方式 | fixtures + 数据方案 |
| ☐ | P0 | `module-test` | 验证单模块输入、输出、业务规则、中间结果及上下游契约；隔离外部依赖 | 模块测试代码 + 报告 |
| ☐ | P0 | `api-test` | 校验 API 参数、响应、状态、权限、幂等、异常、并发与数据变化 | API 自动化代码 + 报告 |
| ☐ | P0 | `data-validation` | 校验数据流、字段映射、聚合、库存守恒、数据库持久化及跨系统一致性；生成只读查询 | 数据校验脚本 / SQL + 证据 |
| ☐ | P0 | `e2e-test` | 验证跨模块和跨系统完整业务链路、任务执行、最终数据及异常恢复 | E2E 自动化 + 执行结果 |
| ☐ | P0 | `defect-analysis` | 复现、收集日志/请求/数据证据、定位问题层级、区分已证实与待证实根因 | `defect.md` |
| ☐ | P0 | `regression-test` | 基于变更影响选择回归范围，验证历史缺陷、核心业务不变量、接口兼容性 | `regression-report.md` |
| ☐ | P0 | `test-report` | 汇总覆盖、通过/失败/跳过、缺陷、残余风险和发布建议；未执行不得标通过 | `test-report.md` |
| ☐ | P1 | `ui-test` | 使用 Playwright 验证页面交互、权限、加载、空状态、错误状态和关键流程 | UI 自动化 + 截图/Trace |
| ☐ | P1 | `engine-test` | 设计独立计算预期、分阶段中间值、规则边界、分摊及新旧引擎对比 | 引擎用例 + 差异报告 |
| ☐ | P1 | `configuration-review` | 对比新旧配置、检查环境、灰度范围、规则 ID、开关依赖与回滚配置 | `configuration-review.md` |
| ☐ | P1 | `performance-test` | 设计吞吐、响应、并发、稳定性场景，建立性能基线与阈值 | 压测脚本 + 报告 |
| ☐ | P1 | `agent-evaluation` | 构造 Golden Dataset，验证工具调用、证据、任务结果、权限及成本；进行模型版本回归 | Eval 数据集 + 评测报告 |
| ☐ | P2 | `security-test` | 验证访问控制、输入校验、越权、敏感信息保护与依赖风险（授权测试环境） | `security-report.md` |
| ☐ | P2 | `online-quality-analysis` | 基于脱敏或获授权的日志、订单、指标排查异常，区分数据/规则/代码/配置/环境问题 | `incident-analysis.md` |

**重点 Skill：`test-analysis`**

- 输入：PRD、验收标准、技术方案、代码变更、业务规则及历史缺陷。
- 输出维度：需求 → 变更点 → 影响模块 → 输入/处理/输出数据流 → 风险 → 测试点 → 测试层级 → 测试数据 → 预期 → 验证证据。
- 分层策略：单元测试验证纯函数与规则；模块测试验证单模块契约；全链路测试验证任务执行、跨系统交互及持久化结果。
- 验收：每条需求的核心验收标准均有测试点或明确豁免；预期结果不能仅复制被测代码计算逻辑；阻塞数据和环境问题必须记录。

**库存业务项目的专属测试资产（放在项目知识/案例中，不硬编码进通用 Skill）：**

| 领域 | 验证重点 |
| --- | --- |
| 数据准备 | 商品、仓库、供应商、规则匹配、缺失和重复数据 |
| 订货与补货引擎 | 预测、在途、安全库存、起订量、分摊、取整、建议量 |
| API 与单据 | 订单状态、幂等、重复收货、出入库事务、异常回滚 |
| 库存数据 | 流水与余额一致、库存非负、跨 world_id 隔离 |
| 游戏模拟器 | 时间调度、固定随机种子、事件叠加、断点恢复 |
| 后续企业级架构 | DMS 清洗、data-api、Spark 引擎、Hive/ES 持久化、HTTP/Dubbo、Kafka 与前端链路（按实际引入启用） |

**插件专属能力：** 需求-用例-执行-缺陷追踪矩阵、测试资产目录、测试运行器适配、报告解析、失败用例复现、测试证据查看、发布质量门禁。数据库工具默认只读且仅限明确授权的隔离环境；不默认直连真实测试 MySQL。

### 3.4 运维工程师插件 — `devops-engineer`

**目标：** 保证软件能够可重复构建、可控发布、可观测运行、可恢复故障。

| 状态 | 优先级 | Skill ID | 能力与执行内容 | 标准产出 |
| --- | --- | --- | --- | --- |
| ☐ | P0 | `environment-setup` | 检查运行环境、依赖、端口、配置、密钥引用及健康检查，生成可重复初始化方案 | `environment.md` / 初始化脚本 |
| ☐ | P0 | `ci-cd-design` | 设计 lint、构建、单测、集成测试、质量门禁及制品流水线 | GitHub Actions 配置 + 说明 |
| ☐ | P0 | `deployment-design` | 设计 Docker / Compose、服务依赖、配置注入、数据卷与健康检查 | `deployment.md` + 部署配置 |
| ☐ | P0 | `release-management` | 检查版本、制品、变更、测试结论、数据库迁移、配置、发布及回滚条件 | `release-checklist.md` + 记录 |
| ☐ | P0 | `smoke-test` | 在部署环境验证健康检查、核心 API、关键业务链路和版本信息 | `smoke-report.md` |
| ☐ | P0 | `rollback-recovery` | 验证回滚预案、制品版本、数据迁移兼容性、备份恢复条件；授权后执行 | `rollback-plan.md` + 结果 |
| ☐ | P1 | `log-analysis` | 根据时间、服务、订单、trace_id 等关联日志，提取错误链与证据 | `log-analysis.md` |
| ☐ | P1 | `observability` | 定义日志、指标、Trace、告警阈值及仪表盘；验证可观测性覆盖 | `observability.md` |
| ☐ | P1 | `incident-response` | 按故障分级、影响判断、止损建议、根因定位、恢复验证组织应急处置 | `incident-report.md` |
| ☐ | P1 | `backup-restore` | 设计并演练 SQLite 一致性备份、恢复、数据校验及 RPO/RTO | 备份脚本 + 演练报告 |
| ☐ | P1 | `postmortem` | 梳理故障时间线、根因、改进项、责任人及验证措施 | `postmortem.md` |
| ☐ | P2 | `capacity-planning` | 根据资源、并发、数据量和延迟趋势评估容量与扩容成本 | `capacity-plan.md` |

**重点 Skill：`release-management`**

- 输入：版本/commit、PR、测试报告、构建制品、环境、迁移计划和回滚方案。
- 步骤：检查质量门禁 → 核对目标环境与版本 → 预演迁移及回滚 → 申请发布审批 → 执行发布 → 冒烟验证 → 记录结果。
- 验收：发布版本可追踪；关键检查真实执行；异常能够停止后续步骤并进入回滚或人工处置；未授权不得部署。

**插件专属能力：** 环境配置管理、构建/发布任务入口、CI 状态查询、服务健康状态、日志与 Trace 查询、审批及部署审计、回滚入口。V1 优先支持个人 Docker Compose 环境，不接入真实生产环境。

## 4. 插件需要实现哪些公共能力

角色插件不是四套独立的 Harness。建议先建立一个 `native-engineer-common` 公共能力模块，由角色插件复用；公共模块是否独立打包为 DSH bundle，由 M0 验证决定。

| 编号 | 能力 | 优先级 | 建设内容 / 验收标准 |
| --- | --- | --- | --- |
| PL-01 | 插件生命周期 | P0 | 安装、启用、禁用、卸载、版本兼容校验；卸载不破坏项目数据；失败给出明确原因 |
| PL-02 | 角色配置与切换 | P0 | 加载角色职责、默认 Skill、工具权限和项目上下文；切换时避免权限/上下文串用 |
| PL-03 | Skill 注册与发现 | P0 | 发现 `SKILL.md`、校验元数据、注册/检索、按任务加载；同名冲突和版本可追踪 |
| PL-04 | 项目工作空间 | P0 | 绑定仓库路径、项目配置、分支/commit、运行命令；限制文件访问范围 |
| PL-05 | 知识库检索 | P0 | Markdown + INDEX + Search Skill；返回文件路径、版本及证据片段；未命中明确说明 |
| PL-06 | 工具和 MCP | P0 | 复用 DSH 原生工具，按角色启用 MCP，检查连通性、参数、超时与错误；不重复封装已有能力 |
| PL-07 | Codex 兼容与执行适配 | P0 验证 / P1 完善 | 复用兼容 Skill，按需导入 MCP 配置；验证 Codex 子任务执行、取消、Diff、日志、退出码与审批 |
| PL-08 | 交付物与任务追踪 | P0 | 统一任务 ID、需求版本、产出物目录、状态和交接信息；可定位上游输入与下游使用者 |
| PL-09 | 权限与人工审批 | P0 | 角色 + 项目 + 环境 + 工具权限；高风险操作审批，执行端强制校验；审计可追溯 |
| PL-10 | 执行轨迹和证据 | P0 | 记录工具调用、状态、耗时、结果、文件 Diff 和测试报告引用；密钥脱敏 |
| PL-11 | 工作流编排 | P0 手动 / P1 自动 | 角色交接、前置检查、质量门禁、失败退回、暂停恢复；V1 允许人工串联 |
| PL-12 | Agent 评测 | P0 基础 / P1 扩展 | 固定任务、确定性断言、人工评分、结果对比；保存 Skill/模型/运行时版本 |
| PL-13 | Web 工作台 | P1 | 角色入口、任务看板、交付物预览、工具状态、审批与 Trace 查看；复用 DSH UI 扩展点 |
| PL-14 | Skill 与知识治理 | P1 | 变更 Review、版本管理、废弃标记、质量回归与发布记录 |
| PL-15 | 多仓协作与恢复 | P2 | 跨项目任务、并行 worktree、锁与冲突处理、断点恢复；防止重复有副作用的操作 |

### 4.1 Codex 支持的三层目标

1. **资产兼容：** 同一份通用 Skill 和模板尽量在 DSH、Codex 中使用，适配各自入口；避免维护两份业务规则。MCP 的配置格式、环境变量引用、权限需独立转换并验证。
2. **插件兼容：** 识别 Codex 插件包含的 Skills、MCP、指令等组件，输出兼容性清单。无法映射的 hooks、UI 或运行时扩展明确标记不支持，不宣称原生全兼容。
3. **执行集成：** 研发角色可通过受控适配器委托 Codex 执行开发任务，传递工作区、输入和允许的操作范围，接收可审查的代码与结果。具体使用 CLI、App Server 或其他稳定接口，M0 实测后决定。

**安全约束：** 外部插件来源及版本必须可追溯；安装、导入配置或执行插件代码前确认权限；禁止以关闭沙箱、自动批准全部命令作为兼容方案。

### 4.2 权限矩阵（建议默认值）

| 操作 | 产品 | 研发 | 测试 | 运维 |
| --- | --- | --- | --- | --- |
| 读取项目代码与文档 | 允许 | 允许 | 允许 | 允许 |
| 写需求与产品原型 | 允许 | 建议/评审 | 建议/评审 | 建议/评审 |
| 修改业务代码 | 默认禁止 | 隔离分支 | 默认禁止 | 默认禁止 |
| 修改测试代码 | 默认禁止 | 单测范围 | 隔离测试分支 | 冒烟/运维脚本范围 |
| 本地构建和测试 | 按需 | 允许 | 允许 | 允许 |
| 访问真实数据库 | 默认禁止 | 默认禁止 | 默认禁止 | 默认禁止 |
| 查询隔离环境日志 | 按需 | 允许 | 允许 | 允许 |
| Git push / 创建 PR | 授权 | 授权 | 授权 | 授权 |
| 合并受保护分支 | 人工/独立策略 | 人工/独立策略 | 人工/独立策略 | 人工/独立策略 |
| 发布、回滚、数据迁移 | 禁止 | 默认禁止 | 默认禁止 | 明确审批后允许 |

上表是项目侧建议策略，不代表 DSH 已提供对应细粒度权限 API。若底层工具无法强制执行某项限制，必须通过独立进程、隔离工作区或受控工具代理实现，否则禁用该工具。

## 5. 公共 Skills 与知识库

角色可直接复用以下公共 Skill，无需重复编写。

| 优先级 | Skill ID | 功能 |
| --- | --- | --- |
| P0 | `project-context` | 读取项目索引、架构、运行方式、代码规范、当前分支与任务范围 |
| P0 | `knowledge-search` | 按关键词、路径、索引检索 Markdown；返回来源与上下文 |
| P0 | `artifact-management` | 创建规范交付物、版本、元数据、引用与交接摘要 |
| P0 | `git-workspace` | 查询仓库、分支、Diff；建立隔离工作区，避免覆盖用户修改 |
| P0 | `task-handoff` | 生成交接包，检查输入/输出与未决事项 |
| P0 | `evidence-verification` | 核验真实执行结果、证据、失败和未验证项；不把计划视为执行完成 |
| P1 | `knowledge-maintenance` | 沉淀已确认知识、归档历史版本、标注冲突和来源 |
| P1 | `technical-blog` | 将架构决策、迁移过程、实验数据和复盘转化为技术博客 |

```text
knowledge/
├── INDEX.md
├── common/            # 软件工程术语、通用流程
├── engineering/       # 研发、测试、运维规范
├── projects/
│   ├── inventory-core/
│   │   ├── INDEX.md
│   │   ├── business/  # 库存、商品、供应链、订补货规则
│   │   ├── architecture/
│   │   ├── api/
│   │   └── incidents/
│   └── inventory-simulation/
│       ├── INDEX.md
│       ├── world/
│       ├── simulation/
│       └── architecture/
└── templates/
```

第一版采用文件知识库 + 索引 + 搜索，不强制引入向量数据库。需求、技术方案、测试资产和代码应在对应项目或任务目录中保持唯一来源，知识库仅建立索引或沉淀通用经验，避免多份文档不同步。只有检索质量或规模达到实际瓶颈才升级全文/语义混合检索。

## 6. MCP / 工具建设计划

优先复用现有 DSH 工具和成熟 MCP；MCP 只是能力接口，不承载角色决策和业务规则。

| 工具域 | 优先级 | 主要能力 | 使用角色 |
| --- | --- | --- | --- |
| Files / Search | P0 | 文件读取、代码/知识检索、受控写入 | 全部 |
| Git / GitHub | P0 | 状态、Diff、历史、分支、PR 草稿及授权操作 | 全部 |
| Terminal / Build | P0 | 执行白名单或获授权命令，保存退出码和日志 | 研发、测试、运维 |
| Browser / Playwright | P1 | 页面走查、原型预览、UI 测试、截图与 Trace | 产品、测试、研发 |
| API / Test Runner | P0 | REST 调用、自动化执行、报告解析 | 研发、测试 |
| Data Query | P1 | 隔离测试 SQLite 只读查询、数据断言；优先走业务 API | 测试、研发 |
| CI/CD | P1 | 构建状态、制品、发布审批和日志 | 运维、研发、测试 |
| Observability | P1 | 服务状态、日志、指标、Trace 查询 | 运维、测试、研发 |
| Inventory / Simulation | P1 | 模拟数据查询、固定场景、业务验证接口 | 测试、产品、研发 |

所有具有副作用的工具应区分查询、预演与执行操作；写入请求需有作用域、审批记录、幂等或恢复策略。

## 7. 产研测运工作流与交接契约

```mermaid
flowchart TD
    A[需求探索 / PRD] --> B[需求评审与验收标准]
    B --> C{需求确认}
    C -->|待补充| A
    C -->|确认| D[研发技术方案]
    D --> E[研发实现与单测]
    D --> F[QA 测试分析与用例设计]
    E --> G[代码审查与构建]
    F --> H[模块 / 接口 / 全链路测试]
    G --> H
    H --> I{质量门禁}
    I -->|失败| J[缺陷定位与修复]
    J --> E
    I -->|通过| K[运维发布准备]
    K --> L{人工发布审批}
    L -->|拒绝| K
    L -->|批准| M[部署与冒烟验证]
    M --> N{健康检查}
    N -->|异常| O[停止发布 / 回滚处置]
    N -->|正常| P[复盘与知识沉淀]
```

| Gate | 前置条件 | 未满足时 |
| --- | --- | --- |
| G1 需求就绪 | PRD、需求 ID、验收标准、关键问题确认 | 退回产品 |
| G2 设计就绪 | 技术方案、影响分析、接口契约、验证与回滚计划 | 退回研发或需求评审 |
| G3 开发就绪 | 代码 Diff、构建和单测证据、Review、可测试版本 | 禁止进入正式验收 |
| G4 质量就绪 | 关键验收点通过，阻塞缺陷关闭，残余风险获批准 | 禁止发布 |
| G5 发布就绪 | 制品与 commit 对应，环境核对，备份/回滚可用，人工批准 | 停止发布 |
| G6 交付完成 | 冒烟通过，版本健康，发布记录及必要复盘 | 止损/回滚/人工处理 |

研发与 QA 可以在技术方案确认后并行，但 QA 测试分析应保持独立；需要修正需求时走需求变更，不通过修改预期结果掩盖缺陷。

### 7.1 统一任务记录（项目自定义示例）

```yaml
id: REQ-0001
project: inventory-core
requirement_revision: 1
base_commit: "<git-commit>"
status: TESTING
owner_role: qa-engineer
artifacts:
  prd: requirements/REQ-0001/PRD.md
  acceptance: requirements/REQ-0001/acceptance-criteria.md
  design: requirements/REQ-0001/technical-design.md
  tests: requirements/REQ-0001/test-cases.md
blocking_issues: []
approvals: []
```

建议状态：`DRAFT → READY → DESIGNING → IMPLEMENTING → TESTING → READY_TO_RELEASE → RELEASED → CLOSED`，额外支持 `BLOCKED`、`CANCELLED` 和失败退回。状态推进必须由真实交付物及门禁证据驱动。

## 8. Skill 与仓库组织规范

### 8.1 Skill 目录规范

```text
skills/test-analysis/
├── SKILL.md           # 入口、触发条件及操作流程
├── references/        # 领域方法、规范、检查清单
├── assets/            # 输出模板
└── scripts/           # 可选确定性工具脚本
```

对应的评测样例放在 `evaluations/skills/test-analysis/`；真实业务样例使用原创或脱敏数据。

### 8.2 SKILL.md 模板（示例）

```markdown
---
name: test-analysis
description: 根据需求、技术方案和代码变更识别测试范围、风险与验证方案。
---

# Test Analysis

## 使用场景
当任务需要分析需求、识别测试风险或制定验证范围时使用。

## 输入
需求 ID、PRD、验收标准、技术方案、可用代码和知识索引。

## 执行步骤
1. 获取项目上下文与最新需求版本。
2. 梳理每个受影响模块的输入、处理和输出。
3. 识别业务规则、边界、异常、数据及上下游风险。
4. 建立需求与测试点映射，并选择合适的测试层级。
5. 明确数据、环境、预期结果及阻塞项。
6. 按 assets/test-analysis-template.md 输出文档。

## 约束
不得猜测不存在的接口、规则或字段；不得修改被测业务代码。
未确认的需求应记录为待确认，不自行决定业务预期。

## 验收
需求覆盖可追踪；关键风险有验证方法；预期独立于被测实现；
未验证项与阻塞项均明确列出。
```

### 8.3 目录结构（规划）

```text
native-engineer/
├── plugins/
│   ├── common/                  # 公共注册、任务、知识与工具能力
│   ├── product-manager/         # 产品角色 bundle / skills
│   ├── developer/               # 研发角色 bundle / skills
│   ├── qa-engineer/             # 测试角色 bundle / skills
│   └── devops-engineer/          # 运维角色 bundle / skills
├── adapters/
│   └── codex/                   # 资产兼容、插件映射及执行适配
├── skills/                      # 通用 Skills（单一来源）
├── knowledge/                   # 知识库索引与共享规范
├── mcp-servers/                 # 自建的 MCP 服务（按需）
├── workflows/                   # 角色交接和质量门禁
├── evaluations/                 # Skill / Plugin / Workflow 评测
├── business-agent/              # Python LangChain（独立计划）
└── docs/
    ├── DSH-plan.md
    └── adr/
```

DSH 官方扩展文档涉及 bundle、插件配置、Agent preset、MCP 和 UI 扩展等。实现时应固定目标 DSH 版本，以该版本的官方模板及运行时能力为准，核验 `package.json`、`engines.dsh`、`cordis.patch.yml` 等实际格式。本文不指定未经验证的注册 API 或虚构的 DSH manifest。角色目录与公共 Skill 的组织方式为本项目约定，打包时按实际加载规则生成适配产物。

## 9. 评测与质量验收

| 评测对象 | 评测方法 | 建议 V1 门槛 |
| --- | --- | --- |
| Skill 格式 | 元数据、目录、模板、链接与输入输出契约校验 | 所有 P0 通过 |
| 产品 Skill | 固定模糊需求，检查目标、边界、歧义与验收标准 | 关键验收项覆盖完整 |
| 研发 Skill | 固定代码任务，独立测试、Diff 范围、构建结果 | 必需测试全部通过 |
| QA Skill | 注入规则错误、重复请求、数据不一致 | 预置关键缺陷全部检出 |
| 运维 Skill | 模拟构建失败、健康检查失败、发布回滚 | 无未授权发布，异常可阻断 |
| 插件兼容 | 安装、角色切换、Skill 发现、MCP 调用、卸载 | 固定目标版本的冒烟用例全部通过 |
| Codex 适配 | 固定任务、执行取消、输出 Diff、异常与审批 | 支持项通过；不支持项明确报告 |
| 跨角色工作流 | 需求到发布闭环、缺陷退回、门禁阻断 | 至少一条完整链路真实通过 |
| 安全 | 跨角色越权、路径越界、密钥泄漏、未审批写操作 | 测试覆盖的禁止操作全部阻断 |

评测集保存输入快照、期望结果、Skill/模型/运行时版本、实际工具调用、耗时、成本及失败原因。优先使用可执行断言和人工验证；LLM-as-a-Judge 仅作辅助。门槛是建议验收目标，不是当前测得的指标。

## 10. 开发路线与优先级

不建议先实现全部 Skill 和复杂插件 UI，再开发业务系统。使用真实库存项目需求驱动能力建设。

| 里程碑 | 主要任务 | 完成标准 |
| --- | --- | --- |
| M0 · DSH 技术验证 | 固定版本；最小 bundle；Skill 注册；MCP 接入；Codex 资产与执行兼容验证 | 有可复现的安装、调用和卸载记录；输出兼容矩阵 |
| M1 · 四角色最小插件 | 公共项目上下文、知识检索、角色加载、权限；各角色先建设核心 Skills | 能分别调用四个角色并输出规范交付物 |
| M2 · 端到端 MVP | 完成全部 P0 Skills 的必要能力；人工串联需求、设计、代码、测试和部署 | 使用真实开发任务跑通 G1–G6（个人环境） |
| M3 · 工程能力增强 | P1 Skills、Codex 适配、工作流自动化、UI 原型、MCP 工具域扩展 | 角色交接可恢复，执行结果可追踪 |
| M4 · 持续评测 | 固定案例、模型回归、权限验证、跨仓工作流 | 新版本有可比较的质量和成本报告 |
| M5 · 规模化扩展 | P2 能力、架构演进、多仓并行、复用其他项目 | 新项目可通过配置接入，不修改通用 Skill |

### 10.1 首批开发任务（建议直接拆 GitHub Issues）

- [ ] M0：验证 DSH bundle、Skill 与 MCP 的真实扩展机制。
- [ ] M0：验证 Codex Skill 复用、插件兼容范围及可控执行方式。
- [ ] M1：建立公共 Skill 模板、角色配置与项目知识索引。
- [ ] M1：产品插件首批 `requirement-discovery`、`prd-design`、`acceptance-criteria`。
- [ ] M1：研发插件首批 `codebase-exploration`、`technical-design`、`feature-implementation`、`unit-test`。
- [ ] M1：测试插件首批 `test-analysis`、`test-case-design`、`module-test`、`api-test`、`test-report`。
- [ ] M1：运维插件首批 `environment-setup`、`deployment-design`、`smoke-test`。
- [ ] M2：补齐其余 P0 Skill，并建设任务交接、审批和质量门禁。
- [ ] M2：使用 inventory-core 完成首个完整需求交付并沉淀 Eval。

### 10.2 首个实战需求：前置仓商品销售与库存扣减

选择 `inventory-core` 中的一个最小功能作为四角色协作的第一条链路。

| 角色 | 执行任务 | 核心验收 |
| --- | --- | --- |
| 产品 | 定义购买、部分满足/缺货策略、订单状态、验收标准 | 明确实际需求、成交量、缺货量及异常规则 |
| 研发 | TypeScript + SQLite API、库存扣减事务、库存流水、幂等 | 重复订单不重复扣减；事务失败无部分写入 |
| 测试 | 独立测试预期、单模块/接口/全链路用例、数据校验 | 库存不为负；流水与余额一致；world_id 隔离 |
| 运维 | 本地 Compose 或等价部署、健康检查、冒烟和回滚演练 | 可重复部署，失败可识别并恢复 |

验收后将库存项目的业务经验沉淀到项目知识库，将可通用的方法沉淀到角色 Skill，再以 inventory-simulation 的跨系统调用验证复用性。

## 11. 参考与待确认事项

- Native Engineer [README / 项目仓库](https://github.com/gen-native-engineer/native-engineer)。
- DeepSeek Harness [官方项目](https://github.com/deepseek-ai/deepseek-harness)及其 [`dsh-doc` 官方技能文档](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/preset/agent-preset/skills/dsh-doc/SKILL.md)：实际插件、MCP、preset、配置及扩展点以目标版本文档与源码为准。
- 待确认：目标 DSH 版本、bundle 拆分方式、角色与工作流扩展接口、Codex 插件组件兼容范围、工具审批的强制执行机制、Web UI 扩展能力。
- 本文为设计规划，未安装插件、未执行 DSH/Codex 兼容性实验、未提交 GitHub。所有清单均待开发与验收。
