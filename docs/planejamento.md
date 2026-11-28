# Sistema para Barbearia: Documento de Planejamento

> Versão 0.3 · 28/11/2026 (decisões da seção 7 fechadas) · Status: rascunho para discussão

## 1. Visão geral

Um sistema **desktop, local e offline-first** para gestão de barbearias de pequeno e médio porte (1 a ~10 barbeiros). Ele roda no computador da recepção, guarda os dados em um arquivo local e funciona sem internet. A internet, quando existir, serve só para extras (backup em nuvem, lembretes por WhatsApp, atualizações).

**Objetivos principais**

1. Agendar rápido: marcar um horário em menos de 15 segundos.
2. Fechar a conta do cliente (comanda) sem erro, com serviços, produtos e forma de pagamento.
3. Calcular a comissão de cada barbeiro automaticamente e sem discussão.
4. Saber, no fim do dia e do mês, quanto entrou, quanto saiu e quanto sobrou.
5. Nunca perder dados (backup automático).

**Fora do escopo do MVP**: emissão fiscal (NFC-e / NFS-e), agendamento online pelo cliente, aplicativo mobile, múltiplas unidades sincronizadas.

**Personas**

| Persona | O que faz no sistema | Prioridade |
|---|---|---|
| Dono / gerente | Configura tudo, vê financeiro, fecha comissões, relatórios | Alta |
| Recepcionista | Agenda, abre e fecha comandas, recebe pagamentos, abre e fecha caixa | Alta |
| Barbeiro | Vê a própria agenda e as próprias comissões | Média |

---

## 2. Funcionalidades: MVP vs. futuro

Legenda: **MVP** = primeira versão utilizável · **V2** = logo depois · **Futuro** = quando houver demanda.

### 2.1 Agenda
| Funcionalidade | Fase |
|---|---|
| Visão do dia em colunas por barbeiro, com blocos de 15 min (configurável) | MVP |
| Visão da semana por barbeiro | MVP |
| Criar agendamento: cliente + barbeiro + 1 ou mais serviços (duração somada automaticamente) | MVP |
| Arrastar para remarcar e esticar para mudar a duração | MVP |
| Status: agendado → confirmado → em atendimento → concluído / faltou / cancelado | MVP |
| Encaixe e atendimento sem hora marcada (walk-in), com fila de espera do dia | MVP |
| Bloqueios: almoço, folga, férias, compromisso | MVP |
| Horário de funcionamento da barbearia e de cada barbeiro | MVP |
| Agendamento recorrente (ex.: a cada 15 dias) | V2 |
| Lembrete por WhatsApp (link `wa.me` pronto no MVP; envio automático depois) | MVP (link) / Futuro (automático) |
| Agendamento online pelo cliente | Futuro |

### 2.2 Clientes
| Funcionalidade | Fase |
|---|---|
| Cadastro mínimo: nome + celular (o resto é opcional) | MVP |
| Busca instantânea por nome ou telefone | MVP |
| Histórico: atendimentos, barbeiro preferido, gasto total, última visita | MVP |
| Observações (ex.: "máquina 2 na lateral", alergias) | MVP |
| Aniversariantes do mês | V2 |
| Clientes sumidos (sem visita há X dias) para reativação | V2 |
| Programa de fidelidade (ex.: 10º corte grátis, ou pontos) | Futuro |
| Pacotes e assinaturas (clube mensal) | Futuro |

### 2.3 Barbeiros (profissionais)
| Funcionalidade | Fase |
|---|---|
| Cadastro, foto, cor na agenda, ativo/inativo | MVP |
| Jornada semanal e folgas | MVP |
| Quais serviços cada um faz, com preço e duração próprios (opcional) | MVP |
| Regra de comissão padrão e por serviço | MVP |
| Login próprio com acesso restrito (só a própria agenda e comissão) | V2 |

### 2.4 Serviços e produtos
| Funcionalidade | Fase |
|---|---|
| Serviços: nome, categoria, preço, duração, comissão padrão | MVP |
| Combos (ex.: corte + barba com preço fechado) | MVP |
| Produtos para venda: nome, código de barras, custo, preço, comissão de venda | MVP |
| Produtos de uso interno (consumo nos serviços) | V2 |

