# 工具链与检查

增加或替换工具时，在同一个变更里更新本页。命令一律通过 Task 运行（`task --list`，参数写在
`--` 之后）。

## 工具

| 工具 | 版本 | 用途 | 记录在 |
| --- | --- | --- | --- |
| Rust | 1.98.0，组件 clippy、rustfmt，目标 `wasm32-wasip1`；Web 构建、`check:g2`、`check:web-storage` 与 `check:server-storage` 另需 `wasm32-unknown-unknown` | 引擎、CLI、绑定 | `rust-toolchain.toml` |
| PowerShell | 7.x | 现有 gate 脚本 `scripts/check-*.ps1` | 本页 |
| Node.js / npm | CI 用 24，本机 26 | Web npm 包、参考阅读器、TypeScript 绑定、IndexedDB 存储适配器 | `.github/workflows/ci.yml` |
| Playwright | 1.63.0 | Web 包 tarball 安装、阅读器与 IndexedDB 存储适配器，以及 VN 桌面/触屏播放器旅程；VN gate 使用 4175 端口 | `packages/narrata/web/package.json`、`examples/gamebook-web/package.json`、`examples/visual-novel-web/package.json`、`packages/narrata/kernel/js/package.json` |
| Vite | 8.2.4（各 Web/存储包及协议绑定测试统一固定） | Web 包安装测试的生产构建、阅读器构建、存储适配器浏览器测试页及协议测试运行器 | 同上；`bindings/typescript/package.json`、`bindings/typescript/package-lock.json` |
| Rolldown | 1.2.12（与 Vite 的锁定依赖相同） | 按 ESM 模块压缩 authoring/maintenance/server/shared storage JS、authoring 与 raw compatibility Wasm glue、可选地图校验器，保留独立加载边界与包内 URL；既有预算不变 | `packages/narrata/web/package-lock.json` |
| React | 19.2.8（`@rezics/narrata/react` 的可选 peer，接受 React 18 与 19） | Web 包的 React 阅读器组件、参考阅读器 | `packages/narrata/web/package.json`、`examples/gamebook-web/package.json` |
| Vitest、fake-indexeddb | 5.0.3、6.2.5 | Web 运行时包装、IndexedDB 存储适配器及旧 TypeScript 协议绑定的单元测试；协议绑定已移除旧 worker-pool 审计阻碍 | `packages/narrata/web/package.json`、`packages/narrata/kernel/js/package.json`、`bindings/typescript/package.json` |
| PGlite、node-postgres / @types/pg | 0.5.8、8.23.1 / 8.23.1 | PostgreSQL 协议一致性、CI 双连接与互动书参考宿主的在线会话；仅开发依赖 | `packages/narrata/kernel/js/package-lock.json`、`examples/gamebook-web/package-lock.json` |
| PostgreSQL | CI 服务镜像 `postgres:18`；本机官方 EDB portable 18.6 | 服务器存档的真实行锁竞争与 REPEATABLE READ 快照检查；本机在 `.temp/postgresql/` 创建临时 cluster，仅监听 loopback，检查后停止，不注册服务 | `.github/workflows/ci.yml`；本机下载来源与校验和在 `.temp/postgresql/download.json` |
| TypeScript、json-schema-to-typescript、Ajv | 5.9.3、16.0.0、8.x（lock 锁定） | Web 包 JS/声明、Rust BookView / reader-map 类型与 Ajv standalone 独立校验器 | `packages/narrata/web/package-lock.json` |
| Sigma.js、graphology | 3.0.3、0.26.0（MIT） | 作者图子路径按需加载的 WebGL 绘制与图模型；独立计量，reader 首屏不加载 | `packages/narrata/web/package-lock.json` |
| Zod | 4.6.7（lock 锁定） | 参考阅读器的宿主请求校验 | `examples/gamebook-web/package-lock.json` |
| wasm-bindgen CLI | 与 `Cargo.lock` 中的 `wasm-bindgen` 相同 | 为 Web 生成 Wasm 的 JS 绑定；构建脚本按需装进 `.temp/wasm-tools` | `Cargo.lock` |
| Bun | 1.4.0 | `goalctl`、文档检查及其测试；`check:web` 的 tarball 安装测试 | 本页、`.github/workflows/ci.yml` |
| Windows Terminal | 本机安装 | `task goal:manager` 为每个 manager 开一个标签页 | [manager 章程](../goals/manager.md#启动-manager) |
| Windows System.Speech | Windows 本机离线语音合成，无网络服务或凭据 | 生成视觉小说产品的短对白 WAV；脚本默认选择 `Microsoft Zira Desktop`，并接受文本、声音和输出文件名参数 | `products/visual-novel-demo/scripts/generate-voice.ps1` |
| Task（go-task） | 3.52.0 | 统一命令入口；CI 的 `gamebook-r1` 用 `arduino/setup-task` 安装同一版本 | `Taskfile.yml`、`.github/workflows/ci.yml` |
| cargo-deny、wasmtime | CI 安装 | 依赖审计、Wasm 一致性 | `.github/workflows/ci.yml` |
| Claude Code CLI、Codex CLI、grok | 本机安装（2026-10-05：2.1.283、0.160.0、1.0.46）；Codex 默认模型 `gpt-6.1-sol` | Goal worker 引擎，各自需要已登录 | [Goal 程序](../goals/README.md) |

## 检查

| 命令 | 内容 | 何时运行 |
| --- | --- | --- |
| `task check:g1` … `task check:g5` | 累进的 Stage 1–5 gate：fmt、clippy、全 workspace 测试，逐级加上存储、Effect、Statechart、迁移与协议测试 | 改动 `crates/**` 时运行到受影响的级别；合并前 `g5` |
| `task check:r1` | 节点栈与 Web Gamebook：节点默认/全部 feature、authoring 与 authoring Wasm 绑定的 Rust 测试和 clippy（含无 `legacy-publish` 的 reader 配置）、运行时/reader/authoring Wasm 目标检查、浏览器回归、生成文件漂移（含 authoring 接口 schema 与 Web 生成类型） | 改动 `packages/narrata/**`、`products/**`、`examples/gamebook-web/**` |
| `task check:web-storage` | 先运行 `web:build` 生成服务器测试导入的 Web 包；再检查 IndexedDB 存储适配器：类型检查、Vitest、计数器 Wasm 模块上的 Chromium 回归（端口 4183） | 改动 `packages/narrata/kernel/js/**` 或 `narrata-storage-host` |
| `task check:server-storage` | 先运行 `web:build` 生成服务器测试导入的 Web 包（CI 安装同版本 Rust 与 `wasm32-unknown-unknown`）；再检查 PostgreSQL 参考宿主：类型检查、PGlite 一致性/DDL/回滚/配额/重开、关系完整行比对与稀疏受检读取；公共维护入口的冷导入/浅恢复、用量/配额回滚、根删除/GC/重试；可选实库相同套件、冷装载双连接锁竞争、GC 与新根导入的竞争、仅 SELECT/INSERT 权限与 A/B 隔离 | 改动 `packages/narrata/kernel/js/server/**` 或服务器测试；实库用 `NARRATA_POSTGRES_URL` 指向可建临时 schema 的测试库，未配置明确跳过、不算上线通过；CI 必跑 |
| `task web:build` | 构建 `@rezics/narrata` 的 ESM、声明与四个独立 Wasm：Gamebook reader（`narrata-nodes-wasm --no-default-features`）、VN-only reader（同 crate 显式 `--features vn-dependencies`）、保留 `publishGraph` 的原始 `dist/wasm`（默认 feature）与 authoring（`narrata-authoring-wasm`），分别调用 cargo 以免 feature 合并，用 Cargo `wasm` profile（单次调用覆盖 `CARGO_PROFILE_WASM_OPT_LEVEL=z`；均 LTO）并去掉 name section；从 Rust schema 生成 BookView、VN View、VN dependency、authoring 接口类型及按需 reader-map 校验器（沿用 Ajv standalone 与 Rolldown ESM 压缩）；复制现有 IndexedDB 宿主及原样的服务器关系驱动/权威 SQL DDL 资产 | 准备宿主安装的包；产物为 `packages/narrata/web/dist/` |
| `task web:pack` | 构建后 `npm pack`，tarball 在 `.temp/web-pack/`，打印 sha256 与 sha512 | 安装与发布前审查产物 |
| `task check:web` | 类型/生成类型漂移、Vitest（含 VN checked dependencies、候选对象复用、延迟可选请求期间 Advance 与播放器媒体 lease 复用，以及 authoring 与 CLI、旧 publishGraph 字节一致和维护恢复）、reader/VN-only reader/兼容/authoring Wasm 与 JS 分别的原始与 gzip 预算、仓库外 tarball 安装；Node/Bun 的 reader 加载与 authoring 发布 A/B；Node/Bun/Chromium 从独立 tarball 完成冷库导入、完整/浅导出、页面/参数/后续选择、根 CAS、只读 dry-run、GC 与配额清理重试；Vite 生产构建的 Chromium 首屏只取 Gamebook reader Wasm、打开 VN 后才取 VN-only reader，冷跨图候选对象只在准备时请求、公共播放器复用预备场景媒体且不提前播放音频，拒绝不含 `vn-dependencies` 的自定义 Wasm，再测内容失败重试、Worker 创作发布与冻结地图比对、保存重开；实际 `/?reference` 页面按需请求受检读者地图并保留桌面/390px 请求和截图；公共短篇的真实宿主正文、在线保存核实、A/B 精确恢复、配额回滚、账号切换迟到回包和删除后旧重试（端口 4193） | 改动 Web npm 包；需空闲 4193；CI 的 `gamebook-r1` 在 `check:r1` 后运行；安装包、请求与桌面/移动/未知保存截图保留在系统临时目录 `.temp/narrata-web-install-*` |
| `task check:vn` | 构建并类型检查公共 Web 包后，检查视觉小说宿主示例，再用 Chromium 运行 1586×992 桌面与 390×844 触屏 journey；首屏不取作者模块，选择点才启动有界剧情/媒体准备，后续分支复用已解码的同版本媒体；覆盖保存/重开、checkout、context 切换、失败重试、取消释放及实际逻辑/媒体字节计量（端口 4175） | 改动 VN player、播放器示例或 host fixture；需空闲 4175；CI 在 `check:web` 后运行；PNG、分阶段计时、Wasm 哈希与脱敏测量 JSON 留在 `.temp/goal/runs/vn-player/` |
| `task vn:verify-installed -- --tarball <fixed-tarball> --receipt-label <fresh-label>` | 复制已跟踪的 VN 宿主、源稿与媒体到系统临时 `.temp/`，从给定 tarball 安装 SDK，核对 realpath 与 lock integrity；Node/Bun 经公开 `./vn/server` 重现 pack，再构建并运行实际 Chromium 桌面/触屏 journey，检查发布文件清单和哈希不变；receipt 与截图保留在该临时消费者 | 需要明确给出固定 tarball 和未使用过的 label；Goal worker 经 `task goal -- slot --heavy -- task vn:verify-installed -- ...` 运行；需空闲 4175 与 Chromium；不使用 workspace 链接或 registry 回退 |
| `task bench:g2` | 持久化与内核基准 | 改动存储或快照路径时对比 |
| `task bench:nodes` | 合成 10 万选择点作品、首屏按块加载、选择耗时与有界缓存分配计数 | 改动节点运行时或程序块加载时对比；结果与边界见[节点规模基准](benchmarks/nodes-scale.md) |
| `task docs:check` | Markdown 相对链接与标题锚点 | 任何文档改动 |
| `task check:hosted-book` | 标记兼容、创作发布、PGlite 在线存档、独立图服务和 Chromium 联合旅程 | 改动互动书宿主、适配器或图服务；需空闲 4173 |
| `task hosted-book:dev` | 启动互动书参考宿主 | 本地检查 `/?hosted-book`；服务器数据在 `.temp/hosted-book-*` |
| `task choice-graph:build` | 编译选择图服务的 ESM 和类型声明 | 构建 Node/Bun 图服务 |
| `task test:scripts` | `goalctl` 与文档检查的 Bun 测试 | 改动 `scripts/**` |

Goal worker 通过 `task goal -- slot [--heavy] -- <命令>` 运行检查，以限制并发；完整 gate 与
浏览器回归属于重型检查。见 [Goal 程序](../goals/README.md)。

公共 VN View v1 的兼容样例通过独立安装包生成：
`task goal -- slot -- node packages/narrata/web/scripts/generate-vn-view-corpus.mjs <installed-package-directory> .temp/<new-output-directory>`。
同一输入分别用 Node 与 Bun 运行并逐字节比较；生成器只接受尚不存在的 `.temp/` 输出目录。
首次审阅后加入新的版本化 corpus，现有 `fixtures/compat/` 文件不覆盖；`check:web` 经公共 reader 与
`decodeVnView` 验证冻结样例。构建生成 VN v1 的声明与校验器，预算单列其可选 JS 和共享 Wasm 增量，
完整 JS 总量包含该能力；VN 阅读器和 `./vn/player` 另有独立 JS 计量并各自在聚合中计入一次；
Gamebook reader 与 VN reader 的既有 Wasm/运行时/API 上限保持不变。VN host/player 示例只导入可选 player 子路径，
产品媒体不进入 SDK 默认导入链。

`check:web-storage` 的计数器浏览器夹具直接调用 stock CacheBackend，验证默认 StorageHost 的
冷键页、已存在/缺失对象点读、最大批次的缺失检查，以及跨批次的累计 flush 字节拒绝。
`check:web` 的维护故障矩阵同时复制到独立 tarball 消费者，包含真实 Wasm 导入的累计 flush
操作边界、回包丢失后的原字节重试、实际删除/重建库与迟到操作，以及按实际回包长度计费的接受边界。

`narrata-graph` 的增量检查为 `cargo test -p narrata-graph --all-targets`、
`cargo clippy -p narrata-graph --all-targets -- -D warnings` 和
`cargo check -p narrata-graph --target wasm32-unknown-unknown`，也经 Goal 槽位运行。
原生 release 规模基准与 Windows 峰值工作集采样的命令见[图布局基准](benchmarks/graph-layout.md)。

M1 的冷读参考入口是 `examples/gamebook-web` 的 `/?reference`：Node 测试宿主通过公共 server API
创作、编辑、预览与发布复合故事，浏览器仅按不可变对象协议读取。`/` 是保留导入兼容性的 legacy pack
示例，`/?online` 是浏览器内创作的最小示例，二者不充当冷读验收证据。聚焦命令为
`task goal -- slot --heavy -- npm --prefix examples/gamebook-web run test:e2e -- online-cold.spec.ts`；
`check:web` 把同一宿主、入口与旅程复制到 tarball 安装工程，在新浏览器上下文核对实际清单/入口块/Wasm
字节身份，并验证合流、延后后果、传参、两个结局及在线故障。开发证据在 `.temp/cold-reference-evidence/`，
安装证据在系统临时目录的 `.temp/narrata-web-install-*/cold-reference/`。

同一参考旅程现在通过可见动作复核演化报告、旧版继续、持久确认、未知写入的原字节重试、
A/B 历史回退再选择、同库再次发布 C 与迁移、受限比较的单独确认、演化后读者地图及真实刷新。
`history-reader.test.ts` 比对完整 timeline、身份、名字表、页面、analysis、lookahead 与后续选择；
历史 manifest 注册不读取整部旧作，缺 manifest/chunk 可重试且不替换持久根。
`reader-upgrade.test.ts` 组合实际 reader/在线会话与公共 evaluator，覆盖恢复、分歧、可读浅历史、
Exact、不可迁移、缺对象、CAS 与配额。raw compatibility glue 沿用已有 Rolldown 压缩，
为新增的薄 reader 接口保留预算余量，不提高已有体积上限。

`upgrade.spec.ts` 与 tarball 安装工程共用可见控件旅程，在桌面和 390px 分别验证真实创作的
分歧、恢复点/丢失报告、不可迁移、缺发布对象/重试、目标/游标/预算失效，以及维护完整导入、
冷库浅恢复后的当前页、刷新、继续选择和不完整地图。A/B/C 旅程另比对历史 A/B 的精确揭示集合、
前沿与内容上下文，包含 C 刷新后的历史继续；已核实的更新会清除属于该次未知写入的旧失败提示。
独立 tarball 的 Node/Bun/Chromium 名字表探针使用提供的每构件 names，验证时间线别名及
只有 B/C 已注册时原生/legacy A 根的异步受检恢复；不改变 M1 冷读首屏省略可选 names 的策略。

每个 git worktree 有自己的 `target/`（主 checkout 约 20 GB），并发 worker 的磁盘与编译开销
按 worktree 数线性增长。

`@rezics/narrata/reader-map` 与 `@rezics/narrata/reader-map/react` 是独立按需入口，
分别提供 schema/版本/来源受检的 HTTP 解码与可滚动 React 呈现，不导入作者图 controller、Sigma、
graphology 或 Wasm。`check:web` 用与作者图相同的打包方法单独计量 `readerMap`（React peer 外置），
含生成校验器及全部传递 JS；普通模块排除已打包的图目录，JS 总量只加一次此能力。新增基线为
53,937 / 7,662 字节（raw / gzip），上限 59,000 / 8,400，约 9% 余量。首次加入时总量为
370,418 普通 JS + 221,680 作者图 + 53,937 读者地图 =
646,035 字节；gzip 为 79,775 + 50,240 + 7,662 = 137,677，仍在既有总量预算内。
服务器入口的 `referenceRelationsSql` URL 指向包内原样 `relations-v1.sql`，由宿主显式安装。

VN 依赖查询由独立的 `vn-reader-wasm` 提供，使用相同原生 crate，显式启用
`vn-dependencies`；Gamebook root/reader 继续加载 no-default-features 的原 reader。可选对象缓存
也留在 VN 导入内，Gamebook 原有预算上限不变。新增 VN reader 与聚合 JS 预算按新增能力计量，
保留原有绝对余量；基线与上限见 [size-budget.json](../../packages/narrata/web/size-budget.json)，
实际 raw/gzip 值由 `task check:web` 输出，避免在此重复一份会漂移的测量表。

`web:build` 在生成 raw compatibility 与 VN-only Wasm 后，分别用 Node/Bun 回放
`vn-dependencies-v1` 的 8 组冻结请求/结果，并检查已驻留对象也不能接受不匹配的新字节；旧单参数
`dependencies(request)` 调用继续有效。独立安装旅程核对 Gamebook 首屏只请求原 reader 模块，
打开 VN 后才取 VN-only 模块；冷跨图候选块在准备时才请求，播放器复用预备媒体并释放呈现 lease。
