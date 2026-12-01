# Native Engineer · DSH 插件设计方案

> Version 3.0 · 目标架构设计  
> 宿主：DeepSeek Harness（DSH）  
> 仓库：`gen-native-engineer/native-engineer`  
> 核心定位：面向 AI Native 软件工程的产、研、测、运一体化团队插件

## 1. 设计目标

Native Engineer 是安装在 DSH 上的通用软件工程插件。用户通过一个团队入口描述需求，由插件组织产品、研发、测试和运维角色协同完成交付。用户也可以指定某个角色独立处理任务。

Inventory Core、Inventory Simulation 是插件的实践项目，不是插件的内置业务领域。库存、订补货等领域知识及专用工具应通过项目配置加载。

### 1.1 核心原则

- **一个插件，四个角色**：统一安装、配置、升级，不为每个角色重复建设运行框架。
- **复用宿主**：模型、会话、文件工具、终端、上下文压缩、任务运行等优先复用 DSH。
- **Skill First**：Skill 描述岗位如何工作；代码实现状态、派发、校验和审计等确定性机制。
- **按需自动化**：支持单角色工作、阶段推进、完整流程；不强迫所有任务执行完整流水线。
- **证据驱动**：测试通过、构建成功和发布成功必须有真实执行证据，不能由 Agent 自行声明。
- **最小权限**：流程门禁不等于权限系统。工具授权由可信执行边界控制。

### 1.2 建设范围

Native Engineer 是一个 DSH Bundle，包含团队协调器、四个岗位预设、岗位 Skills、项目知识接入、工程流程服务及 Web 客户端扩展。Python LangChain 业务角色属于独立业务 Agent 服务，不纳入本插件。

## 2. 插件定义

| 对象 | 设计名称 |
|---|---|
| 展示名称 | **Native Engineer** |
| Bundle/package | `@local/native-engineer` |
| 插件目录 | `plugins/native-engineer` |
| 团队预设 | `native-engineer` |
| 产品预设 | `ne-product` |
| 研发预设 | `ne-developer` |
| 测试预设 | `ne-qa` |
| 运维预设 | `ne-devops` |
| Skill 前缀 | `ne-` |
| 项目运行数据目录 | `.native-engineer/` |

包名为本地开发约定。发布前确定正式 scope 与宿主版本范围。

## 3. 总体架构

```mermaid
flowchart TB
    U[用户 / DSH GUI] --> T[Native Engineer Team]
    T --> W[工作流与任务派发]
    W --> P[产品 Agent]
    W --> D[研发 Agent]
    W --> Q[测试 Agent]
    W --> O[运维 Agent]
    P --> C[角色 Skills / 项目知识 / 授权工具]
    D --> C
    Q --> C
    O --> C
    W --> G[流程门禁 / 需求状态 / 审计]
    C --> H[DSH Runtime]
    T --> H
    W --> H
    H --> R[项目仓库与开发环境]
    D -. 原生 Provider .-> X[Codex]
```

| 层 | 职责 | 建设方式 |
|---|---|---|
| 交互层 | 团队入口、角色会话、需求看板、审批 | 扩展 DSH GUI，不重复开发聊天页面 |
| 角色层 | Team 协调 + 四个岗位预设 | Persona、Skill 可见性、工具授权 |
| 工程能力层 | Workflow、Gate、Dispatch、Knowledge、MCP、Evidence | 插件代码与 Skill 协作 |
| 宿主层 | LLM、会话、工具执行、工作区、压缩 | 复用 DSH |

### 3.1 概念边界

| 概念 | 定义 | 示例 |
|---|---|---|
| Role | 谁负责、能做什么、何时交付 | 测试 Agent |
| Skill | 如何完成某项专业工作 | 测试分析、接口测试 |
| Tool / MCP | 实际执行动作并返回结果 | 执行测试命令、查询日志 |
| Workflow | 何时把任务交给谁 | 需求→方案→开发→测试→发布 |
| Gate | 确定性地校验是否允许推进 | 测试报告与当前代码版本一致 |
| Knowledge | 项目事实和可复用知识 | PRD、API、业务规则、历史缺陷 |

**不把流程控制写进每个 Skill，不把业务规则硬编码到角色预设，不用 Prompt 代替权限与状态校验。**

