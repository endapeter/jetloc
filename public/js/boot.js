// Runs before the app. If a script cannot be loaded, the page says so instead of waiting for ever, and looks for a repaired version.
// The language is copied to localStorage for this script alone: it has to speak before the settings can be read.
const chinese = (() => { try { return localStorage.getItem('lang') === 'zh'; } catch { return false; } })();
if (chinese) document.addEventListener('readystatechange', () => { const p = document.querySelector('#view .loading'); if (p && document.readyState === 'interactive') { document.documentElement.lang = 'zh-Hans'; p.textContent = '正在打开手绘本…'; } });
addEventListener('error', e => {
  if (e.target?.tagName !== 'SCRIPT') return;
  const p = document.querySelector('#view .loading'); if (p) p.textContent = chinese ? 'JetLoc 无法启动。你的航班仍然保存着。请连接网络，完全关闭 JetLoc 后重新打开。' : 'JetLoc could not start. Your flights are still saved. Connect to the internet, close JetLoc fully and open it again.';
  navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => {});
}, true);
