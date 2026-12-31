import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";
import { encryptStorePixKey } from "@/lib/wallet/store-pix-key";
import { maskPixKey, parsePixKeyInput } from "@/lib/wallet/pix-key";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };
type RouteContext = { params: Promise<{ storeId: string }> };

const updateSchema = z.object({
  storePixKey: z.string().trim().min(3).max(200),
  storePixKeyType: z.enum(["CPF", "CNPJ", "EMAIL", "PHONE", "EVP"]),
  storePixKeyOwnershipConfirmed: z.boolean(),
}).strict();

export async function PATCH(request: NextRequest, context: RouteContext) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  try {
    const parsedOrigin = new URL(origin);
    if (![ "http:", "https:" ].includes(parsedOrigin.protocol) || parsedOrigin.host.toLowerCase() !== host.toLowerCase()) {
      return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
    }
  } catch {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  }

  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  if (user.role !== "ADMIN" || user.mustChangePassword) return NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers });

  const { storeId } = await context.params;
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(storeId)) return NextResponse.json({ error: "Loja não encontrada." }, { status: 404, headers });

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400, headers }); }
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Informe a chave Pix, o tipo e a confirmação de titularidade." }, { status: 400, headers });
  const pix = parsePixKeyInput({ pixKey: parsed.data.storePixKey, pixKeyType: parsed.data.storePixKeyType });
  if (!pix) return NextResponse.json({ error: "A chave Pix não corresponde ao tipo informado." }, { status: 400, headers });

  try {
    const store = await authPrisma.$transaction(async (tx) => {
      const existing = await tx.store.findUnique({ where: { id: storeId }, select: { id: true, name: true } });
      if (!existing) throw new Error("STORE_NOT_FOUND");
      const previous = await tx.storePixKey.findUnique({ where: { storeId }, select: { keyMasked: true } });
      const saved = await tx.storePixKey.upsert({
        where: { storeId },
        create: {
          storeId, keyCiphertext: encryptStorePixKey(pix.pixKey), keyMasked: maskPixKey(pix.pixKey),
          keyType: pix.pixKeyType, validatedAt: parsed.data.storePixKeyOwnershipConfirmed ? new Date() : null,
        },
        update: {
          keyCiphertext: encryptStorePixKey(pix.pixKey), keyMasked: maskPixKey(pix.pixKey),
          keyType: pix.pixKeyType, validatedAt: parsed.data.storePixKeyOwnershipConfirmed ? new Date() : null,
        },
        select: { keyMasked: true, keyType: true, validatedAt: true },
      });
      await tx.auditEvent.create({ data: {
        actorId: user.id, action: "STORE_PIX_KEY_UPDATED", entityType: "Store", entityId: existing.id,
        metadata: {
          storeName: existing.name, previousKeyMasked: previous?.keyMasked ?? null,
          newKeyMasked: saved.keyMasked, keyType: saved.keyType,
          ownershipVerified: Boolean(parsed.data.storePixKeyOwnershipConfirmed),
        },
      } });
      return { id: existing.id, name: existing.name, storePixKey: { keyMasked: saved.keyMasked, keyType: saved.keyType, validated: Boolean(saved.validatedAt) } };
    });
    return NextResponse.json({ store }, { headers });
  } catch (error) {
    if (error instanceof Error && error.message === "STORE_NOT_FOUND") return NextResponse.json({ error: "Loja não encontrada." }, { status: 404, headers });
    return NextResponse.json({ error: "Não foi possível atualizar a chave Pix da loja." }, { status: 500, headers });
  }
}
