(() => {
  'use strict';
  if (!window.matchMedia || !matchMedia('(prefers-reduced-motion: no-preference)').matches) return;

  // Контент виден до первого события и без поддержки наблюдателя.
  const sections = document.querySelectorAll(
    '#services .section-top, #cards .card, .about-copy, .sample, ' +
    '#process h2, .steps li, .contact-text, .contact-options'
  );
  if (sections.length && typeof IntersectionObserver === 'function') {
    const reveal = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        reveal.unobserve(target);
        target.classList.add('motion-in');
      }
    });
    sections.forEach(section => reveal.observe(section));
  }

  // Поиск и автообновление пересоздают карточку. Отмечаем изменения
  // только в текущей заявке после появления сохранённого статуса или плана.
  const entry = document.getElementById('entry');
  if (!entry || typeof MutationObserver !== 'function') return;
  function snapshot() {
    const ticket = document.querySelector('#inbox .ticket[aria-pressed="true"]');
    return {
      id: ticket?.dataset.id,
      status: entry.querySelector('.badge')?.textContent,
      ready: !!entry.querySelector('#plan ol')
    };
  }
  let previous = snapshot();
  const updates = new MutationObserver(() => {
    const next = snapshot();
    if (next.id && next.id === previous.id) {
      if (next.status !== previous.status) {
        entry.querySelector('.badge')?.classList.add('motion-status');
        document.querySelector('#inbox .ticket[aria-pressed="true"] .badge')?.classList.add('motion-status');
      }
      if (next.ready && !previous.ready) entry.querySelector('#plan').classList.add('motion-in');
    }
    previous = next;
  });
  updates.observe(entry, { childList: true, subtree: true });
})();
