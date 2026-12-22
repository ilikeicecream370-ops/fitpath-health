export const limits = {
  height: { min: 100, max: 250 },
  weight: { min: 30, max: 300 },
} as const;

export function validMeasurement(
  name: keyof typeof limits,
  value: number | undefined,
): value is number {
  const { min, max } = limits[name];
  return (
    typeof value === "number" &&
    value >= min &&
    value <= max &&
    Number.isInteger(value * 10)
  );
}

// Inputs are centimetres and kilograms. Round once, in tenths.
export function roundedBmi(height: number, weight: number) {
  // Keep both operands integral until division, including exact half-tenths.
  const mm = Math.round(height * 10);
  const tenthsKg = Math.round(weight * 10);
  return Math.round((tenthsKg * 1_000_000) / mm ** 2) / 10;
}

export function previewBmi(
  height: number | undefined,
  weight: number | undefined,
) {
  return validMeasurement("height", height) &&
    validMeasurement("weight", weight)
    ? roundedBmi(height, weight)
    : undefined;
}
