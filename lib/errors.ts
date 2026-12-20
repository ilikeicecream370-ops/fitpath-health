export class Problem extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly field?: string,
  ) {
    super(message);
  }
}
export function missing(): never {
  throw new Problem(404, "NOT_FOUND", "未找到这份测评");
}
export function conflict(message = "进度已改变，请重新加载后继续"): never {
  throw new Problem(409, "CONFLICT", message);
}
