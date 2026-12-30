(() => {
  'use strict';
  const dialog = document.createElement('dialog');
  dialog.className = 'mascot-assistant';
  dialog.setAttribute('aria-labelledby', 'mascotAssistantTitle');
  dialog.innerHTML = `
    <div class="mascot-assistant-inner">
      <header class="mascot-assistant-header">
        <div class="mascot-assistant-avatar"><img src="./maskot/aiMaskot.jpg" alt=""></div>
        <div><h2 class="mascot-assistant-title" id="mascotAssistantTitle">Daimi AI</h2><p class="mascot-assistant-caption">Daimi köməkçisi</p></div>
        <button class="mascot-assistant-close" type="button" aria-label="Bağla">×</button>
      </header>
      <div class="mascot-assistant-messages" aria-live="polite"><p class="mascot-assistant-message">Salam! Necəsən?</p></div>
      <div class="mascot-assistant-suggestions">
        <button type="button">Bonuslar necə işləyir?</button><button type="button">Möhür nədir?</button><button type="button">Məkanları necə tapım?</button>
      </div>
      <form class="mascot-assistant-form"><input aria-label="Mesaj" placeholder="Mesajını yaz…" maxlength="500" required><button type="submit">Göndər</button></form>
    </div>`;
  document.body.append(dialog);
  const messages = dialog.querySelector('.mascot-assistant-messages');
  const input = dialog.querySelector('input');
  function syncChatViewport() {
    if (!dialog.open) return;
    const viewport = window.visualViewport;
    dialog.style.setProperty('--chat-viewport-height', (viewport?.height || window.innerHeight) + 'px');
    dialog.style.setProperty('--chat-viewport-top', (viewport?.offsetTop || 0) + 'px');
    if (document.activeElement === input) messages.scrollTop = messages.scrollHeight;
  }
  window.visualViewport?.addEventListener('resize', syncChatViewport);
  window.visualViewport?.addEventListener('scroll', syncChatViewport);
  window.addEventListener('resize', syncChatViewport);
  let trigger;
  function addMessage(text, kind) {
    const message = document.createElement('p');
    message.className = `mascot-assistant-message ${kind}`;
    message.textContent = text;
    messages.append(message);
    messages.scrollTop = messages.scrollHeight;
  }
  const history = [];
  let busy = false;
  async function send(text) {
    const message = text.trim();
    if (!message || busy) return;
    busy = true;
    dialog.classList.add('has-messages');
    addMessage(message, 'user');
    input.value = '';
    const submit = dialog.querySelector('button[type="submit"]');
    submit.disabled = true;
    const pending = document.createElement('p');
    pending.className = 'mascot-assistant-message';
    pending.textContent = 'Cavab hazırlanır…';
    messages.append(pending);
    messages.scrollTop = messages.scrollHeight;
    try {
      const response = await fetch(window.apiUrl('/.netlify/functions/daimi-assistant'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, history: history.slice(-6) })
      });
      const data = await response.json();
      if (!response.ok || !data.answer) throw new Error(data.error || 'AI cavab verə bilmədi.');
      addMessage(data.answer, 'assistant');
      history.push({ role: 'user', text: message }, { role: 'model', text: data.answer.slice(0, 3000) });
      if (history.length > 6) history.splice(0, history.length - 6);
    } catch {
      addMessage("Hazırda cavab verə bilmirəm. Bir az sonra yenidən yaz.", 'assistant');
    } finally {
      pending.remove();
      busy = false;
      submit.disabled = false;
    }
  }
  const suggestions = dialog.querySelector('.mascot-assistant-suggestions');
  function updateSuggestions() {
    const adminTab = document.querySelector('[data-admin-section].active');
    const admin = adminTab && adminTab.getClientRects().length > 0;
    const topics = admin
      ? ['Bonus faizini necə dəyişə bilərəm?', 'Hesabatları haradan görüm?', 'Müştəriyə necə mesaj göndərim?']
      : ['Salam', 'Sən kimsən?', 'Bonuslar necə işləyir?'];
    suggestions.replaceChildren(...topics.map(topic => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = topic;
      return button;
    }));
  }
  document.querySelectorAll('[data-daimi-ai-open]').forEach(button => button.addEventListener('click', () => {
    updateSuggestions();
    trigger = button;
    button.setAttribute('aria-expanded', 'true');
    dialog.showModal();
    syncChatViewport();
    messages.scrollTop = messages.scrollHeight;
  }));
  dialog.querySelector('.mascot-assistant-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { trigger?.setAttribute('aria-expanded', 'false'); trigger?.focus(); });
  suggestions.addEventListener('click', event => { const button = event.target.closest('button'); if (button) send(button.textContent); });
  dialog.querySelector('form').addEventListener('submit', event => { event.preventDefault(); send(input.value); });
})();
