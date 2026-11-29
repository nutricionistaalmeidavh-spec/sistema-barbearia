import { createRoot } from 'react-dom/client';
import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import '@mantine/dates/styles.css';
import '@mantine/schedule/styles.css';
import 'dayjs/locale/pt-br';
import '@fontsource-variable/inter';
import '@fontsource-variable/manrope';
import '@fontsource-variable/fraunces';
import './app.css';
import { Theme } from './theme.jsx';
import App from './App.jsx';
// Direção visual (temporário, para comparar): ?look=navalha|nexus|classica
document.documentElement.dataset.look = new URLSearchParams(location.search).get('look') || localStorage.getItem('nb-look') || 'nexus';
createRoot(document.getElementById('root')).render(<Theme><App /></Theme>);
