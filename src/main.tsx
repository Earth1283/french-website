import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/globals.css';
import '@fontsource-variable/dm-sans/index.css';
import '@fontsource-variable/fraunces/index.css';
import './styles/paper.css';
import App from './App';
import { useClassroomStore } from './stores/classroomStore';
import { ErrorBoundary } from './components/ErrorBoundary';

async function start() {
  const role = new URLSearchParams(location.search).get('demo');
  if (
    import.meta.env.DEV &&
    import.meta.env.VITE_CLASS_PREVIEW &&
    (role === 'teacher' || role === 'student')
  ) {
    const store = useClassroomStore.getState();
    const session = await fetch('/sample/' + role).then((r) => r.json());
    store.setConnection(location.origin + '/sample');
    store.markCertTrusted();
    store.setAuth(role, session.token, session.profile);
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  );
}
void start();
const isTauri = '__TAURI_INTERNALS__' in window;

if ('serviceWorker' in navigator && import.meta.env.PROD && !isTauri) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      // SW registration is best-effort; silently ignore failures
    });
  });
}
