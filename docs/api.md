# HTTP 接口约定

本文描述本地工作区。复验时线上为 `f6c4b85`，不含 history、simulate 和 funnel 接口，完整报告也不返回 algorithm。版本证据见[复验记录](testing.md#线上与-ci-核对)。

同源 JSON。写请求使用 Content-Type: application/json，正文上限 8192 字节。除创建会话外都需要 fitpath Cookie。响应使用 private, no-store，并返回 X-Request-Id。示例中的大写占位符用前序响应值替换。仅步骤保存使用 requestId，模拟支付使用 eventId。

| 方法及路径 | 输入 | 成功响应 |
|---|---|---|
| POST /sessions | {} | 201 创建并设置 Cookie，200 复用，均返回 {"ready":true} |
| GET /assessments/history | 可选查询参数 limit、cursor | 200 当前用户的已提交测评 |
| GET /assessments/current | 无 | 200 最近一份测评或 null |
| POST /assessments | {} | 200 创建或复用草稿 |
| PUT /assessments/{id}/steps/{n} | version、requestId、answers | 200 已保存快照 |
| POST /assessments/{id}/submit | {"version":5} | 200 {"reportId":"REPORT_UUID","status":"submitted"} |
| GET /assessments/{id}/report | 无 | 200 按会员状态返回报告 |
| POST /assessments/{id}/funnel | {"kind":"preview"} | 200 {"ok":true}，仅确认受理 |
| POST /assessments/{id}/simulate | {"days":7} | 200 {"days":7,"calories":2167} |
| POST /pay | {"eventId":"EVENT_UUID","assessmentId":"ASSESSMENT_UUID"} | 200 {"eventId":"EVENT_UUID","status":"active","activatedAt":"2026-12-01T08:00:00.000Z"} |

**[匿名漏斗](funnel.md)**　观察请求仅接受 kind，枚举为 restored（有保存进度的草稿）、preview 和 opened（已提交且免费）、closed（已提交，允许支付后关闭）。同一测评同类事件自动去重，无需请求编号。未登录返回 401，非本人返回 404，状态不符返回 409，额外字段或伪造成功事件返回 422。业务成功事件由服务器记录。统计故障不影响测评。

## 草稿

每一步只接受本步字段。所有数值是 JSON 数字，精度以服务端校验为准。

| n | answers 示例 | 校验 |
|---|---|---|
| 1 | {"goal":"lose"} | lose 或 maintain |
| 2 | {"sex":"female","age":30} | male 或 female，20–78 整岁 |
| 3 | {"height":168,"weight":72} | 100–250 cm，30–300 kg，最多一位小数 |
| 4 | {"target":68} | 30–300 kg，最多一位小数。维持时与当前值相等，减重须更低且目标 BMI 至少 18.5 |
| 5 | {"days":3} | 0–7 整数 |

**历史测评**　首次请求 `GET /assessments/history?limit=6`，每页默认 6 条，可选 1–20。按报告生成时间倒序，同一时间按测评 UUID 倒序。示例响应如下。

```json
{"items":[{"id":"ASSESSMENT_UUID","createdAt":"2026-12-01T08:00:00.000Z","goal":"lose","days":3}],"nextCursor":null}
```

有下一页时，将返回的 nextCursor（本页最后一条测评的 id）作为 cursor 传回，下一页从该记录之后开始。空列表返回 `{"items":[],"nextCursor":null}`。仅返回测评 ID、报告生成时间、目标和每周运动天数。点击后使用 `GET /assessments/{id}/report`，按读取时的订阅权限返回内容。浏览历史不会改变当前草稿。会话失效返回 401，参数格式错误返回 422，游标对应草稿、他人记录或不存在时返回 404。

第一步请求与响应如下。所有后续步骤使用上次响应中的 version。next=6 表示待提交或已提交，以 status 区分。已提交时用 id 查询报告，不用 reportId 拼路径。

```json
{"version":0,"requestId":"d9964690-bba4-4e1b-9ecf-a9bf411597a4","answers":{"goal":"lose"}}
```

```json
{"id":"ASSESSMENT_UUID","version":1,"status":"draft","answers":{"goal":"lose"},"next":2}
```

## 会话、并发与重放

- 匿名会话从创建起有效 7 天。服务端按 Cookie 摘要、有效期和撤销状态识别身份。401 `SESSION_EXPIRED` 时先重读 `GET /assessments/current`，不自动申请新身份或重发支付。新会话无法找回旧进度。浏览器的会话存在标记不具备鉴权作用。
- 保存使用当前 version 和新 requestId。响应丢失时重发相同步骤、版本、编号与答案。草稿只保留最近一次成功保存的编号和摘要，匹配时返回同一快照，不增加版本。同编号改内容、旧版写入或写已提交测评均返回 409 `CONFLICT`。读取最新进度后重新核对，不将旧答案自动套用到新版本。
- 第 3 步重新保存保持模式身体数据后，第 4 步仍需独立请求，target 等于 weight。提交使用最后一次保存返回的版本，示例中的 5 只是首次顺序完成时的值。已提交测评重复提交返回原 reportId。参数不合法返回 422 `INVALID_INPUT`，跨字段目标错误返回 422 `INVALID_TARGET`，非法提交不会创建部分报告。
- 模拟支付仅在 DEMO_PAY=true 时开放。首次请求生成 eventId，响应丢失时只在本人原会话内手动重试同一事件。已成功的相同事件返回原激活时间；事件编号用于其他用户或其他测评会冲突。若支付已确认而报告读取失败，只需重新 GET 报告。见[本地重放方法](../README.md#可重放的-pay-和已支付样本)。

## 报告权限

免费样本如下。提交、恢复与保存接口不返回任何会员计算值。

```json
{"reportId":"REPORT_UUID","createdAt":"2026-12-01T08:00:00.000Z","bmi":25.5,"goal":"lose","weight":72,"target":68,"access":"free","locked":["摄入估算","预计日期","每周趋势"],"message":"模拟订阅后可查看完整报告"}
```

支付后保留 reportId、createdAt、bmi、goal、weight、target，access 改为 active，去掉 locked、message，新增 algorithm、calories、targetDate、curve。该样本的 algorithm 为 "demo-v1"。该样本 calories 为 1970，targetDate 为 2027-03-23，curve 为 17 项数组，每项形如 {"week":0,"kg":72,"date":"2026-12-01"}。会员状态来自用户订阅记录，报告生成时间不随支付而改变。

### 报告版本与计算说明

仅会员报告返回字符串字段 `algorithm`，取自生成报告时保存的版本。支付和刷新均不重算。免费响应白名单不变，预览只说明 BMI、体重差值、填写的运动频率及一般局限。若会员报告版本缺失或未识别，界面只说明结果的参考性质，不套用已知版本的公式、系数或进度假设。

以下规则仅适用于 `demo-v1`，用于演示情景，不承诺个人结果。

- BMI 为当前体重（kg）除以身高（m）的平方。输入先转为毫米和 0.1 kg 的整数单位，再计算并舍入到一位小数。目标下限按未舍入 BMI 判断，详见[边界实测](health-boundaries.md)。
- 静息热量估算为 10 × 当前体重（kg）＋ 6.25 × 身高（cm）－ 5 × 年龄（整岁），男性再加 5，女性再减 161。每周运动 0、1–2、3–4、5–7 天对应活动系数 1.20、1.35、1.50、1.65。运动天数只通过系数影响 `calories`，不改变 BMI、曲线、里程碑或日期。
- 热量计算中途不取整。静息估算乘活动系数后，减重取 90%，保持取 100%，最后用 `Math.round` 取整到 kcal/天。实现使用整数百分数相乘后除以 10000。
- 减重时将起点与目标转换为 0.01 kg 的整数单位，差值除以 25 向上取整为总周数。每周模拟减少 0.25 kg，末周止于目标。第 0 周为报告生成时的 UTC 日历日，每周加 7 天，末点日期即 `targetDate`。里程碑按总周数的四分点就近取整周、去重，直接读取 `curve`。
- 保持时目标等于当前体重，`targetDate` 保存起点 UTC 日期，不代表期限。曲线仅含起点和 7 天后同体重的示意点，路线仅显示起点。

## 会员运动频率模拟

仅限有效会话下本人已提交、已解锁的 demo-v1 报告。路径中的 id 为测评 ID。POST 只读，无需 requestId。JSON 正文只接受 days（0–7 的整数），拒绝字符串、小数、缺失值及任何额外字段。示例沿用上文 72 kg 减至 68 kg 的样本，原每周 3 天为 1970 kcal，模拟 7 天为 2167 kcal。

服务端读取本人原测评，仅在内存中替换运动天数，以原报告 createdAt 调用原算法。响应仅含模拟天数 days 和每日估算 calories（整数 kcal，保持模式为维持消耗）。活动系数相同的天数结果相同。固定变化周期、曲线和日期不受影响。不会更新测评、报告或会员状态。界面仅采用最后一次选择的响应。关闭模拟或切回原频率时，未完成的响应也会失效。重新展开时，原天数取自同一份已提交测评的 `answers.days`（包括 0 天），原热量取自已解锁报告的 `calories`。

401 会话无效，403 未解锁，404 测评不存在或不属于本人，409 报告未生成或版本不支持，422 请求字段不合法。通用同源、正文大小与缓存规则同上。

## 失败响应

```json
{"code":"INVALID_INPUT","message":"每周运动天数应为 0 至 7 的整数","field":"days","traceId":"REQUEST_UUID"}
```

400 请求格式错误。401 会话失效。403 跨站写入或未解锁模拟。404 资源不存在或不属于当前用户、演示支付未启用。409 跳步、冲突、报告未完成或事件复用不一致。413 请求过大。415 非 JSON。422 字段或业务约束不通过。500 仅返回通用错误及 traceId。遇到版本冲突先重新读取进度，字段错误则保留输入并修正。