### 2.5 Comanda e PDV
| Funcionalidade | Fase |
|---|---|
| Comanda aberta a partir do agendamento ou avulsa | MVP |
| Adicionar serviços, produtos, descontos (R$ ou %) e gorjeta | MVP |
| Pagamento dividido em várias formas (dinheiro, PIX, débito, crédito) | MVP |
| Troco automático no dinheiro | MVP |
| Cliente "fiado" (conta a receber) | V2 |
| Impressão de recibo não fiscal (impressora térmica 58/80 mm) | V2 |
| Integração com maquininha (TEF) | Futuro |

### 2.6 Comissões
| Funcionalidade | Fase |
|---|---|
| Cálculo automático por item da comanda | MVP |
| Regras: % sobre o valor, valor fixo por serviço, % diferente para produto | MVP |
| Opção de descontar taxa da maquininha antes da comissão | MVP |
| Vales e adiantamentos do barbeiro | MVP |
| Fechamento de comissão por período (semanal, quinzenal ou mensal) com extrato | MVP |
| Metas e bonificação por meta | Futuro |

### 2.7 Caixa e financeiro
| Funcionalidade | Fase |
|---|---|
| Abertura de caixa com fundo de troco | MVP |
| Sangria (retirada) e suprimento (reforço) | MVP |
| Fechamento com conferência: esperado vs. contado, por forma de pagamento | MVP |
| Despesas (aluguel, luz, produtos, etc.) com categoria | MVP |
| Contas a pagar e a receber com vencimento | V2 |
| Taxas por forma de pagamento e prazo de recebimento do cartão | V2 |
| DRE simplificado (receita − custos − despesas = lucro) | V2 |

### 2.8 Estoque
| Funcionalidade | Fase |
|---|---|
| Saldo por produto, baixa automática na venda | MVP |
| Entrada de mercadoria (compra) com custo | MVP |
| Ajuste manual com motivo (perda, quebra, inventário) | MVP |
| Alerta de estoque mínimo | MVP |
| Baixa por consumo em serviços (ex.: 5 ml de pomada por corte) | Futuro |
| Fornecedores e pedido de compra | Futuro |

### 2.9 Relatórios e painel
| Funcionalidade | Fase |
|---|---|
| Painel do dia: faturamento, atendimentos, ticket médio, próximos horários | MVP |
| Faturamento por período, barbeiro, serviço e forma de pagamento | MVP |
| Comissões por barbeiro | MVP |
| Ranking de serviços e produtos | V2 |
| Taxa de ocupação da agenda e taxa de faltas | V2 |
| Exportar para Excel/CSV e PDF | V2 |

### 2.10 Sistema, segurança e backup
| Funcionalidade | Fase |
|---|---|
| Usuários com perfis: Administrador, Recepção, Barbeiro | MVP |
| Login por PIN de 4 a 6 dígitos (troca rápida de usuário) | MVP |
| Backup automático diário com rotação (ex.: últimos 30) | MVP |
| Backup manual para pen drive ou pasta escolhida | MVP |
| Restaurar backup | MVP |
| Registro de auditoria (quem cancelou, quem deu desconto, quem estornou) | MVP |
| Backup automático em pasta sincronizada (Google Drive / OneDrive / Dropbox) | V2 |
| Atualização automática do aplicativo | V2 |
| Uso em rede local (2 ou mais computadores) | Futuro |

---

## 3. Regras de negócio

### 3.1 Agenda
- **RN-01** Um barbeiro não pode ter dois agendamentos sobrepostos. O sistema bloqueia, mas o Administrador pode forçar um "encaixe" de forma explícita (fica registrado).
- **RN-02** A duração do agendamento é a soma das durações dos serviços escolhidos, usando a duração específica do barbeiro quando existir.
- **RN-03** Só é possível agendar dentro do horário de funcionamento e da jornada do barbeiro, fora de bloqueios. Fora disso, apenas com confirmação ("agendar mesmo assim?").
- **RN-04** Intervalo opcional entre atendimentos (buffer de limpeza, ex.: 5 min), configurável.
- **RN-05** Cancelar exige motivo. Marcar "faltou" só é possível depois do horário de início.
- **RN-06** Agendamentos concluídos não podem ser apagados, só a comanda pode ser estornada (ver RN-13).
- **RN-07** Clientes com N faltas (configurável, ex.: 3) recebem um aviso visual ao agendar.

