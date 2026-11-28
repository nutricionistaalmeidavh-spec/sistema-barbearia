# Contrato de UX

- Sucesso só aparece depois que o host confirma a gravação. Erro mantém o que foi digitado.
- Botões de gravar ficam em carregamento enquanto aguardam; repetir o clique reenvia o mesmo `commandId`.
- Menu mostra só o que existe e o que o perfil pode usar. A permissão é conferida no host.
- Ação que apaga ou troca dados (restaurar, desativar usuário) diz o efeito antes. Nada é apagado fisicamente quando tem histórico.
- Estados obrigatórios: carregando, vazio (com orientação), erro (em português, sem código técnico).
- Foco visível, modal fecha com Esc, alvo de clique de 36px+, `prefers-reduced-motion` respeitado.
- Textos de negócio ("Fazer backup agora"), nunca nomes técnicos na tela principal.
