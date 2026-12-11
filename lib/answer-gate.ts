const TOKEN = "[NO_ANSWER]";

/** Holds back the start of a streamed reply until it knows whether it begins with [NO_ANSWER]. */
export class AnswerGate {
  private buf = "";
  private open = false;
  noAnswer = false;

  push(delta: string): string {
    if (this.open) return delta;
    this.buf += delta;
    return this.decide(false);
  }

  finish(): string {
    if (this.open) return "";
    return this.decide(true);
  }

  private decide(force: boolean): string {
    const leading = this.buf.length - this.buf.trimStart().length;
    const trimmed = this.buf.slice(leading);
    if (!force && trimmed.length < TOKEN.length && TOKEN.startsWith(trimmed)) return "";
    if (trimmed.startsWith(TOKEN)) {
      this.noAnswer = true;
      this.open = true;
      let rest = trimmed.slice(TOKEN.length);
      if (rest.startsWith("\r\n")) rest = rest.slice(2);
      else if (rest.startsWith("\n") || rest.startsWith("\r")) rest = rest.slice(1);
      this.buf = "";
      return rest;
    }
    if (!force && TOKEN.startsWith(trimmed)) return "";
    this.open = true;
    const out = this.buf;
    this.buf = "";
    return out;
  }
}
