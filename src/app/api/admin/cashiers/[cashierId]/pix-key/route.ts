import { NextRequest, NextResponse } from "next/server";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";
import { encryptStorePixKey } from "@/lib/wallet/store-pix-key";
import { maskPixKey, parsePixKeyInput } from "@/lib/wallet/pix-key";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };
type Context = { params: Promise<{ cashierId: string }> };

function validOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host")?.trim().toLowerCase();
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    return ["http:", "https:"].includes(parsed.protocol) && parsed.host.toLowerCase() === host;
  } catch { return false; }
}

export async function PATCH(request: NextRequest, context: Context) {
  if (!validOrigin(request)) return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  const actor = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!actor) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  if (actor.role !== "ADMIN" || actor.mustChangePassword) return NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers });

  const { cashierId } = await context.params;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400, headers }); }
  const parsed = parsePixKeyInput(body);
  if (!parsed) return NextResponse.json({ error: "Informe uma chave Pix e um tipo válidos." }, { status: 400, headers });

  try {
    const saved = await authPrisma.$transaction(async (tx) => {
      const cashier = await tx.user.findUnique({
        where: { id: cashierId },
        select: { id: true, role: true, status: true, username: true },
      });
      if (!cashier || cashier.role !== "CASHIER") throw new Error("CASHIER_NOT_FOUND");
      if (cashier.status !== "ACTIVE") throw new Error("CASHIER_INACTIVE");
      await tx.user.update({
        where: { id: cashier.id },
        data: {
          pixKeyEncrypted: encryptStorePixKey(parsed.pixKey),
          pixKeyType: parsed.pixKeyType,
          pixKeyMasked: maskPixKey(parsed.pixKey),
        },
      });
      await tx.auditEvent.create({
        data: {
          actorId: actor.id,
          action: "CASHIER_PIX_KEY_REGISTERED",
          entityType: "User",
          entityId: cashier.id,
          metadata: { username: cashier.username, pixKeyMasked: maskPixKey(parsed.pixKey), pixKeyType: parsed.pixKeyType },
        },
      });
      return { cashierId: cashier.id, pixKeyMasked: maskPixKey(parsed.pixKey), pixKeyType: parsed.pixKeyType };
    }, { isolationLevel: "Serializable" });
    return NextResponse.json({ success: true, ...saved }, { headers });
  } catch (error) {
    if (error instanceof Error && error.message === "CASHIER_NOT_FOUND") return NextResponse.json({ error: "Vendedor não encontrado." }, { status: 404, headers });
    if (error instanceof Error && error.message === "CASHIER_INACTIVE") return NextResponse.json({ error: "O cadastro do Vendedor está inativo." }, { status: 409, headers });
    return NextResponse.json({ error: "Não foi possível cadastrar a chave Pix do Vendedor." }, { status: 500, headers });
  }
}