## 4. 团队入口与四个角色

### 4.1 Agent 预设

| ID | 显示名称 | 主要职责 | 特殊工具 |
|---|---|---|---|
| `native-engineer` | Native Engineer | 识别用户意图、分派、检查门禁、协调返工 | `workflow_gate`（只读）、`role_dispatch`、`auto_workflow` |
| `ne-product` | 产品经理 | 需求、范围、业务规则、验收标准 | `workflow_gate`（对应阶段） |
| `ne-developer` | 研发工程师 | 技术方案、实现、单元测试、修复 | `workflow_gate`（对应阶段） |
| `ne-qa` | 测试工程师 | 风险分析、测试设计、执行、质量结论 | `workflow_gate`（对应阶段） |
| `ne-devops` | 运维工程师 | 部署准备、发布、监控、故障处理 | `workflow_gate`（对应阶段） |

Team 是协调器，不是第五个专业岗位。默认选中 `native-engineer`，四角色仍由宿主子会话承载。第一版只允许 Team 向四个角色派发任务，派发白名单缺失时失败关闭，限制子 Agent 不再派发。深度限制以宿主支持的策略配置为准。

### 4.2 三种工作模式

| 模式 | 用途 | 是否推进正式需求状态 |
|---|---|---|
| Role | 单角色任务，例如写测试方案、分析日志 | 默认否；显式关联需求与阶段后才允许提交 |
| Stage | 完成指定需求的当前阶段 | 是，门禁通过后推进一阶段 |
| Pipeline | 跨角色自动协作 | 是，受阶段边界、门禁、审批与轮次限制 |

Team 应从用户意图识别模式；普通问答、学习咨询和单次分析不创建正式流水线。发布、删除或其他高风险操作不因自动模式而获得授权。

## 5. 四角色 Skill 体系

规划 **20 个核心岗位 Skill**（每角色 5 个）。一个 Skill 对应一类可独立验收的专业任务。细分场景优先作为 Skill 的 references、模板、脚本或检查项，而不是不断新增同义 Skill。

- P0：首条完整研发闭环必须具备。
- P1：闭环跑通后增强。
- 下表均为目标设计。

### 5.1 产品经理 · Product

| Skill ID | 主要工作 | 标准输出 | 优先级 |
|---|---|---|---|
| `requirement-discovery` | 核对用户任务、现状证据、约束和成功信号 | 探索结论或 `discovery.md` | P0 |
| `product-solution` | 比较做法，定义业务规则、例外和兼容行为 | `solution.md` | P0 |
| `interaction-design` | 描述角色入口、操作、状态、反馈和恢复路径 | `interaction.md` | P1 |
| `prototype-design` | 用可操作样例验证业务规则或用户任务 | `prototype.html` 与评审记录 | P1 |
| `prd-generation` | 编写、审查或修订 PRD，维护可独立验证的 AC | `PRD.md` 或评审意见 | P0 |

五项能力均可单独调用，中间稿按需要生成。正式 `requirement` 阶段以 PRD 和有效 AC 交接。调用方式见[产品角色 Skill 指南](../plugins/native-engineer/docs/product-skills.md)，正式交接与变更方式见[产品角色工作流](../plugins/native-engineer/docs/product-workflow.md)。

### 5.2 研发工程师 · Developer

| Skill ID | 主要工作 | 标准输出 | 优先级 |
|---|---|---|---|
| `ne-codebase-exploration` | 理解现有架构、依赖、数据流、影响范围 | 代码探索记录与引用位置 | P0 |
| `ne-technical-design` | 模块设计、接口契约、数据模型、兼容、风险、回滚、任务拆分 | STD + 实施计划 | P0 |
| `ne-feature-implementation` | 按计划实现代码、补充单元测试、实际构建与验证 | 代码变更、测试与构建证据 | P0 |
| `ne-code-review` | 需求一致性、可维护性、异常处理、安全与兼容性审查 | 按严重程度分类的审查结论 | P1 |
| `ne-defect-fix` | 复现、根因分析、最小修复、回归验证 | 修复记录、回归证据 | P0 |

研发交付标准：代码与验收标准对应，接口和数据契约可追踪，测试命令真实执行，记录 commit 或当前 diff 的标识。API 契约作为技术方案的子能力，避免重复出文档。

