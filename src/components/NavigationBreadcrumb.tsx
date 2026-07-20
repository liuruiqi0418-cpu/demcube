import type { HierarchyLevel } from "../types/dem";

interface NavigationBreadcrumbProps {
  level: HierarchyLevel;
}

export default function NavigationBreadcrumb({
  level,
}: NavigationBreadcrumbProps) {
  return (
    <nav className="breadcrumb" aria-label="Hierarchy level">
      <span className="breadcrumb-item active">Europe</span>
      {(level === "state" ||
        level === "subregion" ||
        level === "terrain") && (
        <>
          <span className="breadcrumb-separator">&gt;</span>
          <span className="breadcrumb-item active">Germany</span>
        </>
      )}
      {(level === "subregion" || level === "terrain") && (
        <>
          <span className="breadcrumb-separator">&gt;</span>
          <span className="breadcrumb-item active">Baden-Wuerttemberg</span>
        </>
      )}
      {level === "terrain" && (
        <>
          <span className="breadcrumb-separator">&gt;</span>
          <span className="breadcrumb-item active">Terrain View</span>
        </>
      )}
    </nav>
  );
}
