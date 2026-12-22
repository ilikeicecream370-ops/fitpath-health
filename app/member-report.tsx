import { useState, type PointerEvent } from "react";
import { milestones } from "../lib/milestones";
import {
  ChevronLeft,
  ChevronRight,
  Mountain,
  Flag,
  Footprints,
  Printer,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  CartesianGrid,
  ReferenceDot,
  XAxis,
  YAxis,
} from "recharts";
import type { report } from "../lib/access";

type Member = Extract<Awaited<ReturnType<typeof report>>, { access: "active" }>;
const axisWidth = 48;
const rightMargin = 26;
const difference = (a: number, b: number) => Math.round((a - b) * 100) / 100;

function MilestoneTrail({ result }: { result: Member }) {
  const points = milestones(result);
  const finish = points.at(-1);
  if (!finish) return null;
  const maintain = result.goal === "maintain";
  return (
    <section className="milestones" aria-labelledby="milestone-title">
      <div className="milestone-title">
        <Mountain aria-hidden size={22} />
        <h2 id="milestone-title">阶段里程碑</h2>
        <span>情景模拟</span>
      </div>
      <ol>
        {points.map((point, i) => {
          const start = i === 0;
          const end = point === finish;
          return (
            <li key={point.week}>
              {!end && (
                <svg
                  className="milestone-path"
                  aria-hidden
                  viewBox="0 0 100 24"
                  preserveAspectRatio="none"
                >
                  <path
                    d="M0 12 C35 -16 65 40 100 12"
                    fill="none"
                    stroke="#80ab8d"
                    strokeWidth="2"
                    strokeDasharray="4 4"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
              )}
              <span className="waypoint" aria-hidden>
                {start ? (
                  <Footprints size={16} />
                ) : end ? (
                  <Flag size={16} />
                ) : (
                  i
                )}
              </span>
              <div>
                <b>
                  {start
                    ? "起点"
                    : end
                      ? "目标"
                      : Math.round((100 * point.week) / finish.week) + "%"}
                </b>
                <span>第 {point.week} 周</span>
              </div>
              <div>
                <strong>{point.kg} kg</strong>
                <time dateTime={point.date}>{point.date}</time>
              </div>
            </li>
          );
        })}
      </ol>
      <p>
        {maintain
          ? "以起点体重为维持目标，不设减重期限。"
          : points.length > 2
            ? "进度按模拟周数计算，节点取自每周体重曲线。"
            : "本次模拟仅一周，路线只显示起点和目标。"}
      </p>
    </section>
  );
}

