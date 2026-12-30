"use client";

import { useEffect, useState } from "react";
import {
  ArrowRight,
  Bell,
  BellRing,
  Check,
  ChevronDown,
  ChevronUp,
  Flame,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";
import {
  InstagramLogo,
  LinkedInLogo,
  WhatsAppLogo,
  XLogo,
  YouTubeLogo,
} from "@/components/BrandLogos";
import { splitWhatsAppDigest } from "@/lib/schedule";
import type { ChannelId, ChannelPostItem, DailyBatch } from "@/lib/types";

export interface DailyQuestBoardProps {
  batch: DailyBatch;
  dayNumber: number;
  autopilotEnabled: boolean;
  killSwitch: boolean;
  onToggleAutopilot: () => void;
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
  handle: string;
  timeIst: string;
  icon: "linkedin" | "whatsapp" | "x";
}

const MANUAL_QUESTS: QuestDef[] = [
  {
    channel: "linkedin_devengers",
    title: "Devengers",
    handle: "LinkedIn Page",
    timeIst: "8:30 AM",
    icon: "linkedin",
  },
  {
    channel: "linkedin_webhurry",
    title: "Webhurry",
    handle: "LinkedIn Page",
    timeIst: "9:00 AM",
    icon: "linkedin",
  },
  {
    channel: "whatsapp_devengers",
    title: "Devengers",
    handle: "WhatsApp Channel",
    timeIst: "9:00 AM",
    icon: "whatsapp",
  },
  {
    channel: "x_personal",
    title: "@devkishannishad",
    handle: "X · Text + Links",
    timeIst: "8:30 PM",
    icon: "x",
  },
];

interface AutoSlot {
  label: string;
  hourIst: number;
  minuteIst: number;
  timeLabel: string;
}

interface AutoCardDef {
  id: string;
  brand: string;
  handle: string;
  platform: "instagram" | "youtube";
  slots: AutoSlot[];
}

const AUTO_CARDS: AutoCardDef[] = [
  {
    id: "ig_devengers",
    brand: "IG · Devengers",
    handle: "@officialdevengers",
    platform: "instagram",
    slots: [
      { label: "Carousel", hourIst: 12, minuteIst: 30, timeLabel: "12:30 PM" },
      { label: "Reel", hourIst: 19, minuteIst: 0, timeLabel: "7:00 PM" },
    ],
  },
  {
    id: "ig_webhurry",
    brand: "IG · Webhurry",
    handle: "@officialwebhurry",
    platform: "instagram",
    slots: [
      { label: "Poster", hourIst: 13, minuteIst: 0, timeLabel: "1:00 PM" },
    ],
  },
  {
    id: "yt_devengers",
    brand: "YouTube Shorts",
    handle: "Devengers",
    platform: "youtube",
    slots: [
      { label: "Auto MP4", hourIst: 17, minuteIst: 30, timeLabel: "5:30 PM" },
    ],
  },
];

function getSecondsUntilNextIstSlot(hourIst: number, minuteIst: number, nowMs: number): number {
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const istNow = new Date(nowMs + istOffsetMs);
  const targetIst = new Date(istNow.getTime());
  targetIst.setUTCHours(hourIst, minuteIst, 0, 0);
  if (targetIst.getTime() <= istNow.getTime()) {
    targetIst.setUTCDate(targetIst.getUTCDate() + 1);
  }
  return Math.max(0, Math.floor((targetIst.getTime() - istNow.getTime()) / 1000));
}

function formatCountdown(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}h ${pad(m)}m ${pad(s)}s`;
}

function renderManualLogo(icon: QuestDef["icon"]) {
  if (icon === "linkedin") return <LinkedInLogo className="h-6 w-6 shrink-0" />;
  if (icon === "whatsapp") return <WhatsAppLogo className="h-6 w-6 shrink-0" />;
  return <XLogo className="h-6 w-6 shrink-0" />;
}

export default function DailyQuestBoard({
  batch,
  dayNumber,
  autopilotEnabled,
  killSwitch,
  onToggleAutopilot,
  onMarkDone,
  onCopyAndOpen,
  onEnableNotifications,
  notificationsEnabled,
  showFullDetails,
  onToggleFullDetails,
}: DailyQuestBoardProps) {
  const [tappedIds, setTappedIds] = useState<Record<string, boolean>>({});
  const [timetableOpen, setTimetableOpen] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const autoActive = autopilotEnabled && !killSwitch;

  // Real live 1-second ticker synced strictly to Autopilot state
  useEffect(() => {
    if (!autoActive) return;
    setNowMs(Date.now());
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [autoActive]);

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
    <div className="w-full overflow-x-hidden space-y-3.5">
      {/* Compact Duolingo Progress Header */}
      <section className="rounded-3xl border-2 border-b-4 border-[#E5E5E5] bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 rounded-full border-b-2 border-[#D9A700] bg-[#FFC800] px-2.5 py-1 text-xs font-black text-[#4A3800] shrink-0">
              <Flame className="h-3.5 w-3.5 fill-[#FF7B00] text-[#FF7B00]" />
              Day {dayNumber} Streak
            </span>
            <span className="text-xs font-extrabold text-[#4B4B4B] truncate">
              {doneCount} of {totalCount} done
            </span>
          </div>

          <button
            type="button"
            onClick={onEnableNotifications}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full border-2 px-3 py-1 text-[11px] font-extrabold transition ${
              notificationsEnabled
                ? "border-[#58CC02] bg-[#58CC02]/10 text-[#3B8800]"
                : "border-[#E5E5E5] bg-[#F7F7F7] text-[#4B4B4B] hover:bg-[#EFEFEF]"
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
                Alerts
              </>
            )}
          </button>
        </div>

        <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-[#E5E5E5]">
          <div
            className="h-full rounded-full bg-[#58CC02] transition-all duration-500 ease-out"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </section>

      {/* Compact 2-Col Grid: 4 Manual 1-Tap Tasks */}
      <div className="space-y-2">
        <p className="px-1 text-[11px] font-extrabold uppercase tracking-wider text-neutral-500">
          Your 1-Tap Tasks
        </p>
        <div className="grid grid-cols-2 gap-2.5">
          {questStates.map(({ quest, item, isDone }) => {
            const disabled = !item;
            return (
              <article
                key={quest.channel}
                className={`rounded-2xl border-2 border-b-4 p-3 flex flex-col justify-between gap-2.5 transition-all ${
                  isDone
                    ? "border-[#58CC02] bg-[#F0FBE6]"
                    : "border-[#E5E5E5] bg-white"
                }`}
              >
                <div className="flex items-start justify-between gap-1.5">
                  {renderManualLogo(quest.icon)}
                  <span className="rounded-full bg-[#F5F6F4] px-2 py-0.5 text-[10px] font-bold text-neutral-600 whitespace-nowrap">
                    {quest.timeIst}
                  </span>
                </div>

                <div className="min-w-0">
                  <h3 className="truncate text-xs font-black text-[#141517]">
                    {quest.title}
                  </h3>
                  <p className="truncate text-[10px] font-semibold text-neutral-500">
                    {quest.handle}
                  </p>
                </div>

                {quest.channel === "whatsapp_devengers" && item ? (() => {
                  const { jobsMessage, eventsMessage } = splitWhatsAppDigest(item.content);
                  return (
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onCopyAndOpen(quest.channel, jobsMessage, item.links);
                          setTappedIds((prev) => ({ ...prev, [`${item.id}:jobs`]: true }));
                        }}
                        className={`inline-flex min-h-[34px] w-full items-center justify-center gap-1 rounded-xl border-2 px-2 text-[10px] font-black transition ${
                          tappedIds[`${item.id}:jobs`]
                            ? "border-[#58CC02] bg-[#F0FBE6] text-[#3B8800]"
                            : "border-[#1DA851] bg-[#25D366] text-white"
                        }`}
                      >
                        {tappedIds[`${item.id}:jobs`] ? "✓ 1. Jobs Sent" : "1. Jobs & Interns →"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onCopyAndOpen(
                            quest.channel,
                            eventsMessage || jobsMessage,
                            item.links
                          );
                          setTappedIds((prev) => ({ ...prev, [`${item.id}:events`]: true }));
                          if (item.status !== "approved" && item.status !== "published") {
                            onMarkDone(item.id);
                          }
                        }}
                        className={`inline-flex min-h-[34px] w-full items-center justify-center gap-1 rounded-xl border-2 px-2 text-[10px] font-black transition ${
                          tappedIds[`${item.id}:events`] || isDone
                            ? "border-[#58CC02] bg-[#F0FBE6] text-[#3B8800]"
                            : "border-[#141517] bg-[#141517] text-[#D9F05A]"
                        }`}
                      >
                        {tappedIds[`${item.id}:events`] || isDone
                          ? "✓ 2. Hackathons"
                          : "2. Hackathons →"}
                      </button>
                    </div>
                  );
                })() : isDone ? (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleOpenAgain(quest, item)}
                    className="inline-flex min-h-[38px] w-full items-center justify-center gap-1 rounded-xl border border-[#58CC02]/40 bg-white px-2 text-[11px] font-extrabold text-[#3B8800] active:translate-y-[1px] transition disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5 stroke-[3]" />
                    Done · <RotateCcw className="h-3 w-3" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handlePrimaryTap(quest, item)}
                    className="inline-flex min-h-[38px] w-full items-center justify-center gap-1 rounded-xl border-2 border-b-3 border-[#46A302] bg-[#58CC02] px-2 text-xs font-black text-white hover:brightness-105 active:translate-y-[1px] transition disabled:opacity-50"
                  >
                    Do It
                    <ArrowRight className="h-3.5 w-3.5 stroke-[3]" />
                  </button>
                )}
              </article>
            );
          })}
        </div>
      </div>

      {/* Compact 2-Col Grid: Auto-Pilot Channels with REAL Live Synced Timers */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="relative flex h-2 w-2 shrink-0">
              {autoActive && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#58CC02] opacity-75" />
              )}
              <span
                className={`relative inline-flex h-2 w-2 rounded-full ${
                  killSwitch ? "bg-rose-500" : autoActive ? "bg-[#58CC02]" : "bg-amber-400"
                }`}
              />
            </span>
            <p className="truncate text-[11px] font-extrabold uppercase tracking-wider text-neutral-500">
              {killSwitch
                ? "Auto-Pilot Killed"
                : autoActive
                ? "Auto-Pilot Running"
                : "Auto-Pilot Paused"}
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleAutopilot}
            className={`inline-flex min-h-[32px] items-center gap-1 rounded-full px-2.5 text-[10px] font-extrabold transition shrink-0 ${
              autoActive
                ? "bg-[#141517] text-[#D9F05A]"
                : "bg-[#58CC02] text-white"
            }`}
          >
            {autoActive ? (
              <>
                <Pause className="h-3 w-3" /> Pause Auto
              </>
            ) : (
              <>
                <Play className="h-3 w-3" /> Start Auto
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {AUTO_CARDS.map((card) => (
            <article
              key={card.id}
              className={`rounded-2xl border-2 border-b-4 bg-white p-3 space-y-2 ${
                autoActive ? "border-[#E5E5E5]" : "border-amber-200 bg-amber-50/40"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {card.platform === "instagram" ? (
                  <InstagramLogo className="h-6 w-6 shrink-0" />
                ) : (
                  <YouTubeLogo className="h-6 w-6 shrink-0" />
                )}
                <div className="min-w-0">
                  <h3 className="truncate text-xs font-black text-[#141517]">
                    {card.brand}
                  </h3>
                  <p className="truncate text-[10px] font-semibold text-neutral-500">
                    {card.handle}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                {card.slots.map((slot) => {
                  const secs = getSecondsUntilNextIstSlot(slot.hourIst, slot.minuteIst, nowMs);
                  return (
                    <div
                      key={slot.label}
                      className="flex items-center justify-between gap-1 rounded-xl bg-[#F5F6F4] px-2 py-1.5 text-[10px]"
                    >
                      <span className="font-bold text-neutral-600 truncate">
                        {slot.label} · {slot.timeLabel}
                      </span>
                      <span
                        className={`font-mono font-extrabold whitespace-nowrap ${
                          killSwitch
                            ? "text-rose-600"
                            : autoActive
                            ? "text-[#2E7D00]"
                            : "text-amber-700"
                        }`}
                      >
                        {killSwitch
                          ? "STOP"
                          : autoActive
                          ? formatCountdown(secs)
                          : "PAUSED"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </article>
          ))}
        </div>
      </div>

      {/* Collapsible Full Daily Timetable Chart */}
      <section className="rounded-2xl border-2 border-b-4 border-[#E5E5E5] bg-white px-3.5 py-2">
        <button
          type="button"
          onClick={() => setTimetableOpen((prev) => !prev)}
          className="flex min-h-[40px] w-full items-center justify-between gap-2 text-left"
        >
          <span className="text-xs font-extrabold text-[#4B4B4B] truncate">
            Full Daily Timetable (IST)
          </span>
          {timetableOpen ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-neutral-400" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-neutral-400" />
          )}
        </button>

        {timetableOpen && (
          <div className="mt-2 overflow-x-auto rounded-xl border border-[#EFEFEF]">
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
                  <td className="px-2.5 py-1.5 font-bold whitespace-nowrap">8:00 AM</td>
                  <td className="px-2.5 py-1.5 font-semibold">System</td>
                  <td className="px-2.5 py-1.5">Fresh batch + 3 hard rules</td>
                  <td className="px-2.5 py-1.5 text-right"><span className="rounded-full bg-[#58CC02]/15 px-2 py-0.5 text-[10px] font-extrabold text-[#3B8800]">Auto</span></td>
                </tr>
                <tr>
                  <td className="px-2.5 py-1.5 font-bold whitespace-nowrap">8:30 AM</td>
                  <td className="px-2.5 py-1.5 font-semibold">LinkedIn · Devengers</td>
                  <td className="px-2.5 py-1.5">Post + Carousel PDF</td>
                  <td className="px-2.5 py-1.5 text-right"><span className="rounded-full bg-[#FFC800]/25 px-2 py-0.5 text-[10px] font-extrabold text-[#8A6700]">1-Tap</span></td>
                </tr>
                <tr>
                  <td className="px-2.5 py-1.5 font-bold whitespace-nowrap">9:00 AM</td>
                  <td className="px-2.5 py-1.5 font-semibold">LinkedIn · Webhurry</td>
                  <td className="px-2.5 py-1.5">Tool post + Carousel PDF</td>
                  <td className="px-2.5 py-1.5 text-right"><span className="rounded-full bg-[#FFC800]/25 px-2 py-0.5 text-[10px] font-extrabold text-[#8A6700]">1-Tap</span></td>
                </tr>
                <tr>
                  <td className="px-2.5 py-1.5 font-bold whitespace-nowrap">9:00 AM</td>
                  <td className="px-2.5 py-1.5 font-semibold">WhatsApp Channel</td>
                  <td className="px-2.5 py-1.5">Text-only opportunities</td>
                  <td className="px-2.5 py-1.5 text-right"><span className="rounded-full bg-[#FFC800]/25 px-2 py-0.5 text-[10px] font-extrabold text-[#8A6700]">1-Tap</span></td>
                </tr>
                <tr>
                  <td className="px-2.5 py-1.5 font-bold whitespace-nowrap">12:30 PM</td>
                  <td className="px-2.5 py-1.5 font-semibold">IG · Devengers</td>
                  <td className="px-2.5 py-1.5">Opportunities Carousel</td>
                  <td className="px-2.5 py-1.5 text-right"><span className="rounded-full bg-[#58CC02]/15 px-2 py-0.5 text-[10px] font-extrabold text-[#3B8800]">Auto</span></td>
                </tr>
                <tr>
                  <td className="px-2.5 py-1.5 font-bold whitespace-nowrap">1:00 PM</td>
                  <td className="px-2.5 py-1.5 font-semibold">IG · Webhurry</td>
                  <td className="px-2.5 py-1.5">Tool Highlight Carousel</td>
                  <td className="px-2.5 py-1.5 text-right"><span className="rounded-full bg-[#58CC02]/15 px-2 py-0.5 text-[10px] font-extrabold text-[#3B8800]">Auto</span></td>
                </tr>
                <tr>
                  <td className="px-2.5 py-1.5 font-bold whitespace-nowrap">5:30 PM</td>
                  <td className="px-2.5 py-1.5 font-semibold">YouTube Shorts</td>
                  <td className="px-2.5 py-1.5">3-Part Reel + Brian Voice</td>
                  <td className="px-2.5 py-1.5 text-right"><span className="rounded-full bg-[#58CC02]/15 px-2 py-0.5 text-[10px] font-extrabold text-[#3B8800]">Auto</span></td>
                </tr>
                <tr>
                  <td className="px-2.5 py-1.5 font-bold whitespace-nowrap">7:00 PM</td>
                  <td className="px-2.5 py-1.5 font-semibold">IG · Devengers</td>
                  <td className="px-2.5 py-1.5">Evening Reel</td>
                  <td className="px-2.5 py-1.5 text-right"><span className="rounded-full bg-[#58CC02]/15 px-2 py-0.5 text-[10px] font-extrabold text-[#3B8800]">Auto</span></td>
                </tr>
                <tr>
                  <td className="px-2.5 py-1.5 font-bold whitespace-nowrap">8:30 PM</td>
                  <td className="px-2.5 py-1.5 font-semibold">Personal X</td>
                  <td className="px-2.5 py-1.5">Text + apply links only</td>
                  <td className="px-2.5 py-1.5 text-right"><span className="rounded-full bg-[#FFC800]/25 px-2 py-0.5 text-[10px] font-extrabold text-[#8A6700]">1-Tap</span></td>
                </tr>
                <tr>
                  <td className="px-2.5 py-1.5 font-bold whitespace-nowrap">11:59 PM</td>
                  <td className="px-2.5 py-1.5 font-semibold">Cleanup</td>
                  <td className="px-2.5 py-1.5">Delete temp data &amp; reset</td>
                  <td className="px-2.5 py-1.5 text-right"><span className="rounded-full bg-[#58CC02]/15 px-2 py-0.5 text-[10px] font-extrabold text-[#3B8800]">Auto</span></td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Toggle for Full Posts & Editor */}
      <div className="flex justify-center pt-0.5">
        <button
          type="button"
          onClick={onToggleFullDetails}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border-2 border-b-4 border-[#D4D4D4] bg-white px-5 py-2 text-xs font-extrabold text-[#4B4B4B] hover:bg-[#F7F7F7] active:translate-y-[2px] active:border-b-2 transition-all"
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
