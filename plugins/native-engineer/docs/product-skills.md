# 产品经理的五个 Skill

产品经理预设 `ne-product` 按用户当下需要的产物选择 Skill。先从当前项目取得用户、业务对象、规则和约束，再决定要查证、比较或演示什么。下面的例子来自不同产品；可以复用提问方式、比较方法、状态表和验收写法。示例中的角色、数量、日期和权限仅对该例有效。

## 从用户请求选择入口

| 用户请求示例 | 调用 | 最小输入 | 可交付成果 |
| --- | --- | --- | --- |
| “同事想加高级搜索，先弄清楚他上次为什么没找到文件。” | [需求探索](../skills/product/requirement-discovery/SKILL.md) · `requirement-discovery` | 一次经历、原话或已有文档 | `discovery.md` 或会话摘要，区分已知事实、目标、竞争解释和最有区分力的问题 |
| “普通更新太打扰人，直接提及又不能漏，怎么改提醒？” | [产品方案](../skills/product/product-solution/SKILL.md) · `product-solution` | 目标、场景和约束 | `solution.md`，同条件比较可行做法，说明推荐、适用规则和失效条件 |
| “从工单详情返回时，之前的队列和筛选怎么办？” | [交互设计](../skills/product/interaction-design/SKILL.md) · `interaction-design` | 角色、任务和已有行为 | `interaction.md`，定义入口、字段、状态、反馈、权限和恢复路径 |
| “能做一个可改时间的演示，让我们试试相邻的会议算不算冲突？” | [原型设计](../skills/product/prototype-design/SKILL.md) · `prototype-design` | 一个待验证的决定和样例 | `prototype.html` 或指定形态的可运行原型，附独立预期、操作路径与实测范围 |
| “文件提交导出后，下载按钮什么时候可用？把已确定的口径写进原 PRD。” | [需求文档](../skills/product/prd-generation/SKILL.md) · `prd-generation` | 已确认的决定、需求材料或待修订的 PRD | `PRD.md` 或局部修订，规则、可观察结果、现行验收编号及遗留分歧可追溯 |

## 模板与案例

| Skill | 可直接起稿的模板 | 案例中的关键判断 |
| --- | --- | --- |
| 需求探索 | [探索记录](../skills/product/requirement-discovery/assets/discovery.md) | [文档搜索访谈](../skills/product/requirement-discovery/references/interview.md)通过单独改变关键词或搜索范围，区分几种“找不到”的原因。 |
| 产品方案 | [方案与决策表](../skills/product/product-solution/assets/solution.md) | [通知策略对比](../skills/product/product-solution/references/decision-example.md)让三个方案处理同一组事件，核对打扰次数、直接提及的延迟以及整点边界。 |
| 交互设计 | [页面与状态契约](../skills/product/interaction-design/assets/interaction.md) | [工单筛选与返回](../skills/product/interaction-design/references/state-review.md)覆盖旧请求迟到、日期错误，以及返回时工单已移出队列。 |
| 原型设计 | [评审记录](../skills/product/prototype-design/assets/review.md) | 打开[会议时段检查原型](../skills/product/prototype-design/assets/logic-preview.html)，试相邻、重叠一分钟、跨两场和错误恢复。另见[走查与界面对照](../skills/product/prototype-design/references/review.md)。 |
| 需求文档 | [PRD 模板](../skills/product/prd-generation/assets/PRD.md) | [预约规则与导出任务](../skills/product/prd-generation/references/acceptance.md)演示局部改动时如何维护 AC，以及如何区分“已受理”和“已生成”。 |

## 五项能力怎样交接

以会议时段检查为例。这里的首版只检查某一天的固定日程，用户可以在任何一步带着已有材料直接进入。

| 环节 | 交给下一步的具体内容 |
| --- | --- |
| 探索 | “我约不到下一场”至少有两个解释：时间真的占用，或提示没说清冲突对象。拿最近一次尝试核对拟定时段、已有会议和提示，找出用户需要作的决定。 |
| 方案 | 对同一个临界点，比较“下一场可以紧接上一场”与“必须留缓冲时间”。假定业务选择允许紧接，R-01 规定区间含开始时刻、不含结束时刻；有缓冲需求时需另作决定。 |
| 交互 | 用户改时间后，明确标出旧结果；检查成功后显示匹配到的每场会议及重叠范围。结束不晚于开始时，保留输入并将焦点定位到结束字段。 |
| 原型 | 固定两场日程 09:00–10:00、10:30–11:00。同一天输入 10:00–10:30 应可用；改为 09:59–10:30 只与第一场重叠一分钟；输入 09:45–10:45 则命中两场。 |
| PRD | 将 R-01 写入 scope，给相邻、重叠和无效输入分别定义可观察的 AC。例如无效输入不得产生新的检查结果，用户修正后可再次检查。跨日、时区和实际预约是否纳入由本次需求决定。 |

