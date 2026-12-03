import { cookies } from "next/headers";
import { prisma } from "./prisma";
import { signSessionToken, verifySessionToken } from "./crypto";

export const SESSION_COOKIE_NAME = "mudaos_session";

export interface AuthContext {
  user: {
    id: string;
    name: string;
    email: string;
    avatarColor: string;
  };
  organization: {
    id: string;
    name: string;
    slug: string;
    cnpj: string | null;
    industry: string;
    brandColor: string;
    plan: string;
    creditBalance: number;
    monthlyCreditLimit: number;
    privacyPolicy: string;
    driveProvider: string;
    driveRootFolderId: string | null;
    driveRootFolderUrl: string | null;
    driveConnected: boolean;
    pmariaConfigJson: string;
  };
  membership: {
    id: string;
    role: string;
    jobTitle: string;
    teamId: string | null;
    monthlyCreditCap: number | null;
    creditsUsedThisMonth: number;
  };
}

export async function setSessionCookie(userId: string, organizationId: string) {
  const token = signSessionToken({ userId, organizationId });
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
}

export async function clearSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getAuthContext(): Promise<AuthContext | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const payload = verifySessionToken(token);
  if (!payload) return null;

  const membership = await prisma.organizationMember.findUnique({
    where: {
      organizationId_userId: {
        organizationId: payload.organizationId,
        userId: payload.userId,
      },
    },
    include: {
      user: true,
      organization: true,
    },
  });

  if (!membership) return null;

  return {
    user: {
      id: membership.user.id,
      name: membership.user.name,
      email: membership.user.email,
      avatarColor: membership.user.avatarColor,
    },
    organization: {
      id: membership.organization.id,
      name: membership.organization.name,
      slug: membership.organization.slug,
      cnpj: membership.organization.cnpj,
      industry: membership.organization.industry,
      brandColor: membership.organization.brandColor,
      plan: membership.organization.plan,
      creditBalance: membership.organization.creditBalance,
      monthlyCreditLimit: membership.organization.monthlyCreditLimit,
      privacyPolicy: membership.organization.privacyPolicy,
      driveProvider: membership.organization.driveProvider,
      driveRootFolderId: membership.organization.driveRootFolderId,
      driveRootFolderUrl: membership.organization.driveRootFolderUrl,
      driveConnected: membership.organization.driveConnected,
      pmariaConfigJson: membership.organization.pmariaConfigJson,
    },
    membership: {
      id: membership.id,
      role: membership.role,
      jobTitle: membership.jobTitle,
      teamId: membership.teamId,
      monthlyCreditCap: membership.monthlyCreditCap,
      creditsUsedThisMonth: membership.creditsUsedThisMonth,
    },
  };
}

export function isAdminRole(role: string): boolean {
  return role === "OWNER" || role === "ADMIN";
}

export function canManageRole(role: string): boolean {
  return role === "OWNER" || role === "ADMIN" || role === "MANAGER";
}

export function slugify(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}
