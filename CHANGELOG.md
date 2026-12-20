# CHANGELOG

按 [Keep a Changelog](https://keepachangelog.com/) 与 Conventional Commits 组织。日期用 ISO 8601。

## [Unreleased]

## [0.1.71] - 2026-12-20

### Fixed

- **在目录树中打开右键菜单后，可以继续切换标签和筛选文件。** 修复了文件和 GIT 审查面板在这些操作下可能导致整个窗口卡住的问题。右键点击固定在列表顶部的目录时，搜索框也会保留输入焦点。
- **重命名时滚走再回来，输入的文字和光标位置都会保留。** 修复了在较矮的面板里重命名多层展开的目录时窗口可能卡住的问题。如果刚开始重命名就切换了标签，切回来可以直接输入新名称。

## [0.1.70] - 2026-12-19

### Fixed

- **界面卡住时，可以保留终端会话并重新加载窗口。** Pier 检测到窗口长时间无响应时，会询问你要继续等待还是重新加载。重新加载后，可以接着使用仍在运行的终端、智能体和任务。尚未保存的编辑可能丢失，默认会继续等待。
- **拖到新窗口的终端在恢复后仍能正常操作。** 重新加载后可以继续在这个窗口新建和关闭标签。即使刚打开终端就遇到界面卡死，恢复时也会找回仍在运行的终端标签。
- **切回文件时，能看到后台工具写入的最新内容。** 已删除的文件重新出现时，Pier 会重新检查磁盘内容。选择保留自己的编辑后，切换标签不会再为同一次外部修改反复提示。
- **切换源码文件和滚动大文件时更流畅。** 编辑器减少了缩略图和折叠代码的重复着色，批量修改或删除文件时，目录树也减少了重复刷新。

## [0.1.69] - 2026-12-14

### Fixed

- **Markdown 代码块带参数的语言标记现在也能正常高亮。** Rust 文档里常见的 ```` ```rust,no_run ````、`rust,ignore`，以及 `ts{1,3}`、`ts:app.ts` 这类写法，以前整块显示为纯文本；现在会按前面的语言名着色，代码块顶栏仍保留完整标记，`text`、`plaintext` 这类显式纯文本标记不受影响。

## [0.1.68] - 2026-12-13

### Fixed

- **Markdown 里的 Rust、Go、TOML 等语言的代码块现在也有语法高亮。** 此前只有 TypeScript、JavaScript、Python、JSON 这类常用语言会着色，其余语言整块显示为纯文本；现在代码块标了语言就按当前主题着色，标记认不出时仍按纯文本显示。

## [0.1.67] - 2026-12-09

### Added

- **Markdown 文件开头的元数据不再变成横线和巨型标题。** 以前预览会把 `---` 之间的 YAML 当成一条通栏分隔线加一个装满字段的大标题，还会出现在大纲、搜索和评论里；现在这些字段显示为预览顶部的一张只读卡片，按源码顺序列出全部字段，嵌套内容以紧凑 YAML 展示。元数据不再进入大纲、搜索和评论，但仍保留源码位置：色条照常画在卡片上，`⌥+双击` 跳回源码首行，阅读位置也能记住。

## [0.1.66] - 2026-11-26

### Fixed

- **后台子智能体运行期间，面板状态不再提前显示空闲。** Claude Code 把任务交给后台子智能体后会继续等待它们完成（终端显示 `Waiting for N background agents`），但 Pier 之前在主回合结束的瞬间就显示空闲；现在会一直保持忙碌，最后一个子智能体结束才回到空闲。子智能体迟到结束、跨回合结束时同样能正确收尾，不会卡在忙碌。

## [0.1.65] - 2026-11-26

### Fixed

- **触摸板滑到 tab 条两端不再回弹。** 之前横滑到最左或最右，标签会自己弹回去或反向位移一段；现在滑到头就停住，纵向 tab 条同样处理。
- **标签悬停提示贴近标签条。** 提示气泡与箭头不再离标签条飘远，读数与观感一致。

## [0.1.64] - 2026-11-23

### Fixed

- **通知提示恢复成一层叠放。** 同时到达多条时只显示最新三条，悬停才逐条展开，不再把整列排开挡住界面；被压住和已隐藏的条目不再抢 Tab 焦点，也不会在终端上留下点不到的命中区。窗口较窄时，右侧消息卡片整体下移，不再和中间的确认提示相撞。
- **Git 审查树首次点击文件不再偏移。** 目标上方的文件展开后会把列表推走；现在首次点击同样落准，你手动滚动时自动定位会立即让位。
- **Markdown 色条的悬停提示跟着指针出现。** 提示不再飘到别处，并始终留在预览范围内；移开色条、滚动或按下鼠标即关闭。

## [0.1.63] - 2026-11-20

### Fixed

- **智能体面板可以正常移到其他窗口了。** 之前移动会提示「无法移动到该窗口」并留下原标签；现在目标窗口接手后，原窗口的标签正常关闭。
- **Pi 的状态不再莫名空白。** 如果 pi 自己的设置关掉了 Pier 的状态扩展，设置 → 智能体 → Pi 会直接说明原因，并告诉你怎么重新开启。

## [0.1.62] - 2026-11-18

### Fixed

- **拖拽标签到终端面板上下左右时，落点预览恢复为真正的半透明高亮。** 半透明填充和 1px 边框改由终端合成层绘制，终端内容继续透出；同窗拖拽与跨窗移动都生效。
- **Git 审查里的图片预览过期后会自动重签。** 图片票据十分钟过期后，重新打开或滑动预览不再永久停在加载失败。
- **toast 的状态图标不再被 Sonner 的负边距挤偏。** 成功对勾、信息、警告、错误与加载图标回到图标槽正中。

## [0.1.61] - 2026-11-16

### Fixed

- **切回 Markdown 标签不再整篇重解析。** 预览隐藏后重新显示时复用已解析的文档，长文档来回切换更跟手，也不再反复占用内存。
- **看很多 Mermaid 图表时内存不再一路涨。** 已渲染图表缓存增加总量上限，超出后按最旧淘汰，长时间浏览仍保持稳定。

## [0.1.60] - 2026-11-15

### Added

- **在 Files 里直接查看 PDF、Word 和 Excel。** 双击 `.pdf` / `.docx` / `.xlsx` 就在面板内只读打开：PDF 可以翻页、缩放、适合宽度，页内链接照常可点；Word 按原版式排版（复杂版式可能与原文件不同）；Excel 保留多张工作表、数字格式和文档自带列宽，列宽能拖动并按工作表记住，单元格可直接复制。PPTX、旧版 `.doc` / `.xls` 与加密文档会说明原因，并给「在默认应用中打开」入口；超过 64 MB 的文档同样给出明确提示。

### Fixed

- **预览时文件被改写，会提示你查看当前版本。** 读取过程中文件发生变化与文档超出大小上限现在是两种提示：前者给「重新加载」，不再把过期页面当成最新内容。
- **删掉的文档标签还在，并继续显示最后一份预览。** 文件从磁盘删除后不再整页变空或显示读取失败；上方保留已删除提示，恢复文件后可再次预览。
- **压在终端上的搜索条、菜单和补全列表恢复正确的圆角与阴影。** 浮层外观改为从真正绘制的卡片采样：圆角、投影和淡入淡出与画面一致，胶囊不再露直角，菜单不再「有角无影」。
- **在标签条上滚动滚轮不再把标签行拉出弹性回弹。** 标签条不是内容滚动面，滚到尽头即停；溢出计数（▾ N）等手势停止后更新一次，滚动中不再来回跳。

## [0.1.59] - 2026-11-12

### Fixed

- **打开设置或确认弹窗时，终端不再整块消失或露出边缘残影。** 蒙层只负责输入捕获，终端按同色压暗而不是被挖空；圆角卡片之外的四个角挖回底色，卡片外扩阴影改由合成层下方单独绘制，终端边缘不再出现被裁掉的黑边或亮边。淡入淡出只改变透明度，弹窗全程静止，避免快照管道跟不上。
- **工作台标签条横向滚到窗口边缘不再回弹，溢出计数也不再抖动。** 标签条不是内容滚动面，横向到边即停；溢出计数（▾ N）改用等宽数字，位数变化时宽度保持稳定。

## [0.1.58] - 2026-11-09

### Fixed

- **智能体在后台开出的分屏不再停在 `Last login` 空壳。** 分屏会话在窗口身份不一致时会被当作已消失并重建映射，刚开出的队友面板失去关联，进程没有启动；现在存活判断不确定时保留映射，后台分屏立即启动，失败占位会回收。
- **跨窗定位智能体会话不再丢失。** 宿主命令此前混用 Electron 窗口 id 与内部窗口 id，可能把面板定位到错误窗口；现在统一归一化为内部窗口 id。
- **打开设置或确认弹窗时终端不再消失。** 弹窗遮罩此前被当作可绘制区域回填终端洞，不透明背景下终端整块被抹掉；现在遮罩只负责输入捕获，弹窗卡片单独显示在终端之上。

## [0.1.57] - 2026-11-09

### Fixed

- **在 Files 里预览网页不会再盖住终端。** 带玻璃或模糊效果的 HTML 页面会把自己的图层压到终端画面上，出现内容重叠与残影；现在终端画面始终位于最上层，网页只在分栏线、浮出的标签组、补全列表等真实控件处显示，终端本体不会被覆盖。
- **终端状态栏不再叠出上一帧的文字。** 缩放窗口或局部重绘时，底部状态行的芯片会短暂出现两份，旧的那份是上一帧残留；现在重绘前先铺平底色，状态行只保留当前内容。

## [0.1.56] - 2026-10-28

### Fixed

- **后台创建的终端不再停在空白占位壳。** 智能体委派在后台开出的终端面板此前要等到一帧可见画面才开始启动，隐藏面板永远等不到，切过去只看到占位；现在后台创建即启动，打开就是可用的终端。可见的分屏、还原标签与跨窗转移仍等真实帧，不再闪现未排版画面。

## [0.1.55] - 2026-10-27

### Fixed

- **打开仓库不再往你的项目里留下 `.pier/` 目录。** 此前 Pier 把工作树的本地标识记录写在所打开仓库的主目录下，非 Pier 项目也会多出一个未跟踪目录；现在这份记录存进 Pier 自己的用户数据，按主仓库分开保存，项目目录保持干净。

## [0.1.54] - 2026-10-27

### Fixed

- **Markdown 里的 Mermaid 图表不再误报无法渲染。** Mermaid 输出的是 HTML 序列化片段，此前的解析器按 XML 读取，浏览器补全的 `<br>` 会被当成格式错误；现在按 HTML 解析，合法图表正常显示。
- **文件树里的 Git 忽略项重新淡化。** 打开「显示忽略项」后此前不再加载忽略索引，忽略项与普通文件看不出区别；现在忽略项保持淡化并显示 Git 状态标记。

## [0.1.53] - 2026-10-26

### Fixed

- **SVG 图片在滑动 / 洋葱皮对比下不再消失。** SVG 没有像素头，此前尺寸被当成未知并兜底成 1×1，整张图缩成一点；现在从根标签的 `width` / `height` / `viewBox` 读出固有尺寸，支持只写 `viewBox`、带单位（pt / mm / in 等）与科学计数法的写法。

## [0.1.52] - 2026-10-26

### Changed

- **卡死前的主线程阻塞有记录了。** 超过 200ms 的主线程任务会作为独立面包屑立刻落盘，连续多只保留最新几条并合并计数，卡住时可以看到「是谁占了主线程」。每条记录同时带上 main 侧读到的界面 CPU 与内存，用来判断卡死前资源是不是在爬。
- **无响应诊断的采样预算放宽。** 采样时长从 1 秒延长到 3 秒、总等待从 2 秒放宽到 6 秒；此前进程卡在 GC 里时采样器还没挂上就被结束，栈文件是空的。采样器的错误输出现在单独记录，便于区分「采样太慢」和「无权采样」。

### Fixed

- **`⌘W` 关闭的是你正在操作的那个标签。** 键盘焦点停在某个标签上时，`⌘W` 关闭这个标签，而不是旁边被选中的标签；命令面板、设置、确认弹窗等阻断型浮层打开时，`⌘W` 不再关闭浮层后面的面板或窗口。点击不会移动键盘焦点的控件后，`⌘W` 也不会关掉上一个面板。
- **采样窗口内先恢复、又卡死的窗口仍会被救回来。** 此前只要收到一次「已恢复」就当作本次无响应处理结束，采样期间再次卡死的窗口会被留在冻结状态；现在按采样结束那一刻是否仍无响应决定。同一窗口的多次无响应也改为串行处理，不再并行采样、把同一次事故拆成两段。
- **界面卡死时不再把不存在的栈文件当成成功。** 采样器在写不出文件时仍会正常退出，此前会被误记成「已保存栈」；现在以磁盘上确有文件为准，写不出就如实记成失败。

## [0.1.51] - 2026-10-23

### Fixed

- **多个变更面板时，右键展开 / 折叠目录只作用于你点的那一个。** 同一窗口拆出多个「变更」面板时，右键菜单此前可能落到最近打开的面板上；现在按面板与审查范围定位到发起菜单的那棵树。树暂时不可用时给出提示，不再静默无反应。

## [0.1.50] - 2026-10-22

### Added

- **打开装着多个仓库的父目录时，每个仓库按自己的规则收起文件。** 文件面板在展开目录时识别其中的 `.git`，子仓库的 `node_modules`、构建产物等按该仓库自己的忽略规则隐藏，变更标记按各自仓库显示。「转到文件」进入子仓库时同样使用该仓库的忽略清单。

### Fixed

- **大目录不再周期性整树重读。** 系统文件监听建不起来时，文件面板与已打开的文档按退避节奏做兜底刷新，不再每个轮询周期重读整棵树和全部文档；监听恢复后回到即时刷新。

## [0.1.49] - 2026-10-21

### Fixed

- **大改动审查不再把 diff 高亮回退到 renderer 主线程。** worker 超时或不可用时，超过 16 个文件或 256KB patch 的审查面保留 worker（最长等 30 秒）；仍失败则显示可重试错误，不再 inline 重做并拖死界面。无响应诊断新增 renderer CPU / 内存、崩溃前 `sample` 栈和 diff worker 失败面包屑。

## [0.1.48] - 2026-10-20

### Added

- **CSV / TSV 表格预览与编辑。** `.csv` / `.tsv` / `.tab` 默认打开为表格，可在表格与源码之间切换；支持单元格编辑、行号/列标右键增删、撤销重做、首行表头与分隔符切换。编辑只替换被触碰单元格的原文区间，未改动的引号、换行与其它字节保持原样；大文件自动降级为只读预览。

## [0.1.47] - 2026-10-19

### Added

- **`.mermaid` / `.mmd` 文件直接看图表。** 文件面板打开这类文件时默认显示渲染后的图表，可随时切回源码；渲染、纸面配色与全屏查看沿用 Markdown 里的 Mermaid 围栏，语法写错时给出可重试的失败提示。

### Fixed

- **终端里 ⌘C / ⌘V / ⌘A 恢复生效。** 应用菜单的复制/粘贴/全选角色会把这些组合派发给当前 first responder，而原生终端的 first responder 由渲染层状态异步移交；交接完成前菜单会先消费 ⌘C 并复制空的 web 选区，终端选区始终没被复制。现在终端拥有键盘时由事件路由先按键盘归属执行对应剪贴板动作，不再依赖 first responder 时机；web 侧快捷键与菜单行为保持不变。

## [0.1.46] - 2026-10-01

### Fixed

- **冲突审查恢复连续多文件列表。** 与普通差异共用文件头、折叠和滚动；点击侧栏只定位，不再切成单文件查看。窄窗优先保留文件名，状态说明先截断。文件级解决动作移入既有右键菜单，不新增按钮条；版本比较直接复用普通差异正文，消除嵌套布局与重复留白。解决后只移除对应冲突。
- **冲突正文同步实时状态。** 主题切换更新已显示的正文；接受变更与右键解决共用写入权限，成功或失败均在重新读取变更后才恢复操作，避免同时写入。
- **解决冲突保护外部修改。** 接受变更、选择版本与暂存都校验正文和索引身份，过期操作显示可重试提示，不覆盖外部编辑。接受变更采用安全的原子写入；删除冲突不再因重复暂存失败。补齐真实宿主命令声明，无法读取的冲突也不会阻断整份审查。
- **冲突解决补齐边界保护。** 索引中文件权限或类型改变时拒绝过期操作；子模块与大二进制文件可正确选择版本，大量长路径冲突不再导致审查加载失败。临时写入文件被替换或篡改时保留原文，不删除其他进程的替换文件。
- **智能体旧完成记录不再干扰新提问。** 提交新提问、等待会话记录定位时，历史完成消息不会抢先结算当前会话；其他会话仍正常更新，新的完成消息照常生效。

## [0.1.45] - 2026-09-23

### Added

- **运行任务带上准备命令。** 有 mise 配置时可以信任并安装工具链；有 package.json、Composer、uv 或 Poetry 时可以安装依赖。本机没有对应程序时，这些命令不会出现。

### Changed

- **运行任务不再列出 Zed 的任务。** 已经开着的终端还在，只是不再带这条任务记录。

## [0.1.44] - 2026-09-22

### Added

- **审查冲突一次只看当前文件。** 合并更改选中一项；带标记的冲突可以在这里接受并暂存。工作区文件不在、两边又能读成文本时，正文是当前侧对传入侧的差异。文件太大、编码不对或读不出来，且文件还在时，主按钮是打开文件。

### Changed

- **审查先显示改动块。** 点开折叠的未修改行时再读取全文。侧栏已经换过时，正文等列表刷新，不再拿过期索引重试。

## [0.1.43] - 2026-09-16

### Added

- **fx 智能体支持。** 新 agent `fx`（https://fx.sh）：目录探测、启动、one-shot（`fx ask`）、MCP/skill 发现、安装与更新源。Grok 插件切换账号时可同步订阅凭证到 `~/.fx/grok-auth.json`（仅登录类 OIDC 账号）。
- **fx Herdr 状态通道。** 宿主冒充 Herdr multiplexor，fx 经 Unix socket 上报 idle/working/blocked；socket 按实例 userData 隔离、多窗同名面板 fail-closed、仅 fx 面板注入归属 env、ingest 要求 OSC 已点亮 fx。

### Fixed

- **peer-sync 目标泛型化。** Codex/Claude 保持本地窄目标集，Grok 独享 fx 目标；共享 `PeerAvailability.fx` 可选，旧快照兼容。
- **Grok remaining-resets live fixture 过期刷新。** token 2026-09-12 过期导致 4 用例失败，重建 2030 到期同形 fixture。
- **fx skills 重复发现语义修正。** fx 同时读 `.agents` + `.claude`，无确定性裁决，duplicate-discovery 按 multi-root-scan 上报。

## [0.1.42] - 2026-09-11

### Added

- **Canvas 交互流程图。** 作者只写泳道、步骤和连线；宿主校验后画出主路径、旁路、返回和失败线。泳道是带顶栏的框，可叠阶段、组框和由节点种类派生的图例；静止时主路径更粗、恢复带可见；指针移上去时，相关连线沿方向流动。
- **Canvas 界面流程。** 多屏路径只写帧表；宿主画出折线、起点旗、图例和标签位置。
- **删除文件后，已打开的标签还在。** 正文继续显示，上方一条提示；保存会按原路径重建。只因删除产生的差异不亮未保存圆点，关标签也不再问要不要保存。
- **文件树和审查树支持高亮多选。** 选择是集合，激活是单点；右键点在选中项上对整集操作。

### Changed

- **Canvas skill 模板与提示词去重。** 每种壳 / 配方一份 starter（组件目录直接看物料画布，不再另做 kit 模板）；规则只写在 SKILL、对应 reference 或 pack 里。
- **Markdown 和画板里的流程图跟纸面颜色一致。** 分组、节点和连线默认跟文档纸面走同一套颜色。

### Fixed

- **macOS 不再弹出用不到的屏幕录制、相机、麦克风和蓝牙。** 启动与日常不会再问这些权限；正式包也不再带 Electron 默认的采集用途说明。若旧版本曾经授权屏幕录制、更新后仍弹：完全退出 Pier，在系统设置里把该开关关掉再打开后启动。新版本不再需要屏幕录制。
- **流程图按正确顺序画：折线在卡片下、悬停是光晕、恢复带不再给连线染色。**
- **关闭终端后释放增强输入的草稿和附件。** 收起输入框、切换标签仍保留未发送内容；确认关闭终端后清除正文、编辑快照、评论和附件，并立即释放尚未执行的附件操作，即使前一个文件请求仍未返回。迟到的结果不影响新打开的终端；成功移到其他窗口后，原窗口也会释放这些输入数据，不关闭正在运行的终端。
- **重新打开增强输入后，附件和发送结果不再干扰新草稿。** 文件选择和粘贴完成后会写入当前输入框，收起期间完成的内容会在重新打开时恢复；旧消息发送完成不会清空后来编辑的内容，也不会关闭新打开的输入框。发送期间禁止重复提交，正文仍可继续编辑。
- **过期的 Grok 会员不再显示成当前有效。**
- **重启后 Grok 终端不再丢颜色。**
- **大审查树和变更对比可以正常滚动。**
- **把标签复制到其他窗口时，原来的源标签还在。**
- **打开 Markdown 时回到上次阅读位置。**
- **智能体停掉后终端画面还在。** 停止智能体或进程退出后，终端内容仍留在面板里。

## [0.1.41] - 2026-09-06

### Fixed

- **增强输入发送长中文不再在智能体里出现 `���`。** 终端写入按字符边界分块，不再把一个汉字切进两次写入（Cursor 等逐块解码的智能体受影响）。
- **重启后文件树记住展开状态。** 持久化的展开目录在首次绘制前恢复，不再闪成全折叠。
- **文件面板空态真正居中。** 隐藏的文件树不再留下不可见占位挤压布局。

## [0.1.40] - 2026-09-06

### Added

- **终端支持原生滚动到底。** `Cmd+↓` / `Cmd+End` 可在无 shell 提示符标记的界面里回到底部。
- **Files 本地 diff 速览。** 从源码 gutter 与 Markdown 变更色条可直接打开当前文档的局部修改预览。

### Changed

- **终端状态栏 git 芯片标题统一用全大写 GIT。**
- **多智能体启动命令补充 yolo 直启参数。** 覆盖 Droid、OpenCode、Kilo、Mimo Code 与 OMP。

### Fixed

- **文件树切换更改后不再滚动冲突与抖动。**
- **Grok 账号不再出现邮箱溢出与会员状态残留。**
- **任务引导改为连接 Linear / Jira，而不是粘贴不透明令牌。**
- **审查树拖到最大宽度时不再被分隔把手挤窄。**

## [0.1.39] - 2026-09-04

### Added

- **终端里点到的文件在 Pier 中打开。** 源码和文本进 Files 面板；网页和邮件仍走系统。
- **窗口标题按工作区身份区分。** 同名项目会带上分支、父目录或已钉住的标签名；「移动到其他窗口」用同一套名字。

### Changed

- **右键菜单少了多余分隔线。** 拆分、聚焦和会话动作并进同一组。
- **新建菜单把其余入口收成「工作区」。** 运行和智能体仍单独成组。

### Fixed

- **预览字号控件不再半透明模糊。** 叠在终端上不会留下残影。
- **拖完面板后透明叠层不再挡住点击。**
- **方向键不再把终端视口一下子跳到底部。**
- **Codex 续费后不再把旧到期日当成已过期。** 接口暂时没带回会员位时，也不会把已停用成员重新点亮。

## [0.1.38] - 2026-09-04

### Fixed

- **设置里不再出现两个分屏插件。** 已更名的「工作台分屏」从官方目录下架，只保留「智能体分屏」。

## [0.1.37] - 2026-09-03

### Added

- **Markdown 和审查里能预览 SVG。** 规范的 SVG 当作图片打开，不再落到二进制提示。
- **图表预览用同一套官方引擎。** Markdown、全屏和画板共用主题与源码整理；放大缩小时用点阵减轻负担。

### Changed

- **设置里的 MCP 页改成跨智能体清单。** 按 Pier 托管 / 项目内 / 用户配置分组，标明谁能用、谁还没有，以及本地进程或远程。智能体带名称，避免把 Grok 的 X 图标读成失败。`pier-memory` 在仓库项目里打开项目记忆。Pier 仍不改这些文件、不启动这些服务器。
- **打开家目录里的 MCP 配置不再出现空白页。** 工作区外的文件会显示真实路径和正文，不会伪装成当前项目里的 `config.yaml`。
- **新建菜单保持稳定目录。** 页脚「管理智能体…」贴着弹层；命令和技能搜索按同一套排序。
- **文件面板图片预览不再预留全屏标题带。**
- **手机 Web 壳改成远程驾驶舱样式。** 会话、审查和主机入口按驾驶舱信息架构重排。

### Fixed

- **长时间开着应用后内存不再持续上涨。** 画布和积木热更新会拆掉上一版运行环境；用量请求不再为每次挑战开隐藏窗。
- **多个可见终端不再被反复重插。**
- **终端滚动条裁切对齐系统公式。**
- **把标签撕到新窗口时不再把预热窗当成已有目标。**
- **画布源码里的 `pier/canvas` 模块能被语言服务解析。**

## [0.1.36] - 2026-09-02

### Added

- **任务跟踪面板。** 官方插件把 GitHub、Linear、Jira 的事项放到项目面板和画布上。Linear / Jira 按工作流分列并可记住拖放顺序；GitHub 仍按指派归列。
- **手机可在非局域网连回电脑。** 配对后经会合云和推送唤醒 Mac，不必跟电脑同一网段。
- **把标签拖出窗口。** 拖到 Pier 外面时来源标签立刻收起，目标窗预热后出现，不再弹回或先空白等一会儿。
- **审查冲突与普通对比同一套视图。** 未修改行可展开；文件级冲突仍显示工作区正文和决议按钮。
- **Markdown 预览左侧显示相对 HEAD 的变更条。** 细槽对齐源码审查，不挡住评论和大纲。
- **Markdown 表格列宽可拖、按表头记住。** 改单元格不丢列宽；松手才保存，Escape 取消。预览右键可跳回源码。
- **画板记住你看的位置。** 平移或缩放后按世界坐标中心回忆；图片、图表、Markdown 和画板共用同一套缩放控件。
- **复制路径拆成独立菜单项。** 文件标签、树和搜索可复制路径或相对路径，并显示对应快捷键；编辑器和审查对比仍复制带范围的路径。
- **右键菜单按表面排主工作。** 审查树暂存优先；终端查找和清屏不跟复制粘贴抢第一组。
- **编辑器 ⌘D 继续选下一处。** 与 VS Code 一致；分屏快捷键只给终端。
- **根 README 支持中英日韩。** GitHub 默认仍是简体中文；顶部可切换 English、日本語、한국어。
- **CLI 使用手册支持中英日韩。** GitHub 入口 `.pier/canvases/pier-cli-user-manual/README.md` 默认仍是简体中文；顶部可切换 English、日本語、한국어。应用内 Canvas 仍为中文。

### Changed

- **`/pier-canvas` 未指定壳时由智能体按 skill 推断。** 宿主只注入 `locale=`，不按关键词打 `mode` / `recipe` / `content`。界面稿走画板，决策稿走阅读流；显式参数仍优先；光敲 `/pier-canvas` 仍是决策稿。
- **设置里插件行和语言服务更短。** 插件行只留名称和操作；语言服务改成竖向清单，下一步是安装。
- **命令面板和设置里的 git 分组写成 GIT。** 插件名、设置标题、命令分组和命令前缀统一。

### Fixed

- **画板编译失败改成空态。** 改文件后热更新仍失败时不再把警告盖在上一版画板上；还能预览时的警告、保存失败、工作区外路径、审查部分结果改成贴着面板顶边的一条提示。
- **浅色台面上的画框标题可读。** 画框的名称和说明按台面亮度换墨色，不再套宿主深色主题的白字。帧里的产品界面仍跟应用主题。
- **文件、git 和终端的实时更新不再丢。** 目录风暴时仍能跟上；终端状态转发不再被队列丢掉。
- **目录后来才变成仓库时，状态栏会补上 git 信息。**
- **在审查里运行任务不再抢走当前面板。** 后台跑、进度叠在原面板上。
- **提示气泡的小三角不再缩成一个点。**
- **命令列表只有一项时不再套分组标题。** 命令面板空态把常用项收到「最近」。
- **粘贴绝对路径不再被拼进当前目录。** 行为对齐 VS Code / Zed。
- **中文输入法回车不再把候选写成乱码。**
- **终端划选不再覆盖系统剪贴板。** 划选进私有剪贴板；复制、粘贴、全选不再被键盘门禁吞掉。
- **跨窗口复制后粘贴不再是空的。**
- **系统外观变化会立刻应用到窗口。**
- **关掉一组面板后焦点留在最近用过的那一组。** 不再跳到左上角最早那组。
- **Kimi 在空回合失败后能恢复状态。** 授权请求会进入等待。
- **智能体更新超时不再弹出 npm 杀进程原文。**
- **项目记忆不再把已写好的 TOML MCP 项误报成部分连接。**
- **手机返回键回到来源会话。** 多窗口不再绑错终端；工作台终端标题跟桌面标签短名一致。
- **设备被撤销时手机会直接提示，不再显示成泛化断线。** 同一台机器的局域网和会合云条目会合一行。

## [0.1.35] - 2026-08-31

### Added

- **审查里能打开项目目录。** 变更树、对比和审查标签右键可打开 Files 的项目目录标签（只含目录树），定位到这次审查的 git 根；不抢审查主点击，顶栏也不加芯片。
- **提交选择器支持连续范围。** Changes 顶栏「提交」：勾一个立刻审这一份；再勾另一个以刚才那次为原点，审连续净变化。只点左侧勾选列。
- **macOS 系统权限说明与恢复入口。** 访问桌面、文稿、下载时系统会说明用途；被拒绝后文件树和恢复的标签会指向「隐私与安全性 › 文件和文件夹」，而不是一串错误码。

### Changed

- **产品前门先讲场面。** 根 README 和官网：几个终端谁在等你；文件、编辑、Git 在同一窗口。Canvas 页面可用，看板和运行图还在做。不宣称已经替代 VS Code。插件写当前范围，不把第三方市场写成永远不做。
- **Canvas 模板改成示范级。** 阅读流、画板流和看板模板打开即可对照两种画布模式，不再是空壳。
- **项目记忆覆盖更多 MCP 客户端。** 官方 MCP 发现面里的客户端都会登记项目记忆（含 Grok）。
- **标题栏智能体计数可悬停看说明。** 与通知铃铛一样，悬停显示列表名称和快捷键。
- **Markdown 图预览跟阅读纸面。** 图表落在阅读纸上；宽屏版心为默认。
- **文件与 git 审查共用树宽。** 两边侧栏宽度一起记、一起拖。

### Fixed

- **确认提交时显示进行中。** 点提交后按钮进入等待，避免连点。
- **审查顶栏提交只保留文字。** 去掉按钮上的图标。
- **把面板移到另一窗口后聚焦目标窗。**
- **面板标签两侧悬停不再露出刻度。**
- **智能体回合结束不再被旧日志带偏。** 按原生回合身份记账，只有新工具开始才重新打开回合；丢掉图形启动器泄漏的钩子事件。
- **智能体名称显示正确。** Crush、Kilo Code 不再用错标签。
- **pi / kimi 能按原生会话接着聊。**

## [0.1.34] - 2026-08-30

### Added

- **设置里可开启接收候选版本。** 设置 → 更新新增「接收候选版本」开关（默认关闭）：开启后可在正式发布前收到候选版本，正式版发布后自动替换；普通用户不受影响。
- **把面板移到其他窗口。** 标签右键：两个窗口时直接移到另一窗口，多个窗口时从子菜单选目标。
- **命令行打开目录与文件。** `pier .` 与路径简写会聚焦已有工作区，或在编辑器打开文件（支持 `:行[:列]`）。
- **从审查页确认提交。** 命令与未提交审查共用同一入口，用确认卡提交当前更改；勾选不记住上次，也不回写「提交后推送」。
- **工程任务与文件图标更全。** 识别 Dart / CMake / Python / Go / Maven / Gradle 等工程文件并提供内置任务；Dart 优先工作区 FVM SDK。

### Changed

- **宿主发布增加候选版路径。** 常规发版先打 `vX.Y.Z-rc.N`（GitHub prerelease，不占 Latest、不发博客）；观察期后晋升正式 `vX.Y.Z`。显式触发「直接发布」可跳过候选。详见 `docs/release.md` 与候选版金标准规格。
- **相关面板插在当前标签后面。** 新开的相关面板落在当前标签右侧；标签缝、边距与悬停底与列表一致。
- **智能体 CLI 版本检测走权威远端。** Homebrew 核心配方读 formulae.brew.sh，不再把过期本机索引当最新；已知安装源不跨生态取最新或做更新计划。
- **只管理 Kimi Code。** 不再把 PATH 上的旧 Python `kimi-cli` 当成同一产品去更新。
- **项目记忆不必改仓库文件。** 已开启项目记忆的仓库，启动时由宿主把说明交给智能体。
- **窗口列表标题不再重复叶子名。** 主标题用工作区叶子目录；右侧只放不同的 git 分支或活动文件。

### Fixed

- **分栏拖拽不再藏终端。** 拖分栏或浮层缩放条时，终端保持可见并跟锚点改尺寸；只有拖窗口边才走隐身占位。
- **对话框遮罩盖住标题栏。** 弹窗打开时自定义标题栏一并变暗；可点遮罩关闭的弹窗也能点标题栏关闭。
- **刷新后不再误关仍在跑的终端。** 接回会话时钉死标识；布局未就绪时不会按空列表关掉活终端。
- **全屏预览不再闪一下，复制图片可用。** 灯箱复用已有预览图；复制从已绘制的图片生成 PNG。
- **交给智能体的评论更干净。** 只发送定位位置和评论正文，不再附带界面标签和摘录。
- **增强输入菜单按开闭写打开或关闭。** 右键和命令面板不再写「切换」。
- **多文件审查折叠列表分隔线可见。** 分隔线改画在文件卡片上，不再被文件头盖住。
- **OpenCode 项目记忆写入带注释的配置。** 不再把带注释的 OpenCode 配置标成失败。
- **应用图标不再套双层圆角。** 母版铺满画布，圆角交给 macOS 26 系统裁剪。
- **智能体终态卡按钮居中。** 操作按钮与图标、标题同一中轴。
- **警告图标与首行文字对齐。**
- **Homebrew 安装的智能体在 Linux 上更新时不再顺带用 npm 再装一份。** 对应 brew 步骤不可用时只走该安装源的回退，不会把 npm 全局安装加进计划。

## [0.1.33] - 2026-08-28

### Added

- **项目记忆。** 设置 → 项目里可为仓库登记受管智能体配置（例如 MCP），下次打开项目即可用。
- **同网移动端接入。** 设置里可配对手机，在同一局域网查看会话、文件和变更。
- **HTML / SVG 预览。** 文件面板能预览 HTML 和 SVG，缩放操作与图片预览一致。

### Changed

- **Markdown 舒适阅读栏。** 版心改为根字号 `42rem`（不再随文档字体的 `ch` 或预览缩放伸缩）；长路径在栏内折行，左对齐不两端对齐；HTML `align=justify` 丢弃；callout 列表不继承 `text-balance`。
- **Canvas 用通用插件通道组合。** 画布经 `pluginData` 投影、`pluginAction.invoke`、`settings.open` 与宿主聚合 hook 自拼界面；不提供官方账号组件或第二套 widget 贡献点。
- **Git Review Z2 批摘录主路径。** content 正文默认走 `git.getReviewExcerptBatch`
  （单世代、16–32 文件一批）；`getReviewFileDocument` 只用于选中 boost、失败重试
  和 discard 令牌。金标准 G5 闭合，不再逐文件 IPC 取号。
- **评论导航图标。** git 审查、Markdown、Canvas 共用的底部评论条改为
  `MessageCircle`，与正文里的评论标记一致。
- **应用图标改为单一矢量母版。** 各尺寸从同一 SVG 降采样，去掉 Dock 专用位图。
- **系统字体优先。** 不再打包 HarmonyOS Sans SC，安装包减小约 31MB。
- **终端优先快捷键。** 焦点在终端时，查找等快捷键优先交给终端；需要命令面板时用 ⌘⇧P。

### Removed

- **工作台面板。** 去掉新建工作台命令、旧 layout 中的工作台 / dashboard / mission-control 标签，以及插件 `workbenchWidgets` 贡献点。账号添加、删除、OAuth 仍在设置页。

### Fixed

- **终端 resize / 长会话闪烁。** `fitToSize` 在像素未变时跳过刷新，并把
  scrollbar 与 surface 尺寸解耦，切断「用久了一直闪」的反馈环；统一
  点→像素公式；图层改不透明并下推主题底色；host resize flush 同步呈现。
  分栏 sash 拖拽接入与窗口拖拽相同的 surface suppress；presentation cover
  增加 500ms 强揭超时；Cursor 视口轮询按窗口在 resize 期间让路，zoom / 关窗
  / 1s 兜底恢复，慢 dump 退避，sync 失败不中断轮询。
- **Git Review 搜索栏 Esc。** 从搜索结果打开文件时 reveal 保留输入框焦点，
  按 Esc 能关掉搜索栏。
- **Git Review pending 骨架。** 未水合文件只占文件头 + 5 条骨架，不再按
  git 行数拉高空白占位；+N/−M 仍在文件头。树跳转仍靠一次校正钉顶。
- **Git Review 树点选正文。** 先钉选中文件再批摘录，避免点中文件进最多
  32 文件的批次；加载卡住时再点会取消重试。选中正文 24s 仍未就绪才超时，
  邻项仍 8s。
- **Git Review 目录树跳转贴顶。** 文件头高度取整到 CSS 像素，分隔线改画在
  文件底边内侧，点树 align:start 不再空出 1px。
- **Git Review 评论导航定位。** 在目录树点到其他文件后再点 n/N，会走树导航 +
  正文就绪后再滚到评论行，不再用一次估高滚动打偏、连点才准。行级定位在
  paint 前完成，避免先闪文件头再跳到评论。
- **评论计数气泡数字居中。** 序号用 grid 叠在气泡同一格里居中，不再用像素 translate 微调。
- **Cursor 空闲后仍显示思考中。** 子智能体独立 conversation 只发工具、无
  stop；主会话可信终态时封掉未见过提问的衍生账本，状态栏回到等待输入。
- **宿主重启后接回智能体会话。** 重启 Pier 后仍显示并接回未结束的智能体会话。
- **Git Review 折叠侧栏查找。** 侧栏收起时点查找会先展开再打开搜索。

## [0.1.32] - 2026-08-26

### Changed

- **增强输入附件轨改为识别优先。** 全部 **48×48** 等格：图 contain；文本/粘贴露出开头缩略；其它文件只显示类型图标，名字在悬停提示；轨上无 `#n`；附件过多时横滑不折行。
- **输入芯片胶囊形。** 增强输入里 @ 路径、命令、技能、附件与 review 芯片统一为全圆角胶囊样式。
- **程序化聚焦光标置尾。** 重新打开或切回增强输入时，光标落在草稿末尾而不是开头，对齐主流聊天输入框惯例；点击正文内仍按点击位置定位。
- **增强输入关开保留编排。** 切换关闭再打开时，命令 / 技能 / @ / 附件 / review 芯片连同顶部附件轨原样恢复，不再退化成裸文本；发送成功后照常清空。

### Fixed

- **增强输入 Esc 分层。** 命令 / 技能 / @ / # 列表打开时按 Esc 只收起列表，不再连带关闭整张输入卡片；列表收起后再按一次 Esc 才关闭。

## [0.1.31] - 2026-08-22

### Added

- **未安装智能体一键安装。** 探测完成后同时显示未安装徽章和安装按钮；只能从网站安装的智能体不提供一键安装。
- **账号剩余重置次数。** Codex 与 Grok 账号行在有剩余重置时显示次数。

## [0.1.30] - 2026-08-20

### Added

- **Astro / GraphQL / Terraform 语言服务。** 打开这些文件会启用对应语言服务器；Astro 会带上本机 TypeScript 工具。
- **Less / Sass / Stylus 高亮。** 样式方言和 Markdown 代码块共用同一套语法高亮。
- **系统技能改存用户目录。** 产品技能安装到用户数据目录，打开项目后即可在技能建议里用到，不再把技能树写进仓库。

### Changed

- **终端历史。** 终端里能看到的输出就是全部历史，上限仍由设置控制；去掉状态栏「查看完整历史」。

### Fixed

- **智能体回合状态。** Cursor 把同一提问拆到两个会话时会并成一次回合，状态栏不再在空闲后仍显示思考中。新提问会开启新回合。
- **macOS 屏幕录制提示。** 启动时不再弹出用不到的屏幕录制权限。
- **开发版图标。** PierDev 在程序坞和活动监视器里显示同一套图标。

## [0.1.29] - 2026-08-19

### Added

- **日语与韩语界面。** 设置可切换日本語 / 한국어，也可跟随系统语言。
- **工作台分屏。** 官方插件把智能体打开的分屏接到工作台面板。
- **终端完整历史。** 状态栏可查看含重启前的完整输出；过长时显示最近一段。
- **Markdown 预览 HTML。** 预览支持消毒后的 GitHub 风格 HTML。
- **审查图片对比。** Git 审查对图片文件提供并排和滑动对比。

### Changed

- **滚动条外观。** 目录树、文件正文和工作台共用同一套不透明滑块；内容渐隐不再盖住滚动条。
- **窄屏审查对比。** 审查区域变窄时自动改为单栏对比，加宽后再回到左右分栏。

## [0.1.28] - 2026-08-16

### Added

- **复制路径与所选行。** 可用快捷键复制当前文件路径，并带上所选行号；设置页支持搜索快捷键。
- **工作树语言服务。** 新工作树默认开启语言服务，设置页会安全列出本机已安装的工具。
- **画布画框。** 支持钉住物料发现，并提供画板画框。

### Changed

- **终端首条输入。** 启动后第一条内容先粘贴，再单独回车发送，避免和会话启动抢输入。
- **未聚焦标签运行态。** 未聚焦的终端标签恢复顶部运行轨道。
- **账号用量展示。** 标量用量改由徽章展示，只有紧凑模式才留在用量条上。

### Fixed

- **预览与宿主弹层。** 预览层会让出确认框、设置和命令面板，全屏顶栏仍可拖动窗口。
- **评论导航与 Markdown 评论。** 评论导航条钉在预览视口；Markdown 评论改为块旁徽标，不再挤开正文。
- **Grok 用量周期。** 周期交界缺少百分比时按新窗口 0% 展示。
- **变更与冲突。** 切换变更页签时聚焦对应目录树分组；去掉重复的冲突文件头。
- **智能体等待态。** Cursor / Grok / OMP 在缺少状态回传时也能正确结束等待。

## [0.1.27] - 2026-08-15

### Added

- **宿主目录统一。** 集中管理智能体 CLI、官方插件与 Pier 应用的安装和版本信息，设置页可稳定刷新并展示最新状态。
- **未命名文件与编辑模式。** 文件面板支持直接新建未命名文档，并记住编辑器的文档模式选择。

### Changed

- **增强输入建议。** 技能斜杠建议与行内芯片对齐更自然，附件、技能和审查评论在输入框中保持一致布局。
- **智能体等待状态。** 询问与计划确认会准确显示为“需要你处理”，完成后及时恢复运行状态。

### Fixed

- **终端启动兼容性。** 避免环境采集输出与带 shebang 的输入破坏 Ghostty 会话启动。
- **智能体更新与重装。** 只统计真实更新，并将重装操作与普通更新明确区分。
- **Git 审查恢复。** 刷新后会重试此前超时的审查正文，不再停留在空白或加载态。
- **发布门禁。** 修复类型、测试夹具与目录密度约束，保证完整发布检查通过。

## [0.1.26] - 2026-08-14

### Added

- **Git 审查远距跳转钉住。** 目录树点到较远文件时先按估算高度落地，目标真实高度出来后再一次校正；加载中冻结目标以上条目，避免骨架屏把落点顶偏。
- **画布外链。** 修饰键点击画布链接走系统浏览器，不再被预览内部吃掉。
- **Grok 剩余重置。** 账号用量展示剩余重置次数（remaining-resets）。
- **命令注入失败上报。** shebang / 失败的智能体命令会写入消息中心，不再静默吞掉。
- **Pier Home 系统技能与 L1 发现。** 设置里可浏览系统技能；技能建议面扩大。
- **pier-canvas 决策模板。** 新增 decision 呈现包与决策向画布模板。

### Changed

- **Tab 顶缘指示器。** 三态权重对齐，最大化后横向滚动仍可用。
- **dockview-core 直依赖。** 声明后 tab 滚动补丁能打进安装树。

### Fixed

- **审查文档加载。** 当前选中条目失败时不再静默重试掩盖错误。
- **preflight 类型。** Grok fetch 与审查导航的 typecheck 对齐，合 main 一次绿。

## [0.1.25] - 2026-08-12

### Added

- **Git 审查冲突接受。** 合并冲突文件走 UnresolvedFile 宿主：Accept 写回磁盘、stage 与 digest 对齐，冲突标记文案可 i18n。
- **Local-control 终态收口。** 人类 CLI 控制平面（会话/快照/runtime fence）与终端/工作树/通知命令面落地；`agents self` 产品路径明确拒绝。
- **语言服务 L0 矩阵与双轨 language modes。** PATH 工具目录 + 插件 languageModes/languageServers 贡献；Files 设置下挂语言服务策略。
- **评论与 Markdown 预览。** 多 kind 锚点、blob 防挂死、HoverCard 语言服务态、大纲与阅读偏好复用。
- **Tab 条滚动所有权。** dockview 最大化后保留横向滚动；文件 tab 重名消歧。

### Changed

- **宿主/内置插件边界。** 语言模式与 LSP 安装指引同步只经 builtin-catalog；设置 Files 段不再直接 import 插件 manifest。
- **目录密度。** project-skills store、markdown comments、editor language、contracts 等领域按 feature 分子目录。

### Fixed

- **合并后 preflight。** typecheck/lint/depcruise/组件测与治理单测对齐合并债，保证一次绿合 main。
- **终端 Esc。** 忙态智能体裸 Esc 清 busy 并对账为中断。

## [0.1.24] - 2026-08-11

### Added

- **产品 CLI 用户手册画布 SSOT。** `pier-cli-user-manual` Canvas 为唯一 CLI 手册真源；删除双维护的 `docs/cli.md`，并加 inventory / surface 治理门禁。
- **Local-control v2 架构闭环。** agent 控制通道 v1/v2 会话、peer 身份、凭据与 receipt 路径落地。
- **智能体会话恢复。** Pier 重启后扩展 resume adapters 与终端会话 resume 索引，尽量接回进行中的 agent 会话。

### Changed

- **全区域失败态统一 ErrorEmpty。** 画布 runtime、文件面板、技能详情、传输不可用等从软 Alert 改为 ErrorEmpty/统一空态。
- **产品 CLI 保持 cli-human。** 不把 agent-caller 绑定写进产品 CLI 主路径；agents self 在解析期拒绝。

### Fixed

- **应用更新下载失败可重试。** 下载失败后保留可重试错误态，而非卡死。
- **preflight 本地 FS 稳定性。** 限制 worker、renamex 重试、生命周期升级用例超时，降低 project-skills 误红。

## [0.1.23] - 2026-08-10

### Added

- **增强输入粘贴分档。** 短文本仍全文插入；中/大段纯文本粘贴走附件轨（与文件同款 56×56 tile），点击可编辑；中档发送展开正文，大档仍按路径附件。
- **文件树滚动所有权金标准。** 单一滚动意图 owner：用户滚优先；path-sync 条件补偿；reveal settle 与菜单钉滚对齐；治理扫描锁定写路径。
- **Markdown 预览增强。** 图示视口、阅读字体与大纲滚动手感改进；短代码块默认不限高。

### Changed

- **消息中心 Header 操作不再关 Popover。** 「全部已读 / 勿扰」成功后保持列表展开，便于继续浏览；卡片导航 action 仍关闭。
- **多智能体金标画布。** 重写为 agent-first CLI 呈现与协作分区。
- **文档部分归档。** 已落地 superpowers 过程文档迁入 `docs/archive/`，活文档与历史规格边界写清。

### Fixed

- **终端打开路径。** 路径点击优先 Pier Files；`.ts` 等不误走系统应用。
- **Composer 光标与芯片。** 恢复 chip 旁跳转；粘贴分档编辑动作可用。
- **LSP 悬停。** 仅在存在定义时显示 Cmd+hover 下划线。
- **评论与审查。** 提交后隐藏孤儿评论；评论操作可见性与居中导航；reveal 跳转更稳。
- **对话框焦点。** alert 确认键与 prompt 输入在打开时正确聚焦。
- **设置智能体探测。** 打开设置时带 TTL 的 SWR lifecycle probe。

## [0.1.22] - 2026-08-08

### Added

- **项目级画布预览目录。** 设置 → 项目 → 常规可编辑 Live Modules 内容根列表（默认 `.pier/canvases` 与 `docs`），保存后已开画布面板会刷新；附带 pier-canvas 内容/呈现/UI 方法论包与多智能体金标总览样例。
- **SCM 装订线跳转变更。** 编辑器 Git 装订线可点击，打开或聚焦「变更」面板并滚到对应行；回到文件时尽量保留滚动位置。

### Fixed

- **长提示弹窗滚动条。** 正文过长时滚动条贴内容区右缘，文案仍与标题左齐。
- **插件边界。** Live Modules 项目配置缓存迁入 `plugins/api`，避免内置插件直接依赖宿主 renderer 模块。

## [0.1.21] - 2026-08-07

### Changed

- **画布图与 Markdown 全屏统一。** NodeGraph / Mermaid 全屏走宿主 ContentPreviewHost：共享顶栏关闭、底中缩放条、标题安全区与纯色纸面；页内仅右上全屏入口，去掉自定义 immersive portal 与网格背景。
- **节点标签完整展示。** 关系图节点标题/元信息不再省略号截断，高度按文案估算布局。

### Fixed

- **全屏与顶栏重叠。** ContentPreview 舞台预留顶栏安全区，图片/流程图/节点图均不再压住标题。
- **Stage 缩放控件。** 缩放上下限与 Fit 语义对齐图片预览；滚轮后比例文案正确离开 Fit。

## [0.1.20] - 2026-08-07

### Added

- **节点图全屏展开。** 工作台 / 画布节点图支持展开到全屏表面，便于大图浏览。
- **多智能体 CLI 金标画布。** 附带 multi-agent orchestration gold canvas 样例与数据。

### Fixed

- **差异选区复制。** Diff 字符选区与右键复制更可靠；指针命中支持 client 坐标回退。
- **Git 工作树占用提示。** 切换分支时若目标在另一工作树，给出可读错误说明。
- **Mermaid SVG 消毒。** 预览 SVG sanitize 收紧，降低恶意/畸形图风险。
- **CI 覆盖率超时。** pier-canvas SDK 类型检查在 coverage job 下延长超时。

## [0.1.19] - 2026-08-07

### Added

- **行内审查评论。** Git 变更预览支持行内评论、漂移提示与智能体交接回路。
- **Shell 环境与任务运行控制。** VS Code 风格 shell dump、TaskRuns 窗口归属与终端运行条右锚定。

### Fixed

- **Shell dump 污染与超时。** 剥离 ELECTRON_*/PIER dump 键，fallback 共享一次超时预算。
- **后台任务可见性。** 后台任务要求 windowId，避免运行条丢失；诊断 ctx 有界。
- **智能体探测注入。** 测试用 probe 不再被真实 PATH which 干扰。

## [0.1.18] - 2026-08-05

### Fixed

- **Git 远端超时与错误分类。** 推送/拉取/发布/同步超时放宽到 20 分钟，避免推送前检查被 60 秒掐断；超时与本地钩子失败给出可读说明，而非半截命令回显。
- **工作树创建。** 避免创建时上游跟踪与路径不一致。
- **插件设置入口。** 统一插件设置链接是否可点的判定。

## [0.1.17] - 2026-08-05

### Added

- **智能体 CLI 安装与更新。** 设置页可探测、安装与更新各智能体 CLI（含 brew/npm/自更新与 fallback 链）。
- **计划阻塞工具 waiting。** Claude / Grok / OpenClaude 等对 EnterPlanMode / ExitPlanMode / AskUserQuestion 等阻塞工具经 toolUseId 闭环上报 Interaction*。
- **可调用技能目录。** 终端 composer 技能建议接入智能体 bundled skills 目录。
- **Git 远端工作流收口。** 发布分支、fetch、跟踪切换与 gone upstream 再发布；差异头路径 Cmd/Ctrl+点击打开文件。
- **文件磁盘冲突与热更新。** 打开文档实时跟磁盘；冲突横幅支持加载磁盘版/保留本地/对比。
- **路径面包屑右键。** 复制绝对路径与相对路径（去掉文件面板前进/后退历史）。

### Fixed

- **文件树展开与滚动。** 路径 remint 后恢复展开；树垂直内边距与 scroll-fade 统一。
- **CI / 类型与治理。** exactOptional 与 Linux 下 brew cask 计划测试、目录密度棘轮对齐。

## [0.1.16] - 2026-08-04

### Fixed

- **面板标签与溢出。** 标签 tooltip、溢出菜单 chrome 与关闭文案 i18n 对齐。
- **Git Review 打开上下文。** 保留审查文件路径上下文；文件组视图认领失败时对用户可见。
- **设置弹窗滚动。** 技能详情与 max-h 设置弹窗恢复可滚动内容区。
- **终端 OSC 路径标签。** 路径型 OSC 标签 short 显示目录 basename，完整 cwd 进入 long/tooltip。
- **测试稳定性。** SQLite reader 在 V8 coverage 下不再误报 closed；Cmd+P 复用已开文件标签时刷新 panel context。

## [0.1.15] - 2026-08-04

### Added

- **登录 shell 环境对齐。** 任务、智能体与插件 spawn 可复用登录 shell 环境（可关、可调超时），
  设置终端页展示主机状态与刷新。
- **面板跨窗口移动/复制。** 标签菜单支持移到新窗口、复制到新窗口、移到/复制到已有窗口。
- **多 worktree 开发端口。** 多 worktree 同时 `pnpm dev` 时自动分配端口并清理外 worktree 继承绑定。
- **目录树快捷键。** 文件树与变更树支持 Mod+B 折叠/展开侧栏。
- **从变更跳到源码。** Review 差异右键可按指针行跳转到磁盘文件对应行。

### Fixed

- **Markdown / 磁盘热更新。** 原子写盘后预览与磁盘文档保持可重载、不卡住旧内容。
- **侧栏文案。** 文件树与变更树使用 Hide/Show 语义标签，并补齐 Tooltip 宿主测试。
- **插件环境。** Claude / Codex / Grok 账号与登录 spawn 接入宿主进程环境解析。

## [0.1.14] - 2026-08-03

### Added

- **前台活动回合语义硬化。** 统一权威回合起点、中心分类与密封状态转移；智能体
  运行态证据与终态对账更稳。
- **面板未聚焦时的回合完成通知模式。** 可在智能体不在焦点时仍收到回合完成提醒。
- **终端标签拖拽输入路由与诊断。** 拖拽标签时接管输入路由，并落盘可排查的诊断痕迹。
- **Git 干净状态视图「查看变更」入口。** 从状态栏可进入 Changes 阅读面。

### Fixed

- **Git Review 折叠与虚拟高度。** 折叠全部覆盖后进窗口的文件；几何与 collapse-all
  布局对齐金标准。
- **状态栏与 UI 细节。** 变更行增删色、Tabs 暗色激活可读性、scroll-fade 菜单实底、
  自动隐藏滚动条与设置页底部渐隐、标签运行指示改为不定进度条。
- **SSH 主机快照。** 设置页重挂载时复用 hosts 快照，避免闪空。
- **Tooltip / 账号到期展示。** 默认不因焦点打开 tooltip；远端到期徽章在 cancel-at-period-end
  时保持中性。

## [0.1.13] - 2026-08-02

### Added

- **通知聚焦路由。** 消息中心通过统一 `DeliveryPlan` 在有 Pier 焦点窗时走应用内
  消息 toast，无焦点时对白名单事件走系统通知；智能体细粒度静音只关打断、仍落收件箱。
- **Markdown 跨模式阅读位置。** 源码与预览切换时用内容锚点恢复阅读位置；Mermaid 图
  跟随主题色并支持预览缩放。
- **Changes 按审查范围区分图标。** 未提交 / 分支 / 提交等范围在标签上使用不同图标。

### Fixed

- **技能与启动。** 磁盘技能内容为权威来源，去掉库漂移硬门；技能问题不再硬阻断智能体
  启动或设置主路径操作。
- **Git Review 背景失败面。** 持续同步路径不再弹出全局 error toast；保留 last-good 树与
  正文，失败仅在行内或整页无可展示时呈现。
- **终端焦点与 UI 细节。** 释放 durable web 焦点后清理残留 `pier.click`；短列表与弹窗
  增加滚动渐隐；运行中标签使用软 shimmer 顶边指示。

## [0.1.12] - 2026-08-02

### Added

- **Tokyo Night 主题配对。** 新增 Tokyo Night 深色与 Enkia Tokyo Night Light
  浅色配对，并支持在多窗口间同步主题预览。
- **工作台标签运行轨迹。** 活动标签以完整细轨持续显示运行状态；Markdown 预览大纲
  维持右侧细轨并在悬浮时展示长标题。

### Fixed

- **代码变更预览与 Git Review 稳定性。** 修复 CodeView 布局竞态、跨阅读面定位、
  空侧栏，以及文件树展开和导航的一致性。
- **终端与智能体状态。** 终端标签标题按 Ghostty 语义处理 OSC 与回退；OMP 正常回合
  结束会正确收敛为完成状态，工具调用期间不会过早显示就绪。
- **文件与技能交互。** 修复导入路径上的 LSP 悬浮范围；未托管技能路径冲突不再阻断
  智能体启动。

## [0.1.11] - 2026-08-01

### Added

- **本地 preflight 与精简 Quality Gate。** 默认 pre-push 跑 static+unit+component；
  path filter 跳过无关 native/windows job；coverage 文件并行以缩短 CI wall-clock。
- **Git Review 金标准（G0–G4 + G6 探针；G5 为 Z1 中间态）。** 正文仅
  content-bearing（pure rename / empty / binary 默认不进 CodeView）；pending
  骨架 5 行真实 DOM + **inline 几何**（防整宽灰板）；**estimate 仅 demand/seed
  窗口**（禁止全 content 灰条海）；window 出现后 seed 退居 buffered 继续水合
  （禁止 cancel 首批）；demand 内 8s 超时→error；导航 `pending_scroll`；
  `lineDiffType=none` 单源；并发默认 12。
- **G5 / 加载路径（Z1 达 DoD，Z2 批摘录未合入）。** 当前主路径仍为 content 子集
  上的有界 `getReviewFileDocument`。S1–S9 在 Z1 机测可证；**Z2 多文件批摘录流
  未完成**，超大仓仍可能有界排队。后续须补 Z2。

### Fixed

- **Coverage / 单测与 CI 对齐。** agent 配置路径 XDG 隔离、git symlink 省略理由、
  review stage long-task 预算、preflight 下 unit worker 上限，减少假红。

## [0.1.10] - 2026-07-27

### Added

- **Git Review 稳定账本与变更块 stage。** 阅读连续性（reading session / anchor）、
  稳定 ledger、hunk / change-block 级 stage·unstage·revert，以及 DiffView
  生命周期与 virtual-scroll 阅读稳定治理。
- **项目级内容搜索。** Files 插件 content search 面板与命令入口。
- **工作台对话框表单布局。** 统一 sticky footer / dialog form layout；自定义
  卡片编辑拆分为独立弹窗与区块编辑器。
- **Canvas 框架纠偏。** live-module 框架核与 sibling file API；样例与 dogfood
  路径收敛。
- **账号跨工具同步增强。** Claude OAuth 同步到 OpenCode / Pi / OMP；Grok OIDC
  同步到 Pi（版本感知 peer readiness）；切换确认对话框与 peer 可用性探测。
- **任务脚本 frecency 跨 worktree 共享。** package-script 最近使用排序按
  仓库身份共享。
- **面板标签活跃任务点。** tab 上显示进行中任务存在指示。

### Fixed

- **确认 toast 与消息 toast 位置分层。** 确认型 top-center，消息型 top-right。
- **命令面板共享 git 前缀排序。** 按命中字段长度排序，避免缩写抢位。
- **文件标签过早截断。** 停止过早 label truncation，精简 file palette 条目。
- **托管插件更新目标。** managed update 与 catalog bundled max 对齐。
- **终端 agent 发送误附剪贴板图。** 文本发送路径不再夹带 clipboard images。
- **Git review / coverage / e2e 门禁对齐。** 性能预算 CI slack、治理测试与
  覆盖率 floor 跟进 develop 大面。

### Plugins

- 官方插件 patch：`pier.claude` 1.3.5、`pier.codex` 1.4.6、`pier.grok` 1.1.6、
  `pier.ssh` 1.0.4。

## [0.1.9] - 2026-07-26

### Added

- **Live Modules（C-track）与 Canvas 预览。** 宿主侧 `live-modules` 编译管线
  （esbuild + 多框架插件）与 `pier-live://` 协议；Files 插件可预览
  `.canvas.*` 模块；`.pier/canvases` 样例与 fixtures 一并入库。
- **工作台「全部刷新」。** 统一 core/插件物料的 refresh action 与 token 刷新；
  账号用量物料（Claude / Codex / Grok）接入共享 refresh-all 路径。
- **消息中心快捷键与关闭策略。** `⌘⇧N` 切换消息中心 Popover；卡片导航与
  Header「全部已读 / 勿扰」成功后自动关闭。
- **标签页操作简洁提示。** 最大化 / 新建等 tab 动作使用短产品文案，并在
  tooltip 中附带快捷键。

### Fixed

- **宿主独占确认弹窗尺寸。** `alert` / `confirm` / `prompt` / `choice` 宽度由
  宿主按 kind 固定，调用方与插件 facade 不再传 `size`。
- **技能库漂移不再阻断智能体启动。** 与 launch gate 对齐，避免 library-drift
  误拦。
- **恢复的智能体结果空态。** 终端「已恢复结果」视图改为产品向空态文案与布局。

### Plugins

- 官方插件 patch：`pier.claude` 1.3.4、`pier.codex` 1.4.5、`pier.grok` 1.1.5、
  `pier.ssh` 1.0.3（账号物料 refresh-all 与清理）。

## [0.1.8] - 2026-07-26

### Added

- **统一消息中心。** main 侧 NotificationCenterService 统一接收系统/后台
  消息（去重合并、ring buffer 持久化、全窗广播）。入口为标题栏铃铛 + 未读
  徽标 + Popover 全量列表（滚动加载更多；无独立 dockview 面板、无筛选/
  搜索）。系统/后台事件经 `systemNotify` 双写：消息型 toast（形态 B）+
  收件箱；用户动作仍走确认型 toast（形态 A）。agent「需要你处理」/ 回合
  结束 / 出错、后台任务终态、应用更新、通道故障等可回看；卡片
  `NotificationCard` 与 action 分发在 popover 内统一。支持勿扰（仅 error
  弹出）、按类静音、7/30 天保留；设置页为「消息中心 → 提醒内容 → 提醒
  方式」三卡。旧 layout 中的 `notifications` panel 会在恢复时被剔除。
- **Agent Assets：MCP 发现（规则 UI defer）。** 设置 → 项目详情保留「MCP」
  只读发现；「规则」Tab 暂不展示（产品面收窄为 Skills + MCP，多会话 /
  Canvas 以技能为主）。本机工作台详情为技能 → MCP；仓库项目为
  环境 → 技能 → MCP → 常规。
- **Pier Home 技能库 + 项目 pierBindings（主链路）。** `{userData}/pier-home/skills/library`
  CRUD（`pierHome.skills.*`，含 `setAlwaysInclude`）；每项目
  `pier-bindings.json` 绑定/解绑（`skills.pierBindings.*`）；ensureReady 与系统
  技能共用投影通道。本机工作台 Skills：库编辑与智能体全局只读均二级弹窗
  （CodeMirror）；全局仅打开预览（无 Finder / 采纳）；库编辑可开关「始终包含」；
  行上展示可用智能体。项目：Pier badge、「从本机库添加」、「从本项目移除」。
  规则超限文件仍可在 Pier 中打开。

### Fixed

- **Pier Home 技能装入收敛。** 删除库技能 / 改「始终包含」/ 编辑库正文后会
  fan-out `ensureReady`，卸掉或刷新各项目的发布副本与发现根 symlink；手动绑定
  支持 per-bind delivery（可选 Claude）。ledger 升为 v2 `bindings[]`。
- **Pier Home fan-out / 投影可观测性。** 无已知项目时 converge 不再静默成功；
  `ensureReady` blocked 在 converge / bind / unbind 中按失败处理；打开项目技能
  snapshot 会 best-effort 自愈并把 blocked issues 并入 health；删除始终包含技能
  改为先删库再 converge（避免删前再投递）；始终包含默认投递 agents；错误软链
  校验目标后交给 repair；损坏的 `pier-bindings.json` 抛错而非静默清空。
- **增强输入图片/附件路径重复。** Lexical chip 已把绝对路径写进正文后，
  发送载荷不再无条件把附件轨路径再拼一遍前缀，避免智能体侧看到两份同一
  图片路径。
- **增强输入 Enter 对 Cursor 等 agent 只进输入框不提交。** `submit: true`
  时在 paste 文本后注入的 Return 键补上 `text="\\r"` 与
  `unshifted_codepoint`，避免 bracketed paste 后 synthetic keycode 单独
  不足以触发 TUI 提交。
- **增强输入 Enter 仍被部分 agent TUI 吞掉（paste 与回车同批到达）。**
  `submit: true` 时 paste 文本与合成 Return 之间加入 settle 延迟，把两次
  写入拆成 TUI 的两次 stdin read，避免其输入状态机仍停在 bracketed paste
  处理中吞掉回车（codex#28167 同款，cursor-agent 实测复现）；增强输入
  空草稿透传的 Enter 同步补上 `text="\\r"`。
- **终端点击激活失败可观测 + ⌘⇧I 无目标时有反馈。** main 侧
  `acceptNativeFocusIntent` 拒绝（not-ready/stale/hidden）写入 lastError，
  终端 debug 窗口可见；增强输入快捷键解析不到目标终端时 toast 提示先切换
  到目标终端标签页，不再静默。
- **打开增强输入瞬间向 TUI 发瞬时 focus-out，导致部分 agent 输入框失焦、
  Enter 不提交。** `applyTerminalWindowState` 原先先移交 first responder 再挂
  hostCursorHidden，转场间隙 surface 派生出 focused=false 并发出 `ESC[O`；
  cursor-agent 等依赖 mode 1004 上报的 TUI 输入框失焦后不会随随后的
  `ESC[I` 恢复，表现为 paste 进框但回车不提交。转场顺序改为按方向选择：
  打开浮层先挂 hidden 再移交 first responder，关闭浮层反之；ghostty focus
  改按逻辑键盘归属（hostKeyboardActive）派生，消除 FR 迁移竞态，全程零
  focus 事件。另新增 `PIER_TERMINAL_DEBUG_LOG=1|all` 环境变量开启
  TerminalDebugLog（input/lifecycle 等通道）用于输入链路诊断。
- **crush 等 TUI 输入框失焦时，切 tab / 增强输入发送被静默丢弃。** 新增
  ghostty patch `0104-cursor-visibility-probe`：`ghostty_surface_cursor_visible`
  只读探针暴露应用设置的 DECTCEM(?25) 光标模式位（现代 TUI 输入失焦即藏
  光标）。renderer 新增 `ensureTuiInputFocus` 恢复原语：探针三态
  （visible/hidden/unknown，unknown 禁止当作失焦）+ agent-catalog 白名单
  `inputFocusKey`（crush=Tab，已源码验证确定性）+ per-panel 互斥（防 toggle
  双击）+ waiting 态跳过；在 tab 激活、点终端内容、增强输入打开三个触发点
  自动恢复 TUI 输入聚焦，为后续多 agent 调度注入提供「输入可达性」基础。
- **增强输入提交门禁：TUI 无可输入的聚焦内容时拒绝提交，且阻断态前置为
  常驻 UI。** activity waiting（权限确认等 dialog 态，响应式）与
  cursor-visible 探针失焦（500ms 轮询，busy 态不探不注、unknown 不阻断、
  与白名单同口径只对声明 `inputFocusKey` 的 agent 启用、后台 tab 停轮询）
  都会使发送按钮禁用、回车不生效（含空草稿 Enter 透传同口径截住），并在
  发送按钮上方以受控 tooltip 常开展示精简原因（非 hover，复用
  @pier/ui/tooltip 能力）；探针恢复可见即自动解除。发送前再经
  `ensureTuiInputFocus` 最终确认（crush 失焦透传 Tab 恢复后送达）；确认
  失败且 UI 无法自解释时 toast 反馈并保留草稿，不再静默失败。发送链路
  防交错：renderer in-flight 守卫 + main 按 panel 串行发送队列，settle
  窗口内双击/键重复不会把两条消息揉成一团。
- **终端右键去掉「增强输入添加文件」。** 添加文件保留增强输入内回形针与
  ⌘⇧A；右键只留「切换增强输入」，避免入口重复。

### Changed

- **Pier Home → 项目装入语义钉死为发布副本。** 装入是复制进项目
  `.pier/skills/library` 再投影，不是指向本机库的实时链接；在技能库编辑后会
  更新已装入项目的副本。见 agent-assets 规格 §7.5。
- **项目设置 Skills/MCP IA 收敛为 v5。** 智能体全局 `~/` 默认只读（打开/
  Reveal，可选采纳到 Pier 库）；项目技能三来源用轻分组+badge；「始终包含」
  为 Pier 行锁定态而非第四来源；Pier 绑定文案为「从本项目移除」。见
  `docs/superpowers/specs/2026-07-23-agent-assets-home-and-instructions-design.md`
  §0 与原型 `pier-home-binding-proto-flows.canvas.tsx`。
- **增强输入升级为 Lexical 结构化编辑器（Phase A / B）。** 按需增强输入从
  `textarea` 换成 Lexical plain-text 编辑器：空草稿方向键/Tab/Enter 透传
  TUI、`[#n]` 合法/越界着色、Enter 发送由 Lexical 命令优先处理；大粘贴
  （≥10k）自动落盘为 `.txt` 附件；`@` 工作区文件/文件夹提及插入 chip，
  发送序列化为绝对路径。
- **增强输入后续方向确认。** 新增
  `docs/superpowers/specs/2026-07-22-rich-input-structured-composer-design.md`：
  Phase A/B 采用 Lexical 纯文本结构化编辑器、`@` 工作区提及、token 着色、
  空草稿键盘透传与大粘贴改附件；明确不做 WYSIWYG 与 Cursor 式扩展 `@` 上下文。
  附件规格中与编辑器 / `@` 冲突的非目标已交叉修订。
- **文档前门重整。** `README.md` 改为产品入口（功能 / 要求 / bootstrap /
  文档索引），冗长 CLI 细节迁至 `docs/cli.md`；新增 `docs/README.md`、
  `docs/development.md`、`SECURITY.md`，并扩充 `CONTRIBUTING.md`。发布 /
  插件文档补交叉链接；`AGENTS.md` 标明面向编码助手而非用户手册。

### Added

- **成本管理归宿主工作台。** 新增 core widget `core.cost-overview`（分类
  `analytics`，可搜索关键词包括 `cost` / `spending` / `tokens` / `成本` /
  `花费` / `令牌`），跨插件聚合 API 等价成本估算：4 KPI（今日 / 近 31 天 /
  tokens / 来源数）+ 堆叠 Bar chart（每源一层，走 `--chart-1..5` 语义色）
  + 未定价日数提示。三态齐全（loading / empty / error），响应式三档
  container query（<@14rem 只显今天；@22rem 3 列；@34rem 4 列），
  `refreshToken` 变化触发 `window.pier.usageData.refreshAll()`。
- **`window.pier.usageData` preload API** 暴露 `read` / `refreshAll` /
  `onChanged`，配套 renderer store `useUsageDataStore` + `initUsageDataBridge()`。
- **`UsageSourceRegistry`**（`src/main/services/usage-data/source-registry.ts`）
  + 插件 facade `context.usageData.registerSource({ id, rescan })`；
  `refreshAll` fan-out 到全部注册源，单源失败不短路其他源。
- **6 个 `core.cost.*` metrics** 注册到 workbench metric registry：
  `today` / `periodInstant` / `periodTokens` / `dailySeries` / `byModel` /
  `bySource`，供自定义卡片物料按指标组装。
- **定价目录扩展**：`src/main/services/usage-data/pricing-catalog.json` 抽出
  为独立 JSON，新增 Anthropic（Claude Haiku 4.5、Sonnet 4.5/4.6/4.7、Opus
  4.7、3.5 Sonnet/Haiku、3 Opus）、Google（Gemini 2.5 Pro/Flash/Flash-Lite、
  Gemini 3 Pro/Flash）、xAI（Grok 4、Grok Code）条目，支持精确 → 别名 →
  最长前缀通配三段匹配。文档见 `docs/model-pricing.md`。
- **`UsageAggregateSnapshot` 跨插件成本聚合契约**
  （`src/shared/contracts/usage-data.ts`）+ `aggregator.ts`。broadcast 通道
  `pier://usage-data:changed` 是 renderer 侧唯一数据源。
- `**ForegroundActivityAggregator**` (`src/main/services/foreground-activity/`)
统一 agent / task / shell / idle 四态活动模型，per-panel 单一 activity。
新广播通道 `pier://foreground-activity:changed`，新 preload API
`window.pier.foregroundActivity`，新 renderer store
`useForegroundActivityStore` + `<ForegroundActivityBridge />`。
- `**Project` 实体** (`src/shared/contracts/project.ts` + `src/main/state/project-store.ts`)
稳定 `id: uuid` + `rootPath` + `name` (派生自 package.json > deno.json >
Cargo.toml [package].name > basename)。`upsertProjectFromPath()` 提供
in-flight 去重防并发落两条记录。
- `**PanelContext.projectId` / `projectRootPath`** 附加可选字段，与老
`projectRoot` 并存渐进迁移。

### Changed

- **“指挥中心”统一更名为“工作台”。** 面板组件值、动作标识、国际化键、
  插件贡献点和运行时注册接口统一使用 `workbench` / `workbenchWidgets`；旧布局与
  已安装的 `apiVersion: 1` 官方插件只在读取边界做单向兼容。`pier.codex` 同步升级
  到 1.3.0。
- **`pier.codex` 插件版本 1.1.6 → 1.2.0。** Codex 只保留会话日志采集 + 账号
  管理；成本 UI / 定价 / 展示由宿主统一负责。历史布局中的 `pier.codex.cost`
  widget 会走宿主 unknown widget fallback（`workbench-merge.ts:101`），
  显示占位卡带移除按钮，用户可手工从物料库添加 `core.cost-overview`。
- **Path B agent hook 通路收敛为 emit 脚本 + JSONL 直写。**
  - emit 脚本升级为 `commandStart` / `commandFinished` / `agentEvent` 三 kind
  dispatch，`agentHookEventSchema` 变为 zod discriminated union。
  - 7 个 inline agent 插件 (amp / kilo / mimo-code / opencode / omp / pi /
  hermes) 从 HTTP `fetch(/agent-event)` 切换到本地 `appendFile` (JS/TS) 或
  `open(log, "a")` (Python)。
  - `pierHookCommand` 输出首位固定 `"agentEvent"` 位置参数。

### Removed

- `**pier.codex.cost` widget 三件套**（`cost-widget.tsx` / `cost-card.tsx` /
  `cost-usage-visualization.tsx`）+ `usage.refreshCost` RPC +
  `CodexCostUsageSnapshot` 类型 + `CodexAccountsSnapshot.costUsage` 字段 +
  `setCostUsage` 服务方法 + 15+ `pier.codex.accounts.settings.cost*` /
  `pier.codex.widget.cost*` / `pier.codex.widget.noCost*` i18n key。
  成本相关的 renderer refresh 分支（`refreshCost` / `costRefreshing`）从
  `use-accounts-refresh.ts` 移除。
- `**agent-hook-server`** (HTTP loopback) 与相关 test 文件删除。
- 环境变量 `PIER_AGENT_HOOK_PORT` / `PIER_AGENT_HOOK_TOKEN` 从 PTY hookEnv
中删除。`hookEnv()` 变同步（不再等 loopback server 启动）。
- `LEGACY_HOOK_MARK` 常量删除；`isPierHookCommand` 只识别新 marker
`PIER_AGENT_HOOKS_DIR`。

### Fixed

- **Codex 账号与配额物料完整展示。** 配额窗口改为按 `limitId` 排序的单一 CSS
  Grid；`auto-fit` / `minmax` 按内容宽度自动单列或多列，窄卡不再丢模型配额，
  宽卡左右排布，多余高度不再拉伸指标行。
- **Codex 账号切换菜单恢复可用布局。** 无其他账号时不再显示切换入口；多账号
  菜单只列出可切换目标，并以可用视口约束 16rem 最小宽度。切换期间按钮只显示
  单一 loading 指示，不再叠加切换图标。
- **成本物料 Tooltip 不再被卡片裁切。** 图表 hover 明细通过共享
  `ChartTooltipPortalContent` 渲染到卡片滚动层之外，按视口自动翻转并约束位置；
  浮层保持 `pointer-events: none`，不干扰图表 hover 命中。

- `**ForegroundActivityAggregator.acquireHookAgentEntry**` 迟到的
`Stop` / `ToolComplete` / `SubagentStop` / `error` 事件不再销毁已有 task /
shell activity（仅 `SESSION_CREATING_EVENTS` 才允许覆盖为 agent kind）。
- `**agentLaunched**` 覆盖已有 hook agent activity 时清 `hookTtlTimer`，防止
30min 后回落 ready 的旧 callback 触发。
- **Task tab 退出状态谎报**——任务结束后 tab 永久回落 "Running" 谎报运行中。
五处根因一并修复：
  - `taskFinished` 终态常驻：移除 5s linger 清理，task activity 保留最终
  status 直到 panelClosed / rerun / 新命令接管（tab 退出 chrome 的唯一
  live 来源，消失即回退 mount 时的陈旧 "Running" 基线）。
  - 新增 `ptyExited(panelId)`（native process-close 改走此入口）：pty 进程
  退出 ≠ 面板关闭——task 面板保留终态 activity，只清 hook 证据；其余面板
  等同 `panelClosed`。
  - `taskLaunched` 门面把内部 windowId（如 `"main"`）换算成 electron
  BrowserWindow.id 字符串——否则广播路由 `Number("main")=NaN`，task
  activity 永远到不了 renderer。
  - 新共享单源 `taskTabStateForActivityStatus`：renderer 活动 overlay 与
  main 持久化 `taskExitTabPatch` 输出同一份完整 tab state
  （指示器+label+色 token），修 label 停留 "Running" 的半更新。
  - `bin/pier-cli-parser.js` `run.list`/`run.spawn` 的 `projectRoot` 字段
  改回 schema 现名 `projectRootPath`（#53 迁移遗漏，CLI `tasks list/run`
  与 terminal-task-status e2e 因此全断）。
- **Task 面板 reload/restart 混淆**——renderer reload（main 进程未死）被当作
app restart 处理：running task 面板渲染静态 "Cancelled" 结果卡，活 pty 沦为
不可见僵尸（reconcile 按 layout 上报而保留）, 完成后 tab 又与卡片矛盾。
重设计为「活性单源 + 磁盘不说谎」：
  - 新契约字段 `TerminalPanelSessionSnapshot.taskLive`：main 以
  foreground-activity 的 task slot（终态常驻, 与面板同寿命）担保该 task
  面板寿命仍在本进程内；`read-session` 注入。
  - renderer 结果卡只给真死面板（`task && !taskLive`）；live 面板照常渲染
  终端 → `create` → swift 对已存在 panelId 纯 reattach（PTY/scrollback
  零销毁, 与 C 方案对齐）。`restoredTaskTabPatch` 推断层删除。
  - `resolveCreateTerminalLaunch` 增 `taskLive` 直通分支：reattach 时 task
  元数据原样保留, 不再把 running 强转 cancelled 落盘（否则真实退出时
  `patchTaskStatus` 的 running 守卫失败, 终态永久丢失）。
  - 新增启动孤儿清算 `reconcileOrphanedRunningTasks()`（`app.whenReady` 内
  先于窗口恢复）：上进程遗留的 running 一律 cancelled（exitReason/Source
  `"restore"`, 该枚举首个消费者）+ Cancelled tab chrome 落盘。
  - e2e 实证：reload 重挂（终端非卡片, 存活 pty 退出后 tab 仍正确翻
  succeeded）+ restart 清算（Cancelled 卡 + Cancelled tab）双场景 ×2 稳定。
- **上游漏更新的死测试修复**（均在 clean main 上失败）：
  - `workspace-host.test.tsx` 9 例：#53 preload API 改 `pier.window.getContext`
  命名空间后 mock 仍是平铺 `getWindowContext`。
  - `terminal-panel-lifecycle.test.tsx` 3 例：#56 状态栏恒挂载（自锁修复）与
  #57 删除运行时 tab-patch 通路后, 测试仍钉旧契约/不可能值
  （"old runtime tab" 等无 emitter 的死期望）。
- **Layout 保存 500ms debounce 空窗**——面板创建后 <500ms 内 reload 会恢复
旧 layout：新面板从 UI 消失, 其活 pty 被 reconcile 判孤儿回收。
`workspace-host` 增 `beforeunload` flush：有未落盘变更时立即补发
`saveLayout`（invoke 消息投递即达 main, renderer teardown 不影响写盘）。
- **e2e 无人值守可靠性**：
  - `command-palette.spec.ts` 用显式条件等待（`[cmdk-input]` 可见等）替代
  固定 `waitForTimeout` 睡眠——冷启动慢机上点击不再竞速 UI。
  - `native-terminal-focus.spec.ts` 五个 osascript System Events keystroke
  测试增加投递能力探测（首个门控测试内 6s 试写 marker, 模块级缓存判定）：
  无人值守/缺 Accessibility 权限时显式 SKIP 而非 3×retry 失败。
- `**pnpm check` 纳入 unit + component 测试套件**——此前门禁不含任何测试,
是 12 个死测试烂在 main 的直接原因（AGENTS.md 同步更新）。
- `**buildBroadcast`** 浅拷贝 `activity` 引用，防同进程 listener 意外
mutate 污染 aggregator 内部状态。
- `**Cargo.toml` name 派生** 用 `[package]` 段锚定正则，修复
`[[bin]] name` 排在 `[package] name` 之前时项目名错取的 bug。
- `**upsertProjectFromPath` 并发**——`Map<rootPath, Promise<Project>>` 去重
in-flight 请求 + `mutate` 回调内二次 find 兜底，防止同 rootPath 落两条
不同 UUID 的记录。
- `**resolvePanelContextForPath` 静默 catch**——加一次性 warn 让磁盘故障
等失败可见。
- **emit `commandStart` sed 转义链**——前置 `head -c 4096` 后置
`tr -d '\000-\037\177'` 剥控制字符再 sed 转义 `\` 与 `"`，防命令行含
换行/tab/NUL 破坏 JSONL 行结构。
- `**JsonlObserver.processLine` disposed 守卫**——dispose 后剩余行不派发。
- `**omp/pi` 生成插件** 从 `require("node:fs/promises")` 改为
`await import("node:fs/promises")`，兼容 ESM-only Node 20+ 宿主
（原 `require` 在 ESM 环境会 `ReferenceError` 被 catch 静默吞掉，事件全丢）。
- `**hermes` Python except** 收紧到 `except OSError`，不再宽泛 catch
`Exception` 掩盖内部 bug。

### Upgrade notes

⚠️ **HTTP → JSONL cutover 一次性代价（受影响：从 <此版本前的 pier 版本> 升级）**

老版本 pier 装到用户 `~/.claude/settings.json` / `~/.factory/settings.json` /
其他 hooks.json 里的 curl 条目（含 `PIER_AGENT_HOOK_PORT` 引用），在新版本
中**不再被 `isPierHookCommand` 识别为 pier-managed**，因此：

- 新 pier 的 `uninstallAllAgentHooks` 不会自动清理这些老条目。
- 老条目在新 pier 运行时 curl 会因 `PIER_AGENT_HOOK_PORT` 未设导致 EADDRNOTAVAIL
静默失败，agent 每次 hook trigger 浪费一次子进程（无功能影响，用户无感）。

**用户手动清理路径**（可选）：搜索 hooks.json 里包含
`PIER_AGENT_HOOK_PORT` 的行，手动删除。或者在关闭 pier 的
`agentStatusHooks` 偏好后再打开一次（新 pier 会走 install 幂等路径，不动
老条目，但用户可以在关闭态下手工清）。

### Removed (contract cutover)

以下老 API 已彻底删除，contract 单源：

- `AGENT_SESSIONS_CHANGED` 广播通道（→ `FOREGROUND_ACTIVITY_CHANGED`）
- `agentSessionsApi` preload API / `pier.agentSessions.*` renderer 入口（→ `pier.foregroundActivity.*`）
- `useAgentSessionStore` + `agentSessionCounts` (→ `useForegroundActivityStore` + `activityCounts`)
- `AgentSessionsBridge` component (→ `ForegroundActivityBridge`)
- `AgentSessionSnapshot` / `AgentSessionsBroadcast` / `agentSessionSourceSchema` / `agentRuntimeStatusSchema` / `runtimeStatusForHookEvent` / `tabStatusForAgentStatus` shared contract 全部删除（→ 新 `foreground-activity.ts` 契约）
- `createAgentSessionAggregator` + `agent-session-entry` + `agent-session-timers` main-side 模块（→ `foreground-activity/{aggregator,entry,types}.ts`）
- `agent-session-aggregator.test.ts` / `agent-session-store.test.ts` / `agent-tab-overlay.test.ts` 测试（→ `foreground-activity-aggregator.test.ts` 29 case）

`agentTabIconId` / `agentKindFromTabIconId` 保留在 `agent-session.ts` 契约（agent 图标命名工具，非 aggregator state）。

### Final migration (all done)

`Project` + task 层最后一里 6 项迁移全部完成，双源架构收? complete：

- ✅ task/run 契约 `projectRoot: string` 迁到 `projectId: uuid + projectRootPath: string`（TaskListResult / TaskLaunchPlan / TaskPanelMetadata / TaskRunSnapshot + PierCommand run.list/run.spawn + PierTasksAPI + PanelContext + 60+ callsite）
- ✅ Task 生命周期 wire：`task-service.startRun` / `completePanel` / `cancelRun` 走 `onTaskActivity` 回调转发 `foregroundActivityService.taskLaunched` / `taskFinished` → `ForegroundActivityAggregator`
- ✅ Project registry renderer 面：`pier://project:list` / `pier://project:changed` IPC + `PierProjectAPI` preload + `useProjectStore` + `ProjectBridge`（`pier://project:get` 早期实现，后续 hygiene sweep 因 0 caller 删除，见下）
- ✅ `panel-context-state.ts:keyForContext` 清 legacy `projectRoot` fallback 一层
- ✅ `PanelContext.projectRoot` 删（→ `projectId + projectRootPath`）
- ✅ `panel-context-resolver` 输出改产 `projectRootPath`；`upsertProjectFromPath` 兜底 catch 保留（Electron `app.getPath` 不可用时 project 保持 null，`projectRootPath` 从 gitRoot/cwd 派生）

### Cleanup (double-write collapse)

双写与 pragmatic 收敛清理，达 GREEN 终态：

- ✅ **删 `TERMINAL_TAB_CHROME_PATCHED` 广播**：main→renderer task exit chrome 通路统一走 `FOREGROUND_ACTIVITY_CHANGED` + `activityTabChromeOverlay`。删 `TerminalTabChromePatchEvent` contract、`onTabChromePatch` preload、`forwardTabPatch` wiring 依赖、renderer `mergeTabChrome` 4 层缩到 3 层（base → restore-patch → activity）。
- ✅ **删 `foreground-activity` aggregator 中孤儿 `ignoredNativeUserClosePanels` Set + `ignoreNextNativeUserClose` / `consumeIgnoreNativeUserClose` API**：该状态实际由 `terminal-task-lifecycle` 维护并消费（`terminal.ts` 唯一 caller）；aggregator 侧的副本 0 caller，双源同义 collapse 到单源。
- ✅ `**src/main/ipc/agent-session.ts` 改名 `foreground-activity.ts`**；`agentSessionService` → `foregroundActivityService`，`registerAgentSessionIpc` → `registerForegroundActivityIpc`，`closeAgentSessionResources` → `closeForegroundActivityResources`。5 处 callsite 全更名。共享契约 `src/shared/contracts/agent-session.ts` 保留（仍承担 `agentHookEventSchema` + `agentTabIconId` icon 工具函数）。
- ✅ `**terminal-task-lifecycle.ts` 职责 JSDoc 清晰化**：native shell 回调协调器（exit hint 排序 / dedupe / ignore-close / 持久化 patchTab+patchTaskStatus）。broadcast 责任明确外包给 `foregroundActivityService.taskFinished` → aggregator 单源。
- ✅ **删陈旧 sync 维护提醒**：`foreground-activity.ts:111-113` 老 `runtimeStatusForHookEvent` 与 `agent-session.ts` 同步注释（引用的函数已删）。`pi.ts:16` / `shared.ts:118` 相同注释同步更新为当前 `activityStatusForHookEvent`。

### Fixed

- `**task-service.cancelRun` 覆盖已 success activity → cancelled 的回归 bug**：
`taskRuns.cancel` 只把 pending/running 节点改状态，但 task-service 遍历 fire
`onTaskActivity.onFinished({ status: "cancelled" })` 时不看 `node.status`。
多 task DAG 部分完成后 restart 会让已 succeeded 的 tab 在 5s linger 内闪回
cancelled。修：filter 只对 `node.status === "cancelled"` 才 fire。
- **App quit 500ms debounce 窗口内 mutate 丢失**：`flushProjectStore` +
`flushPanelContextState` 从未在 `before-quit` 调用。加入
`window-service.flushOpenWindows` / `flushWindowBeforeClose` batch，与已有
flush 队列同步落盘。
- `**upsertProjectFromPath` 失败日志 flood**：`upsertWarned` 一次性 flag 换成
30s throttle 窗口，磁盘故障时不再首次 warn 后完全静默。

### Removed

- `PIER_BROADCAST.TERMINAL_TAB_CHROME_PATCHED` channel。
- `TerminalAPI.onTabChromePatch` preload API。
- `TerminalTabChromePatchEvent` contract type。
- `ForegroundActivityAggregator.ignoreNextNativeUserClose` / `consumeIgnoreNativeUserClose` API + 内部 `ignoredNativeUserClosePanels` Set（迁移到 `terminal-task-lifecycle` 单源）。

### Hygiene (best-practice terminal state)

达"最佳实践终态"的最后一波：

- **删死码**：
  - `ForegroundActivityAggregator.resetPanel` 全仓 0 caller 3 行删。
  - `pier://project:get` IPC + `pier.project.get` preload API + `useProjectById` renderer hook — 全套 forward-compat 0-caller trio 删。
  - `tests/component/terminal-panel-lifecycle.test.tsx` 里针对已删 `TERMINAL_TAB_CHROME_PATCHED` 广播的 stale mock + 相关未用 fixture 删。
- **回归测试**（覆盖 e40d01d8 的 3 项 bug fix）：
  - `task-service-activity.test.ts` — `cancelRun` fire onFinished 只对 `node.status === "cancelled"` 生效，守卫已成功任务的 activity 不被闪回 cancelled。
  - `window-service.test.ts` — flushOpenWindows / flushWindowBeforeClose 断言 `flushProjectStore` + `flushPanelContextState` 也在 flush 队列里。
  - `panel-context-resolver-upsert-warn.test.ts` — `upsertProjectFromPath` 失败的 30s 时间窗口 throttle（配合新导出的 `_resetUpsertWarnForTests` 测试重置）。
- **一致性打磨**：
  - `CollectTaskCandidatesOptions.projectRoot` / `ComposerSourceOptions` / `DenoSourceOptions` / `VscodeSourceOptions` 等所有内部 fs-path 字段全部改名 `projectRootPath`，与契约层 `TaskListResult.projectRootPath` / `TaskLaunchPlan.projectRootPath` 命名对齐；sources.ts 内部 destructure 与 utils.packageManagerFor 参数同步改名。
  - `window-service` flushOpenWindows / flushWindowBeforeClose 从 `Promise.all` 换成 `Promise.allSettled`，抽出 `flushAllStoresSettled` 单点，每一路失败独立 log 不再吞其他成功。
  - 抽 `recent-launcher.ts`（99 行）承接 recent-tasks 记忆 + 排序，`service.ts` 从 491 行降到 425 行（距硬帽 500 有 75 行缓冲，下一次 task lifecycle 变更空间充足）。
- **JSDoc + 陈旧注释**：`foreground-activity.ts` 门面 JSDoc 更新为"前台活动服务门面"（旧文本"agent-session facade 历史命名保留"删）。
