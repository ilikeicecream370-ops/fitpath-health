# FitPath · 健康测评与模拟订阅

**[立即体验测评](https://fitpath-health-jxbu.onrender.com/)** · [API 文档](docs/api.md) · [CI 运行记录](https://github.com/ilikeicecream370-ops/fitpath-health/actions/workflows/verify.yml) [![校验结果](https://github.com/ilikeicecream370-ops/fitpath-health/actions/workflows/verify.yml/badge.svg)](https://github.com/ilikeicecream370-ops/fitpath-health/actions/workflows/verify.yml)

[数据库关系图与事务](docs/architecture.md) · [自动化测试](docs/testing.md) · [AI 协作复盘](docs/ai.md) · [界面设计](docs/design.md)

从目标选择到查看完整报告共五步。每步保存后，在原匿名会话有效期内可恢复，期限为创建后 7 天。先展示 BMI，再经模拟支付解锁完整数据。仅供虚构样本演示，请勿填写真实健康信息。没有真实扣款，预测不构成健康建议。

## 交付状态

2026-12-22（北京时间）复验时，GitHub main、本地 HEAD 和 Render 的 live 版本均为 [f6c4b85](https://github.com/ilikeicecream370-ops/fitpath-health/commit/f6c4b85122535db542e28393edfc0ab98ec745f3)。[该提交的 Verify](https://github.com/ilikeicecream370-ops/fitpath-health/actions/runs/50653373727) 通过。首次线上访问返回 502，稍后恢复，两种目标均走通免费预览、模拟支付与刷新。

**本地工作区还有未提交功能。** 保持目标自动保存、进度冲突与会话恢复提示、历史和对比、会员频率模拟、打印、漏斗及三浏览器 CI 矩阵均需随新版交付。直接克隆上述提交只能复现线上基线。新版在本地通过默认 214 项和跨浏览器 36 次执行，详见[复验记录](docs/testing.md)、[算法边界](docs/health-boundaries.md)与[漏斗口径](docs/funnel.md)。

首次打开若看到 Render 加载页，请等待服务唤醒。看到「你希望体重怎么变化？」即可开始。续填和模拟支付步骤见下方「评审路径」。

![FitPath 目标选择](docs/home.png)

## 本地启动

需要 Node.js 24 和 npm，使用普通用户运行。Windows x64 或 Ubuntu x64 下本地模式使用 npm 随附的原生 PostgreSQL，首次安装需要联网，不要求 Docker 或云账号。

```sh
git clone https://github.com/ilikeicecream370-ops/fitpath-health.git
cd fitpath-health
npm ci
npm run build
npm run demo
```

打开 [本地演示](http://127.0.0.1:3127)。演示库使用随机本地端口，数据和密码在已忽略的 .runtime 下，重启可复用。不要并发启动两份演示进程。

如已拿到本地新版工作区，从项目根目录的 `npm ci` 开始。已有旧库需先备份并对正确的本地数据库执行 `npm run db:deploy`，确认已应用 `002_funnel`。不要把测试入口连接到演示库。

**使用已有 PostgreSQL**　按 .env.example 提供 DATABASE_URL、DEMO_PAY=true、COOKIE_SECURE=true。开发机纯 HTTP 才设置 COOKIE_SECURE=false。运行 `npm run db:deploy` 后可 `npm run dev`。构建生产版使用 `npm run build` 和 `npm start`。Prisma 客户端在 npm ci 时生成，变更模型后停止服务并运行 `npx prisma generate`。

## 评审路径

1. 在新无痕窗口打开测评，另留一个空白标签页。选择「减轻体重」，填写虚构数据（女、30 岁、168 cm、72 kg）。第 3 步点「继续」，看到第 4 步后只关闭测评标签页。
2. 在同一无痕窗口重新打开测评，应恢复到第 4 步。填写目标 68 kg，选择每周运动 3 天，点「生成报告」。免费预览应显示 BMI 25.5，摄入估算、预计日期和曲线仍锁定。
3. 点「查看完整报告」，关闭弹窗后再次打开，点「确认模拟支付」（不会扣款）。在网络面板比较同一 reportId，付费后增加 1970 kcal、16 周后的日期和含起点的 17 个曲线点。
4. 刷新后仍显示完整报告。重新测评沿用该用户权益。另一无痕会话默认免费且不能访问之前的报告。
5. 保持路径请使用独立浏览器配置文件或关闭所有无痕窗口后重开。使用同一组虚构身体数据，选择「保持体重」。线上基线需在第 4 步确认 72 kg，本地新版自动保存等重目标。每周 3 天，解锁后应为 2189 kcal、两个 72 kg 的点，无减重期限。
6. 本地新版可点选三个星期按钮或按天数选择 3 天，查看提交前摘要。完成两份测评后可从历史选择两份对比。会员报告可试调运动频率、查看周数据和打印预览，刷新后原报告保持不变。

![完整报告示例](docs/report.png)

## 可重放的 /pay 和已支付样本

在独立本地演示环境启动后，在第二个终端执行以下命令。每次创建全新的虚构样本，自动对比付费前后字段，并用相同事件重放一次支付。

```sh
node scripts/sample.mjs http://127.0.0.1:3127
```

按脚本输出定位 `.runtime/paid-时间戳.json`。该文件含可用凭据，仅对应生成它的服务和数据库。重新运行脚本会创建另一份样本。要重放原事件，请复用原文件。优先让评审在自己的隔离环境生成，勿上传仓库、聊天或公开日志。

以下为 Bash 可运行示例。需要 curl 和 Node，FILE 替换成上述 JSON 路径。要观察首次激活，可改用浏览器中已完成且未付款的当前会话、测评 ID 与新生成的事件 UUID。

```bash
FILE=$(ls -t .runtime/paid-*.json | head -1)
BASE=$(node -p "require('./$FILE').origin")
COOKIE=$(node -p "require('./$FILE').cookie")
EVENT=$(node -p "JSON.stringify(require('./$FILE').event)")
REPORT=$(node -p "require('./$FILE').report")
curl -fsS -X POST "$BASE/pay" -H "Cookie: $COOKIE" -H 'Content-Type: application/json' --data "$EVENT"
curl -fsS -H "Cookie: $COOKIE" "$REPORT"
```

重复调用时 eventId 和 activatedAt 不变。请求正文只接受 eventId 和 assessmentId，用户归属取自服务端会话。

## 私下交付清单

- 交付源码版本、对应 CI 链接、演示地址、迁移编号、虚构输入和预期结果。标明运行环境与仍未验证的项目。
- 仅在获授权且确需共用演示环境时，私下交付专用的短期虚构样本、所属地址、有效期和清理责任人。会话失效或临时库关闭后须重新生成。本轮未发送任何样本。
- 截图先检查是否含个人信息。不要打包 `.env`、数据库目录、连接串、平台密钥或原始 trace。按需单独提供脱敏证据。

## 一键验证

安装依赖后首次准备 Chromium，Windows 已装标准路径 Chrome 时可省略第一条。Linux CI 使用 `npx playwright install --with-deps chromium`。

```sh
npx playwright install chromium
npm test
```

命令会运行单元测试，创建独立的真实 PostgreSQL 测试集群并执行迁移，运行接口集成测试，再构建独立的 Next.js 生产版本并执行浏览器测试，结束后关闭测试库。测试不使用开发或演示数据库。GitHub Actions 在 push 和 pull request 时还执行类型与 ESLint 检查。

- 计算和参数测试防止非法输入、错误舍入或跨年日期偏差。
- 数据库和接口测试验证乱序、并发、幂等、越权、字段白名单和支付失败回滚。
- 浏览器测试覆盖断点恢复、付费前后变化、手机布局和服务器已写入但客户端未收到响应的场景。
- 未接真实支付，因此不测银行结算。限于匿名会话和演示规模，尚无跨设备登录、长期负载及灾难恢复演练。详见[测试说明](docs/testing.md)。

### 跨浏览器兼容性

默认 `npm test` 和 `npm run test:e2e` 仍只运行一个浏览器。兼容性入口复用减重恢复、保持体重、模拟支付及错误重试测试。首次使用请安装对应的 Playwright 浏览器，即使本机已有 Chrome。

```sh
npx playwright install chromium firefox webkit
npm run test:compat
```

单独运行可用 `npm run test:compat -- firefox`，也可改为 `chromium` 或 `webkit`。CI 为三个引擎分别建立任务，安装方式和失败追踪见[兼容性测试说明](docs/testing.md#跨浏览器兼容性)。

## 公网部署

[使用 Render Blueprint 自部署独立实例](https://render.com/deploy?repo=https://github.com/ilikeicecream370-ops/fitpath-health) · [配置文件](render.yaml)

Blueprint 指定 Web 服务和独立 PostgreSQL，使用内部连接字符串。启动时迁移，监听平台的 PORT。部署后可用获授权的虚构样本从无痕窗口验证页面。免费资源是否可用以账号为准，留意[休眠和数据库到期限制](https://render.com/docs/free)。

也可以使用 Vercel + 外部 PostgreSQL。部署前从受信环境执行迁移，配置上述三个变量，确保评审地址无需平台登录。生产业务应保持 DEMO_PAY 关闭，引入真实支付方验证、访问限流和数据留存策略后再考虑接收真实用户。
