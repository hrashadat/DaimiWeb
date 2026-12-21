(function () {
  const PUSH_ENDPOINT = window.apiUrl('/.netlify/functions/push-subscription');
  const COPY = {
    iosInstall: {
      title: 'Kartını telefonuna əlavə et',
      body: 'Bonusları qaçırmamaq üçün aşağıdakı addımları izlə',
      steps: ['Aşağıdakı Paylaş düyməsinə bas', '“Əsas Ekrana Əlavə Et” seç', '“Əlavə et” bas'],
      primary: 'Başa düşdüm, əlavə edirəm'
    },
    push: {
      title: 'Bildirişləri aktiv etmək istəyirsiniz?',
      body: 'Bonus və yeniliklər barədə vaxtında xəbər almaq üçün bildirişlərə icazə verin.',
      primary: 'Bildirişləri aktiv et'
    },
    messages: {
      working: 'Bildirişlər aktivləşdirilir…',
      denied: 'Bildiriş icazəsi verilmədi. İcazəni brauzer ayarlarından dəyişə bilərsiniz.',
      iosInstall: 'Bildirişləri aktiv etmək üçün Ana ekrana qısa yol yaradın (Paylaş → Ana Ekrana Əlavə Et) və yenidən sınayın.',
      permissionNeedsGesture: 'Brauzer icazə sorğusunu avtomatik blokladı. “Bildirişləri aktiv et” düyməsinə toxunaraq yenidən sınayın.',
      unsupported: 'Bu brauzer push bildirişlərini dəstəkləmir. Saytı dəstəklənən brauzerdə və HTTPS bağlantısı ilə açın.',
      saved: 'Bildirişlər aktivdir.',
      missingKeys: 'Bildiriş xidməti qurulmayıb. Sayt administratoruna müraciət edin.',
      missingRestaurant: 'Bildiriş abunəliyi üçün restoran linki tələb olunur.',
      missingCustomer: 'Bildirişləri aktivləşdirmək üçün əvvəl hesabınıza daxil olun.',
      failed: 'Bildirişləri aktivləşdirmək alınmadı. Yenidən cəhd edin.'
    }
  };
  let pushPromptShownThisPage = false;

  function translate(value) {
    return window.DaimiI18n?.t(value) || value;
  }

  function getSlug() {
    const value = new URLSearchParams(window.location.search).get('slug') || '';
    return /^[a-z0-9-]{1,80}$/.test(value) ? value : '';
  }

  function isIosDevice() {
    const ua = navigator.userAgent || '';
    return /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function isPhone() {
    return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  }

  function isStandalone() {
    return navigator.standalone === true || Boolean(window.matchMedia?.('(display-mode: standalone)').matches);
  }

  function createPrompt(kind) {
    document.getElementById('daimiPwaPrompt')?.remove();
    if (kind === 'push') {
      pushPromptShownThisPage = true;
      try { localStorage.setItem(`daimi_push_prompt_seen_${getSlug()}`, '1'); } catch {}
    }
    const copy = COPY[kind];
    const overlay = document.createElement('div');
    overlay.id = 'daimiPwaPrompt';
    overlay.className = `daimi-pwa-overlay${kind === 'iosInstall' ? ' is-ios-install' : kind === 'push' ? ' is-sheet' : ''}`;
    overlay.innerHTML = `
      <section class="daimi-pwa-dialog" role="dialog" aria-modal="true" aria-labelledby="daimiPwaTitle" aria-describedby="daimiPwaDescription" tabindex="-1">
        <div class="daimi-pwa-icon" aria-hidden="true">${kind === 'iosInstall' ? '↥' : '♧'}</div>
        <h2 id="daimiPwaTitle"></h2>
        <p id="daimiPwaDescription"></p>
        ${kind === 'iosInstall' ? '<ol class="daimi-pwa-steps"></ol>' : ''}
        <div class="daimi-pwa-actions">
          <button class="daimi-pwa-primary" type="button" data-primary></button>
          ${copy.secondary ? '<button class="daimi-pwa-secondary" type="button" data-secondary></button>' : ''}
        </div>
        <p class="daimi-pwa-status" role="status" aria-live="polite"></p>
      </section>`;

    overlay.querySelector('#daimiPwaTitle').textContent = translate(copy.title);
    overlay.querySelector('#daimiPwaDescription').textContent = translate(copy.body);
    overlay.querySelector('[data-primary]').textContent = translate(copy.primary);
    const secondary = overlay.querySelector('[data-secondary]');
    if (secondary) secondary.textContent = translate(copy.secondary);
    if (kind === 'iosInstall') {
      const steps = overlay.querySelector('.daimi-pwa-steps');
      copy.steps.forEach(step => { const item = document.createElement('li'); item.textContent = translate(step); steps.append(item); });
    }
    overlay.addEventListener('keydown', event => { if (event.key === 'Escape') event.preventDefault(); });
    overlay.addEventListener('click', event => { if (event.target === overlay) event.preventDefault(); });
    overlay.addEventListener('touchmove', event => { if (event.target === overlay) event.preventDefault(); }, { passive: false });
    overlay.querySelector('[data-primary]').addEventListener('click', async () => {
      if (kind === 'push') return enablePush(overlay);
      if (kind === 'iosInstall') {
        overlay.remove();
        return;
      }
    });
    document.body.append(overlay);
    overlay.querySelector('.daimi-pwa-dialog').focus({ preventScroll: true });
    return overlay;
  }

  function setStatus(overlay, message, state) {
    const status = overlay.querySelector('.daimi-pwa-status');
    status.textContent = translate(message);
    status.dataset.state = state || '';
  }

  function decodeApplicationServerKey(value) {
    const padding = '='.repeat((4 - value.length % 4) % 4);
    const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = window.atob(base64);
    return Uint8Array.from(raw, character => character.charCodeAt(0));
  }

  async function getPushConfig() {
    if (!window.daimiPushConfigPromise) {
      window.daimiPushConfigPromise = fetch(window.apiUrl('/.netlify/functions/push-config'), {
        credentials: 'same-origin',
        cache: 'no-store'
      }).then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || COPY.messages.missingKeys);
        if (!data.publicKey) throw new Error(COPY.messages.missingKeys);
        return data;
      }).catch(error => {
        window.daimiPushConfigPromise = null;
        throw error;
      });
    }
    return window.daimiPushConfigPromise;
  }

  function getCustomerId() {
    try {
      const saved = JSON.parse(localStorage.getItem(`daimi_customer_${getSlug()}`) || 'null');
      return typeof saved?.id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(saved.id) ? saved.id : '';
    } catch { return ''; }
  }

  async function saveSubscription(subscription, customerId = getCustomerId(), slug = getSlug()) {
    if (!slug) throw new Error(COPY.messages.missingRestaurant);
    if (!customerId) throw new Error(COPY.messages.missingCustomer);
    const response = await fetch(PUSH_ENDPOINT, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug, customer_id: customerId, subscription: subscription.toJSON() })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || COPY.messages.failed);
    return data;
  }

  async function enablePush(overlay) {
    const button = overlay.querySelector('[data-primary]');
    button.disabled = true;
    setStatus(overlay, COPY.messages.working, '');
    try {
      if (isIosDevice() && !isStandalone()) {
        overlay.remove();
        createPrompt('iosInstall');
        return;
      }
      if (!window.isSecureContext || !('Notification' in window) || !('PushManager' in window) || !('serviceWorker' in navigator)) {
        throw new Error(COPY.messages.unsupported);
      }

      // Keep this permission request directly in the click handler's activation.
      const permission = Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
      if (permission === 'granted') {
        const [config, registration] = await Promise.all([getPushConfig(), navigator.serviceWorker.ready]);
        let subscription = await registration.pushManager.getSubscription();
        if (!subscription) subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeApplicationServerKey(config.publicKey) });
        if (getSlug() && getCustomerId()) await saveSubscription(subscription);
        window.dispatchEvent(new Event('daimi-push-enabled'));
      } else {
        setStatus(overlay, permission === 'denied'
          ? 'Bildirişlər brauzer ayarlarında bloklanıb. Sayt ayarlarından bildirişlərə icazə ver, sonra yenidən bas.'
          : 'İcazə pəncərəsi tamamlanmadı. Davam etmək üçün “İcazə ver” düyməsinə yenidən bas.', 'error');
        button.disabled = false;
        window.setTimeout(() => { if (overlay.isConnected && !button.disabled) overlay.remove(); }, 5000);
        return;
      }
      overlay.remove();
    } catch (error) {
      const text = error.message === COPY.messages.missingKeys
        ? COPY.messages.missingKeys
        : error.message === COPY.messages.missingRestaurant
          ? COPY.messages.missingRestaurant
          : error.message === COPY.messages.missingCustomer
            ? COPY.messages.missingCustomer
          : COPY.messages.failed;
      console.warn('Bildiriş abunəliyi qurulmadı:', text);
      setStatus(overlay, text, 'error');
      button.disabled = false;
      window.setTimeout(() => { if (overlay.isConnected && !button.disabled) overlay.remove(); }, 5000);
    }
  }

  async function requestPermissionAndSubscribe(customerId = getCustomerId(), restaurantSlugs = getSlug()) {
    const slugs = [...new Set((Array.isArray(restaurantSlugs) ? restaurantSlugs : [restaurantSlugs]).filter(slug => /^[a-z0-9-]{1,80}$/.test(slug || '')))];
    if (!slugs.length || !customerId) throw new Error(COPY.messages.missingCustomer);
    if (isIosDevice() && !isStandalone()) {
      createPrompt('iosInstall');
      throw new Error(COPY.messages.iosInstall);
    }
    if (!('Notification' in window) || !('PushManager' in window) || !('serviceWorker' in navigator) || !window.isSecureContext) {
      throw new Error(COPY.messages.unsupported);
    }
    let permission;
    try {
      permission = Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
    } catch (error) {
      if (error?.name === 'NotAllowedError') throw new Error(COPY.messages.permissionNeedsGesture);
      throw error;
    }
    if (permission !== 'granted') {
      throw new Error(permission === 'default' ? COPY.messages.permissionNeedsGesture : COPY.messages.denied);
    }

    const registration = await navigator.serviceWorker.ready;
    const config = await getPushConfig();
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeApplicationServerKey(config.publicKey)
      });
    }
    for (const slug of slugs) await saveSubscription(subscription, customerId, slug);
    window.dispatchEvent(new Event('daimi-push-enabled'));
    return true;
  }

  async function getActiveSubscription() {
    if (!('serviceWorker' in navigator)) return null;
    try { return await (await navigator.serviceWorker.ready).pushManager.getSubscription(); }
    catch { return null; }
  }

  async function unsubscribeNotifications(customerId = getCustomerId(), restaurantSlugs = getSlug()) {
    const slugs = [...new Set((Array.isArray(restaurantSlugs) ? restaurantSlugs : [restaurantSlugs]).filter(slug => /^[a-z0-9-]{1,80}$/.test(slug || '')))];
    if (!slugs.length || !customerId) throw new Error(COPY.messages.missingCustomer);
    const subscription = await getActiveSubscription();
    if (!subscription) return false;
    for (const slug of slugs) {
      const response = await fetch(PUSH_ENDPOINT, {
        method:'DELETE', credentials:'same-origin', headers:{ 'Content-Type':'application/json' },
        body:JSON.stringify({ slug, customer_id:customerId, endpoint:subscription.endpoint })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || COPY.messages.failed);
    }
    await subscription.unsubscribe();
    window.dispatchEvent(new Event('daimi-push-disabled'));
    return true;
  }

  async function initialize() {
    initializeEntryPrompts();
    let registration;
    if ('serviceWorker' in navigator && window.isSecureContext) {
      try {
        registration = await navigator.serviceWorker.register('./service-worker.js', { scope: './' });
        await navigator.serviceWorker.ready;
      } catch (error) {
        console.warn('Daimi service worker qeydiyyatı alınmadı:', error);
      }
    }
    await promptIfNotificationsInactive(registration);
  }

  async function promptIfNotificationsInactive(registration) {
    if (!document.body.classList.contains('daimi-customer') || !getSlug() || !getCustomerId() || !isPhone()) return false;
    if ('Notification' in window && Notification.permission === 'granted' && registration?.pushManager) {
      try {
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) {
          const customerId = getCustomerId();
          if (customerId) saveSubscription(subscription, customerId).catch(error => console.warn('Bildiriş abunəliyi müştəri ilə əlaqələndirilmədi:', error));
          return false;
        }
      } catch (error) {
        console.warn('Bildiriş abunəliyi yoxlanmadı:', error);
      }
    }
    let alreadyPrompted = false;
    try { alreadyPrompted = localStorage.getItem(`daimi_push_prompt_seen_${getSlug()}`) === '1'; } catch {}
    const permissionInactive = !('Notification' in window) || Notification.permission !== 'granted';
    if (permissionInactive && !alreadyPrompted && !pushPromptShownThisPage && !document.getElementById('daimiPwaPrompt')) createPrompt('push');
    return true;
  }

  function initializeEntryPrompts() {
    window.addEventListener('beforeinstallprompt', event => {
      if (/Android/i.test(navigator.userAgent || '') && !isStandalone()) event.preventDefault();
    });
  }

  window.DaimiPush = {
    open() {
      if (!getSlug() || !getCustomerId()) return false;
      return true;
    },
    async promptOnStartup() {
      if (!getSlug()) return false;
      let registration;
      if ('serviceWorker' in navigator && window.isSecureContext) {
        try { registration = await navigator.serviceWorker.ready; } catch {}
      }
      return promptIfNotificationsInactive(registration);
    },
    requestPermissionAndSubscribe,
    unsubscribeNotifications,
    async hasSubscription() { return Boolean(await getActiveSubscription()); },
    canRequestPermission() {
      return !(isIosDevice() && !isStandalone());
    },
    getInstallGuidance() {
      return COPY.messages.iosInstall;
    },
    async syncCustomer() {
      if (!getSlug() || !getCustomerId() || !('serviceWorker' in navigator) || !('Notification' in window) || Notification.permission !== 'granted') return;
      try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) await saveSubscription(subscription);
      } catch (error) {
        console.warn('Bildiriş abunəliyi müştəri ilə əlaqələndirilmədi:', error);
      }
    }
  };
  window.dispatchEvent(new Event('daimi-pwa-ready'));

  window.addEventListener('daimi-language-change', () => {
    const overlay = document.getElementById('daimiPwaPrompt');
    if (!overlay) return;
    const kind = overlay.classList.contains('is-ios-install') ? 'iosInstall' : 'push';
    const copy = COPY[kind];
    overlay.querySelector('#daimiPwaTitle').textContent = translate(copy.title);
    overlay.querySelector('#daimiPwaDescription').textContent = translate(copy.body);
    overlay.querySelector('[data-primary]').textContent = translate(copy.primary);
    const secondary = overlay.querySelector('[data-secondary]');
    if (secondary) secondary.textContent = translate(copy.secondary);
    const steps = overlay.querySelector('.daimi-pwa-steps');
    if (steps) [...steps.children].forEach((item, index) => { item.textContent = translate(copy.steps[index]); });
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => initialize().catch(error => console.warn('PWA başlanmadı:', error)), { once: true });
  } else {
    initialize().catch(error => console.warn('PWA başlanmadı:', error));
  }
})();
