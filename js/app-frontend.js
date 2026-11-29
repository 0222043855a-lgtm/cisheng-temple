/**
 * 純信徒前台路由、彈窗與 Toast 管理
 */
window.App = (() => {
  function navigate(route) {
    document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.route === route);
    });
    const main = document.getElementById('main-content');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (route === 'home') {
      Frontend.renderHome(main);
    } else if (route === 'register') {
      Frontend.renderRegister(main);
    } else if (route === 'lookup') {
      Frontend.renderLookup(main);
    }
  }

  function openModal(title, bodyHtml, options = {}) {
    const root = document.getElementById('modal-root');
    const maxW = options.maxWidth || '620px';
    root.innerHTML = `
      <div class="modal-box" style="max-width:${maxW};" onclick="event.stopPropagation()">
        <div class="modal-header">
          <h3>${title}</h3>
          <button class="btn btn-outline btn-sm" onclick="App.closeModal()">✕ 關閉</button>
        </div>
        <div>${bodyHtml}</div>
      </div>
    `;
    root.classList.remove('hidden');
    root.onclick = closeModal;
  }

  function closeModal() {
    const root = document.getElementById('modal-root');
    root.classList.add('hidden');
    root.innerHTML = '';
  }

  function toast(msg) {
    const root = document.getElementById('toast-root');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, 2800);
  }

  window.addEventListener('DOMContentLoaded', () => {
    const params = new URLSearchParams(window.location.search);
    const directEventId = params.get('event');
    if (directEventId) {
      Frontend.openDirectEvent(directEventId);
    } else {
      navigate('home');
    }
  });

  return {
    navigate,
    openModal,
    closeModal,
    toast
  };
})();
