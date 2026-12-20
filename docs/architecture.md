# 数据与请求边界
浏览器通过同源 HTTP 调用 Next.js Route Handler。数据库连接、令牌散列、目标校验、计算与订阅决策都在服务端执行。用户、草稿、报告以 UUID 关联。会话查找只用 Cookie 的 SHA-256 摘要。

```mermaid
erDiagram
 users ||--o{ sessions : owns
 users ||--o{ assessments : creates
 assessments ||--o| reports : yields
 users ||--|| subscriptions : initializes
 users ||--o{ payment_events : receives
```

| 表 | 主键 | 关系与查询 |
|---|---|---|
| users | id | 创建时同步初始化免费订阅 |
| sessions | digest | userId 外键，expiresAt 索引支持清理 |
| assessments | id | userId + createdAt 倒序，部分唯一索引限制每人一份草稿。测量值 decimal(4,1) |
| reports | id | assessmentId 唯一外键，算法版本、UTC 日期与 JSONB 曲线随报告冻结 |
| subscriptions | userId | 用户外键兼主键，subscription_status 决定报告可见范围 |
| payment_events | id | 全局事件 UUID，userId 索引支持查询个人支付记录 |

草稿创建锁定本人用户行。写步骤与提交先锁本人测评行，再检查状态和版本，避免两个并发写都基于旧版成功。客户端立即重试相同请求时，先核对上次标识与规范化内容摘要。较晚的旧请求用版本冲突阻止覆盖。修改目标或当前测量值后清除旧目标体重，从最早缺项续填。报告和状态在同一事务中提交，重复提交只返回原标识。
