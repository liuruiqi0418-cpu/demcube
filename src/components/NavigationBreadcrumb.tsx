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
      {(level === "germany-states" ||
        level === "bw-subregions") && (
        <>
          <span className="breadcrumb-separator">&gt;</span>
          <span className="breadcrumb-item active">Germany</span>
        </>
      )}
      {level === "bw-subregions" && (
        <>
          <span className="breadcrumb-separator">&gt;</span>
          <span className="breadcrumb-item active">Baden-Württemberg</span>
        </>
      )}
    </nav>
  );
}
