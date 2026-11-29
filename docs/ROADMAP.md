# Roadmap

`[x]` só com código + teste no CI. Homologação em PC real de barbearia é item separado.

## P0 Fundação
- [x] Electron endurecido (contextIsolation, sandbox, sem navegação externa, sem permissões)
- [x] Host Node em 127.0.0.1, SQLite `node:sqlite` com WAL, migrações versionadas e cópia antes de migrar
- [x] Primeiro acesso sem senha padrão (12+ caracteres), login scrypt, bloqueio após 5 erros
- [x] Perfis Administrador / Recepção / Barbeiro validados no host
- [x] Auditoria (primeiro acesso, usuários, configurações, backup)
- [x] Comandos idempotentes (`commandId`) e revisão otimista
- [x] Configurações da barbearia
- [x] Backup diário automático, manual, rotação (N diários + 12 mensais) e restauração offline por linha de comando
- [x] Interface React 19 + Mantine 9: primeiro acesso, login, início, configurações, usuários, backup, auditoria
- [x] CI (Ubuntu + Windows), gitleaks, instalador NSIS com instalação silenciosa
- [x] Script de captura de telas e vídeo para material de divulgação
- [ ] Restauração pela interface (com o app reiniciando)
- [ ] Segunda pasta de backup (pen drive / Drive)
- [ ] Atualização automática com autorização (electron-updater)
- [ ] Homologação: instalar num PC Windows real

## P1 Cadastros
- [x] Barbeiros (cor, jornada semanal com manhã/tarde, comissão própria)
- [x] Folgas e bloqueios por barbeiro ou da barbearia toda (recepção também pode)
- [x] Serviços e combos (combo só de serviços avulsos; avisa a economia), preço, duração e comissão por barbeiro
- [x] Produtos com código de barras único, custo, margem e estoque mínimo
- [x] Clientes (nome + celular), busca sem acento ou por parte do número, aviso de celular repetido, link wa.me
- [x] Importar clientes de CSV (";" ou ",", UTF-8 ou Windows-1252) com prévia e erro por linha
- [x] Comissão padrão da barbearia nas configurações
- [x] Script de captura da etapa (`scripts/capture-p1.mjs`)
- [ ] Importar XLSX direto (hoje: salvar como CSV no Excel)
- [ ] Telefone com libphonenumber-js para números estrangeiros (hoje: só Brasil, regra própria)
- [ ] Mesclar clientes duplicados

## P2 Agenda
- [x] Agenda do dia com `@mantine/schedule` (ResourcesDayView): uma linha por barbeiro, com a jornada e os bloqueios ao fundo
- [x] Clicar num horário vazio para agendar; arrastar para remarcar ou trocar de barbeiro; esticar para mudar a duração
- [x] Duração = soma dos serviços com a duração do barbeiro (RN-02); preço previsto congelado no agendamento
- [x] Conflito bloqueado com sugestão de horários livres; encaixe só com senha do administrador (RN-01), registrado na auditoria
- [x] Fora da jornada ou em bloqueio pede confirmação (RN-03); intervalo de limpeza respeitado (RN-04)
- [x] Situações: agendado → confirmado → chegou → em atendimento → concluído; cancelar com motivo; falta só depois do horário (RN-05)
- [x] Aviso de cliente com faltas (RN-07, limite nas configurações) e histórico de atendimentos do cliente
- [x] Fila de espera com "Agendar" já preenchido
- [x] Confirmar pelo WhatsApp (link wa.me com mensagem pronta)
- [x] Script de captura da etapa (`scripts/capture-p2.mjs`)
- [ ] Visão da semana por barbeiro (ResourcesWeekView)
- [ ] Agendamento recorrente (ex.: toda sexta às 18h)
- [ ] Visão em colunas verticais (o componente atual só tem linhas)

## P3 Comanda e caixa
- [x] Comanda aberta pela agenda (já com serviços e barbeiro) ou avulsa; produto por nome ou código de barras
- [x] Desconto em % ou R$, rateado entre os itens; acima do limite só com senha do administrador (RN-11)
- [x] Gorjeta para um barbeiro, fora do faturamento
- [x] Pagamento dividido em várias formas, troco no dinheiro; só fecha quando a soma bate (RN-10)
- [x] Preço congelado e comissão calculada por item no fechamento (serviço → exceção do barbeiro → serviço → barbeiro → padrão)
- [x] Comanda fechada não se edita: estorno com motivo e senha do administrador, anulando a comissão (RN-13)
- [x] Sem caixa aberto não se recebe (RN-12); abertura com troco, sangria e suprimento com motivo
- [x] Fechamento com contagem do dinheiro, diferença com observação obrigatória; histórico para o administrador
- [x] Script de captura da etapa (`scripts/capture-p3.mjs`)
- [x] Recibo impresso / térmico (V2)
- [ ] Taxa da maquininha por forma de pagamento

