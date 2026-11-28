/** Relógio do servidor. Em produção é o relógio real; testes e scripts de mídia fixam a hora via createApp({ now }). */
let current = () => new Date();
export const setClock = fn => { current = fn; };
export const clockIso = () => current().toISOString();
