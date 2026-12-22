import { ChevronDown, BookOpen } from "lucide-react";
import type { report } from "../lib/access";

type Report = Awaited<ReturnType<typeof report>>;

export function CalculationNotes({ result }: { result: Report }) {
  const free = result.access === "free";
  const maintain = result.goal === "maintain";
  const unknown = !free && result.algorithm !== "demo-v1";
  return (
    <details className="calculation-notes">
      <summary>
        <BookOpen size={18} aria-hidden />
        这些结果如何计算？
        <ChevronDown size={18} aria-hidden />
      </summary>
      <div>
        {unknown ? (
          <p>
            无法确认这份报告的算法版本。请将已保存的数值和图表作为参考，具体计算规则无法核实。
          </p>
        ) : (
          <>
            <p>
              <strong>身体质量指数（BMI）</strong>
              当前体重（kg）除以身高（m）的平方，四舍五入到一位小数。BMI
              无法区分肌肉和脂肪。
            </p>
            {free ? (
              <p>
                <strong>体重与运动频率</strong>
                {maintain
                  ? "你选择了保持体重，目标与当前体重一致。"
                  : "用当前体重减去目标体重，得到体重差值。"}
                每周运动天数来自你的填写，不影响 BMI
                或体重差值，也不能反映运动强度。
              </p>
            ) : (
              <>
                <p>
                  <strong>每日热量 · {result.algorithm}</strong>静息热量估算为
                  10 × 体重（kg）＋ 6.25 × 身高（cm）－ 5 × 年龄（岁），男性再加
                  5，女性再减 161。
                </p>
                <p>
                  将静息热量乘以活动系数，
                  {maintain
                    ? "取 100% 作为每日维持消耗估算"
                    : "取 90% 作为每日摄入估算"}
                  。中途不取整，最后四舍五入到整数 kcal。
                </p>
                <table>
                  <tbody>
                    <tr>
                      <th scope="row">每周运动天数</th>
                      <td>0</td>
                      <td>1–2</td>
                      <td>3–4</td>
                      <td>5–7</td>
                    </tr>
                    <tr>
                      <th scope="row">活动系数</th>
                      <td>1.20</td>
                      <td>1.35</td>
                      <td>1.50</td>
                      <td>1.65</td>
                    </tr>
                  </tbody>
                </table>
                <p>
                  运动天数只影响热量估算，不改变
                  BMI、体重曲线或日期。模型未区分运动时长和强度。
                </p>
                {maintain ? (
                  <p>
                    <strong>维持情景</strong>
                    目标等于当前体重。水平线连接报告生成当天（UTC）与 7
                    天后两个相同的体重值，仅用于示意，不设达成期限。实际体重可能波动。
                  </p>
                ) : (
                  <p>
                    <strong>体重变化与日期</strong>模拟每周固定减少 0.25
                    kg，末周只减至目标。体重差值除以 0.25 kg
                    后向上取整，得到总周数。报告生成当天（UTC）为第 0 周，每周加
                    7 天，最后一个点的日期为预计达成日期。
                  </p>
                )}
              </>
            )}
          </>
        )}
        <p>仅供演示，不构成医疗建议，也不保证个人结果。</p>
      </div>
    </details>
  );
}
