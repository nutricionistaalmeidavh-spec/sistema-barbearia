# Nexus Barber (Sistema para Barbearia)

Sistema **desktop, local e offline-first** para gestão de barbearias: agenda por barbeiro, clientes, comandas, caixa, comissões, estoque, relatórios e backup automático. Funciona sem internet, com os dados guardados em um banco SQLite no próprio computador.

> 🚧 Em planejamento. Veja o [documento de planejamento](docs/planejamento.md).

## Funcionalidades do MVP

- **Agenda** em colunas por barbeiro, com arrastar e soltar, bloqueios, status e fila de espera
- **Clientes** com cadastro rápido (nome + celular) e histórico de atendimentos
- **Comanda** com serviços, produtos, descontos, gorjeta e pagamento dividido
- **Comissões** automáticas por serviço/produto, vales e fechamento de período
- **Caixa** com abertura, retiradas, reforços e fechamento com conferência
- **Estoque** com baixa automática na venda e alerta de mínimo
- **Relatórios** de faturamento, por barbeiro, por serviço e por forma de pagamento
- **Backup** automático diário e restauração

## Stack

Mesma base do [PDV Nexus 2.0](https://github.com/nutricionistaalmeidavh-spec/PDV-Nexus-2.0): Electron · Node.js 22 (`node:sqlite`) · SQLite · React 19 + Vite · Mantine · Recharts · `node --test` · GitHub Actions

Os motivos da escolha, as alternativas e os módulos reaproveitados do Nexus estão na [seção 5 do planejamento](docs/planejamento.md#5-stack-recomendada-open-source).

## Documentação

- [Planejamento](docs/planejamento.md): funcionalidades (MVP vs. futuro), regras de negócio, UX, stack, modelo de dados e roadmap
- [Reuso e open source](docs/reuse-sources.md): módulos artisys-*, código do Nexus e bibliotecas open source triadas por licença

## Desenvolvimento

_Instruções de instalação e execução serão adicionadas quando o projeto for iniciado._

Pré-requisitos previstos: Node.js >= 22.16.0 e npm.

## Licença

A definir.
