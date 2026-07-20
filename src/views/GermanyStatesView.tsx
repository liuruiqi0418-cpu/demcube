interface GermanyStatesViewProps {
  onBack: () => void;
}

export default function GermanyStatesView({ onBack }: GermanyStatesViewProps) {
  return (
    <section
      className="map-control-overlay state-view"
      aria-labelledby="germany-state-title"
    >
      <button type="button" className="back-button" onClick={onBack}>
        Back
      </button>
    </section>
  );
}
