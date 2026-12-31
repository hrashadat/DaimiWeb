(function () {
  'use strict';

  const AVATAR_URL = '/assets/daimi-ai-avatar.png';
  const CUSTOMER_CHIPS = [
    'Harada yemək daha məntiqlidir?',
    'Möhürlərim və bonuslarım',
    'Hədəfə ən yaxın obyekt'
  ];
  const ADMIN_CHIPS = [
    'Retention üçün nə edək?',
    'Bugünkü statistika xülasəsi',
    'Push bildiriş mətni yaz'
  ];
  const MAX_SAVED_MESSAGES = 30;
  const threads = { customer: [], admin: [] };
  const state = {
    customerToken: '', customerId: '', customerAuthPromise: null, customerAuthController: null,
    customerRequestController: null, customerAuthGeneration: 0,
    adminSlug: '', adminCode: '', adminName: '', adminRequestController: null
  };
  let activeMode = 'customer';
  let root;
  let dialog;
  let thread;
  let chips;
  let form;
  let input;
  let sendButton;
  let status;
  let retryButton;
  let title;
  let subtitle;
  let returnFocus;
  let retryMessage = null;

  function apiUrl(path) {
    return typeof window.apiUrl === 'function' ? window.apiUrl(path) : path;
  }

  function encodeBasic(value) {
    const bytes = new TextEncoder().encode(value);
    let binary = '';
    bytes.forEach(byte => { binary += String.fromCharCode(byte); });
    return `Basic ${btoa(binary)}`;
  }

  function slug() {
    const value = new URLSearchParams(window.location.search).get('slug') || '';
    return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) ? value : '';
  }

  function readCustomer() {
    try {
      const currentSlug = slug();
      const keys = currentSlug ? [`daimi_customer_${currentSlug}`, 'daimi_customer_account'] : ['daimi_customer_account'];
      for (const key of keys) {
        const value = JSON.parse(localStorage.getItem(key) || 'null');
        if (value && typeof value.id === 'string') return value;
      }
    } catch {}
    return null;
  }

  function customerName(customer) {
    const fullName = [customer?.first_name, customer?.last_name].filter(Boolean).join(' ').trim();
    return fullName || customer?.account_name || 'dostum';
  }

  function loadSavedToken() {
    const customer = readCustomer();
    if (!customer?.id) return;
    try {
      state.customerId = customer.id;
      state.customerToken = sessionStorage.getItem(`daimi_ai_customer_token_${customer.id}`) || '';
    } catch {}
  }

  function threadStorageKey(mode) {
    if (mode === 'customer') {
      return state.customerId
        ? `daimi_ai_chat_customer_${state.customerId}`
        : `daimi_ai_chat_customer_guest_${slug() || 'global'}`;
    }
    return `daimi_ai_chat_admin_${state.adminSlug || 'unknown'}`;
  }

  function restoreThread(mode) {
    try {
      const saved = JSON.parse(localStorage.getItem(threadStorageKey(mode)) || '[]');
      threads[mode] = Array.isArray(saved)
        ? saved.filter(message => message
          && ['user', 'assistant'].includes(message.role)
          && typeof message.text === 'string'
          && message.text.length <= 12000).slice(-MAX_SAVED_MESSAGES)
        : [];
    } catch {
      return;
    }
  }

  function saveThread(mode) {
    try {
      localStorage.setItem(threadStorageKey(mode), JSON.stringify(threads[mode]));
    } catch {
      if (mode === activeMode) setStatus('Söhbəti bu cihazda yadda saxlamaq mümkün olmadı.', true);
    }
  }

  function makeAvatar(className) {
    const avatar = document.createElement('span');
    avatar.className = `daimi-ai-avatar ${className || ''}`.trim();
    avatar.setAttribute('aria-hidden', 'true');
    const fallback = document.createElement('span');
    fallback.className = 'daimi-ai-avatar-fallback';
    fallback.textContent = '✦';
    const image = document.createElement('img');
    image.src = AVATAR_URL;
    image.alt = '';
    image.addEventListener('error', () => image.remove(), { once: true });
    avatar.append(image, fallback);
    return avatar;
  }

  document.querySelectorAll('.daimi-ai-trigger .daimi-ai-avatar img').forEach(image => {
    if (image.complete && !image.naturalWidth) image.remove();
    else image.addEventListener('error', () => image.remove(), { once: true });
  });

  function makeDrawer() {
    if (root) return;
    root = document.createElement('div');
    root.id = 'daimiAiRoot';
    root.className = 'daimi-ai-root';
    root.hidden = true;
    root.innerHTML = `
      <div class="daimi-ai-backdrop" data-close></div>
      <section id="daimiAiDrawer" class="daimi-ai-drawer" role="dialog" aria-modal="true" aria-labelledby="daimiAiTitle" tabindex="-1">
        <header class="daimi-ai-header">
          <div class="daimi-ai-header-avatar-slot"></div>
          <div class="daimi-ai-heading">
            <h2 id="daimiAiTitle"></h2>
            <p><span class="daimi-ai-online" aria-hidden="true"></span><span data-subtitle></span></p>
          </div>
          <button class="daimi-ai-close" type="button" aria-label="Bağla" data-close>×</button>
        </header>
        <div class="daimi-ai-content">
          <nav class="daimi-ai-quick-actions" aria-label="Sürətli suallar"></nav>
          <div class="daimi-ai-thread" role="log" aria-live="polite" aria-relevant="additions text"></div>
          <div class="daimi-ai-composer">
            <form class="daimi-ai-form">
              <textarea class="daimi-ai-input" maxlength="1200" rows="1" aria-label="Mesajınız" placeholder="Sualınızı yazın..."></textarea>
              <button class="daimi-ai-send" type="submit" aria-label="Göndər">↑</button>
            </form>
            <p class="daimi-ai-status" role="status" aria-live="polite"></p>
            <button class="daimi-ai-retry" type="button" hidden>Yenidən cəhd et</button>
          </div>
        </div>
      </section>`;
    document.body.append(root);
    dialog = root.querySelector('.daimi-ai-drawer');
    root.querySelector('.daimi-ai-header-avatar-slot').append(makeAvatar('daimi-ai-header-avatar'));
    thread = root.querySelector('.daimi-ai-thread');
    chips = root.querySelector('.daimi-ai-quick-actions');
    form = root.querySelector('.daimi-ai-form');
    input = root.querySelector('.daimi-ai-input');
    sendButton = root.querySelector('.daimi-ai-send');
    sendButton.addEventListener('pointerdown', event => {
      if (document.activeElement === input) event.preventDefault();
    });
    status = root.querySelector('.daimi-ai-status');
    retryButton = root.querySelector('.daimi-ai-retry');
    title = root.querySelector('#daimiAiTitle');
    subtitle = root.querySelector('[data-subtitle]');
    root.querySelectorAll('[data-close]').forEach(element => element.addEventListener('click', close));
    form.addEventListener('submit', event => {
      event.preventDefault();
      submit(input.value);
    });
    retryButton.addEventListener('click', () => {
      if (retryMessage && retryMessage.mode === activeMode) submit(retryMessage.text, true);
    });
    root.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    });
  }

  function open(mode, trigger) {
    makeDrawer();
    activeMode = mode;
    returnFocus = trigger;
    root.hidden = false;
    requestAnimationFrame(() => root.classList.add('is-open'));
    document.body.classList.add('daimi-ai-open');
    trigger?.setAttribute('aria-expanded', 'true');
    updateHeader();
    renderChips();
    restoreThread(mode);
    renderThread();
    if (!threads[mode].length) {
      if (mode === 'customer') {
        const customer = readCustomer();
        const name = customerName(customer);
        addMessage('assistant', `Salam, ${name}! Mən DaimiAi-yəm. Kartların, möhürlərin və aktiv təkliflərinlə bağlı sual verə bilərsən.`, mode);
        if (!customer?.id || (!state.customerToken && !state.customerAuthPromise)) {
          addMessage('assistant', 'Şəxsi məlumatlarını görmək üçün hesabına daxil ol. Bu söhbət yalnız sənin hesab məlumatlarınla işləyir.', mode);
        } else if (state.customerAuthPromise && !state.customerToken) {
          setStatus('Hesab sessiyası təsdiqlənir...', false);
        }
      } else {
        addMessage('assistant', `Salam${state.adminName ? `, ${state.adminName}` : ''}! Mən DaimiAi-yəm. Obyektinizin göstəriciləri, müştəri saxlama və kampaniya mətnləri barədə sual verə bilərsiniz.`, mode);
      }
    }
    window.setTimeout(() => input.focus({ preventScroll: true }), 80);
  }

  function close() {
    if (!root || root.hidden) return;
    root.classList.remove('is-open');
    document.body.classList.remove('daimi-ai-open');
    document.getElementById(activeMode === 'admin' ? 'adminAiButton' : 'customerAiButton')?.setAttribute('aria-expanded', 'false');
    window.setTimeout(() => { if (!root.classList.contains('is-open')) root.hidden = true; }, 250);
    returnFocus?.focus?.({ preventScroll: true });
  }

  function updateHeader() {
    const admin = activeMode === 'admin';
    title.textContent = admin ? 'DaimiAi Admin Köməkçi' : 'Daimi AI Köməkçi';
    subtitle.textContent = admin ? (state.adminName || 'Admin paneli üçün analitika və kampaniyalar') : 'Sadiqlik kartınız üçün ağıllı köməkçi';
  }

  function renderChips() {
    chips.replaceChildren();
    (activeMode === 'admin' ? ADMIN_CHIPS : CUSTOMER_CHIPS).forEach(label => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'daimi-ai-chip';
      button.textContent = label;
      button.addEventListener('click', () => submit(label));
      chips.append(button);
    });
  }

  function addMessage(role, text, mode = activeMode) {
    threads[mode].push({ role, text });
    threads[mode] = threads[mode].slice(-MAX_SAVED_MESSAGES);
    saveThread(mode);
    if (mode === activeMode) renderThread();
  }

  function messageElement(role, text, typing = false) {
    const bubble = document.createElement('div');
    bubble.className = `daimi-ai-message${role === 'user' ? ' daimi-ai-message-user' : ''}${typing ? ' daimi-ai-typing' : ''}`;
    let message = bubble;
    if (role === 'assistant') {
      message = document.createElement('div');
      message.className = 'daimi-ai-assistant-row';
      message.append(makeAvatar('daimi-ai-message-avatar'), bubble);
    }
    const content = document.createElement('span');
    content.className = 'daimi-ai-message-text';
    if (typing) {
      content.textContent = 'DaimiAi düşünür';
      const dots = document.createElement('span');
      dots.className = 'daimi-ai-typing-dots';
      dots.textContent = '...';
      content.append(dots);
    } else {
      content.textContent = text;
    }
    bubble.append(content);
    return message;
  }

  function renderThread() {
    thread.replaceChildren();
    threads[activeMode].forEach(message => thread.append(messageElement(message.role, message.text)));
    thread.scrollTop = thread.scrollHeight;
  }

  function setStatus(message, isError) {
    status.textContent = message;
    status.dataset.state = isError ? 'error' : '';
  }

  async function submit(rawText, isRetry = false) {
    const text = String(rawText || '').trim();
    if (!text || sendButton.disabled) return;
    const mode = activeMode;
    input.value = '';
    setStatus('', false);
    retryButton.hidden = true;
    if (!isRetry) addMessage('user', text, mode);
    retryMessage = null;
    sendButton.disabled = true;
    const waiting = messageElement('assistant', '', true);
    thread.append(waiting);
    thread.scrollTop = thread.scrollHeight;
    try {
      if (mode === 'customer' && !state.customerToken && state.customerAuthPromise) {
        await state.customerAuthPromise;
      }
      const authorization = mode === 'customer'
        ? `Bearer ${state.customerToken || ''}`
        : encodeBasic(`${state.adminSlug}:${state.adminCode}`);
      if (mode === 'customer' && !state.customerToken) {
        throw new Error('Hesab sessiyası yoxdur. Hesaba yenidən daxil olun.');
      }
      if (mode === 'admin' && (!state.adminSlug || !state.adminCode)) {
        throw new Error('Admin sessiyası yoxdur. Admin panelinə yenidən daxil olun.');
      }
      const requestController = new AbortController();
      const controllerKey = mode === 'customer' ? 'customerRequestController' : 'adminRequestController';
      state[controllerKey] = requestController;
      const priorMessages = threads[mode].slice(0, -1).slice(-29);
      const response = await fetch(apiUrl(mode === 'customer' ? '/api/ai/customer/chat' : '/api/ai/admin/chat'), {
        method: 'POST',
        credentials: 'include',
        signal: requestController.signal,
        headers: { 'Content-Type': 'application/json', Authorization: authorization },
        body: JSON.stringify({
          message: text,
          history: priorMessages.map(message => ({
            role: message.role.toUpperCase(),
            text: message.text.slice(0, 1200)
          }))
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 401 && mode === 'customer') clearCustomerSession();
        throw new Error(response.status === 401 || response.status === 403
          ? 'Sessiya təsdiqlənmədi. Yenidən daxil olub cəhd edin.'
          : 'Cavab alınmadı. Bir az sonra yenidən yoxlayın.');
      }
      addMessage('assistant', typeof payload.reply === 'string'
        ? payload.reply
        : (typeof payload.answer === 'string' ? payload.answer : 'Cavab boş gəldi. Bir az sonra yenidən yoxlayın.'), mode);
      if (payload.fallbackUsed || payload.fallback) setStatus('AI xidməti hazırda məhduddur; real məlumatlarla müvəqqəti cavab göstərildi.', false);
    } catch (error) {
      if (error.name === 'AbortError') return;
      setStatus(error.message || 'Cavab alınmadı.', true);
      retryMessage = { mode, text };
      retryButton.hidden = false;
    } finally {
      state[mode === 'customer' ? 'customerRequestController' : 'adminRequestController'] = null;
      waiting.remove();
      sendButton.disabled = false;
      if (activeMode === mode) input.focus({ preventScroll: true });
    }
  }

  async function authenticateCustomer(phone, accessCode, profile) {
    if (!profile?.id || !phone || !accessCode) return false;
    const generation = state.customerAuthGeneration + 1;
    state.customerAuthGeneration = generation;
    state.customerId = profile.id;
    restoreThread('customer');
    if (root && activeMode === 'customer') renderThread();
    state.customerAuthController?.abort();
    const authController = new AbortController();
    state.customerAuthController = authController;
    const attempt = (async () => {
      try {
        const response = await fetch(apiUrl('/api/ai/customer/session'), {
          method: 'POST',
          credentials: 'include',
          signal: authController.signal,
          headers: { Authorization: encodeBasic(`${phone}:${accessCode}`) }
        });
        if (!response.ok) throw new Error(`AI session authentication failed (${response.status})`);
        const payload = await response.json();
        if (state.customerAuthGeneration !== generation) return false;
        if (typeof payload.token !== 'string' || !payload.token) throw new Error('AI session token missing');
        state.customerToken = payload.token;
        sessionStorage.setItem(`daimi_ai_customer_token_${profile.id}`, payload.token);
        if (root && activeMode === 'customer' && root.classList.contains('is-open')) {
          setStatus('Hesabınız təsdiqləndi. Sualınızı göndərə bilərsiniz.', false);
        }
        return true;
      } catch (error) {
        if (error.name !== 'AbortError') console.warn('DaimiAi müştəri sessiyası qurulmadı.');
        if (state.customerAuthGeneration === generation) state.customerToken = '';
        return false;
      }
    })();
    state.customerId = profile.id;
    state.customerAuthPromise = attempt;
    try { return await attempt; }
    finally {
      if (state.customerAuthPromise === attempt) state.customerAuthPromise = null;
      if (state.customerAuthController === authController) state.customerAuthController = null;
    }
  }

  function clearCustomerSession() {
    try { localStorage.removeItem(threadStorageKey('customer')); } catch {}
    if (state.customerId) {
      try { sessionStorage.removeItem(`daimi_ai_customer_token_${state.customerId}`); } catch {}
    }
    state.customerId = '';
    state.customerToken = '';
    state.customerAuthGeneration += 1;
    state.customerAuthController?.abort();
    state.customerAuthController = null;
    state.customerRequestController?.abort();
    state.customerRequestController = null;
    state.customerAuthPromise = null;
    threads.customer = [];
    if (root && activeMode === 'customer') renderThread();
  }

  function setAdminCredentials(venueSlug, accessCode, venueName) {
    state.adminSlug = venueSlug || '';
    state.adminCode = accessCode || '';
    state.adminName = venueName || '';
    restoreThread('admin');
    if (root && activeMode === 'admin') {
      updateHeader();
      renderThread();
    }
    const button = document.getElementById('adminAiButton');
    if (button) button.classList.toggle('hidden', !state.adminSlug || !state.adminCode);
  }

  function clearAdminSession() {
    try { localStorage.removeItem(threadStorageKey('admin')); } catch {}
    state.adminSlug = '';
    state.adminCode = '';
    state.adminName = '';
    state.adminRequestController?.abort();
    state.adminRequestController = null;
    threads.admin = [];
    if (root && activeMode === 'admin') renderThread();
    document.getElementById('adminAiButton')?.classList.add('hidden');
    if (activeMode === 'admin') close();
  }

  document.getElementById('customerAiButton')?.addEventListener('click', event => {
    loadSavedToken();
    open('customer', event.currentTarget);
  });
  document.getElementById('adminAiButton')?.addEventListener('click', event => open('admin', event.currentTarget));
  loadSavedToken();
  window.DaimiAi = { authenticateCustomer, clearCustomerSession, setAdminCredentials, clearAdminSession };
})();
