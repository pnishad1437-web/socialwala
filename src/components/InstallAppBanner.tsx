"use client";

import { useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "socialwala_install_banner_dismissed";

export function InstallAppBanner({ alwaysShow = false }: { alwaysShow?: boolean }) {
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

    if (!alwaysShow) {
      try {
        if (localStorage.getItem(DISMISS_KEY) === "1") {
          setDismissed(true);
        }
      } catch {
        // Ignore storage access errors
      }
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

  if (!alwaysShow && (installed || dismissed)) return null;

  const handleInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setInstalled(true);
      }
      setDeferredPrompt(null);
    } else {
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
          <img
            src="/icons/icon-192.webp"
            alt="Socialwala"
            className="h-11 w-11 shrink-0 rounded-xl bg-black object-cover shadow-sm"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold text-[#141517]">
              Install Socialwala App
            </p>
            <p className="text-xs font-medium text-[#3B5998]">
              Opens full-screen &amp; always stays updated
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleInstall}
            className="min-h-[44px] rounded-xl border-2 border-b-4 border-[#1458B0] bg-[#1B74E4] px-4 py-2 text-xs font-extrabold text-white active:translate-y-[2px] active:border-b-2 transition-all"
          >
            {deferredPrompt ? "Install App" : "Install / Add"}
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss install banner"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-sm font-bold text-[#3B5998] hover:bg-white/60"
          >
            ✕
          </button>
        </div>
      </div>
      {showIosTip && !deferredPrompt && (
        <p className="mt-2.5 rounded-xl bg-white/90 px-3 py-2.5 text-xs font-semibold text-[#141517] leading-relaxed">
          {isIos ? (
            <>
              In Safari, tap the <strong>Share</strong> icon (bottom bar) → scroll down → tap{" "}
              <strong>Add to Home Screen</strong>.
            </>
          ) : (
            <>
              In Chrome, tap the <strong>⋮</strong> menu (top-right) → tap{" "}
              <strong>Install app</strong> or <strong>Add to Home screen</strong>.
            </>
          )}
        </p>
      )}
    </div>
  );
}
