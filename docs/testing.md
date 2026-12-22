# 验收记录

## 本地工作区复验

2026-12-22（北京时间），Windows、Node 24.22.3、npm 10.9.4、Playwright 1.66.1。使用现有依赖，通过 Node 调用本机 npm CLI，完整执行默认入口和跨浏览器专项。工作区基于 `f6c4b85`，包含未提交和未跟踪的源码。以下数字仅适用于该工作区。

| 阶段 | 命令 | 本地结果 | 核验范围 |
|---|---|---|---|
| 类型与静态检查 | `npm run check`、`npm exec --offline -- eslint .` | 通过 | TypeScript 与全仓 ESLint |
| 单元测试 | `npm run test:unit` | 86 通过 | 5 个文件，年龄、BMI、目标、里程碑、极端组合与日期 |
| 集成测试 | `npm run test:integration` | 47 通过 | 6 个文件，约束、回滚、并发、权限、历史、模拟和漏斗 |
| 生产构建和默认浏览器 | `npm run test:e2e` | 81 通过 | Next.js Webpack 生产构建，Windows 系统 Chrome |
| 总入口 | `npm test` | 214 通过 | 上述三阶段之和，退出码 0 |
| 兼容性专项 | `npm run test:compat` | 36 通过 | Chromium、Firefox、WebKit 各执行相同的 12 项，退出码 0 |

默认套件包含[会话过期](../tests/browser/session.spec.ts)、[双标签页冲突](../tests/browser/conflict.spec.ts)、[六档视口](../tests/browser/accessibility.spec.ts)、[报告打印](../tests/browser/print.spec.ts)及[漏斗](../tests/integration/funnel.test.ts)。兼容性专项复用默认套件中的场景，不累计为新的独立用例。视口宽度为 320、375、390、430、768、1440 CSS 像素，检查触控区域、遮挡、焦点、错误关联和减少动态效果。

两次浏览器运行均构建 `.next-test` 并启动生产服务器。测试脚本创建独立环回 PostgreSQL，部署 `001_initial` 和 `002_funnel`，结束时关闭。另起临时集群执行 `SHOW server_version` 得到 17.12。通过[样本脚本](../scripts/sample.mjs)在该隔离环境重放同一支付事件，数据库只有 1 份报告和 1 个支付事件。漏斗汇总为 started、submitted、paid 各 1，直接 API 调用未挂载页面，preview 为 0，转化率为 null。已清理该次临时凭据文件。

## 线上与 CI 核对

