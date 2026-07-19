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
      {level === "germany-states" && (
        <>
          <span className="breadcrumb-separator">/</span>
          <span className="breadcrumb-item active">Germany</span>
          <span className="breadcrumb-separator">/</span>
          <span className="breadcrumb-item active">Federal states</span>
        </>
      )}
    </nav>
  );
}
