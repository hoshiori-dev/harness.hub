import type { Lang } from "../lib/paths";

const en = {
  siteDescription:
    "Ready-to-use Harness Markdown designs for coding agents. Search entries by project kind, copy a prompt, or download SKILL.md.",
  nav: { spec: "Specification", plugin: "Plugin", github: "GitHub" },
  navLabel: "Main",
  skip: "Skip to content",
  languageMenu: "Language",
  parens: (text: string) => ` (${text})`,
  actions: {
    copy: "Copy Markdown",
    copied: "Copied",
    more: "More page actions",
    menu: "Page actions",
    copyAs: "Copy as Markdown",
    viewAs: "View as Markdown",
    newTab: "opens in a new tab",
    download: "Download SKILL.md",
    github: "View on GitHub",
    source: "View source on GitHub",
    copyFailed: "Copy failed. Open “View as Markdown” and copy the text from there.",
  },
  footer: { source: "Source on GitHub", license: "Apache-2.0 licence" },
  home: {
    title: "harness.hub",
    heading: "Find a Harness Markdown design for your project",
    lead: "Each entry is a Harness Markdown design packaged as a skill directory. Give one to your coding agent as a reference, and let it adapt the design to your project.",
    introHeading: "How entries work",
    intro: [
      "An entry lives under <code>skills/&lt;name&gt;/SKILL.md</code> and records where a coding agent runs, what it reads, how it checks its work, and what needs a person.",
      "Pick an entry close to your project's stakes and team, paste the prompt into your agent, and review its plan before it changes files. For the format specification or the <code>harness-md</code> plugin, visit {specLink}.",
    ],
    specLinkLabel: "Harness Markdown",
    contribute: "Entries are added by pull request to the {link}.",
    contributeLink: "skills directory on GitHub",
  },
  search: {
    label: "Search entries",
    placeholder: "Search entries, e.g. prototype",
    hint: "Press Enter to open the first result.",
    count: (n: number) => (n === 1 ? "1 entry" : `${n} entries`),
    none: "No entries match. Try fewer words or clear the tag filter.",
    empty: "No entries in the hub yet.",
    tagsLabel: "Filter by tag",
    allTags: "All",
    inText: "Found in the entry's text",
  },
  hub: {
    back: "All entries",
    copyFailed: "Copy failed. Use “Download SKILL.md” instead.",
    file: {
      copy: "Copy SKILL.md",
      copyAs: "Copy SKILL.md",
      viewAs: "View SKILL.md",
      more: "More actions for SKILL.md",
      menu: "SKILL.md actions",
    },
    tags: "Tags",
    tagLink: "Entries tagged {tag}",
    license: "Licence",
    version: "Format version",
    basedOn: "Based on",
    files: "Files",
    overview: "Overview",
    sections: "Sections",
    entryLang: "The entry is written in English.",
  },
  prompt: {
    heading: "Use it with your agent",
    lead: "Paste this prompt into your coding agent. The agent reads the entry online, so there is nothing to download. Say what the project is for in the box below before you copy, or type it after you paste.",
    text: (url: string, repoDir?: string) =>
      `Read this file and use it as a reference for this project's agent harness:\n${url}${repoDir ? `\nNon-Markdown bundled files are in the repository:\n${repoDir}` : ""}\n\nIt is a design to weigh, not a list of commands. Check its stated scope and premises against this project and tell me what does not fit, settle the open decisions with me, show me a plan of the files you will create or change, and build only after I approve the plan.\n\nAbout my project and what I need:`,
    ownLabel: "About your project and what you need",
    placeholder: "What the project is for, its language and tools, anything the agent should know",
    copy: "Copy prompt",
    copied: "Copied",
    copyFailed: "Copy failed. Select the prompt and copy it by hand.",
    manual:
      "To work from a local copy instead, download the file from the menu beside the button, save it anywhere, and give your agent its path with the same request.",
  },
  notFound: {
    title: "Page not found",
    body: "There is nothing at this address.",
    home: "Go to the home page",
  },
};

type Strings = typeof en;

