# Nexus Barber (Sistema para Barbearia)

Sistema **desktop, local e offline-first** para gestão de barbearias: agenda por barbeiro, clientes, comandas, caixa, comissões, estoque, relatórios e backup automático. Funciona sem internet, com os dados guardados em um banco SQLite no próprio computador.

> Versão 1.0.0: primeira versão vendida, com ativação pela Central de Licenças ArtiSys. Veja o [roadmap](docs/ROADMAP.md) e o [planejamento](docs/planejamento.md).

## Funcionalidades do MVP

- **Agenda** em colunas por barbeiro, com arrastar e soltar, bloqueios, status e fila de espera
- **Clientes** com cadastro rápido (nome + celular) e histórico de atendimentos
- **Comanda** com serviços, produtos, descontos, gorjeta e pagamento dividido
- **Comissões** automáticas por serviço/produto, vales e fechamento de período
- **Caixa** com abertura, retiradas, reforços e fechamento com conferência
- **Estoque** com baixa automática na venda e alerta de mínimo
- **Relatórios** de faturamento, por barbeiro, por serviço e por forma de pagamento
- **Backup** automático diário e restauração

## Novidades da V2

- **Impressora térmica** (58 ou 80 mm): recibo não fiscal e conferência da comanda
- **Fiado** com limite por cliente, lembrete pelo WhatsApp e recebimento no caixa
- **Contas a pagar e a receber**, com repetição mensal e vencidas no Início
- **Aniversariantes** do dia, da semana e do mês, com parabéns pelo WhatsApp
- **Exportação** para Excel e CSV de clientes, comandas, caixa, comissões e contas

## Stack

Mesma base do [PDV Nexus 2.0](https://github.com/nutricionistaalmeidavh-spec/PDV-Nexus-2.0): Electron · Node.js 22 (`node:sqlite`) · SQLite · React 19 + Vite · Mantine · Recharts · `node --test` · GitHub Actions

Os motivos da escolha, as alternativas e os módulos reaproveitados do Nexus estão na [seção 5 do planejamento](docs/planejamento.md#5-stack-recomendada-open-source).

## Documentação

- [Planejamento](docs/planejamento.md): funcionalidades (MVP vs. futuro), regras de negócio, UX, stack, modelo de dados e roadmap
- [Reuso e open source](docs/reuse-sources.md): módulos artisys-*, código do Nexus e bibliotecas open source triadas por licença

## Desenvolvimento

Requer Node.js 22.16+ (veja `.nvmrc`).

```bash
npm ci                                   # Electron e electron-builder
npm ci --prefix apps/ui --ignore-scripts # interface
npm test                                 # testes de domínio e API
npm run ui:build && npm start            # host em http://127.0.0.1:3535/ui/
npm run desktop                          # app desktop (Electron)
npm run build:win                        # instalador NSIS em artifacts/
```

Para desenvolver a interface com recarga automática: `npm start` num terminal e `npm run ui:dev` noutro (abre em http://127.0.0.1:5173/ui/).

Dados ficam em `~/.nexus-barber/barbearia.db` (no app desktop, na pasta de dados do usuário), com backups em `backups/` ao lado.

Restaurar um backup (com o app fechado): `node apps/server/src/restore.mjs --offline <backup.db> <barbearia.db>`.

Material para vídeos: `node scripts/capture-media.mjs midia/capturas` grava prints e o vídeo do fluxo com dados fictícios (requer Playwright).

### Estrutura

```
apps/desktop    janela Electron endurecida
apps/server     host local: HTTP em 127.0.0.1, SQLite, auth, auditoria, backup
apps/ui         React 19 + Vite + Mantine 9
packages/domain regras puras (dinheiro em centavos, depois agenda, comissão, caixa)
docs/           planejamento, roadmap, ADRs, reuso e open source
```

## Licença

Código sob [MIT](LICENSE). O instalador publicado em Releases é a edição comercial ArtiSys: pede o e-mail da compra e o código de 6 dígitos da Central de Licenças (produto `BARBEARIA`). Antes de ativar, dá para criar o administrador, consultar e fazer backup, mas não lançar.

Para publicar uma versão: suba a versão no `package.json`, mescle na main e rode o workflow **Publicar versão (Windows)**.
