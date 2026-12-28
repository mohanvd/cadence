import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from './components/ErrorBoundary';
import { initAppearance } from './store/appearanceStore';
import App from './App';
import './styles/theme.css';

/* Left in for the machines that ran the progressive web app during development
   and still hold its worker. `public/sw.js` handles everyone else; this handles
   whoever is running the dev server on the same origin the PWA used. */
if (import.meta.env.DEV) {
  navigator.serviceWorker?.getRegistrations().then((registrations) => {
    registrations.forEach((r) => r.unregister());
  });
}

/* An open menu locks scrolling with a `<style>` of its own, which the content
   security policy refuses unless it carries the page's nonce. Tauri writes a new
   one onto the `<style>` in index.html at every load, and this global is where
   the library looks for it. The dev server has no policy and no nonce. */
window.__webpack_nonce__ = document.querySelector('style')?.nonce;

// Paint the saved theme onto the root before React's first render, so the app
// never flashes the default accent on the way to the chosen one.
initAppearance();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
