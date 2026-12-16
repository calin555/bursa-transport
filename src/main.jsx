import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import '@fontsource/jetbrains-mono/500.css';
import App from './App';
import { applyTheme } from './data/prefs';
import { initMonitoring } from './data/monitoring';
import ErrorBoundary from './components/ErrorBoundary';
import './index.css';

applyTheme();
initMonitoring();
createRoot(document.getElementById('root')).render(<React.StrictMode><ErrorBoundary><App /></ErrorBoundary></React.StrictMode>);

// PWA: service worker înregistrat sub base-ul curent (/bursa-transport/ sau /bursa-transport/dev/)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => {});
  });
}
