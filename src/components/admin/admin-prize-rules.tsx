import { APPROVED_NUMERIC_PRIZE_MULTIPLIERS } from "@/domain/numeric-prize-rules";

const fields = [
  { key: "tens", label: "Dezena", digits: "2 últimos algarismos" },
  { key: "hundreds", label: "Centena", digits: "3 últimos algarismos" },
  { key: "milhar", label: "Milhar", digits: "4 últimos algarismos" },
  { key: "quina", label: "Quina", digits: "5 últimos algarismos" },
  { key: "sena", label: "Sena", digits: "6 algarismos" },
] as const;

export function AdminPrizeRules() {
  return <section className="feature-card" aria-labelledby="admin-prize-rules-heading">
    <span className="feature-label">Regras fixas do produto</span>
    <h2 id="admin-prize-rules-heading">Multiplicadores de prêmios</h2>
    <p>Os multiplicadores são regras fixas da Super Sena e não podem ser alterados pelo painel administrativo. O Administrador Geral pode editar somente o valor da jogada Super Sena, o valor do título Pix Prêmio e o tamanho do grupo Pix Prêmio.</p>
    <div className="admin-round-create" aria-label="Multiplicadores fixos da Super Sena">
      {fields.map((field) => <div key={field.key} className="admin-prize-rule-row">
        <strong>{field.label}</strong>
        <span>{field.digits}</span>
        <strong>{APPROVED_NUMERIC_PRIZE_MULTIPLIERS[field.key].toLocaleString("pt-BR")}×</strong>
      </div>)}
    </div>
    <p className="note-inline">Cada aposta paga somente a faixa de maior precisão acertada. Os multiplicadores aplicados a uma aposta ficam gravados no snapshot e não são alterados retroativamente.</p>
  </section>;
}
