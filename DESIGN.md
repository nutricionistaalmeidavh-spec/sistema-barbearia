# Design

Direção visual **"Azul Nexus"** (escolhida em 29/11/2026): mesma família do PDV Nexus, com mais vida, ícones e movimento.
Os tokens ficam em `apps/ui/src/app.css` (variáveis `--nb-*`) e a paleta do Mantine em `apps/ui/src/theme.jsx`; este arquivo explica a intenção.

- **Menu lateral azul-marinho** (`#0a1f42` → `#071630`), item ativo em azul ArtiSys com brilho. Menu agrupado: Dia a dia, Gestão, Cadastros, Sistema. Usuário e "Sair" no rodapé do menu.
- **Fundo claro** `#f3f6fb`, cartões brancos com borda `#e3e8f1` e sombra leve. Texto `#0d1526`.
- **Azul ArtiSys** `#0b6cff` (`artisys.6`) para ações, links, gráficos e ícones de título.
- Vermelho barbearia `#c8202f` só na marca (poste). Erro continua vermelho do Mantine com texto.
- Tipografia: **Inter** variável, empacotada (sem CDN). Números com algarismos tabulares (sem fonte mono).
- Ícones Lucide em tudo: título de cada tela, indicadores (com cor por assunto: verde dinheiro, azul ticket, violeta pessoas/comissão, laranja caixa, vermelho alerta).
- **Menos texto:** a explicação de cada tela fica no "?" ao lado do título (dica ao passar o mouse). Rótulos curtos; status em minúsculas.
- **Movimento sutil:** a página entra subindo e os blocos aparecem em sequência; números dos indicadores sobem até o valor; barras dos gráficos crescem; cartões sobem 2px no hover; botões afundam ao clicar; modais com "pop". Tudo desliga com `prefers-reduced-motion`.
- Alvo: 1366×768 (PC de recepção) até 1920; menu vira gaveta abaixo de 768px.