复验时 GitHub main、本地 HEAD 及 Render 标记为 live 的部署均为 [f6c4b85122535db542e28393edfc0ab98ec745f3](https://github.com/ilikeicecream370-ops/fitpath-health/commit/f6c4b85122535db542e28393edfc0ab98ec745f3)。[Verify 50653373727](https://github.com/ilikeicecream370-ops/fitpath-health/actions/runs/50653373727) 已完成，结论为 success。通过 GitHub Actions API 核对实际任务只有 validate，安装、类型检查、ESLint 和 npm test 均成功。该次运行不包含本地新增的三引擎矩阵。

[线上演示](https://fitpath-health-jxbu.onrender.com/) 首次访问返回 502，之后恢复 200，原因未确定。用两个独立 Playwright 上下文分别填写虚构女性、30 岁、168 cm、72 kg、每周 3 天。第 3 步后刷新恢复，免费预览均为 BMI 25.5，响应无 calories、curve、targetDate。关闭解锁弹窗未付款，再次打开确认模拟支付，每个上下文仅一次支付，解锁前后报告标识一致，再次刷新仍返回同一份完整结果。

| 目标 | 视口宽度 | 目标体重 | 解锁后 kcal/天 | 曲线 |
|---|---:|---:|---:|---|
| 减重 | 1440 | 68 kg | 1970 | 17 点，末点 68 kg |
| 保持 | 375 | 72 kg | 2189 | 2 点，末点 72 kg |

线上两条流程都经过第 4 步及运动天数单选，未出现历史按钮，完整响应没有 algorithm。工作区保持模式自动保存第 4 步，提供周历、历史和对比，会员响应包含 algorithm。线上仅执行上述演示，未做故障注入、支付重放或直接数据库操作。

## 提交前判断

本地验证支持提交评审。提交前需把未跟踪的组件、业务库、测试、文档、漏斗脚本和 `prisma/migrations/002_funnel/migration.sql` 与已跟踪改动一并纳入，避免只提交 `git diff` 可见部分。检查暂存清单，排除 `output/`、私有样本和测试工件。当前没有覆盖新版的远程 CI 或部署记录，发布验收仍需新提交的 CI 和获授权的版本核对。

## 如何复现

在普通用户下执行 `npm ci`，准备 Chrome 或运行 `npx playwright install chromium`，然后运行总入口。CI 还安装 Chromium 系统依赖。测试入口创建临时集群、部署迁移、设置随机端口，使用独立 .next-test 目录构建。仅在失败时保留浏览器追踪和截图供排查。样本均为虚构数据。

## 跨浏览器兼容性

在项目根目录执行 `npm ci` 后，按需运行以下命令。只测试一个引擎时只需安装对应浏览器。Windows 默认入口可用系统 Chrome，兼容性入口使用 Playwright 配套引擎。

```sh
npx playwright install chromium firefox webkit
npm run test:compat -- chromium
npm run test:compat -- firefox
npm run test:compat -- webkit
```

一次运行全部引擎用 `npm run test:compat`，共用一次 Next.js 构建和一次临时 PostgreSQL 集群，各测试使用独立浏览器上下文。各命令使用同一本地 `.next-test` 和 `test-results` 目录，请在同一工作区串行运行。Linux 上可用 `npx playwright install --with-deps chromium firefox webkit`。仅无头运行时可加 `--only-shell` 精简 Chromium 安装。

- [流程测试](../tests/browser/flow.spec.ts)覆盖减重草稿恢复、保持报告、免费与解锁内容、模拟支付、跨用户隔离以及保存、提交和支付响应丢失后的重试。
- [保持模式测试](../tests/browser/maintenance.spec.ts)覆盖保持目标自动保存、断线恢复、幂等重发和切换目标。包含 Chromium 专属协议的其他测试仍在默认入口运行。
- [CI 工作流](../.github/workflows/verify.yml)在 push 和 pull request 时为每个引擎单独执行安装和测试。一个引擎失败时其他任务继续。失败时下载对应的 `compatibility-failures-引擎名` 工件，保留 3 天。本地失败文件位于 `test-results/`，下次运行前请保存所需文件。使用 `npx playwright show-trace <trace.zip 的路径>` 在本地检查失败追踪。追踪可能包含临时测试会话信息，请勿公开转发。

## 关键证据

1. **恢复**　完成前三步关闭页面，新页面复用浏览器上下文后显示第四步。对步骤保存、最终提交和模拟支付分别拦截已成功的响应，模拟断网，重试后不重复写入。
2. **权限**　免费报告按字段白名单比对，检查提交、恢复、初始 HTML 的响应。用户 B 建立有效会话后读取 A 的报告必须返回 404，已付费 B 同样受限。
3. **事务**　两个同版本写入并发时只允许一个成功。重放同一支付事件只写一条记录。临时在测试库增加激活约束，使事件写入后的订阅更新失败，确认事件数为零，再移除约束重试。
4. **算法**　固定 2026-12-01 UTC，女、30 岁、168 cm、72 kg、目标 68 kg、每周 3 天。预期 BMI 25.5、摄入估算 1970、目标日 2027-03-23、共 17 点。预期值独立于实现。运行 `npm run test:coverage` 得到 lib/health.ts 的 44/44 分支、50/50 语句、10/10 函数、45/45 行。[覆盖配置](../vitest.config.ts)只统计该文件，不含拆出的测量和目标模块。详见[算法边界](health-boundaries.md)。
5. **历史查询计划，本轮未重测**　在独立库生成 2 万条虚构用户和对应测评，ANALYZE 后对按用户查询最近测评的排序查询执行 EXPLAIN (ANALYZE, BUFFERS)。命中 assessments_userId_createdAt_idx，3 个共享缓冲区命中，单次执行 0.030 ms。这是本地查询观测，不代表公网延迟或负载承诺。

## 未覆盖项

模拟支付没有真实银行结算与退款流程。匿名会话不提供换设备恢复。兼容性任务覆盖选定流程，Playwright WebKit 不能代替真实 Safari 和真机软键盘验证。并发用例验证冲突语义，不代表压力、故障转移、备份恢复或生产安全审计。平台冷启动和网络故障需在部署环境单独验证。
