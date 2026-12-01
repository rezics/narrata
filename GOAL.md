# Narrata Goals

当前交付顺序：先完成 Gamingbook 的正文与分支选择，再推进纯 Web 传统视觉小说。REZICS 的能力请求只写在[集成文档](docs/integrations/rezics.md)，由 REZICS 自行实施。产品方向见[目标](docs/product/goal.md)与[编号决定](docs/product/decisions.md)。

## 已交付基线

[Gamebook SDK](packages/narrata/web/README.md) 已完成首发及完整阶段能力交付；固定源码、包校验和与验收记录见[集成交接](docs/integrations/rezics.md#narrata-自己的交付依赖)。该固定 Gamebook 基线继续保留，Web VN 不重新派发或改写已交付能力。

模拟宿主和独立安装验收表示 Narrata SDK 交付证据齐备；Gamingbook 的实际产品可用还需双方固定版本的真实联合验收。

Web VN 的 VN0 → VN3 SDK、可恢复播放器、候选准备与参考作者流程已完成单仓库交付。最终参考宿主的独立固定包 29 项浏览器旅程及[主线 CI](https://github.com/rezics/narrata/actions/runs/41391404595)八项成功；固定源码、包校验和与复现操作见[集成交接](docs/integrations/rezics.md#narrata-自己的交付依赖)。真实 REZICS 联合验收尚未执行，npm registry 尚未发布。

## 当前 Goal

暂无活动 Goal。互动书 V1 已完成参考宿主验收，迁移入口和真实站点联调范围见
[REZICS 集成](docs/integrations/rezics.md#互动书-v1-参考接入)。

## 接续

[Goal 程序](docs/goals/README.md)说明登记、派发、合并与关闭；manager 遵循[章程](docs/goals/manager.md)，worker 遵循[协议](docs/goals/worker.md)。
