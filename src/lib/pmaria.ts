export interface PmariaFolder {
  code: string;
  letter: string;
  folderName: string;
  title: string;
  description: string;
  color: string;
  defaultScope: "COMPANY" | "WORKSPACE" | "PROJECT";
}

export const DEFAULT_PMARIA_FOLDERS: PmariaFolder[] = [
  {
    code: "P",
    letter: "P",
    folderName: "01_Projetos",
    title: "Projetos",
    description:
      "Iniciativas ativas com meta, prazo, responsáveis e entregáveis.",
    color: "#10b981",
    defaultScope: "PROJECT",
  },
  {
    code: "M",
    letter: "M",
    folderName: "02_Metas_e_Manuais",
    title: "Metas & Manuais",
    description:
      "OKRs, metas trimestrais, SOPs, manuais de cultura e políticas da empresa.",
    color: "#3b82f6",
    defaultScope: "COMPANY",
  },
  {
    code: "A",
    letter: "A",
    folderName: "03_Areas",
    title: "Áreas / Departamentos",
    description:
      "Operação contínua por time: Diretoria, Comercial, Marketing, Financeiro, RH.",
    color: "#8b5cf6",
    defaultScope: "WORKSPACE",
  },
  {
    code: "R",
    letter: "R",
    folderName: "04_Recursos_e_Rotinas",
    title: "Recursos & Rotinas",
    description:
      "Templates, playbooks, skills compartilhadas, benchmarks e materiais de apoio.",
    color: "#f59e0b",
    defaultScope: "COMPANY",
  },
  {
    code: "I",
    letter: "I",
    folderName: "05_IA_Brain_e_Agentes",
    title: "IA, Brain & Agentes",
    description:
      "Relatórios gerados por agentes autônomos, vigias e bases indexadas do Brain.",
    color: "#ec4899",
    defaultScope: "WORKSPACE",
  },
  {
    code: "A2",
    letter: "A",
    folderName: "06_Arquivos",
    title: "Arquivos (Histórico)",
    description:
      "Projetos encerrados, contratos históricos, backups e registros de auditoria.",
    color: "#64748b",
    defaultScope: "COMPANY",
  },
];

export function parsePmariaConfig(raw: string | null | undefined): PmariaFolder[] {
  if (!raw) return DEFAULT_PMARIA_FOLDERS;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // fallback to default
  }
  return DEFAULT_PMARIA_FOLDERS;
}
