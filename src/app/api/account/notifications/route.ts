import { NextRequest, NextResponse } from "next/server";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };

export async function GET(request: NextRequest) {
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  const notifications = await authPrisma.userNotification.findMany({
    where: { userId: user.id },
    select: { id: true, category: true, title: true, message: true, metadata: true, readAt: true, createdAt: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 50,
  });
  return NextResponse.json({
    unreadCount: notifications.filter((item) => !item.readAt).length,
    notifications: notifications.map((item) => ({
      ...item,
      readAt: item.readAt?.toISOString() ?? null,
      createdAt: item.createdAt.toISOString(),
    })),
  }, { headers });
}

export async function PATCH(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host")?.trim().toLowerCase();
  if (!origin || !host) return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  try {
    const parsed = new URL(origin);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.host.toLowerCase() !== host) {
      return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
    }
  } catch {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  }
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400, headers }); }
  const id = typeof body === "object" && body !== null ? (body as Record<string, unknown>).id : null;
  if (typeof id !== "string" || id.length < 8 || id.length > 100) {
    return NextResponse.json({ error: "Notificação inválida." }, { status: 400, headers });
  }
  const changed = await authPrisma.userNotification.updateMany({
    where: { id, userId: user.id, readAt: null },
    data: { readAt: new Date() },
  });
  return NextResponse.json({ success: true, updated: changed.count }, { headers });
}
