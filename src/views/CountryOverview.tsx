import MapView from "../components/MapView";

interface CountryOverviewProps {
  onSelectGermany: () => void;
}

export default function CountryOverview({
  onSelectGermany,
}: CountryOverviewProps) {
  return (
    <div className="country-overview">
      <MapView onSelectGermany={onSelectGermany} />
    </div>
  );
}