### 3.2 Comanda
- **RN-08** Toda venda passa por uma comanda. Uma comanda tem um cliente (ou "consumidor não identificado"), itens, descontos, pagamentos e um status: aberta → fechada → (estornada).
- **RN-09** Cada item de serviço é atribuído a um barbeiro (é isso que gera a comissão). Itens de produto podem ter um vendedor (opcional).
- **RN-10** Uma comanda só fecha quando o total dos pagamentos é igual ao total da comanda. No dinheiro, o valor recebido pode ser maior e o sistema calcula o troco.
- **RN-11** Desconto acima de X% (configurável) exige PIN de Administrador.
- **RN-12** Uma comanda só pode ser fechada com um caixa aberto.
- **RN-13** Comanda fechada não se edita: ela é estornada (com motivo e usuário) e, se preciso, refeita. O estorno devolve o estoque e anula as comissões.
- **RN-14** O preço é "congelado" no item no momento da venda. Mudar o preço de um serviço depois não altera vendas passadas.

### 3.3 Comissões
- **RN-15** Prioridade da regra: *barbeiro + serviço específico* > *serviço* > *padrão do barbeiro* > *padrão da barbearia*.
- **RN-16** Base de cálculo: valor do item **depois do desconto**. Se o desconto foi na comanda inteira, ele é rateado entre os itens proporcionalmente ao valor.
- **RN-17** Opção configurável: descontar a taxa da maquininha da base de cálculo (ex.: crédito 3,5%). Padrão: desligado.
- **RN-18** Gorjeta vai 100% para o barbeiro indicado e não entra no faturamento da barbearia.
- **RN-19** A comissão é gerada quando a comanda fecha e fica "pendente" até o fechamento do período. Ao fechar o período: comissões − vales/adiantamentos = valor a pagar. Período fechado é imutável; correções entram no próximo período como ajuste.

### 3.4 Caixa
- **RN-20** Só pode haver um caixa aberto por vez (por computador, no MVP).
- **RN-21** Fechamento: o sistema calcula o esperado por forma de pagamento; o operador informa o contado em dinheiro; a diferença (sobra/falta) fica registrada com observação obrigatória se for diferente de zero.
- **RN-22** Sangria e suprimento exigem valor e motivo e entram no cálculo do esperado.
- **RN-23** Caixa fechado não reabre. Lançamentos esquecidos entram como ajuste no caixa seguinte.

### 3.5 Estoque
- **RN-24** Toda alteração de saldo é um movimento (entrada, venda, ajuste, estorno, consumo). O saldo é a soma dos movimentos; nunca é editado direto.
- **RN-25** Por padrão o sistema permite vender com saldo zero ou negativo, mas avisa. Configurável para bloquear.
- **RN-26** O custo do produto é o custo médio ponderado, atualizado a cada entrada.

### 3.6 Dados, dinheiro e privacidade
- **RN-27** Valores monetários são guardados em **centavos (inteiro)**, nunca em ponto flutuante. Arredondamento: meio para cima, na última etapa.
- **RN-28** Nada é apagado fisicamente quando tem histórico: cadastros são **inativados**.
- **RN-29** LGPD: guardar só o necessário (nome e celular), ter a opção de exportar e anonimizar os dados de um cliente que pedir, e o backup deve poder ser protegido por senha.
- **RN-30** Datas e horas são guardadas em formato ISO 8601 com o fuso local da barbearia.

