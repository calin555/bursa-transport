// Punct de intrare separat pentru CargoBursa Agregate (/agregate). Nu încarcă aplicația principală; folosește aceeași sesiune.
import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import '@fontsource/jetbrains-mono/500.css';
import App from './App';
import { applyTheme } from '../data/prefs';
import { initMonitoring } from '../data/monitoring';
import ErrorBoundary from '../components/ErrorBoundary';
import '../index.css';
import './roles.css';

applyTheme();
initMonitoring();
createRoot(document.getElementById('root')).render(<React.StrictMode><ErrorBoundary><App /></ErrorBoundary></React.StrictMode>);
