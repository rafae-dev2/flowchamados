/* ==========================================================================
   Branco Peres · Link do Dossiê de Chamados Críticos no menu lateral
   Módulo isolado — sem alterações nos bundles minificados ou no Boletim 360.
   ========================================================================== */
(function () {
  'use strict';

  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.__BP_DOSSIE_CRITICOS_NAV_INIT__) return;
  window.__BP_DOSSIE_CRITICOS_NAV_INIT__ = true;

  var NAV_ATTR = 'data-bp-dossie-criticos-nav';
  var TARGET_URL = '/relatorio-chamados-criticos.html';
  var STYLE_ID = 'bp-dossie-criticos-nav-style';
  var rafScheduled = false;

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent =
      '.bp-dossie-nav-pill{' +
        'display:inline-flex;align-items:center;justify-content:center;' +
        'padding:1px 6px;border-radius:4px;' +
        'font-size:10px;font-weight:700;letter-spacing:.06em;line-height:1.45;' +
        'background:rgba(11,106,55,.14);color:#0B6A37;' +
        'border:1px solid rgba(11,106,55,.28);flex-shrink:0;' +
      '}' +
      '[data-theme="dark"] .bp-dossie-nav-pill,.dark .bp-dossie-nav-pill{' +
        'background:rgba(109,178,144,.16);color:#9AD4B6;' +
        'border-color:rgba(109,178,144,.34);' +
      '}';
    (document.head || document.documentElement).appendChild(style);
  }

  function injectSidebarLink() {
    ensureStyle();
    var sidebars = document.querySelectorAll('aside[data-testid="sidebar"]');
    sidebars.forEach(function (aside) {
      var nav = aside.querySelector('nav');
      if (!nav) return;

      var anchorBefore =
        nav.querySelector('a[data-testid="nav-boletim-360"]') ||
        nav.querySelector('a[data-bp-boletim-navigation="true"]') ||
        nav.querySelector('a[data-testid="nav-rel-consolidado"]') ||
        nav.querySelector('a[href="/relatorios/consolidado"]');

      var anchorAfter =
        nav.querySelector('a[data-testid="nav-relatorio"]') ||
        nav.querySelector('a[href="/relatorio"]') ||
        nav.querySelector('a[data-testid="nav-dashboard"]');

      var sampleLink = Array.from(nav.querySelectorAll('a')).find(function (a) {
        return !a.hasAttribute(NAV_ATTR) &&
          !a.hasAttribute('data-bp-boletim-navigation') &&
          !a.hasAttribute('data-bp-orders-navigation') &&
          a.getAttribute('aria-current') !== 'page';
      }) || anchorBefore || anchorAfter;

      if (!sampleLink) return;

      var existing = Array.from(nav.querySelectorAll('a[' + NAV_ATTR + '="true"]'));
      var link = existing[0];
      existing.slice(1).forEach(function (dup) { dup.remove(); });

      if (!link) {
        link = document.createElement('a');
        link.setAttribute(NAV_ATTR, 'true');
        link.setAttribute('data-testid', 'nav-dossie-criticos');
        link.setAttribute('href', TARGET_URL);
        link.setAttribute('aria-label', 'Dossiê de Chamados Críticos');
        link.innerHTML =
          '<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>' +
          '<path d="M14 2v6h6"/>' +
          '<path d="M8 13h8M8 17h5"/>' +
          '</svg>' +
          '<span class="flex-1">Dossiê Críticos</span>' +
          '<span class="bp-dossie-nav-pill">NOVO</span>';
      }

      if (sampleLink.className && link.className !== sampleLink.className) {
        link.className = sampleLink.className;
      }

      if (anchorBefore && anchorBefore.parentElement) {
        if (anchorBefore.previousElementSibling !== link) {
          anchorBefore.parentElement.insertBefore(link, anchorBefore);
        }
      } else if (anchorAfter && anchorAfter.parentElement) {
        if (anchorAfter.nextElementSibling !== link) {
          anchorAfter.insertAdjacentElement('afterend', link);
        }
      } else if (link.parentElement !== nav) {
        nav.appendChild(link);
      }
    });
  }

  function scheduleSync() {
    if (rafScheduled) return;
    rafScheduled = true;
    window.requestAnimationFrame(function () {
      rafScheduled = false;
      injectSidebarLink();
    });
  }

  function boot() {
    injectSidebarLink();
    var observer = new MutationObserver(scheduleSync);
    observer.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