### 3.7 Permissões (MVP)
| Ação | Admin | Recepção | Barbeiro |
|---|:-:|:-:|:-:|
| Agenda (todos os barbeiros) | ✔ | ✔ | só ver a própria |
| Abrir e fechar comanda | ✔ | ✔ | ✖ (V2: opcional) |
| Desconto acima do limite | ✔ | PIN admin | ✖ |
| Estornar comanda | ✔ | PIN admin | ✖ |
| Abrir e fechar caixa, sangria | ✔ | ✔ | ✖ |
| Financeiro, despesas, relatórios | ✔ | ✖ | ✖ |
| Comissões | todas | ✖ | só as próprias |
| Configurações, usuários, backup | ✔ | ✖ | ✖ |

---

## 4. UX: fluxos e telas

### 4.1 Princípios
1. **Agenda é a tela inicial.** É onde a recepção passa 80% do tempo.
2. **Teclado primeiro.** Atalhos para tudo: `N` novo agendamento, `F2` busca de cliente, `F4` nova comanda, `Ctrl+K` paleta de comandos.
3. **Poucos campos obrigatórios.** Cliente novo = nome + celular, cadastrado de dentro do próprio agendamento.
4. **Nada de pop-up em cima de pop-up.** Formulários em painel lateral (drawer); a agenda continua visível.
5. **Feedback imediato e "desfazer".** Ex.: "Agendamento movido para 15:30 · Desfazer".
6. **Funciona em telas pequenas** (1366×768, comum em PCs de recepção) e com tema escuro.
7. **Texto em português simples**: "Fechar conta" em vez de "Finalizar comanda", "Retirada" em vez de "Sangria" (com o termo técnico como dica).

### 4.2 Fluxos principais

**Fluxo A: agendar por telefone ou WhatsApp (meta: < 15 s)**
1. Na agenda, clicar no horário livre na coluna do barbeiro (ou `N`).
2. Digitar o nome ou telefone → o sistema sugere clientes; se não existir, "Cadastrar 'João' com este celular".
3. Escolher serviços (os mais usados aparecem primeiro) → duração calculada.
4. Salvar → bloco aparece na agenda + botão "Enviar confirmação no WhatsApp".

**Fluxo B: cliente chega e é atendido**
1. Recepção clica no agendamento → "Cliente chegou" (status *em atendimento*).
2. Ao final, "Fechar conta" → abre a comanda já com os serviços do agendamento.
3. Adiciona produto (busca ou leitor de código de barras), desconto ou gorjeta, se houver.
4. Escolhe a forma de pagamento (pode dividir) → "Concluir". Agendamento vira *concluído*, estoque baixa, comissão é gerada.

**Fluxo C: walk-in (sem hora marcada)**
1. Botão "Atender agora" → escolhe cliente e serviço → o sistema mostra o barbeiro livre mais cedo (ou entra na fila de espera).

**Fluxo D: dia de caixa**
1. Primeiro login do dia → "Abrir caixa" com fundo de troco.
2. Durante o dia: retiradas e reforços pelo menu do caixa.
3. Fim do dia → "Fechar caixa": resumo por forma de pagamento, digita o dinheiro contado, confere a diferença, imprime/salva o resumo. Backup automático é disparado.

**Fluxo E: fechamento de comissão**
1. Admin → Comissões → escolhe período e barbeiro → vê extrato (cada atendimento, base, %, valor) − vales.
2. "Fechar período" → gera o comprovante (PDF) e lança a despesa "Comissões" no financeiro.

### 4.3 Mapa de telas (MVP)
```
├── Login (PIN)
├── Agenda (início)          dia por barbeiro · semana · fila de espera
├── Comandas                 abertas · histórico · comanda (detalhe/pagamento)
├── Clientes                 lista/busca · ficha (dados, histórico, observações)
├── Caixa                    caixa atual · retiradas/reforços · fechamentos anteriores
├── Financeiro               despesas · resumo do período
├── Estoque                  produtos e saldo · entradas · ajustes
├── Comissões                extrato · vales · fechamentos
├── Relatórios               painel · faturamento · por barbeiro · por serviço
└── Configurações            barbearia · horários · barbeiros · serviços · formas de pagamento
                             · usuários e permissões · backup · aparência
```