const zh: Strings = {
  siteDescription:
    "可直接参考的 Harness Markdown 设计库。按项目类型搜索条目，复制提示词交给编码 Agent，或下载 SKILL.md。",
  nav: { spec: "规范", plugin: "插件", github: "GitHub" },
  navLabel: "主导航",
  skip: "跳到正文",
  languageMenu: "语言",
  parens: (text: string) => `（${text}）`,
  actions: {
    copy: "复制 Markdown",
    copied: "已复制",
    more: "更多页面操作",
    menu: "页面操作",
    copyAs: "复制为 Markdown",
    viewAs: "查看 Markdown 版本",
    newTab: "在新标签页打开",
    download: "下载 SKILL.md",
    github: "在 GitHub 上查看",
    source: "在 GitHub 上查看源文件",
    copyFailed: "复制失败。请打开“查看 Markdown 版本”，从那里复制全文。",
  },
  footer: { source: "GitHub 源码", license: "Apache-2.0 许可证" },
  home: {
    title: "harness.hub",
    heading: "为你的项目挑一份 Harness Markdown 设计",
    lead: "每个条目都是一份打包成 skill 目录的 Harness Markdown 设计。挑一份作为参考交给编码 Agent，让它照着你的项目来调整。",
    introHeading: "条目怎么用",
    intro: [
      "条目存放在 <code>skills/&lt;name&gt;/SKILL.md</code>，写明了编码 Agent 在哪里运行、读什么、怎样检查自己的工作，以及哪些事需要人拍板。",
      "挑一份接近你项目规模和风险的设计，把提示词贴给编码 Agent，先看它的方案再动手改文件。要阅读格式规范或安装 <code>harness-md</code> 插件，请前往 {specLink}。",
    ],
    specLinkLabel: "Harness Markdown 网站",
    contribute: "新条目通过 pull request 提交到{link}。",
    contributeLink: "GitHub 上的 skills 目录",
  },
  search: {
    label: "搜索条目",
    placeholder: "用英文搜索条目，例如 prototype",
    hint: "按回车打开第一条结果。",
    count: (n: number) => `${n} 个条目`,
    none: "没有匹配的条目。条目正文为英文，请试试英文关键词或取消标签筛选。",
    empty: "条目库里还没有内容。",
    tagsLabel: "按标签筛选",
    allTags: "全部",
    inText: "在条目正文中找到",
  },
  hub: {
    back: "全部条目",
    copyFailed: "复制失败，请改用“下载 SKILL.md”。",
    file: {
      copy: "复制 SKILL.md",
      copyAs: "复制 SKILL.md",
      viewAs: "查看 SKILL.md",
      more: "SKILL.md 的更多操作",
      menu: "SKILL.md 操作",
    },
    tags: "标签",
    tagLink: "带有 {tag} 标签的条目",
    license: "许可证",
    version: "格式版本",
    basedOn: "基于",
    files: "文件",
    overview: "说明",
    sections: "章节",
    entryLang: "条目正文为英文。",
  },
  prompt: {
    heading: "交给你的 Agent",
    lead: "把这段提示词贴给你的编码 Agent。Agent 会在线读取这个条目，不用下载任何东西。项目是做什么的，可以先写在下面的输入框里再复制，也可以粘贴之后接着写。",
    text: (url: string, repoDir?: string) =>
      `请阅读下面这份文件，把它作为这个项目 Agent harness 的参考：\n${url}${repoDir ? `\n非 Markdown 附带文件位于仓库目录：\n${repoDir}` : ""}\n\n它是供权衡的设计，不是一串命令。先对照这个项目核对文件陈述的适用范围和前提，告诉我哪些地方对不上；和我一起定下还没定的决定；再给我一份计划，列出你要新建或改动的文件；等我同意之后再动手。\n\n我的项目和需求：`,
    ownLabel: "你的项目和需求",
    placeholder: "项目做什么，用什么语言和工具，还有什么需要 Agent 知道的",
    copy: "复制提示词",
    copied: "已复制",
    copyFailed: "复制失败，请手动选中提示词复制。",
    manual: "想用本地副本的话，用按钮旁边的菜单下载文件，存到任意位置，再把路径连同同样的话交给 Agent。",
  },
  notFound: {
    title: "找不到页面",
    body: "这个地址下没有内容。",
    home: "回到首页",
  },
};

const strings: Record<Lang, Strings> = { en, zh };

export function ui(lang: Lang): Strings {
  return strings[lang];
}
