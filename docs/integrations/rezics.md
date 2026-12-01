# REZICS 集成

更新：2026-12-02。REZICS 为互动作品接入提供书籍、章节、嵌套目录与内容解析。
Narrata 负责有状态的互动与选择图服务。以下能力请求以重建后的宿主为基线。

Narrata 的工作不修改 REZICS 仓库（[决定 13](../product/decisions.md)）。本页供维护者交给 REZICS 评估和实施；“提出”表示尚未取得宿主接受及联合验收证据。字段、限额、交换格式以现有 schema 与 ADR 为准；需要改变格式时先写 ADR，本页不另定协议。

## 调研基线与已具备的基础

2026-10-29 通过只读 SSH 检查 Fedora 上的 /home/edge/projects/rezics/rezics-next：main 为 9bc3c83d810e4540995d31ac10bf4c7f404aff58，dev 为 3415ec5b0f。检查了两个分支的 apps、packages、services、contracts、specs，尚未找到 Narrata、Gamingbook、Gamebook 或 narrata-choice 的命名接入；这不能证明没有别名实现或尚未合入的工作。以下是源码审查，没有运行 REZICS 检查或验证部署状态。

| 远端基础 | 证据位置 | 对接含义 |
| --- | --- | --- |
| Document 的块有稳定 ID，移动或编辑保留、复制换 ID；精确外部引用还固定文档修订 | packages/document/README.md 的 Interoperability | 可用于 Segment 锚点；仍需正文单元到文档修订的宿主解析层 |
| extensionBlock / extensionInline 保留 definition、version、payload、fallback | 同页 Components and exchange | 可承载选择标记；不等于已有标记编辑器或叙事执行 |
| RichTextEditor 已接入帖子编辑 | apps/web/src/threads/composer.tsx | 可复用编辑能力；作品草稿、选择编辑和试玩尚需接线 |
| 现有不可变文档读取绑定 imported field、semantic candidate 与 summary source fence | services/kernel/src/content/document-read.ts | GET /v1/documents/:id 不能直接视为通用作品正文解析器 |
| Library progress 只有 scalar_amount、cursor_position、completed_units | services/kernel/src/library/progress.ts | 可承载阅读摘要；不包含游戏变量、调用栈或提交分支 |
| 媒体用途目前是 post-image 和 cover，变体是图片 | services/kernel/src/content/media.ts | 图片底座可复用；尚不能当作通用剧情构件或 VN 音视频资源接口 |
| 命令有分区 authority、事务、receipt 与 outbox | services/kernel/src/command/command.ts | 发布和存档适配应复用宿主的权限与命令机制，保持 Narrata 的原子确认语义 |

旧版 Visual Novels 目录、旧 Studio 与旧章节模型不作为当前宿主的实现证据。2026-10-05 的方案可从本仓库历史读取；旧 [REZICS Goal 简报](rezics-goal.md) 以本次能力复核为输入。

## 所有权

| 能力 | 交付方 |
| --- | --- |
| 书籍、章节、嵌套目录、正文、选项文字、媒体、译本、内容授权与生命周期 | REZICS |
| 作品身份、草稿与游戏存档的宿主存储、发布入口、网站路由与用户身份 | REZICS |
| 节点、选择、条件、后果、叙事 ID、编译、执行、历史、存档语义与迁移判断 | Narrata |
| 选择图服务、图存储与关系投影、作者图、已揭示读者地图 | Narrata |
| 宿主专用内容解析、原生正文渲染、账号与网络存储适配 | REZICS，消费 Narrata 的类型与一致性测试 |
| 通用创作 API、发布对象生成、运行时包、阅读控制器、适配契约与诊断 | Narrata |

书籍目录的层级、排序和翻章由 REZICS 的出版结构决定。互动分支与已揭示路线由 Narrata 提供。
作者工作视图可以把正文与选择编辑组合在一起。

## 能力请求

下面七项按首发用户旅程组织，沿用旧 R1–R13 编号作为追踪对应，不新铸一套协议或任务编号。

| 首发能力 | 对应旧请求 | 状态 |
| --- | --- | --- |
| 作者草稿、选择编辑与私有预览 | R2、R4、R5、R12 | 提出 |
| 内容单元、标签、块大纲与批量解析 | R3、R5、R8、R11、R12 | 提出 |
| 完整发布与不可变对象分发 | R9 | 提出 |
| Gamebook 阅读入口与按需加载 | R1、R10 | 提出 |
| 私人游戏存档与在线确认 | R6 | 提出 |
| 书架继续阅读与完成状态投影 | R1 | 提出 |
| 撤回、访问权限、私有缓存与搜索边界 | R7 及上述请求的访问边界 | 提出 |

