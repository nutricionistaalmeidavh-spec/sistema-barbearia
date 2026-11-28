# Reuso e open source

Curadoria de 28/11/2026. Regra: licença permissiva entra como dependência pinada (ou cópia adaptada com atribuição); LGPL/MPL só com fronteira explícita; GPL/AGPL nunca no código, só como referência; nada com plano pago no núcleo.

Mapa visual: arquitetura, funcionalidades e esta curadoria numa página só (link no PR).

## 1. Repositórios próprios

| Origem | O que usar | Como |
|---|---|---|
| [PDV-Nexus-2.0](https://github.com/nutricionistaalmeidavh-spec/PDV-Nexus-2.0) (MIT) | Electron endurecido, host Node, `db.mjs`/migrações/restore, caixa, pagamentos divididos, estorno, `command_receipt`, auditoria, impressão, exportação, CI com instalador | Copiar módulo a módulo, registrando o commit de origem na tabela da seção 4 |
| [utilidades](https://github.com/nutricionistaalmeidavh-spec/utilidades) | Módulos `artisys-*` (abaixo). O catálogo já lista "Barbearia" como vertical (reuso estimado 86%) | `vendor/` + `artisys-modules.lock.json`, sem reescrever |

### Módulos artisys-* previstos

| Módulo | Versão | Uso |
|---|---|---|
| artisys-auth-rbac | 0.2.0 | Login local scrypt, perfis Admin/Recepção/Barbeiro |
| artisys-audit-log | 0.1.0 | Desconto, estorno, cancelamento, encaixe forçado |
| artisys-backup | 0.2.0 | Manifesto, hash e verificação antes de restaurar |
| artisys-settings | 0.1.0 | Horários, intervalo da agenda, limites de desconto |
| artisys-contacts | 0.1.0 | Clientes e telefones |
| artisys-catalog | 0.1.0 | Serviços, combos, produtos |
| artisys-pricing | 0.1.0 | Preço por barbeiro, descontos |
| artisys-inventory | 0.2.0 | Movimentos e saldo |
| artisys-finance-domain | 0.1.0 | Despesas, contas, resumo |
| artisys-reporting | 0.1.0 | Agregações dos relatórios |
| artisys-printing / artisys-pdf | 0.1.0 / 1.0.0 | Recibo térmico, extrato de comissão |
| artisys-whatsapp-launcher | 0.1.0 | Mensagem pronta ao cliente, sem envio automático (precisa da sua autorização para integrar) |
| artisys-importer / artisys-exporter | 0.2.0 / 0.1.0 | Importar clientes, exportar vendas |
| artisys-licensing | 0.1.0 | Só se houver edição comercial |
| artisys-qa / artisys-security / artisys-release | 2.4.1 / 0.2.0 / 0.1.0 | CI, testes, release |

## 2. Open source novo

| Prior. | Projeto | Licença | Uso concreto | Decisão |
|---|---|---|---|---|
| 1 | @mantine/schedule + @mantine/dates + dayjs | MIT | Agenda por barbeiro (`ResourcesDayView`/`ResourcesWeekView`), arrastar entre barbeiros (`onEventDrop` com `resourceId`), `preventEventOverlap`, `canDropEvent` | Recomendado. Substitui a grade própria prevista no planejamento |
| 1 | Mantine 9 (core, form, charts) + mantine-datatable | MIT | Mesmo kit do Nexus | Recomendado |
| 1 | Zod | MIT | Validação no host e na UI | Recomendado |
| 1 | libphonenumber-js | MIT | Celular BR normalizado para busca e wa.me | Recomendado |
| 1 | electron-builder + electron-updater | MIT | Instalador NSIS, atualização autorizada | Recomendado |
| 1 | Playwright | Apache-2.0 | E2E e screenshots (via artisys-qa) | Recomendado |
| 2 | receiptline + node-thermal-printer | Apache-2.0 / MIT | Recibo 58/80 mm (via artisys-printing) | Recomendado |
| 2 | pdfme | MIT | PDFs (via artisys-pdf) | Recomendado |
| 2 | Papa Parse + ExcelJS | MIT | CSV/XLSX | Recomendado |
| 2 | driver.js | MIT | Tour de primeiro acesso | Recomendado |
| 2 | gitleaks + Trivy | MIT / Apache-2.0 | CI (repo público) | Recomendado |
| 3 | Penpot | MPL-2.0 | Protótipo (ferramenta) | Recomendado |
| 3 | Apache ECharts | Apache-2.0 | Se os gráficos do Mantine não bastarem | Alternativa |
| 3 | Tauri 2 | MIT / Apache-2.0 | PC alvo muito fraco | Alternativa |
| — | Easy!Appointments | GPL-3.0 (PHP/MySQL) | Regras de disponibilidade por profissional | Estudar, não copiar |
| — | Cal.com | AGPL-3.0 | UX de agendamento online (futuro) | Estudar, não copiar |
| — | Schedule-X | visão por recurso é premium (€479/ano) | — | Descartado |
| — | FullCalendar Scheduler | visão por recurso é premium | — | Descartado |
| — | Baileys / whatsapp-web.js | API não oficial | Risco de bloqueio do número | Descartado |

Licenças conferidas nas páginas oficiais em 28/11/2026: Mantine Schedule (MIT, pacote novo do Mantine 9, exige React 19.2+), Schedule-X premium, README do Easy!Appointments. As demais seguem o catálogo do utilidades e devem ser reconferidas ao pinar a versão.

## 3. Antes de instalar
1. Pinar versão exata, `npm ci --ignore-scripts`.
2. Registrar abaixo o que entrou.

## 4. Registro de cópias e dependências

| Data | Origem (repo@commit ou pacote@versão) | Licença | Destino | O que foi adaptado |
|---|---|---|---|---|
| 2026-11-28 | PDV-Nexus-2.0@f3debcb | MIT | apps/desktop/main.cjs | Mesma configuração de segurança; sem licença comercial por enquanto; instância única |
| 2026-11-28 | PDV-Nexus-2.0@f3debcb | MIT | apps/server/src/db.mjs | Migrações por varredura de pasta; snapshot antes de migrar genérico; backup sempre por VACUUM INTO |
| 2026-11-28 | PDV-Nexus-2.0@f3debcb | MIT | apps/server/src/auth.mjs | Perfis admin/reception/barber, política única de permissões, desativar usuário derruba sessão |
| 2026-11-28 | PDV-Nexus-2.0@f3debcb | MIT | apps/server/src/commands.mjs, audit.mjs, http-errors.mjs | Praticamente igual |
| 2026-11-28 | PDV-Nexus-2.0@f3debcb | MIT | apps/server/src/restore.mjs | Validação de versão pelas migrações deste app |
| 2026-11-28 | @mantine/core, hooks, notifications 9.8.3; react 19.3.1; lucide-react 1.77.0; vite 8.4.0 | MIT / ISC | apps/ui | Dependências pinadas |
| 2026-11-28 | utilidades@9414210 modules/artisys-licensing 0.1.0 | MIT | apps/server/src/vendor/artisys-licensing.mjs | Cópia sem mudança (Ed25519 offline: produto, validade, instalação) |
| 2026-11-28 | PDV-Nexus-2.0@f3debcb scripts/package-edition.mjs | MIT | scripts/package-edition.mjs | Ideia do manifesto temporário com chave pública; aqui a licença é offline (sem servidor central) |
| 2026-11-28 | electron-updater 6.8.11 | MIT | apps/desktop/main.cjs | Atualização pelo GitHub Releases (só release publicada) |
