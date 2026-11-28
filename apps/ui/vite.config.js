import { defineConfig } from 'vite';
export default defineConfig({
  base: '/ui/',
  esbuild: { jsx: 'automatic' },
  server: {
    host: '127.0.0.1', port: 5173, strictPort: true,
    fs: { allow: ['../..'] }, // a interface reusa as regras de packages/domain
    // O host recusa escrita de outra origem; no dev o proxy tira o cabeçalho Origin.
    proxy: { '/api': { target: 'http://127.0.0.1:3535', configure: p => p.on('proxyReq', r => r.removeHeader('origin')) } },
  },
  build: { target: 'es2022', outDir: 'dist', emptyOutDir: true },
});
