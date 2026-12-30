import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Manual registration of an externally executed prize transfer is retired.
 * Prize payments must be initiated and confirmed by the platform's provider
 * integration; an administrator cannot mark an off-platform Pix as paid.
 */
export async function POST(_request: NextRequest) {
  return NextResponse.json({
    error: "A confirmação manual de transferência externa foi desativada. O pagamento do prêmio deve ser iniciado e confirmado pela integração Pix da plataforma.",
    code: "PRIZE_PROVIDER_TRANSFER_REQUIRED",
  }, {
    status: 410,
    headers: { "Cache-Control": "no-store, private" },
  });
}
