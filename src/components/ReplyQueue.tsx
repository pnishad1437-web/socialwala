"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  ExternalLink,
  Link2Off,
  Loader2,
  MessageSquarePlus,
  RefreshCw,
  Scissors,
  SkipForward,
  Sparkles,
  Trash2,
} from "lucide-react";
import { auditCopy } from "@/lib/humanizer";
import type {
  ReplyPlatform,
  ReplyQueueItem,
  ReplyTone,
  ReplyTweakMode,
} from "@/lib/types";

const PLATFORM_META: Record<ReplyPlatform, { label: string; short: string; badge: string }> = {
  li_devengers: {
    label: "Devengers Page",
    short: "LI Page",
    badge: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
  },
  li_personal: {
    label: "Personal LI",
    short: "Personal",
    badge: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  },
  x: {
    label: "X (Twitter)",
    short: "X",
    badge: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  },
};

const TONE_ORDER: { tone: ReplyTone; keyHint: string; label: string; desc: string }[] = [
  { tone: "helpful", keyHint: "1", label: "Helpful", desc: "Sharp, practical fix" },
  { tone: "witty", keyHint: "2", label: "Witty", desc: "Relatable & concise" },
  { tone: "resource", keyHint: "3", label: "Resource", desc: "Verified link drop" },
];

function isSafeExternalUrl(raw?: string): raw is string {
  if (!raw) return false;
  return /^https?:\/\//i.test(raw.trim());
}

