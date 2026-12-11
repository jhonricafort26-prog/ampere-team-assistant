import { AnswerGate } from "@/lib/answer-gate";
import { xaiModel } from "@/lib/config";
import { ERRORS, friendlyAiFailure } from "@/lib/errors";
import { readJson } from "@/lib/http";
import { buildSystemPrompt, conversationHistory, matchPricebook, previousUserQuestion } from "@/lib/retrieval";
import { getSession } from "@/lib/session";
import { loadArticles, loadPricebook, recordGap } from "@/lib/store";

export const runtime = "nodejs";
export const maxDuration = 60;

const hits = new Map<string, number[]>();

function rateLimited(id: string): boolean {
  const now = Date.now();
  const recent = (hits.get(id) ?? []).filter((time) => now - time < 60_000);
  if (recent.length >= 20) {
    hits.set(id, recent);
    return true;
  }
  recent.push(now);
  hits.set(id, recent);
  return false;
}

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return Response.json({ code: "session_expired", message: ERRORS.sessionExpired }, { status: 401 });
  if (rateLimited(user.id)) {
    return Response.json({ code: "rate_limited", message: ERRORS.rateLimited }, { status: 429 });
  }
  if (!process.env.XAI_API_KEY) {
    return Response.json({ code: "ai_unavailable", message: ERRORS.aiUnavailable }, { status: 503 });
  }
  const body = (await readJson(request)) as { messages?: { role?: string; content?: unknown }[] } | null;
  const history = conversationHistory(body?.messages ?? []);
  const question = history.length && history[history.length - 1].role === "user" ? history[history.length - 1].content : "";
  if (!question) return Response.json({ error: "Type a question first." }, { status: 400 });

  let prompt: string;
  try {
    const [articles, pricebook] = await Promise.all([loadArticles(), loadPricebook()]);
    const matches = matchPricebook(pricebook.items, question, previousUserQuestion(history));
    prompt = buildSystemPrompt({
      articles,
      matches,
      discounts: pricebook.meta.discounts,
      exportedAt: pricebook.meta.exportedAt,
    });
  } catch {
    return Response.json({ code: "ai_unavailable", message: ERRORS.aiUnavailable }, { status: 503 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      const gate = new AnswerGate();
      try {
        const upstream = await fetch("https://api.x.ai/v1/chat/completions", {
          method: "POST",
          signal: request.signal,
          headers: {
            Authorization: `Bearer ${process.env.XAI_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: xaiModel(),
            stream: true,
            temperature: 0.2,
            messages: [{ role: "system", content: prompt }, ...history],
          }),
        });
        if (!upstream.ok || !upstream.body) {
          const text = await upstream.text();
          send(friendlyAiFailure(upstream.status, text));
          return;
        }
        const reader = upstream.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let cutOff = false;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const data = trimmed.slice(5).trim();
            if (!data || data === "[DONE]") continue;
            let json: { choices?: { delta?: { content?: string }; finish_reason?: string | null }[] };
            try {
              json = JSON.parse(data) as typeof json;
            } catch {
              continue;
            }
            const choice = json.choices?.[0];
            const delta = choice?.delta?.content;
            if (typeof delta === "string" && delta) {
              const visible = gate.push(delta);
              if (visible) send({ delta: visible });
            }
            if (choice?.finish_reason === "length") cutOff = true;
          }
        }
        const rest = gate.finish();
        if (rest) send({ delta: rest });
        if (gate.noAnswer) {
          try {
            await recordGap(question);
          } catch {
            // The tag still shows. A manager can hear the question from the person who asked.
          }
        }
        send({ done: true, noAnswer: gate.noAnswer, cutOff });
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        send({ code: "ai_unavailable", message: ERRORS.aiUnavailable });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
