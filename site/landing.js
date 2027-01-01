// Landing page behaviour: language choice, the view tabs, the install picker
// and scroll reveals. Each language is its own static page (/, /ka/, /ru/)
// built by scripts/build-site.ts.
(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Remember the switcher choice; the inline script in <head> reads it.
  for (const link of $$('[data-lang]')) {
    link.addEventListener('click', () => {
      try { localStorage.setItem('gzaap-landing-lang', link.dataset.lang); } catch { /* storage blocked */ }
    });
  }

  const header = $('#top');
  const onScroll = () => header.classList.toggle('scrolled', scrollY > 8);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- Tabs (shared by the views and the install picker) ---------- */
  function tablist(list, onSelect) {
    const tabs = $$('[role="tab"]', list);
    const select = (tab, focus) => {
      for (const other of tabs) {
        const on = other === tab;
        other.setAttribute('aria-selected', String(on));
        other.tabIndex = on ? 0 : -1;
      }
      if (focus) tab.focus();
      onSelect(tab);
    };
    list.addEventListener('keydown', event => {
      const index = tabs.indexOf(document.activeElement);
      if (index < 0) return;
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      select(tabs[(index + step + tabs.length) % tabs.length], true);
    });
    for (const tab of tabs) tab.addEventListener('click', () => select(tab, false));
    return { tabs, select };
  }

  /* ---------- The app in the phone ---------- */
  // /demo/ is the app itself with made-up buses, in a sandbox that shares nothing with the real one. The picture stays
  // under it: that is what there is before, after, without it, and when it fails.
  const demo = $('#demo');
  if (demo) {
    const START_MS = 25_000;
    const AWAY_MS = 45_000;
    const phone = $('.hero-phone', demo);
    const [start, stop] = [$('#demo-start'), $('#demo-stop')];
    const failed = $('#demo-failed span');
    // By itself only for a mouse. A finger has to scroll past the phone, and may be on a paid connection.
    let byItself = matchMedia('(hover: hover) and (pointer: fine)').matches && !reducedMotion
      && !navigator.connection?.saveData && !(navigator.deviceMemory < 4);
    let frame = null, timer = 0, away = 0, seen = false, loaded = document.readyState === 'complete', asked = false;

    function show(state) {
      demo.classList.toggle('starting', state === 'starting');
      demo.classList.toggle('running', state === 'running');
      start.hidden = state === 'running' || (state === 'starting' && !asked);
      start.setAttribute('aria-busy', String(state === 'starting'));
      stop.hidden = state !== 'running';
      failed.hidden = state !== 'failed';
      // What is under the running app is not there for a screen reader.
      $('picture', phone).setAttribute('aria-hidden', String(state === 'running'));
    }
    function close(state = 'idle') {
      clearTimeout(timer);
      frame?.remove();
      frame = null;
      show(state);
    }
    function open(byHand) {
      if (frame) return;
      asked = byHand;
      // Keep the sample-time label clear of the sticky header when the visitor starts the demo.
      if (byHand) {
        const box = demo.getBoundingClientRect();
        if (box.top < header.getBoundingClientRect().bottom || box.bottom > innerHeight) {
          demo.scrollIntoView({ block: 'start', behavior: 'instant' });
        }
      }
      frame = document.createElement('iframe');
      frame.title = demo.getAttribute('aria-label');
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.referrerPolicy = 'no-referrer';
      frame.src = `/demo/?lang=${document.documentElement.lang}`;
      phone.append(frame);
      show('starting');
      waitForDemo();
    }
    // A background tab can suspend the animation frames the demo needs before it reports that it is ready.
    function waitForDemo() {
      clearTimeout(timer);
      if (!document.hidden && demo.classList.contains('starting')) timer = setTimeout(fail, START_MS);
    }
    function fail() {
      byItself = false;
      close('failed');
    }

    addEventListener('message', event => {
      // A sandboxed page has no origin; the window is what tells it from any other.
      if (!frame || event.source !== frame.contentWindow || event.origin !== 'null') return;
      if (event.data === 'gzaap-demo:failed') return fail();
      if (event.data !== 'gzaap-demo:ready' || demo.classList.contains('running')) return;
      clearTimeout(timer);
      show('running');
      if (asked) frame.focus({ preventScroll: true });
    });
    start.addEventListener('click', () => open(true));
    // The picture shows buttons, so a press on it means the same.
    $('picture', phone).addEventListener('click', () => open(true));
    stop.addEventListener('click', () => {
      byItself = false;
      close();
      start.focus({ preventScroll: true });
    });

    const fit = () => phone.style.setProperty('--demo-scale', (phone.clientWidth - 20) / 360);
    new ResizeObserver(fit).observe(phone);
    fit();

    const maybe = () => { if (byItself && seen && loaded && !document.hidden) open(false); };
    // The page comes first: its own files and letters are there before the app is asked for.
    if (!loaded) addEventListener('load', () => { loaded = true; maybe(); });
    document.addEventListener('visibilitychange', () => {
      waitForDemo();
      maybe();
    });
    new IntersectionObserver(([entry]) => {
      seen = entry.intersectionRatio >= 0.35;
      maybe();
      clearTimeout(away);
      // Far down the page the app only takes memory. A mouse finds it running again on the way back.
      if (!entry.isIntersecting) away = setTimeout(() => close(), AWAY_MS);
    }, { threshold: [0, 0.35] }).observe(phone);
    show('idle');
    start.hidden = byItself;
  }

  /* ---------- The three screens ---------- */
  const views = $('.views');
  if (views) {
    const screen = $('#screen');
    const caption = $('#view-caption');
    const VIEW_MS = 6000;
    views.style.setProperty('--view-time', `${VIEW_MS}ms`);
    let auto = 0;
    const { tabs, select } = tablist($('.tabs', views), tab => {
      for (const picture of $$('picture', screen)) picture.classList.toggle('on', picture.dataset.screen === tab.dataset.view);
      screen.setAttribute('aria-labelledby', tab.id);
      caption.textContent = $('.tab-text span', tab)?.textContent ?? '';
    });
    const stop = () => { clearInterval(auto); auto = 0; views.classList.remove('playing'); };
    const play = () => {
      if (reducedMotion || auto) return;
      views.classList.add('playing');
      auto = setInterval(() => {
        const current = tabs.findIndex(tab => tab.getAttribute('aria-selected') === 'true');
        select(tabs[(current + 1) % tabs.length], false);
      }, VIEW_MS);
    };
    caption.textContent = $('.tab[aria-selected="true"] .tab-text span', views)?.textContent ?? '';
    // Cycle while the section is on screen, until someone picks a view.
    let touched = false;
    for (const tab of tabs) {
      tab.addEventListener('click', () => { touched = true; stop(); });
      tab.addEventListener('focus', () => { touched = true; stop(); });
    }
    new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !touched) play();
      else stop();
    }, { threshold: 0.45 }).observe(views);

    // A slight tilt that follows the pointer.
    if (!reducedMotion && matchMedia('(hover: hover) and (pointer: fine)').matches) {
      screen.addEventListener('pointermove', event => {
        const box = screen.getBoundingClientRect();
        const x = (event.clientX - box.left) / box.width - 0.5;
        const y = (event.clientY - box.top) / box.height - 0.5;
        screen.style.setProperty('--ry', `${x * 10}deg`);
        screen.style.setProperty('--rx', `${y * -8}deg`);
      });
      screen.addEventListener('pointerleave', () => {
        screen.style.removeProperty('--ry');
        screen.style.removeProperty('--rx');
      });
    }
  }

  /* ---------- Install picker ---------- */
  const seg = $('.seg');
  if (seg) {
    const { tabs, select } = tablist(seg, tab => {
      for (const panel of $$('.panel')) panel.classList.toggle('on', panel.id === tab.getAttribute('aria-controls'));
    });
    const ua = navigator.userAgent;
    const isIos = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const platform = isIos ? 'ios' : /Android/.test(ua) ? 'android' : 'web';
    select(tabs.find(tab => tab.dataset.platform === platform) ?? tabs[0], false);
  }

  // Chrome and Edge offer the app's install prompt here too (same manifest).
  const installButton = $('#install');
  let deferredPrompt = null;
  addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredPrompt = event;
    installButton.hidden = false;
  });
  installButton?.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt().catch(() => {});
    deferredPrompt = null;
    installButton.hidden = true;
  });
  addEventListener('appinstalled', () => { installButton.hidden = true; });

  /* ---------- Reveal on scroll ---------- */
  const reveals = $$('.reveal');
  if ('IntersectionObserver' in window && !reducedMotion) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('seen');
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });
    for (const node of reveals) observer.observe(node);
  } else {
    for (const node of reveals) node.classList.add('seen');
  }

  /* ---------- What is pressed ---------- */
  // Told in passing: a button works the same when the counter is slow, blocked or absent.
  document.addEventListener('click', event => {
    const href = event.target.closest?.('a')?.getAttribute('href') ?? '';
    const name = href.startsWith('/app/') ? 'Open app' : href.endsWith('/releases/latest') ? 'Download APK' : '';
    if (name) window.umami?.track(name)?.catch?.(() => {});
  });
})();
