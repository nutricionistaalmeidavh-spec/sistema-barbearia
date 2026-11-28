import { createTheme, MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { DatesProvider } from '@mantine/dates';

// Azul ArtiSys como cor principal; vermelho de barbearia só como acento.
const theme = createTheme({
  primaryColor: 'artisys',
  primaryShade: 6,
  autoContrast: true,
  colors: {
    artisys: ['#e8f1ff', '#d0e2ff', '#a1c4ff', '#6ea3ff', '#4487ff', '#2a76ff', '#0b6cff', '#005ae0', '#0050c9', '#0044b0'],
    barber: ['#ffe9eb', '#fdd3d6', '#f6a5ab', '#f0747d', '#ea4b57', '#e7323f', '#c8202f', '#b01a28', '#9c1222', '#88051b'],
  },
  fontFamily: 'Inter, "Segoe UI", system-ui, -apple-system, sans-serif',
  headings: { fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif', fontWeight: '700' },
  defaultRadius: 'md',
  components: { Paper: { defaultProps: { radius: 'lg' } }, Card: { defaultProps: { radius: 'lg' } } },
});

export function Theme({ children }) {
  return <MantineProvider theme={theme} defaultColorScheme="light">
    <Notifications position="top-right" limit={3} />
    <DatesProvider settings={{ locale: 'pt-br', firstDayOfWeek: 0 }}>{children}</DatesProvider>
  </MantineProvider>;
}
