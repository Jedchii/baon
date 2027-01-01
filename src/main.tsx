import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './app/App';
import { ensureSeed } from './data/seed';
import './styles/index.css';

registerSW({ immediate: true });

async function start() {
  try {
    await ensureSeed();
  } catch (e) {
    console.error(e);
  }
  if (navigator.storage?.persist) {
    navigator.storage.persisted().then((p) => (p ? null : navigator.storage.persist())).catch(() => null);
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}

void start();
