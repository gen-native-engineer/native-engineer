# 通用工程交付指引

本索引收录 Native Engineer v0.1 的通用工作方法。业务规则、系统架构、接口和历史缺陷由当前项目的授权知识来源维护。

## 正式交付物

默认目录为 `docs/requirements/<id>/`。使用具体需求 ID 和项目内相对路径，按阶段更新对应产物。

| 阶段 | 责任角色 | 产物与核对项 |
| --- | --- | --- |
| `requirement` | 产品 | `PRD.md` 的 `## scope`、`## acceptance`、`## risk`，及可稳定引用的 AC |
| `design` | 研发 | `STD.md` 的 `## api`、`## data`、`## risk`，以及全部现行 AC 对应的实施计划 |
| `implement` | 研发 | 代码变更、AC 映射、当前 Git 版本的单测和构建证据 |
| `test` | QA | `test-plan.md`、`test-cases.md`、`test-report.md`。用例的 `## cases` 节引用全部现行 AC。报告含 `## cases`、`## executed`、`## defects`，并引用实际 AC |
| `release` | DevOps | `release.md` 的 `## checklist`、`## rollback`、`## observability`，及发布准备检查 |

## 核对方法

- 追踪 PRD 的 AC、STD 契约、测试用例及实际执行结果。对不适用项写明理由，注明未执行的场景和影响。
- 正式测试与构建的 Git 版本证据仅来自 `workflow_gate` 的 `run_evidence`。使用受控工具返回的执行 ID，按当前需求和 Git 版本核对。运行后重新查询状态与 revision，再按权限提交阶段。
- v0.1 支持 `plan-only` 和 `release-ready`。发布、冒烟和回滚的实际目标环境操作留在计划中。
- 检索项目知识时记录原文位置、适用范围和版本。发生冲突时列出各来源和待确认人。密钥、机器路径与未经脱敏的诊断日志保留在其授权范围内。
