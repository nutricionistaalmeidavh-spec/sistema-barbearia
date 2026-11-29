import { createTheme, MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { DatesProvider } from '@mantine/dates';

// Direção "Azul Nexus": azul ArtiSys nas ações, azul-marinho no menu. Tokens de menu e fundo ficam em app.css (--nb-*).
const theme = createTheme({
  primaryColor: 'artisys',
  primaryShade: 6,
  autoContrast: true,
  colors: {
    artisys: ['#e8f1ff', '#d0e2ff', '#a1c4ff', '#6ea3ff', '#4487ff', '#2a76ff', '#0b6cff', '#005ae0', '#0050c9', '#0044b0'],
    barber: ['#ffe9eb', '#fdd3d6', '#f6a5ab', '#f0747d', '#ea4b57', '#e7323f', '#c8202f', '#b01a28', '#9c1222', '#88051b'],
  },
  fontFamily: 'var(--nb-font-body)',
  fontFamilyMonospace: 'var(--nb-font-num)',
  headings: { fontFamily: 'var(--nb-font-display)', fontWeight: '700' },
  defaultRadius: 'md',
  cursorType: 'pointer',
  components: {
    Paper: { defaultProps: { radius: 'lg' } },
    Card: { defaultProps: { radius: 'lg' } },
    Badge: { defaultProps: { radius: 'sm' }, styles: { root: { textTransform: 'none', fontWeight: 600, letterSpacing: 0 } } },
    Modal: { defaultProps: { radius: 'lg', transitionProps: { transition: 'pop', duration: 180 }, overlayProps: { backgroundOpacity: 0.35, blur: 3 } } },
    Drawer: { defaultProps: { overlayProps: { backgroundOpacity: 0.3, blur: 2 } } },
    Tooltip: { defaultProps: { transitionProps: { transition: 'fade', duration: 120 } } },
    Menu: { defaultProps: { radius: 'md', transitionProps: { transition: 'pop-top-right', duration: 140 } } },
    Table: { defaultProps: { highlightOnHover: true, verticalSpacing: 'sm' } },
  },
});

export function Theme({ children }) {
  return <MantineProvider theme={theme} defaultColorScheme="light">
    <Notifications position="top-right" limit={3} />
    <DatesProvider settings={{ locale: 'pt-br', firstDayOfWeek: 0 }}>{children}</DatesProvider>
  </MantineProvider>;
}
