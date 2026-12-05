import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import App from './App';
import { applyTheme } from './data/prefs';
import './styles.css';

applyTheme();
createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);

// PWA: service worker înregistrat sub base-ul curent (/bursa-transport/ sau /bursa-transport/dev/)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => {});
  });
}
