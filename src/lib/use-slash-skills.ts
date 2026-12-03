import { useEffect, useState } from "react";
import { api } from "@/state/store";
import { serverFetch } from "@/lib/relay-server";
import type { SlashSkill } from "./composer-commands";

interface SkillsResponse {
  skills?: Array<{ name?: unknown; description?: unknown; enabled?: unknown }>;
}

interface MudaOsOverviewSkills {
  libraryItems?: Array<{ id?: string; kind?: string; title?: string; description?: string }>;
}

function toSkillSlug(title: string): string {
  return title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function enabledSlashSkills(body: SkillsResponse | null | undefined): SlashSkill[] {
  return (body?.skills ?? []).flatMap((skill) =>
    skill.enabled === true && typeof skill.name === "string"
      ? [{ name: skill.name, description: typeof skill.description === "string" ? skill.description : "" }]
      : []);
}

export function mudaosLibrarySlashSkills(body: MudaOsOverviewSkills | null | undefined): SlashSkill[] {
  return (body?.libraryItems ?? []).flatMap((item) => {
    if (typeof item.title !== "string" || !item.title.trim()) return [];
    const slug = toSkillSlug(item.title);
    if (!slug) return [];
    const desc = typeof item.description === "string" && item.description.trim()
      ? `[MudaOS ${item.kind ?? "SKILL"}] ${item.description}`
      : `[MudaOS ${item.kind ?? "SKILL"}] ${item.title}`;
    return [{ name: slug, description: desc }];
  });
}

export function useSlashSkills(botId: string | undefined, threadId: string, active: boolean): SlashSkill[] {
  const [skills, setSkills] = useState<{ botId: string; list: SlashSkill[] } | null>(null);
  useEffect(() => {
    if (!botId || !active) return;
    let cancelled = false;
    Promise.all([
      api(`/api/bots/${botId}/skills?threadId=${encodeURIComponent(threadId)}`).catch(() => null),
      serverFetch("/api/mudaos/overview", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([botBody, mudaBody]) => {
        if (cancelled) return;
        const nativeSkills = enabledSlashSkills(botBody as SkillsResponse);
        const librarySkills = mudaosLibrarySlashSkills(mudaBody as MudaOsOverviewSkills);
        const merged = [...nativeSkills];
        for (const lib of librarySkills) {
          if (!merged.some((s) => s.name === lib.name)) merged.push(lib);
        }
        setSkills({ botId, list: merged });
      })
      .catch(() => { if (!cancelled) setSkills({ botId, list: [] }); });
    return () => {
      cancelled = true;
      setSkills(null);
    };
  }, [botId, threadId, active]);
  return active && skills && skills.botId === botId ? skills.list : [];
}
