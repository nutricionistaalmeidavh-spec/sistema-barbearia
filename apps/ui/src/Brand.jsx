export function BrandMark() {
  return <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" style={{ fill: 'var(--nb-mark-bg)' }} /><rect x="12" y="5" width="8" height="22" rx="4" fill="#fff" /><path d="M12 9l8 4M12 15l8 4M12 21l8 4" stroke="#c8202f" strokeWidth="2.4" /><path d="M12 12l8 4M12 18l8 4" style={{ stroke: 'var(--nb-mark-stripe)' }} strokeWidth="2.4" /></svg>;
}
export function Brand({ shop }) {
  return <div className="brand"><BrandMark /><div style={{ minWidth: 0 }}><div className="brand-name">Nexus Barber</div>{shop && <div className="brand-shop">{shop}</div>}</div></div>;
}
