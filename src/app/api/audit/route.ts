import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

export async function GET(req: Request) {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const format = searchParams.get("format") || "json";
  const severity = searchParams.get("severity") || undefined;

  const logs = await prisma.auditLog.findMany({
    where: {
      organizationId: auth.organization.id,
      ...(severity && severity !== "ALL" ? { severity } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  if (format === "csv") {
    await logAudit({
      organizationId: auth.organization.id,
      actorUserId: auth.user.id,
      actorName: auth.user.name,
      action: "AUDIT_LOG_EXPORTED",
      resourceType: "AUDIT",
      severity: "SENSITIVE",
      metadata: { count: logs.length, format: "csv" },
    });

    const header = "timestamp,actor,action,resourceType,severity,justification,metadata";
    const rows = logs.map((l) =>
      [
        l.createdAt.toISOString(),
        escapeCsv(l.actorName),
        escapeCsv(l.action),
        escapeCsv(l.resourceType),
        escapeCsv(l.severity),
        escapeCsv(l.justification || ""),
        escapeCsv(l.metadataJson || ""),
      ].join(",")
    );

    return new NextResponse([header, ...rows].join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="mudaos-auditoria-${auth.organization.slug}.csv"`,
      },
    });
  }

  return NextResponse.json({ logs });
}

function escapeCsv(val: string): string {
  const clean = val.replace(/"/g, '""');
  return `"${clean}"`;
}
