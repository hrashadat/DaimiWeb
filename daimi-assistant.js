(() => {
  'use strict';
  const dialog = document.createElement('dialog');
  dialog.className = 'mascot-assistant';
  dialog.setAttribute('aria-labelledby', 'mascotAssistantTitle');
  dialog.innerHTML = `
    <div class="mascot-assistant-inner">
      <header class="mascot-assistant-header">
        <div class="mascot-assistant-avatar"><img src="./maskot/aiMaskot.jpg" alt=""></div>
        <div><h2 class="mascot-assistant-title" id="mascotAssistantTitle">Daimi AI</h2><p class="mascot-assistant-caption">Köməkçi · görünüş önbaxışı</p></div>
        <button class="mascot-assistant-close" type="button" aria-label="Bağla">×</button>
      </header>
      <div class="mascot-assistant-messages" aria-live="polite"><p class="mascot-assistant-message">Salam! Mən Daimi köməkçisiyəm. Aşağıdakı mövzulardan birini seçə bilərsən.</p></div>
      <div class="mascot-assistant-suggestions">
        <button type="button">Bonuslar necə işləyir?</button><button type="button">Möhür nədir?</button><button type="button">Məkanları necə tapım?</button>
      </div>
      <form class="mascot-assistant-form"><input aria-label="Mesaj" placeholder="Mesajını yaz…" maxlength="500" required><button type="submit">Göndər</button></form>
    </div>`;
  document.body.append(dialog);
  const messages = dialog.querySelector('.mascot-assistant-messages');
  const input = dialog.querySelector('input');
  let trigger;
  function addMessage(text, kind) {
    const message = document.createElement('p');
    message.className = `mascot-assistant-message ${kind}`;
    message.textContent = text;
    messages.append(message);
    messages.scrollTop = messages.scrollHeight;
  }
  function previewReply(text) {
    const value = text.toLocaleLowerCase('az');
    if (value.includes('bonus')) return 'Bonus balansını “Bonuslarım” bölməsində görə bilərsən. Məkan kartında irəliləyişin də göstərilir.';
    if (value.includes('möhür')) return 'Möhürlər məkan kartındakı irəliləyişini göstərir. Kartda hədəfə neçə möhür qaldığını görə bilərsən.';
    if (value.includes('məkan')) return '“Məkanları kəşf et” bölməsini açaraq restoranları və ünvanları görə bilərsən.';
    return 'Bu, görünüş önbaxışıdır. Canlı AI cavabları hələ qoşulmayıb.';
  }
  function send(text) {
    if (!text.trim()) return;
    addMessage(text.trim(), 'user');
    addMessage(previewReply(text), 'assistant');
    input.value = '';
  }
  document.querySelectorAll('[data-daimi-ai-open]').forEach(button => button.addEventListener('click', () => {
    trigger = button;
    button.setAttribute('aria-expanded', 'true');
    dialog.showModal();
  }));
  dialog.querySelector('.mascot-assistant-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { trigger?.setAttribute('aria-expanded', 'false'); trigger?.focus(); });
  dialog.querySelectorAll('.mascot-assistant-suggestions button').forEach(button => button.addEventListener('click', () => send(button.textContent)));
  dialog.querySelector('form').addEventListener('submit', event => { event.preventDefault(); send(input.value); });
})();