export default function ReplyQueue({ onNotify }: { onNotify: (msg: string) => void }) {
  const [items, setItems] = useState<ReplyQueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [tweaking, setTweaking] = useState<ReplyTweakMode | null>(null);
  const [copiedState, setCopiedState] = useState<{ id: string; tone: ReplyTone } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [composerOpenMobile, setComposerOpenMobile] = useState(false);

  // Composer state
  const [platform, setPlatform] = useState<ReplyPlatform>("li_devengers");
  const [rawText, setRawText] = useState("");
  const [authorName, setAuthorName] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [showMeta, setShowMeta] = useState(false);

  const loadQueue = useCallback(async () => {
    try {
      const res = await fetch("/api/replies");
      if (!res.ok) throw new Error("Failed");
      const data = (await res.json()) as { items: ReplyQueueItem[] };
      const list = Array.isArray(data.items) ? data.items : [];
      setItems(list);
      setSelectedId((prev) => {
        if (prev && list.some((i) => i.id === prev)) return prev;
        const firstPending = list.find((i) => i.status === "queued" || i.status === "copied");
        return firstPending?.id ?? list[0]?.id ?? null;
      });
    } catch {
      onNotify("Could not load reply queue");
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const activeIndex = useMemo(() => {
    if (!items.length) return -1;
    const idx = items.findIndex((i) => i.id === selectedId);
    return idx >= 0 ? idx : 0;
  }, [items, selectedId]);

  const activeItem = activeIndex >= 0 ? items[activeIndex] : null;
  const clearedCount = useMemo(
    () => items.filter((i) => i.status === "done" || i.status === "skipped").length,
    [items]
  );
  const progressPct = items.length > 0 ? Math.round((clearedCount / items.length) * 100) : 0;

  const goNext = useCallback(() => {
    if (!items.length) return;
    // Prefer the next queued/copied item after current index before wrapping
    for (let offset = 1; offset <= items.length; offset++) {
      const candidate = items[(activeIndex + offset) % items.length];
      if (candidate.status === "queued" || candidate.status === "copied") {
        setSelectedId(candidate.id);
        return;
      }
    }
    setSelectedId(items[(activeIndex + 1) % items.length].id);
  }, [items, activeIndex]);

  const handlePasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        onNotify("Clipboard is empty");
        return;
      }
      setRawText(text);
      onNotify("Pasted mention — ready to draft 3 replies");
    } catch {
      onNotify("Clipboard permission blocked. Paste manually in the box.");
    }
  };

  const handleAddMention = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!rawText.trim()) {
      onNotify("Paste a mention or comment first");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/replies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawText,
          platform,
          authorName: authorName.trim() || undefined,
          sourceUrl: sourceUrl.trim() || undefined,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      const data = (await res.json()) as {
        added: number;
        skippedDuplicates: number;
        items: ReplyQueueItem[];
      };

      if (data.items.length > 0) {
        setItems((prev) => [...data.items, ...prev]);
        setSelectedId(data.items[0].id);
      }
      setRawText("");
      setAuthorName("");
      setSourceUrl("");
      setComposerOpenMobile(false);

      if (data.skippedDuplicates > 0) {
        onNotify(`Added ${data.added} (${data.skippedDuplicates} duplicate skipped)`);
      } else {
        onNotify(`Added ${data.added} mention${data.added === 1 ? "" : "s"} with 3 drafts each`);
      }
    } catch {
      onNotify("Failed to generate reply drafts");
    } finally {
      setSubmitting(false);
    }
  };

  const patchItem = useCallback(
    async (
      id: string,
      payload: { status?: ReplyQueueItem["status"]; pickedTone?: ReplyTone; tweak?: ReplyTweakMode }
    ) => {
      const res = await fetch(`/api/replies/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("Patch failed");
      const updated = (await res.json()) as ReplyQueueItem;
      setItems((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      return updated;
    },
    []
  );

  const handleCopyDraft = useCallback(
    async (item: ReplyQueueItem, tone: ReplyTone) => {
      const text = item.drafts[tone];
      try {
        await navigator.clipboard.writeText(text);
        setCopiedState({ id: item.id, tone });
        setTimeout(() => {
          setCopiedState((prev) =>
            prev && prev.id === item.id && prev.tone === tone ? null : prev
          );
        }, 1600);
        onNotify(`Copied ${tone} reply`);
        try {
          await patchItem(item.id, { pickedTone: tone, status: "copied" });
        } catch {
          // non-blocking
        }
      } catch {
        onNotify("Clipboard copy blocked — please copy the reply text manually.");
      }
    },
    [onNotify, patchItem]
  );

  const handleTweak = async (item: ReplyQueueItem, tweak: ReplyTweakMode) => {
    setTweaking(tweak);
    try {
      await patchItem(item.id, { tweak });
      onNotify(
        tweak === "regen"
          ? "Regenerated fresh drafts"
          : `Applied "${tweak.replace("_", " ")}" tweak`
      );
    } catch {
      onNotify("Could not tweak drafts");
    } finally {
      setTweaking(null);
    }
  };

  const handleMarkStatus = useCallback(
    async (item: ReplyQueueItem, status: ReplyQueueItem["status"]) => {
      try {
        await patchItem(item.id, { status });
        onNotify(status === "done" ? "Marked done" : "Skipped");
        goNext();
      } catch {
        onNotify("Could not update status");
      }
    },
    [goNext, onNotify, patchItem]
  );

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/replies/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed");
      setItems((prev) => {
        const next = prev.filter((item) => item.id !== id);
        if (selectedId === id) {
          setSelectedId(next[0]?.id ?? null);
        }
        return next;
      });
      onNotify("Removed from reply queue");
    } catch {
      onNotify("Could not delete item");
    }
  };

  // Desktop keyboard shortcuts: 1/2/3 copy archetype, Enter next, S skip
  useEffect(() => {
    if (!activeItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
        return;
      }

      if (e.key === "1") {
        e.preventDefault();
        handleCopyDraft(activeItem, "helpful");
      } else if (e.key === "2") {
        e.preventDefault();
        handleCopyDraft(activeItem, "witty");
      } else if (e.key === "3") {
        e.preventDefault();
        handleCopyDraft(activeItem, "resource");
      } else if (e.key === "Enter") {
        e.preventDefault();
        goNext();
      } else if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleMarkStatus(activeItem, "skipped");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeItem, goNext, handleCopyDraft, handleMarkStatus]);

  const showComposerForm = items.length === 0 || composerOpenMobile;

  return (
    <div className="space-y-4">
      {/* Mobile collapsed toggle when queue already has items */}
      {items.length > 0 && (
        <div className="flex items-center justify-between md:hidden">
          <p className="text-xs font-medium text-slate-300">
            Active Reply ({clearedCount}/{items.length} cleared)
          </p>
          <button
            type="button"
            onClick={() => setComposerOpenMobile((v) => !v)}
            className="inline-flex items-center gap-1 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-300"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            {composerOpenMobile ? "Hide" : "+ Paste"}
          </button>
        </div>
      )}

      {/* Input Composer */}
      <form
        onSubmit={handleAddMention}
        className={`${showComposerForm ? "block" : "hidden md:block"} rounded-2xl border border-[#1f2a40] bg-[#111827] p-4 space-y-3`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white flex items-center gap-1.5">
              <MessageSquarePlus className="h-4 w-4 text-cyan-300" />
              Safe 1-Tap Smart Reply Queue
            </h2>
            <p className="text-[11px] text-slate-400">
              Paste a LinkedIn/X mention (or batch multiple separated by{" "}
              <code className="rounded bg-slate-800 px-1 text-slate-300">---</code>). Zero auto-posting.
            </p>
          </div>
          <button
            type="button"
            onClick={handlePasteFromClipboard}
            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20 transition"
          >
            <ClipboardPaste className="h-3.5 w-3.5" />
            Paste Mention
          </button>
        </div>

        {/* Platform selector */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(["li_devengers", "li_personal", "x"] as ReplyPlatform[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPlatform(p)}
              className={`min-h-[40px] rounded-lg border px-3 py-2 text-xs font-medium transition ${
                platform === p
                  ? PLATFORM_META[p].badge
                  : "border-[#243047] bg-[#0b0f19] text-slate-400 hover:text-slate-200"
              }`}
            >
              {PLATFORM_META[p].label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowMeta((v) => !v)}
            className="ml-auto text-[11px] text-slate-400 hover:text-slate-200"
          >
            {showMeta ? "Hide author/URL" : "+ Author / URL"}
          </button>
        </div>

        {showMeta && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={authorName}
              onChange={(e) => setAuthorName(e.target.value)}
              placeholder="Author name (optional)"
              className="rounded-xl border border-[#243047] bg-[#0b0f19] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500/50 focus:outline-none"
            />
            <input
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://linkedin.com/... or https://x.com/..."
              className="rounded-xl border border-[#243047] bg-[#0b0f19] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500/50 focus:outline-none"
            />
          </div>
        )}

        <textarea
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          rows={3}
          placeholder="Paste the comment/post here... UI noise like 'Like · Reply · 2h' is cleaned automatically."
          className="w-full rounded-xl border border-[#243047] bg-[#0b0f19] p-3 text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-indigo-500/50 focus:outline-none"
        />

        <div className="flex items-center justify-between gap-2">
          <span className="hidden sm:block text-[10px] text-slate-500">
            Shortcuts: <kbd className="rounded bg-slate-800 px-1">1</kbd>/<kbd className="rounded bg-slate-800 px-1">2</kbd>/<kbd className="rounded bg-slate-800 px-1">3</kbd> copy ·{" "}
            <kbd className="rounded bg-slate-800 px-1">Enter</kbd> next ·{" "}
            <kbd className="rounded bg-slate-800 px-1">S</kbd> skip
          </span>
          <button
            type="submit"
            disabled={submitting || !rawText.trim()}
            className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 transition"
          >
            {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            {submitting ? "Drafting..." : "Generate 3 Drafts"}
          </button>
        </div>
      </form>

      {/* Queue Focus View */}
      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-[#1f2a40] bg-[#111827] py-12 text-xs text-slate-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-400" />
          Loading reply queue...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#2a3856] bg-[#111827]/70 p-8 text-center">
          <p className="text-sm font-medium text-slate-200">Reply queue is empty</p>
          <p className="mt-1 text-xs text-slate-400">
            Tap <strong>Paste Mention</strong> above to turn any comment or post into 3 humanized 1-tap replies.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Progress Bar + Jump Pills */}
          <div className="rounded-2xl border border-[#1f2a40] bg-[#111827] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-200">
                {clearedCount} / {items.length} cleared
              </span>
              <span className="text-[11px] text-slate-400">{progressPct}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
              {items.map((item, idx) => {
                const isSelected = activeItem?.id === item.id;
                const isDone = item.status === "done";
                const isSkipped = item.status === "skipped";
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                      isSelected
                        ? "border-indigo-400 bg-indigo-500/20 text-white"
                        : isDone
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                        : isSkipped
                        ? "border-slate-700 bg-slate-800/60 text-slate-500"
                        : "border-[#243047] bg-[#0b0f19] text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    #{idx + 1} · {PLATFORM_META[item.platform].short}
                    {isDone ? " ✓" : isSkipped ? " –" : ""}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Card */}
          {activeItem && (
            <article className="rounded-2xl border border-[#1f2a40] bg-[#111827] p-4 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${PLATFORM_META[activeItem.platform].badge}`}
                    >
                      {PLATFORM_META[activeItem.platform].label}
                    </span>
                    <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-300">
                      {activeItem.status}
                    </span>
                    <span className="rounded-md bg-indigo-500/10 px-1.5 py-0.5 text-[10px] text-indigo-300">
                      {activeItem.engine === "gemini" ? "Gemini" : "Draft"}
                    </span>
                    {activeItem.authorName && (
                      <span className="text-[11px] text-slate-400">by {activeItem.authorName}</span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {isSafeExternalUrl(activeItem.sourceUrl) && (
                    <a
                      href={activeItem.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1.5 text-[11px] font-medium text-cyan-300 hover:bg-cyan-500/20"
                    >
                      Open {activeItem.platform === "x" ? "X" : "LinkedIn"}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(activeItem.id)}
                    aria-label="Delete mention"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/10 hover:text-rose-300 transition"
                    title="Delete mention"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Cleaned Mention */}
              <div className="rounded-xl border border-[#1a2234] bg-[#0b0f19] p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                  Mention
                </p>
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-200">
                  {activeItem.rawText}
                </p>
              </div>

              {/* 1-Tap Micro-Tweak Chips */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-medium uppercase tracking-wide text-slate-500 mr-1">
                  Tweak:
                </span>
                {(
                  [
                    ["shorter", "Shorter", Scissors],
                    ["no_link", "No link", Link2Off],
                    ["add_question", "Add question", MessageSquarePlus],
                    ["regen", "Regen", RefreshCw],
                  ] as const
                ).map(([mode, label, Icon]) => (
                  <button
                    key={mode}
                    type="button"
                    disabled={tweaking !== null}
                    onClick={() => handleTweak(activeItem, mode)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[#2a3856] bg-[#161e30] px-3 py-1.5 text-[11px] text-slate-200 hover:border-indigo-400/50 hover:bg-[#1e2940] disabled:opacity-50 transition"
                  >
                    {tweaking === mode ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Icon className="h-3 w-3 text-indigo-300" />
                    )}
                    {label}
                  </button>
                ))}
              </div>

              {/* 3 Stacked Draft Cards */}
              <div className="space-y-2.5">
                {TONE_ORDER.map(({ tone, keyHint, label, desc }) => {
                  const text = activeItem.drafts[tone];
                  const isRecommended = activeItem.recommendedTone === tone;
                  const audit = auditCopy(text);
                  const isCopied =
                    copiedState?.id === activeItem.id && copiedState.tone === tone;
                  return (
                    <div
                      key={tone}
                      className={`rounded-xl border p-3.5 space-y-2 transition ${
                        isRecommended
                          ? "border-indigo-500/50 bg-indigo-500/5"
                          : "border-[#1f2a40] bg-[#0e1422]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono text-slate-300">
                            {keyHint}
                          </kbd>
                          <span className="text-xs font-semibold text-white">{label}</span>
                          <span className="text-[11px] text-slate-500">{desc}</span>
                          {isRecommended && (
                            <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-[10px] font-medium text-indigo-300">
                              Best match
                            </span>
                          )}
                          <span
                            title={
                              audit.clean
                                ? "Humanized — no banned AI phrases"
                                : `Flagged: ${audit.flagged.join(", ")}`
                            }
                            className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${
                              audit.clean
                                ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                                : "border-amber-500/30 bg-amber-500/10 text-amber-300"
                            }`}
                          >
                            {audit.clean ? (
                              <CheckCircle2 className="h-2.5 w-2.5" />
                            ) : (
                              <AlertTriangle className="h-2.5 w-2.5" />
                            )}
                            {audit.clean ? "Human" : `${audit.flagged.length} flag`}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyDraft(activeItem, tone)}
                          className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                            isCopied
                              ? "bg-emerald-600 text-white"
                              : "bg-indigo-600 text-white hover:bg-indigo-500"
                          }`}
                        >
                          {isCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          {isCopied ? "Copied" : "Copy"}
                        </button>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-200">{text}</p>
                    </div>
                  );
                })}
              </div>

              {/* Bottom Thumb-Zone Actions */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleMarkStatus(activeItem, "done")}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 transition"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Mark Done &amp; Next
                </button>
                <button
                  type="button"
                  onClick={() => handleMarkStatus(activeItem, "skipped")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#2a3856] bg-[#161e30] px-4 py-2.5 text-xs font-medium text-slate-300 hover:bg-[#1e2940] transition"
                >
                  <SkipForward className="h-4 w-4" />
                  Skip
                </button>
              </div>
            </article>
          )}
        </div>
      )}
    </div>
  );
}
