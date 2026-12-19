"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  Plus,
  Search,
  SearchX,
  Terminal,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type ScriptRow = {
  id: string;
  title: string;
  game_name: string;
  roblox_place_id: number | null;
  loadstring_code: string;
  is_keyless: boolean;
  status: "working" | "patched";
  verified_at: string;
  views: number;
};

type Toast = { id: number; message: string; tone: "success" | "error" };

const GAME_FILTERS = ["All", "Blox Fruits", "Fisch", "Rivals", "Universal"] as const;
type GameFilter = (typeof GAME_FILTERS)[number];

function timeAgo(iso: string): string {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (seconds < 60) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 30) return `${days}d ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

function formatViews(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(n);
}

async function writeToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(area);
      return ok;
    } catch {
      return false;
    }
  }
}

function Badge({
  tone,
  children,
}: {
  tone: "emerald" | "amber" | "rose";
  children: React.ReactNode;
}) {
  const styles = {
    emerald: "border-emerald-500/30 bg-emerald-500/10 text-emerald-500",
    amber: "border-amber-500/30 bg-amber-500/10 text-amber-500",
    rose: "border-rose-500/30 bg-rose-500/10 text-rose-500",
  }[tone];
  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[11px] font-medium leading-none tracking-wide ${styles}`}
    >
      {children}
    </span>
  );
}

function ScriptCard({
  script,
  copied,
  onCopy,
}: {
  script: ScriptRow;
  copied: boolean;
  onCopy: (script: ScriptRow) => void;
}) {
  const patched = script.status === "patched";
  return (
    <article className="flex flex-col rounded-lg border border-line bg-card p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <span className="truncate rounded bg-line/60 px-2 py-0.5 text-xs text-zinc-300">
          {script.game_name}
        </span>
        <div className="flex shrink-0 items-center gap-1.5">
          {patched ? (
            <Badge tone="rose">PATCHED</Badge>
          ) : (
            <Badge tone="emerald">WORKING</Badge>
          )}
          {script.is_keyless ? (
            <Badge tone="emerald">KEYLESS</Badge>
          ) : (
            <Badge tone="amber">KEY SYSTEM</Badge>
          )}
        </div>
      </div>

      <h2 className="mb-2 text-[15px] font-semibold leading-snug text-zinc-100">
        {script.title}
      </h2>

      <pre
        className="mb-4 line-clamp-2 min-h-[2.75rem] whitespace-pre-wrap break-all rounded border border-line bg-obsidian px-3 py-2 font-mono text-xs leading-5 text-zinc-400"
        aria-label="Loadstring preview"
      >
        {script.loadstring_code}
      </pre>

      <div className="mt-auto flex items-center justify-between text-xs text-zinc-500">
        <span title={new Date(script.verified_at).toLocaleString()}>
          Verified {timeAgo(script.verified_at)}
        </span>
        <span className="inline-flex items-center gap-1" title="Copies">
          <Eye className="h-3.5 w-3.5" aria-hidden />
          {formatViews(script.views)}
        </span>
      </div>

      <button
        type="button"
        onClick={() => onCopy(script)}
        className={`mt-3 inline-flex h-9 w-full items-center justify-center gap-2 rounded-md border font-mono text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 ${
          copied
            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-500"
            : "border-line bg-obsidian text-zinc-200 hover:border-zinc-600 hover:bg-zinc-900"
        }`}
      >
        {copied ? (
          <>
            <Check className="h-4 w-4" aria-hidden /> Copied
          </>
        ) : (
          <>
            <Copy className="h-4 w-4" aria-hidden /> Copy Loadstring
          </>
        )}
      </button>
      {patched && (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-rose-500/90">
          <AlertTriangle className="h-3 w-3" aria-hidden /> Reported patched. May no longer run.
        </p>
      )}
    </article>
  );
}

function SkeletonCard() {
  return (
    <div className="h-[232px] animate-pulse rounded-lg border border-line bg-card" aria-hidden />
  );
}

