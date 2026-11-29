# Piloto simulado com personas (v0.9.0)

Um dia fictício de barbearia (sexta, 04/12/2026) usado como teste. Cinco personas usam a tela do jeito que uma pessoa usaria: pelos rótulos e textos visíveis, sem atalhos internos. O roteiro está em `scripts/piloto-personas.mjs`, e todos os dados e senhas são fictícios e gerados a cada execução.

```
npm run ui:build
node scripts/piloto-personas.mjs /tmp/piloto     # prints, vídeos, resultado.json e capturas.md
```

## Personas e cenários

| Persona | Quem é | O que fez no dia |
|---|---|---|
| **Carlos** | Dono da barbearia, usa computador no básico | Primeiro acesso, cadastra serviço e barbeiro com jornada. No fim do dia fecha o caixa com R$ 5 de diferença, vê o relatório e faz o backup |
| **Ana** | Recepcionista no primeiro dia, pouco familiarizada com sistemas | Marca a chegada do cliente, abre a comanda, acrescenta barba e gorjeta, recebe com o caixa ainda fechado, agenda um cliente novo pelo telefone e dá 15% de desconto a um amigo |
| **Júlia** | Recepcionista experiente e apressada | Atende cliente sem hora marcada, vende produto pelo código de barras, divide o pagamento (Pix + débito), dá clique duplo em "Fechar comanda", remarca um atrasado, marca falta, tenta um encaixe em horário ocupado e mexe na mesma comanda em duas abas |
| **Bruno** | Barbeiro iniciante | Entra para ver a agenda dele e quanto já ganhou de comissão |
| **Dia cheio** | Carga simulada | 30 dias com 40 comandas por dia (1.200 comandas), depois mede as telas e a API |

## Resultado

| | Antes (0.9.0) | Depois (este PR) |
|---|---|---|
| Tarefas que deram certo | 26 de 29 | **29 de 29** |
| Gorjeta digitada sem clicar "Aplicar" | **Perdida** (pagou R$ 80, gorjeta gravada R$ 0) | Entra sozinha (R$ 90, gorjeta R$ 10) |
| Datas e horas | Formato americano (12/04/2026, 03:00 PM) | dd/mm/aaaa e 24 h |
| Cliente sem hora marcada | Comanda "Cliente avulso" sem onde pôr o nome | Campo "Quem é o cliente?" (busca cadastro ou só o nome) |
| Cliente novo pelo telefone | Sem onde anotar o celular | Campo "Celular do cliente novo" cria o cadastro junto |
| Mesma comanda em duas telas | "Este cadastro foi alterado em outra tela. Recarregue." (o app não tem botão de recarregar) | Atualiza a comanda sozinha e avisa para conferir |
| Fechar caixa | Valores de Pix, débito e crédito sem rótulo | "Pix R$ … · Débito R$ … · Crédito R$ …" |
| Agenda em notebook (1366 px) | Sempre abre às 08:45, só a manhã aparece | Hoje abre perto da hora atual |
| Início do barbeiro | Tela em branco | Atalho "Abrir a agenda" |
| Barbeiro | Vê a agenda de todos, sem comissões | "Só a minha agenda", "Minhas comissões" e atendimentos do dia no Início |
| Desconto acima do limite / encaixe sem o dono | Recepção travada sem a senha | Libera com motivo; o dono vê em "Liberado sem a sua senha" no Início |
| Caixa fechado | Só aparece ao receber | Faixa laranja no Início com "Abrir o caixa agora" |
| Jornada do barbeiro | Dia por dia; dá para salvar sem jornada | "Usar o horário de terça nos outros dias marcados" e aviso de barbeiro sem jornada |

**Travamentos e desempenho:** nenhum travamento nem erro 5xx. Com 1.200 comandas a API responde em 3 a 14 ms, e a tela de relatórios do mês carrega em cerca de 0,5 s. O clique duplo em "Fechar comanda" fechou uma vez só, e o conflito entre duas abas foi detectado sem perder dados.

