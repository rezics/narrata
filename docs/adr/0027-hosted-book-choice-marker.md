# ADR 0027：章节中的版本化选择标记

状态：Accepted（2026-12-02）。依据[选择模型](../contracts/choices.md)与[REZICS 章节互动场景](../integrations/rezics.md#章节互动场景)。

采用 REZICS Blocks 文档的 `extensionBlock`。`definition` 为 `narrata-choice`，`version` 为字符串
`1`，`payload.choicePointId` 引用 Narrata 铸造的选择点。文档拥有独立的稳定块 `attrs.id` 和 `fallback`。
文档与程序通过块 ID 和选择点 ID 关联。选项、条件与去向继续使用 Narrata 草稿与编译对象。

这是宿主扩展的第一个版本。此前渲染路径使用通用扩展块的回退文本并保留原载荷。支持本定义的
适配器校验已知版本，未知定义和版本继续走通用回退路径。构件、在线存档及通用 `ContentOutline`
使用既有编解码路径。未来版本按标记的版本选择解析器或显式迁移，保留已发行的标记读取证据。

同一发布的多个译文保留选择点和对应块锚点。发布时由 Narrata 验证标记与当前片段配置的归属及顺序。
运行时的返回目标仍由子图调用点定义。REZICS 阅读器依据呈现片段渲染原生内容。

[冻结样例](../../fixtures/compat/hosted-book-marker-v1/manifest.json)覆盖原有章节、已注册标记及未知
扩展。参考适配器的[测试](../../examples/gamebook-web/src/hosted-book/document.test.ts)校验字节、往返
保留和进入 Narrata 大纲的标记。
