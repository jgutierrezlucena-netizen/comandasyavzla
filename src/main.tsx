import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

const isFileProtocol =
  typeof window !== 'undefined' && window.location.protocol === 'file:';

const isCapacitorNative =
  typeof window !== 'undefined' &&
  Boolean(
    (
      window as unknown as {
        Capacitor?: { isNativePlatform?: () => boolean };
      }
    ).Capacitor?.isNativePlatform?.()
  );

if (isCapacitorNative) {
  import('@capacitor/status-bar')
    .then(({ StatusBar, Style }) => {
      void StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
      void StatusBar.setStyle({ style: Style.Light }).catch(() => {});
      void StatusBar.setBackgroundColor({ color: '#ffffff' }).catch(() => {});
    })
    .catch(() => {});
}

if (!isFileProtocol && !isCapacitorNative) {
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      updateSW(true);
    },
  });
}

if (
  import.meta.env.DEV &&
  'serviceWorker' in navigator &&
  !document.getElementById('vite-plugin-pwa:register-dev-sw')
) {
  const registerDevSw = () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // Ignored in restricted iframe contexts
    });
  };
  if (document.readyState === 'complete') {
    registerDevSw();
  } else {
    window.addEventListener('load', registerDevSw, { once: true });
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
