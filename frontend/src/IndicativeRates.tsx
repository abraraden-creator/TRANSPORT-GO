export function IndicativeRates() {
  return (
    <section aria-label="Barème indicatif" className="local-service-note">
      <h2 className="font-semibold">Tarifs indicatifs en francs djiboutiens</h2>
      <dl className="mt-3 space-y-2">
        <div className="flex flex-wrap justify-between gap-2">
          <dt>À l’intérieur de la capitale</dt>
          <dd className="font-semibold">15 000 FDJ</dd>
        </div>
        <div className="flex flex-wrap justify-between gap-2">
          <dt>Hors de la capitale</dt>
          <dd className="font-semibold">30 000 FDJ</dd>
        </div>
      </dl>
      <p className="mt-3 text-sm">
        Ces montants sont des repères. Le transporteur précise le prix dans son offre selon le
        trajet et le chargement. Le prix final est celui de l’offre acceptée par le client.
      </p>
    </section>
  );
}
