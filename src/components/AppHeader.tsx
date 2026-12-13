export default function AppHeader() {
  return (
    <header className="app-header">
      <div>
        <p className="eyebrow">demcube MVP</p>
        <h1>Hierarchical DEM Management</h1>
      </div>
      <nav style={{display:"flex",gap:20}}>
        <a href="/data-events?view=maintenance" className="header-note" style={{color:"#d5e9dd",textDecoration:"none"}}>Capability Explorer →</a>
        <a href="/data-events?view=geographic" className="header-note" style={{color:"#d5e9dd",textDecoration:"none"}}>Geographic Analysis →</a>
        <a href="/data-events" className="header-note" style={{color:"#d5e9dd",textDecoration:"none"}}>Data Event Subcube →</a>
        <a href="/extract" className="header-note" style={{color:"#d5e9dd",textDecoration:"none"}}>ODC 数据提取 →</a>
      </nav>
    </header>
  );
}