换到内容发布时，沿用同样的提问方式，将“会议区间”换成“发布版本何时可见”，反例换成“定时发布前打开、发布后刷新”。换到审批流，关注谁能触发下一状态、提交成功和审批通过如何区分。输入和断言都来自相应业务。

## 调用与交付约定

- 只需探索时在探索结论结束；已有方案时可直接做交互或原型；纯规则改动可用具体输入输出直接形成 PRD。
- 原型与方案不一致时，先固定相同的输入、版本和规则。业务期望有分歧时回到产品方案；操作、文案或反馈造成误解时回到交互设计。
- 正式需求产物放在 `docs/requirements/<id>/`。宿主读取 `PRD.md` 中的 `## scope`、`## acceptance` 和 `## risk`。中间稿与原型按需引用。产品角色可写项目 `docs/`，原型验证应区分静态核对、脚本验证和浏览器实测。
- 旧名称 `ne-requirement-discovery` 对应 `requirement-discovery`，`ne-prototype-design` 对应 `prototype-design`，`ne-prd-design`、`ne-acceptance-criteria`、`ne-requirement-review` 对应 `prd-generation`。局部修订沿用已有 AC 编号。
- 提交、阻塞恢复和已验收 PRD 的变更步骤见[产品角色工作流](product-workflow.md)。

## 设计依据

附件《产品设计 Agent Skills 调研资料》用于挑选参考方向。下表列出实际核对的原始资料，以及哪些方法进入了本项目。业务示例、角色路由和 DSH 文档契约按本项目设计。

| 能力 | 采用的方法 | 原始资料 |
| --- | --- | --- |
| 需求探索 | 根据手中是原话、旧稿还是冲突记录选择访谈入口。关键术语用业务实例核对，形成“原话、证据、解释、待决问题”记录。 | [Matt Pocock · grill-with-docs](https://github.com/mattpocock/skills/blob/main/skills/engineering/grill-with-docs/SKILL.md) · [Magnus · Product Discovery](https://github.com/magnus919/agent-skills/blob/main/product-discovery/SKILL.md) |
| 产品方案 | 从业务收益、操作成本与数据可得性提出候选；同一组条件比较结果，用反例写出推荐何时失效。 | [Superpowers · brainstorming](https://github.com/obra/superpowers/blob/main/skills/brainstorming/SKILL.md) · [PM Skills · 存量方案构思](https://github.com/phuryn/pm-skills/blob/main/pm-product-discovery/skills/brainstorm-ideas-existing/SKILL.md) · [PM Skills · 假设识别](https://github.com/phuryn/pm-skills/blob/main/pm-product-discovery/skills/identify-assumptions-existing/SKILL.md) |
| 交互设计 | 从任务推导可达状态，标明触发、权限、持久化与恢复；用真实字段检查键盘、提示、表格与窄屏。 | [Magnus · 任务流与状态模板](https://github.com/magnus919/agent-skills/blob/main/product-design-and-ux/templates/task-flow-state-model.md) · [UI/UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/.claude/skills/ui-ux-pro-max/SKILL.md) · [W3C WAI · 表单反馈](https://www.w3.org/WAI/tutorials/forms/notifications/) |
| 原型设计 | 按疑问选择逻辑沙盘、任务流程或界面对照。沿用固定样本，以最终文件检查资源与恢复路径。 | [Matt Pocock · prototype](https://github.com/mattpocock/skills/blob/main/skills/engineering/prototype/SKILL.md) · [Anthropic · Web Artifacts Builder](https://github.com/anthropics/skills/blob/main/skills/web-artifacts-builder/SKILL.md) · [UXLana · Prototype & QA（项目说明）](https://github.com/UXLana/design-skills-pack) |
| 需求文档 | 按首版目标、页面补充或增量修订选择深度，分别核对原型与 PRD，以能区分业务行为的 AC 保留决策依据。 | [PM Skills · Create PRD](https://github.com/phuryn/pm-skills/blob/main/pm-execution/skills/create-prd/SKILL.md) · [Product Design Agent Skills · PRD 与交付审查（项目说明）](https://github.com/emersonchengrs/product-design-agent-skills) · [Cucumber · Gherkin Reference](https://cucumber.io/docs/gherkin/reference/) |
| Skill 格式 | 各目录使用同名 `name` 和能区分任务的 `description`，详细说明在选中后读取。 | [Agent Skills 规范](https://agentskills.io/specification) · [DSH Skills](https://deepseek-harness.github.io/deepseek-harness/en/reference/subsystems/skills) |
