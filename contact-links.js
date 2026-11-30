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
