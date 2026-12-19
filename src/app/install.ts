// Installing the game as an app, where the browser offers it.
interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let offer: InstallPrompt | null = null;
const standalone = () => matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || (navigator as { standalone?: boolean }).standalone === true;
/** Safari on iPhone and iPad installs from its Share menu, and gives pages no way to ask. */
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function watchInstall(changed: () => void): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    offer = e as InstallPrompt;
    changed();
  });
  window.addEventListener('appinstalled', () => {
    offer = null;
    changed();
  });
}

export const canInstall = (): boolean => !standalone() && (offer !== null || apple);

/** Returns false if the player has to do it by hand. */
export async function install(): Promise<boolean> {
  if (!offer) return false;
  await offer.prompt();
  await offer.userChoice;
  offer = null;
  return true;
}