## Lista priorizada

### Bloqueadores (corrigidos neste PR)
1. **Gorjeta perdida** quando a recepcionista digita o valor e vai direto em "Receber". Isso dá prejuízo ao barbeiro e gera briga no fim do mês. Agora o desconto e a gorjeta pendentes são aplicados antes de abrir o pagamento.
2. **Datas e horas em formato americano** no agendamento, na lista de espera, no aniversário do cliente e na jornada/folga do barbeiro. Isso confunde dia e mês (12/04 vira 4 de dezembro). Agora tudo usa o formato brasileiro.
3. **Comanda avulsa sem cliente.** O cliente sem hora marcada não aparecia no histórico nem no relatório por cliente.

### Melhorias
Corrigidas neste PR:
- Celular do cliente novo direto no agendamento.
- Atualização automática da comanda em caso de conflito entre telas.
- Rótulos no fechamento do caixa.
- Agenda rolando até a hora atual.
- Atalho para a agenda no Início do barbeiro.
- Se o "Para" da gorjeta ficar vazio, ela vai para o barbeiro do serviço.

Não corrigidas (pequenas, ficam para um próximo ajuste):
- **Caixa fechado:** só aparece como uma linha pequena embaixo de "Receber". Uma faixa no topo das Comandas e da Agenda na primeira hora do dia ajudaria a Ana.
- **Barbeiro sem jornada:** dá para salvar sem jornada e não há aviso. Depois ele não aparece livre na agenda e ninguém entende o motivo.
- **Leitores de tela:** campos obrigatórios são lidos com " *" no nome ("Cliente *").

### Segunda rodada (pedido do Victor: "corrige o que os personas acharam")
Tudo o que estava em "não corrigidas" e em "ideias para a V2" entrou:
1. **Área do barbeiro.**
   - O usuário de perfil Barbeiro é ligado ao cadastro do barbeiro (campo "Usuário do barbeiro no sistema"; sem a ligação, vale o mesmo nome).
   - No Início ele vê os atendimentos dele e quanto tem a receber.
   - A agenda abre com "Só a minha agenda", e há um menu "Minhas comissões" com o extrato e os últimos acertos.
2. **Desconto e encaixe sem a senha do dono.**
   - Nova configuração "Desconto acima do limite e encaixe, sem você por perto". Por padrão, a recepção libera escrevendo um motivo.
   - Tudo vai para a auditoria e para o quadro "Liberado sem a sua senha" no Início do dono.
   - O dono pode voltar a exigir a senha.
3. **Caixa fechado:** faixa laranja no Início da recepção com "Abrir o caixa agora".
4. **Jornada:** botão "Usar o horário de terça nos outros dias marcados". O barbeiro sem jornada aparece em vermelho na lista, e salvar sem jornada pede confirmação.

Ficou de fora:
- **Leitores de tela:** campos obrigatórios ainda são lidos com " *" no nome. Isso é do componente de formulário e não atrapalha quem enxerga a tela.

## O que cada persona sentiu falta
- **Carlos (dono):** uma forma rápida de dizer "terça a sábado, 9h às 19h, almoço 12h às 13h" de uma vez, porque hoje é dia por dia, e um aviso quando um barbeiro fica sem jornada.
- **Ana (recepcionista nova):**
  - saber logo cedo que o caixa está fechado;
  - anotar o celular do cliente novo (corrigido);
  - não depender do dono para dar desconto.
- **Júlia (apressada):**
  - pôr o nome no cliente avulso (corrigido);
  - que a gorjeta valesse sem clicar "Aplicar" (corrigido);
  - não ter que "recarregar" depois de um conflito (corrigido).
- **Bruno (barbeiro):** ver só a agenda dele e quanto já ganhou.

## Prints e vídeos
Os prints e vídeos de antes e depois, com legendas, estão na pasta de mídia do projeto (`2026-12-04-piloto-personas/`). Eles não vão para o repositório.
