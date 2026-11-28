// Execução sem Electron (desenvolvimento ou servidor da recepção). Escuta só em 127.0.0.1.
import { createApp } from './server.mjs';
const env = process.env;
const app = createApp({ dataPath: env.NB_DATA_PATH || undefined });
const origin = await app.listen({ port: Number(env.NB_PORT ?? 3535) });
console.log(`Nexus Barber rodando em ${origin}/ui/ (não fiscal, dados locais)`);
let stopping = false;
const stop = async () => { if (stopping) return; stopping = true; await app.close(); process.exit(0); };
process.on('SIGTERM', () => void stop());
process.on('SIGINT', () => void stop());
