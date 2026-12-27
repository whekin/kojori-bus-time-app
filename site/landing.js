// Landing page behaviour: language choice, the live departure board, the
// view tabs, the install picker and scroll reveals. Each language is its own
// static page (/, /ka/, /ru/) built by scripts/build-site.ts; text that this
// script shows comes from hidden [data-msg] elements so it is translated too.
(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lang = document.documentElement.lang || 'en';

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

  /* ---------- Live departure board ---------- */
  // Mirrors the app's Buses screen: the next bus on a card, then the later ones.
  // Labels match the app's translations. When TTC does not answer, the times
  // come from the timetable the site publishes for the apps (scripts/build-pwa.ts).
  const board = $('#board');
  if (board) {
    const msg = (key, values = {}) => ($(`[data-msg="${key}"]`, board)?.textContent ?? key)
      .replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''));
    // Stops and patterns of the app's first trip, Tbilisi ⇄ Kojori.
    const TRIPS = {
      kojori: { stop: '1:3932', patterns: { 380: '0:01', 316: '1:01' }, direction: 'toKojori', from: 'tbilisi', to: 'kojori', stopName: 'stopTbilisi' },
      tbilisi: { stop: '1:3078', patterns: { 380: '1:01', 316: '0:01' }, direction: 'toTbilisi', from: 'kojori', to: 'tbilisi', stopName: 'stopKojori' },
    };
    const REFRESH_MS = 30_000;
    // TTC that did not answer is left alone for a while.
    const RETRY_MS = 5 * 60_000;
    const DAY_MS = 86_400_000;
    const TBILISI_MS = 4 * 3_600_000;
    const cache = {};
    const nextSlot = $('#next');
    const laterBlock = $('#later-block');
    const later = $('#later');
    const heading = $('.board-dir', board);
    const timeFormat = new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : lang, { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Tbilisi' });
    const plural = new Intl.PluralRules(lang);
    const clockAt = minutes => timeFormat.format(new Date(Date.now() + minutes * 60_000));
    const relative = minutes => {
      if (minutes < 1) return msg('now');
      if (minutes >= 60) return msg('in-hours', { hours: Math.floor(minutes / 60), minutes: minutes % 60 });
      const form = plural.select(minutes);
      return msg(['one', 'few', 'many'].includes(form) ? `in-${form}` : 'in-other', { count: minutes });
    };
    let dir = 'kojori';

    const el = (tag, className, ...children) => {
      const node = document.createElement(tag);
      if (className) node.className = className;
      node.append(...children);
      return node;
    };
    const stale = entry => Date.now() - entry.at >= (entry.live ? REFRESH_MS : RETRY_MS);

    function note(text) {
      nextSlot.replaceChildren(el('div', 'next-card note', text));
      laterBlock.hidden = true;
    }

    function nextCard(dep) {
      const source = dep.live ? el('small', 'live', el('i'), msg('live')) : el('small', '', msg('scheduled'));
      const head = el('div', 'next-head', el('span', 'route-badge', dep.route), el('span', 'next-copy', el('b', '', msg('nextDeparture')), source));
      const label = relative(dep.min);
      let hero, side;
      if (dep.live) {
        // "In 20 mins" with a large number: what matters is how long is left.
        const text = label.charAt(0).toLocaleUpperCase(lang) + label.slice(1);
        const match = dep.min < 60 ? text.match(/\d+/) : null;
        hero = el('p', 'next-hero');
        if (match) hero.append(text.slice(0, match.index), el('em', '', match[0]), text.slice(match.index + match[0].length));
        else hero.append(text);
        side = el('p', 'next-side', el('b', '', clockAt(dep.min)));
        if (dep.scheduled != null) side.append(dep.min === dep.scheduled ? msg('onTime') : msg('scheduledAt', { time: clockAt(dep.scheduled) }));
      } else {
        hero = el('p', 'next-hero time', clockAt(dep.min));
        side = el('p', 'next-side', label);
      }
      return el('div', `next-card r${dep.route}`, head, el('div', 'next-times', hero, side));
    }

    function render(animate) {
      const entry = cache[dir];
      if (!entry) return;
      board.classList.toggle('planned', !entry.live);
      board.classList.toggle('settled', !animate);
      $('#board-note').textContent = msg(entry.live ? 'foot' : 'footPlan');
      if (entry.error) { note(msg('error')); return; }
      const elapsed = Math.floor((Date.now() - entry.at) / 60_000);
      const rows = entry.list
        // A bus that is seen may be late; one that is only planned is gone at its minute.
        .filter(dep => dep.live || dep.min >= elapsed)
        .map(dep => ({
          ...dep,
          min: Math.max(0, dep.min - elapsed),
          scheduled: dep.scheduled == null ? null : dep.scheduled - elapsed,
        }))
        .slice(0, 4);
      if (!rows.length) { note(msg('empty')); return; }
      nextSlot.replaceChildren(nextCard(rows[0]));
      later.replaceChildren(...rows.slice(1).map(dep => {
        const meta = el('span', dep.live ? 'row-meta live' : 'row-meta', ...(dep.live ? [el('i')] : []), relative(dep.min));
        return el('li', `r${dep.route}`, el('span', 'bus-tag', dep.route), el('span', 'row-time', clockAt(dep.min)), meta);
      }));
      laterBlock.hidden = rows.length < 2;
    }

    async function fromTtc(trip) {
      const path = `/v2/stops/${trip.stop}/arrival-times?locale=en&ignoreScheduledArrivalTimes=false`;
      const response = await fetch(`/app/ttc?path=${encodeURIComponent(path)}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();
      return (Array.isArray(data) ? data : [])
        .filter(item => trip.patterns[item.shortName] === item.patternSuffix)
        .map(item => {
          const live = Boolean(item.realtime) && Number.isFinite(item.realtimeArrivalMinutes);
          const scheduled = Number.isFinite(item.scheduledArrivalMinutes) ? item.scheduledArrivalMinutes : null;
          return { route: item.shortName, live, scheduled: live ? scheduled : null, min: live ? item.realtimeArrivalMinutes : scheduled };
        })
        .filter(item => Number.isFinite(item.min) && item.min >= 0 && item.min <= 120)
        .sort((a, b) => a.min - b.min);
    }

    let timetable = null;
    const siteTimetable = () => {
      timetable ??= fetch('/app/timetable.json').then(response => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json();
      }).catch(error => { timetable = null; throw error; });
      return timetable;
    };

    // Today's buses and tomorrow's, on Tbilisi time. Past the days TTC vouches for, the week repeats.
    async function fromTimetable(trip) {
      const { schedules } = await siteTimetable();
      const now = new Date(Date.now() + TBILISI_MS); // to be read as UTC
      const minute = now.getUTCHours() * 60 + now.getUTCMinutes();
      const list = [];
      for (const route of Object.keys(trip.patterns)) {
        const periods = schedules[`${route}_${trip.direction}`] ?? [];
        for (const ahead of [0, 1]) {
          const day = new Date(now.getTime() + ahead * DAY_MS);
          const period = periods.find(({ serviceDates }) => serviceDates.includes(day.toISOString().slice(0, 10)))
            ?? periods.find(({ serviceDates }) => serviceDates.some(date => new Date(date).getUTCDay() === day.getUTCDay()));
          const times = period?.stops.find(({ id }) => id === trip.stop)?.arrivalTimes ?? '';
          for (const time of times.split(',').filter(Boolean)) {
            const [hours, minutes] = time.split(':').map(Number);
            const min = ahead * 1440 + hours * 60 + minutes - minute;
            if (min >= 0) list.push({ route, live: false, scheduled: null, min });
          }
        }
      }
      return list.sort((a, b) => a.min - b.min).slice(0, 24);
    }

    async function load(target) {
      const trip = TRIPS[target];
      let list = [];
      try { list = await fromTtc(trip); } catch { /* the timetable below */ }
      const live = list.length > 0;
      try {
        if (!live) list = await fromTimetable(trip);
        cache[target] = { at: Date.now(), list, live };
      } catch {
        cache[target] = { at: Date.now(), error: true };
      }
      if (target === dir) render(true);
    }

    function showTrip(animate) {
      const trip = TRIPS[dir];
      board.dataset.dir = dir;
      $('#trip-from').textContent = msg(trip.from);
      $('#trip-to').textContent = msg(trip.to);
      $('#trip-stop').textContent = msg(trip.stopName);
      if (animate && !reducedMotion) {
        heading.classList.remove('swap');
        void heading.offsetWidth;
        heading.classList.add('swap');
      }
      const entry = cache[dir];
      if (entry && !stale(entry)) render(true);
      else load(dir);
    }

    $('#flip').addEventListener('click', () => {
      dir = dir === 'kojori' ? 'tbilisi' : 'kojori';
      showTrip(true);
    });
    setInterval(() => {
      if (document.hidden) return;
      const entry = cache[dir];
      if (!entry || stale(entry)) load(dir);
      else render(false);
    }, 15_000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && cache[dir] && stale(cache[dir])) load(dir);
    });
    showTrip(false);
    // Warm the way back so the flip is instant.
    setTimeout(() => { if (!cache.tbilisi) load('tbilisi'); }, 1500);
  }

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
