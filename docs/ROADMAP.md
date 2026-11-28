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
- [ ] @mantine/schedule com uma coluna por barbeiro, arrastar e esticar
- [ ] Status, encaixe, fila de espera, link wa.me

## P3 Comanda e caixa
- [ ] Comanda com pagamento dividido, desconto com PIN, gorjeta, estorno
- [ ] Abertura, retirada, reforço e fechamento de caixa

## P4 Comissões, estoque e relatórios
- [ ] Regras de comissão, vales, fechamento de período com PDF
- [ ] Estoque por movimentos, painel do dia e relatórios
- [ ] Edição comercial com licença ArtiSys
