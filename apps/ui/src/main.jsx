import { createRoot } from 'react-dom/client';
import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import './app.css';
import { Theme } from './theme.jsx';
import App from './App.jsx';
createRoot(document.getElementById('root')).render(<Theme><App /></Theme>);
