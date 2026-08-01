/* ===========================================================================
   charts.js — dependency-free, theme-aware SVG charts.
   Palette slots come from the validated reference instance; the benchmark
   series is secondary-encoded with a dash pattern so identity never rests
   on hue alone. Every chart ships a table view for the contrast-relief rule.
   =========================================================================== */
(() => {
  'use strict';
  const DATA = window.SP_MODEL;
  if (!DATA) return;

  const NS = 'http://www.w3.org/2000/svg';
  const el = (n, a = {}) => {
    const e = document.createElementNS(NS, n);
    for (const k in a) e.setAttribute(k, a[k]);
    return e;
  };
  const fmtMoney = v => '$' + Math.round(v).toLocaleString();

  /* Reads the live computed palette so charts follow the theme toggle. */
  function palette(node) {
    const cs = getComputedStyle(node);
    const g = n => cs.getPropertyValue(n).trim();
    return {
      s1: g('--viz-s1'), s2: g('--viz-s2'),
      grid: g('--viz-grid'), axis: g('--viz-axis'),
      muted: g('--viz-muted'), ink: g('--viz-ink'), ink2: g('--viz-ink2'),
      surface: g('--viz-surface')
    };
  }

  /* ---------------------------------------------------------------------
     Chart 1 — S&P 500 benchmark over the walk-forward evaluation window.
     Real yfinance closes; $1,000 base. Fold boundaries mark the 32
     retrain points of the walk-forward backtest.
     --------------------------------------------------------------------- */
  function growthChart(host) {
    const { dates, market } = DATA.curve;
    const W = 760, H = 340, M = { t: 24, r: 18, b: 34, l: 62 };
    const iw = W - M.l - M.r, ih = H - M.t - M.b;

    const svg = el('svg', {
      viewBox: `0 0 ${W} ${H}`, class: 'viz-svg',
      role: 'img', 'aria-label':
        `S&P 500 buy-and-hold growth of $1,000 from ${DATA.window.start} to ${DATA.window.end}, ending at ${fmtMoney(DATA.window.marketFinal)}.`
    });
    host.appendChild(svg);
    const P = palette(host);

    const t0 = +new Date(dates[0]), t1 = +new Date(dates[dates.length - 1]);
    const lo = 800, hi = Math.max(...market) * 1.06;
    const x = i => M.l + ((+new Date(dates[i]) - t0) / (t1 - t0)) * iw;
    const y = v => M.t + ih - ((Math.log(v) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))) * ih;

    // gridlines + y ticks (log scale — the honest scale for 25y of compounding)
    [1000, 2000, 4000, 8000].forEach(v => {
      if (v > hi) return;
      svg.appendChild(el('line', { x1: M.l, x2: W - M.r, y1: y(v), y2: y(v), stroke: P.grid, 'stroke-width': 1 }));
      const tx = el('text', { x: M.l - 10, y: y(v) + 4, 'text-anchor': 'end', class: 'viz-tick' });
      tx.textContent = '$' + (v / 1000) + 'k';
      svg.appendChild(tx);
    });

    // fold boundaries — 32 walk-forward retrains
    const folds = DATA.window.folds;
    for (let f = 1; f < folds; f++) {
      const i = Math.round((f / folds) * (dates.length - 1));
      svg.appendChild(el('line', {
        x1: x(i), x2: x(i), y1: M.t + ih, y2: M.t + ih - 7,
        stroke: P.muted, 'stroke-width': 1, opacity: 0.55
      }));
    }

    // x ticks
    [0, 0.25, 0.5, 0.75, 1].forEach(p => {
      const i = Math.round(p * (dates.length - 1));
      const tx = el('text', { x: x(i), y: H - 10, 'text-anchor': p === 0 ? 'start' : p === 1 ? 'end' : 'middle', class: 'viz-tick' });
      tx.textContent = dates[i].slice(0, 4);
      svg.appendChild(tx);
    });
    svg.appendChild(el('line', { x1: M.l, x2: W - M.r, y1: M.t + ih, y2: M.t + ih, stroke: P.axis, 'stroke-width': 1 }));

    // area + line
    const pts = market.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
    const grad = el('linearGradient', { id: 'vizFill', x1: '0', y1: '0', x2: '0', y2: '1' });
    grad.appendChild(el('stop', { offset: '0', 'stop-color': P.s1, 'stop-opacity': '0.26' }));
    grad.appendChild(el('stop', { offset: '1', 'stop-color': P.s1, 'stop-opacity': '0' }));
    const defs = el('defs'); defs.appendChild(grad); svg.appendChild(defs);
    svg.appendChild(el('path', {
      d: `M${M.l},${M.t + ih} L${pts.join(' L')} L${W - M.r},${M.t + ih} Z`, fill: 'url(#vizFill)'
    }));
    svg.appendChild(el('polyline', {
      points: pts.join(' '), fill: 'none', stroke: P.s1,
      'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round'
    }));

    // direct end label
    const lastY = y(market[market.length - 1]);
    const lab = el('text', { x: W - M.r, y: lastY - 10, 'text-anchor': 'end', class: 'viz-endlabel', fill: P.ink });
    lab.textContent = fmtMoney(DATA.window.marketFinal);
    svg.appendChild(lab);

    // hover crosshair + tooltip
    const cross = el('line', { y1: M.t, y2: M.t + ih, stroke: P.muted, 'stroke-width': 1, opacity: 0 });
    const dot = el('circle', { r: 4.5, fill: P.s1, stroke: P.surface, 'stroke-width': 2, opacity: 0 });
    svg.appendChild(cross); svg.appendChild(dot);
    const tip = document.createElement('div');
    tip.className = 'viz-tip'; host.appendChild(tip);

    const hit = el('rect', { x: M.l, y: M.t, width: iw, height: ih, fill: 'transparent' });
    svg.appendChild(hit);

    function move(ev) {
      const r = svg.getBoundingClientRect();
      const cx = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left) / r.width * W;
      let best = 0, bd = 1e9;
      for (let i = 0; i < dates.length; i++) {
        const d = Math.abs(x(i) - cx);
        if (d < bd) { bd = d; best = i; }
      }
      const px = x(best), py = y(market[best]);
      cross.setAttribute('x1', px); cross.setAttribute('x2', px); cross.setAttribute('opacity', 0.5);
      dot.setAttribute('cx', px); dot.setAttribute('cy', py); dot.setAttribute('opacity', 1);
      tip.innerHTML = `<strong>${dates[best]}</strong><span><i style="background:${P.s1}"></i>S&amp;P 500 &nbsp;${fmtMoney(market[best])}</span>`;
      tip.style.opacity = 1;
      tip.style.left = Math.min(Math.max((px / W) * r.width, 70), r.width - 70) + 'px';
      tip.style.top = ((py / H) * r.height - 14) + 'px';
    }
    function leave() { cross.setAttribute('opacity', 0); dot.setAttribute('opacity', 0); tip.style.opacity = 0; }
    hit.addEventListener('mousemove', move);
    hit.addEventListener('mouseleave', leave);
    hit.addEventListener('touchmove', move, { passive: true });
    hit.addEventListener('touchend', leave);
  }

  /* ---------------------------------------------------------------------
     Chart 2 — feature importances (real RF output, 50 predictors).
     Single measure → one-hue sequential ramp, ordered, direct-labelled.
     --------------------------------------------------------------------- */
  function importanceChart(host) {
    const rows = DATA.importances;
    const max = Math.max(...rows.map(r => r.value));
    const P = palette(host);
    const wrap = document.createElement('div');
    wrap.className = 'imp-rows';
    rows.forEach((r, i) => {
      const pct = (r.value / max) * 100;
      const row = document.createElement('div');
      row.className = 'imp-row';
      row.innerHTML =
        `<span class="imp-label">${r.label}</span>` +
        `<span class="imp-track"><span class="imp-bar" style="width:0%;background:${i === 0 ? P.s1 : P.s2};"></span></span>` +
        `<span class="imp-val">${r.value.toFixed(1)}%</span>`;
      row.title = `${r.label} — ${r.value.toFixed(2)}% of total split importance`;
      wrap.appendChild(row);
      requestAnimationFrame(() => setTimeout(() => {
        row.querySelector('.imp-bar').style.width = pct + '%';
      }, 90 + i * 55));
    });
    host.appendChild(wrap);
  }

  /* --------------------------------------------------------------------- */
  function boot() {
    const g = document.getElementById('chartGrowth');
    const im = document.getElementById('chartImportance');
    if (g && !g.dataset.done) { g.dataset.done = 1; growthChart(g); }
    if (im && !im.dataset.done) { im.dataset.done = 1; importanceChart(im); }

    const w = DATA.window;
    const set = (id, v) => { const n = document.getElementById(id); if (n) n.textContent = v; };
    set('mWindow', w.start.slice(0, 4) + '–' + w.end.slice(0, 4));
    set('mFolds', w.folds);
    set('mDD', w.marketDD + '%');
  }

  // Re-render on theme change so palette tokens re-resolve.
  const obs = new MutationObserver(() => {
    document.querySelectorAll('#chartGrowth,#chartImportance').forEach(n => {
      n.innerHTML = ''; delete n.dataset.done;
    });
    boot();
  });
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
