import { AreaShell } from "@/components/area-shell";
import { AdminStoreManager } from "@/components/admin/admin-store-manager";
import { AdminCashierManager } from "@/components/admin/admin-cashier-manager";
import { AdminSharedCouponDrawConfig } from "@/components/admin/admin-shared-coupon-draw-config";
import { AdminBenefitsOverview } from "@/components/admin/admin-benefits-overview";
import { AdminCouponMonitor } from "@/components/admin/admin-coupon-monitor";
import { AdminCashierRemittances } from "@/components/admin/admin-cashier-remittances";
import { AdminRoundManager } from "@/components/admin/admin-round-manager";
import { AdminPrizeRules } from "@/components/admin/admin-prize-rules";
import { AdminProductPricing } from "@/components/admin/admin-product-pricing";
import { DEFAULT_PRODUCT_PRICING, parseProductPricing } from "@/domain/product-pricing";
import { AdminPrizePayout } from "@/components/admin/admin-prize-payout";
import { AdminUnpaidPrizeDashboard } from "@/components/admin/admin-unpaid-prize-dashboard";
import { AdminPaymentReconciliation } from "@/components/admin/admin-payment-reconciliation";
import { requireRole } from "@/lib/auth/require-role";
import { authPrisma } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await requireRole("ADMIN");
  const sharedConfig = await authPrisma.couponDrawConfig.findUnique({ where: { id: "global" } });
  const pricingSetting = await authPrisma.setting.findUnique({ where: { key: "product_pricing" } });
  let initialPricing = DEFAULT_PRODUCT_PRICING;
  if (pricingSetting) { try { initialPricing = parseProductPricing(JSON.parse(pricingSetting.value)) ?? DEFAULT_PRODUCT_PRICING; } catch { initialPricing = DEFAULT_PRODUCT_PRICING; } }

  return (
    <AreaShell title="Administrador Geral" username={user.username} description="Gestão da plataforma APE.">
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
              <span>Valores dos produtos</span>
              <span className="admin-accordion-description">Editar o valor do título Pix Prêmio e da jogada Super Sena.</span>
            </summary>
            <div className="admin-accordion-content"><AdminProductPricing initialPricing={initialPricing} /></div>
          </details>

          <details className="admin-accordion">
            <summary>
              <span>Tamanho do grupo global Pix Prêmio</span>
              <span className="admin-accordion-description">Definir a quantidade de títulos e de ganhadores por grupo compartilhado; o grupo preserva o snapshot configurado na criação.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminSharedCouponDrawConfig initialConfig={sharedConfig ? { batchSize: sharedConfig.batchSize, winnersPerBatch: sharedConfig.winnersPerBatch, version: sharedConfig.version, updatedAt: sharedConfig.updatedAt.toISOString() } : null} />
            </div>
          </details>

          <details className="admin-accordion">
            <summary>
              <span>Super Sena · Resgates de prêmios</span>
              <span className="admin-accordion-description">Acompanhar solicitações de resgate e confirmação automática das transferências.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminPrizePayout />
              <AdminUnpaidPrizeDashboard />
            </div>
          </details>

          <details className="admin-accordion">
            <summary>
              <span>Super Sena · Regras de premiação</span>
              <span className="admin-accordion-description">Consultar os multiplicadores fixos das cinco categorias premiadas.</span>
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
              <span>Conciliação de pagamentos Pix</span>
              <span className="admin-accordion-description">Revisar pagamentos confirmados pelo provedor que não puderam ser concluídos automaticamente.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminPaymentReconciliation />
            </div>
          </details>

          <details className="admin-accordion">
            <summary>
              <span>Repasses dos cambistas</span>
              <span className="admin-accordion-description">Acompanhar repasses consolidados dos cambistas e confirmar recebimentos presenciais integrais.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminCashierRemittances />
            </div>
          </details>

          <details className="admin-accordion">
            <summary>
              <span>Vendedores</span>
              <span className="admin-accordion-description">Criar contas operacionais e cadastrar a chave Pix usada no saque integral.</span>
            </summary>
            <div className="admin-accordion-content"><AdminCashierManager /></div>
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
