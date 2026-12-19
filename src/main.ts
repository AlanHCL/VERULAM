import { Session } from './app/session';
import { Stage } from './render/stage';
import './ui/style.css';

const hud = document.getElementById('hud')!;

try {
  const stage = new Stage(document.getElementById('view') as HTMLCanvasElement);
  const session = new Session(stage, hud);
  stage.start(() => {});
  if (import.meta.env.DEV) Object.assign(window, { verulam: { stage, session } });
} catch (err) {
  console.error(err);
  hud.innerHTML =
    '<div class="dialog open"><div class="sheet"><h1>VERULAM</h1><p class="lead">This browser could not start 3D graphics. Check that hardware acceleration (WebGL 2) is turned on, then reload.</p></div></div>';
}

// Keeps the game playable without a connection. Only for the published build: while
// developing, stored copies would get in the way.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((err) => console.warn('Offline play is not available', err));
  });
}
