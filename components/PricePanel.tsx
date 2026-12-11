"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { discountChip, formatDate, formatMoney } from "@/lib/format";
import { canUploadPricebook } from "@/lib/roles";
import type { Pricebook, Role } from "@/lib/types";

export function PricePanel({ role, pricebook, onReload }: { role: Role; pricebook: Pricebook; onReload: () => Promise<void> }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [limit, setLimit] = useState(60);
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const { meta, items } = pricebook;

  useEffect(() => {
    setLimit(60);
  }, [query, category]);

  const categories = useMemo(
    () => [...new Set(items.map((item) => item.category))].sort((a, b) => a.localeCompare(b)),
    [items],
  );
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = items.filter((item) => {
    if (category !== "all" && item.category !== category) return false;
    if (!words.length) return true;
    const haystack = `${item.code} ${item.name} ${item.category} ${item.description}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
  const visible = filtered.slice(0, limit);
  const bits = [`${meta.count} services`];
  if (meta.exportedAt) bits.push(`exported ${formatDate(meta.exportedAt)}`);
  if (meta.source) bits.push(meta.source);

  async function upload(file: File) {
    setUploading(true);
    setError(null);
    setStatus("Reading…");
    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/pricebook/import", { method: "POST", body });
      if (response.status === 401) {
        window.location.href = "/login?error=session";
        return;
      }
      if (!response.ok || !response.body) {
        const data = (await response.json().catch(() => null)) as { error?: string; message?: string } | null;
        setError(data?.error || data?.message || "The upload didn't work. Try the file again.");
        setStatus(null);
        return;
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as { message?: string; error?: string; done?: boolean };
          if (event.error) setError(event.error);
          if (event.message) setStatus(event.message);
          if (event.done) await onReload();
        }
      }
    } catch {
      setError("The upload didn't work. Try the file again.");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="sheet">
      <div className="page-head">
        <div>
          <h2>Price book</h2>
          <p className="subline">{items.length ? bits.join(" · ") : "No services yet."}</p>
        </div>
      </div>
      <div className="tools">
        <input
          className="search"
          placeholder="Search code, service or category"
          aria-label="Search code, service or category"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select className="select" aria-label="Category" value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="all">All categories</option>
          {categories.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        {canUploadPricebook(role) && (
          <>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.xlsm,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void upload(file);
              }}
            />
            <button type="button" className="btn btn-primary" disabled={uploading} onClick={() => inputRef.current?.click()}>
              Upload new price book
            </button>
          </>
        )}
      </div>
      {(status || error) && (
        <p className="status-line" aria-live="polite" style={{ color: error ? "var(--danger)" : undefined }}>
          {error || status}
        </p>
      )}
      <p className="note">Standard ServiceTitan price book prices. The final price comes from the technician&apos;s estimate on site.</p>
      {items.length === 0 && <p className="muted">No services yet. An owner can upload a ServiceTitan price book (.xlsx or .csv).</p>}
      {items.length > 0 && filtered.length === 0 && <p className="muted">No services match that search.</p>}
      {visible.length > 0 && (
        <div className="table-scroll">
          <div className="pb-head">
            <span>Code</span>
            <span>Service</span>
            <span className="pb-price">Price</span>
            <span className="pb-member">Member</span>
          </div>
          {visible.map((item) => {
            const expanded = Boolean(open[item.sortKey]);
            return (
              <div key={`${item.sortKey}-${item.code}`}>
                <button
                  type="button"
                  className="pb-row"
                  aria-expanded={expanded}
                  onClick={() => setOpen((current) => ({ ...current, [item.sortKey]: !current[item.sortKey] }))}
                >
                  <span className="mono pb-code">{item.code}</span>
                  <span className="pb-service">
                    <span>{item.name}</span>
                    <span className="pb-cat">{item.category}</span>
                  </span>
                  <span className="pb-price">
                    <span className="money-label">Price</span>
                    {formatMoney(item.price)}
                  </span>
                  <span className="pb-member">
                    <span className="money-label">Member</span>
                    <span>{item.memberPrice == null ? "—" : formatMoney(item.memberPrice)}</span>
                    {item.checkMember && <span className="pill">Check member</span>}
                  </span>
                </button>
                {expanded && (
                  <div className="detail">
                    <p>{item.description || "No description on this service."}</p>
                    {item.warranty && (
                      <p>
                        <strong>Warranty. </strong>
                        {item.warranty}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {filtered.length > 0 && (
        <p className="more">
          <span>
            Showing {visible.length} of {filtered.length}.
          </span>
          {visible.length < filtered.length && (
            <button type="button" className="btn btn-secondary" onClick={() => setLimit((current) => current + 100)}>
              Show more
            </button>
          )}
        </p>
      )}
      {meta.discounts.length > 0 && (
        <section>
          <h3 className="section-title">Discounts</h3>
          <div className="discounts">
            {meta.discounts.map((discount) => (
              <span key={`${discount.code}-${discount.pct}-${discount.amt}`} className="discount" title={discount.description}>
                {discountChip(discount)}
              </span>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
