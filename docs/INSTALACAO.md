# Instalação e homologação no PC da barbearia

Roteiro para a primeira instalação de verdade. Leva uns 40 minutos. Marque cada item; o que falhar vira issue no GitHub com print.

## 1. Antes de ir

- [ ] PC com Windows 10 ou 11 de 64 bits, 4 GB de RAM ou mais, 1 GB livre no disco.
- [ ] Baixar o instalador `Nexus-Barber-Setup-<versão>.exe` da última release publicada no GitHub (aba Releases).
- [ ] Edição comercial: gerar o instalador com `npm run build:edition -- --public-key <publica.pem> --support "<seu WhatsApp>"` e levar num pen drive.
- [ ] Pen drive para a cópia extra de backup.
- [ ] Planilha de clientes da barbearia exportada em CSV (Excel: Salvar como › CSV UTF-8).

## 2. Instalar

- [ ] Rodar o instalador. O Windows mostra "O Windows protegeu o computador" porque o instalador ainda não é assinado: clicar em **Mais informações › Executar assim mesmo**.
- [ ] Manter a pasta padrão. Marcar o atalho na área de trabalho.
- [ ] Abrir o Nexus Barber. Criar o administrador (nome do dono, senha de 12+ caracteres). **Anotar a senha num lugar seguro**: não existe "esqueci a senha" sem outro administrador.
- [ ] Os dados ficam em `%APPDATA%\Nexus Barber\` (banco `barbearia.db`, pasta `backups`, `instalacao.json`).

## 3. Licença (só edição comercial)

- [ ] Abrir **Sobre e licença** e copiar o código da instalação (formato `XXXX-XXXX-XXXX`).
- [ ] No seu PC: `npm run license -- issue --key <privada.pem> --customer "Nome da barbearia" --device XXXX-XXXX-XXXX --expires 2027-12-31`.
- [ ] Colar a chave na tela e clicar em **Ativar**. Deve aparecer "Licenciado para …".
- [ ] Sem ativar, o sistema funciona 14 dias e depois fica só para consulta (backup continua liberado).

## 4. Configurar (com o dono)

- [ ] Configurações: nome, telefone, intervalo da agenda, desconto máximo, comissão padrão, bloquear venda sem estoque.
- [ ] Barbeiros com jornada e cor; serviços e combos; produtos com custo.
- [ ] Estoque: dar entrada da contagem inicial.
- [ ] Clientes: importar o CSV e conferir a prévia antes de confirmar.
- [ ] Criar o usuário da recepção e entrar com ele para conferir que não vê comissões nem relatórios.
- [ ] Fiado: ligar ou desligar, limite por cliente e prazo padrão. Conferir a mensagem de aniversário.
- [ ] Contas a pagar: lançar aluguel, energia e internet (repetidas por mês).

## 5. Teste de um dia (homologação)

Fazer com dados reais de um dia, junto com a recepção:

- [ ] Abrir o caixa com o troco.
- [ ] Agendar, encaixar (pede senha do admin), marcar chegada e falta.
- [ ] Fechar comandas com dinheiro, Pix, cartão e pagamento dividido; com desconto e gorjeta.
- [ ] Vender produto e ver a baixa no estoque.
- [ ] Estornar uma comanda de teste (pede motivo).
- [ ] Sangria e reforço; fechar o caixa contando a gaveta.
- [ ] Início: faturamento do dia bate com o caixa.
- [ ] Comissões: extrato de um barbeiro, salvar o PDF e conferir os valores com o dono.
- [ ] Relatórios: exportar o CSV e abrir no Excel (acentos e valores certos).
- [ ] Exportar planilhas: abrir o Excel de comandas e de caixa e conferir com o dia.
- [ ] Fechar uma comanda no fiado, receber parte dele no caixa e conferir o saldo do cliente.
- [ ] Imprimir a conferência e o recibo de uma comanda na térmica.

## 6. Backup e restauração

- [ ] Backup: **Fazer backup agora**. Copiar o arquivo da pasta `backups` para o pen drive.
- [ ] Lançar algo de teste, depois **Restaurar** o backup que acabou de fazer (pede a senha). O sistema reinicia e o lançamento de teste some.
- [ ] Na lista aparece "Antes de restaurar": restaurar ele traz o lançamento de volta. Depois apagar o teste.
- [ ] Combinar com o dono: copiar a pasta `backups` para o pen drive ou para uma pasta do Google Drive toda semana.

## 7. Atualização

- [ ] Sobre e licença › **Procurar atualização**: deve dizer "versão mais nova" (com internet).
- [ ] Quando sair uma versão nova: você cria a tag (`git tag v0.9.1 && git push origin v0.9.1`), o GitHub gera um rascunho de release, você confere e clica em **Publish release**. A barbearia baixa sozinha e instala ao fechar o sistema. O banco é copiado antes de qualquer migração.

## 8. Fechamento da homologação

- [ ] Desligar o PC sem fechar o sistema (simular queda de energia) e abrir de novo: os dados do dia estão lá.
- [ ] Anotar o que a recepção achou difícil (vira ajuste de tela).
- [ ] Tudo certo: subir a versão para 1.0.0 e publicar.

## Impressora térmica (recibo)

1. Instale a impressora no Windows com o driver do fabricante (Elgin, Bematech, Epson etc.) e imprima a página de teste do Windows.
2. Em **Configurações → Impressora térmica**, escolha a impressora na lista e o papel (58 ou 80 mm). Em branco, usa a impressora padrão do Windows.
3. Preencha o cabeçalho (endereço, CNPJ se quiser) e a mensagem final. Clique em **Imprimir teste**.
4. Se o texto sair cortado ou muito pequeno, confira no driver da impressora se o papel está com a mesma largura.
5. Ligue **Imprimir ao fechar a comanda** se o dono quiser o recibo sempre. Senão, ele sai pelo botão **Imprimir recibo** na comanda.

O recibo não é documento fiscal (está escrito nele).

## Celular dos barbeiros (Wi-Fi da barbearia)

Cada barbeiro pode consultar no próprio celular a agenda dele e as comissões desde o último acerto. Pelo celular dá só para consultar: ninguém marca, recebe ou muda nada.

1. Em **Usuários**, crie um usuário com o perfil **Barbeiro** para cada um.
2. Em **Barbeiros**, abra o cadastro e escolha esse usuário em "Usuário do barbeiro no sistema". Se o nome do usuário for igual ao do cadastro, a ligação é automática.
3. Em **Configurações**, ligue **Celular dos barbeiros**. Aparecem o endereço (por exemplo `http://192.168.0.10:3535`) e um QR code.
4. No celular, conectado ao mesmo Wi-Fi, abra o endereço ou leia o QR code e entre com o usuário do barbeiro.

Regras de segurança:
- Fica desligado até o dono ligar.
- Só aceita aparelhos da rede local; ninguém consegue abrir pela internet.
- Só usuários com o perfil Barbeiro entram pelo celular.
- Cada barbeiro vê apenas a própria coluna da agenda.

**Firewall:** na primeira vez, o Windows pode perguntar se o Nexus Barber pode usar a rede. Marque "Redes privadas".

**Porta em uso:** se outro programa já usa a porta 3535, a tela de Configurações avisa.
