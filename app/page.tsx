"use client";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import * as Dialog from "@radix-ui/react-dialog";
import {
  ArrowRight,
  ArrowLeft,
  ChevronRight,
  CloudCheck,
  HelpCircle,
  LockKeyhole,
  TrendingDown,
  Equal,
  ShieldCheck,
  X,
  Check,
  Activity,
  CalendarDays,
  Flame,
  ChartNoAxesCombined,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  CartesianGrid,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Answers } from "../lib/health";
import type { createDraft } from "../lib/assessments";
import type { report } from "../lib/access";
type Draft = Awaited<ReturnType<typeof createDraft>>;
type Report = Awaited<ReturnType<typeof report>>;
class FetchError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
async function api<T>(url: string, method = "GET", data?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: method === "GET" ? undefined : JSON.stringify(data ?? {}),
    signal: AbortSignal.timeout(15000),
  });
  const json = await response.json();
  if (!response.ok)
    throw new FetchError(
      json.message || "暂时无法完成，请重试",
      response.status,
    );
  return json;
}
const captions = ["你的目标", "个人信息", "身体数据", "目标体重", "运动频率"];
const titles = [
  "你希望体重怎么变化？",
  "先来了解一下你",
  "你现在的身高和体重？",
  "你的目标体重是多少？",
  "每周有几天会运动？",
];
const notes = [
  "选择一个目标，获取适合你的健康报告。",
  "性别和年龄将用于估算静息能量消耗。",
  "用这两个数值计算你的身体质量指数（BMI）。",
  "我们会根据体重差值估算变化周期。",
  "选择最接近平时情况的天数，用来估算活动量。",
];
const base = "/assessments";
function Info() {
  return (
    <Dialog.Root>
      <Dialog.Trigger className="help">
        <HelpCircle size={18} />
        测评说明
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="shade" />
        <Dialog.Content className="modal">
          <Dialog.Title>关于这次测评</Dialog.Title>
          <Dialog.Description>
            五步填写，免费预览
            BMI。模拟订阅可查看摄入估算、预计日期和变化趋势，不会扣款。
          </Dialog.Description>
          <p>
            演示面向 20 至 78
            岁的虚构样本。请勿填写真实健康信息，结果不作为医学或饮食建议。
          </p>
          <p>
            每步提交后保存到服务器。7 天内使用同一浏览器并保留 Cookie
            即可续填，清除 Cookie 后将无法找回进度。
          </p>
          <Dialog.Close className="primary">知道了</Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export default function Page() {
  const [draft, setDraft] = useState<Draft>();
  const [result, setResult] = useState<Report>();
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [modal, setModal] = useState(false);
  const [resumed, setResumed] = useState(false);
  const locked = useRef(false),
    started = useRef(false);
  const pending = useRef({ key: "", id: "" });
  const payment = useRef("");
  const message = error && (
    <div role="alert">
      {error}{" "}
      <button className="link" onClick={() => location.reload()} type="button">
        重新加载
      </button>
    </div>
  );
  async function perform(fn: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(
        e instanceof FetchError ? e.message : "连接失败，请检查网络后重试。",
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function loadReport(id: string) {
    const data = await api<Report>(base + "/" + id + "/report");
    setResult(data);
    setModal(false);
  }
  function start(d: Draft) {
    setDraft(d);
    setStep(Math.min(d.next, 5));
    setResult(undefined);
    payment.current = "";
    pending.current = { key: "", id: "" };
  }
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void perform(async () => {
      await api("/sessions", "POST");
      const d =
        (await api<Draft | null>(base + "/current")) ??
        (await api<Draft>(base, "POST"));
      if (d.status === "submitted") {
        await loadReport(d.id);
        setDraft(d);
      } else {
        start(d);
        setResumed(d.version > 0);
      }
    });
  }, []);
  function advance(d: Draft, answers: Partial<Answers>) {
    return perform(async () => {
      const path = base + "/" + d.id;
      const key = JSON.stringify([d.id, d.version, step, answers]);
      if (pending.current.key !== key)
        pending.current = { key, id: crypto.randomUUID() };
      if (step === 5 && d.next === 6 && answers.days === d.answers.days) {
        await api(path + "/submit", "POST", { version: d.version });
        await loadReport(d.id);
        return;
      }
      const saved = await api<Draft>(path + "/steps/" + step, "PUT", {
        answers,
        requestId: pending.current.id,
        version: d.version,
      });
      setDraft(saved);
      setResumed(false);
      if (step < 5) {
        setStep(step + 1);
        return;
      }
      await api(path + "/submit", "POST", { version: saved.version });
      await loadReport(d.id);
    });
  }
  return (
    <>
      <header>
        <div className="brand">
          <svg width="37" height="37" viewBox="0 0 40 40" aria-hidden>
            <rect width="40" height="40" rx="13" fill="#09644d" />
            <path
              d="M9 28C19 28 10 13 21 13H29M18 28C23 28 19 21 26 21"
              fill="none"
              stroke="#d7f8a9"
              strokeWidth="5"
              strokeLinecap="round"
            />
          </svg>
          FitPath
        </div>
        <Info />
      </header>
      <main>
        {result && draft ? (
          <section className="report">
            <div className="tag">
              <Check size={17} />
              {result.access === "active" ? "完整报告" : "免费预览"}
            </div>
            <h1>你的健康报告</h1>
            <p>
              当前体重 {result.weight} kg · 目标 {result.target} kg
            </p>
            <div className="stats">
              <div>
                <Activity />
                身体质量指数
                <strong>
                  {result.bmi.toFixed(1)} <small>BMI</small>
                </strong>
              </div>
              {result.access === "free" ? (
                <>
                  {[Flame, CalendarDays].map((Icon, i) => (
                    <div key={i}>
                      <Icon />
                      {result.locked[i]}
                      <strong>
                        <LockKeyhole aria-label="需解锁" />
                      </strong>
                    </div>
                  ))}
                </>
              ) : (
                <>
                  <div>
                    <Flame />
                    每日摄入估算
                    <strong>
                      {result.calories} <small>kcal</small>
                    </strong>
                  </div>
                  <div>
                    <CalendarDays />
                    预计达成日期
                    <strong>
                      {result.weight === result.target
                        ? "已在目标体重"
                        : result.targetDate}
                    </strong>
                  </div>
                </>
              )}
            </div>
            {result.access === "free" ? (
              <div className="offer">
                <ChartNoAxesCombined size={34} />
                <h2>查看每周体重变化趋势</h2>
                <p>同时解锁每日摄入估算和预计达成日期。</p>
                <Dialog.Root
                  open={modal}
                  onOpenChange={(v) => {
                    if (!busy) {
                      setError("");
                      setModal(v);
                    }
                  }}
                >
                  <Dialog.Trigger className="primary">
                    查看完整报告 <ArrowRight size={19} />
                  </Dialog.Trigger>
                  <Dialog.Portal>
                    <Dialog.Overlay className="shade" />
                    <Dialog.Content className="modal">
                      <Dialog.Close
                        disabled={busy}
                        aria-label="关闭"
                        className="close"
                      >
                        <X />
                      </Dialog.Close>
                      <Dialog.Title>解锁完整健康报告</Dialog.Title>
                      <Dialog.Description>
                        模拟支付，不会扣款。无需银行卡或真实身份信息。
                      </Dialog.Description>
                      {result.locked.map((s) => (
                        <div className="benefit" key={s}>
                          <Check size={18} />
                          {s}
                        </div>
                      ))}
                      {message}
                      <button
                        className="primary"
                        disabled={busy}
                        onClick={() =>
                          perform(async () => {
                            payment.current ||= crypto.randomUUID();
                            await api("/pay", "POST", {
                              eventId: payment.current,
                              assessmentId: draft.id,
                            });
                            await loadReport(draft.id);
                          })
                        }
                      >
                        {busy
                          ? "正在确认…"
                          : error
                            ? "重试模拟支付"
                            : "确认模拟支付"}
                      </button>
                    </Dialog.Content>
                  </Dialog.Portal>
                </Dialog.Root>
                <small>模拟订阅 · 不会扣款</small>
              </div>
            ) : (
              <div className="plot">
                <h2>每周体重变化趋势</h2>
                <p>
                  单位 kg ·{" "}
                  {result.weight === result.target
                    ? "维持当前体重"
                    : result.curve.length - 1 + " 周情景模拟"}
                </p>
                <div
                  className="chart"
                  role="img"
                  aria-label={
                    "每周体重趋势，从 " +
                    result.weight +
                    " 到 " +
                    result.target +
                    " 千克"
                  }
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={result.curve}
                      margin={{ top: 12, right: 16, left: 0, bottom: 0 }}
                    >
                      <CartesianGrid
                        vertical={false}
                        stroke="#e0ece7"
                        strokeDasharray="4 4"
                      />
                      <XAxis
                        dataKey="week"
                        tickFormatter={(v) => v + "周"}
                        axisLine={false}
                        tickLine={false}
                        minTickGap={25}
                      />
                      <YAxis
                        width={40}
                        domain={["dataMin - 0.5", "dataMax + 0.5"]}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip labelFormatter={(v) => "第 " + v + " 周"} />
                      <Area
                        type="linear"
                        dataKey="kg"
                        name="体重 (kg)"
                        isAnimationActive={false}
                        stroke="#09644d"
                        strokeWidth={3}
                        fill="#b7e9c6"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
                <p>
                  按每周变化 0.25 kg
                  示意，最后一周以目标为准。实际变化因人而异。
                </p>
              </div>
            )}
            {!modal && message}
            <button
              className="link"
              disabled={busy}
              onClick={() =>
                perform(async () => start(await api<Draft>(base, "POST")))
              }
            >
              重新测评
            </button>
          </section>
        ) : (
          <section className="survey">
            <div
              className="art"
              role="img"
              aria-label="晨光下沿着山间小径跑步的人"
            />
            <div className="panel">
              {draft ? (
                <>
                  <div className="progress">
                    <span>{captions[step - 1]}</span>
                    <span>{step} / 5</span>
                  </div>
                  <div className="bars" aria-hidden>
                    {captions.map((s, i) => (
                      <i key={s} className={step > i ? "done" : ""} />
                    ))}
                  </div>
                  <h1>{titles[step - 1]}</h1>
                  <p>{notes[step - 1]}</p>
                  {resumed && <div role="status">已恢复上次填写的内容</div>}
                  <Question
                    key={step}
                    step={step}
                    answers={draft.answers}
                    busy={busy}
                    save={(a) => advance(draft, a)}
                    back={() => {
                      setError("");
                      setStep(step - 1);
                      setResumed(false);
                    }}
                  />
                  {message}
                  {!error && (
                    <div className="autosave">
                      <CloudCheck size={17} />
                      {busy
                        ? "正在保存…"
                        : draft.version
                          ? "进度已保存，可稍后继续"
                          : "完成每一步后自动保存"}
                    </div>
                  )}
                </>
              ) : (
                message || <p role="status">正在读取测评进度…</p>
              )}
            </div>
          </section>
        )}
      </main>
      <footer>
        <ShieldCheck size={16} />
        仅供演示，请使用虚构数据。结果不作为医疗建议。
      </footer>
    </>
  );
}

function Question({
  step,
  answers: a,
  busy,
  save,
  back,
}: {
  step: number;
  answers: Partial<Answers>;
  busy: boolean;
  save: (a: Partial<Answers>) => Promise<void>;
  back: () => void;
}) {
  const { register, handleSubmit } = useForm<
    Omit<Answers, "days"> & { days: string }
  >({
    defaultValues: {
      ...a,
      days: a.days === undefined ? undefined : String(a.days),
      target: a.goal === "maintain" ? a.weight : a.target,
    },
  });
  if (step === 1)
    return (
      <div className="goals">
        {(["lose", "maintain"] as const).map((goal, i) => (
          <button
            disabled={busy}
            key={goal}
            className={a.goal === goal ? "chosen" : ""}
            onClick={() => save({ goal })}
          >
            <span className="symbol">{i ? <Equal /> : <TrendingDown />}</span>
            <span>
              <b>{i ? "保持体重" : "减轻体重"}</b>
              <small>
                {i
                  ? "维持当前体重，了解日常消耗"
                  : "设定目标，预览体重变化方向"}
              </small>
            </span>
            <ChevronRight size={21} />
          </button>
        ))}
      </div>
    );
  function input(
    name: "height" | "age" | "weight" | "target",
    label: string,
    unit: string,
    placeholder: string,
  ) {
    return (
      <label className="field">
        {label}
        <span>
          <input
            type="number"
            inputMode={name === "age" ? "numeric" : "decimal"}
            step="any"
            required
            placeholder={placeholder}
            readOnly={name === "target" && a.goal === "maintain"}
            {...register(name, { valueAsNumber: true })}
          />
          {unit}
        </span>
      </label>
    );
  }
  return (
    <form
      onSubmit={handleSubmit((values) => {
        if (step === 2) return save({ sex: values.sex, age: values.age });
        if (step === 3)
          return save({ weight: values.weight, height: values.height });
        if (step === 4) return save({ target: values.target });
        return save({ days: Number(values.days) });
      })}
    >
      <fieldset disabled={busy}>
        {step === 2 && (
          <>
            <legend>性别</legend>
            <div className="options">
              {["女", "男"].map((s, i) => (
                <label key={s}>
                  <input
                    type="radio"
                    value={i ? "male" : "female"}
                    required
                    {...register("sex")}
                  />
                  {s}
                </label>
              ))}
            </div>
            {input("age", "年龄", "岁", "20 – 78")}
          </>
        )}
        {step === 3 && (
          <>
            {input("height", "身高", "cm", "例如 168")}
            {input("weight", "当前体重", "kg", "例如 72")}
          </>
        )}
        {step === 4 && (
          <>
            <div className="summary">
              当前体重 {a.weight} kg ·{" "}
              {a.goal === "lose" ? "减轻体重" : "维持当前体重"}
            </div>
            {input(
              "target",
              "目标体重",
              "kg",
              a.goal === "lose" ? "请输入目标体重" : "与当前体重相同",
            )}
          </>
        )}
        {step === 5 && (
          <>
            <div className="options days">
              {Array.from({ length: 8 }, (_, i) => (
                <label key={i}>
                  <input
                    type="radio"
                    required
                    value={String(i)}
                    {...register("days")}
                  />
                  {i} 天
                </label>
              ))}
            </div>
            <div className="summary">
              {a.sex === "female" ? "女" : "男"} · {a.age} 岁 · {a.height} cm ·{" "}
              {a.weight} kg → {a.target} kg
            </div>
          </>
        )}
        <div className="actions">
          <button type="button" onClick={back}>
            <ArrowLeft size={17} />
            上一步
          </button>
          <button className="primary">
            {step === 5 ? "生成报告" : "继续"} <ArrowRight size={18} />
          </button>
        </div>
      </fieldset>
    </form>
  );
}
