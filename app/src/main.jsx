import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from './components/ErrorBoundary';
import { initAppearance } from './store/appearanceStore';
import App from './App';
// Single stylesheet entry: theme.css pulls in Tailwind and then the legacy
// sheet into a lower cascade layer, so utilities always win over old rules.
import './styles/theme.css';

/* Left in for the machines that ran the progressive web app during development
   and still hold its worker. `public/sw.js` handles everyone else; this handles
   whoever is running the dev server on the same origin the PWA used. */
if (import.meta.env.DEV) {
  navigator.serviceWorker?.getRegistrations().then((registrations) => {
    registrations.forEach((r) => r.unregister());
  });
}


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
