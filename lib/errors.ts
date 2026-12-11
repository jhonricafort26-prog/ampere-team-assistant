export const ERRORS = {
  rateLimited: "Too many questions at once. Wait a minute and try again.",
  sessionExpired: "Your session expired. Sign in again.",
  aiUnavailable: "The assistant is unavailable right now. Try again shortly.",
  refused: "That question couldn't be answered. Try rewording it.",
} as const;

export function friendlyAiFailure(status: number, body: string): { code: string; message: string } {
  if (status === 429) return { code: "rate_limited", message: ERRORS.rateLimited };
  if (/safety|content policy|violat|moderat|refused/i.test(body)) {
    return { code: "refused", message: ERRORS.refused };
  }
  return { code: "ai_unavailable", message: ERRORS.aiUnavailable };
}
