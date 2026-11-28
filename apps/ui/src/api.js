/** Cliente do host local. Toda escrita leva commandId: repetir o clique não duplica nada. */
export async function api(route, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(route, {
      method, credentials: 'same-origin', cache: 'no-store',
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch { throw new Error('O sistema não respondeu. Nada foi gravado.'); }
  const data = (res.headers.get('content-type') || '').includes('json') ? await res.json() : null;
  if (!res.ok) { const e = new Error(data?.message || `Operação não confirmada (${res.status})`); e.code = data?.code; e.status = res.status; e.details = data?.details; throw e; }
  return data;
}
export const commandId = () => crypto.randomUUID();
export const fmtDateTime = iso => iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
export const fmtBytes = n => n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
