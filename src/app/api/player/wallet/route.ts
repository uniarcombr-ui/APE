import { NextRequest, NextResponse } from "next/server";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";
import { encryptPixKey } from "@/lib/wallet/pix-key-encryption";
import { maskPixKey, parsePixKeyInput } from "@/lib/wallet/pix-key";
import { requestWalletWithdrawal } from "@/modules/wallet/request-withdrawal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };

export async function GET(request: NextRequest) {
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  if (user.role !== "PLAYER" || user.mustChangePassword) {
    return NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers });
  }

  try {
    const now = new Date();
    const [available, locked, entries, withdrawals, owner] = await Promise.all([
      authPrisma.ledgerEntry.aggregate({
        where: { userId: user.id, OR: [{ availableAt: null }, { availableAt: { lte: now } }] },
        _sum: { amountCents: true },
      }),
      authPrisma.ledgerEntry.aggregate({
        where: { userId: user.id, availableAt: { gt: now } },
        _sum: { amountCents: true },
      }),
      authPrisma.ledgerEntry.findMany({
        where: { userId: user.id },
        select: {
          id: true, type: true, amountCents: true, productCode: true,
          description: true, availableAt: true, createdAt: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 100,
      }),
      authPrisma.withdrawal.findMany({
        where: { userId: user.id },
        select: {
          id: true, amountCents: true, status: true, pixKeyMasked: true,
          providerTransferStatus: true, providerTransferFailureReason: true,
          createdAt: true, updatedAt: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 50,
      }),
      authPrisma.user.findUnique({ where: { id: user.id }, select: { pixKeyMasked: true, pixKeyType: true, withdrawalBlockedUntil: true } }),
    ]);

    return NextResponse.json({
      pixKeyMasked: owner?.pixKeyMasked ?? null,
      pixKeyType: owner?.pixKeyType ?? null,
      withdrawalBlockedUntil: owner?.withdrawalBlockedUntil?.toISOString() ?? null,
      availableCents: available._sum.amountCents ?? 0,
      lockedCents: locked._sum.amountCents ?? 0,
      entries: entries.map((entry) => ({
        ...entry,
        availableAt: entry.availableAt?.toISOString() ?? null,
        createdAt: entry.createdAt.toISOString(),
      })),
      withdrawals: withdrawals.map((withdrawal) => ({
        ...withdrawal,
        createdAt: withdrawal.createdAt.toISOString(),
        updatedAt: withdrawal.updatedAt.toISOString(),
      })),
    }, { headers });
  } catch {
    return NextResponse.json({ error: "Não foi possível consultar a carteira do Jogador." }, { status: 500, headers });
  }
}

export async function PATCH(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host")?.trim().toLowerCase();
  if (!origin || !host) return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  try {
    const parsedOrigin = new URL(origin);
    if (!["http:", "https:"].includes(parsedOrigin.protocol) || parsedOrigin.host.toLowerCase() !== host) {
      return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
    }
  } catch {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  }

  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  if (user.role !== "PLAYER" || user.mustChangePassword) return NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers });

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400, headers }); }
  const input = parsePixKeyInput(body);
  if (!input) return NextResponse.json({ error: "Informe uma chave Pix e um tipo válidos." }, { status: 400, headers });

  try {
    const pixKeyMasked = maskPixKey(input.pixKey);
    await authPrisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          pixKeyEncrypted: encryptPixKey(input.pixKey),
          pixKeyType: input.pixKeyType,
          pixKeyMasked,
        },
      });
      await tx.auditEvent.create({
        data: {
          actorId: user.id,
          action: "PLAYER_PIX_KEY_UPDATED",
          entityType: "User",
          entityId: user.id,
          metadata: { pixKeyMasked, pixKeyType: input.pixKeyType },
        },
      });
    });
    return NextResponse.json({ success: true, pixKeyMasked, pixKeyType: input.pixKeyType }, { headers });
  } catch {
    return NextResponse.json({ error: "Não foi possível salvar a chave Pix." }, { status: 500, headers });
  }
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host")?.trim().toLowerCase();
  if (!origin || !host) return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  try {
    const parsedOrigin = new URL(origin);
    if (!["http:", "https:"].includes(parsedOrigin.protocol) || parsedOrigin.host.toLowerCase() !== host) {
      return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
    }
  } catch {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 403, headers });
  }

  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers });
  if (user.role !== "PLAYER" || user.mustChangePassword) return NextResponse.json({ error: "Acesso não permitido." }, { status: 403, headers });

  try {
    const withdrawal = await requestWalletWithdrawal(user.id, "PLAYER");
    return NextResponse.json({
      success: true,
      withdrawal,
      message: withdrawal.status === "FAILED"
        ? "O Asaas recusou a transferência. O valor foi devolvido à sua carteira."
        : "Saque encaminhado ao Asaas. A confirmação será atualizada após retorno do banco.",
    }, { status: 202, headers });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "INSUFFICIENT_AVAILABLE_BALANCE") return NextResponse.json({ error: "Não há saldo disponível para sacar." }, { status: 409, headers });
    if (code === "PIX_KEY_NOT_REGISTERED") return NextResponse.json({ error: "Cadastre sua chave Pix antes de solicitar o saque." }, { status: 409, headers });
    if (code === "WITHDRAWAL_ALREADY_IN_PROGRESS") return NextResponse.json({ error: "Já existe um saque em processamento." }, { status: 409, headers });
    if (code === "WITHDRAWAL_TEMPORARILY_BLOCKED") return NextResponse.json({ error: "Saques temporariamente bloqueados. Tente novamente após o prazo informado." }, { status: 423, headers });
    return NextResponse.json({ error: "Não foi possível solicitar o saque." }, { status: 500, headers });
  }
}
