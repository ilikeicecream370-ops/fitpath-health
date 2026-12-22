import type { report } from "../lib/access";

type Snapshot = Pick<
  Awaited<ReturnType<typeof report>>,
  "createdAt" | "weight" | "bmi" | "goal" | "target"
> & { days: number };

function change(before: number, after: number, unit: string) {
  const diff = Math.round(after * 10) - Math.round(before * 10);
  if (!diff) return "持平";
  return (diff > 0 ? "+" : "−") + Math.abs(diff) / 10 + " " + unit;
}

function goal(value: Snapshot) {
  return value.goal === "maintain" ? "保持体重" : "减轻体重";
}

export function Comparison({ pair }: { pair: [Snapshot, Snapshot] }) {
  const [before, after] = pair;
  const sameSecond =
    before.createdAt.slice(0, 19) === after.createdAt.slice(0, 19);
  const metrics = [
    ["体重", "kg", "weight"],
    ["BMI", "kg/m²", "bmi"],
    ["运动频率", "天/周", "days"],
    ["目标体重", "kg", "target"],
  ] as const;
  return (
    <>
      <div className="tag">较早 → 较晚</div>
      <h1>两次测评对比</h1>
      <div className="compare-times">
        {pair.map((value, index) => (
          <time key={index} dateTime={value.createdAt}>
            <b>{index ? "较晚" : "较早"}</b>
            {new Date(value.createdAt).toLocaleDateString("zh-CN")}
            <br />
            {new Date(value.createdAt).toLocaleTimeString("zh-CN", {
              hour12: false,
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
              fractionalSecondDigits: sameSecond ? 3 : undefined,
            })}
          </time>
        ))}
      </div>
      {before.createdAt === after.createdAt && (
        <p>两次提交时间相同，按历史列表的固定顺序从下往上对比。</p>
      )}
      <table className="compare-table">
        <thead>
          <tr>
            <th scope="col">指标</th>
            <th scope="col">较早</th>
            <th scope="col">较晚</th>
            <th scope="col">变化</th>
          </tr>
        </thead>
        <tbody>
          {metrics.map(([label, unit, key]) => (
            <tr key={key}>
              <th scope="row">
                {label}
                <small>{unit}</small>
              </th>
              <td>{before[key]}</td>
              <td>{after[key]}</td>
              <td>{change(before[key], after[key], unit)}</td>
            </tr>
          ))}
          <tr>
            <th scope="row">测评目标</th>
            <td>{goal(before)}</td>
            <td>{goal(after)}</td>
            <td>{before.goal === after.goal ? "持平" : "已调整"}</td>
          </tr>
        </tbody>
      </table>
      <p className="compare-note">
        变化按较晚值减去较早值计算。体重、运动频率和目标来自两次填写，BMI
        由当时的身高和体重计算。目标体重是计划值，表中不含模型预测。
      </p>
    </>
  );
}