export function MemberReport({
  result,
  children,
}: {
  result: Member;
  children?: React.ReactNode;
}) {
  const { curve, weight, target, bmi, calories, targetDate } = result;
  const maintain = result.goal === "maintain";
  const [index, setIndex] = useState(0);
  const point = curve[index];
  const last = curve.at(-1);
  const previous = curve.at(-2);
  const first = curve[0];
  const divisions = Math.min(3, curve.length - 1);
  const ticks =
    divisions > 0
      ? Array.from(
          { length: divisions + 1 },
          (_, i) =>
            curve[Math.round((i * (curve.length - 1)) / divisions)]!.week,
        )
      : [];
  const padding = maintain ? 0.5 : Math.max(0.05, (weight - target) * 0.12);
  const kgTicks = maintain
    ? [target]
    : target === weight
      ? [weight]
      : [target, Math.round((weight + target) * 50) / 100, weight];

  // A fixed SVG avoids waiting for ResizeObserver when the print dialog opens.
  function renderChart(print: boolean) {
    if (!first || !last) return null;
    return (
      <AreaChart
        width={print ? 620 : undefined}
        height={print ? (maintain ? 92 : 198) : undefined}
        data={curve}
        accessibilityLayer={false}
        margin={{ top: 12, right: rightMargin, left: 0, bottom: 0 }}
      >
        <CartesianGrid
          vertical={false}
          stroke="#c4dacc"
          strokeDasharray="4 4"
        />
        <XAxis
          type="number"
          dataKey="week"
          domain={[first.week, last.week]}
          ticks={ticks}
          interval={0}
          tickFormatter={(v) => v + "周"}
          tick={{ fill: "#38594e" }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          width={axisWidth}
          domain={[target - padding, weight + padding]}
          ticks={kgTicks}
          interval={0}
          tick={{ fill: "#38594e" }}
          axisLine={false}
          tickLine={false}
        />
        <Area
          type="linear"
          dataKey="kg"
          isAnimationActive={false}
          stroke="#09644d"
          strokeWidth={3}
          fill={maintain ? "none" : "#b7e9c6"}
        />
        {!print && point && (
          <ReferenceDot
            x={point.week}
            y={point.kg}
            r={5}
            fill="#09644d"
            stroke="white"
            strokeWidth={2}
          />
        )}
      </AreaChart>
    );
  }

  function inspect(event: PointerEvent<HTMLDivElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const fraction =
      (event.clientX - left - axisWidth) / (width - axisWidth - rightMargin);
    setIndex(
      Math.round(Math.min(1, Math.max(0, fraction)) * (curve.length - 1)),
    );
  }

  return (
    <div className="member">
      <p>
        当前体重 {weight} kg · 目标 {target} kg
      </p>
      <div className="report-export">
        <span>
          生成日期（UTC）
          <time dateTime={result.createdAt}>
            {result.createdAt.slice(0, 10)}
          </time>
        </span>
        <button
          type="button"
          onClick={() => window.print()}
          aria-describedby="print-help"
        >
          <Printer size={18} aria-hidden />
          打印 / 保存为 PDF
        </button>
        <small id="print-help">在系统打印对话框中选择“另存为 PDF”。</small>
      </div>
      <dl className="member-stats">
        <div>
          <dt>{maintain ? "每日维持消耗估算" : "每日摄入估算"}</dt>
          <dd>
            {calories} <span>kcal</span>
          </dd>
        </div>
        <div>
          <dt>身体质量指数</dt>
          <dd>
            {bmi.toFixed(1)} <span>BMI</span>
          </dd>
        </div>
        <div>
          <dt>{maintain ? "目标状态" : "预计达成日期"}</dt>
          <dd>
            {maintain ? (
              "已在目标体重"
            ) : (
              <time dateTime={targetDate}>{targetDate}</time>
            )}
          </dd>
        </div>
      </dl>
      {children}
      {point && first && previous && last && (
        <section className={maintain ? "trend stable" : "trend"}>
          <h2>{maintain ? "保持体重目标" : "每周体重变化趋势"}</h2>
          <p>
            {maintain ? "维持当前体重 · 稳定趋势" : last.week + " 周情景模拟"} ·
            体重（kg）
          </p>
          <div
            className="member-chart"
            role="img"
            aria-label={
              maintain
                ? `水平线表示目标体重保持在 ${target} 千克`
                : `每周体重趋势，从 ${weight} 到 ${target} 千克`
            }
            onPointerDown={inspect}
            onPointerMove={(e) => {
              if (e.pointerType === "mouse" || e.buttons) inspect(e);
            }}
          >
            <ResponsiveContainer width="100%" height="100%">
              {renderChart(false)}
            </ResponsiveContainer>
          </div>
          <div className="paper-chart" aria-hidden>
            {renderChart(true)}
          </div>
          <div className="week-inspector">
            <button
              aria-label="上一周"
              disabled={index === 0}
              onClick={() => setIndex(index - 1)}
            >
              <ChevronLeft size={20} />
            </button>
            <output aria-label="所选周数据">
              第 {point.week} 周 ·{" "}
              <time dateTime={point.date}>{point.date}</time>{" "}
              <strong>{point.kg} kg</strong>
            </output>
            <button
              aria-label="下一周"
              disabled={index === curve.length - 1}
              onClick={() => setIndex(index + 1)}
            >
              <ChevronRight size={20} />
            </button>
          </div>
          <small>轻触曲线或用左右按钮逐周查看</small>
          <p className="trend-summary">
            {maintain ? (
              "水平线表示目标体重保持不变。实际体重可能上下波动。"
            ) : (
              <>
                <span>
                  从 {first.date} 到 {last.date}
                </span>
                {`模拟减重 ${difference(first.kg, last.kg)} kg，最后一周减少 ${difference(previous.kg, last.kg)} kg。实际变化因人而异。`}
              </>
            )}
          </p>
        </section>
      )}
      <MilestoneTrail result={result} />
      <p className="paper-notice">
        情景模拟仅供参考，不保证个人结果，也不构成医疗建议。
      </p>
    </div>
  );
}
