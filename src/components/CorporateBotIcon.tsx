import {
  Bot,
  Briefcase,
  Code2,
  Database,
  Headset,
  HeartPulse,
  Landmark,
  Layers,
  Megaphone,
  Scale,
  Users,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { avatarMarks } from "@/lib/avatar-marks";
import type { MausColor, MausState } from "@/lib/mascot";

function normalizeName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function pickCorporateIcon(name: string): LucideIcon {
  const clean = normalizeName(name);
  if (/(orquestrador|maestro|diretor|ceo|coordenacao|lider)/.test(clean)) return Workflow;
  if (/(vendas|comercial|sdr|closer|crm|prospeccao|corretor|imobiliaria)/.test(clean)) return Briefcase;
  if (/(financeiro|contabil|fiscal|finops|bpo|cobranca|faturamento|dre)/.test(clean)) return Landmark;
  if (/(marketing|growth|trafego|copy|social|conteudo|midia|campanha)/.test(clean)) return Megaphone;
  if (/(suporte|atendimento|sac|triagem|cs|recepcionista|cliente)/.test(clean)) return Headset;
  if (/(juridico|advocacia|contrato|compliance|lgpd|legal)/.test(clean)) return Scale;
  if (/(operacoes|logistica|frota|projeto|processo|rotina|entrega)/.test(clean)) return Layers;
  if (/(dev|tech|engenharia|codigo|dados|sistema|saas|software)/.test(clean)) return Code2;
  if (/(rh|pessoas|escola|curso|tutoria|onboarding|aluno|matricula)/.test(clean)) return Users;
  if (/(saude|clinica|medico|consulta|estetica|bem-estar)/.test(clean)) return HeartPulse;
  if (/(pmaria|brain|memoria|pesquisa|auditor|conhecimento)/.test(clean)) return Database;
  return Bot;
}

export function CorporateBotIcon({
  name,
  color,
  size = 44,
  state,
  label,
}: {
  name: string;
  color: MausColor;
  size?: number;
  state?: MausState;
  label?: string;
}) {
  const Icon = pickCorporateIcon(name);
  const iconSize = Math.max(12, Math.round(size * 0.52));
  const radius = Math.max(6, Math.round(size * 0.24));
  const identityToken = `var(--identity-${color}, var(--color-accent))`;

  return (
    <span
      {...avatarMarks("bot", "picture")}
      data-bot-state={state ?? "idle"}
      role="img"
      aria-label={label ?? name}
      className="inline-flex shrink-0 items-center justify-center border"
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        backgroundColor: `color-mix(in srgb, ${identityToken} 14%, transparent)`,
        borderColor: `color-mix(in srgb, ${identityToken} 32%, transparent)`,
        color: identityToken,
      }}
    >
      <Icon size={iconSize} strokeWidth={2} aria-hidden="true" />
    </span>
  );
}