### 4.4 Esboço da tela de agenda
```
┌──────────────────────────────────────────────────────────────────────────┐
│ ☰  Agenda   ◀ Hoje, sáb 28/11 ▶   [Dia|Semana]     🔍 Buscar (F2)  + Novo │
├────────┬──────────────┬──────────────┬──────────────┬────────────────────┤
│        │ Carlos 🟦     │ Rafa 🟩       │ Léo 🟧        │ Fila de espera (2) │
├────────┼──────────────┼──────────────┼──────────────┤ • Pedro – corte    │
│ 09:00  │ João S.      │              │ ░ folga ░    │ • Marcos – barba   │
│ 09:15  │ Corte+Barba  │ Lucas M.     │ ░░░░░░░░░    │                    │
│ 09:30  │ ✔ confirmado │ Corte        │ ░░░░░░░░░    ├────────────────────┤
│ 09:45  │              │ ● atendendo  │              │ Hoje               │
│ 10:00  │   (livre)    │              │ André P.     │ R$ 1.240 · 18 at.  │
│  ...   │              │              │              │ Caixa: aberto      │
└────────┴──────────────┴──────────────┴──────────────┴────────────────────┘
```

---

## 5. Stack recomendada (open source)

### 5.1 Recomendação

> **Mesma base do PDV Nexus 2.0: Electron + Node.js 22 (`node:sqlite`) + React 19/Vite + Mantine + SQLite**

