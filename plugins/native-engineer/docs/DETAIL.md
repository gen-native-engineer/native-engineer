# Native Engineer v0.1.0

Native Engineer 在 DSH Web 中提供一个团队预设和四个岗位预设。需求经过产品、技术设计、实现、测试和发布准备。通过最终门禁后，交付结果为 `release-ready`。

## 安装

首版在 DSH `0.2.1-rc.2` 的 Web Profile 上验证，插件需要 Node.js 22 或更新版本。建议先在独立 Profile 安装。从仓库根执行：

```bash
DSH_HOME="$(mktemp -d -t ne-profile.XXXXXXXX)" bash
# 在新开的 shell 中执行后续命令
dsh plugin --profile web add "link:$PWD/plugins/native-engineer"
dsh web --dump-config
dsh web --no-open --port 0
```

打开 DSH 打印的 URL。安装后，新的会话默认使用 `native-engineer`。如果该 Profile 保存了自定义默认预设，可以在 Web 设置里选中 **Native Engineer**。预设选择器也可直接使用 `ne-product`、`ne-developer`、`ne-qa`、`ne-devops`。在已有的 Web Profile 可通过插件管理器安装同一个本地包目录。

## 初始化项目

先在 DSH 中选择要交付的 Git 仓库根目录，再打开 **Native Engineer** 会话。若会话从仓库内的子目录打开，插件会沿父目录查询，最多查到最近的 Git 仓库根。打开多个仓库的上级目录时，插件不会自动进入子仓库或按需求编号猜测项目。

首次使用时，在目标仓库根创建 `.native-engineer/config.json`。查询需求状态只需要有效的 `projectId` 和已有的需求登记。进入需要运行证据的阶段前，再将 `commands` 配置为该仓库实际使用的单测、构建验证和 QA 测试命令。下面是一个纯 Node.js 项目的配置示例。

```json
{
  "projectId": "example",
  "deliveryMode": "plan-only",
  "commands": {
    "unit": "node --test tests/unit.test.mjs",
    "build": "node --check src/index.mjs",
    "test": "node --test tests/acceptance.test.mjs"
  }
}
```

证据执行使用 DSH 的只读 Shell 沙箱。命令需支持只读验证，依赖安装在创建会话前完成。`build` 应根据项目选择能检查完整构建的命令。会将中断、退出非零、沙箱拒绝或源代码发生变化的验证判为未通过。命令和参与验证的项目脚本应由项目操作者确认。代码指纹涵盖 Git 索引、工作区文件和未被 Git 忽略的新文件，排除流程数据和需求文档。含 Git 子模块的工作树暂不支持生成证据。

项目知识可通过 `docs/INDEX.md` 链接到仓库内的架构、API、业务规则和缺陷文档。项目配置可进入版本控制。建议在项目的忽略规则中加入 `/.native-engineer/requirements/`，它包含运行状态、审计和私有证据日志。

## 创建需求并推进

从插件仓库根运行 CLI，通过 `--project` 指定目标仓库。先查询已有需求。若需求已登记在另一个仓库，请用那个仓库的根目录重新打开会话，CLI 也用相同目录。

```bash
node plugins/native-engineer/src/cli.mjs status REQ-1 --project /path/to/project
```

确认目标仓库且该需求确实需要新建后，再执行登记。

```bash
node plugins/native-engineer/src/cli.mjs create REQ-1 --title '示例需求' --project /path/to/project
```

`PROJECT_NOT_CONFIGURED` 表示项目配置查找未通过，需求状态尚未查询。`REQUIREMENT_NOT_FOUND` 表示已识别项目，但该项目中没有对应登记。右侧看板的「已检查的配置路径」可展开查看搜索范围。

在 DSH 中以目标仓库根创建 **Native Engineer** 会话。正式提交和运行证据需要宿主允许写入该会话的工作区。三种工作模式可以通过以下指令选择：

- Role：`让测试工程师分析当前项目的测试覆盖。` 独立派发不创建需求。
- Stage：`把 REQ-1 当前阶段派给责任角色。` 单次派发只提交当前阶段。
- Pipeline：`把 REQ-1 推进到发布准备，最多派发 5 轮。` 每轮重新检查实际状态。默认 3 轮，最多 6 轮。遇到门禁、返工、阻塞、暂停、子任务失败或无进展时停止。

产品岗位的入口、交付和正式变更流程见[产品角色工作流](product-workflow.md)。

打开会话右侧栏，在面板导航中选 **Native Engineer**，查看阶段、revision、阻塞原因、产物和岗位会话。可用 **Refresh** 重新加载当前会话关联的项目状态。首次使用可点击右侧栏标签区的 **+** 打开面板导航。

### 阶段产物

| 阶段 | 责任角色 | 门禁输入 |
| --- | --- | --- |
| `requirement` | 产品 | `PRD.md`，包含 `scope`、`acceptance`、`risk` 和 `AC-` 编号 |
| `design` | 研发 | `STD.md`，包含 `api`、`data`、`risk` 并引用验收编号 |
| `implement` | 研发 | 当前 Git 源代码指纹及可信 `unit`、`build` 证据 |
| `test` | 测试 | `test-plan.md`、`test-cases.md`、`test-report.md` 及可信 `test` 证据。用例包含 `cases` 并覆盖各 AC，报告包含 `executed`、`defects` |
| `release` | 运维 | `release.md`，包含 `checklist`、`rollback`、`observability` |

交付物放在项目的 `docs/requirements/REQ-1/` 下。章节名用对应表中的英文字段，正文可用中文。测试发现缺陷时，可使用 `workflow_gate` 的 `rework` 回到实现阶段。门禁保留历史并使旧的阶段结果和证据失效。修复后需重新执行验证。

### 管理流程状态

先查最新 revision，然后使用 CLI 暂停、恢复或取消。例如：

```bash
node plugins/native-engineer/src/cli.mjs pause REQ-1 --revision 1 --reason '等候确认' --project /path/to/project
node plugins/native-engineer/src/cli.mjs resume REQ-1 --revision 2 --project /path/to/project
```

暂停会停止后续派发，仍在运行的角色会话可在 DSH 中单独停止。恢复也可解除正式阻塞。审计写入中断时使用 `repair-audit REQ-1 --project /path/to/project` 从权威状态重建审计。遇到遗留 `.write-lock` 时，先确认写入进程已停止，再清除该需求目录下的锁并修复审计。插件禁用和卸载保留项目数据。

## 验证与首版范围

从仓库根运行 `npm --prefix plugins/native-engineer test`。测试覆盖阶段责任与 revision、Git 指纹、产物与 AC、执行日志校验、返工、发布准备和看板投影。

DSH `0.2.1-rc.2` 的宿主集成脚本会新建临时 Profile，验证预设和技能作用域、原生子 Agent 派发、鉴权后的看板接口、执行证据与插件生命周期。脚本使用确定性测试模型和临时 Git 工程。

```bash
set -o pipefail
node plugins/native-engineer/tests/dsh-smoke.mjs "$(command -v dsh)" 2>&1 \
  | sed -E 's/token=[A-Za-z0-9_-]+/token=[redacted]/g'
```

首版用本地 `spawn` 实现固定顺序派发。看板为只读，流程管理走 CLI。实际部署、项目级 MCP 接入、Codex Provider 和 Agent 评测留待后续版本。`inventory-core` 的当前检出只有 README，首次真实业务验收需要包含业务源码的检出。
