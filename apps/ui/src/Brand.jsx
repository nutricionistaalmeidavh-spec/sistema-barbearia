export function BrandMark() {
  return <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#081a35" /><rect x="12" y="5" width="8" height="22" rx="4" fill="#fff" /><path d="M12 9l8 4M12 15l8 4M12 21l8 4" stroke="#c8202f" strokeWidth="2.4" /><path d="M12 12l8 4M12 18l8 4" stroke="#0b6cff" strokeWidth="2.4" /></svg>;
}
export function Brand({ shop }) {
  return <div className="brand"><BrandMark /><div><div>Nexus Barber</div>{shop && <div style={{ fontSize: 12, fontWeight: 500, color: '#4a5670' }}>{shop}</div>}</div></div>;
}
