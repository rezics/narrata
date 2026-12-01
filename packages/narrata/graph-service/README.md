# Narrata 选择图服务

服务保存作者图与已确认会话的读者地图。站点通过 `ChoiceGraphService.handle(request, authorize)`
接入读路由，通过 `publish(workId, publication)` 登记已经校验的发布，通过
`recordReaderMap(scope, map)` 保存账号、会话与游标对应的地图。调用方从受信任的已确认游戏进度
生成该地图。认证回调对每次读取提供当前权限，给读者请求返回已认证的账号。

在仓库根目录运行 `task choice-graph:build` 构建 Web SDK 与服务包。
ESM 输出位于 `dist/index.js`，可接入 Node 或 Bun。构建和验证命令由仓库工具链记录。
部署时为服务配置独立的私有持久目录，目录所在文件系统须支持同目录硬链接。图和读者地图
使用的版本、发布顺序与权限契约见 [ADR 0026](../../../docs/adr/0026-choice-graph-service.md)。
