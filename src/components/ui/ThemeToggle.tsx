"use client";

import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

type ThemePref = "system" | "light" | "dark";

const STORAGE_KEY = "color-scheme";

function readStoredTheme(): ThemePref {
  if (typeof window === "undefined") return "system";
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    if (val === "light" || val === "dark") return val;
  } catch {
    // ignore storage errors
  }
  return "system";
}

function getSystemScheme(): "light" | "dark" {
  if (typeof window === "undefined") return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function applyThemeToMeta(pref: ThemePref) {
  if (typeof document === "undefined") return;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute("content", pref === "system" ? "light dark" : pref);
  }
}

export function ThemeToggle({ variant = "compact" }: { variant?: "compact" | "full" }) {
  const [pref, setPref] = useState<ThemePref>("system");
  const [systemScheme, setSystemScheme] = useState<"light" | "dark">("dark");

  useEffect(() => {
    const stored = readStoredTheme();
    setPref(stored);
    setSystemScheme(getSystemScheme());
    applyThemeToMeta(stored);

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onMqChange = (e: MediaQueryListEvent) => {
      setSystemScheme(e.matches ? "dark" : "light");
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        const next = readStoredTheme();
        setPref(next);
        applyThemeToMeta(next);
      }
    };

    mq.addEventListener("change", onMqChange);
    window.addEventListener("storage", onStorage);
    return () => {
      mq.removeEventListener("change", onMqChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  function setExplicitPref(next: ThemePref) {
    setPref(next);
    applyThemeToMeta(next);
    try {
      if (next === "system") {
        localStorage.removeItem(STORAGE_KEY);
      } else {
        localStorage.setItem(STORAGE_KEY, next);
      }
    } catch {
      // ignore
    }
  }

  // Two-state toggle per Modern Web Guidance: switches to opposite of currently rendered scheme,
  // and removes storage when returning to match the current OS preference.
  function handleQuickToggle() {
    const rendered: "light" | "dark" = pref === "system" ? systemScheme : pref;
    const target: "light" | "dark" = rendered === "dark" ? "light" : "dark";
    if (target === systemScheme) {
      setExplicitPref("system");
    } else {
      setExplicitPref(target);
    }
  }

  const rendered: "light" | "dark" = pref === "system" ? systemScheme : pref;

  if (variant === "full") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            {
              id: "system" as const,
              label: `Sistema (${systemScheme === "dark" ? "Escuro" : "Claro"})`,
              icon: Monitor,
            },
            { id: "light" as const, label: "Modo Claro", icon: Sun },
            { id: "dark" as const, label: "Modo Escuro", icon: Moon },
          ]
        ).map((opt) => {
          const Icon = opt.icon;
          const active = pref === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setExplicitPref(opt.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition ${
                active
                  ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-300"
                  : "border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {opt.label}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={handleQuickToggle}
      title={
        rendered === "dark"
          ? "Alternar para Modo Claro"
          : "Alternar para Modo Escuro"
      }
      aria-label={
        rendered === "dark"
          ? "Alternar para Modo Claro"
          : "Alternar para Modo Escuro"
      }
      className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-emerald-500/40 hover:bg-white/10"
    >
      {rendered === "dark" ? (
        <>
          <Sun className="h-3.5 w-3.5 text-amber-400" />
          <span className="hidden sm:inline">Claro</span>
        </>
      ) : (
        <>
          <Moon className="h-3.5 w-3.5 text-violet-400" />
          <span className="hidden sm:inline">Escuro</span>
        </>
      )}
    </button>
  );
}
