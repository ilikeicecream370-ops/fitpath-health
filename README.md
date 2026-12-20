# FitPath · 健康测评与模拟订阅

[![校验结果](https://github.com/ilikeicecream370-ops/fitpath-health/actions/workflows/verify.yml/badge.svg)](https://github.com/ilikeicecream370-ops/fitpath-health/actions/workflows/verify.yml)
[接口文档](docs/api.md) · [数据库关系图与事务](docs/architecture.md) · [自动化测试](docs/testing.md) · [AI 协作复盘](docs/ai.md) · [界面设计](docs/design.md)

从目标选择到查看完整报告共五步。每步提交即存储，7 天内同浏览器保留 Cookie 可恢复。先展示 BMI，再经模拟支付解锁完整数据。仅供虚构样本演示，请勿填写真实健康信息。没有真实扣款，预测不构成健康建议。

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

**使用已有 PostgreSQL**　按 .env.example 提供 DATABASE_URL、DEMO_PAY=true、COOKIE_SECURE=true。开发机纯 HTTP 才设置 COOKIE_SECURE=false。运行 `npm run db:deploy` 后可 `npm run dev`。构建生产版使用 `npm run build` 和 `npm start`。Prisma 客户端在 npm ci 时生成，变更模型后停止服务并运行 `npx prisma generate`。

## 评审路径

1. 新浏览器选择减轻体重，输入虚构数据，女、30 岁、168 cm、72 kg。关闭页面后在同一浏览器重开，应恢复到第 4 步。
2. 填写目标 68 kg、每周运动 3 天。检查报告响应，BMI 为 25.5，无每日摄入量、预计日期或曲线数据。
3. 关闭一次付费弹窗，再点击模拟支付。在网络面板比较同一 reportId，付费后增加 1970 kcal、16 周后的日期和含起点的 17 个曲线点。
4. 刷新后仍显示完整报告。重新测评沿用该用户权益。另一无痕会话默认免费且不能访问之前的报告。

![完整报告示例](docs/report.png)

## 可重放的 /pay 和已支付样本

服务启动后在第二个终端执行以下命令。也可把地址替换为自己的 HTTPS 部署地址。每次创建全新的虚构样本，自动对比付费前后字段，并用相同事件重放一次支付。

```sh
node scripts/sample.mjs http://127.0.0.1:3127
```

根据输出打开本机 .runtime/paid-时间戳.json，其中的 sessionId 为已支付测试会话，cookie 可直接用于 cURL，report 是完整报告 URL，expiresBy 为到期时间上界。这个私有文件应单独提供给评审，不能上传至仓库或公开日志。仅对应生成它的数据库。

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
- 未接真实支付，因此不测银行结算。限于匿名会话和演示规模，尚无跨设备登录、多浏览器兼容矩阵、长期负载及灾难恢复演练。详见[测试说明](docs/testing.md)。

## 公网部署

[使用 Render Blueprint 部署](https://render.com/deploy?repo=https://github.com/ilikeicecream370-ops/fitpath-health) · [配置文件](render.yaml)

Blueprint 指定 Web 服务和独立 PostgreSQL，使用内部连接字符串。启动时迁移，监听平台的 PORT。部署后先从无痕窗口验证页面，再对公网域名运行样本脚本。免费资源是否可用以账号为准，留意[休眠和数据库到期限制](https://render.com/docs/free)。该链接是部署入口，不代表已有在线实例。

也可以使用 Vercel + 外部 PostgreSQL。部署前从受信环境执行迁移，配置上述三个变量，确保评审地址无需平台登录。生产业务应保持 DEMO_PAY 关闭，引入真实支付方验证、访问限流和数据留存策略后再考虑接收真实用户。
