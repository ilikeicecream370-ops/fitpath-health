import { useRef, useState } from "react";
import { SlidersHorizontal, ChevronDown } from "lucide-react";
import type { simulate } from "../lib/assessments";

type Props = {
  originalDays: number;
  originalCalories: number;
  maintain: boolean;
  simulate: (days: number) => ReturnType<typeof simulate>;
};

export function FrequencySimulation({
  originalDays,
  originalCalories,
  maintain,
  simulate,
}: Props) {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState(originalDays);
  const [value, setValue] = useState<number | "loading" | "error">(
    originalCalories,
  );
  const sequence = useRef(0);
  const trigger = useRef<HTMLButtonElement>(null);
  function close() {
    sequence.current++;
    setOpen(false);
    setDays(originalDays);
    setValue(originalCalories);
    trigger.current?.focus();
  }
  async function choose(next: number) {
    const request = ++sequence.current;
    setDays(next);
    if (next === originalDays) {
      setValue(originalCalories);
      return;
    }
    setValue("loading");
    try {
      const result = await simulate(next);
      if (request === sequence.current) setValue(result.calories);
    } catch {
      if (request === sequence.current) setValue("error");
    }
  }
  const delta = typeof value === "number" ? value - originalCalories : 0;
  return (
    <section className="simulation" aria-label="运动频率模拟">
      <button
        ref={trigger}
        className="simulation-toggle"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <SlidersHorizontal size={18} aria-hidden />
        换一个运动频率试试
        <ChevronDown size={18} aria-hidden />
      </button>
      {open && (
        <div className="simulation-body">
          <fieldset>
            <legend>每周运动几天？</legend>
            <div className="simulation-options">
              {Array.from({ length: 8 }, (_, n) => (
                <button
                  key={n}
                  aria-label={n + " 天"}
                  aria-pressed={days === n}
                  onClick={() => choose(n)}
                >
                  {n}
                </button>
              ))}
            </div>
          </fieldset>
          <h3>{maintain ? "每日维持消耗估算" : "每日摄入估算"}</h3>
          <div
            className="simulation-values"
            aria-live="polite"
            aria-atomic="true"
          >
            <div>
              原报告 · 每周 {originalDays} 天
              <strong>{originalCalories} kcal</strong>
            </div>
            <div>
              模拟 · 每周 {days} 天
              <strong>
                {typeof value === "number"
                  ? value + " kcal"
                  : value === "loading"
                    ? "计算中…"
                    : "暂未算出"}
              </strong>
            </div>
          </div>
          {value === "error" ? (
            <div role="alert">
              模拟失败，请重试。
              <button className="link" onClick={() => choose(days)}>
                重试模拟
              </button>
            </div>
          ) : (
            typeof value === "number" && (
              <p className="simulation-delta">
                {days === originalDays
                  ? "当前为原报告的运动频率"
                  : delta === 0
                    ? "活动系数相同，估算值不变"
                    : "比原报告每天" +
                      (delta > 0 ? "增加 " : "减少 ") +
                      Math.abs(delta) +
                      " kcal"}
              </p>
            )
          )}
          <p>
            {maintain
              ? "运动天数只影响维持消耗估算，维持目标和水平线不变。"
              : "模型采用固定的体重变化周期。运动天数只影响摄入估算，不改变曲线或达成日期。"}
            模拟不会保存。
          </p>
          <button className="link" onClick={close}>
            关闭模拟
          </button>
        </div>
      )}
    </section>
  );
}
