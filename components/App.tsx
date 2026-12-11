"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { createSupabaseBrowser } from "@/lib/supabase/browser";
import { roleLabel } from "@/lib/roles";
import type { Article, Gap, Pricebook, SessionUser } from "@/lib/types";
import { AmpereMark } from "./Brand";
import { AskPanel } from "./AskPanel";
import { Bolt, Book, Tag } from "./Icons";
import { KnowledgePanel } from "./KnowledgePanel";
import { PricePanel } from "./PricePanel";

type Tab = "ask" | "kb" | "pb";

type DataState =
  | { status: "loading" | "slow" | "error" }
  | { status: "ready"; articles: Article[]; gaps: Gap[] | null; pricebook: Pricebook };

export function App({ user, canSetPassword = false }: { user: SessionUser; canSetPassword?: boolean }) {
  const [tab, selectTab] = useTab();
  const { state, reload } = useData();
  const ready = state.status === "ready" ? state : null;

  async function signOut() {
    await fetch("/api/signout", { method: "POST" });
    window.location.href = "/login";
  }

  return (
    <div className="app">
      <header className="band">
        <div className="wrap band-top">
          <div className="brand">
            <AmpereMark />
            <span>
              <h1 className="brand-title">Team Assistant</h1>
              <span className="brand-sub">Internal · Company knowledge base</span>
            </span>
          </div>
          <div className="who">
            <span className="who-name">{user.name}</span>
            <span className="who-role">{roleLabel(user.role)}</span>
            {canSetPassword && (
              <a className="btn-ghost" href="/account">
                Set password
              </a>
            )}
            <button type="button" className="btn-ghost" onClick={() => void signOut()}>
              Sign out
            </button>
          </div>
        </div>
        <div className="wrap">
          <nav className="tabs" role="tablist" aria-label="Sections">
            <TabButton id="ask" current={tab} onSelect={selectTab} icon={<Bolt className="tab-icon" />}>
              Ask
            </TabButton>
            <TabButton id="kb" current={tab} onSelect={selectTab} icon={<Book className="tab-icon" />} count={ready?.articles.length}>
              Knowledge base
            </TabButton>
            <TabButton
              id="pb"
              current={tab}
              onSelect={selectTab}
              icon={<Tag className="tab-icon" />}
              count={ready ? ready.pricebook.meta.count || ready.pricebook.items.length : undefined}
            >
              Price book
            </TabButton>
          </nav>
        </div>
      </header>
      <main className={tab === "ask" ? "main main-ask" : "main"}>
        {state.status === "loading" && (
          <div className="sheet stack" aria-hidden="true">
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
          </div>
        )}
        {(state.status === "slow" || state.status === "error") && (
          <div className="connect">
            <p>Still connecting to the knowledge base…</p>
            <button type="button" className="btn btn-primary" onClick={() => void reload(false)}>
              Try again
            </button>
          </div>
        )}
        {ready && (
          <>
            <div className="ask-holder" hidden={tab !== "ask"}>
              <AskPanel />
            </div>
            <div hidden={tab !== "kb"}>
              <KnowledgePanel role={user.role} articles={ready.articles} gaps={ready.gaps} onReload={() => reload(true)} />
            </div>
            <div hidden={tab !== "pb"}>
              <PricePanel role={user.role} pricebook={ready.pricebook} onReload={() => reload(true)} />
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function TabButton({
  id,
  current,
  onSelect,
  icon,
  count,
  children,
}: {
  id: Tab;
  current: Tab;
  onSelect: (tab: Tab) => void;
  icon: ReactNode;
  count?: number;
  children: ReactNode;
}) {
  return (
    <button type="button" role="tab" aria-selected={current === id} className={current === id ? "tab active" : "tab"} onClick={() => onSelect(id)}>
      {icon}
      {children}
      {count != null && <span className="tab-count">{count}</span>}
    </button>
  );
}

function useTab(): [Tab, (tab: Tab) => void] {
  const [tab, setTab] = useState<Tab>("ask");
  useEffect(() => {
    const apply = () => {
      const hash = window.location.hash;
      setTab(hash === "#kb" ? "kb" : hash === "#pb" ? "pb" : "ask");
    };
    apply();
    window.addEventListener("hashchange", apply);
    return () => window.removeEventListener("hashchange", apply);
  }, []);
  return [
    tab,
    (next) => {
      setTab(next);
      const hash = next === "kb" ? "#kb" : next === "pb" ? "#pb" : "#ask";
      window.history.replaceState(null, "", hash);
    },
  ];
}

function useData() {
  const [state, setState] = useState<DataState>({ status: "loading" });
  const [nonce, setNonce] = useState(0);

  const reload = useCallback(async (quiet: boolean) => {
    try {
      const response = await fetch("/api/data", { cache: "no-store" });
      if (response.status === 401) {
        window.location.href = "/login?error=session";
        return;
      }
      if (!response.ok) throw new Error("load");
      const data = (await response.json()) as { articles: Article[]; gaps: Gap[] | null; pricebook: Pricebook };
      setState({ status: "ready", articles: data.articles, gaps: data.gaps, pricebook: data.pricebook });
    } catch {
      if (!quiet) setState({ status: "error" });
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setState((current) => (current.status === "ready" ? current : { status: "loading" }));
    const timer = window.setTimeout(() => {
      if (!cancelled) setState((current) => (current.status === "loading" ? { status: "slow" } : current));
    }, 12000);
    void reload(false).finally(() => window.clearTimeout(timer));
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [reload, nonce]);

  useEffect(() => {
    if (state.status !== "ready") return;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) {
      const id = window.setInterval(() => void reload(true), 8000);
      return () => window.clearInterval(id);
    }
    const supabase = createSupabaseBrowser();
    let timer = 0;
    const refresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void reload(true), 250);
    };
    const channel = supabase
      .channel("team-assistant")
      .on("postgres_changes", { event: "*", schema: "public", table: "kb_articles" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "gaps" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "pricebook_items" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "pricebook_meta" }, refresh)
      .subscribe();
    return () => {
      window.clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [state.status, reload]);

  return {
    state,
    reload: async (quiet: boolean) => {
      if (!quiet) setNonce((value) => value + 1);
      else await reload(true);
    },
  };
}