*Atualizado em 28/11/2026 depois da análise do [PDV Nexus 2.0](https://github.com/nutricionistaalmeidavh-spec/PDV-Nexus-2.0).* A primeira versão deste documento recomendava Tauri. Como o Nexus já resolve, testado e na mesma linha (local-first, SQLite, não fiscal, MIT), os problemas mais difíceis deste projeto (caixa, pagamentos divididos, estorno, auditoria, login de operador, backup/restauração, impressora térmica, instalador Windows), a recomendação passa a ser **reaproveitar a stack e os módulos do Nexus**. Isso economiza semanas e mantém um único jeito de trabalhar nos seus produtos.

| Camada | Escolha | Licença | Por quê |
|---|---|---|---|
| Shell desktop | **Electron** (`contextIsolation`, `sandbox`, sem `nodeIntegration`, CSP restritiva), igual ao `apps/desktop/main.cjs` do Nexus | MIT | Já validado no Nexus, com instalador NSIS (Windows) e AppImage (Linux) via **electron-builder**. |
| Servidor local | **Node.js 22** com serviços de aplicação em `.mjs`, escutando só em `127.0.0.1` | MIT | Mesma organização do `apps/server` do Nexus: um host único que valida, autoriza e grava. |
| Banco de dados | **SQLite** nativo do Node (`node:sqlite`), WAL, `foreign_keys=ON`, migrações `.sql` numeradas | domínio público | Sem dependência nativa para compilar; mesmo `db.mjs` do Nexus. |
| Regras de negócio | Pacote `packages/core` em TypeScript/JS puro, sem framework | MIT | Igual ao `packages/core` do Nexus: fácil de testar. |
| UI | **React 19 + Vite** com **Mantine** (core, hooks, notifications, charts), **mantine-datatable**, **lucide-react**, **Recharts** | MIT | Mesmo kit de componentes do Nexus: telas, temas e componentes (`UIPrimitives`, `NexusTheme`) podem ser reaproveitados. |
| Formulários e validação | Mantine Form + **Zod** | MIT | Integrado ao Mantine. |
| Datas | **date-fns** (+ `@date-fns/tz`) | MIT | Leve e com locale pt-BR. A agenda é o único domínio novo pesado em datas. |
| Agenda | **@mantine/schedule** (`ResourcesDayView`/`ResourcesWeekView`) + `@mantine/dates` + dayjs | MIT | Visão por barbeiro com arrastar entre colunas, bloqueio de sobreposição e redimensionar, do mesmo kit Mantine 9 do Nexus. Schedule-X e FullCalendar cobram pela visão por recurso. |
| Impressão | ESC/POS por TCP e Winspool RAW (módulos `non-fiscal-service` e `windows-raw-printer` do Nexus) | MIT | Recibo não fiscal já pronto. |
| Testes | `node --test` (core, API, UI) + scripts de QA em navegador (Playwright), como no Nexus | MIT/Apache | Mesmo `scripts/run-tests.mjs`. |
| CI / build | **GitHub Actions** copiado do Nexus (`ci.yml`, `build-desktop.yml` com instalação silenciosa do NSIS num Windows limpo) | MIT | Repositório público = Actions grátis. |

### 5.2 Alternativas consideradas
| Opção | Prós | Contras | Quando escolher |
|---|---|---|---|
| **Tauri 2** + React + SQLite | Instalador de ~10 MB, pouca RAM | Não reaproveita o servidor Node do Nexus; Rust para hardware | Se o PC alvo for muito fraco e o reaproveitamento não importar |
| **Flutter Desktop** + Drift (SQLite) | UI nativa, um código para desktop e mobile | Dart, nada reaproveitado | Se o plano for app mobile nativo cedo |
| **.NET (Avalonia/WPF)** + EF Core | Muito maduro para balcão no Windows | Nada reaproveitado | Se você já domina C# |

**Por que Electron e não Tauri agora:** o custo do Electron (instalador maior, mais RAM) é real, mas pequeno para um PC de recepção com Windows 10/11 e 4 GB+ de RAM. O ganho de reaproveitar um código seu, já testado em CI no Windows, é bem maior.

### 5.3 Arquitetura (igual à do Nexus, com os módulos da barbearia)
```
┌──────────────────────── App Electron ────────────────────────┐
│  UI React + Mantine (renderer, sandbox)                        │
│        │ IPC com métodos nomeados / HTTP em 127.0.0.1          │
│        ↓                                                       │
│  Host Node.js: serviços de aplicação                           │
│   autentica operador · valida · idempotência · transação       │
│        ↓                                                       │
│  packages/core: agenda · comanda · comissão · caixa · estoque  │
│        ↓                                                       │
│  SQLite (escritor único, WAL)   Outbox → impressora / avisos   │
└────────────────────────────────────────────────────────────────┘
   (V2) Celular/tablet do barbeiro na LAN → HTTPS + pareamento por PIN
```
- **Escritor único** (ADR 0001 do Nexus): só o host grava no banco. Nunca compartilhar o `.db` por pasta de rede.
- **Comandos idempotentes**: toda operação que grava (fechar comanda, pagar, estornar, fechar caixa) recebe um `commandId`; repetir o mesmo comando devolve a resposta gravada (`command_receipt`). Isso evita cobrança dupla por clique duplo.
- **Revisão otimista** nos agendamentos e comandas (`revision` inteiro), para quando houver mais de uma tela/dispositivo.
- **IDs UUID**, valores em centavos, preço e nome congelados no item.
- Banco em `~/.sistema-barbearia/barbearia.db` (mesmo padrão do Nexus), backups em `backups/`.

### 5.4 Modelo de dados inicial (resumo)
```
barbearia_config(id, nome, cnpj?, telefone, endereco, fuso, intervalo_agenda_min, ...)
usuario(id, nome, perfil[admin|recepcao|barbeiro], pin_hash, barbeiro_id?, ativo)
barbeiro(id, nome, cor, foto?, comissao_padrao_pct, ativo)
jornada(id, barbeiro_id, dia_semana, inicio, fim)
bloqueio(id, barbeiro_id?, inicio, fim, motivo)           -- barbeiro_id nulo = barbearia toda
cliente(id, nome, celular, email?, nascimento?, observacoes, ativo, criado_em)
servico(id, nome, categoria, preco_centavos, duracao_min, comissao_pct?, ativo)
barbeiro_servico(barbeiro_id, servico_id, preco_centavos?, duracao_min?, comissao_pct?, comissao_fixa_centavos?)
produto(id, nome, codigo_barras?, custo_medio_centavos, preco_centavos, comissao_pct?, estoque_minimo, ativo)
agendamento(id, cliente_id, barbeiro_id, inicio, fim, status, motivo_cancelamento?, comanda_id?)
agendamento_servico(agendamento_id, servico_id)
comanda(id, cliente_id?, status[aberta|fechada|estornada], aberta_em, fechada_em, caixa_id, desconto_centavos, total_centavos)
comanda_item(id, comanda_id, tipo[servico|produto], ref_id, barbeiro_id?, qtd, preco_unit_centavos, desconto_centavos)
pagamento(id, comanda_id, forma_pagamento_id, valor_centavos, troco_centavos, taxa_pct)
gorjeta(id, comanda_id, barbeiro_id, valor_centavos)
forma_pagamento(id, nome, taxa_pct, prazo_dias, ativo)
comissao(id, comanda_item_id, barbeiro_id, base_centavos, pct, valor_centavos, status[pendente|fechada|anulada], fechamento_id?)
vale(id, barbeiro_id, valor_centavos, data, descricao, fechamento_id?)
fechamento_comissao(id, barbeiro_id, periodo_inicio, periodo_fim, total_comissao, total_vales, total_pagar, fechado_em)
caixa(id, aberto_em, aberto_por, fundo_centavos, fechado_em?, fechado_por?, contado_centavos?, diferenca_centavos?, obs?)
caixa_movimento(id, caixa_id, tipo[sangria|suprimento|ajuste], valor_centavos, motivo, usuario_id)
despesa(id, categoria, descricao, valor_centavos, vencimento, pago_em?, caixa_id?)
estoque_movimento(id, produto_id, tipo[entrada|venda|ajuste|estorno|consumo], qtd, custo_unit_centavos?, ref?, motivo?, usuario_id, criado_em)
auditoria(id, usuario_id, acao, entidade, entidade_id, dados_json, criado_em)
```

### 5.5 Backup
- Reaproveitar o `db.mjs` e o `restore.mjs` do Nexus: `VACUUM INTO` num arquivo temporário, `PRAGMA integrity_check` e `foreign_key_check`, e só então renomear para o nome final. Também o **snapshot automático antes de cada migração**.
- Ao **fechar o caixa** e **uma vez por dia** ao abrir o app, mantendo os últimos 30 diários + 12 mensais.
- Pasta de destino extra configurável (pen drive, pasta do Google Drive/OneDrive). Aviso na tela inicial se o último backup tem mais de 2 dias.
- Restaurar: inspecionar o arquivo (versão, integridade), copiar o banco atual por segurança e trocar.

### 5.6 O que aproveitar do PDV Nexus 2.0

| Do Nexus | Uso na barbearia | Como |
|---|---|---|
| `db.mjs`, `migrations/`, `restore.mjs`, `system-maintenance.mjs` | Banco, migrações, backup e restauração | Copiar quase igual |
| `operator-auth.mjs` (scrypt, sessões locais, perfis) | Login de Admin/Recepção/Barbeiro | Copiar e trocar os perfis |
| `audit-service.mjs` + `command_receipt` (idempotência) + revisão | Auditoria de descontos, estornos, cancelamentos | Copiar |
| `cash-service.mjs` (abertura, sangria, suprimento, fechamento) | Caixa | Copiar quase igual |
| `partial-payments.mjs`, `refunds.mjs`, `item-refunds.mjs` | Pagamento dividido, estorno de comanda/item | Adaptar: estorno também anula comissões |
| `order-lifecycle.mjs`, `order-lines.mjs`, `packages/core/src/order.ts` | Comanda (itens, descontos, totais em centavos) | Adaptar: item de serviço tem `barbeiro_id` |
| `inventory.mjs`, `purchases.mjs` (razão de movimentos, custo médio) | Estoque de produtos | Simplificar: sem fichas técnicas no MVP |
| `non-fiscal-service.mjs`, `windows-raw-printer.mjs` | Recibo não fiscal (V2) | Copiar |
| `sales-export.mjs` (CSV/JSON) | Exportar vendas para o contador | Copiar |
| `management-intelligence.mjs`, `BusinessIntelligence.jsx` | Painel e relatórios | Adaptar indicadores (ocupação, ticket médio por barbeiro) |
| `device-pairing.mjs`, `lan-security.mjs` | (V2) celular do barbeiro vê a própria agenda na LAN | Copiar quando chegar a V2 |
| `commercial-license.mjs`, `package-edition.mjs` | Edição livre vs. comercial, se for vender | Copiar se a resposta da decisão 1 (seção 7) for "vender" |
| `UIPrimitives.jsx`, `NexusTheme.jsx`, `theme.css`, regras de UX da `DIRECAO_VISUAL.md` | Layout, tema, estados de loading/erro/conflito, proteção contra clique duplo | Copiar e trocar a identidade visual |
| `.github/workflows/*` | CI e instalador Windows testado | Copiar |

**O que não serve** e fica de fora: mesas, KDS/cozinha, delivery, pizzaria, cardápio QR, tablets de mesa, balança, multiunidade.

**O que é novo** e não existe no Nexus: agenda por barbeiro, jornadas e bloqueios, fila de espera, cadastro e histórico de clientes, comissões com vales e fechamento de período.

**Forma de reaproveitar:** no começo, **copiar** os módulos necessários para este repositório (ambos são MIT e seus), registrando de qual commit do Nexus veio cada um. Se os dois produtos continuarem evoluindo juntos, extrair depois um pacote comum (ex.: `@artisys/local-core`) com banco, auth, auditoria, caixa e backup.

---

## 6. Roadmap sugerido

| Etapa | Entregas | Estimativa (1 dev, meio período) |
|---|---|---|
| 0. Fundação | Estrutura copiada do Nexus: Electron, host Node, banco e migrações, login, auditoria, backup, tema, CI com instalador | 3 a 5 dias |
| 1. Cadastros | Barbeiros, jornadas, serviços, produtos, clientes, formas de pagamento | 1 a 2 semanas |
| 2. Agenda | @mantine/schedule por barbeiro, criar/mover/cancelar, bloqueios, status, fila de espera | 1 a 2 semanas |
| 3. Comanda + caixa | Adaptar comanda, pagamentos divididos e caixa do Nexus | 1 semana |
| 4. Comissões + estoque | Comissões, vales e fechamento (novo); estoque adaptado do Nexus | 1 a 2 semanas |
| 5. Relatórios + backup | Painel do dia e relatórios; backup já vem da fundação | 1 semana |
| 6. Piloto | Uso real em uma barbearia por 2 a 4 semanas, correções | 2 a 4 semanas |

**MVP utilizável: ~2 meses** (antes ~3, graças ao reaproveitamento do Nexus). Depois: V2 (impressora térmica, contas a pagar/receber, fiado, aniversariantes, exportação, atualização automática).

---

## 7. Decisões (28/11/2026)

| # | Pergunta | Decisão |
|---|---|---|
| 1 | Uma barbearia ou produto para várias? | **Produto** para várias barbearias, com edição livre (MIT) e edição comercial com licença ArtiSys, como o Nexus |
| 2 | Quantos computadores? | **Um PC** por barbearia no MVP. Celular do barbeiro pela LAN fica para a V2 |
| 3 | Barbeiros usam o sistema? | **Só a recepção** no MVP. Login do barbeiro (própria agenda e comissão) na V2 |
| 4 | Como é a comissão? | **% por serviço**, com exceção por barbeiro (e valor fixo opcional). Taxa da maquininha **não** é descontada por padrão (RN-17 configurável) |
| 5 | Gorjeta, fiado, assinatura | **Gorjeta no MVP**. Fiado na V2. Assinatura/clube no futuro |
| 6 | Agendamento online / WhatsApp automático | **Não no MVP**. Só link `wa.me` com mensagem pronta |
| 7 | Nota fiscal | **Fora do escopo**: recibo não fiscal + exportação CSV/JSON para emissão externa |
| 8 | Nome | **Nexus Barber** (provisório), na linha ArtiSys |
| 9 | Código compartilhado com o Nexus | **Copiar** os módulos para este repositório, registrando a origem em `docs/reuse-sources.md`. Extrair pacote comum depois, se fizer sentido |

Plataforma alvo: Windows 10/11 (Linux AppImage como bônus do CI).
