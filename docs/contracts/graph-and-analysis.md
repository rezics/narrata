# 图、分析与摘要

状态：SDK 已交付发布计算、受检分发、Web 作者视图和基于存档的已揭示读者地图。首版图服务已能独立
保存和读取作者图及已确认地图快照。依据见[决定 20](../product/decisions.md#20-选择图服务归-narrata)与
[图渲染调研](../research/2026-10-05-choice-granularity-and-scale/graph_rendering.md)。

## 选择图服务

Narrata 维护独立的[选择图服务包](../../packages/narrata/graph-service/README.md)，用标准 Web
请求与响应提供作者图和已揭示地图读取。v1 使用私有持久目录。可在后续关系查询部署中复用
`PostgresRelations` 和 `rezics-next` 的 TypeScript/Bun、Elysia、PostgreSQL 技术栈，图存储与
迁移仍由 Narrata 服务管理。版本和权限边界见 [ADR 0026](../adr/0026-choice-graph-service.md)。

图服务按确切的作品发布登记图对象与标签引用。已保留的图可在游戏引擎离线或存档格式
不兼容时继续查询。正文与标签仍由内容方按当前权限解析，图表达结构上的可能走向，运行时按游戏
状态判定当前可执行的选项。其他引擎可在有受检导入接口后交付自己发布的图。

REZICS 提供普通书籍的内容、章节、嵌套目录和授权。图服务使用作品与发布标识组织图数据，
按当前访问上下文分别授权作者图和读者地图。REZICS 的接入边界见
[地图与关系接入](../integrations/rezics.md#地图与关系接入)。

## 发布时计算

发布计算见 [narrata-graph](../../packages/narrata/tooling/crates/narrata-graph/src/lib.rs) 与
[行为测试](../../packages/narrata/tooling/crates/narrata-graph/tests/publication.rs)；
[基准](../development/benchmarks/graph-layout.md) 记录算法取舍、规模证据与已知限制。

发布计算属于工具链，浏览器不做整图布局。

## 交付格式

[ADR 0016](../adr/0016-graph-publication-format.md) 记录几何、内容标签与宿主摘要分开的理由。
编码、形状与兼容性以 [wire 编解码器](../../packages/narrata/tooling/crates/narrata-graph/src/wire.rs)、
[摘要 schema](../../packages/narrata/tooling/crates/narrata-graph/schema/summary-v1.schema.json)、
[伴随文件 schema](../../packages/narrata/tooling/crates/narrata-node-tools/schema/graph-files-v1.schema.json)与
[兼容测试](../../packages/narrata/tooling/crates/narrata-graph/tests/distribution.rs)为准。
SDK 发布用法见[接入说明](../../packages/narrata/web/README.md#authoring-and-publication)；
compose 文件入口与多大纲用法见[实现](../../packages/narrata/tooling/crates/narrata-node-tools/src/compose.rs)及
[测试](../../packages/narrata/tooling/crates/narrata-node-tools/tests/publish.rs)。
每个内容方提供原文语言的大纲；没有提供的内容方会跳过相应检查，宿主不能把它当作检查通过。

## 作者视图

宿主用法见[接入说明](../../packages/narrata/web/README.md#author-graph)，实现与行为见
[Web 图入口](../../packages/narrata/web/src/graph/index.ts)、
[控制器测试](../../packages/narrata/web/test/graph-controller.test.ts)与
[浏览器测试](../../examples/gamebook-web/tests/graph.spec.ts)。

查看完整作者图需要查看未揭示路线的权限。
预计算坐标服务于结构探索，不代表内容顺序或语义真实性。第一阶段只读；局部富节点编辑器
与全作品星图仍是后续能力。

## 读者地图

已交付的已揭示地图用法见[接入说明](../../packages/narrata/web/README.md#reader-maps-and-relation-hosting)，
数据与投影边界见[实现](../../packages/narrata/tooling/crates/narrata-authoring/src/maps.rs)及
[测试](../../packages/narrata/tooling/crates/narrata-authoring/tests/maps.rs)。
服务端只向地图客户端下发已揭示数据，可显示"见过但未选"的选项占位；**不下发未揭示的节点**，
下发即剧透。按 [ADR 0022](../adr/0022-authoring-publication-and-reader-map.md)，坐标按首次访问顺序
紧凑分配，追加访问不重排旧节点；不复用作者全图布局，避免包围盒和空隙泄露隐藏规模。
当前 SDK 从已授权的确切构件、存档与迁移证据派生访迹。图服务首版按发布、账号、会话和游标独立
保存派生的地图快照。再次读取已保存的地图无需重放，首次生成仍需相应历史证据。历史缺失时展示
已知部分和缺失状态。
客户端存档和访迹的用途限于个人路线展示与剧透保护，付费授权和奖励使用各自的受信证据。

以下仍是后续产品意图，不属于当前已揭示地图的交付范围：

- 形式参照分章流程图（Detroit: Become Human、Zero Escape）：章节概览 + 单章流程图，作者
  定义的锁，跳转即恢复读者自己在该节点的存档。
- 社区选择比例只在达到聚合阈值后显示。

## 语义摘要

发布时可导出供图服务或独立索引使用的结构摘要。
[语义摘要](../../packages/narrata/tooling/crates/narrata-graph/src/summary.rs) 表达结构上的路线
近似，不证明分支条件可行，也不替代完整诊断。任意图不能保证固定事实条数，不能静默截断。

人物或实体首次出现需要实体模型，当前不推断这些事实；
未来接入也须保留宿主对读者剧透边界的控制。
