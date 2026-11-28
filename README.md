# Sistema para Barbearia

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

[Tauri 2](https://tauri.app) · React + TypeScript + Vite · Tailwind CSS + shadcn/ui · TanStack Router/Query · React Hook Form + Zod · SQLite + Drizzle ORM · Vitest + Playwright · GitHub Actions

Os motivos da escolha e as alternativas estão na [seção 5 do planejamento](docs/planejamento.md#5-stack-recomendada-open-source).

## Documentação

- [Planejamento](docs/planejamento.md): funcionalidades (MVP vs. futuro), regras de negócio, UX, stack, modelo de dados e roadmap

## Desenvolvimento

_Instruções de instalação e execução serão adicionadas quando o projeto for iniciado._

Pré-requisitos previstos: Node.js 22+, pnpm, Rust (stable) e as [dependências do Tauri](https://tauri.app/start/prerequisites/) para o seu sistema operacional.

## Licença

A definir.
