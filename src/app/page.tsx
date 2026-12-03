"use client";

import { useCallback, useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import type { BootstrapData } from "@/types/mudaos";
import { AuthView } from "@/components/AuthView";
import { MudaOSShell } from "@/components/MudaOSShell";

export default function HomePage() {
  const [data, setData] = useState<BootstrapData | null>(null);
  const [loading, setLoading] = useState(true);

  const loadBootstrap = useCallback(async () => {
    try {
      const res = await fetch("/api/bootstrap", { cache: "no-store" });
      if (!res.ok) {
        setData(null);
        return;
      }
      const json = (await res.json()) as BootstrapData;
      if (json.authenticated) {
        setData(json);
      } else {
        setData(null);
      }
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  if (loading) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[#090b10] text-zinc-300">
        <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-[#0f131b] px-5 py-3 text-xs">
          <Sparkles className="h-4 w-4 animate-pulse text-emerald-400" />
          Inicializando MudaOS...
        </div>
      </main>
    );
  }

  if (!data) {
    return <AuthView onSuccess={() => void loadBootstrap()} />;
  }

  return (
    <MudaOSShell
      data={data}
      onRefresh={loadBootstrap}
      onLoggedOut={() => setData(null)}
    />
  );
}
