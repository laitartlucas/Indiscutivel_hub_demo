// Celebração (Fase 3, ajustes pós-reunião): chuva de confete nas cores da marca + um cartão no centro da tela quando a
// aluna desbloqueia uma conquista, conclui um desafio, atinge uma meta ou alcança um marco de faturamento.
// Inspirado no "Confetti" da Magic UI (21st.dev), refeito em JS puro (canvas, sem biblioteca).
//
// É só uma camada VISUAL: não bloqueia cliques (pointer-events: none), some sozinha e com Esc, e fica fora da árvore
// de acessibilidade (aria-hidden). O anúncio para leitores de tela continua sendo o aviso (toast) de sempre.
// Com "reduzir movimento" no aparelho, não há confete: o cartão aparece e some sem animação.
import { html } from '../lib/html.js';
import { mount } from '../lib/dom.js';
import { icon } from '../ih-icons.js';

const COLORS = ['#dcc289', '#e6d2a2', '#cdb176', '#1a4a30', '#2f6b48', '#f3ead2', '#8b6f3a'];
const ICONS = { achievement: 'trophy', challenge: 'flame', goal: 'metas', milestone: 'gem' };
const KICKERS = { achievement: 'Conquista desbloqueada', challenge: 'Desafio concluído', goal: 'Meta atingida', milestone: 'Marco alcançado' };
export const CELEBRATION_MS = 4800;

const queue = [];
let showing = false;

const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/**
 * Enfileira uma celebração. `kind`: achievement | challenge | goal | milestone. `title`: o nome (da conquista, do desafio,
 * da meta ou do marco); `detail`: segunda linha opcional (ex.: "+50 XP"); `kicker`: substitui o rótulo do tipo.
 */
export function celebrate({ kind = 'achievement', title = '', detail = '', kicker } = {}) {
  if (typeof document === 'undefined' || !document.body) return;
  queue.push({ kind: ICONS[kind] ? kind : 'achievement', title: String(title ?? ''), detail: String(detail ?? ''), kicker: kicker ?? KICKERS[kind] ?? KICKERS.achievement });
  if (!showing) next();
}

function next() {
  const item = queue.shift();
  if (!item) return void (showing = false);
  showing = true;
  show(item, next);
}

function show(item, done) {
  const layer = document.createElement('div');
  layer.className = 'celebration';
  layer.setAttribute('aria-hidden', 'true');
  layer.dataset.kind = item.kind;
  mount(
    layer,
    html`<canvas class="celebration-confetti"></canvas>
      <div class="celebration-card">
        <span class="celebration-glow"></span>
        <span class="celebration-icon">${icon(ICONS[item.kind], { size: 34, stroke: 1.8 })}</span>
        <span class="celebration-kicker">${item.kicker}</span>
        ${item.title ? html`<strong class="celebration-title">${item.title}</strong>` : ''}
        ${item.detail ? html`<span class="celebration-detail">${item.detail}</span>` : ''}
      </div>`,
  );
  document.body.append(layer);

  const stopConfetti = reducedMotion() ? () => {} : confetti(layer.querySelector('canvas'));
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    document.removeEventListener('keydown', onKey, true);
    layer.classList.add('is-leaving');
    setTimeout(
      () => {
        stopConfetti();
        layer.remove();
        done();
      },
      reducedMotion() ? 0 : 320,
    );
  };
  const onKey = (event) => {
    if (event.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey, true);
  const timer = setTimeout(close, CELEBRATION_MS);
}

/** Confete: dois jatos (esquerda e direita, de baixo) + uma chuva leve do alto. Devolve a função que para tudo. */
function confetti(canvas) {
  const ctx = canvas?.getContext?.('2d');
  if (!ctx) return () => {};
  const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
  let width = 0;
  let height = 0;
  const resize = () => {
    width = globalThis.innerWidth;
    height = globalThis.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  globalThis.addEventListener('resize', resize);

  const rand = (a, b) => a + Math.random() * (b - a);
  const particles = [];
  const burst = (x, y, angle, count) => {
    for (let i = 0; i < count; i += 1) {
      const a = ((angle + rand(-28, 28)) * Math.PI) / 180;
      const speed = rand(9, 17);
      particles.push(piece(x, y, Math.cos(a) * speed, -Math.sin(a) * speed));
    }
  };
  const piece = (x, y, vx, vy) => ({
    x,
    y,
    vx,
    vy,
    w: rand(6, 11),
    h: rand(3, 6),
    rot: rand(0, Math.PI * 2),
    spin: rand(-0.25, 0.25),
    tilt: rand(0, Math.PI * 2),
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
    round: Math.random() < 0.25,
    life: 0,
  });
  burst(0, height * 0.95, 62, 90);
  burst(width, height * 0.95, 118, 90);
  for (let i = 0; i < 50; i += 1) particles.push(piece(rand(0, width), rand(-height * 0.4, -10), rand(-1, 1), rand(1, 3)));

  let frame = 0;
  let last = globalThis.performance.now();
  const tick = (now) => {
    const dt = Math.min(2.2, (now - last) / 16.67);
    last = now;
    ctx.clearRect(0, 0, width, height);
    let alive = 0;
    for (const p of particles) {
      p.life += dt;
      p.vy += 0.32 * dt; // gravidade
      p.vx *= 0.985 ** dt; // ar
      p.vy *= 0.985 ** dt;
      p.x += p.vx * dt + Math.sin(p.tilt + p.life / 10) * 0.6;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
      if (p.y > height + 20) continue;
      alive += 1;
      const fade = p.life > 150 ? Math.max(0, 1 - (p.life - 150) / 60) : 1;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.round) {
        ctx.beginPath();
        ctx.arc(0, 0, p.h / 1.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.scale(1, Math.cos(p.life / 6 + p.tilt)); // "vira" no ar
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      }
      ctx.restore();
    }
    frame = alive > 0 ? globalThis.requestAnimationFrame(tick) : 0;
  };
  frame = globalThis.requestAnimationFrame(tick);
  return () => {
    if (frame) globalThis.cancelAnimationFrame(frame);
    globalThis.removeEventListener('resize', resize);
  };
}
