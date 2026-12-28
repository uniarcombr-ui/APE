import { AreaShell } from "@/components/area-shell";
import { AdminStoreManager } from "@/components/admin/admin-store-manager";
import { AdminSharedCouponDrawConfig } from "@/components/admin/admin-shared-coupon-draw-config";
import { AdminBenefitsOverview } from "@/components/admin/admin-benefits-overview";
import { AdminCouponMonitor } from "@/components/admin/admin-coupon-monitor";
import { AdminUnpaidPrizeDashboard } from "@/components/admin/admin-unpaid-prize-dashboard";
import { AdminCashierManager } from "@/components/admin/admin-cashier-manager";
import { AdminGameSimulator } from "@/components/admin/admin-game-simulator";
import { AdminPrizeRules } from "@/components/admin/admin-prize-rules";
import { AdminPaymentRequests } from "@/components/admin/admin-payment-requests";
import { AdminCashierRemittances } from "@/components/admin/admin-cashier-remittances";
import { requireRole } from "@/lib/auth/require-role";
import { authPrisma } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await requireRole("ADMIN");
  const sharedConfig = await authPrisma.couponDrawConfig.findUnique({ where: { id: "global" } });

  return (
    <AreaShell title="Administrador Geral" username={user.username} description="Gestão integrada dos produtos APE.">
      <div className="admin-page-layout">
        <div className="admin-accordion-list">
          <details className="admin-accordion" open>
            <summary>
              <span>Gestão compartilhada de cambistas</span>
              <span className="admin-accordion-description">Uma conta por cambista, acesso aos dois produtos e várias maquininhas.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminCashierManager mode="create" />
              <AdminCashierManager mode="manage" />
            </div>
          </details>

          <details className="admin-accordion">
            <summary>
              <span>Pix Prêmio — visão geral</span>
              <span className="admin-accordion-description">Indicadores, títulos emitidos e acompanhamento da operação.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminBenefitsOverview />
              <AdminCouponMonitor />
            </div>
          </details>

          <details className="admin-accordion">
            <summary>
              <span>Pix Prêmio — fila e grupos</span>
              <span className="admin-accordion-description">Configuração da fila global compartilhada entre as lojas.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminSharedCouponDrawConfig initialConfig={sharedConfig ? {
                batchSize: sharedConfig.batchSize,
                winnersPerBatch: sharedConfig.winnersPerBatch,
                version: sharedConfig.version,
                updatedAt: sharedConfig.updatedAt.toISOString(),
              } : null} />
            </div>
          </details>

          <details className="admin-accordion">
            <summary>
              <span>Pix Prêmio — repasses dos cambistas</span>
              <span className="admin-accordion-description">Cobranças de dinheiro em espécie, confirmação integral e desbloqueio do Pix Prêmio.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminCashierRemittances productCode="PIX_PREMIO" />
            </div>
          </details>

          <details className="admin-accordion">
            <summary>
              <span>Pix Prêmio — lojas</span>
              <span className="admin-accordion-description">Cadastro e administração das lojas participantes.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminStoreManager />
            </div>
          </details>

          <details className="admin-accordion">
            <summary>
              <span>Super Sena — prêmios e solicitações</span>
              <span className="admin-accordion-description">Acompanhamento de prêmios numéricos, pagamentos e revisão.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminUnpaidPrizeDashboard />
              <AdminPaymentRequests />
            </div>
          </details>

          <details className="admin-accordion">
            <summary>
              <span>Super Sena — repasses dos cambistas</span>
              <span className="admin-accordion-description">Cobranças Pix, confirmação de repasses e conciliação.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminCashierRemittances productCode="SUPER_SENA" />
            </div>
          </details>

          <details className="admin-accordion">
            <summary>
              <span>Super Sena — regras e simulador</span>
              <span className="admin-accordion-description">Multiplicadores e simulação de sustentabilidade do produto.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminPrizeRules />
              <AdminGameSimulator />
            </div>
          </details>
        </div>
      </div>
    </AreaShell>
  );
}
