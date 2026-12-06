import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { SettingsProvider } from './contexts/SettingsContext';
import { PlayerProvider } from './contexts/PlayerContext';
import './styles/global.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <SettingsProvider>
      <PlayerProvider>
        <App />
      </PlayerProvider>
    </SettingsProvider>
  </React.StrictMode>
);
