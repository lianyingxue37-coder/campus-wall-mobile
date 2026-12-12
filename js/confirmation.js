// 校园墙和运营后台共用。使用原生模态框隔离焦点，旧 WebView 退回系统确认。
(() => {
  let active = null;
  window.confirmCampusAction = function ({ title, detail, accept, cancel = '取消' }) {
    if (active) return Promise.resolve(false);
    const dialog = document.createElement('dialog');
    const fallback = () => Boolean(window.confirm(`${title}\n\n${detail}`));
    if (typeof dialog.showModal !== 'function') return Promise.resolve(fallback());
    dialog.className = 'campus-confirm';
    dialog.setAttribute('aria-labelledby', 'campusConfirmTitle');
    dialog.setAttribute('aria-describedby', 'campusConfirmDetail');
    dialog.innerHTML = `<h2 id="campusConfirmTitle"></h2><p id="campusConfirmDetail"></p>
      <form method="dialog">
        <button type="submit" value="cancel" autofocus></button>
        <button type="submit" value="accept"></button>
      </form>`;
    dialog.querySelector('h2').textContent = title;
    dialog.querySelector('p').textContent = detail;
    dialog.querySelector('[value=cancel]').textContent = cancel;
    dialog.querySelector('[value=accept]').textContent = accept;
    active = dialog;
    return new Promise((resolve) => {
      const finish = (confirmed) => {
        active = null;
        dialog.remove();
        resolve(confirmed);
      };
      dialog.addEventListener('close', () => finish(dialog.returnValue === 'accept'), { once: true });
      document.body.appendChild(dialog);
      try {
        dialog.showModal();
      } catch {
        finish(fallback());
      }
    });
  };
})();