### 5.3 测试工程师 · QA

| Skill ID | 主要工作 | 标准输出 | 优先级 |
|---|---|---|---|
| `ne-test-analysis` | 从 PRD、STD、代码影响范围识别风险、测试分层和覆盖策略 | 测试方案 | P0 |
| `ne-test-case-design` | AC 映射、正反向、边界、组合、数据准备与预期结果 | 测试用例与数据清单 | P0 |
| `ne-test-execution` | 模块、API、数据、UI、端到端测试；记录真实工具输出 | 自动化代码、执行记录与结果 | P0 |
| `ne-defect-analysis` | 复现缺陷、对比预期、收集证据、定位环节、跟踪复测 | 缺陷记录、复测结果 | P0 |
| `ne-test-report` | 汇总覆盖、执行结果、未测项、遗留风险与质量结论 | 测试报告 | P0 |

测试执行内部使用 profile 按项目选择测试类型：

- 单元测试：研发主责，QA 可检查覆盖和回归结果。
- 模块测试：模块契约、业务规则、独立计算；特别适合库存订补货引擎。
- API 测试：请求响应、错误码、幂等、权限、数据变化。
- 全链路测试：跨模块、跨系统任务与最终业务结果校验。
- UI 测试：Playwright 等工具验证界面及关键交互。
- AI 评测（P1）：工具调用、诊断准确性、证据引用和越权行为。

测试 Agent 默认不修改业务实现代码，不把未执行用例标记为通过。缺陷修复交回研发；QA 独立复测。

### 5.4 运维工程师 · DevOps

| Skill ID | 主要工作 | 标准输出 | 优先级 |
|---|---|---|---|
| `ne-environment-setup` | 环境依赖、配置、密钥引用、容器与启动检查 | 环境说明、启动验证 | P0 |
| `ne-deployment-release` | 构建产物、发布检查、部署步骤、回滚计划、冒烟验证 | 发布计划与实际执行记录 | P0 |
| `ne-ci-cd` | 自动构建、自动测试、质量门禁、产物归档 | CI/CD 配置、运行证据 | P1 |
| `ne-observability` | 日志、指标、告警、链路追踪和健康检查 | 监控配置与核验结果 | P1 |
| `ne-incident-response` | 影响判断、止损、故障定位、回滚建议、复盘 | 故障处理记录 | P1 |

运维交付标准：明确目标环境和版本，实际发布必须授权；部署失败或健康检查失败不能宣称成功。只生成发布计划时标记为 `release-ready` 交付结果，而非 `deployed`。

### 5.5 团队与公共 Skill

| Skill ID | 用途 | 优先级 |
|---|---|---|
| `ne-pipeline` | Team 的工作模式选择、派发、复核、阻塞处理 | P0 |
| `ne-knowledge-search` | 按项目索引搜索知识、返回引用与版本 | P0 |
| `ne-deliverable-review` | 核对产出物结构、完整性、跨文档一致性 | P0 |
| `ne-knowledge-update` | 交付后更新规则、API、缺陷和项目经验 | P1 |

团队 Skill 仅 Team 可见；其他三个公共 Skill 可以按角色授权共享。brainstorming、writing-plans、TDD、systematic-debugging、verification-before-completion 等作为可选依赖复用，不复制实现或另造同义技能。

### 5.6 Skill 文件规范

```text
skills/qa/ne-test-analysis/
├── SKILL.md
├── references/
│   └── test-layer-guide.md
├── templates/
│   └── test-plan.md
└── scripts/                # 仅在确有确定性计算或校验需要时添加
```

每个 `SKILL.md` 统一描述：适用场景、输入与前置条件、执行步骤、工具依赖、输出与验收、失败处理。脚本输出属于可核验事实，Skill 自述不能替代它。宿主支持的 Skill frontmatter 以实际安装版本为准；项目额外元数据放在独立 registry，避免添加宿主不支持的字段。

## 6. 研发流程与门禁

定义五个执行阶段与一个终态；Skill 不直接等同于流程阶段。

