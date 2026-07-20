interface BadenWuerttembergSubregionsViewProps {
  onBack: () => void;
}

export default function BadenWuerttembergSubregionsView({
  onBack,
}: BadenWuerttembergSubregionsViewProps) {
  return (
    <section
      className="map-control-overlay subregion-view"
      aria-labelledby="bw-subregion-title"
    >
      <button type="button" className="back-button" onClick={onBack}>
        Back
      </button>
    </section>
  );
}
