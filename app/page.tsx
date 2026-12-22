"use client";
import { lossError, targetRange } from "../lib/target";
import { useCallback, useEffect, useRef, useState } from "react";
import { previewBmi } from "../lib/measurements";
import { Ruler } from "./ruler";
import { Portrait } from "./portrait";
import { ageHint, ageRange } from "../lib/age";
import { useForm, useWatch } from "react-hook-form";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Plus,
  Minus,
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
} from "lucide-react";
import { CalculationNotes } from "./calculation-notes";
import { FrequencySimulation } from "./frequency-simulation";
import { Comparison } from "./comparison";
import { MemberReport } from "./member-report";
import type { Answers } from "../lib/health";
import type { createDraft } from "../lib/assessments";
import type { report } from "../lib/access";
type Draft = Awaited<ReturnType<typeof createDraft>>;
type HistoryPage = Awaited<
  ReturnType<typeof import("../lib/assessments").history>
>;
type Report = Awaited<ReturnType<typeof report>>;
function FreePreview({
  result,
  days,
}: {
  result: Extract<Report, { access: "free" }>;
  days?: number;
}) {
  const { bmi, weight, target, goal } = result;
  const maintain = goal === "maintain";
  const gap = Math.round((weight - target) * 10) / 10;
  return (
    <div className="free-summary">
      <div className="free-bmi">
        <strong>{bmi.toFixed(1)}</strong>
        <div>
          身体质量指数 BMI<small>体重（kg）÷ 身高（m）²</small>
        </div>
      </div>
      <dl>
        <div>
          <dt>当前体重</dt>
          <dd>{weight} kg</dd>
        </div>
        <div>
          <dt>目标体重</dt>
          <dd>{target} kg</dd>
        </div>
        <div>
          <dt>体重差值</dt>
          <dd>{maintain ? "目标一致" : gap + " kg"}</dd>
        </div>
      </dl>
      {days !== undefined && (
        <div className="free-frequency">
          <CalendarDays size={18} aria-hidden />
          运动频率 · 每周 {days} 天
        </div>
      )}
      <p>
        {maintain
          ? "你选择了保持体重，当前体重与目标一致。"
          : "你选择了减轻体重，目标比当前体重低 " + gap + " kg。"}
      </p>
    </div>
  );
}

// Only a presence flag. Identity and answers stay with the server.
const sessionSeen = "fitpath.sessionSeen";
function seenSession(mark = false) {
  try {
    if (mark) localStorage.setItem(sessionSeen, "1");
    return localStorage.getItem(sessionSeen) === "1";
  } catch {
    return false;
  }
}

class FetchError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly draftConflict = false,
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
  if (response.status === 401) throw new FetchError("会话已失效", 401);
  const json = await response.json();
  if (!response.ok)
    throw new FetchError(
      json.message || "暂时无法完成，请重试",
      response.status,
      json.code === "CONFLICT" && /\/(steps\/[1-5]|submit)$/.test(url),
    );
  return json;
}
function observe(
  id: string,
  kind: "restored" | "preview" | "opened" | "closed",
) {
  void api(base + "/" + id + "/funnel", "POST", { kind }).catch(() => {});
}
const captions = ["目标", "个人信息", "身体数据", "目标体重", "运动习惯"];
const elevations = [33, 22, 29, 17, 10];
const trail =
  "M30 33 C55 33 63 22 90 22 S123 29 150 29 S185 17 210 17 S249 10 270 10";

