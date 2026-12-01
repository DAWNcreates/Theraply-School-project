// Theraply — portail. Two small behaviours:
//  1. hovering or focusing a route lights up its node and edge in the constellation (and back);
//  2. the cast of the storyboards is drawn with the storyboards' own kit (window.D, draw.js).

(function () {
  'use strict';

  // ---------------------------------------------------------------- 1. route ↔ node
  const hero = document.querySelector('.hero');
  const linked = document.querySelectorAll('.hero [data-piece]');

  function light(piece) {
    hero.dataset.lit = piece;
  }
  function dim() {
    delete hero.dataset.lit;
  }

  linked.forEach((el) => {
    const piece = el.dataset.piece;
    el.addEventListener('pointerenter', () => light(piece));
    el.addEventListener('pointerleave', dim);
    el.addEventListener('focus', () => light(piece));
    el.addEventListener('blur', dim);
  });

  // ---------------------------------------------------------------- 2. the cast
  // Same looks as ihm/storyboards/assets/boards.js (the cast `L`), so the faces match.
  const looks = {
    youssef: { skin: '#D9A27E', hair: 'short', hairColor: '#2B2028', top: '#5867C9', collar: 'shirt', beard: true },
    lina: { skin: '#E6B593', hair: 'long', curly: true, hairColor: '#3A2622', top: '#E58FA6', collar: 'hoodie', earrings: true },
    habib: { skin: '#C98F6B', hair: 'white', hairColor: '#ECE9F2', top: '#8C7660', collar: 'cardigan', glasses: true, mustache: true, old: true },
  };

  if (window.D && typeof window.D.avatar === 'function') {
    document.querySelectorAll('.cast__face').forEach((face) => {
      const look = looks[face.dataset.look];
      if (look) face.innerHTML = window.D.avatar(look, face.dataset.expr || 'smile');
    });
  }
})();
