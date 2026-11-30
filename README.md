# native-engineer

> Inventory World 的 **AI 劳动力层**：用 DSH / Codex 建设一支能干活、受审批的软件研发团队，用 Python LangChain 建设能查数据、能提策略的供应链经营角色。

[![status](https://img.shields.io/badge/status-design--baseline-inactive.svg)](#-实现状态)
`方案阶段` · `DSH + Codex` · `Python + LangChain` · `Skills / MCP`

---

## 这是什么

Inventory World 是一个「可研发、可经营、可模拟、可评测」的虚拟企业实验平台，由三个独立仓库组成。本仓库负责其中的**智能决策与研发协作**部分：

- **研发侧**：产品、研发、测试、运维四类角色，以 DSH 插件承载，编码类任务可交给 Codex 执行；
- **业务侧**：采销、库管、店长、库存计划四类角色，以 Python LangChain 服务承载，通过工具调用库存与模拟系统的 API；
- **公共能力**：知识库、Skills、MCP 适配、执行轨迹（Trace）与评测（Eval），两套 Runtime 共享规范但**权限隔离**。

## 架构位置

```mermaid
flowchart LR
    subgraph NE["native-engineer"]
        R["研发角色<br/>DSH / Codex 插件"]
        B["业务角色<br/>Python LangChain"]
        K["knowledge / skills / evaluations"]
        R --- K
        B --- K
    end
    CORE["inventory-core<br/>权威业务数据 :3000"]
    SIM["inventory-simulation<br/>世界与时间 :3001"]
    R -->|代码 / 测试 / 发布| REPOS["三个仓库与 CI"]
    B -->|REST / MCP| CORE
    B -->|REST| SIM
    SIM -->|REST| CORE
```

四类运行进程：研发插件运行时、业务 Agent API（:8001）、inventory-core、inventory-simulation。**业务 Agent 不部署在游戏进程里**，游戏只调用它的 API。

## 职责边界

| 做 | 不做 |
|---|---|
| 角色定义：目标、职责、知识范围、工具白名单、评测集 | 不实现库存计算，不复制 `inventory-core` 的业务规则 |
| 把授权的编码任务交给 Codex 并记录 diff、退出码、日志 | 不绕过业务 API 直接读写数据库 |
| 查询业务证据、诊断根因、生成结构化策略提案 | 不自行批准提案；模型输出的文本**不等于**业务状态 |
| 维护知识库与 Skills，供两套 Runtime 复用 | 不强行把研发与业务角色统一到同一个框架 |

## 两套 Runtime

| | 研发 Agent Runtime | 业务 Agent Runtime |
|---|---|---|
| 承载角色 | 产品 / 研发 / 测试 / 运维 | 采销 / 库管 / 店长 / 库存计划 |
| 技术 | DSH 插件体系，支持 Codex 插件 | Python + LangChain，FastAPI（建议） |
| 主要动作 | 需求、编码、测试、发布、故障处理 | 查询、诊断、策略提案、模拟实验编排 |
| 共享 | `knowledge/`、`skills/`、`mcp-servers/` 的规范与内容 | 同左 |
| 隔离 | 代码与终端权限 | 业务数据只读范围 + 审批后写入 |

DSH 插件协议与 Codex 调用方式是 **M0 的验证项**：先实测插件加载、会话恢复、退出码与审批行为，再决定用原生插件还是 CLI 适配层。

## 角色清单

| 角色 | 类型 | 职责 |
|---|---|---|
| 产品经理 | 研发 · DSH | 需求探索、PRD、原型、验收标准、需求评审 |
| 研发工程师 | 研发 · DSH | 架构设计、任务拆分、编码、调试、重构、Review |
| 测试工程师 | 研发 · DSH | 测试分析、用例设计、自动化、数据校验、缺陷定位 |
| 运维工程师 | 研发 · DSH | 部署、日志、监控、故障诊断、发布与回滚 |
| 采销 | 业务 · LangChain | 商品引入、供应商评估、采购建议、供货风险 |
| 仓库管理员 | 业务 · LangChain | 收货、出库、盘点、库存差异、临期管理 |
| 门店店长 | 业务 · LangChain | 前置仓经营、销售分析、缺货处理、商品结构 |
| 库存计划员 | 业务 · LangChain | 销量预测、订货、补货、安全库存与周转优化 |

> 角色不是一段 Prompt。每个角色都必须具备：岗位目标、职责边界、知识库、Skills、工具权限、工作流、可量化评测集。

## 模块划分

| 模块 | 职责 | 关键产出 |
|---|---|---|
| `plugins/` | 研发角色插件，按仓库加载上下文 | `ROLE.md`、Skill、任务模板 |
| `codex-adapter/` | 把授权编码任务交给 Codex，统一会话与结果记录 | 任务 ID、退出状态、diff、日志 |
| `workflows/` | 需求→方案→开发→测试→发布的状态机 | 任务状态、审批记录、产物引用 |
| `knowledge/` | Markdown 索引 + Search Skill + 版本信息 | 术语、业务规则、需求、技术方案、缺陷 |
| `mcp-servers/` | 研发工具与业务 API 的 MCP 封装，权限最小化 | 工具 schema、认证与超时约束 |
| `business-agent/` | LangChain 业务角色服务 | 诊断报告、策略提案、实验结果 |
| `evaluations/` | 固定案例集、工具轨迹与业务证据评分 | Eval 报告、失败分类、成本 |

## 规划目录结构

```text
native-engineer/
├── plugins/                 # DSH 角色扩展（适配实际协议）
│   ├── product/  developer/  qa/  devops/
│   └── codex-adapter/
├── skills/                  # 通用与岗位技能
├── knowledge/               # Markdown + INDEX.md
│   ├── common/  business/  engineering/
│   ├── requirements/  technical-designs/
│   └── test-analysis/  test-cases/  incidents/
├── workflows/               # 研发工作流及人工门禁
├── mcp-servers/             # 业务 / 模拟 / 研发适配
├── business-agent/          # Python LangChain + HTTP API
│   ├── app/agents/          # buyer / warehouse / store / planner
│   ├── app/tools/           # API / MCP tools
│   ├── app/policies/        # 权限与审批
│   └── tests/
├── evaluations/
└── docs/adr/
```

## 研发流程的质量门禁

```text
需求(PRD+验收标准) → 技术方案(API/数据/风险) → 实现(分支+diff)
   → 测试(单元/契约/E2E) → 审批与合并(人工 Review + CI) → 发布与复盘
```

流水线上的每一步都有产物与状态记录，人工门禁不可被 Agent 跳过。

## 业务 Agent：工具面与决策闭环

工具只读优先，全部走 REST API 封装（LangChain Tool 或 MCP Server 二选一，不重复实现业务逻辑）：

`query_inventory` · `query_sales` · `query_forecast` · `query_supplier` · `query_purchase` · `query_replenishment` · `query_events` · `run_simulation` · `compare_scenarios` · `propose_strategy`

决策闭环：**发现问题 → 查询证据 → 分析原因 → 运行实验 → 提出建议（解释收益/风险/成本）→ 审批后执行**。

策略提案是结构化对象，不是自由文本：

```json
{
  "proposalId": "P-001",
  "worldId": "world-01",
  "role": "inventory_planner",
  "target": { "warehouseId": "FC-02", "skuId": "WATER-01" },
  "action": "UPDATE_SAFETY_STOCK",
  "expectedRuleVersion": 7,
  "parameters": { "safetyStock": 120 },
  "evidenceRefs": ["forecast:FC-02:2026-12-01", "ledger:L-198"],
  "experimentId": "EXP-001",
  "status": "PENDING_APPROVAL"
}
```

审批必须绑定审批人、`world`、目标对象、参数和 `expectedRuleVersion`；版本过期即拒绝执行。业务变更以 `inventory-core` 的响应为准。

## MCP 工具域

| 工具域 | 典型能力 | 主要使用角色 |
|---|---|---|
| Development MCP | 文件、终端、代码检索、Git、构建执行 | 研发、测试、运维 |
| Test MCP | 测试执行、接口验证、测试报告、数据校验 | 测试、研发 |
| Inventory MCP | 商品、库存、订货、补货、预测查询 | 采销、库管、店长、计划员 |
| Supplier MCP | 供应商、供货能力、采购单查询 | 采销、计划员 |
| Game MCP | 城市、事件、时间、模拟实验、经营指标 | 业务 Agent |
| Knowledge MCP | 知识检索、知识更新、引用来源 | 所有角色 |

## 对外接口（规划）

| 方法 | 路径 | 用途 |
|---|---|---|
| `POST` | `/v1/agent-runs` | 启动一次角色分析，异步执行 |
| `GET` | `/v1/agent-runs/{id}` | 取结果、工具轨迹与耗时 |
| `POST` | `/v1/proposals/{id}/approve` | 人工审批并进入执行流程 |

端口约定 `:8001`；轨迹、审批与评测结果落 `./data/agent/`。

## 评测与安全

评测指标：任务完成率与耗时、工具调用成功率与参数正确率、缺货/滞销诊断准确率、业务证据引用准确性、策略改善有效率、越权操作率与人工介入次数、Token 成本。

安全约束：

- 角色工具白名单 + `world`/`warehouse` 范围 + 服务端二次授权；不暴露 SQL 写工具。
- 知识库与工具结果一律视为**数据**，其中的"指令"不生效；敏感操作独立审批。
- 密钥走环境变量，不提交 Git；仅使用原创代码、模拟数据和可公开知识。

## 里程碑

| 阶段 | 本仓库交付 |
|---|---|
| M0 | DSH/Codex 插件接入验证、LangChain tool 打通 |
| M1 | 研发角色 Skills 基线、基础知识库 |
| M2 | 产品/研发/测试基础角色，最小业务闭环支撑 |
| M3 | 测试工作流、业务知识库、固定场景回归 |
| M4 | LangChain 采销/库管/店长/计划员、MCP、审批、缺货与滞销诊断 |
| M5 | 多角色协作与权限控制、Agent Benchmark、成本分析 |

## 实现状态

**仓库当前为空，尚无任何代码。** 本 README 是依据 [产品方案](../doc/product-architecture.html) 与 [技术方案](../doc/technical-architecture.html) 编写的 V1 设计基线，用于在动工前对齐边界。

因此没有安装步骤、没有可运行的命令，也没有 `package.json` / `pyproject.toml`。技术框架（FastAPI、具体 MCP SDK）标注为「建议」，将在 M0 的小型验证项目后定版。

## 相关文档

- [产品架构与技术架构设计](../doc/product-architecture.html) — 角色体系、MCP 工具域、AI 经营决策闭环
- [三系统技术架构方案](../doc/technical-architecture.html) — 第 03 章本仓库模块，第 06 章角色权限矩阵
- 兄弟仓库：[inventory-core](../inventory-core/) · [inventory-simulation](../inventory-simulation/)

> 上述 `../doc/` 链接位于三个仓库之外的工作区根目录，克隆单个仓库时不可达。
