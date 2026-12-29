// Runs before the app. If a script cannot be loaded, the page says so instead of waiting for ever, and looks for a repaired version.
addEventListener('error', e => {
  if (e.target?.tagName !== 'SCRIPT') return;
  const p = document.querySelector('#view .loading'); if (p) p.textContent = 'JetLoc could not start. Your flights are still saved. Connect to the internet, close JetLoc fully and open it again.';
  navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => {});
}, true);
