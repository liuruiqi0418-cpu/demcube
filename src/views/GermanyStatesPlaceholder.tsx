interface GermanyStatesPlaceholderProps {
  onBack: () => void;
}

export default function GermanyStatesPlaceholder({
  onBack,
}: GermanyStatesPlaceholderProps) {
  return (
    <section className="placeholder-view" aria-labelledby="germany-state-title">
      <button type="button" className="back-button" onClick={onBack}>
        Back
      </button>
      <div className="placeholder-content">
        <p className="eyebrow">Next hierarchy level</p>
        <h2 id="germany-state-title">Germany — Federal State Level</h2>
        <p>
          This placeholder confirms the drill-down from the country-level DEM
          availability cube into Germany. State geometries and mock ALS layers
          will be introduced in a later milestone.
        </p>
      </div>
    </section>
  );
}
