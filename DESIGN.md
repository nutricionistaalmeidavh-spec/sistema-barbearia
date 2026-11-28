# Design

O CSS de runtime (`apps/ui/src/theme.jsx` e `app.css`) é a fonte canônica; este arquivo explica a intenção.

- **Fundo claro** `#f5f7fb`, superfícies brancas, texto `#0d1526`.
- **Azul ArtiSys** `#0b6cff` (Mantine `artisys.6`) para ações e navegação; navy `#081a35` na marca.
- **Vermelho barbearia** `#c8202f` (Mantine `barber.6`) só como acento (marca, perfil Barbeiro). Nunca para "erro" sem texto.
- Tipografia: Inter com fallback Segoe UI/system-ui, local, sem CDN.
- Um só design system: Mantine 9. Ícones Lucide.
- Vidro leve (blur) apenas nas telas de entrada; telas de trabalho ficam limpas.
- Alvo: 1366×768 (PC de recepção) até 1920; menu vira gaveta abaixo de 768px.