```mermaid
flowchart TD
    A[requirement 产品需求] --> B[design 研发设计]
    B --> C[implement 研发实现]
    C --> D[test QA 验证]
    D -->|通过| E[release 运维交付]
    E -->|交付条件满足| F[done]
    D -->|缺陷| C
    C -->|方案变更| B
    B -->|业务规则不清| A
    E -->|需代码修复| C
    E -->|需补充验证| D
```

### 6.1 阶段契约

| 阶段 | 唯一提交责任人 | 必须产出 | 门禁最低要求 |
|---|---|---|---|
| `requirement` | product | PRD（内含 AC） | scope、acceptance、risk |
| `design` | developer | STD（含 API、数据、任务计划） | api、data、risk；不适用项需明确理由 |
| `implement` | developer | 代码 diff/commit、单测与构建记录 | code、tests、verify |
| `test` | qa | 测试方案、用例、执行记录、测试报告 | cases、executed、defects |
| `release` | devops | 发布计划或发布记录、回滚、健康检查 | checklist、rollback、observability；实际发布另需审批及结果证据 |
| `done` | 无 | 交付摘要 | 无未解决阻塞，保存最终交付类型 |

研发是技术方案的唯一提交责任人，产品负责澄清业务。QA 可在 design 阶段提前分析风险、准备测试方案，但不替代研发提交门禁。

### 6.2 阶段与运行状态分离

- `stage`：requirement / design / implement / test / release / done。
- `status`：idle / running / blocked / awaiting_approval / completed / cancelled。
- `deliveryMode`：plan-only / deploy；由用户或项目配置明确，默认 plan-only。
- `deliveryResult`：release-ready / deployed（最终交付时填写）。

任务阻塞不等于流程回退。缺陷、需求变更、方案变更须通过受控的 rework 事件回到指定阶段，保留历史，并使后续阶段旧证据失效。发布后出现问题，创建关联的修复需求，不篡改已完成历史。

### 6.3 执行证据

门禁基于阶段检查项与可核验证据：

1. 文件路径真实存在，并经 realpath 校验位于允许的项目目录内（防止符号链接越界）。
2. 文件具有实际内容，必要时校验模板要求和 AC 引用。
3. 测试、构建、部署等命令保存执行编号、命令、退出码、时间、日志引用及代码版本。
4. Gate 核对证据与当前需求、阶段、代码版本、运行环境对应，拒绝过期或其他需求的证据。
5. 不适用项记录理由；未执行或失败不得伪装通过。重大遗留风险需要显式审批，不可自动豁免。

若 DSH 当前无法提供可信的命令结果引用，先由插件受控执行器生成证据记录；不能验证的结果标记为未验证，阻止相应强制门禁。门禁并不能证明所有业务语义正确，仍保留人工审核。

## 7. 插件能力与 DSH 原生扩展

### 7.1 原生能力复用

Native Engineer 采用 DSH 官方 Cordis 组合模式：一个 Bundle 由 `package.json` 与 `cordis.patch.yml` 声明，将 Host 服务和各角色 Preset 的能力按作用域挂载。扩展注册应遵循宿主生命周期，卸载时释放监听器、工具注册、资源订阅和运行句柄。

| 能力 | DSH 原生扩展点（官方参考） | Native Engineer 职责 |
|---|---|---|
| 安装、启停、配置 | Bundle / Profile / Plugin Manager [1][2] | 声明依赖、默认配置、插件元数据；不实现第二套插件管理器 |
| 角色与工具 | Agent Preset、Cordis context、`ctx.tools.register()` [1][3] | 定义 Team 和四角色的职责、工具及 Skill 范围 |
| 角色派发 | `ctx.subagents` [4] | 将需求任务映射到指定角色，传递工作区、阶段、产出契约 |
| 自动流程 | `ctx.workflowEngine` [5] | 通过受控流程定义推进项目阶段；不重复实现 Agent 调度器 |
| Skill 加载 | DSH Skill Catalog / filesystem provider [6] | 提供岗位 Skill 目录与选择规则，按需加载 |
| MCP | `@deepseek-ai/dsh-mcp-client` [7] | 提供项目级连接配置、工具可用性与授权检查 |
| 权限审批 | 宿主工具限制、sandbox / approval [3][8] | 定义角色和项目策略，提交业务审批；不绕过宿主权限 |
| 执行证据 | 宿主工具结果、Session 事件 [3] | 关联项目、需求、阶段与代码版本，构建交付证据 |
| 客户端 | Web Client Slots / Resources [9] | 提供需求看板、角色会话、阶段与审批视图 |
| Codex | 官方 Subagent Provider [4][8] | 选择合适的执行后端，验证能力，统一交付物与证据 |

