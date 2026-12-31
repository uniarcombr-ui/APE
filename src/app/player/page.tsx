import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/require-role";
import { SiteHeader } from "@/components/site-header";
import { PlayerDashboard } from "@/components/player/player-dashboard";

export const metadata: Metadata = {
  title: "Área do Jogador | APE",
  description: "Consulte suas compras, participações, resultados e prêmios.",
};

export const dynamic = "force-dynamic";

export default async function PlayerPage() {
  await requireRole("PLAYER");
  return <>
    <SiteHeader />
    <PlayerDashboard />
  </>;
}