### 作者草稿、选择编辑与私有预览

REZICS 为作品保存正文、选项文字和 Narrata 的不透明草稿记录，提供编辑权限、修订比较更新与冲突后保留输入。作者经 Narrata 的编辑能力在正文处插入选择、编辑条件与后果、指定去向并试玩。选择标记可以使用已注册的 `extensionBlock` 定义。Narrata 校验结构记录，REZICS 按记录身份和修订存取载荷。见 [ADR 0022](../adr/0022-authoring-publication-and-reader-map.md)。

预览绑定候选草稿及本次内容修订，使用与正式阅读相同的 Narrata 执行语义；预览不会发布作品或写入读者正式存档。

验收：作者创建三段正文、两个选择点、两个结局，刷新后继续编辑；改去向后能试玩；并发保存产生可处理的冲突；匿名访问不能读私有草稿；编译失败定位到对应节点或选择点。

### 解析与结果

REZICS 提供稳定、不透明的内容单元和标签 key，映射到自身当前内容模型，不预设它们必须是 Occurrence、Work 或 Post。Narrata 持有 ContentRef 和 Segment；内容方负责文档、修订、段落与译本的对应。

发布检查获得有界的 ContentOutline：完整有序块 ID 和选择标记位置，不含正文。修订绑定是宿主本次调用或发布作业的上下文元数据，不向现有 ContentOutline 增加 revision 字段。阅读解析对同一画面的正文、回应、标题、标签使用同一语言/译本上下文，批量返回逐项 ok、unavailable 或 incompatible；不存在、无权读取与撤回合并为 unavailable。发布检查绑定当次内容修订；之后阅读可以采用新的当前修订，但该次锚点检查和正文截取须使用同一修订。

逻辑构件固定与正文修订是两种政策：当前[内容引用契约](../contracts/content-references.md)允许正文按宿主当前可用修订重新解析；本次请求不增加“所有正文永久固定”的承诺。若以后提供原样重读或离线固定章节，再交付指定修订读取及保留策略。首发可以单语言，但接口保留语言/译本上下文；多语言上线时再验收块 ID 和标签联动。

验收：正文与标签使用同一上下文；缺锚点得到明确诊断；部分引用不可用不泄露原因；预取不推进状态；宿主原生 Document 渲染与 Narrata 的段范围相同。标准解析载荷仍为文字/文字块；`@rezics/narrata/content/native` 已提供修订绑定的原生快照、段截取和文字回退适配。REZICS 把自己的 Document 转成该快照并提供原生渲染，双方用同一修订验证，不把插槽存在当作宿主转换已完成。

### 完整发布与不可变对象分发

Narrata 从受检草稿与大纲生成发布对象。REZICS 提供程序对象的按摘要读取，并为作品保存当前可玩发布的指针。接入选择图服务后，需展示选择图的发布由 Narrata 登记图对象与关系投影，确认图已就绪。依赖对象完整上传、核验且必要读取已就绪后，REZICS 复用 command/receipt/outbox 按修订号切换当前发布。

运行中的会话按自身构件摘要加载，不能随“当前发布”变化混入其他版本的程序块。旧的无正文程序构件继续可读；正文和媒体仍遵守各自保留及撤回政策。对象存放不能借用仅接受图片的上传接口。构件与发布集合以 ADR 0013、0016、0022、0023 为基线；实际生成能力随 Narrata 交付包验证。

验收：上传中断或必要对象缺失时继续提供旧发布；重复提交得到可核实的同一结果；读者运行 A 时作者发布 B，A 后续读块仍来自 A，新会话可进入 B；已发布对象内容不能原地覆盖。

### Gamebook 阅读入口与按需加载

REZICS 在作品页给出开始/继续入口。进入互动阅读时按需加载 npm/Wasm 包、当前会话和正文，沿用原生阅读器的正文渲染。Narrata 根据已确认的会话决定当前片段、可用选项和推进结果，当前 SDK 支持按清单拉取所需程序块。

验收：进入作品只取得运行时、清单和当前必要块；正文、局部回应、选择、结局正确；缺块或解析失败可以重试，不能显示成正常结局；刷新仍打开该游戏会话。首发匿名可用浏览器存档，登录读者按[ADR 0021](../adr/0021-server-save-storage.md)只在线，不先承诺登录离线双向同步。

