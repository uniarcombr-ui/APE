"use client";

export function StoreExpiredCouponClaims() {
  return (
    <section className="feature-card" aria-labelledby="store-expired-coupon-claims-heading">
      <span className="feature-label">Prêmios</span>
      <h2 id="store-expired-coupon-claims-heading">Prazo de resgate</h2>
      <p className="store-compact-note">
        O ganhador tem sete dias corridos após a publicação do resultado para solicitar o prêmio.
        Depois desse prazo, o prêmio não resgatado fica destinado à plataforma APE e não pode ser
        solicitado pela loja.
      </p>
    </section>
  );
}
