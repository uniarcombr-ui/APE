import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";
import { hashPassword } from "@/lib/auth/password";
import { encryptStorePixKey } from "@/lib/wallet/store-pix-key";
import { maskPixKey, parsePixKeyInput } from "@/lib/wallet/pix-key";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };

const schema = z.object({
  fullName: z.string().trim().min(3).max(120),
  username: z.string().trim().min(3).max(24).regex(/^[A-Za-z0-9_.-]+$/),
  password: z.string().min(6).max(1024),
  whatsapp: z.string().trim().min(10).max(24),
  storeId: z.string().trim().min(1).max(128),
  pixKey: z.string().trim().min(3).max(200),
  pixKeyType: z.enum(["CPF", "CNPJ", "EMAIL", "PHONE", "EVP"]),
}).strict();

function validOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host")?.trim().toLowerCase();
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    return ["http:", "https:"].includes(parsed.protocol) && parsed.host.toLowerCase() === host;
  } catch { return false; }
}

async function requireAdmin(request: NextRequest) {
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return { response: NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers }) };
  if (user.role !== "ADMIN" || user.mustChangePassword) return { response: NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers }) };
  return { user };
}

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if ("response" in auth) return auth.response;
  try {
    const [cashiers, stores] = await Promise.all([
      authPrisma.user.findMany({
        where: { role: "CASHIER" },
        select: { id: true, username: true, fullName: true, whatsapp: true, status: true, storeId: true, store: { select: { name: true } }, pixKeyMasked: true, pixKeyType: true, createdAt: true },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      }),
      authPrisma.store.findMany({
        where: { status: "ACTIVE" },
        select: { id: true, name: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      }),
    ]);
    return NextResponse.json({
      cashiers: cashiers.map((cashier) => ({ ...cashier, createdAt: cashier.createdAt.toISOString() })),
      stores,
    }, { headers });
  } catch {
    return NextResponse.json({ error: "Não foi possível consultar os Vendedores." }, { status: 500, headers });
  }
}

export async function POST(request: NextRequest) {
  if (!validOrigin(request)) return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  const auth = await requireAdmin(request);
  if ("response" in auth) return auth.response;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400, headers }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Confira os dados do Vendedor e a chave Pix." }, { status: 400, headers });
  const whatsapp = parsed.data.whatsapp.replace(/\D/g, "");
  if (whatsapp.length < 10 || whatsapp.length > 15) return NextResponse.json({ error: "Informe um WhatsApp válido com DDD." }, { status: 400, headers });
  const pix = parsePixKeyInput({ pixKey: parsed.data.pixKey, pixKeyType: parsed.data.pixKeyType });
  if (!pix) return NextResponse.json({ error: "A chave Pix não corresponde ao tipo informado." }, { status: 400, headers });

  try {
    const passwordHash = await hashPassword(parsed.data.password);
    const username = parsed.data.username.toLowerCase();
    const cashier = await authPrisma.$transaction(async (tx) => {
      const store = await tx.store.findUnique({ where: { id: parsed.data.storeId }, select: { id: true, status: true } });
      if (!store || store.status !== "ACTIVE") throw new Error("CASHIER_STORE_NOT_ACTIVE");
      const created = await tx.user.create({
        data: {
          username, fullName: parsed.data.fullName, whatsapp, passwordHash, storeId: store.id,
          role: "CASHIER", status: "ACTIVE", mustChangePassword: true,
          pixKeyEncrypted: encryptStorePixKey(pix.pixKey),
          pixKeyType: pix.pixKeyType,
          pixKeyMasked: maskPixKey(pix.pixKey),
        },
        select: { id: true, username: true, fullName: true, whatsapp: true, status: true, pixKeyMasked: true, pixKeyType: true, createdAt: true },
      });
      await tx.auditEvent.create({
        data: {
          actorId: auth.user.id, action: "CASHIER_CREATED", entityType: "User", entityId: created.id,
          metadata: { username: created.username, fullName: created.fullName, whatsapp: created.whatsapp, storeId: store.id, pixKeyMasked: created.pixKeyMasked, pixKeyType: created.pixKeyType },
        },
      });
      return created;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return NextResponse.json({ cashier: { ...cashier, createdAt: cashier.createdAt.toISOString() } }, { status: 201, headers });
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
    if (error instanceof Error && error.message === "CASHIER_STORE_NOT_ACTIVE") {
      return NextResponse.json({ error: "Selecione uma loja ativa para vincular o Vendedor." }, { status: 400, headers });
    }
    if (code === "P2002") return NextResponse.json({ error: "Esse nome de usuário já está em uso." }, { status: 409, headers });
    const requestId = randomUUID();
    console.error("[admin-cashier-create] failed", { requestId, errorName: error instanceof Error ? error.name : "UnknownError" });
    return NextResponse.json({ error: "Não foi possível cadastrar o Vendedor.", reference: requestId }, { status: 500, headers });
  }
}