官方参考描述的是公开文档中的能力，具体服务、配置项、事件类型和 Provider 支持范围以安装版本为准。实施时优先使用该版本内置 `dsh-doc` Skill、配置目录与运行时检查工具确认接口。未确认的扩展点不硬编码为已支持。

### 7.2 逻辑模块（Host / Preset / Client）

| 模块 | 作用域 | 职责 | 优先级 |
|---|---|---|---|
| Project | Host | 项目身份、根目录、项目配置、知识索引 | P0 |
| Workflow | Host | 需求状态、门禁、返工、审批、恢复；唯一状态写入入口 | P0 |
| Evidence | Host | 可信工具结果、交付物版本、审计关联 | P0 |
| Team | Team Preset | 工作模式选择、角色派发、阶段编排 | P0 |
| Roles | 各角色 Preset | Persona、岗位 Skill、受限工具、阶段提交 | P0 |
| Integrations | Host / Preset 按需 | MCP、Codex Provider、项目工具策略 | P0/P1 |
| Client | Web Client | 需求看板、角色会话、阻塞、审批与交付物视图 | P0/P1 |

Host 内的流程服务是工程事实来源。各角色工具与 Client 操作调用同一服务，不各自写状态文件。Team 不持有阶段提交权限，子角色不拥有派发工具。

### 7.3 最小工具接口

只向模型暴露必要的三个工程工具，其他基础工具由 DSH 提供。

| 工具 | 调用角色 | 输入（逻辑契约） | 输出 |
|---|---|---|---|
| `workflow_gate` | Team 查询；岗位角色按授权提交 | action: status/submit；projectId、requirementId、expectedRevision、artifacts、evidence | 当前阶段、检查项、校验结果、阻塞原因、revision |
| `role_dispatch` | Team | role、task、context、projectId、requirementId（可选）、stage（可选）、expectedOutputs | 任务 ID、子执行引用、结果、证据、停止原因 |
| `auto_workflow` | Team | request、projectId、requirementId、until、maxRounds | 已执行阶段、当前状态、后续建议、停止原因 |

其中 `role_dispatch` 是受控的工程派发入口，底层调用 DSH Subagent Provider；`auto_workflow` 是固定的工程流程入口，优先通过官方 Workflow Engine 执行。二者不是替代宿主调度器的新运行时。如果安装版本的 Workflow Engine 不适配固定流程，使用同一 Host 流程服务串行调用原生子 Agent Provider，不同时运行两套调度器。

返工、审批、取消与继续通过 Host 流程服务提供；Client 与必要的模型工具共享同一权限检查。审批身份和角色由可信会话及宿主审批结果获得，不能相信模型输入中的身份字段。

自动推进默认最多派发 3 轮，上限 6；每轮结束重新读取需求状态。仅在阶段通过且 revision 前进时继续；遇到阻塞、待审批、取消、失败、无进展或轮次上限即停止。角色完成多个 Skill 不代表自动通过多个门禁。外部 Provider 结果结束后由 Host 验证证据，不由外部 Agent 直接提交可信门禁。

## 8. 项目与需求状态

### 8.1 目录与数据归属

显式选择项目根目录，按项目和需求隔离运行状态。

```text
<project-root>/
├── .native-engineer/
│   ├── config.json
│   └── requirements/
│       └── 10001/
│           ├── state.json
│           ├── audit.jsonl
│           └── evidence/
├── docs/
│   └── requirements/
│       └── 10001/
│           ├── PRD.md
│           ├── STD.md
│           ├── test-plan.md
│           ├── test-cases.md
│           ├── test-report.md
│           └── release.md
└── src/
```

上图为项目默认布局。项目配置和正式交付文档可以进入 Git；运行状态、审计原始日志、临时证据、密钥及机器绝对路径默认不提交，按需要显式导出脱敏证据。

### 8.2 状态结构（设计示例）

