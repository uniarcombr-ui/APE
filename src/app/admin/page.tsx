import { AreaShell } from "@/components/area-shell";
import { AdminStoreManager } from "@/components/admin/admin-store-manager";
import { AdminSharedCouponDrawConfig } from "@/components/admin/admin-shared-coupon-draw-config";
import { AdminBenefitsOverview } from "@/components/admin/admin-benefits-overview";
import { AdminCouponMonitor } from "@/components/admin/admin-coupon-monitor";
import { AdminCashierRemittances } from "@/components/admin/admin-cashier-remittances";
import { AdminRoundManager } from "@/components/admin/admin-round-manager";
import { AdminPrizeRules } from "@/components/admin/admin-prize-rules";
import { AdminPrizePayout } from "@/components/admin/admin-prize-payout";
import { AdminUnpaidPrizeDashboard } from "@/components/admin/admin-unpaid-prize-dashboard";
import { requireRole } from "@/lib/auth/require-role";
import { authPrisma } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await requireRole("ADMIN");
  const sharedConfig = await authPrisma.couponDrawConfig.findUnique({ where: { id: "global" } });

  return (
    <AreaShell title="Administrador Geral" username={user.username} description="Gestão da plataforma Meu Vale Pix.">
      <div className="admin-page-layout">
        <div className="admin-accordion-list">
          <details className="admin-accordion">
            <summary>
              <span>Visão geral da plataforma</span>
              <span className="admin-accordion-description">Indicadores gerais e resumo da operação.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminBenefitsOverview />
            </div>
          </details>

          <details className="admin-accordion">
            <summary>
              <span>Cupons e premiações</span>
              <span className="admin-accordion-description">Consultar cupons, acompanhar resultados e premiações.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminCouponMonitor />
            </div>
          </details>

          <details className="admin-accordion">
            <summary>
              <span>Configuração dos lotes compartilhados</span>
              <span className="admin-accordion-description">Definir a quantidade de cupons e ganhadores dos lotes compartilhados.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminSharedCouponDrawConfig initialConfig={sharedConfig ? { batchSize: sharedConfig.batchSize, winnersPerBatch: sharedConfig.winnersPerBatch, version: sharedConfig.version, updatedAt: sharedConfig.updatedAt.toISOString() } : null} />
            </div>
          </details>

          <details className="admin-accordion">
            <summary>
              <span>Super Sena · Prêmios pendentes</span>
              <span className="admin-accordion-description">Conferir prêmios, solicitações Pix e registrar pagamentos confirmados.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminPrizePayout />
              <AdminUnpaidPrizeDashboard />
            </div>
          </details>

          <details className="admin-accordion">
            <summary>
              <span>Super Sena · Regras de premiação</span>
              <span className="admin-accordion-description">Consultar e configurar os multiplicadores das cinco categorias premiadas.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminPrizeRules />
            </div>
          </details>

          <details className="admin-accordion">
            <summary>
              <span>Super Sena · Rodadas e resultados</span>
              <span className="admin-accordion-description">Acompanhar as rodadas de 15 minutos, fechar apostas e consultar resultados.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminRoundManager />
            </div>
          </details>

          <details className="admin-accordion">
            <summary>
              <span>Repasses dos cambistas</span>
              <span className="admin-accordion-description">Acompanhar repasses pendentes do Super Sena e confirmar recebimentos presenciais integrais.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminCashierRemittances />
            </div>
          </details>

          <details className="admin-accordion">
            <summary>
              <span>Lojas e administradores</span>
              <span className="admin-accordion-description">Cadastrar lojas, gerenciar administradores e ajustar regras operacionais.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminStoreManager />
            </div>
          </details>
        </div>
      </div>
    </AreaShell>
  );
}
