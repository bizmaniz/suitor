import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './react-shell.css';

if (localStorage.getItem('suitorTheme') !== 'light') {
  document.body.classList.add('dark');
}

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing React root element.');

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>
);
