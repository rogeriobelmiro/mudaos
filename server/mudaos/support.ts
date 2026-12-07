import fs from "node:fs";
import path from "node:path";

export type SupportCategory = "bug" | "ajuste" | "melhoria" | "sugestao" | "critica";
export type SupportStatus = "aberto" | "em_analise" | "resolvido";

export interface SupportMessage {
  id: string;
  senderName: string;
  senderRole: "user" | "admin";
  text: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  title: string;
  description: string;
  category: SupportCategory;
  status: SupportStatus;
  authorName: string;
  authorEmail: string;
  workspaceName?: string;
  adminReply?: string;
  messages?: SupportMessage[];
  callingUser?: boolean;
  calledAt?: string;
  createdAt: string;
  updatedAt: string;
}

function getSupportFile(mudaosDir: string): string {
  return path.join(mudaosDir, "support-tickets.json");
}

export function listSupportTickets(mudaosDir: string): SupportTicket[] {
  const file = getSupportFile(mudaosDir);
  if (!fs.existsSync(file)) return [];
  try {
    const raw = fs.readFileSync(file, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveSupportTickets(mudaosDir: string, tickets: SupportTicket[]): void {
  fs.mkdirSync(mudaosDir, { recursive: true });
  fs.writeFileSync(getSupportFile(mudaosDir), JSON.stringify(tickets, null, 2), "utf-8");
}

export function createSupportTicket(
  mudaosDir: string,
  input: {
    title: string;
    description: string;
    category: SupportCategory;
    authorName: string;
    authorEmail: string;
    workspaceName?: string;
  },
): SupportTicket {
  const tickets = listSupportTickets(mudaosDir);
  const now = new Date().toISOString();
  const ticket: SupportTicket = {
    id: `sup_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    title: input.title,
    description: input.description,
    category: input.category,
    status: "aberto",
    authorName: input.authorName,
    authorEmail: input.authorEmail,
    workspaceName: input.workspaceName,
    messages: [
      {
        id: `msg_${Date.now().toString(36)}`,
        senderName: input.authorName,
        senderRole: "user",
        text: input.description,
        createdAt: now,
      },
    ],
    callingUser: false,
    createdAt: now,
    updatedAt: now,
  };
  tickets.unshift(ticket);
  saveSupportTickets(mudaosDir, tickets);
  return ticket;
}

export function updateSupportTicket(
  mudaosDir: string,
  id: string,
  patch: { status?: SupportStatus; adminReply?: string },
): SupportTicket | null {
  const tickets = listSupportTickets(mudaosDir);
  const idx = tickets.findIndex((t) => t.id === id);
  if (idx === -1) return null;
  const current = tickets[idx]!;
  const updated: SupportTicket = {
    ...current,
    ...(patch.status ? { status: patch.status } : {}),
    ...(patch.adminReply !== undefined ? { adminReply: patch.adminReply } : {}),
    updatedAt: new Date().toISOString(),
  };
  tickets[idx] = updated;
  saveSupportTickets(mudaosDir, tickets);
  return updated;
}

export function addSupportMessage(
  mudaosDir: string,
  id: string,
  input: { senderName: string; senderRole: "user" | "admin"; text: string },
): SupportTicket | null {
  const tickets = listSupportTickets(mudaosDir);
  const idx = tickets.findIndex((t) => t.id === id);
  if (idx === -1) return null;
  const current = tickets[idx]!;
  const now = new Date().toISOString();
  const existingMessages: SupportMessage[] =
    current.messages && current.messages.length > 0
      ? current.messages
      : [
          {
            id: `msg_init_${current.id}`,
            senderName: current.authorName,
            senderRole: "user",
            text: current.description,
            createdAt: current.createdAt,
          },
          ...(current.adminReply
            ? [
                {
                  id: `msg_reply_${current.id}`,
                  senderName: "Suporte Técnico",
                  senderRole: "admin" as const,
                  text: current.adminReply,
                  createdAt: current.updatedAt,
                },
              ]
            : []),
        ];
  const msg: SupportMessage = {
    id: `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    senderName: input.senderName,
    senderRole: input.senderRole,
    text: input.text,
    createdAt: now,
  };
  const updated: SupportTicket = {
    ...current,
    messages: [...existingMessages, msg],
    ...(input.senderRole === "admin" ? { adminReply: input.text } : { callingUser: false }),
    updatedAt: now,
  };
  tickets[idx] = updated;
  saveSupportTickets(mudaosDir, tickets);
  return updated;
}

export function setSupportTicketCall(
  mudaosDir: string,
  id: string,
  calling: boolean,
): SupportTicket | null {
  const tickets = listSupportTickets(mudaosDir);
  const idx = tickets.findIndex((t) => t.id === id);
  if (idx === -1) return null;
  const current = tickets[idx]!;
  const updated: SupportTicket = {
    ...current,
    callingUser: calling,
    ...(calling ? { calledAt: new Date().toISOString() } : {}),
    updatedAt: new Date().toISOString(),
  };
  tickets[idx] = updated;
  saveSupportTickets(mudaosDir, tickets);
  return updated;
}
