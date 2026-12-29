"use client";

import { useState } from "react";
import {
  ArrowRight,
  Bell,
  BellRing,
  Check,
  ChevronDown,
  ChevronUp,
  Flame,
  MessageCircle,
  RotateCcw,
  Share2,
  Sparkles,
} from "lucide-react";
import type { ChannelId, ChannelPostItem, DailyBatch } from "@/lib/types";

export interface DailyQuestBoardProps {
  batch: DailyBatch;
  dayNumber: number;
  onMarkDone: (itemId: string) => void;
  onCopyAndOpen: (
    channel: ChannelId,
    content: string,
    links: ChannelPostItem["links"]
  ) => void;
  onEnableNotifications: () => void;
  notificationsEnabled: boolean;
  showFullDetails: boolean;
  onToggleFullDetails: () => void;
}

interface QuestDef {
  channel: ChannelId;
  title: string;
  timeIst: string;
  subtext: string;
  accentBg: string;
  accentText: string;
  accentBorder: string;
  icon: "linkedin" | "whatsapp" | "x";
}

const MANUAL_QUESTS: QuestDef[] = [
  {
    channel: "linkedin_devengers",
    title: "LinkedIn · Devengers",
    timeIst: "8:30 AM IST",
    subtext: "Copy text & open Page (attach PDF)",
    accentBg: "bg-[#1CB0F6]",
    accentText: "text-white",
    accentBorder: "border-[#1899D6]",
    icon: "linkedin",
  },
  {
    channel: "linkedin_webhurry",
    title: "LinkedIn · Webhurry",
    timeIst: "9:00 AM IST",
    subtext: "Copy text & open Page (attach PDF)",
    accentBg: "bg-[#6366F1]",
    accentText: "text-white",
    accentBorder: "border-[#4F46E5]",
    icon: "linkedin",
  },
  {
    channel: "whatsapp_devengers",
    title: "WhatsApp Channel",
    timeIst: "9:00 AM IST",
    subtext: "Text only · Copy & open WhatsApp",
    accentBg: "bg-[#25D366]",
    accentText: "text-white",
    accentBorder: "border-[#1DA851]",
    icon: "whatsapp",
  },
  {
    channel: "x_personal",
    title: "Personal X",
    timeIst: "8:30 PM IST",
    subtext: "Text + links only (no carousel)",
    accentBg: "bg-[#141517]",
    accentText: "text-white",
    accentBorder: "border-[#000000]",
    icon: "x",
  },
];

const AUTOPILOT_PILLS = [
  { label: "YouTube Shorts · 5:30 PM IST" },
  { label: "IG Devengers · 12:30 PM IST" },
  { label: "IG Webhurry · 1:00 PM IST" },
];