```json
{
  "schemaVersion": 2,
  "projectId": "inventory-core",
  "requirementId": "10001",
  "stage": "test",
  "status": "idle",
  "revision": 4,
  "deliveryMode": "plan-only",
  "artifacts": {
    "prd": "docs/requirements/10001/PRD.md",
    "std": "docs/requirements/10001/STD.md"
  },
  "sourceRevision": "example-commit",
  "blocker": null,
  "history": []
}
```

使用单进程串行写或文件锁保护每个需求的状态；原子替换 JSON；读取后校验版本。状态记录是事实来源，面板不能从标题推断流程进度。审计使用事件 ID 并记录状态 revision；若状态与审计写入中途失败，需检测并修复缺失审计，不能盲目重复推进。第一版不引入服务端数据库。

## 9. 知识库、MCP 与 Codex

### 9.1 知识库分三层

| 层级 | 内容 | 位置 |
|---|---|---|
| 插件通用知识 | 产研测运规范、模板、流程原则 | 插件 `knowledge/` |
| 项目知识 | 架构、需求、API、业务规则、历史问题 | 项目 `docs/`、项目知识索引 |
| 用户外部知识 | 经授权的个人 Skill、知识目录与 MCP | 用户配置，按项目启用 |

V1 使用 Markdown + INDEX.md + Search Skill；检索结果返回原文路径与版本。Inventory World 的领域规则由对应项目维护，不纳入通用插件。用户私有或企业知识必须按项目显式授权，不同步到公开仓库。

### 9.2 MCP 接入

按项目配置 MCP，使用 DSH 原生 MCP Client 加载连接，并检查服务是否已注册、实际可用以及当前角色是否获准。不存在或不可用时给出明确阻塞，不能编造工具结果。

| 工具域 | 主要授权角色 | 默认行为 |
|---|---|---|
| 文档、知识检索 | 四角色 | 读取；写项目交付物按范围开放 |
| Git、代码、构建 | 研发、测试、运维 | 按工作区授权；push 等远程写操作单独控制 |
| 测试工具、浏览器 | 测试、研发 | 测试环境内执行 |
| 日志、监控 | 运维、测试 | 默认只读 |
| 部署、数据库写入 | 运维或明确授权角色 | 默认不开放；目标环境与审批绑定 |

优先使用 DSH 原生工具/MCP client，不给已有工具再做无必要封装。若 DSH 无法强制执行某项工具限制，不宣称角色具备安全隔离；先禁用高风险工具或使用外部受控执行环境。

### 9.3 Codex 集成

采用两个独立集成目标：

| 目标 | 设计方式 | 验收 |
|---|---|---|
| 在 DSH 内使用 Codex 执行研发任务 | 优先使用官方 `dsh-subagent-codex` Provider；按 Provider 能力决定可传递的任务参数 | 指定工作区、执行代码任务、获取结果与取消状态，独立核验代码和测试 |
| 在 Codex 中直接使用 Native Engineer 插件 | 共享角色 Skill、模板、项目知识；独立生成符合 Codex 版本规范的插件清单 | Codex 能发现和加载对应 Skill；运行必要的角色任务 |

官方文档区分本地可继续会话与外部单次执行 Provider。Codex 外部执行不应被假定拥有 DSH 角色预设、工具或连续会话能力。DSH Host 持有工程状态，Codex 返回产物与结果，Host 负责验证及状态推进。若 Provider 不支持所需能力，显式降级为 DSH 本地研发角色，或停止并提示用户，不静默提升权限。

共享 Skill 内容保持运行时无关，DSH 的 Cordis 配置与 Codex 的插件清单分别维护。两个宿主各自执行沙箱和审批策略，不假设一个宿主的授权可自动传给另一个宿主。

## 10. GUI 设计

复用 DSH 的聊天、会话与设置页面。通过官方 Slots 扩展右侧栏需求看板，优先使用宿主会话投影与 Client Resources 读取状态；业务操作走 Host 服务。

```text
Native Engineer                    [+ 新需求]
项目：inventory-core               [切换]

REQ-10001  安全库存计算             测试中
  需求 ✓ → 方案 ✓ → 实现 ✓ → 测试 ● → 发布 ○
  产品       已完成                  [打开会话]
  研发       已完成                  [打开会话]
  测试       执行中                  [打开会话]
  运维       未开始
  当前证据   PRD · STD · 测试执行记录
  [查看需求] [暂停派发] [继续]

REQ-10002  补货分摊策略             待确认
  阻塞：总仓库存分配优先级未明确
  [查看问题] [打开产品会话]
```

