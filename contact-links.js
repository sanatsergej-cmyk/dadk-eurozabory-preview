(() => {
  'use strict';

  const channels = {
    telegram: '',
    max: '',
    bot: ''
  };

  for (const group of document.querySelectorAll('[data-contact-channels]')) {
    let hasLinks = false;
    for (const link of group.querySelectorAll('[data-contact-channel]')) {
      const address = channels[link.dataset.contactChannel];
      if (!address) continue;
      link.href = address;
      link.hidden = false;
      hasLinks = true;
    }
    group.hidden = !hasLinks;
  }

  const header = document.querySelector('.header');
  const updateHeaderOffset = () => {
    document.documentElement.style.setProperty('--header-offset', Math.ceil(header.getBoundingClientRect().height + 12) + 'px');
  };
  updateHeaderOffset();
  new ResizeObserver(updateHeaderOffset).observe(header);
})();

(() => {
  const toggle = document.querySelector('.menu-toggle');
  if (!toggle) return;
  const header = toggle.closest('.header');
  const nav = header.querySelector('.header-nav');
  const small = matchMedia('(max-width: 1119px)');
  const setOpen = open => {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
    header.classList.toggle('menu-open', open);
    nav.hidden = small.matches && !open;
  };
  const sync = () => {
    toggle.hidden = !small.matches;
    setOpen(false);
  };
  toggle.addEventListener('click', () => setOpen(nav.hidden));
  small.addEventListener('change', sync);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && header.classList.contains('menu-open')) {
      setOpen(false);
      toggle.focus();
    }
  });
  function collapse(event) {
    if (header.classList.contains('menu-open') && (!header.contains(event.target) ||
      (event.type === 'click' && event.target.closest('a')))) setOpen(false);
  }
  document.addEventListener('click', collapse);
  document.addEventListener('focusin', collapse);
  sync();
})();
