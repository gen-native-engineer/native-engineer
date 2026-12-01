---
name: ne-pipeline
description: 用于 Team 识别角色、阶段或流水线请求，按授权派发任务、复核交付并处理阻塞和返工。
---

# 团队派发与流程协调

## 适用场景

Team 收到明确的工程任务，需要安排单角色工作、完成正式阶段或在允许范围内推进多个阶段。

## 输入与前置条件

确认用户目标、项目、需求 ID、工作范围和停止条件。关联正式任务前先由用户通过已提供的 CLI 或界面建立需求，并通过 `workflow_gate` 的 `status` 读取状态与 revision。

## 执行步骤

1. 识别工作模式。Role 适合咨询或单角色交付，默认不推进正式状态。Stage 要求关联需求且只处理当前阶段。Pipeline 处理显式跨阶段任务，要按用户指定的 `until` 和轮次停下。
2. 对 Role 或 Stage，用 `role_dispatch` 传入 `role`、`task`、`context`、`expectedOutputs`，按任务绑定 `projectId`、`requirementId` 和 `stage`。仅咨询、评审或起草时，可以在 `context` 引用已有需求和材料，省略绑定字段 `requirementId` 与 `stage`。正式产品任务给出当前要作的业务决定、已确认依据、现有 PRD 路径和停止条件，`expectedOutputs` 包含 `PRD.md`，中间稿按需提供。产品负责 `requirement`，研发负责 `design` 和 `implement`，QA 负责 `test`，DevOps 负责 `release`。
3. 对 Pipeline，使用 `auto_workflow` 的 `request`、`projectId`、`requirementId`、`until` 和 `maxRounds`。在工具支持范围内采用默认 3 轮、上限 6 轮，尊重 Host 的阶段及停止结果。
4. 每轮按工具返回复核文件和证据，再通过 `status` 确认可推进的最新阶段和 revision。执行证据由对应阶段角色通过受控工具获取，阶段提交由有权角色完成。Team 通过只读状态接口协调。
5. 遇到阻塞、待审批、取消、失败、阶段与 revision 无进展或达到边界时停止。将需求、方案或缺陷的返工原因交给有权限的角色，通过 Host 记录目标阶段和原因，并在新版本重新获取受影响的下游证据。

## 工具依赖

Team 使用 `workflow_gate` 读取状态，`role_dispatch` 承担单次派发，`auto_workflow` 承担多阶段协调。可用 `ne-deliverable-review` 核对交付物。v0.1 以发布准备 `release-ready` 为最后交付，部署能力未开放。

## 输出与验收

交付所选工作模式、活动阶段、派发和证据引用、已验证交付物，以及阻塞原因、下一责任角色和恢复条件。正式完成与最终交付类型以 Host 返回状态为准。

## 失败处理

项目或需求未绑定、所需角色工具未授权、阶段不匹配或状态读取失败时记录具体缺口。需要取消或恢复时使用已开放的宿主入口，按其实际结果报告。