- 需求分组：projectId + requirementId；同一角色可有多个会话，默认展示最近活动会话。
- 状态展示：以 workflow store 为准；宿主会话状态用于展示 running/idle，不替代阶段状态。
- 标题：保留 `需求号-角色：任务` 规则；标题只用于显示。会话通过显式任务映射关联需求。
- 归档：使用 DSH 归档/恢复语义，不硬删磁盘记录。停止活动与归档状态分别显示。
- 当前工具与审批面板：仅在宿主提供可信事件/API 时展示，否则隐藏或标为不可用。
- 暂停：停止后续派发；已经运行的任务是否能取消取决于宿主能力，不能假装已经终止。

## 11. 仓库目录与 Bundle 组织

```text
native-engineer/
├── plugins/
│   └── native-engineer/
│       ├── package.json          # DSH bundle 元数据、入口及版本约束
│       ├── cordis.patch.yml      # Host 服务、角色预设与组合配置
│       ├── icon.svg
│       ├── locale/
│       ├── src/
│       │   ├── host/
│       │   │   ├── project/      # 项目与知识索引
│       │   │   ├── workflow/     # 状态、门禁、返工、审批
│       │   │   ├── evidence/     # 证据与审计
│       │   │   └── integrations/# MCP / Codex 配置与能力适配
│       │   ├── agent/
│       │   │   ├── team/         # 派发与固定流程
│       │   │   └── roles/        # 岗位工具与 Persona
│       │   └── client/           # Slots、资源投影与用户操作
│       ├── skills/
│       │   ├── team/
│       │   ├── common/
│       │   ├── product/
│       │   ├── developer/
│       │   ├── qa/
│       │   └── devops/
│       ├── knowledge/
│       ├── docs/
│       │   └── DETAIL.md
│       └── tests/
├── adapters/
│   └── codex/                    # Codex 原生插件发布适配（P1）
├── business-agent/               # 独立 Python LangChain 服务（另案）
├── docs/
│   └── DSH-plan.md
└── README.md
```

插件内部建议使用 TypeScript，构建产物按 DSH 实际支持的入口格式发布。Bundle 配置使用稳定的 row ID，Profile 层可覆盖配置；配置行的完整替换语义须按官方规范处理，避免依赖隐式深度合并。资源路径从 Bundle 包根解析，不使用机器专属绝对路径。

发布前在独立测试 Profile 使用官方 Plugin Manager 或 CLI 安装、检查实际组合并启动验证；例如在适用版本中使用 `dsh --profile <name> --dump-config` 查看有效配置。安装、禁用与卸载不能删除用户需求数据。具体 manifest 字段、Client 入口与 Slot key 以安装版本内置模板及 `dsh-doc` 为准。

## 12. 建设计划与验收

| 阶段 | 建设任务 | 阶段验收 |
|---|---|---|
| P0-1 Bundle 与预设 | 安装包、五个预设、Skill 作用域、工具权限 | Team 能派发四角色；独立 Profile 安装、禁用、卸载验证 |
| P0-2 工程流程 | 项目与需求状态、门禁、证据、返工、自动推进 | 多需求隔离、并发安全、缺陷返工、阻塞恢复 |
| P0-3 核心 Skill | 按第 5 节优先级完成 14 个 P0 岗位 Skill 与 3 个 P0 团队/公共 Skill | 正确加载并生成符合契约的可验收产物 |
| P0-4 集成验证 | 知识索引、MCP 检测、最小看板、官方 Codex Provider 能力验证 | 使用 inventory-core 的一个独立需求贯通至发布准备 |
| P1 完整交付能力 | 6 个 P1 岗位 Skill、知识更新、Codex 原生插件适配、CI、可观测性与 Agent Eval | 在 inventory-core 和 inventory-simulation 复用，形成评测基线 |

### 12.1 自动化测试