### 章节互动场景

| 接缝 | REZICS 提供 | Narrata 提供 |
| --- | --- | --- |
| 阅读器 | 渲染原生正文片段，在锚点处挂载选择器，提供语言、内容授权和会话存取接入 | 当前正文片段与选择，按已恢复的状态判断选项与推进，确认存档后给出新位置 |
| 版本化 JSON | 文档 Schema、稳定的 `attrs.id`，以及 `extensionBlock` 的 `definition`、`version`、`payload` 和 `fallback` | 选择扩展的载荷 Schema 与校验，解析载荷中的 `ChoicePointId` 并核对当前正文锚点 |
| 编辑器 | 段落间或章末的插入位置，扩展块的保存、移动和重新打开 | 创建选择点并分配 ID，编辑条件、选项、后果与去向，以及发布前的锚点诊断 |

`narrata-choice` 拟使用通用扩展块。`attrs.id` 是正文中的位置标识，载荷引用的 `ChoicePointId`
是叙事身份。一个章节可在多个位置放选择器，每个选择点最多一个标记。扩展块的 `version` 用于
选取载荷解析器，正文修订和程序构件身份按各自契约定位。通用编辑器可保留载荷，普通阅读器可
显示 `fallback`。选项标签与正文使用同一语言和译本上下文。见
[REZICS Document](https://github.com/rezics/rezics-next/blob/9f53639b11a88354655cebe7bec8e20e74fba14c/packages/document/README.md)
与[选择模型](../contracts/choices.md#正文里只有标记)。

1. **读到章末选择。** 读者从互动入口打开章节时加载自己的存档，按已确认的位置和变量恢复。到
   章末的选择点时，阅读器挂载 Narrata 给出的选项。比如好感度达到门槛后才出现「请船长帮忙」。
2. **给对话插入选择器。** 作者在两段对话之间插入标记，打开 Narrata 的选择编辑界面设置选项。
   保存后重新打开，标记仍定位到原选择点。发布检查用本次正文修订核对锚点、顺序和叙事身份。
3. **章中进入支线再接着读。** 读者在 A 章中选「去船舱」，Narrata 调用引用 B 章正文的子图。
   子图完成后自动返回，阅读器从 A 章选择点后的片段继续呈现。若读者在支线的选择点保存，刷新
   后恢复到支线，完成后仍回到 A 的同一接续位置。存档保存调用关系，返回目标由发布构件指定。
   只读支线可以与 A 的后半段连续呈现，也可在 B 末尾编排「继续」交互，再由读者确认返回。

以上三个场景已在 Narrata 的[互动书参考宿主](#互动书-v1-参考接入)接通。REZICS 的站点注册、
原生阅读器和编辑器装配及真实联合验收仍待实施。

### 私人游戏存档与在线确认

REZICS 为读者的游戏会话提供隔离的存档库与认证传输，适配既有 ADR 0017/0021 批次协议和 Narrata CacheStore.load/persist。沿用[决定 15](../product/decisions.md#15-服务器存档实现同一个存储契约)：每“用户 × 作品”一个库，物理上使用库、对象、键三张表。新宿主的 authority 与分区如何映射到现行布局，由双方共同核对；需要改变物理布局、库作用域、生命周期或批次语义时，先提出相应决定/ADR 修订，未接受前仍以现行契约为准。

服务端原子处理对象与引用更新、修订号 CAS、重复请求、结果未知核实、配额、删除及删除后防复活。persist 只有在原子批次持久化后确认；receipt 的已接收或 outbox 的已排队不等于已保存。冲突可以首发明确拒绝并重载，不要求自动合并。

验收：收到保存成功后刷新/重新登录恢复同一构件、选择位置和变量；旧设备不能覆盖新设备的进度；超时后可回读判断是否成功；他人不能读取；已删除的库不被延迟重试复活。存档语义、对象校验、迁移与 GC 由 Narrata 提供，不由宿主 ORM 重建。

### 书架继续阅读与完成状态投影

REZICS 在游戏存档确认后，把可恢复会话的引用、最近活动与完成状态投影到 Library。现有进度能力可提供展示接缝，具体 locator 是否适合承载该引用由宿主验证；游戏完整状态保留在 Narrata 存档库。

验收：“继续阅读”恢复相应会话；投影延迟不影响存档和执行；多个分支不被压成一个章节序号；completed_units 不能被当作已做选择的证据。投影可经 outbox 更新，与存档的同步持久化确认区别处理。

### 撤回、访问权限、私有缓存与搜索边界

REZICS 在解析正文和媒体时执行当前权限与撤回政策；公开作品身份、简介与允许搜索的文本，与尚未揭示的分支正文分开处理。首发分支正文不进入普通公开全文搜索/摘要/SEO，按旧 R7 的意图实现。

宿主声明哪些内容可公开缓存、哪些只属当前账号及哪些不能持久缓存；自有 Service Worker/Cache API 也落实该策略。退出账号清理私有资源与会话隔离；清理可重新下载的程序/媒体缓存不删除未同步存档。按需加载只减少流量，不能单独证明客户端资源不被检查或读者已获授权。

验收：无权/撤回内容返回 unavailable，阅读器保留进度并说明当前不可用；切换账号不显示前一账号的私有内容；公共搜索不返回受保护分支。已合法交付到读者设备的字节不能被承诺为远程可彻底收回。

## Gamebook 完整阶段的宿主配合

这些请求对应 Narrata Goal 的 M2，首发接入后按实际交付版本验证。图服务由 Narrata 交付，站点入口与权限上下文由 REZICS 接入。

- **图入口（旧 R9/R10/R13/R1）**。REZICS 按需挂载 Narrata 的作者图和读者地图，提供确切发布、当前身份与内容访问上下文。图对象分发、投影装载、受限查询和已揭示地图由 Narrata 服务处理。见[地图与关系接入](#地图与关系接入)。
- **作品演化（旧 R9/R6/R1）**：保存发布对象集合中的可选演化描述符；受限服务作业可按授权枚举必要存档头并读取对象，调用 Narrata 影响评估后输出脱敏报告，不因此给作者开放读者存档。阅读器承接自动计划、确认、旧版继续与重新开始结果，确认及落盘前保留原进度；不自行推导迁移。
- **维护与删除（旧 R6）**：接入已交付的受检存档导入导出、有界根/pin 枚举、所选根 CAS 删除、完整性检查和 GC；宿主提供库授权、账号绑定、配额、可信时钟、grace 与作业调度，按[存档维护接入](#存档维护接入)处理清理与失败重试。在线原地浅压缩、影子库路由切换及布局迁移仍推迟。故障重试不跨账号、不复活已删除的库；物理存储继续遵守决定 15，不能把元数据投影当恢复真相。
- **多译本（旧 R3/R5）**：启用时提供同上下文的正文/标签选择、稳定块对应和缺译回退。大纲和截取绑定当次修订；这不要求为首发先建设完整翻译平台。

## Web VN 后续需要的宿主能力

传统 VN 复用前述发布、对象加载、内容引用和存档基础；逐句推进、说话者、背景、立绘、音轨的可恢复呈现状态由 Narrata 的 VN 能力与播放器提供，不进入 Library progress。

REZICS 后续增补：

- 面向作品资源的媒体身份、授权、撤回与上传，支持背景、立绘、音乐、语音等用途，不限于帖子图片容器。
- 有版本的资源清单及类型、字节数、尺寸/时长、变体信息；按授权给出资源地址。图片尺寸和音视频编码变体按实际播放器需要提供，大音视频可按需支持 Range。
- 程序块、正文和媒体独立交付，播放端能按场景预取、取消、重试；不可变资源使用稳定版本地址，更新提供新地址。
- 若产品明确提供离线下载或原样重读，再增加允许下载的范围、指定内容/媒体版本读取、保留与清理政策。浏览器资源缓存本身不承担永久存档保证。

Narrata 负责场景依赖、推进与恢复语义；播放器负责资源准备、浏览器音频解锁、解码失败和呈现协调。把故事改成 Web 分发不要求先下载全作品，也不要求把每次 DOM/音频操作写进宿主业务事件。

参考：[Ren'Py 渐进下载](https://www.renpy.org/doc/html/web.html#progressive-downloading)、[Monogatari 资源预载](https://monogatari.io/v2/configuration-options/game-configuration/asset-preloading)、[浏览器存储与清除](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)、[Cache API](https://developer.mozilla.org/en-US/docs/Web/API/Cache)。这些是分发经验，不定义 Narrata 格式。

## Narrata 自己的交付依赖

### 互动书 V1 参考接入

[参考宿主](../../examples/gamebook-web/README.md#互动书参考)使用已交付的运行时和存档协议跑通
《港灯》。迁移时，REZICS 的 `BookSource` 提供获准的正文修订和原生目录，正文块交给 `DocumentBody`
渲染。章节适配器以块 ID 建立发布大纲，编辑器通过已注册的块插入命令保持选择点身份。见
[章节适配器](../../examples/gamebook-web/src/hosted-book/document.ts)和[标记 ADR](../adr/0027-hosted-book-choice-marker.md)。

用 REZICS 的草稿修订及正式发布存储替换参考进程内的容器，保留先编译核验、再登记图、最后切换
发布的顺序。用真实用户身份解析 `CacheStore` 库与执行身份，由宿主认证端点转发已有的存储批次。
参考作者端只开放样书的章末选择标记插入，真实编辑器通过既有 Narrata 作者工具保存和校验其它选择配置。
见[作者发布](../../examples/gamebook-web/scripts/hosted-book-source.ts)和[宿主参考路由](../../examples/gamebook-web/scripts/hosted-book-host.ts)。

图服务接受受检的发布和确认会话派生的地图快照。REZICS 挂载图视图时提供当前访问授权。
参考流程在读者请求时记录对应游标的地图，记录后的图可独立读取。部署可为图服务配置自己的持久
目录，扩展关系查询时仍由 Narrata 服务管理存储。见[图服务包](../../packages/narrata/graph-service/README.md)。

### 固定 SDK 交付

宿主要求随固定版本交付物一起核对。当前主线已提供以下通用入口，调用和生命周期见[包说明](../../packages/narrata/web/README.md#authoring-and-publication)：

- 浏览器 `@rezics/narrata/authoring`、Node/Bun `@rezics/narrata/server` 的 `loadAuthoring()`：逐条记录校验/组装、ID 铸造、诊断、预览、发布及按描述和单个对象受检重开。发布返回对象与规范记录/墓碑；宿主负责完整上传、原子保存草稿及最后的发布引用 CAS。
- 根入口及 `@rezics/narrata/reader` 使用独立 reader Wasm，首屏不带编译、发布、布局或 trace；旧 raw Wasm 保留兼容入口。作者能力按需加载，部署需保留包内分别定位的 Wasm 资源。
- `@rezics/narrata/content/native` 支持同一修订的原生文档片段与文字回退；内容大纲仍不含正文或 revision 字段，具体宿主模型转换与权限由 REZICS 实现。
- 根入口的 `AuthenticatedLibrary` / `createOnlineSession` 提供固定库实例、未知保存原字节重试与保留证明、配额/冲突恢复、关闭/账号失效和删除重建接缝，并按存档的精确 artifact 打开。调用方式与宿主责任见[在线旅程](../../packages/narrata/web/README.md#authenticated-online-journeys)；宿主仍提供认证传输、库授权与对象保留。

M1 本地固定交付已通过独立 tarball 的 Node/Bun/Chromium 验证：公开创作的同一复合短篇、真实正文/标签、冷读取、A/B 逻辑隔离与在线故障恢复均有证据。接受的参考入口为 `/?reference`，`/` 仅作旧兼容示例。固定输入为版本 `0.1.0-alpha.1`、[源码 fa0266b1063428e855efea1408768029818500d0](https://github.com/rezics/narrata/tree/fa0266b1063428e855efea1408768029818500d0)、tarball SHA-256 `524a383e20ecb147351a496a26a18993aa00f00a19b03c565a123d944bf7ff19`；由维护者提供该文件，不把同版本其他构建或 `latest` 当同一输入。尚未发布 npm registry；同一产品源码树的 a6f8952 已通过[主线 CI](https://github.com/rezics/narrata/actions/runs/40923433584)。

正文依宿主当前可用修订解析，同一画面/原生片段使用一次解析快照；固定旧逻辑构件不保证历史正文永久原样可得。visits、揭示读者地图、稀疏关系与有界 PostgreSQL 装载/查询的公开 SDK 已交付并通过固定包验收，涵盖独立安装的 Node/Bun/Worker、参考阅读器浏览器及真实 PostgreSQL 检查。地图增量历史固定输入为版本 `0.1.0-alpha.1`、[源码 5c02e6107c20858b67a0ce9d643b3b9de73bc218](https://github.com/rezics/narrata/tree/5c02e6107c20858b67a0ce9d643b3b9de73bc218)、tarball SHA-256 `e2751a827b71629cf139e5d371123787af80cc19635d6285f1c4756f1fa0aaf3`；由维护者提供该文件，不复用上述 M1 历史包或同版本的其他构建。npm registry 仍未发布。存档维护能力的固定交付见下文；作者端演化规划、描述符、评估/应用控制器与只读影响作业及存档维护均已有各自固定包验收记录。最终完整 Gamebook SDK 固定包（见下文）包含完整阅读器迁移与历史读取能力及全部 M2；REZICS 真实联合验收尚未执行。

存档维护增量已通过固定包验收，涵盖独立安装的 Node/Bun/浏览器、IndexedDB 和真实 PostgreSQL。固定输入为版本 `0.1.0-alpha.1`、[源码 ffc0f966578c184ef45f36559001bc029fbdc3a2](https://github.com/rezics/narrata/tree/ffc0f966578c184ef45f36559001bc029fbdc3a2)、tarball SHA-256 `120771d9253c6185bf3e4a4ca3e5a639600fcd060dceaba791c6fbd0517c54b8`；由维护者提供该文件，不把上述历史包或同版本其他构建当作本次输入。npm registry 尚未发布。

后续接入以本次完整 Gamebook SDK 固定包为基线：版本 `0.1.0-alpha.1`，[源码 a36d4966d7bf40df9e03f38e5d080885d73595ff](https://github.com/rezics/narrata/tree/a36d4966d7bf40df9e03f38e5d080885d73595ff)，tarball SHA-256 `0a1ed393ab8b60ad1400609fcd26b0a060911917fce88169efc459d25819da30`，对应[主线 CI 记录](https://github.com/rezics/narrata/actions/runs/41182162270)。此包包括 M1 与原定全部 M2 的作者图、关系、演化、存档维护及完整阅读器历史/迁移能力。M1、地图、维护的旧 tarball 仍保留各自历史身份与验收证据，不拼成或互换为最终包。最终包本地验收包括 138 项 Web 包测试、25 项独立安装故障用例、Node/Bun/Chromium 提供历史名称的旅程、桌面与 390px 阅读器全矩阵；R1、存储、脚本与文档检查均通过。npm registry 尚未发布；REZICS 真实联合验收尚未执行，七项能力请求仍为“提出”。

REZICS 侧需保留每个历史构件的精确清单、程序块，以及随发布提供的名称元数据，并按需提供该构件；升级界面呈现 SDK 评估报告，对要求确认的计划取得读者确认。存档服务提供耐久的修订比较写入，结果未知时保留原请求并核实，同时落实账号隔离及关闭/删库生命周期。升级已确认后，只有在对应构件的正文与标签解析就绪时才开放新画面的选择；尚未就绪时保留已确认进度并允许重试。接口操作顺序见 [SDK 在线旅程说明](../../packages/narrata/web/README.md#authenticated-online-journeys) 与 [存档维护说明](../../packages/narrata/web/README.md#save-maintenance)。

[Gamebook SDK](../../packages/narrata/web/README.md) 的完整固定包已通过本地及主线 CI 验收，源码与包身份见上文；tarball 由维护者提供，安装前核对固定身份。Web VN 的阅读、播放器、作者入口和候选准备使用下文最终固定 SDK。旧 VN1 播放器切片 `b5c8457630177173ea233a569bb0eb5c7f845e8d` / `4c77f0511fe1239c22fc6685e08fa8c84e0ca6e4e6b746abad169eda7861c649`、阅读 API 切片 `e81a492` / `11db5e10fbe1a6319ae921fb90e1d30bcc00678c5d679bf9886dc078f5a13299` 和完整 Gamebook 包保留各自历史身份，不与最终 VN 包互换。

播放端从 `@rezics/narrata/vn/player` 创建协调器，宿主提供内容、媒体解析与呈现适配；参考实现位于 `examples/visual-novel-web/`。协调器借用 reader，关闭呈现只释放呈现资源，不代表存档已确认；写入结果未知时先通过原 reader 核实/重试，再结束 reader 生命周期。场景资源重试不重复叙事输入。

参考 reader 关闭自动候选准备，先只取入口所需图块、当前画面和 reader；抵达选择点后才以显式逻辑/媒体上限调用 `retryCandidates()`。宿主从类型化角色提示选择变体，并让当前画面与候选资源走同一个解码辅助函数；候选音轨只解码、不播放。同授权 scope 下，A/B reader 可以通过有界的宿主缓存复用完全相同的媒体字节（scope、kind、provider、key、revision、variant）；缓存上限为 16 MiB、32 项。解码后的 Image/AudioBuffer、Object URL、audio context 和 playback source 仍属于各自 reader/presentation，绝不跨会话共享。Revision 或 scope 改变会使用独立的字节键；上下文和 viewport 改变会取消旧工作、释放候选 lease 并按新 scope/variant 重新准备。部分候选结果不会阻止可用路线继续，资源重试只重做呈现。

最终 VN reference-host 消费包固定为版本 `0.1.0-alpha.1`、源码 `2745b876a66d079ff8ecd573239c27e8fb3a1d3e`、SHA-256 `2fae09fba6fffcbfefb395c524a030ed6d0c320634035586e99167574307344e`、2,275,288 字节；SHA-512、源输入哈希和每次运行证据保存在新 receipt。`examples/visual-novel-web/scripts/verify-installed-reference.mjs` 与 `task vn:verify-installed` 需要显式 tarball 和新 label：它复制已跟踪的 reader、源稿、公共对象和媒体到系统临时 `.temp/`，安装该精确 tarball，分别经 Node 与 Bun 的公开 `@rezics/narrata/vn/server` 构建相同 pack，再构建实际宿主并跑 Chromium journey。receipt、请求和字节测量、lease 释放证据与截图都留在独立消费者目录；不会覆盖旧 label。此本地包消费不表示 npm registry 已发布，也不替代 REZICS 真实联合验收。

最终参考宿主固定源码为 `ac9bdfb4d65fd47eaf7cab1947bf23db53533579`。该源码的 VN、脚本和文档检查，以及仓库外固定包的 29 项 Chromium 桌面/手机旅程均通过；该精确宿主源码的[最终主线 CI](https://github.com/rezics/narrata/actions/runs/41391404595)八项成功，覆盖 Windows/Ubuntu 阅读、Web 与 VN 旅程、跨平台 Rust、服务端存储和文档/脚本；SDK 源码与此前[八项成功的 CI](https://github.com/rezics/narrata/actions/runs/41317830696)保持一致。独立消费者 label 为 `main-vn-final-ac9bdfb`，receipt 位于系统临时目录的 `.temp/narrata-vn-reference/<label>/receipt.json`。Node/Bun 的 pack SHA-256 均为 `ac0b0e97bf9b20a99d6388b8e125a50f5b412cd0e3f6fc8fdf2075bd4eccdb10`，两次发布及浏览器预览前后 34 个发布文件的完整哈希清单一致。

该消费记录中，首屏只取 539 字节清单、1,040 字节入口剧情块及当前媒体，只加载一个 reader Wasm，作者编译器保持懒加载。选择点才取得 337/346 字节候选剧情块并准备媒体；进入目标复用已准备资源。额外的真实语音候选解码 116,868 字节而未提前播放。A/B 固定逻辑、同授权媒体字节复用、变更 revision/scope 的隔离、可用分支不等待可选 I/O、有界部分准备、取消释放，以及缓存清理后未知存档原字节重试均有浏览器证据。资源时序和体积来自本地参考宿主测量，不代表 REZICS 的网络性能。

复现时由维护者提供上述固定 tarball，并使用尚未使用过的 label：

```powershell
task vn:verify-installed -- --tarball <fixed-tarball-path> --receipt-label <new-label>
```

需要作者入口时，历史作者 API 切片为 `0.1.0-alpha.1`、[源码 c0d3ddfdd8e46f15a68c4296fb954e2a2def3408](https://github.com/rezics/narrata/tree/c0d3ddfdd8e46f15a68c4296fb954e2a2def3408)、tarball SHA-256 `672601eec2733cece12c5aeb62d8c70ebb729688354e80bc7ed453586c33ece7`；它与前述播放器历史切片身份分别保留。浏览器 `@rezics/narrata/vn/authoring` 和 Node/Bun `@rezics/narrata/vn/server` 提供同候选校验、编译和不可变对象导出，具体调用见[包说明](../../packages/narrata/web/README.md)。参考作者流程已接入真实宿主正文编辑和隔离即时预览，预览不写正式发布指针或读者存档；固定最终包的独立安装与联合旅程仍按上文区分。七项 Gamebook 请求仍为“提出”，npm registry 尚未发布，真实 REZICS 联合验收尚未执行。

### 地图与关系接入

Narrata 的选择图服务提供作者图对象和已确认读者地图的独立存储与授权读取。宿主使用 SDK 派生
地图后提交给图服务。关系表和数据迁移由后续 Narrata 服务扩展提供。见[图服务契约](../contracts/graph-and-analysis.md#选择图服务)
及 [SDK 地图接口](../../packages/narrata/web/README.md#reader-maps-and-relation-hosting)。

REZICS 提供作品和章节标识、当前发布与访问权限，并按需显示 Narrata 的图入口。正文与标签继续经
REZICS 的内容解析取得。普通阅读器的目录、上下级与前后章沿用书籍发布的编排。

联合验收时，用同一本有嵌套目录的书验证普通导航与互动分支。作者图按作者权限提供完整结构，读者
地图仅呈现已揭示路线。账号、作品发布或已确认游标变化后，图入口按新上下文重新读取。

### 存档维护接入

按[包说明](../../packages/narrata/web/README.md#save-maintenance)按需加载 authoring/server，调用 `createMaintenance`，绑定已授权传输和不可变 StoreId，注册存档需要的精确受信发布。先 `inspectSave` 核实完整/浅 checkpoint 或 legacy JSON 的 artifact/cursor，再按观察到的修订调用 `importSave`；`expected_revision: null` 只允许目标不存在时创建。`exportSave` 导出完整或浅 bundle；浅导出的祖先数是下限，额外保留重建精确当前页面、局部回应和调用参数的上下文，不足时在移动持久根前拒绝。完整导出和 replay 仍拒绝真正截断的历史。重新打开时，宿主按存档的精确构件身份提供其清单、必要程序块及可用的名称元数据；完整阅读器迁移、时间线和按需历史读取包含在上文固定 SDK 包中，具体调用见 [在线旅程说明](../../packages/narrata/web/README.md#authenticated-online-journeys)。

用 `run` 分页读取 roots/pins，按返回游标继续；展示可删除的根，在读者选择后用已观察修订和 commit 调用 `delete_roots`，冲突时重读。`integrity` 只读；`collect` 必须显式提供可信 Unix 秒时钟、`grace_seconds` 和 `dry_run`，先展示候选再执行。有限或无效扫描不能授权 GC；全部对象仍被根保活时可能无法回收空间，不能因配额自动删除读者保留的路线。原生读取按预算在复制对象载荷前拒绝；Web 的 `load_bytes` 是完整编码回复的累计接收阈值，可能先收到一个符合传输上限的拒收回复，再阻止其进入维护缓存/Wasm，不能当作宿主网络 I/O 或分配内存的硬上限。

Node/Bun 使用 `openLibraryMaintenance(authorizedPostgresStore)`，从同一 `PostgresStore.usage()` 读取一致的使用量和配额。确定的 quota 拒绝保留原库：重新读取、明确选择根、CAS 删除、检查 dry-run、执行 GC，再显式重试导入。写入结果未知时暂停其他维护操作；`retryPending()` 只重传原字节，随后重读持久根确认结果，不重跑原操作或恢复丢失的返回值。结束后 `close()`；使用 `AuthenticatedLibrary` 继承账号关闭处理，普通已授权传输须由宿主在账号切换或删库时关闭旧句柄。

认证、账号与库绑定及作业调度仍由 REZICS 实施，能力请求保持“提出”。SDK 不自动安装或迁移宿主数据库 schema；在线原地浅压缩、影子库构建与 CAS 路由切换、布局迁移及后台调度仍按 ADR 0021 推迟，不能将浅导出重新导入原库当作原地压缩。存档保留策略见[存储与存档](../contracts/storage-and-saves.md#保留策略由宿主选择)。

## 首次联合验收

使用固定 npm tarball/版本、源码提交与校验和，在 REZICS 的真实浏览器环境完成：作者建短篇并保存，私有预览、修改并发布 A；读者选择后退出；作者发布 B；旧读者恢复 A，新读者进入 B；模拟存档写入结果未知、设备冲突、正文撤回与账号切换。

记录双方源码提交、包版本、内容解析策略、存档模式、实际通过项与缺口。Narrata 的模拟宿主检查和 REZICS 的单仓库检查都不能代替这条联合旅程。真实 REZICS 能力尚未接受时，不把“提出”改写为“已支持”。

### Web VN 真实联合验收

后续 VN 使用固定播放包，在真实宿主打开多场景短篇：开启声音，逐句推进与选择分支，跨场景按需取得背景/立绘及音乐或语音，中途保存后关闭重开并恢复对白和场景/音轨状态；模拟资源失败、重试和撤回，确认不重复推进或丢失进度。

记录资源请求范围、恢复策略、双方版本和实际通过项。该旅程在 REZICS 就绪后执行；Narrata 的模拟宿主与安装包交付可独立完成，但真实联合旅程通过前不宣称 VN 产品已上线。
