# ADR 0026：独立选择图服务与存储 v1

状态：已实施（2026-12-02）。依据[决定 20](../product/decisions.md#20-选择图服务归-narrata)。

作者图和某个存档游标的已揭示地图有独立的生命周期。发布端把受检的图交给 Narrata 服务，
游戏服务把已确认会话的地图投影交给它。之后读取图时只需要作品、发布和访问权限。读者地图
还需要当前账号被授权查看的会话与游标。

## 入口与权限

服务采用标准 `Request` 与 `Response`，便于挂入 Node 或 Bun 的站点。v1 读取路由以
`/choice-graph/v1/:workId/:publicationId` 开头，`/author` 返回既有 `GraphFiles`，
`/author/:objectId` 返回该发布的作者图 CBOR 对象，`/reader/:sessionId/:cursor` 返回既有
`ReaderMapV1`。动态路径段分别按 UTF-8 URL 编码。

访问回调由部署端接入认证和当前授权。作者和读者权限分开判断。读者账号由回调给出，
以账号、会话和精确游标选择存档地图。响应仅在当前授权下读取，缓存策略是 `private, no-store`。
写入通过服务端调用。宿主应从已确认的会话派生地图；地图解码只验证结构、构件和游标。
标题和选项保留内容引用，由内容方按权限解析。

## 持久化

服务的文件布局在 `choice-graph-v1` 下。目录以作品标识的作用域摘要和发布摘要标识。
作用域摘要为 UTF-8 JSON 字符串数组的 SHA-256，小写十六进制。

| 路径相对于发布目录 | 内容 |
| --- | --- |
| `publication.json` | 既有 `PublicationDescription` 原始字节 |
| `objects/<objectId>.cbor` | 该发布供作者读取的索引、瓦片及标签表 |
| `readers/<scope>/<cursor>.json` | 已揭示地图。作用域摘要使用依次包含账号与会话的数组，文件名用去掉 `commit:` 的摘要 |

发布先写入图对象，最后登记描述，读取端以描述的存在作为就绪标记。文件先写入同目录的临时文件，
再以硬链接原子登记最终名称。相同字节的重试是幂等的，不同字节会报告冲突。新服务实例直接读取
文件，按既有发布摘要、图对象包络和地图解码器核对内容。

本版复用 [ADR 0016](0016-graph-publication-format.md) 与
[ADR 0022](0022-authoring-publication-and-reader-map.md) 的既有格式，并为新服务保留独立的 v1
路由及布局。v1 是首个服务布局，兼容样例和读取测试见
[冻结布局](../../fixtures/compat/choice-graph-service-v1/layout.json)与
[本地参考测试](../../services/choice-graph/test/reference.test.ts)。生产部署见[选择图服务](../choice-graph.md)。
