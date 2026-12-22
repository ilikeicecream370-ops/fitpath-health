export const targetLimits = { min: 30, max: 300 };
const minimumBmi = 18.5;

export function targetRange(height: number, weight: number) {
  const min = Math.max(
    targetLimits.min,
    Math.ceil((minimumBmi * height * height) / 1000) / 10,
  );
  const max = Math.min(targetLimits.max, (Math.round(weight * 10) - 1) / 10);
  return { min, max };
}

export function lossError(height: number, weight: number, target: number) {
  if (!Number.isFinite(target)) return "请输入目标体重";
  if (
    target < targetLimits.min ||
    target > targetLimits.max ||
    !Number.isInteger(target * 10)
  )
    return "目标体重应为 30 至 300 千克，最多一位小数";
  if (target >= weight) return "减重目标应低于当前体重";
  if (target < targetRange(height, weight).min)
    return "目标 BMI 低于 18.5，请调整目标";
  return "";
}
