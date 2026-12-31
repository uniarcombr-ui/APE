import { NextRequest, NextResponse } from "next/server";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";
import { APPROVED_NUMERIC_PRIZE_MULTIPLIERS } from "@/domain/numeric-prize-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  if (user.role !== "ADMIN" || user.mustChangePassword) {
    return NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json({
    multipliers: APPROVED_NUMERIC_PRIZE_MULTIPLIERS,
    editable: false,
  }, { headers: { "Cache-Control": "no-store, private" } });
}

export async function PUT() {
  return NextResponse.json({
    error: "Os multiplicadores da Super Sena são fixos e não podem ser alterados pelo painel administrativo.",
  }, { status: 405, headers: { "Cache-Control": "no-store", Allow: "GET" } });
}
