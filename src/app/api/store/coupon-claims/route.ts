import { NextRequest, NextResponse } from "next/server";
import { authPrisma, getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };

async function requireStoreAdmin(request: NextRequest) {
  const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return { response: NextResponse.json({ error: "É necessário entrar na conta." }, { status: 401, headers }), user: null, store: null };
  if (user.role !== "STORE_ADMIN" || user.status !== "ACTIVE" || user.mustChangePassword) {
    return { response: NextResponse.json({ error: "Somente o administrador ativo da loja pode solicitar este saque." }, { status: 403, headers }), user: null, store: null };
  }
  const store = await authPrisma.store.findUnique({
    where: { adminUserId: user.id },
    select: { id: true, status: true },
  });
  if (!store || store.status !== "ACTIVE") {
    return { response: NextResponse.json({ error: "Loja não encontrada ou inativa." }, { status: 403, headers }), user: null, store: null };
  }
  return { response: null, user, store };
}

export async function GET(request: NextRequest) {
  const auth = await requireStoreAdmin(request);
  if (auth.response) return auth.response;
  try {
    const [coupons, pixKey] = await Promise.all([
      authPrisma.coupon.findMany({
        where: { storeId: auth.store.id, status: { in: ["STORE_CLAIMABLE", "STORE_REDEEMED"] }, batch: { prizeRuleVersion: { in: [3, 4] } } },
        orderBy: [{ customerRedemptionDeadline: "asc" }, { issuedAt: "asc" }],
        take: 100,
        select: {
          id: true,
          status: true,
          customerRedemptionDeadline: true,
          batch: { select: { sequenceNumber: true, prizePerWinnerCents: true } },
          payout: {
            select: {
              id: true, kind: true, status: true, providerStatus: true, amountCents: true,
              pixKeyMasked: true, requestedAt: true, paidAt: true,
              receipt: { select: { receiptCode: true, version: true, snapshot: true, createdAt: true } },
            },
          },
        },
      }),
      authPrisma.storePixKey.findUnique({
        where: { storeId: auth.store.id },
        select: { keyMasked: true, keyType: true, validatedAt: true },
      }),
    ]);
    return NextResponse.json({
      storePix: {
        validated: Boolean(pixKey?.validatedAt),
        destinationMasked: pixKey?.validatedAt ? pixKey.keyMasked : null,
        keyType: pixKey?.validatedAt ? pixKey.keyType : null,
      },
      coupons: coupons.map((coupon) => ({
        id: coupon.id,
        status: coupon.status,
        amountCents: coupon.batch.prizePerWinnerCents ?? 0,
        deadline: coupon.customerRedemptionDeadline?.toISOString() ?? null,
        batchNumber: coupon.batch.sequenceNumber,
        payout: coupon.payout ? {
          id: coupon.payout.id,
          kind: coupon.payout.kind,
          status: coupon.payout.status,
          providerStatus: coupon.payout.providerStatus,
          amountCents: coupon.payout.amountCents,
          destinationMasked: coupon.payout.pixKeyMasked,
          requestedAt: coupon.payout.requestedAt?.toISOString() ?? null,
          paidAt: coupon.payout.paidAt?.toISOString() ?? null,
          receipt: coupon.payout.receipt ? {
            receiptCode: coupon.payout.receipt.receiptCode,
            version: coupon.payout.receipt.version,
            snapshot: coupon.payout.receipt.snapshot,
            createdAt: coupon.payout.receipt.createdAt.toISOString(),
          } : null,
        } : null,
      })),
    }, { headers });
  } catch {
    return NextResponse.json({ error: "Não foi possível consultar os prêmios liberados para a loja." }, { status: 500, headers });
  }
}

export async function POST(_request: NextRequest) {
  return NextResponse.json({
    error: "O resgate de prêmios expirados pela loja foi descontinuado. Após sete dias, o valor não resgatado permanece destinado à plataforma APE.",
  }, { status: 410, headers });
}
