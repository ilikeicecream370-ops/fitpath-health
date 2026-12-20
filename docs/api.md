# HTTP 接口约定

同源 JSON。写请求使用 Content-Type: application/json，正文上限 8192 字节。除创建会话外都需要 fitpath Cookie。响应使用 private, no-store，并返回 X-Request-Id。示例中的大写占位符用前序响应值替换。每次新写入生成新的 UUID，网络重试复用同一 UUID 及相同内容。

| 方法及路径 | 输入 | 成功响应 |
|---|---|---|
| POST /sessions | {} | 201 创建并设置 Cookie，200 复用，均返回 {"ready":true} |
| GET /assessments/current | 无 | 200 最近一份测评或 null |
| POST /assessments | {} | 200 创建或复用草稿 |
| PUT /assessments/{id}/steps/{n} | version、requestId、answers | 200 已保存快照 |
| POST /assessments/{id}/submit | {"version":5} | 200 {"reportId":"REPORT_UUID","status":"submitted"} |
| GET /assessments/{id}/report | 无 | 200 按会员状态返回报告 |
| POST /pay | {"eventId":"EVENT_UUID","assessmentId":"ASSESSMENT_UUID"} | 200 {"eventId":"EVENT_UUID","status":"active","activatedAt":"2026-12-01T08:00:00.000Z"} |

## 草稿

每一步只接受本步字段。所有数值是 JSON 数字，精度以服务端校验为准。

| n | answers 示例 | 校验 |
|---|---|---|
| 1 | {"goal":"lose"} | lose 或 maintain |
| 2 | {"sex":"female","age":30} | male 或 female，20–78 整岁 |
| 3 | {"height":168,"weight":72} | 100–250 cm，30–300 kg，最多一位小数 |
| 4 | {"target":68} | 30–300 kg，最多一位小数。维持时与当前值相等，减重须更低且目标 BMI 至少 18.5 |
| 5 | {"days":3} | 0–7 整数 |

第一步请求与响应如下。所有后续步骤使用上次响应中的 version。next=6 表示待提交或已提交，以 status 区分。已提交时用 id 查询报告，不用 reportId 拼路径。

```json
{"version":0,"requestId":"d9964690-bba4-4e1b-9ecf-a9bf411597a4","answers":{"goal":"lose"}}
```

```json
{"id":"ASSESSMENT_UUID","version":1,"status":"draft","answers":{"goal":"lose"},"next":2}
```

## 报告权限

免费样本如下。提交、恢复与保存接口不返回任何会员计算值。

```json
{"reportId":"REPORT_UUID","createdAt":"2026-12-01T08:00:00.000Z","bmi":25.5,"goal":"lose","weight":72,"target":68,"access":"free","locked":["摄入估算","预计日期","每周趋势"],"message":"模拟订阅后可查看完整报告"}
```

支付后保留 reportId、createdAt、bmi、goal、weight、target，access 改为 active，去掉 locked、message，新增 calories、targetDate、curve。该样本 calories 为 1970，targetDate 为 2027-03-23，curve 为 17 项数组，每项形如 {"week":0,"kg":72,"date":"2026-12-01"}。会员状态来自用户订阅记录，报告生成时间不随支付而改变。

## 失败响应

```json
{"code":"INVALID_INPUT","message":"每周运动天数应为 0 至 7 的整数","field":"days","traceId":"REQUEST_UUID"}
```

400 请求格式错误。401 会话失效。403 跨站写入。404 资源不存在或不属于当前用户、演示支付未启用。409 跳步、冲突、报告未完成或事件复用不一致。413 请求过大。415 非 JSON。422 字段或业务约束不通过。500 仅返回通用错误及 traceId。遇到版本冲突先重新读取进度，字段错误则保留输入并修正。
