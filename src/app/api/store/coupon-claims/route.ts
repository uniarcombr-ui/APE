import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };
const retired = {
  error: "O resgate de prêmios pela loja foi descontinuado. O ganhador tem sete dias corridos após a publicação do resultado; depois desse prazo, o prêmio não resgatado fica destinado à plataforma APE.",
};

export async function GET(_request: NextRequest) {
  return NextResponse.json(retired, { status: 410, headers });
}

export async function POST(_request: NextRequest) {
  return NextResponse.json(retired, { status: 410, headers });
}
