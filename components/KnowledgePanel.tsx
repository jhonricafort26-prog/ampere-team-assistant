"use client";

import { useEffect, useState } from "react";
import { formatDate } from "@/lib/format";
import { canDeleteArticles } from "@/lib/roles";
import type { Article, ArticleInput, Gap, Role } from "@/lib/types";
import { ArticleForm } from "./ArticleForm";

type FormState = { key: string; heading: string; value: ArticleInput; id?: string; gapId?: string };

export function KnowledgePanel({
  role,
  articles,
  gaps,
  onReload,
}: {
  role: Role;
  articles: Article[];
  gaps: Gap[] | null;
  onReload: () => Promise<void>;
}) {
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [form, setForm] = useState<FormState | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmId) return;
    const timer = window.setTimeout(() => setConfirmId(null), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmId]);

  const query = filter.trim().toLowerCase();
  const shown = articles.filter((article) => {
    if (!query) return true;
    return `${article.title}\n${article.category}\n${article.body}`.toLowerCase().includes(query);
  });
  const categories = [...new Set(articles.map((article) => article.category).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  );

  function openAdd(prefill?: { title?: string; gapId?: string }) {
    setForm({
      key: crypto.randomUUID(),
      heading: "Add article",
      gapId: prefill?.gapId,
      value: { title: (prefill?.title ?? "").slice(0, 120), category: "", body: "", source: "" },
    });
    scrollForm();
  }

  async function save(value: ArticleInput): Promise<string | null> {
    const response = await fetch(form?.id ? `/api/kb/${form.id}` : "/api/kb", {
      method: form?.id ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(value),
    });
    const data = (await response.json().catch(() => null)) as { error?: string; message?: string } | null;
    if (response.status === 401) {
      window.location.href = "/login?error=session";
      return null;
    }
    if (!response.ok) return data?.error || data?.message || "Could not save the article.";
    if (form?.gapId) await fetch(`/api/gaps/${form.gapId}`, { method: "DELETE" });
    setForm(null);
    await onReload();
    return null;
  }

  async function remove(id: string) {
    if (confirmId !== id) {
      setConfirmId(id);
      return;
    }
    const response = await fetch(`/api/kb/${id}`, { method: "DELETE" });
    if (response.status === 401) {
      window.location.href = "/login?error=session";
      return;
    }
    setConfirmId(null);
    if (form?.id === id) setForm(null);
    await onReload();
  }

  return (
    <div className="sheet">
      <div className="page-head">
        <h2>Knowledge base</h2>
        <button type="button" className="btn btn-primary" onClick={() => openAdd()}>
          Add article
        </button>
      </div>
      <input
        className="search"
        placeholder="Filter articles"
        aria-label="Filter articles"
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
      />
      {form && (
        <div style={{ marginTop: 12 }}>
          <ArticleForm
            key={form.key}
            heading={form.heading}
            initial={form.value}
            categories={categories}
            onCancel={() => setForm(null)}
            onSave={save}
          />
        </div>
      )}
      {articles.length === 0 && <p className="muted">No articles yet.</p>}
      {articles.length > 0 && shown.length === 0 && <p className="muted">No articles match that filter.</p>}
      {shown.map((article) => {
        const expanded = Boolean(open[article.id]);
        return (
          <article key={article.id} className="card article">
            <button
              type="button"
              className="article-toggle"
              aria-expanded={expanded}
              onClick={() => setOpen((current) => ({ ...current, [article.id]: !current[article.id] }))}
            >
              <span className="article-title">{article.title}</span>
              {article.category && <span className="tag">{article.category}</span>}
            </button>
            {expanded && (
              <div className="article-body">
                <p className="pre">{article.body}</p>
                <SourceLine source={article.source} />
                <p className="meta">Updated {formatDate(article.updatedAt)}</p>
                <p className="meta">Added by {article.addedByName || "—"}</p>
                <div className="actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setForm({
                        key: article.id,
                        heading: "Edit article",
                        id: article.id,
                        value: {
                          title: article.title,
                          category: article.category,
                          body: article.body,
                          source: article.source,
                        },
                      });
                      scrollForm();
                    }}
                  >
                    Edit
                  </button>
                  {canDeleteArticles(role) && (
                    <button
                      type="button"
                      className={confirmId === article.id ? "btn btn-danger armed" : "btn btn-danger"}
                      onClick={() => void remove(article.id)}
                    >
                      {confirmId === article.id ? "Tap again to delete" : "Delete"}
                    </button>
                  )}
                </div>
              </div>
            )}
          </article>
        );
      })}
      {gaps && (
        <section>
          <h3 className="section-title">Unanswered questions</h3>
          {gaps.length === 0 ? (
            <p className="muted">Nothing waiting. Every question so far had an answer.</p>
          ) : (
            <div className="card">
              {gaps.map((gap) => (
                <div key={gap.id} className="gap-row">
                  <div>
                    <div>{gap.question}</div>
                    <div className="meta">{formatDate(gap.askedAt)}</div>
                  </div>
                  <div className="actions">
                    <button type="button" className="btn btn-secondary" onClick={() => openAdd({ title: gap.question, gapId: gap.id })}>
                      Write answer
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={async () => {
                        await fetch(`/api/gaps/${gap.id}`, { method: "DELETE" });
                        await onReload();
                      }}
                    >
                      Clear
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function SourceLine({ source }: { source: string }) {
  if (!source.trim()) return <p className="meta">Source: not listed</p>;
  const match = source.match(/https?:\/\/[^\s)]+/i);
  if (!match || match.index == null) return <p className="meta">Source: {source}</p>;
  const url = match[0];
  return (
    <p className="meta">
      Source: {source.slice(0, match.index)}
      <a href={url} target="_blank" rel="noopener noreferrer">
        {url}
      </a>
      {source.slice(match.index + url.length)}
    </p>
  );
}

function scrollForm() {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.setTimeout(() => {
    document.querySelector(".form-card")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, 0);
}