export default function HomePage() {
  const supabase = useMemo(() => createClient(), []);

  const [scripts, setScripts] = useState<ScriptRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [game, setGame] = useState<GameFilter>("All");
  const [query, setQuery] = useState("");
  const [keylessOnly, setKeylessOnly] = useState(false);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string, tone: Toast["tone"]) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), message, tone });
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const loadScripts = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const { data, error } = await supabase
      .from("scripts")
      .select(
        "id, title, game_name, roblox_place_id, loadstring_code, is_keyless, status, verified_at, views",
      )
      .eq("is_approved", true)
      .order("views", { ascending: false })
      .limit(300);

    if (error) {
      setLoadError(error.message);
    } else {
      setScripts((data ?? []) as ScriptRow[]);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    loadScripts();
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    };
  }, [loadScripts]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scripts.filter((s) => {
      if (game !== "All" && s.game_name.toLowerCase() !== game.toLowerCase()) return false;
      if (keylessOnly && !s.is_keyless) return false;
      if (q && !`${s.title} ${s.game_name}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [scripts, game, query, keylessOnly]);

  const handleCopy = useCallback(
    async (script: ScriptRow) => {
      const ok = await writeToClipboard(script.loadstring_code);
      if (!ok) {
        showToast("Couldn't access the clipboard. Select the code and copy it manually.", "error");
        return;
      }

      setCopiedId(script.id);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopiedId(null), 2000);
      showToast(`Copied "${script.title}" to clipboard`, "success");

      // Count the copy. Fire-and-forget: a failed counter must not break copying.
      const { error } = await supabase.rpc("increment_script_views", {
        p_script_id: script.id,
      });
      if (!error) {
        setScripts((prev) =>
          prev.map((s) => (s.id === script.id ? { ...s, views: s.views + 1 } : s)),
        );
      }
    },
    [supabase, showToast],
  );

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-line bg-obsidian/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2 font-mono text-sm font-semibold text-zinc-100">
            <Terminal className="h-4 w-4 text-emerald-500" aria-hidden />
            luahub
          </Link>
          <Link
            href="/submit"
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-emerald-500 px-3.5 text-sm font-semibold text-obsidian transition-colors hover:bg-emerald-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
          >
            <Plus className="h-4 w-4" aria-hidden />
            Submit Script
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8">
        <div className="mb-8 max-w-xl">
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">
            Keyless Roblox scripts that run
          </h1>
          <p className="mt-2 text-sm leading-6 text-zinc-400">
            Every script is reviewed before it is listed and carries a last-verified date, so you
            can tell what still works after an update.
          </p>
        </div>

        <div className="mb-6 flex flex-col gap-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
                aria-hidden
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by script or game"
                aria-label="Search scripts"
                className="h-10 w-full rounded-md border border-line bg-card pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>

            <div className="flex items-center gap-3 rounded-md border border-line bg-card px-3 py-2">
              <span id="keyless-label" className="text-sm text-zinc-300">
                Keyless only
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={keylessOnly}
                aria-labelledby="keyless-label"
                onClick={() => setKeylessOnly((v) => !v)}
                className={`relative h-5 w-9 shrink-0 rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 ${
                  keylessOnly ? "bg-emerald-500" : "bg-zinc-700"
                }`}
              >
                <span
                  className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                    keylessOnly ? "translate-x-4" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by game">
            {GAME_FILTERS.map((g) => {
              const active = g === game;
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGame(g)}
                  aria-pressed={active}
                  className={`h-8 rounded-full border px-3.5 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 ${
                    active
                      ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-500"
                      : "border-line bg-card text-zinc-400 hover:border-zinc-600 hover:text-zinc-200"
                  }`}
                >
                  {g}
                </button>
              );
            })}
          </div>
        </div>

        {!loading && !loadError && (
          <p className="mb-3 font-mono text-xs text-zinc-500" aria-live="polite">
            {filtered.length} {filtered.length === 1 ? "script" : "scripts"}
          </p>
        )}

        {loadError ? (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-6 text-sm">
            <p className="font-medium text-rose-500">Couldn't load scripts</p>
            <p className="mt-1 text-zinc-400">{loadError}</p>
            <button
              type="button"
              onClick={loadScripts}
              className="mt-4 h-9 rounded-md border border-line bg-card px-3 text-zinc-200 hover:border-zinc-600"
            >
              Try again
            </button>
          </div>
        ) : loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center rounded-lg border border-dashed border-line px-6 py-16 text-center">
            <SearchX className="mb-3 h-6 w-6 text-zinc-500" aria-hidden />
            <p className="text-sm font-medium text-zinc-200">
              {scripts.length === 0 ? "No scripts listed yet" : "No scripts match these filters"}
            </p>
            <p className="mt-1 max-w-sm text-sm text-zinc-500">
              {scripts.length === 0
                ? "Approved scripts will show up here. Be the first to submit one."
                : "Try a different game, clear the search, or turn off Keyless only."}
            </p>
            {scripts.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setGame("All");
                  setQuery("");
                  setKeylessOnly(false);
                }}
                className="mt-4 h-9 rounded-md border border-line bg-card px-3 text-sm text-zinc-200 hover:border-zinc-600"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filtered.map((s) => (
              <ScriptCard key={s.id} script={s} copied={copiedId === s.id} onCopy={handleCopy} />
            ))}
          </div>
        )}
      </main>

      <div
        className="pointer-events-none fixed inset-x-0 bottom-6 z-30 flex justify-center px-4"
        role="status"
        aria-live="polite"
      >
        {toast && (
          <div
            key={toast.id}
            className={`pointer-events-auto flex max-w-sm items-center gap-2 rounded-md border bg-card px-4 py-2.5 text-sm shadow-lg ${
              toast.tone === "success"
                ? "border-emerald-500/40 text-zinc-100"
                : "border-rose-500/40 text-zinc-100"
            }`}
          >
            {toast.tone === "success" ? (
              <Check className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-500" aria-hidden />
            )}
            <span className="truncate">{toast.message}</span>
          </div>
        )}
      </div>
    </div>
  );
}
