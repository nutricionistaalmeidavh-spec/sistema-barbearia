/** Telefones e nomes de pessoas (clientes, barbeiros). Sem dependências. */

/**
 * Normaliza celular/fixo brasileiro. Aceita "(31) 98888-0000", "+55 31 98888 0000", "31988880000".
 * Retorna { e164: '+5531988880000', display: '(31) 98888-0000', mobile: true } ou null.
 */
export function normalizePhoneBR(input) {
  if (typeof input !== 'string') return null;
  let d = input.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length >= 12 && d.startsWith('55')) d = d.slice(2);
  if ((d.length === 11 || d.length === 12) && d.startsWith('0')) d = d.slice(1); // 0 de discagem antes do DDD
  if (d.length !== 10 && d.length !== 11) return null;
  const ddd = Number(d.slice(0, 2)), num = d.slice(2);
  if (ddd < 11 || ddd > 99 || d[0] === '0' || d[1] === '0') return null;
  const mobile = num.length === 9;
  if (mobile && num[0] !== '9') return null;
  if (!mobile && !/[2-5]/.test(num[0])) return null;
  const display = mobile ? `(${d.slice(0, 2)}) ${num.slice(0, 5)}-${num.slice(5)}` : `(${d.slice(0, 2)}) ${num.slice(0, 4)}-${num.slice(4)}`;
  return { e164: '+55' + d, display, mobile };
}

/** Link do WhatsApp com mensagem pronta (sem envio automático). */
export function whatsappLink(e164, text = '') {
  if (!/^\+\d{10,15}$/.test(e164 ?? '')) return null;
  return `https://wa.me/${e164.slice(1)}${text ? '?text=' + encodeURIComponent(text) : ''}`;
}

/** Chave de busca: minúsculas, sem acento, espaços simples. "  José  da Silva" -> "jose da silva". */
export function searchKey(text) {
  return String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** "joão da silva" -> "João da Silva" (preposições ficam minúsculas). */
export function tidyName(text) {
  const small = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);
  return String(text ?? '').trim().replace(/\s+/g, ' ').split(' ')
    .map((w, i) => (i > 0 && small.has(w.toLowerCase())) ? w.toLowerCase() : w.charAt(0).toLocaleUpperCase('pt-BR') + w.slice(1))
    .join(' ');
}

/** Data de nascimento "AAAA-MM-DD" válida e no passado. Retorna a string ou null. */
export function validBirthdate(s, today = new Date()) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  if (y < 1900 || dt > today) return null;
  return s;
}
