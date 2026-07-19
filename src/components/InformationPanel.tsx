import { countryAvailability, countryLevelDefinition } from "../data/mockMetadata";
import type { HierarchyLevel } from "../types/dem";

interface InformationPanelProps {
  level: HierarchyLevel;
}

export default function InformationPanel({ level }: InformationPanelProps) {
  return (
    <aside className="information-panel">
      <h2>Current Level</h2>
      {level === "country" ? (
        <>
          <p className="level-label">European country overview</p>
          <p>{countryLevelDefinition}</p>
          <ul className="country-list">
            {countryAvailability.map((country) => (
              <li key={country.id}>
                <span>{country.name}</span>
                <strong>DEM available</strong>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p className="level-label">Germany federal-state placeholder</p>
          <p>
            The next milestone will introduce state boundaries and mock ALS
            layers for selected German federal states.
          </p>
        </>
      )}
    </aside>
  );
}
