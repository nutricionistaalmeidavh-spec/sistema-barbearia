// Executa os testes com o runner nativo do Node (sem dependências).
import {spawnSync} from 'node:child_process';
const groups={domain:['packages/domain/test/*.test.mjs'],api:['apps/server/tests/*.test.mjs']};
const which=process.argv[2];
const dirs=which?groups[which]:Object.values(groups).flat();
if(!dirs){console.error('Grupo desconhecido: '+which);process.exit(2);}
const r=spawnSync(process.execPath,['--test','--test-reporter=spec',...dirs],{stdio:'inherit'});
process.exit(r.status??1);
