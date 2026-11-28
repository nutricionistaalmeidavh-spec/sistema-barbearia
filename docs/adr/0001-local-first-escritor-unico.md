# ADR 0001: Local-first com escritor único

**Status:** aceita (28/11/2026). Mesma decisão do PDV Nexus 2.0 (ADR 0001 de lá).

## Contexto
Barbearias precisam agendar e cobrar sem internet, num PC simples de recepção. Compartilhar o arquivo SQLite por pasta de rede ou ter bancos independentes sem conciliação leva a dados corrompidos ou divergentes.

## Decisão
- Um host Node local é o único que escreve no SQLite da barbearia. A interface nunca toca o banco.
- O host escuta só em 127.0.0.1. Acesso de celular pela rede (V2) só com HTTPS e pareamento.
- Toda escrita relevante é um comando com `commandId` (idempotente) e, quando edita algo existente, `revision` (conflito otimista).
- Regras de negócio puras em `packages/domain`, sem React, SQL ou HTTP.
- Não fiscal: recibo e exportação para emissão externa.

## Consequências
- Funciona 100% offline; backup local é obrigatório e automático.
- Um PC por barbearia no MVP. Vários PCs exigem outro protocolo (futuro).