function Trail({ step, next }: { step: number; next: number }) {
  return (
    <div className="trail" aria-live="polite" aria-atomic="true">
      <div className="progress">
        <span>第 {step} 步，共 5 步</span>
        <span>{captions[step - 1]} · 正在编辑</span>
      </div>
      <svg viewBox="0 0 300 44" aria-hidden="true" fill="none" strokeWidth="2">
        <path d={trail} stroke="#aac6b9" strokeDasharray="3 3" />
        <clipPath id="saved-trail">
          <rect width={30 + 60 * Math.min(next - 1, 4)} height="44" />
        </clipPath>
        <path d={trail} stroke="currentColor" clipPath="url(#saved-trail)" />
        {elevations.map((y, i) => (
          <g key={i} transform={"translate(" + (30 + i * 60) + " " + y + ")"}>
            {step === i + 1 ? (
              <>
                <circle r="9" fill="#ffd291" stroke="#123c32" />
                <circle r="4" fill="#123c32" />
              </>
            ) : next > i + 1 ? (
              <>
                <circle r="7" fill="currentColor" />
                <path d="M-3 0 L-1 2.5 L3.5 -2.5" stroke="white" />
              </>
            ) : (
              <circle r="5" stroke="#75968a" fill="white" />
            )}
          </g>
        ))}
      </svg>
      <ol aria-label="测评山径">
        {captions.map((name, i) => (
          <li
            key={name}
            aria-current={i + 1 === step ? "step" : undefined}
            aria-label={
              name +
              (i + 1 === step
                ? "，正在编辑"
                : i + 1 < next
                  ? "，已保存"
                  : "，待填写")
            }
          >
            {name}
          </li>
        ))}
      </ol>
    </div>
  );
}
const titles = [
  "你希望体重怎么变化？",
  "先来了解一下你",
  "你现在的身高和体重？",
  "你的目标体重是多少？",
  "每周有几天会运动？",
];
const notes = [
  "五步后免费预览 BMI。模拟支付不扣款。",
  "模型会根据性别和年龄估算静息能量消耗。",
  "用这两个数值计算你的身体质量指数（BMI）。",
  "我们会根据体重差值估算变化周期。",
  "点亮平时运动的日子，或直接选择每周天数。",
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
            BMI。模拟订阅可查看每日摄入估算和体重图表，不会扣款。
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
const stages = ["保存运动习惯", "生成报告", "读取报告"] as const;
type Stage = 0 | 1 | 2;

function Arrival({ stage, failed }: { stage: Stage; failed: boolean }) {
  const points = [
    [26, 92],
    [151, 62],
    [294, 28],
  ] as const;
  const [x, y] = points[stage];
  return (
    <div className="arrival">
      <svg viewBox="0 0 320 116" aria-hidden="true">
        <circle cx="244" cy="30" r="18" fill="#ffe0a2" />
        <path
          d="M0 96 Q48 51 99 80 L172 19 Q182 10 194 24 L260 83 L320 46 V116 H0Z"
          fill="#ddf1e6"
        />
        <path
          d="M0 96 Q42 108 111 77 T221 68 L289 23 Q302 14 320 41 V116 H0Z"
          fill="#acdcca"
        />
        <path
          d="M26 92 C80 92 88 62 151 62 S242 80 294 28"
          stroke="#09644d"
          strokeWidth="3"
          strokeDasharray="4 7"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M294 28V5l18 6-18 6"
          fill="#f68449"
          stroke="#123c32"
          strokeWidth="2"
        />
        {points.map(([cx, cy], i) => (
          <circle
            key={i}
            cx={cx}
            cy={cy}
            r="6"
            fill={i < stage ? "#09644d" : "white"}
            stroke="#09644d"
            strokeWidth="2"
          />
        ))}
        <circle
          className={failed ? "" : "arrival-marker"}
          cx={x}
          cy={y}
          r="8"
          fill="#ffcc78"
          stroke="#123c32"
          strokeWidth="3"
        />
      </svg>
      <h1>{failed ? stages[stage] + "未完成" : "正在" + stages[stage]}</h1>
      <ol>
        {stages.map((label, i) => (
          <li key={label} aria-current={stage === i ? "step" : undefined}>
            {i < stage ? (
              <>
                <Check size={20} aria-hidden="true" />
                <span className="sr-only">已完成</span>
              </>
            ) : (
              <span aria-hidden="true" className="arrival-dot" />
            )}
            {label}
          </li>
        ))}
      </ol>
    </div>
  );
}

type Week = number | string[] | undefined;

export default function Page() {
  const [draft, setDraft] = useState<Draft>();
  const [latest, setResult] = useState<Report>();
  const [selected, setSelected] = useState<string[]>([]);
  const [pair, setPair] =
    useState<React.ComponentProps<typeof Comparison>["pair"]>();
  const [history, setHistory] = useState<HistoryPage>();
  const [past, setPast] = useState<{
    item: HistoryPage["items"][number];
    report: Report;
  }>();
  const [stage, setStage] = useState<Stage>();
  const [week, setWeek] = useState<Week>();
  const [editing, setEditing] = useState(false);
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(false);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [stale, setStale] = useState("");
  const [modal, setModal] = useState(false);
  const [resumed, setResumed] = useState(false);
  const locked = useRef(false),
    started = useRef(false);
  const pending = useRef({ key: "", id: "" });
  const payment = useRef("");
  const [paidPast, setPaidPast] = useState<string>();
  const result = history ? past?.report : latest;
  const assessmentId = past?.item.id ?? draft?.id;
  const reportDays = past?.item.days ?? draft?.answers.days;
  const openDialog = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (assessmentId && result?.access === "free" && stage === undefined)
      observe(assessmentId, "preview");
  }, [assessmentId, result, stage]);
  useEffect(() => {
    if (modal && assessmentId) {
      openDialog.current = assessmentId;
      observe(assessmentId, "opened");
    } else if (openDialog.current) {
      observe(openDialog.current, "closed");
      openDialog.current = undefined;
    }
  }, [modal, assessmentId]);
  async function compareSelected() {
    // History is newest first, including the server's tie-break for equal timestamps.
    const [later, earlier] =
      history?.items.filter((item) => selected.includes(item.id)) ?? [];
    if (!earlier || !later || earlier.id === later.id)
      throw new Error("请选择两份不同的测评");
    async function read(item: HistoryPage["items"][number]) {
      if (item.days === null) throw new Error("该测评缺少运动频率");
      const { createdAt, weight, bmi, goal, target } = await api<Report>(
        base + "/" + item.id + "/report",
      );
      return { createdAt, weight, bmi, goal, target, days: item.days };
    }
    setPair(await Promise.all([read(earlier), read(later)]));
    window.scrollTo(0, 0);
  }
  async function exitHistory() {
    if (latest && draft)
      setResult(await api<Report>(base + "/" + draft.id + "/report"));
    setPast(undefined);
    setHistory(undefined);
    setSelected([]);
    payment.current = "";
    window.scrollTo(0, 0);
  }
  async function showHistory(cursor?: string) {
    const page = await api<HistoryPage>(
      base + "/history" + (cursor ? "?cursor=" + cursor : ""),
    );
    setHistory((prev) =>
      cursor && prev
        ? { ...page, items: [...prev.items, ...page.items] }
        : page,
    );
  }
  async function openPast(item: HistoryPage["items"][number]) {
    const report = await api<Report>(base + "/" + item.id + "/report");
    setPaidPast(undefined);
    if (!past) payment.current = "";
    setPast({ item, report });
    setModal(false);
    window.scrollTo(0, 0);
  }
  const message = !expired && !stale && error && (
    <div role="alert">
      {stage !== undefined && stages[stage] + "失败。"}
      {error}{" "}
      {(conflict || !draft) && (
        <button
          className="link"
          onClick={() => location.reload()}
          type="button"
        >
          重新加载
        </button>
      )}
    </div>
  );
  async function perform(fn: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    setConflict(false);
    try {
      await fn();
    } catch (e) {
      if (e instanceof FetchError) {
        if (e.status === 401) {
          seenSession(true);
          setModal(false);
          setExpired(true);
          setError("未能验证原会话。");
        } else if (e.status === 409 && e.draftConflict) {
          setStale(e.message);
        } else if (e.status === 409) {
          setConflict(true);
          setError("进度冲突，请重新加载最新进度。此页未保存的输入将丢失。");
        } else {
          setError(e.status === 422 ? "请检查输入：" + e.message : e.message);
        }
      } else {
        setError("连接失败，请检查网络后在本页重试。");
      }
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function loadReport(snapshot: Draft) {
    setStage(2);
    const { id } = snapshot;
    if (snapshot.status !== "submitted") {
      const submitted = await api<Draft | null>(base + "/current");
      if (submitted?.id !== id || submitted.status !== "submitted")
        throw new FetchError("进度已变化，请重新加载", 409);
      setDraft(submitted);
    }
    const data = await api<Report>(base + "/" + id + "/report");
    setStage(undefined);
    setResult(data);
    setModal(false);
  }
  function start(d: Draft) {
    setEditing(false);
    setWeek(d.answers.days);
    setDraft(d);
    setStep(Math.min(d.next, 5));
    setResult(undefined);
    payment.current = "";
    pending.current = { key: "", id: "" };
  }
  function readLatest() {
    return perform(async () => {
      // Read only. Never rebase an old answer onto the newer version.
      const current = await api<Draft | null>(base + "/current");
      if (!current) {
        location.reload();
        return;
      }
      setStale("");
      setStage(undefined);
      start(current);
      setResumed(current.status === "draft");
      window.scrollTo(0, 0);
      if (current.status === "submitted") await loadReport(current);
    });
  }
  const writeStep = useCallback(
    async (d: Draft, number: number, answers: Partial<Answers>) => {
      const key = JSON.stringify([d.id, d.version, number, answers]);
      if (pending.current.key !== key)
        pending.current = { key, id: crypto.randomUUID() };
      const saved = await api<Draft>(
        base + "/" + d.id + "/steps/" + number,
        "PUT",
        {
          answers,
          requestId: pending.current.id,
          version: d.version,
        },
      );
      setDraft(saved);
      return saved;
    },
    [],
  );
  const saveMaintenance = useCallback(
    async (d: Draft) => {
      setStep(4);
      await writeStep(d, 4, { target: d.answers.weight });
      setStep(5);
    },
    [writeStep],
  );
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void perform(async () => {
      if (!seenSession()) {
        await api("/sessions", "POST");
        seenSession(true);
      }
      const d =
        (await api<Draft | null>(base + "/current")) ??
        (await api<Draft>(base, "POST"));
      if (d.status === "submitted") {
        setDraft(d);
        await loadReport(d);
      } else {
        start(d);
        setResumed(d.version > 0);
        if (d.version > 0) observe(d.id, "restored");
        if (d.next === 4 && d.answers.goal === "maintain")
          await saveMaintenance(d);
      }
    });
  }, [saveMaintenance]);
  function retrySession() {
    return perform(async () => {
      // Never replay the failed mutation. Check ownership before resuming.
      const current = await api<Draft | null>(base + "/current");
      if (
        !draft ||
        current?.id !== draft.id ||
        current.status === "submitted"
      ) {
        location.reload();
        return;
      }
      setExpired(false);
      if (stage !== undefined) setError("已恢复会话，请手动重试。");
    });
  }
  function returnToReview(d: Draft) {
    setEditing(false);
    setResumed(false);
    // A changed goal or measurement can invalidate the confirmed target.
    setStep(
      d.next === 4 && d.answers.goal === "maintain" ? 3 : Math.min(d.next, 5),
    );
  }

  function cancelEdit(d: Draft) {
    if (!error) return returnToReview(d);
    // The write may have committed before the response was lost.
    return perform(async () => {
      const current = await api<Draft | null>(base + "/current");
      if (!current || current.id !== d.id || current.status !== "draft")
        throw new FetchError("进度已变化，请重新加载", 409);
      setDraft(current);
      returnToReview(current);
    });
  }

  function advance(d: Draft, answers: Partial<Answers>) {
    return perform(async () => {
      if (step === 5) {
        let saved = d;
        if (d.next !== 6 || answers.days !== d.answers.days) {
          setStage(0);
          saved = await writeStep(d, 5, answers);
        }
        setStage(1);
        await api(base + "/" + d.id + "/submit", "POST", {
          version: saved.version,
        });
        await loadReport(saved);
        return;
      }
      const saved = await writeStep(d, step, answers);
      setResumed(false);
      if (step === 3 && saved.answers.goal === "maintain") {
        setEditing(false);
        return saveMaintenance(saved);
      }
      if (editing) return returnToReview(saved);
      setStep(step + 1);
    });
  }
  const savingTarget = step === 4 && draft?.answers.goal === "maintain";
  const maintain = result?.goal === "maintain";
  const benefits = maintain
    ? ([
        [Flame, "每日维持消耗", "根据身体数据和运动频率估算每日消耗。"],
        [Equal, "目标状态", "确认当前体重与保持目标是否一致。"],
        [
          Activity,
          "稳定趋势",
          "用目标体重水平线表示保持目标，实际体重可能波动。",
        ],
      ] as const)
    : ([
        [
          Flame,
          "每日摄入估算",
          "结合身体数据和运动频率，查看减重情景下的每日参考热量。",
        ],
        [CalendarDays, "预计日期", "按模拟进度估算何时达到目标体重。"],
        [TrendingDown, "每周趋势", "查看从当前体重到目标体重的每周模拟变化。"],
      ] as const);
  return (
    <>
      <Dialog.Root open={!!stale && !expired}>
        <Dialog.Portal>
          <Dialog.Overlay className="shade" />
          <Dialog.Content className="modal">
            <div className="tag">
              <CloudCheck size={18} /> 测评进度
            </div>
            <Dialog.Title>进度冲突</Dialog.Title>
            <Dialog.Description>
              {stale}。其他标签页可能已更新测评。
              {stage === 1 ? "本次提交未完成" : "本页的修改未保存"}
              ，读取后将替换本页输入。
            </Dialog.Description>
            {error && <div role="alert">{error}</div>}
            <button className="primary" disabled={busy} onClick={readLatest}>
              {busy ? "正在读取…" : "读取最新进度"}
            </button>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <Dialog.Root open={expired}>
        <Dialog.Portal>
          <Dialog.Overlay className="shade" />
          <Dialog.Content
            className="modal unlock"
            onEscapeKeyDown={(event) => {
              event.preventDefault();
              if (!busy) setConfirmRestart(false);
            }}
          >
            <div className="tag">
              <ShieldCheck size={18} /> 匿名测评
            </div>
            <Dialog.Title>
              {confirmRestart ? "确认重新开始？" : "会话已失效"}
            </Dialog.Title>
            <Dialog.Description>
              {confirmRestart
                ? "将离开当前页面，未保存的输入会丢失。旧答案和支付请求不会带入新会话。"
                : "新会话无法自动找回旧进度和报告。请检查浏览器是否允许 Cookie，再重试原会话。重试不会自动提交或支付。"}
            </Dialog.Description>
            {error && <div role="alert">{error}</div>}
            {confirmRestart ? (
              <>
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() =>
                    perform(async () => {
                      await api("/sessions", "POST");
                      location.reload();
                    })
                  }
                >
                  确认重新开始
                </button>
                <button
                  className="link skip"
                  disabled={busy}
                  onClick={() => setConfirmRestart(false)}
                >
                  取消
                </button>
              </>
            ) : (
              <>
                <button
                  className="primary"
                  disabled={busy}
                  onClick={retrySession}
                >
                  重试原会话
                </button>
                <button
                  className="link skip"
                  disabled={busy}
                  onClick={() => setConfirmRestart(true)}
                >
                  重新开始
                </button>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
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
        <div className="history-actions">
          <button
            className="link"
            disabled={busy || !draft || stage !== undefined}
            onClick={() =>
              perform(async () => {
                if (pair) setPair(undefined);
                else if (past) {
                  setPast(undefined);
                  payment.current = "";
                } else if (history) await exitHistory();
                else await showHistory();
              })
            }
          >
            {past || pair
              ? "返回列表"
              : history
                ? latest
                  ? "返回报告"
                  : "继续测评"
                : "历史测评"}
          </button>
          <Info />
        </div>
      </header>
      <main>
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {stage !== undefined && !error
            ? "正在" + stages[stage]
            : result && stage === undefined
              ? "报告已读取"
              : ""}
        </div>
        {pair && (
          <section className="report">
            <Comparison pair={pair} />
            <button
              className="link"
              onClick={() => {
                setPair(undefined);
                setSelected([]);
                window.scrollTo(0, 0);
              }}
            >
              重新选择
            </button>
          </section>
        )}
        {history && !past && !pair && (
          <section className="report history">
            <div className="tag">FitPath · 我的记录</div>
            <h1>历史测评</h1>
            {!history.items.length && (
              <p>还没有已提交的测评。完成测评后，你可以在这里回看报告。</p>
            )}
            {history.items.length === 1 && (
              <p>再完成一次测评，就能对比两次记录。</p>
            )}
            {history.items.length >= 2 && (
              <div className="compare-controls">
                <span aria-live="polite">
                  选择两份测评 · {selected.length}/2
                </span>
                <button
                  className="primary"
                  disabled={busy || selected.length !== 2}
                  onClick={() => perform(compareSelected)}
                >
                  对比测评
                </button>
              </div>
            )}
            {history.items.map((item, index) => (
              <div key={item.id} className="compare-row">
                {history.items.length >= 2 && (
                  <label>
                    <input
                      type="checkbox"
                      aria-label={`选择第${index + 1}份测评，${new Date(item.createdAt).toLocaleString("zh-CN")}`}
                      checked={selected.includes(item.id)}
                      disabled={
                        busy ||
                        (selected.length === 2 && !selected.includes(item.id))
                      }
                      onChange={(event) =>
                        setSelected(
                          event.target.checked
                            ? [...selected, item.id]
                            : selected.filter((id) => id !== item.id),
                        )
                      }
                    />
                  </label>
                )}
                <button
                  className="history-row"
                  disabled={busy}
                  onClick={() => perform(() => openPast(item))}
                >
                  <span>
                    <strong>
                      {item.goal === "maintain" ? "保持体重" : "减轻体重"} ·
                      每周运动 {item.days} 天
                    </strong>
                    <time dateTime={item.createdAt}>
                      {new Date(item.createdAt).toLocaleString("zh-CN", {
                        hour12: false,
                      })}
                    </time>
                  </span>
                  查看报告 ›
                </button>
              </div>
            ))}
            {history.nextCursor && (
              <button
                className="link"
                disabled={busy}
                onClick={() => perform(() => showHistory(history.nextCursor!))}
              >
                加载更多
              </button>
            )}
            {message}
          </section>
        )}
        {result && draft && assessmentId && stage === undefined && (
          <section className="report">
            <div className="tag">
              <Check size={17} />
              {result.access === "active" ? "完整报告" : "免费预览"}
            </div>
            <h1>你的健康报告</h1>
            {result.access === "free" ? (
              <FreePreview result={result} days={reportDays} />
            ) : (
              <MemberReport result={result}>
                {result.algorithm === "demo-v1" && reportDays !== undefined && (
                  <FrequencySimulation
                    key={result.reportId}
                    originalDays={reportDays}
                    originalCalories={result.calories}
                    maintain={maintain}
                    simulate={async (days) => {
                      try {
                        return await api<{ days: number; calories: number }>(
                          base + "/" + assessmentId + "/simulate",
                          "POST",
                          { days },
                        );
                      } catch (e) {
                        if (e instanceof FetchError && e.status === 401)
                          setExpired(true);
                        throw e;
                      }
                    }}
                  />
                )}
              </MemberReport>
            )}
            <CalculationNotes key={result.access} result={result} />
            {past && paidPast === past.item.id ? (
              <button
                className="primary"
                disabled={busy}
                onClick={() => perform(() => openPast(past.item))}
              >
                重试读取报告
              </button>
            ) : (
              result.access === "free" && (
                <div className="offer">
                  <LockKeyhole size={22} aria-hidden />
                  <h2>
                    {maintain ? "查看目标体重水平线" : "查看每周体重变化趋势"}
                  </h2>
                  <p>
                    {maintain
                      ? "了解每日维持消耗和目标状态，查看稳定趋势。"
                      : "了解每日摄入估算和预计达成日期，查看减重进度。"}
                  </p>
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
                      <Dialog.Content className="modal unlock">
                        <Dialog.Close
                          disabled={busy}
                          aria-label="关闭"
                          className="close"
                        >
                          <X />
                        </Dialog.Close>
                        <div className="unlock-label">
                          <LockKeyhole size={16} aria-hidden />
                          解锁完整报告
                        </div>
                        <Dialog.Title>
                          {maintain
                            ? "查看体重维持估算"
                            : "查看你的减重进度估算"}
                        </Dialog.Title>
                        <Dialog.Description>
                          {maintain ? "保持目标" : "减重目标"} · {result.weight}{" "}
                          kg → {result.target} kg
                        </Dialog.Description>
                        <ul>
                          {benefits.map(([Icon, title, detail]) => (
                            <li className="benefit" key={title}>
                              <Icon size={20} aria-hidden />
                              <div>
                                <strong>{title}</strong>
                                <small>{detail}</small>
                              </div>
                            </li>
                          ))}
                        </ul>
                        <div className="unlock-note">
                          <ShieldCheck size={17} aria-hidden />
                          仅模拟支付，不会扣款
                        </div>
                        {message}
                        <button
                          className="primary"
                          disabled={busy}
                          onClick={() =>
                            perform(async () => {
                              payment.current ||= crypto.randomUUID();
                              await api("/pay", "POST", {
                                eventId: payment.current,
                                assessmentId,
                              });
                              if (past) {
                                setPaidPast(past.item.id);
                                setModal(false);
                                await openPast(past.item);
                              } else await loadReport(draft);
                            })
                          }
                        >
                          {busy
                            ? "正在确认…"
                            : error
                              ? "重试模拟支付"
                              : "确认模拟支付"}
                        </button>
                        <Dialog.Close className="link skip" disabled={busy}>
                          暂时跳过
                        </Dialog.Close>
                      </Dialog.Content>
                    </Dialog.Portal>
                  </Dialog.Root>
                  <small>模拟支付 · 不会扣款</small>
                </div>
              )
            )}
            {!modal && message}
            <button
              className="link"
              disabled={busy}
              onClick={() =>
                perform(async () => {
                  if (!past) start(await api<Draft>(base, "POST"));
                  else await exitHistory();
                })
              }
            >
              {past ? (latest ? "返回最新报告" : "继续测评") : "重新测评"}
            </button>
          </section>
        )}
        {(!latest || stage !== undefined) && (
          <section
            className="survey"
            style={history ? { display: "none" } : undefined}
          >
            <div
              className="art"
              role="img"
              aria-label="晨光下沿着山间小径跑步的人"
            />
            <div className="panel">
              {stage !== undefined && draft ? (
                <>
                  <Arrival stage={stage} failed={!!error} />
                  {error && (
                    <>
                      {stage !== 2 && (
                        <p>
                          已保留每周运动{" "}
                          {Array.isArray(week) ? week.length : week} 天的选择。
                        </p>
                      )}
                      {message}
                      {!conflict && (
                        <div className="arrival-retry">
                          <button
                            type="button"
                            className="primary"
                            onClick={() => {
                              if (stage === 2)
                                return perform(() => loadReport(draft));
                              return advance(draft, {
                                days: Array.isArray(week) ? week.length : week,
                              });
                            }}
                          >
                            重试{stages[stage]}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </>
              ) : draft ? (
                <>
                  <Trail step={step} next={draft.next} />
                  <h1>{savingTarget ? "保持当前体重" : titles[step - 1]}</h1>
                  <p>
                    {savingTarget
                      ? "身体数据已保存，保持目标为 " +
                        draft.answers.weight +
                        " kg。"
                      : notes[step - 1]}
                  </p>
                  {resumed && (
                    <div role="status">
                      已恢复上次进度，继续填写{captions[step - 1]}
                    </div>
                  )}
                  {savingTarget ? (
                    <div className="actions">
                      <button
                        disabled={busy}
                        onClick={() =>
                          perform(async () => {
                            // A lost response may hide a committed fourth step.
                            const current = await api<Draft | null>(
                              base + "/current",
                            );
                            if (
                              !current ||
                              current.id !== draft.id ||
                              current.status !== "draft" ||
                              current.answers.goal !== "maintain" ||
                              current.next < 4
                            )
                              throw new FetchError(
                                "进度已变化，请重新加载",
                                409,
                              );
                            setDraft(current);
                            setResumed(false);
                            setStep(3);
                          })
                        }
                      >
                        修改身体数据
                      </button>
                      <button
                        className="primary"
                        disabled={busy}
                        onClick={() => perform(() => saveMaintenance(draft))}
                      >
                        {busy ? "正在保存…" : "重试保存目标"}
                      </button>
                    </div>
                  ) : (
                    <Question
                      key={draft.id + ":" + draft.version + ":" + step}
                      step={step}
                      answers={draft.answers}
                      week={week}
                      setWeek={setWeek}
                      editing={editing}
                      edit={(number) => {
                        setResumed(false);
                        setError("");
                        setEditing(true);
                        setStep(number);
                      }}
                      busy={busy}
                      save={(a) => advance(draft, a)}
                      back={() => {
                        if (editing) return cancelEdit(draft);
                        setError("");
                        setStep(
                          step === 5 && draft.answers.goal === "maintain"
                            ? 3
                            : step - 1,
                        );
                        setResumed(false);
                      }}
                    />
                  )}
                  {message}
                  {!error && (
                    <div className="autosave" aria-live="polite">
                      <CloudCheck size={17} />
                      {busy
                        ? "正在保存…"
                        : draft.version
                          ? "已保存提交的内容，可稍后继续"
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

const weekdays = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

function Question({
  step,
  answers: a,
  week,
  setWeek,
  editing,
  edit,
  busy,
  save,
  back,
}: {
  step: number;
  answers: Partial<Answers>;
  week: Week;
  setWeek: (week: Week) => void;
  editing: boolean;
  edit: (step: number) => void;
  busy: boolean;
  save: (a: Partial<Answers>) => Promise<void>;
  back: () => void;
}) {
  const [missingSex, setMissingSex] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const { register, handleSubmit, control, setValue, setFocus } =
    useForm<Answers>({
      defaultValues: a,
    });
  // Only a count survives a save. A calendar selection starts a fresh week.
  const selected = Array.isArray(week) ? week : [];
  const days = Array.isArray(week) ? week.length : week;
  function toggleDay(day: string) {
    const next = selected.includes(day)
      ? selected.filter((d) => d !== day)
      : [...selected, day];
    setWeek(next.length ? next : undefined);
  }
  const [height, weight] = useWatch({ control, name: ["height", "weight"] });
  const target = useWatch({ control, name: "target" });
  const range =
    step === 4 && a.goal === "lose" ? targetRange(height, weight) : null;
  const unavailable = range && range.min > range.max;
  const reason = range ? lossError(height, weight, target) : "";
  const bmi = step === 3 ? previewBmi(height, weight) : undefined;
  const age = useWatch({ control, name: "age" });
  const [ageTouched, setAgeTouched] = useState(false);
  const validAge =
    Number.isInteger(age) && age >= ageRange.min && age <= ageRange.max;
  const showAgeError = ageTouched && !validAge;
  function adjustAge(n: number) {
    setValue("age", n, { shouldDirty: true });
  }
  if (step === 1)
    return (
      <>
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
                    ? "完整报告可看目标体重水平线"
                    : "完整报告可看每周体重趋势"}
                </small>
              </span>
              <ChevronRight size={21} />
            </button>
          ))}
        </div>
        {editing && (
          <button type="button" className="link" disabled={busy} onClick={back}>
            取消修改
          </button>
        )}
      </>
    );
  return (
    <form
      onInvalid={(event) => {
        if (step < 3) return;
        event.preventDefault();
        setAttempted(true);
        const first = event.currentTarget.querySelector<HTMLElement>(
          "input:invalid, select:invalid",
        );
        if (event.target === first) first.focus();
      }}
      onSubmit={handleSubmit((values) => {
        if (step === 2) return save({ sex: values.sex, age: values.age });
        if (step === 3)
          return save({ weight: values.weight, height: values.height });
        if (step === 4 && (unavailable || reason)) {
          if (!unavailable) setFocus("target");
          return;
        }
        if (step === 4) return save({ target: values.target });
        if (days === undefined) return;
        return save({ days });
      })}
    >
      <fieldset disabled={busy}>
        {step === 2 && (
          <>
            <legend>性别</legend>
            <div className="options profiles">
              {(["female", "male"] as const).map((sex) => (
                <label key={sex}>
                  <input
                    type="radio"
                    value={sex}
                    required
                    aria-describedby={missingSex ? "sex-error" : undefined}
                    onInvalid={(event) => {
                      event.preventDefault();
                      setMissingSex(true);
                      if (sex === "female") event.currentTarget.focus();
                    }}
                    {...register("sex", {
                      onChange: () => setMissingSex(false),
                    })}
                  />
                  <Portrait sex={sex} />
                  {sex === "female" ? "女" : "男"}
                  <Check size={19} strokeWidth={3} aria-hidden="true" />
                </label>
              ))}
            </div>
            {missingSex && (
              <div id="sex-error" role="alert">
                请选择性别
              </div>
            )}
            <div className="age-control">
              <label htmlFor="age">年龄</label>
              <small id="age-range">
                {ageRange.min}–{ageRange.max} 岁 · 整数
              </small>
              <div className="age-row">
                <button
                  type="button"
                  aria-label="年龄减一"
                  disabled={!validAge || age <= ageRange.min}
                  onClick={() => adjustAge(age - 1)}
                >
                  <Minus size={20} />
                </button>
                <input
                  id="age"
                  type="number"
                  inputMode="numeric"
                  required
                  {...ageRange}
                  step={1}
                  placeholder="请输入"
                  aria-invalid={showAgeError}
                  aria-describedby={showAgeError ? "age-error" : "age-range"}
                  onInvalid={(event) => {
                    event.preventDefault();
                    setAgeTouched(true);
                    if (
                      !missingSex &&
                      !event.currentTarget.form?.querySelector(
                        'input[type="radio"]:invalid',
                      )
                    )
                      event.currentTarget.focus();
                  }}
                  {...register("age", {
                    valueAsNumber: true,
                    onChange: () => setAgeTouched(true),
                  })}
                />
                <span>岁</span>
                <button
                  type="button"
                  aria-label="年龄加一"
                  disabled={!validAge || age >= ageRange.max}
                  onClick={() => adjustAge(age + 1)}
                >
                  <Plus size={20} />
                </button>
              </div>
              <input
                type="range"
                aria-label="滑动调节年龄"
                {...ageRange}
                step={1}
                value={validAge ? age : ageRange.min}
                aria-valuetext={validAge ? age + " 岁" : "未填写"}
                onChange={(event) =>
                  adjustAge(event.currentTarget.valueAsNumber)
                }
                onPointerUp={(event) => {
                  if (!validAge) adjustAge(event.currentTarget.valueAsNumber);
                }}
                onKeyDown={(event) => {
                  if (!validAge && event.key === "Home")
                    adjustAge(ageRange.min);
                }}
              />
              {showAgeError && (
                <div id="age-error" role="alert">
                  {ageHint}
                </div>
              )}
            </div>
          </>
        )}
        {step === 3 && (
          <>
            {(["height", "weight"] as const).map((name) => (
              <Ruler
                key={name}
                attempted={attempted}
                busy={busy}
                field={register(name, { valueAsNumber: true })}
                value={name === "height" ? height : weight}
                change={(n) => setValue(name, n, { shouldDirty: true })}
              />
            ))}
            {bmi !== undefined && (
              <div
                className="bmi-preview"
                aria-live="polite"
                aria-atomic="true"
              >
                <div>
                  <strong>BMI 预览</strong>
                  <small>体重（kg）÷ 身高（m）²</small>
                </div>
                <strong>{bmi.toFixed(1)}</strong>
              </div>
            )}
            {a.goal === "maintain" && bmi !== undefined && (
              <div className="summary" aria-live="polite">
                保持目标为当前体重 {weight} kg，继续后将自动保存目标。
              </div>
            )}
          </>
        )}
        {range &&
          (unavailable ? (
            <div className="summary">
              当前体重 {weight} kg，没有符合体重范围和 BMI
              下限的减重目标。请点“上一步”核对身高和体重，或返回第一步选择保持体重。
            </div>
          ) : (
            <>
              <div className="summary">当前体重 {weight} kg · 减轻体重</div>
              <label className="field">
                目标体重
                <span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    required
                    placeholder="请输入目标体重"
                    aria-invalid={
                      (attempted || target !== undefined) && !!reason
                    }
                    aria-describedby="target-feedback"
                    {...register("target", { valueAsNumber: true })}
                  />
                  kg
                </span>
              </label>
              <input
                className="target-slider"
                type="range"
                aria-label="目标体重滑块"
                {...range}
                step="0.1"
                value={reason ? range.max : target}
                onClick={(event) => {
                  if (reason)
                    setValue("target", event.currentTarget.valueAsNumber, {
                      shouldDirty: true,
                    });
                }}
                aria-valuetext={reason ? "未选择" : target + " kg"}
                onChange={(e) =>
                  setValue("target", e.currentTarget.valueAsNumber, {
                    shouldDirty: true,
                  })
                }
              />
              <div className="target-scale">
                <span>{range.min} kg</span>
                <span>{range.max} kg</span>
              </div>
              <div id="target-feedback" aria-live="polite">
                {reason ? (
                  target === undefined && !attempted ? (
                    "拖动滑块或输入目标体重"
                  ) : (
                    <div role="alert">{reason}</div>
                  )
                ) : (
                  <strong>
                    {weight} → {target} kg，相差{" "}
                    {Math.round((weight - target) * 10) / 10} kg
                  </strong>
                )}
              </div>
            </>
          ))}
        {step === 5 && (
          <>
            <div className="week-row">
              <strong aria-live="polite">
                {days === undefined
                  ? "尚未选择运动天数"
                  : `每周已选 ${days} 天`}
              </strong>
              <button
                type="button"
                className="link"
                onClick={() => setWeek(undefined)}
              >
                清空
              </button>
            </div>
            <div
              className="week-grid"
              role="group"
              aria-label="运动周历"
              aria-describedby="week-note"
            >
              {weekdays.map((day) => (
                <button
                  key={day}
                  type="button"
                  aria-pressed={selected.includes(day)}
                  onClick={() => toggleDay(day)}
                >
                  {day}
                  <span aria-hidden="true">
                    {selected.includes(day) ? "✓" : ""}
                  </span>
                </button>
              ))}
            </div>
            <div className="week-row">
              <button
                type="button"
                aria-pressed={days === 0}
                onClick={() => setWeek(0)}
              >
                暂时不运动
              </button>
              <label>
                按天数
                <select
                  required
                  value={days ?? ""}
                  aria-invalid={attempted && days === undefined}
                  aria-describedby={
                    attempted && days === undefined
                      ? "week-error week-note"
                      : "week-note"
                  }
                  onChange={(e) =>
                    setWeek(
                      e.target.value === ""
                        ? undefined
                        : Number(e.target.value),
                    )
                  }
                >
                  <option value="">请选择</option>
                  {Array.from({ length: 8 }, (_, i) => (
                    <option key={i} value={i}>
                      {i} 天
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {attempted && days === undefined && (
              <div id="week-error" role="alert">
                请选择运动天数，或选择“暂时不运动”。
              </div>
            )}
            <p id="week-note">
              只保存每周天数，不保存具体星期。
              {typeof week === "number" && week > 0 && "点选星期将重新计数。"}
            </p>
            <section className="review" aria-label="提交前摘要">
              <h2>确认测评信息</h2>
              <dl>
                {(
                  [
                    [
                      "目标",
                      a.goal === "maintain" ? "保持体重" : "减轻体重",
                      1,
                    ],
                    [
                      "个人资料",
                      `${a.sex === "female" ? "女" : "男"} · ${a.age} 岁`,
                      2,
                    ],
                    ["身体数据", `${a.height} cm · ${a.weight} kg`, 3],
                    [
                      "目标体重",
                      `${a.weight} kg → ${a.target} kg`,
                      a.goal === "maintain" ? 3 : 4,
                    ],
                  ] as const
                ).map(([label, value, number]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                    <dd>
                      <button
                        className="link"
                        type="button"
                        aria-label={"修改" + label}
                        onClick={() => edit(number)}
                      >
                        修改
                      </button>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          </>
        )}
        <div className="actions">
          <button type="button" onClick={back}>
            <ArrowLeft size={17} />
            {editing ? "取消修改" : "上一步"}
          </button>
          <button className="primary" disabled={!!unavailable}>
            {step === 5 ? "生成报告" : editing ? "保存修改" : "继续"}{" "}
            <ArrowRight size={18} />
          </button>
        </div>
      </fieldset>
    </form>
  );
}