## P4 Comissões, estoque e relatórios
- [x] Comissão gerada no fechamento da comanda e pendente por barbeiro até o fechamento do período (RN-19)
- [x] Vales (adiantamentos) descontados no fechamento; vale lançado errado pode ser apagado antes de fechar
- [x] Fechamento do período numerado e imutável, com extrato detalhado (regra usada em cada item) e PDF
- [x] Estorno de comanda já paga vira ajuste negativo no período seguinte
- [x] Estoque por movimentos (RN-24): entrada com custo médio ponderado (RN-26), ajuste pela contagem, perda; venda baixa e estorno devolve
- [x] Venda sem saldo avisa; bloqueio configurável (RN-25)
- [x] Painel do dia no Início (recepção sem valores de comissão) e relatórios por período com exportação CSV para o Excel
- [x] Script de captura da etapa (`scripts/capture-p4.mjs`)
- [ ] Taxa da maquininha descontada da base da comissão (RN-17, configurável)
- [ ] Gráficos com Mantine Charts se as barras simples não bastarem

## P5 Fechamento (versão candidata 0.9.0)
- [x] Restaurar backup pela tela: senha do administrador de novo, backup conferido antes, troca ao reiniciar com o banco fechado
- [x] Os dados de antes da restauração ficam na lista como "Antes de restaurar" (dá para desfazer); backup ruim não prende o sistema
- [x] Atualização automática (electron-updater): baixa em segundo plano, instala ao fechar ou com "Reiniciar e atualizar agora"
- [x] Publicação de versão: tag `v*` gera rascunho de release no GitHub; só chega nas barbearias depois de publicar o rascunho
- [x] Edição comercial ArtiSys: licença Ed25519 offline presa ao código da instalação, 14 dias de teste, depois só consulta (nunca prende os dados)
- [x] `npm run license` (gerar chaves, emitir e conferir licenças) e `npm run build:edition` (instalador comercial só com a chave pública)
- [x] Tela "Sobre e licença" com versão, código da instalação, ativação e atualizações
- [x] Roteiro de instalação e homologação no PC da barbearia (`docs/INSTALACAO.md`)
- [ ] Homologação num PC real de barbearia (passo do Victor, com o roteiro)
- [ ] Assinatura de código do instalador (certificado pago; sem ela o Windows mostra o aviso do SmartScreen)
- [ ] Revogação de licença (lista negra assinada) e atualização da edição comercial por endereço próprio
- [ ] 1.0.0 depois da homologação


## V2 Impressora, financeiro, aniversariantes e exportação (0.10.0)
- [x] Recibo não fiscal e conferência da comanda na impressora térmica (58 ou 80 mm), direto pelo Electron sem janela; 2ª via; impressão ao fechar opcional
- [x] Configuração da impressora: escolher a impressora do Windows, papel, cabeçalho, mensagem final e página de teste
- [x] Fiado como forma de pagamento: só cliente cadastrado, vencimento padrão, limite por cliente (acima só com a senha do dono), não entra na gaveta
- [x] Tela Fiado: quem deve, vencidos, lembrete pelo WhatsApp (wa.me) e recebimento no caixa que quita primeiro o que vence antes
- [x] Estorno de comanda com fiado: o que já foi pago volta pelo caixa e o resto é cancelado
- [x] Contas a pagar e a receber (só o dono): categorias, repetição mensal, pagamento parcial, pagar com o dinheiro do caixa, vencidas/hoje/próximos 7 dias no Início
- [x] Aniversariantes: hoje, próximos 7 dias e mês, idade, última visita e "Dar parabéns" no WhatsApp com mensagem das Configurações
- [x] Exportação em Excel (.xlsx) e CSV: clientes, comandas, caixa, comissões e contas, só pelo dono e registrada na auditoria
- [x] Migração 8 preserva pagamentos e movimentos de caixa de bancos antigos
- [x] Script de captura da etapa (`scripts/capture-v2.mjs`)
- [ ] Testar com uma impressora térmica real (Elgin, Bematech, Epson) no PC da barbearia
- [ ] Gaveta de dinheiro acionada pela impressora (comando ESC/POS)
- [ ] Assinatura/clube e agendamento online (fora da V2)
