"use client";

import { useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "socialwala_install_banner_dismissed";

export function InstallAppBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [showIosTip, setShowIosTip] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) {
      setInstalled(true);
      return;
    }

    try {
      if (localStorage.getItem(DISMISS_KEY) === "1") {
        setDismissed(true);
      }
    } catch {
      // Ignore storage access errors
    }

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIos(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  if (installed || dismissed) return null;
  if (!deferredPrompt && !isIos) return null;

  const handleInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setInstalled(true);
      }
      setDeferredPrompt(null);
    } else if (isIos) {
      setShowIosTip((prev) => !prev);
    }
  };

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Ignore
    }
  };

  return (
    <div className="mb-4 w-full rounded-2xl border-2 border-b-4 border-[#1B74E4] bg-[#EDF5FF] p-3.5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#141517] text-sm font-black text-[#D9F05A]">
            S
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold text-[#141517]">
              Install Socialwala App
            </p>
            <p className="text-xs font-medium text-[#3B5998]">
              {isIos && !deferredPrompt
                ? "Add to Home Screen for 1-tap daily launch"
                : "1-tap home screen app — always auto-updated, no APK hassle"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleInstall}
            className="min-h-[40px] rounded-xl border-2 border-b-4 border-[#1458B0] bg-[#1B74E4] px-4 py-1.5 text-xs font-extrabold text-white active:translate-y-[2px] active:border-b-2 transition-all"
          >
            {deferredPrompt ? "Install App" : "How to Install"}
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss install banner"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-sm font-bold text-[#3B5998] hover:bg-white/60"
          >
            ✕
          </button>
        </div>
      </div>
      {showIosTip && isIos && !deferredPrompt && (
        <p className="mt-2.5 rounded-xl bg-white/80 px-3 py-2 text-xs font-semibold text-[#141517]">
          In Safari, tap the <strong>Share</strong> icon (bottom bar) → scroll down → tap{" "}
          <strong>Add to Home Screen</strong>.
        </p>
      )}
    </div>
  );
}
