# harness.hub

[English](README.md) ·
[网站](https://hoshiori-dev.github.io/harness.hub/zh/) ·
[格式规范](https://hoshiori-dev.github.io/harness.md/zh/spec/)

`harness.hub` 收集现成的 Harness Markdown 设计。
每个条目都是一个 `skills/<name>/` 目录，主文件是 `SKILL.md`，
写明适合某一类项目的 Agent harness 设计，或者其中明确划出的一部分。

所有条目都遵循 [Harness Markdown 格式规范](https://hoshiori-dev.github.io/harness.md/zh/spec/)，
也可以在 [hub 网站](https://hoshiori-dev.github.io/harness.hub/zh/)上浏览和搜索。

## 条目

| 条目 | 适用于 |
| --- | --- |
| [agent-plugin](skills/agent-plugin/SKILL.md) | 发布 Agent Plugin（含 skills、MCP 服务器及可选客户端组件）的仓库，只覆盖插件层并可与其他条目组合。守住插件隔离、客户端适配、skill 测试、可选规范与代码审查，其余通用层留给项目自行选择。 |
| [code-quality-config](skills/code-quality-config/SKILL.md) | 只覆盖配置与数据文件（JSON/JSONC、YAML、TOML、XML/SVG、INI/properties/.env.example）代码质量的可组合条目。把 Biome、yamlfmt 与 yamllint、taplo、xmllint 及 editorconfig-checker 接进简洁编码规范、Git hook 和 CI 门禁。 |
| [code-quality-core](skills/code-quality-core/SKILL.md) | 可组合的代码质量核心基线，只覆盖这一层：用工具管格式、静态检查与类型检查、公共文档注释与仅说明“为什么”的行内注释、禁止静默绕过、EditorConfig、单一 Git hook 工具以及 GitHub Actions 与 GitLab CI 质量门禁。 |
| [code-quality-cpp](skills/code-quality-cpp/SKILL.md) | 只覆盖 C 与 C++ 仓库代码质量的可组合条目。涵盖 clang-format（基于 Google 风格的 2 空格、120 列默认配置及 C/C++ 指针位置处理）、clang-tidy、编译器告警门禁、Doxygen 注释、pre-commit 或 lefthook 与 CI。 |
| [code-quality-csharp](skills/code-quality-csharp/SKILL.md) | 只覆盖 C# 与 .NET 仓库代码质量的可组合条目。涵盖 CSharpier 格式化、通过 Directory.Build.props 与 .editorconfig 启用的 Roslyn 分析器、XML 文档注释、husky.net 钩子以及 CI 质量门禁。 |
| [code-quality-go](skills/code-quality-go/SKILL.md) | 只覆盖 Go 仓库代码质量的可组合条目。涵盖 golangci-lint v2 格式化（gofumpt、goimports）与静态检查、go vet 与 go build 类型检查、Go 文档注释、nolintlint 约束、lefthook 钩子以及 CI。 |
| [code-quality-markdown](skills/code-quality-markdown/SKILL.md) | 只覆盖 Markdown 文档质量的可组合条目。涵盖 rumdl 检查与格式化、不设固定列宽的语义换行习惯、markdownlint-cli2 搭配 Prettier 的备选方案、EditorConfig、Git hook 与 CI。 |
| [code-quality-python](skills/code-quality-python/SKILL.md) | 只覆盖 Python 仓库代码质量的可组合条目。涵盖 Ruff（v0.16+ 默认规则集）格式化与静态检查、ty 类型检查、Google 风格文档字符串、pre-commit 或 prek 钩子、EditorConfig 与 CI 质量门禁。 |
| [code-quality-rust](skills/code-quality-rust/SKILL.md) | 只覆盖 Rust crate 与工作区代码质量的可组合条目。涵盖 Rust 2024 版 rustfmt 格式化、clippy 与 Cargo 工作区 lint 配置、cargo check 与 rustdoc 门禁、#[expect] 豁免规范、lefthook 钩子以及 CI。 |
| [code-quality-shell](skills/code-quality-shell/SKILL.md) | 只覆盖 Bash 与 POSIX shell 脚本质量的可组合条目。涵盖 Google Shell 风格约定、shfmt 格式化、shellcheck 检查、bash -n 语法校验、LF 换行约束、Git hook 与 CI 门禁。 |
| [code-quality-web](skills/code-quality-web/SKILL.md) | 只覆盖 Node.js、TypeScript、JavaScript、HTML 与 CSS/SCSS 代码质量的可组合条目。涵盖 Biome v2 默认方案、严格 tsc 类型检查、Oxlint 或 ESLint v10 Flat Config 搭配 Prettier 的备选方案、TSDoc/JSDoc、lefthook 钩子以及 CI。 |
| [exploratory-prototype](skills/exploratory-prototype/SKILL.md) | 原型、演示或实验：一个人，Agent 每一轮都有人看着，代码一个季度内就会丢弃。有意做得很薄。 |
| [openspec-sdd](skills/openspec-sdd/SKILL.md) | 面向 OpenSpec 规范驱动开发（SDD）与 CI/CD 归档门禁的可组合设计。覆盖 OpenSpec 流式差分模型、`spec`/`design`/`tasks` 三层修改权限梯度、贴合项目架构的规范目录设计、不留持续红灯的 PR 内归档门禁、对 fork 安全的标签自动化及即用型参考资产，其余通用层留给项目自行决定。 |
| [production-engineering](skills/production-engineering/SKILL.md) | 团队维护多年的生产代码库，改错了会影响用户、数据或资金。harness 的每一层都写全了，并由机器强制执行。 |
| [solo-open-source-library](skills/solo-open-source-library/SKILL.md) | 一位维护者、接受外部贡献的公开库。守住公开 API 和发布，其余地方流程从简。 |
| [spec-kit-sdd](skills/spec-kit-sdd/SKILL.md) | 面向 GitHub Spec Kit 规范驱动开发（SDD）与 CI/CD 就绪门禁的可组合设计，其余通用层留给项目自行决定。默认将 `constitution.md` 设为按情景引导读取知识库的薄索引（也可选用原生完整宪法），区分 `plan`/`data-model`/`contracts` 蓝图改前确认与 `tasks.md` 自由推进的权限，并在 `converge` 后沉淀知识、于 PR 内清理特性目录（也可选留历史快照）；同时提供不报红而拦合并的只读 GitHub 就绪门禁与 GitLab `.post` 检查、可选 Tier 2 蓝图审批锁及即用资产。 |

## 使用条目

1. 先看 `description` 和条目的适用范围与前提，挑一份最接近你项目的条目。
   动手前先核对这些前提：
   前提不对，搭出来的 harness 不是太重就是太轻。
2. 在你的仓库里打开编码 Agent，把条目 `SKILL.md` 的地址交给它，
   说明项目要做什么。例如：
   “这是一个用 Go 写的支付 API，每周部署一次。请阅读
   https://raw.githubusercontent.com/hoshiori-dev/harness.hub/main/skills/production-engineering/SKILL.md
   作为参考，和我一起为这个项目设计 Agent harness。
   提出方案前，先指出它陈述的适用范围和前提有哪些地方对不上；
   写任何文件前，先给我看计划。”
3. 和 Agent 一起核对计划。
   理由在你的项目里成立的决定就保留，前提不合的就改掉，
   计划确定之后再动手搭建。
4. 如果项目涉及多个正交主题，可以组合多个条目一起参考：
   每个条目只做对应主题所需的最小可用约束，
   把主题之外的选择留给项目自身或另一份专门的条目。

因为 `skills/` 下只放条目，仓库里其他位置的 `SKILL.md` 都带有 `metadata.internal: "true"`，
所以 skill 安装器只会列出这些条目。
不过，条目仍然是给你和 Agent 一起权衡的参考设计，不是拿来原地执行的命令。
搭完 harness 之后，条目不必留在你的仓库里；
`SKILL.md` 旁边附带的脚本或模板只是参考副本，由 Agent 按你同意的计划改写进项目，不要原地运行。
条目不依赖任何插件，没见过这种格式的 Agent 凭地址就能直接读懂。

## 条目规则

每个条目都是符合 Harness Markdown 格式的 `skills/<name>/` 目录，
主文件是 `SKILL.md`，旁边配有供人阅读的 `README.md`，也可以放其他文件。
`skills/` 目录下只允许放条目目录，不能放别的东西。
在格式规范之外，hub 还要求以下几点：

- **目录结构与保留文件**：
  每个条目必须在 `SKILL.md` 旁边提供 `README.md`
  （对格式规范的可达性规则豁免，`SKILL.md` 不必反向链接它）。
  `skills/<name>/` 根目录下不能有 `index.html`
  （网站会在这个地址提供条目页面），
  不能有符号链接，不能有以点开头的文件或目录，
  条目内任何位置也不能出现第二个 `SKILL.md`（不区分大小写）。
- **标题与章节**：
  `README.md` 有且仅有一个非空的一级标题（`# Title`），
  `SKILL.md` 的一级标题可选，正文标题结构自由组织；
  因为 hub 中的所有条目本身就是 Harness Markdown，
  `README.md`（以及 `SKILL.md` 若使用一级标题时）的一级标题都应省去 `Harness` 一词（由人工评审把关）。
- **Frontmatter 与元数据**：
  `SKILL.md` 的 `description` 须以 `[Harness Markdown] ` 开头，
  说明适用范围、前提以及何时使用或不使用
  （`[Harness Markdown] <适用范围与前提>. Use when <触发场景>; not for <不适用场景>.`，不超过 1024 个字符）；
  `SKILL.md` 的 frontmatter 里必须有非空的 `license`，例如 `license: Apache-2.0`，
  `metadata.type` 必须是 `harness-markdown`，
  `metadata` 下只允许 `type` 和 `version` 两个键。
  `tags`（必填）和 `based-on`（选填）统一写在 `README.md` 的 YAML frontmatter 中，
  且 `README.md` frontmatter 不允许其他顶层键：
  `tags` 写为全小写、连字符连接的标签 YAML 列表，彼此不重复（例如 `tags: [open-source, library]`）；
  `based-on` 写为带主机名且不含账号密码的 `http://` 或 `https://` URL YAML 列表，彼此不重复。
  `SKILL.md` 不能出现规范未定义的顶层键，也不能使用 `allowed-tools`；
  hub 校验会把剩余的四类格式警告
  （`key-unknown`、`key-allowed-tools`、`link-missing` 以及除 `README.md` 外的 `file-unreachable`）
  一并判为不通过。
- **链接与附带文件**：
  `SKILL.md`、`README.md` 以及它们指向的 Markdown 文件内的相对链接都必须留在 `skills/<name>/` 内并能解析到目标，
  除 `README.md` 外条目里的每个文件都要能从 `SKILL.md` 到达，
  任何相对链接都不能超出条目目录之外。
  引用外部资料（包括本仓库其他位置的文件）时，请写完整 URL 或直接用文字说明。
  `SKILL.md` 旁边的其他文件应紧扣主题，不绑死在单个项目上；
  实在避不开项目信息的地方，要在 `SKILL.md` 里写清楚替换什么、怎么替换。
  网站在 `/skills/<name>/` 把 `README.md`、文件树和 `SKILL.md` 合在同一个页面里展示，
  并只在 `/skills/<name>/` 下直接提供 Markdown（`.md`）文件，
  其他附带文件会在新窗口跳转到 GitHub 浏览。
- **最小约束、可组合性、语言与隐私**：
  所有文件都用英文写作，保持通用，不能包含私有项目名称、主机名、路径或凭证。
  条目应当只陈述满足主题所需的最小可用约束，
  不在主题之外做过度约束（例如绑定特定托管平台或无关的项目管理方式），以便与 hub 中的其他条目组合使用。
  条目可以覆盖整套 harness，也可以只覆盖明确说明的一部分，
  `description` 和 `SKILL.md` 的导言都要写清楚属于哪一种，部分条目还要交代哪些部分留给读者自行设计。
  条目在声明的范围内必须足够完整，让没装插件的 Agent 单凭这些文件就能设计并搭建出对应内容：
  每项决定都要交代理由和前提，文件名、命令、工具和阈值只作示例，不能代替决定本身。
  条目从 `SKILL.md` 的地址就能直接使用，不要指示读者把它保存到哪里或何时删除。

## 贡献条目

新增条目或修改现有条目直接提交 pull request 即可，不需要先开 issue。
合并前要满足两个条件：校验器全部通过，且维护者评审过实质内容。

评审主要看实质内容：
新条目应当面向现有条目覆盖不到的一类项目，做出不同的设计决定，而不是把同一套决定换种说法。
如果能在 pull request 里说明这份设计适用于哪类项目，
以及让 Agent 照着搭建后你调整了哪些地方，会更有助于评审；
仅在项目本身已经公开时再附项目名称。

在仓库根目录运行下面的命令，可以在本地检查所有条目：

```sh
just hub-check
```
