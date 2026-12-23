import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

/**
 * Compensates for Android Edge / File Manager opening local `content://` HTML files
 * in a zoomed-out ~980px virtual viewport on portrait phones (e.g. Xiaomi HyperOS).
 * Scales the root `rem` base dynamically so every typography, icon, and touch target
 * renders at crisp native mobile proportions.
 */
function syncMobileViewportScale() {
  const html = document.documentElement;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const isTouch = navigator.maxTouchPoints > 0 || 'ontouchstart' in window;
  const isPortrait = h > w;

  if (isTouch && isPortrait && w >= 600) {
    const scale = Math.min(2.6, Math.max(1.25, w / 400));
    html.style.fontSize = `${(16 * scale).toFixed(2)}px`;
  } else {
    html.style.fontSize = '';
  }
}

syncMobileViewportScale();
window.addEventListener('resize', syncMobileViewportScale);
window.addEventListener('orientationchange', syncMobileViewportScale);

if (
  !__IS_SINGLEFILE__ &&
  (window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost')
) {
  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      const check = () => {
        if (document.visibilityState === 'visible') {
          registration.update().catch(() => {});
        }
      };
      window.setInterval(check, 30_000);
      document.addEventListener('visibilitychange', check);
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
