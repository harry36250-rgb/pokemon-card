// 底部标签栏：识别页 + 几个“敬请期待”的预告页。切走时暂停摄像头识别。
const tabs = [...document.querySelectorAll('.tabbar .tab')];
const panels = [...document.querySelectorAll('.tab-panel')];

function show(id, push = true) {
  if (!panels.some((p) => p.id === id)) id = 'tab-scan';
  for (const p of panels) p.hidden = p.id !== id;
  for (const t of tabs) {
    const on = t.dataset.tab === id;
    t.classList.toggle('on', on);
    t.setAttribute('aria-current', on ? 'page' : 'false');
  }
  if (id !== 'tab-scan') {
    const start = document.getElementById('startBtn');
    if (start && start.textContent.includes('停止')) start.click();
  }
  if (push) history.replaceState(null, '', id === 'tab-scan' ? location.pathname + location.search : '#' + id.slice(4));
  window.scrollTo({ top: 0 });
}

for (const t of tabs) t.addEventListener('click', () => show(t.dataset.tab));
if (location.hash) show('tab-' + location.hash.slice(1), false);
