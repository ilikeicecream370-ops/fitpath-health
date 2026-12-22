# 数据与请求边界

图示对应[工作区模型](../prisma/schema.prisma)及 [002_funnel 迁移](../prisma/migrations/002_funnel/migration.sql)。本轮核对的线上提交只包含首版迁移。

浏览器通过同源 HTTP 调用 Next.js Route Handler。数据库连接、令牌散列、目标校验、计算与订阅决策都在服务端执行。用户、草稿、报告以 UUID 关联。会话查找只用 Cookie 的 SHA-256 摘要。

```mermaid
erDiagram
 users ||--o{ sessions : owns
 users ||--o{ assessments : creates
 assessments ||--o| reports : yields
 assessments ||--o{ funnel_events : journeyId
 users ||--|| subscriptions : initializes
 users ||--o{ payment_events : receives
```

| 表 | 主键 | 关系与查询 |
|---|---|---|
| users | id | 创建时同步初始化免费订阅 |
| sessions | digest | userId 外键，expiresAt 索引支持清理 |
| assessments | id | userId + createdAt 倒序，部分唯一索引限制每人一份草稿。测量值 decimal(4,1)，journeyId 可空且唯一 |
| reports | id | assessmentId 唯一外键，算法版本、UTC 日期与 JSONB 曲线随报告冻结 |
| subscriptions | userId | 用户外键兼主键，subscription_status 决定报告可见范围 |
| payment_events | id | 全局事件 UUID，userId 索引支持查询个人支付记录 |
| funnel_events | journeyId + kind | journeyId 外键指向 assessments.journeyId，测评删除时级联删除。occurredAt 建索引 |

## 写入与重试

草稿创建锁定本人用户行。写步骤与提交先锁本人测评行，再检查状态和版本，避免两个并发写都基于旧版成功。客户端立即重试相同请求时，先核对上次标识与规范化内容摘要。较晚的旧请求用版本冲突阻止覆盖。修改目标或当前测量值后清除旧目标体重，从最早缺项续填。报告和状态在同一事务中提交，重复提交只返回原标识。

保持模式每次保存第 3 步都会清空目标。客户端以新版本单独保存等重的第 4 步。若两次请求间中断，草稿可以停在第 4 步。读取冲突后的最新快照不会用旧答案覆盖新版本。

模拟支付先核对本人已提交的测评。事件表保存用户及用户与测评组合的摘要，没有直接指向报告的外键。写入事件与激活订阅在同一事务内完成。会员权限属于用户，查看同一用户的历史报告时按当下权益裁剪字段。历史对比和频率模拟不生成新报告。

## 漏斗记录的生命周期

新测评由数据库生成随机 journeyId，迁移前的记录保持空值。每份测评的每种事件最多一条，事件表不复制答案、Cookie 或会员报告。持有业务表访问权限时仍可通过 journeyId 关联测评，应限制查询权限。

业务事务成功后另行尝试记录事件。记录失败不会撤销测评或支付。只统计最近 30 天内创建的旅程，超期数据需单独执行[清理脚本](../scripts/funnel-cleanup.sql)才会删除事件并清空关联标识，原测评和报告保留。详见[漏斗口径](funnel.md)。
