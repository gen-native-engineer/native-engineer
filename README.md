<div align="center">

# Native Engineer

**Build software with AI. Engineer the entire lifecycle.**

面向 AI 时代的产研测运一体化工程实践平台

![Status](https://img.shields.io/badge/DSH%20Plugin-v0.1.0-teal?style=flat-square)
![Architecture](https://img.shields.io/badge/Architecture-Agent--Native-6366F1?style=flat-square)
![Runtime](https://img.shields.io/badge/Runtime-DSH%20%7C%20Codex-334155?style=flat-square)
![Python](https://img.shields.io/badge/Python-LangChain-16866A?style=flat-square)
![Protocol](https://img.shields.io/badge/Protocol-MCP-2563EB?style=flat-square)

[项目介绍](#项目介绍) · [核心能力](#核心能力) · [技术架构](#技术架构) · [实践项目](#实践项目) · [路线图](#路线图)

</div>

---

## 项目介绍

Native Engineer 是一个探索 **AI Native Software Engineering（AI 原生软件工程）** 的开源工程实践项目。

我们希望探索的不只是如何让 AI 编写代码，而是如何让工程师借助 AI，独立完成从业务问题发现、产品设计、技术研发、质量保障到部署运营的完整软件生命周期。

项目以角色 Agent 为入口，以 Knowledge、Skills 和 MCP 为能力基础，以工作流和质量评测为交付保障，构建可扩展的 AI 工程协作体系。同时，通过业务 Agent 将 AI 能力延伸至实际的企业经营场景。

> 从执行任务，到定义问题、组织 AI、验证结果并对交付负责。

**项目状态** · DSH 插件首版 v0.1.0 已实现团队与岗位预设、工程门禁、执行证据和需求看板。安装、使用和验证方式见 [首版使用说明](plugins/native-engineer/docs/DETAIL.md)。

## 核心能力

| 能力 | 建设目标 |
| :--- | :--- |
| **Role Agents** | 将产品、研发、测试、运维及业务岗位封装为可扩展角色 |
| **Engineering Workflow** | 串联需求、设计、开发、测试、发布与复盘，保留人工质量门禁 |
| **Knowledge Base** | 沉淀业务知识、需求、架构、测试资产与历史问题 |
| **Skills** | 将岗位经验和标准操作流程转化为可复用的工程能力 |
| **MCP & Tools** | 连接代码仓库、终端、测试工具、业务 API 与模拟环境 |
| **Evaluation & Trace** | 评估任务完成率、业务正确性、证据质量、权限与执行成本 |

## 角色体系

### Engineering Agents · 软件工程角色

以**单一 Bundle**（`@local/native-engineer`）交付，四个岗位是同一插件内的 Agent 预设，由 Native Engineer 团队入口统一派发；计划支持 Codex 插件或适配器承载编码和工程执行任务。

| 角色 | 预设 ID | 核心职责 | 典型产出 |
| :--- | :--- | :--- | :--- |
| Product Manager | `ne-product` | 需求探索、产品设计、验收标准 | PRD、原型、需求分析 |
| Developer | `ne-developer` | 技术设计、编码、调试、代码审查 | 技术方案、代码、Pull Request |
| QA Engineer | `ne-qa` | 风险分析、测试设计、自动化、缺陷定位 | 测试方案、用例、质量报告 |
| DevOps Engineer | `ne-devops` | 部署、监控、日志分析、故障处理 | 部署配置、发布记录、故障报告 |

### Business Agents · 企业业务角色

基于 **Python + LangChain** 建设，通过受控工具查询业务数据、诊断异常、提出策略并验证经营效果。

| 角色 | 核心职责 |
| :--- | :--- |
| Buyer | 商品经营、供应商评估、采购策略 |
| Warehouse Manager | 库存管理、收货出库、临期与库存异常分析 |
| Store Manager | 门店经营、商品销售、缺货与滞销分析 |
| Inventory Planner | 销量预测、订补货策略、安全库存与库存优化 |

每个角色由职责定义、领域知识、Skills、工具权限、工作流及评测案例共同构成，而不是一段孤立的 Prompt。

## 技术架构

```mermaid
flowchart TB
    U["Human · 工程师 / 业务人员"]
    subgraph NE["Native Engineer"]
        direction TB
        ENG["Engineering Agents · 产品 / 研发 / 测试 / 运维"]
        BIZ["Business Agents · 采销 / 库管 / 店长 / 库存计划"]
        DSH["DSH Plugins / Codex Adapter"]
        LC["Python / LangChain"]
        CAP["Knowledge · Skills · MCP / Tools"]
        GOV["Workflow · Permissions · Evaluation · Trace"]
        ENG --> DSH
        BIZ --> LC
        DSH --- CAP
        LC --- CAP
        DSH --- GOV
        LC --- GOV
    end
    U --> ENG
    U --> BIZ
    DSH -->|开发、测试与交付| REPO["Git Repositories / CI"]
    LC -->|REST / MCP| CORE["Inventory Core"]
    LC -->|策略实验| SIM["Inventory Simulation"]
    SIM -->|业务 API| CORE
```

研发侧与业务侧采用独立运行时，共享知识、技能与工具规范，不强制统一框架。

- **DSH / Codex**：面向代码、文件、终端及软件交付任务。
- **Python / LangChain**：面向业务数据、经营诊断、工具调用和策略决策。
- **Knowledge / Skills / MCP**：面向可积累、可复用、可扩展的能力建设。

DSH 与 Codex 的具体插件兼容方式将在技术验证阶段确定。插件定义、预设、工作流门禁与 Bundle 目录的详细设计见 [docs/DSH-plan.md](docs/DSH-plan.md)（V3.0）。

## 工作流

### AI 软件研发生命周期

```mermaid
flowchart LR
    A["需求探索"] --> B["产品设计"] --> C["技术方案"] --> D["AI 编码"] --> E["测试验证"] --> F{"人工审核 / CI"}
    F -->|通过| G["发布与运营"]
    F -->|不通过| D
    G --> H["复盘与知识沉淀"]
    H --> A
```

### AI 业务决策闭环

发现经营异常 → 查询业务证据 → 诊断根因 → 提出策略 → 模拟验证 → 授权执行 → 效果评估。

AI 负责分析与决策建议，确定性业务引擎负责执行和校验；所有高风险写操作需要授权，并保留证据与审计记录。

## 实践项目

Native Engineer 是通用的 AI 工程能力建设项目，不内置任何业务领域：库存、订补货等领域知识与专用工具通过项目配置加载。以下两个独立仓库作为首批真实业务复杂度的实践与评测环境。

| 项目 | 定位 | 技术栈 |
| :--- | :--- | :--- |
| [inventory-core](https://github.com/gen-native-engineer/inventory-core) | 库存管理与供应链业务服务 | TypeScript · SQLite · REST API |
| [inventory-simulation](https://github.com/gen-native-engineer/inventory-simulation) | 多城市供应链经营模拟器 | TypeScript · Three.js · Simulation Engine |

三个项目共同构成一个虚拟企业实验环境：Native Engineer 负责研发协作与经营决策，Inventory Core 承载业务规则和数据，Inventory Simulation 模拟城市、消费者、时间及随机事件。

例如，台风造成前置仓缺货时，业务 Agent 可查询销售、预测、库存与事件记录，提出补货策略，并使用模拟器对比优化前后的经营结果。软件工程 Agent 则负责相关功能的设计、开发、测试与交付。

## 仓库结构（规划）

```text
native-engineer/
├── plugins/
│   └── native-engineer/          # 单一 Bundle（Host / Agent / Client）
│       ├── package.json          # Bundle 元数据、入口与版本约束
│       ├── cordis.patch.yml      # 角色预设与组合配置
│       ├── src/
│       │   ├── host/             # 项目与知识索引、工作流门禁、证据审计、集成
│       │   ├── agent/            # Team 派发与四个角色的 Persona / 工具
│       │   └── client/           # GUI Slots、看板与用户操作
│       ├── skills/               # team / common / product / developer / qa / devops
│       ├── knowledge/
│       ├── docs/DETAIL.md
│       └── tests/
├── adapters/
│   └── codex/                    # Codex 原生插件发布适配（P1）
├── business-agent/               # 独立 Python LangChain 服务（另案）
├── docs/
│   └── DSH-plan.md               # 插件设计方案（V3.0）
└── README.md
```

目录约定以 [docs/DSH-plan.md](docs/DSH-plan.md) 第 11 节为准；manifest 字段、Client 入口与 Slot key 以实际安装的 DSH 版本模板为准。

## 路线图

- [ ] **M0 · 技术验证** — DSH 插件、Codex 接入及 LangChain 工具调用
- [ ] **M1 · 工程能力基础** — 知识库、Skills、MCP 与角色规范
- [ ] **M2 · 研发协作** — 产品、研发、测试、运维角色与质量门禁
- [ ] **M3 · 业务智能** — 采销、库管、店长、库存计划 Agent 与经营诊断
- [ ] **M4 · 多角色协作** — 任务编排、权限、审批、执行轨迹
- [ ] **M5 · Agent Benchmark** — 固定案例、模拟对照实验、成本和质量评测

## 工程原则

- **Human in the Loop**：工程师对需求、架构和最终交付负责。
- **Quality First**：用测试、业务不变量和评测验证 AI 的产出，而非仅依赖模型自评。
- **Evidence-driven**：业务诊断必须引用数据证据，策略效果通过模拟实验验证。
- **Security by Design**：工具权限最小化，敏感操作需审批，密钥不进入 Git。
- **Progressive Architecture**：优先构建最小可用闭环，再根据真实需求逐步演进架构。

---

<div align="center">

**Think in products. Build with AI. Deliver with quality.**

Native Engineer · Exploring the future of AI-native engineering.

</div>
