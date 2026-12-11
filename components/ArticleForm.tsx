"use client";

import { useState } from "react";
import type { ArticleInput } from "@/lib/types";

export function ArticleForm({
  heading,
  initial,
  categories,
  onCancel,
  onSave,
}: {
  heading: string;
  initial: ArticleInput;
  categories: string[];
  onCancel: () => void;
  onSave: (value: ArticleInput) => Promise<string | null>;
}) {
  const [title, setTitle] = useState(initial.title);
  const [category, setCategory] = useState(initial.category);
  const [body, setBody] = useState(initial.body);
  const [source, setSource] = useState(initial.source);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const message = await onSave({ title, category, body, source });
    setSaving(false);
    if (message) setError(message);
  }

  return (
    <form className="card form-card" onSubmit={submit}>
      <h2 style={{ margin: "0 0 12px", fontSize: "1.15rem" }}>{heading}</h2>
      {error && <p className="form-error">{error}</p>}
      <div className="form-grid">
        <div className="field">
          <label htmlFor="article-title">Title</label>
          <input id="article-title" value={title} maxLength={120} required onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="article-category">Category</label>
          <input
            id="article-category"
            list="article-categories"
            value={category}
            maxLength={40}
            placeholder="Dispatch, Office, Financing…"
            onChange={(e) => setCategory(e.target.value)}
          />
          <datalist id="article-categories">
            {categories.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        </div>
        <div className="field span-2">
          <label htmlFor="article-body">Answer / procedure</label>
          <textarea id="article-body" value={body} required onChange={(e) => setBody(e.target.value)} />
        </div>
        <div className="field span-2">
          <label htmlFor="article-source">Source</label>
          <input
            id="article-source"
            value={source}
            maxLength={300}
            placeholder="who approved it, or a link"
            onChange={(e) => setSource(e.target.value)}
          />
        </div>
      </div>
      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}
