// Estado de navegación compartido entre vistas.
import { D } from './util.js';
export const ctx = {
  view: 'resumen',
  params: {},
  mes: D.thisMonth(),
  vista: localStorage.getItem('fin.vista') || 'hogar',
  stack: [],
  render: () => {},
  go(view, params = {}, push = true) {
    if (push && ctx.view !== view) ctx.stack.push({ view: ctx.view, params: ctx.params });
    ctx.view = view; ctx.params = params;
    ctx.render();
    window.scrollTo(0, 0);
  },
  back() { const p = ctx.stack.pop(); if (p) { ctx.view = p.view; ctx.params = p.params; ctx.render(); } else ctx.go('resumen', {}, false); },
};
