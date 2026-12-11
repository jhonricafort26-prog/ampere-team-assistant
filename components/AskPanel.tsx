"use client";

import { useEffect, useRef, useState } from "react";
import { ERRORS } from "@/lib/errors";
import { Bolt } from "./Icons";
import { Markdown } from "./Markdown";

const SUGGESTIONS = [
  "What's the price for a 200 amp panel?",
  "What's the process if I need to call in sick?",
  "How do I send a customer a financing link?",
  "What are the on-call expectations for techs?",
  "How does the stucco / drywall PO process work?",
];

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  pending?: boolean;
  noAnswer?: boolean;
  cutOff?: boolean;
  error?: string;
};

export function AskPanel() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [messages, busy]);

  function stop() {
    abortRef.current?.abort();
  }

  async function ask(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    setDraft("");
    const history = [...messages.filter((message) => !message.error || message.content), { role: "user" as const, content: question }];
    const payload = history
      .filter((message) => message.role === "user" || message.content)
      .map((message) => ({ role: message.role, content: message.content }));
    setMessages([...history, { role: "assistant", content: "", pending: true }]);
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const response = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: payload }),
        signal: controller.signal,
      });
      if (response.status === 401) {
        window.location.href = "/login?error=session";
        return;
      }
      if (!response.ok || !response.body) {
        const data = (await response.json().catch(() => null)) as { message?: string; error?: string } | null;
        const message = data?.message || data?.error || ERRORS.aiUnavailable;
        setMessages((current) => updateLast(current, { pending: false, error: message }));
        return;
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() ?? "";
        for (const chunk of chunks) {
          const line = chunk.split("\n").find((item) => item.startsWith("data:"));
          if (!line) continue;
          const event = JSON.parse(line.slice(5).trim()) as {
            delta?: string;
            done?: boolean;
            noAnswer?: boolean;
            cutOff?: boolean;
            message?: string;
            code?: string;
          };
          if (event.message && !event.delta && !event.done) {
            setMessages((current) => updateLast(current, { pending: false, error: event.message }));
          } else if (event.delta) {
            setMessages((current) => updateLast(current, { content: (lastContent(current) ?? "") + event.delta, pending: true }));
          }
          if (event.done) {
            setMessages((current) =>
              updateLast(current, { pending: false, noAnswer: event.noAnswer, cutOff: event.cutOff }),
            );
          }
        }
      }
      setMessages((current) => updateLast(current, { pending: false }));
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        setMessages((current) => {
          const last = current[current.length - 1];
          if (last?.role === "assistant" && !last.content) return current.slice(0, -1);
          return updateLast(current, { pending: false });
        });
      } else {
        setMessages((current) => updateLast(current, { pending: false, error: ERRORS.aiUnavailable }));
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  return (
    <div className="ask-slot">
      <div className="transcript" ref={scroller}>
        {messages.length === 0 && (
          <div className="empty-ask">
            <div className="mark">
              <Bolt />
            </div>
            <h2>Ask a company question</h2>
            <p>
              Answers come only from Ampere&apos;s approved knowledge base and current price book. If something isn&apos;t
              written down yet, the assistant says so and logs the question so a manager can add the answer.
            </p>
            <div className="chips">
              {SUGGESTIONS.map((suggestion) => (
                <button key={suggestion} type="button" className="chip" onClick={() => void ask(suggestion)}>
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((message, index) => (
          <div key={index} className={`bubble ${message.role}`}>
            {message.role === "assistant" && message.pending && !message.content && (
              <span className="pending">Checking the knowledge base…</span>
            )}
            {message.role === "assistant" && message.content && <Markdown text={message.content} />}
            {message.role === "user" && message.content}
            {message.error && <div className="flag">{message.error}</div>}
            {message.noAnswer && <div className="flag">Logged for a manager to answer</div>}
            {message.cutOff && <div className="flag quiet">Answer cut short. Try a narrower question.</div>}
          </div>
        ))}
      </div>
      <form
        className="composer"
        onSubmit={(event) => {
          event.preventDefault();
          void ask(draft);
        }}
      >
        <div className="composer-row">
          <textarea
            value={draft}
            placeholder="e.g. What's the call-out process if I'm sick?"
            aria-label="Question"
            rows={2}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void ask(draft);
              }
            }}
          />
          {busy ? (
            <button type="button" className="btn btn-secondary" onClick={stop}>
              Stop
            </button>
          ) : (
            <button type="submit" className="btn btn-primary" disabled={!draft.trim()}>
              Ask
            </button>
          )}
        </div>
        <p className="footnote">
          For pricing, scheduling promises, or anything safety-critical on a job, confirm with your manager. The assistant
          won&apos;t guess.
        </p>
      </form>
    </div>
  );
}

function lastContent(messages: ChatMessage[]): string | undefined {
  return messages[messages.length - 1]?.content;
}

function updateLast(messages: ChatMessage[], patch: Partial<ChatMessage>): ChatMessage[] {
  if (!messages.length) return messages;
  return messages.map((message, index) => (index === messages.length - 1 ? { ...message, ...patch } : message));
}
