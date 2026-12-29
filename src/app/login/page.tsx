"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Loader2, ArrowRight } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, password }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "Access denied.");
        return;
      }
      router.replace("/");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-dvh bg-[#ECEEEB] text-[#141517] flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-3xl border border-black/5 bg-white p-6 sm:p-7 shadow-sm space-y-6">
        <div className="flex flex-col items-center text-center space-y-2.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#141517] text-[#D9F05A] shadow-sm">
            <Lock className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-bold tracking-tight text-[#141517]">socialwala</h1>
            <p className="text-xs text-neutral-500">Private workspace · Owner access only</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter name"
            autoComplete="username"
            required
            className="min-h-[48px] w-full rounded-2xl border border-black/10 bg-[#F5F6F4] px-4 py-3 text-sm text-[#141517] placeholder:text-neutral-400 focus:border-[#141517] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D9F05A]"
          />

          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter password"
            autoComplete="current-password"
            required
            className="min-h-[48px] w-full rounded-2xl border border-black/10 bg-[#F5F6F4] px-4 py-3 text-sm text-[#141517] placeholder:text-neutral-400 focus:border-[#141517] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D9F05A]"
          />

          {error && (
            <p className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || !name.trim() || !password}
            className="min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[#141517] px-4 py-3 text-sm font-bold text-white hover:bg-[#23252a] disabled:opacity-50 transition shadow-sm"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin text-[#D9F05A]" />
            ) : (
              <>
                Unlock Workspace
                <ArrowRight className="h-4 w-4 text-[#D9F05A]" />
              </>
            )}
          </button>
        </form>
      </div>
    </main>
  );
}
