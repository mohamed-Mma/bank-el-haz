// واجهة النرد
import * as svg from './svg.js';

export function renderDice(container, d1 = 0, d2 = 0) {
  container.innerHTML = `
    <div class="die-box" data-die="1">${d1 ? svg.die(d1, 34) : svg.die(6, 34)}</div>
    <div class="die-box" data-die="2">${d2 ? svg.die(d2, 34) : svg.die(6, 34)}</div>
    <div class="total">${d1 && d2 ? d1 + d2 : '—'}</div>`;
}

export function animateDice(container, d1, d2, done) {
  const boxes = container.querySelectorAll('.die-box');
  boxes.forEach((b) => b.classList.add('rolling'));
  let ticks = 0;
  const timer = setInterval(() => {
    ticks += 1;
    boxes.forEach((b, i) => {
      b.innerHTML = svg.die(1 + Math.floor(Math.random() * 6), 34);
    });
    if (ticks >= 8) {
      clearInterval(timer);
      renderDice(container, d1, d2);
      const total = container.querySelector('.total');
      if (total) total.textContent = d1 + d2;
      boxes.forEach((b) => b.classList.remove('rolling'));
      if (done) done();
    }
  }, 60);
}