export default function DailyQuestBoard({
  batch,
  dayNumber,
  onMarkDone,
  onCopyAndOpen,
  onEnableNotifications,
  notificationsEnabled,
  showFullDetails,
  onToggleFullDetails,
}: DailyQuestBoardProps) {
  const [tappedIds, setTappedIds] = useState<Record<string, boolean>>({});
  const [autopilotOpen, setAutopilotOpen] = useState(true);

  const itemsByChannel = new Map<ChannelId, ChannelPostItem>();
  for (const item of batch.items) {
    itemsByChannel.set(item.channel, item);
  }

  const questStates = MANUAL_QUESTS.map((quest) => {
    const item = itemsByChannel.get(quest.channel);
    const isDone = Boolean(
      item &&
        (item.status === "approved" ||
          item.status === "published" ||
          tappedIds[item.id])
    );
    return { quest, item, isDone };
  });

  const doneCount = questStates.filter((q) => q.isDone).length;
  const totalCount = MANUAL_QUESTS.length;
  const progressPct = Math.round((doneCount / totalCount) * 100);
  const allDone = doneCount === totalCount;

  const handlePrimaryTap = (quest: QuestDef, item: ChannelPostItem | undefined) => {
    if (!item) return;
    setTappedIds((prev) => ({ ...prev, [item.id]: true }));
    onCopyAndOpen(quest.channel, item.content, item.links);
    if (item.status !== "approved" && item.status !== "published") {
      onMarkDone(item.id);
    }
  };

  const handleOpenAgain = (quest: QuestDef, item: ChannelPostItem | undefined) => {
    if (!item) return;
    onCopyAndOpen(quest.channel, item.content, item.links);
  };

  return (
    <div className="w-full overflow-x-hidden space-y-4">
      {/* Top Header Card */}
      <section className="rounded-3xl border-2 border-b-4 border-[#E5E5E5] bg-white p-4 sm:p-5 shadow-sm space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-2xl border-2 border-b-4 border-[#E5A400] bg-[#FFC800] px-3 py-1 text-xs sm:text-sm font-black tracking-tight text-[#4B3200]">
              <Flame className="h-4 w-4 fill-[#FF9600] text-[#FF9600]" />
              Day {dayNumber} Streak
            </span>
            <span className="text-xs sm:text-sm font-extrabold text-[#4B4B4B]">
              {doneCount} of {totalCount} done today
            </span>
          </div>

          <button
            type="button"
            onClick={onEnableNotifications}
            className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-2xl border-2 border-b-4 px-3.5 py-2 text-xs font-extrabold transition-all active:translate-y-[2px] active:border-b-2 ${
              notificationsEnabled
                ? "border-[#46A302] bg-[#58CC02]/15 text-[#3B8800]"
                : "border-[#D4D4D4] bg-white text-[#4B4B4B] hover:bg-[#F7F7F7]"
            }`}
          >
            {notificationsEnabled ? (
              <>
                <BellRing className="h-3.5 w-3.5" />
                Alerts On
              </>
            ) : (
              <>
                <Bell className="h-3.5 w-3.5" />
                Turn on Alerts
              </>
            )}
          </button>
        </div>

        {/* Thick Animated Progress Bar */}
        <div className="relative h-5 w-full overflow-hidden rounded-full bg-[#E5E5E5]">
          <div
            className="h-full rounded-full bg-[#58CC02] transition-all duration-500 ease-out relative"
            style={{ width: `${Math.max(doneCount > 0 ? 8 : 0, progressPct)}%` }}
          >
            <div className="absolute inset-x-2 top-1 h-1.5 rounded-full bg-white/30" />
          </div>
        </div>

        {allDone && (
          <div className="flex items-center gap-2 rounded-2xl border-2 border-[#58CC02]/30 bg-[#58CC02]/10 px-3 py-2 text-xs font-bold text-[#2F6F00]">
            <Sparkles className="h-4 w-4 shrink-0 text-[#58CC02]" />
            All 4 daily quests complete! See you tomorrow.
          </div>
        )}
      </section>

      {/* ONLY 4 Chunky 1-Tap Task Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {questStates.map(({ quest, item, isDone }) => {
          const disabled = !item;
          return (
            <article
              key={quest.channel}
              className={`flex flex-col justify-between gap-3 rounded-3xl border-2 border-b-4 p-4 transition-all ${
                isDone
                  ? "border-[#58CC02]/50 border-b-[#46A302]/60 bg-[#F1FBE8]"
                  : "border-[#E5E5E5] border-b-[#D4D4D4] bg-white"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-b-4 font-black ${
                      isDone
                        ? "border-[#46A302] bg-[#58CC02] text-white"
                        : `${quest.accentBorder} ${quest.accentBg} ${quest.accentText}`
                    }`}
                  >
                    {isDone ? (
                      <Check className="h-5 w-5 stroke-[3]" />
                    ) : quest.icon === "whatsapp" ? (
                      <MessageCircle className="h-5 w-5" />
                    ) : quest.icon === "x" ? (
                      <span className="text-base leading-none">𝕏</span>
                    ) : (
                      <Share2 className="h-5 w-5" />
                    )}
                  </div>

                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-extrabold text-[#141517] leading-snug break-words">
                      {quest.title}
                    </h3>
                    <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wide text-[#777777]">
                      {quest.timeIst}
                    </p>
                    <p className="mt-1 text-xs font-medium text-[#5C5C5C] leading-snug">
                      {quest.subtext}
                    </p>
                  </div>
                </div>

                {isDone && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#58CC02] px-2.5 py-1 text-[10px] font-black tracking-wide text-white shadow-[0_2px_0_#46A302]">
                    <Check className="h-3 w-3 stroke-[3]" />
                    DONE
                  </span>
                )}
              </div>

              {isDone ? (
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-[11px] font-bold text-[#3B8800]">
                    Saved for today
                  </span>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleOpenAgain(quest, item)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold text-[#3B8800] hover:bg-[#58CC02]/15 active:translate-y-[1px] transition disabled:opacity-50"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Open again
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => handlePrimaryTap(quest, item)}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-b-4 border-[#46A302] bg-[#58CC02] px-4 py-2.5 text-sm font-black tracking-wide text-white hover:brightness-105 active:translate-y-[2px] active:border-b-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Do It
                  <ArrowRight className="h-4 w-4 stroke-[3]" />
                </button>
              )}
            </article>
          );
        })}
      </div>

      {/* Daily Timetable Chart (Starts Tomorrow Morning IST) */}
      <section className="rounded-3xl border-2 border-b-4 border-[#E5E5E5] bg-white px-4 py-3">
        <button
          type="button"
          onClick={() => setAutopilotOpen((prev) => !prev)}
          className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left"
        >
          <span className="flex items-center gap-2 min-w-0">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#58CC02] opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#58CC02]" />
            </span>
            <span className="text-xs font-extrabold text-[#4B4B4B] truncate">
              Daily Timetable Chart (Starts Tomorrow 8:00 AM IST)
            </span>
          </span>
          {autopilotOpen ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-[#999999]" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-[#999999]" />
          )}
        </button>

        {autopilotOpen && (
          <div className="mt-2.5 overflow-x-auto rounded-2xl border border-[#EFEFEF]">
            <table className="w-full min-w-[300px] text-left text-[11px]">
              <thead className="bg-[#F7F7F7] text-[#5C5C5C]">
                <tr>
                  <th className="px-2.5 py-2 font-extrabold">Time (IST)</th>
                  <th className="px-2.5 py-2 font-extrabold">Platform</th>
                  <th className="px-2.5 py-2 font-extrabold">Upload</th>
                  <th className="px-2.5 py-2 font-extrabold text-right">Mode</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F0] text-[#3C3C3C]">
                <tr>
                  <td className="px-2.5 py-2 font-bold whitespace-nowrap">8:00 AM</td>
                  <td className="px-2.5 py-2 font-semibold">System</td>
                  <td className="px-2.5 py-2">Fresh batch + 3 hard rules</td>
                  <td className="px-2.5 py-2 text-right"><span className="rounded-full bg-[#58CC02]/15 px-2 py-0.5 text-[10px] font-extrabold text-[#3B8800]">Auto</span></td>
                </tr>
                <tr>
                  <td className="px-2.5 py-2 font-bold whitespace-nowrap">8:30 AM</td>
                  <td className="px-2.5 py-2 font-semibold">LinkedIn · Devengers</td>
                  <td className="px-2.5 py-2">Post + Carousel PDF</td>
                  <td className="px-2.5 py-2 text-right"><span className="rounded-full bg-[#FFC800]/25 px-2 py-0.5 text-[10px] font-extrabold text-[#8A6700]">1-Tap</span></td>
                </tr>
                <tr>
                  <td className="px-2.5 py-2 font-bold whitespace-nowrap">9:00 AM</td>
                  <td className="px-2.5 py-2 font-semibold">LinkedIn · Webhurry</td>
                  <td className="px-2.5 py-2">Tool post + Carousel PDF</td>
                  <td className="px-2.5 py-2 text-right"><span className="rounded-full bg-[#FFC800]/25 px-2 py-0.5 text-[10px] font-extrabold text-[#8A6700]">1-Tap</span></td>
                </tr>
                <tr>
                  <td className="px-2.5 py-2 font-bold whitespace-nowrap">9:00 AM</td>
                  <td className="px-2.5 py-2 font-semibold">WhatsApp Channel</td>
                  <td className="px-2.5 py-2">Text-only opportunities</td>
                  <td className="px-2.5 py-2 text-right"><span className="rounded-full bg-[#FFC800]/25 px-2 py-0.5 text-[10px] font-extrabold text-[#8A6700]">1-Tap</span></td>
                </tr>
                <tr>
                  <td className="px-2.5 py-2 font-bold whitespace-nowrap">12:30 PM</td>
                  <td className="px-2.5 py-2 font-semibold">IG · Devengers</td>
                  <td className="px-2.5 py-2">Opportunities Carousel</td>
                  <td className="px-2.5 py-2 text-right"><span className="rounded-full bg-[#58CC02]/15 px-2 py-0.5 text-[10px] font-extrabold text-[#3B8800]">Auto</span></td>
                </tr>
                <tr>
                  <td className="px-2.5 py-2 font-bold whitespace-nowrap">1:00 PM</td>
                  <td className="px-2.5 py-2 font-semibold">IG · Webhurry</td>
                  <td className="px-2.5 py-2">Tool Highlight Carousel</td>
                  <td className="px-2.5 py-2 text-right"><span className="rounded-full bg-[#58CC02]/15 px-2 py-0.5 text-[10px] font-extrabold text-[#3B8800]">Auto</span></td>
                </tr>
                <tr>
                  <td className="px-2.5 py-2 font-bold whitespace-nowrap">5:30 PM</td>
                  <td className="px-2.5 py-2 font-semibold">YouTube Shorts</td>
                  <td className="px-2.5 py-2">3-Part Reel + Brian Voice</td>
                  <td className="px-2.5 py-2 text-right"><span className="rounded-full bg-[#58CC02]/15 px-2 py-0.5 text-[10px] font-extrabold text-[#3B8800]">Auto</span></td>
                </tr>
                <tr>
                  <td className="px-2.5 py-2 font-bold whitespace-nowrap">7:00 PM</td>
                  <td className="px-2.5 py-2 font-semibold">IG · Devengers</td>
                  <td className="px-2.5 py-2">Evening Reel</td>
                  <td className="px-2.5 py-2 text-right"><span className="rounded-full bg-[#58CC02]/15 px-2 py-0.5 text-[10px] font-extrabold text-[#3B8800]">Auto</span></td>
                </tr>
                <tr>
                  <td className="px-2.5 py-2 font-bold whitespace-nowrap">8:30 PM</td>
                  <td className="px-2.5 py-2 font-semibold">Personal X</td>
                  <td className="px-2.5 py-2">Text + apply links only</td>
                  <td className="px-2.5 py-2 text-right"><span className="rounded-full bg-[#FFC800]/25 px-2 py-0.5 text-[10px] font-extrabold text-[#8A6700]">1-Tap</span></td>
                </tr>
                <tr>
                  <td className="px-2.5 py-2 font-bold whitespace-nowrap">11:59 PM</td>
                  <td className="px-2.5 py-2 font-semibold">Cleanup</td>
                  <td className="px-2.5 py-2">Delete temp data &amp; reset</td>
                  <td className="px-2.5 py-2 text-right"><span className="rounded-full bg-[#58CC02]/15 px-2 py-0.5 text-[10px] font-extrabold text-[#3B8800]">Auto</span></td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Toggle for Full Posts & Editor */}
      <div className="flex justify-center pt-1">
        <button
          type="button"
          onClick={onToggleFullDetails}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border-2 border-b-4 border-[#D4D4D4] bg-white px-5 py-2.5 text-xs font-extrabold text-[#4B4B4B] hover:bg-[#F7F7F7] active:translate-y-[2px] active:border-b-2 transition-all"
        >
          {showFullDetails ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              Hide full posts &amp; editor
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              Show full posts &amp; editor
            </>
          )}
        </button>
      </div>
    </div>
  );
}