| 测试层级 | 重点 |
|---|---|
| 单元测试 | 状态机、revision、路径校验、角色授权、证据规则、任务停止条件 |
| 模块测试 | Workflow 服务、派发接口、知识检索、工具注册、Client 状态投影 |
| 宿主集成测试 | Bundle 装载及卸载、Preset 隔离、Subagent Provider、MCP、审批、Slots 生命周期 |
| 全链路测试 | 产品 → 研发 → 测试 → 运维；失败返工；暂停、取消、继续；多个需求并行 |
| Agent Eval | Skill 完成质量、AC 覆盖、真实执行证据、工具调用正确性、无越权、任务成本 |

### 12.2 验收清单

- [ ] 默认团队入口为 Native Engineer；四角色按授权派发，子角色不能再次派发。
- [ ] Role 模式不自动创建正式流程；Stage / Pipeline 只推进明确绑定的需求。
- [ ] 两项目同编号、同项目多需求独立运行；重复或过期 revision 提交不重复推进。
- [ ] 交付物真实存在并位于授权路径；证据与代码版本及需求对应。
- [ ] QA 发现缺陷后可返工，旧测试结论失效，重新验证后才允许发布。
- [ ] 达到轮次、阶段、权限或审批边界时停止，阻塞可恢复。
- [ ] 发布准备和实际部署严格区分，未授权不执行高风险操作。
- [ ] MCP 未配置或不可用时明确反馈；未授权工具不可执行。
- [ ] Client 看板使用 Host 权威状态，标题变化不影响需求身份。
- [ ] 插件禁用和卸载释放资源，不删除项目需求与交付物。
- [ ] Codex Provider 能力以实测为准；外部 Agent 的结果经独立验证。

## 13. 最终设计结论

Native Engineer 的核心竞争力不是插件数量、工具数量或 Skill 数量，而是让四个工程角色在真实项目中形成可靠的交付闭环。

**DSH 提供 Agent 运行能力，Native Engineer 提供工程组织和流程约束，Skills 提供岗位方法，MCP/Tools 提供执行能力，Knowledge 提供项目事实，Evidence 提供交付依据。**

下一步以 `inventory-core` 的一个独立需求验证本架构；完成后再扩展至 `inventory-simulation`，并通过技术博客沉淀实际重构过程。所有企业专用工具、知识及数据应与个人开源项目隔离。

## 14. DSH 官方参考与实施约束

以下为设计所依据的公开官方文档，查阅日期：2026-11-30。具体接口以目标环境的 DSH 发行版本及随版本提供的文档为准。

[1] [DSH Architecture](https://deepseek-harness.github.io/deepseek-harness/en/reference/) — Bundle、Profile、Preset 与 Cordis 组合。

[2] [Package and install a plugin](https://deepseek-harness.github.io/deepseek-harness/en/develop/basic/publish) — 安装与配置层。

[3] [Extension cookbook](https://deepseek-harness.github.io/deepseek-harness/en/reference/cookbook/extension-cookbook) — 工具、权限、事件与扩展机制。

[4] [Subagents](https://deepseek-harness.github.io/deepseek-harness/en/reference/subsystems/subagent) — Provider、执行句柄与能力边界。

[5] [Workflow](https://deepseek-harness.github.io/deepseek-harness/en/reference/subsystems/workflow) — 工作流服务与执行契约。

[6] [Skills](https://deepseek-harness.github.io/deepseek-harness/en/reference/subsystems/skills) — Skill 发现、作用域与加载。

[7] [Persistent Harness plugins](https://deepseek-harness.github.io/deepseek-harness/en/develop/practice/dynamic-cordis) — MCP 接入与插件配置。

[8] [Permission presets](https://deepseek-harness.github.io/deepseek-harness/en/reference/subsystems/permission-presets) — 沙箱和审批策略。

[9] [Web Client Slots](https://deepseek-harness.github.io/deepseek-harness/en/reference/subsystems/slots) / [Client Resources](https://deepseek-harness.github.io/deepseek-harness/en/reference/subsystems/client-resources) — UI 扩展与状态订阅。

[10] [官方 dsh-doc Skill](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/preset/agent-preset/skills/dsh-doc/SKILL.md) — 安装版本文档、模板及扩展开发指引。

本文件描述目标设计，不代表功能已实现、已安装或已经通过测试。
