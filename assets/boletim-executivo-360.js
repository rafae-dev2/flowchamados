/* ==========================================================================
   Branco Peres · Chamados Críticos Flow (v4.0 Premium BI)
   Módulo JS isolado — Sem alterações nos bundles minificados existentes.
   - Item próprio no menu lateral (#boletim-executivo-360)
   - Leitura automática: fetch passivo Supabase -> IndexedDB -> localStorage ->
     window.__LAST_SAFRA_VIEW__ -> importação CSV/JSON -> demo opt-in
   - Identidade Forest & Gold Branco Peres (Light / Dark / A4 / Bobina)
   ========================================================================== */
(function () {
  'use strict';

  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.__BP_BOLETIM_360_INITIALIZED__) return;
  window.__BP_BOLETIM_360_INITIALIZED__ = true;

  var HASH = '#boletim-executivo-360';
  var NAV_ATTR = 'data-bp-boletim-navigation';
  var WORKSPACE_ATTR = 'data-bp-boletim-workspace';
  var CACHE_LS_KEY = 'chamados-flow.cache.v1';
  var CACHE_IDB_NAME = 'chamados-flow-cache';
  var CACHE_IDB_STORE = 'snapshots';
  var ACTION_STATUS_KEY = 'bp360_action_status_v1';
  var THEME_OVERRIDE_KEY = 'bp360_theme_override_v1';
  var LOGO_URL = '/assets/bp360-agribusiness-lockup.jpg';
  var CSS_URL = '/assets/boletim-executivo-360.css?v=4.0';
  var REPORT_VERSION = 'v4.0';

  /* Escala 6x2 — mesma âncora do bundle principal (2025-12-31, ciclo 24 dias) */
  var ESCALA_EPOCH = Date.UTC(2025, 11, 31);
  var DAY_MS = 86400000;
  var TURMA_OFFSETS = { 1: 0, 2: 6, 3: 18, 4: 12 };

  var CRITICAL_META = {
    '953': { label: 'Sem Apontamento', short: 'SEM APONT.', action: 'Auditar apontamento no SGPA com o operador e validar sinal do computador de bordo.' },
    '900': { label: 'Refeição e/ou Café - HR', short: 'REFEIÇÃO/CAFÉ', action: 'Verificar aderência à janela padrão de refeição e evitar excedentes acima do limite.' },
    '925': { label: 'Troca de Turno - HR', short: 'TROCA TURNO', action: 'Alinhar rendição em campo nos horários 07h / 15h / 23h para reduzir fila de troca.' },
    '40000': { label: 'MOTOR OCIOSO', short: 'MOTOR OCIOSO', action: 'Reforçar desligamento do motor em paradas > 5 min e revisar rotina de espera em talhão.' },
    '301': { label: 'Parada Divergente', short: 'PAR. DIVERG.', action: 'Conferir aderência do código de parada lançado no terminal versus situação real.' },
    '302': { label: 'Produtiva Divergente', short: 'PROD. DIVERG.', action: 'Recalibrar orientação de apontamento produtivo para evitar distorção de eficiência.' },
    '980': { label: 'Abastecimento Motor Ligado', short: 'ABAST. LIGADO', action: 'Aplicar DDS imediato de segurança operacional e protocolo obrigatório de abastecimento.' },
    '978': { label: 'Engate-Desengate Implemento', short: 'ENGATE/DESENG.', action: 'Acompanhar tempo de manobra e sequência de apontamento no engate/desengate.' },
    '963': { label: 'CHECKLIST', short: 'CHECKLIST', action: 'Garantir preenchimento íntegro do checklist na abertura de turno antes do deslocamento.' },
    '998': { label: 'VELOCIDADE ABAIXO', short: 'VEL. ABAIXO', action: 'Checar condição de pista/carreador, carga e calibração operacional com o motorista.' },
    '20000': { label: 'VELOCIDADE ACIMA', short: 'VEL. ACIMA', action: 'Realizar feedback imediato de segurança viária e monitorar reincidência na telemetria.' }
  };

  var FALLBACK_LOGO_SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" aria-hidden="true">' +
    '<circle cx="60" cy="60" r="56" fill="#0F5233" stroke="#D4AF37" stroke-width="5"/>' +
    '<circle cx="60" cy="60" r="46" fill="#F6C82B"/>' +
    '<text x="60" y="71" text-anchor="middle" font-family="system-ui,sans-serif" font-size="40" font-weight="900" fill="#0B3B2B">bp</text>' +
    '</svg>';

  /* Passive fetch capture buffer */
  var captured = {
    chamados: null,
    codigos: null,
    colaboradores: null,
    controladores: null,
    frentes: null,
    info: null,
    turmas: null,
    ts: 0,
    byId: new Map(),
    dirty: false
  };

  /* Module runtime state */
  var state = {
    isOpen: false,
    rawRows: [],
    rows: [],
    lookups: { codigos: {}, info: {}, colaboradores: {}, controladores: {} },
    sourceLabel: 'Aguardando base',
    sourceKind: 'empty', // 'live' | 'cache' | 'view' | 'import' | 'demo' | 'empty'
    sourceTs: null,
    themeOverride: readStorage(THEME_OVERRIDE_KEY, 'auto'), // 'auto' | 'light' | 'dark'
    resolvedTheme: 'light',
    period: '7d', // 'today' | '7d' | '15d' | 'month' | 'all' | 'custom'
    dateFrom: '',
    dateTo: '',
    frente: 'ALL',
    turno: 'ALL',
    turma: 'ALL',
    impacto: 'ALL',
    canal: 'ALL',
    controlador: 'ALL',
    quickKpi: 'NONE', // 'NONE' | 'CRIT' | 'NOSUCCESS' | 'ERROR' | 'REPEAT' | 'PENDING'
    search: '',
    trendMode: 'daily', // 'daily' | 'hourly'
    actionFilter: 'ALL', // 'ALL' | 'P1' | 'P2' | 'P3' | 'OPEN'
    auditOpen: false,
    auditSortKey: 'datetime',
    auditSortDir: 'desc',
    auditPage: 1,
    auditPageSize: 25,
    actionStatuses: readJsonStorage(ACTION_STATUS_KEY, {}),
    exportMenuOpen: false,
    modal: null,
    cachedLogoDataUrl: null,
    cachedCssText: null
  };

  var dom = {
    workspace: null,
    hiddenMain: null,
    hiddenMainPrevDisplay: '',
    modalBackdrop: null,
    toast: null,
    fileInput: null
  };

  var toastTimer = null;
  var rafScheduled = false;
  var lastSearchDebounce = null;
  var currentViewCache = null;

  /* ========================================================================
     UTILITIES
     ======================================================================== */
  function readStorage(key, fallback) {
    try {
      var v = window.localStorage.getItem(key);
      return v == null ? fallback : v;
    } catch (e) {
      return fallback;
    }
  }

  function writeStorage(key, val) {
    try {
      window.localStorage.setItem(key, val);
    } catch (e) {}
  }

  function readJsonStorage(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function esc(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function stripAccents(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  function normKey(str) {
    return stripAccents(str).toUpperCase().replace(/\s+/g, ' ').trim();
  }

  function clamp(min, max, val) {
    return Math.max(min, Math.min(max, val));
  }

  function pct(part, total) {
    if (!total) return 0;
    return (part / total) * 100;
  }

  function fmtInt(n) {
    return Number(n || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
  }

  function fmtDec(n, digits) {
    var d = digits == null ? 1 : digits;
    return Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  function fmtDateBr(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
    return iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4);
  }

  function fmtDateShort(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
    return iso.slice(8, 10) + '/' + iso.slice(5, 7);
  }

  function fmtDateTimeNow(dateObj) {
    var d = dateObj || new Date();
    var dd = String(d.getDate()).padStart(2, '0');
    var mm = String(d.getMonth() + 1).padStart(2, '0');
    var yyyy = d.getFullYear();
    var hh = String(d.getHours()).padStart(2, '0');
    var mi = String(d.getMinutes()).padStart(2, '0');
    return dd + '/' + mm + '/' + yyyy + ' ' + hh + ':' + mi;
  }

  function shiftIsoDate(iso, deltaDays) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
    var t = Date.parse(iso + 'T12:00:00Z');
    if (!Number.isFinite(t)) return '';
    return new Date(t + deltaDays * DAY_MS).toISOString().slice(0, 10);
  }

  function diffDaysInclusive(fromIso, toIso) {
    if (!fromIso || !toIso) return 0;
    var a = Date.parse(fromIso + 'T12:00:00Z');
    var b = Date.parse(toIso + 'T12:00:00Z');
    if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 0;
    return Math.round((b - a) / DAY_MS) + 1;
  }

  function fnv1aHash(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).toUpperCase().padStart(8, '0').slice(0, 6);
  }

  function showToast(msg) {
    if (!dom.toast) {
      dom.toast = document.createElement('div');
      dom.toast.className = 'bp360-toast';
      dom.toast.setAttribute('role', 'status');
      dom.toast.setAttribute('aria-live', 'polite');
      document.body.appendChild(dom.toast);
    }
    dom.toast.textContent = msg;
    dom.toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      if (dom.toast) dom.toast.classList.remove('is-visible');
    }, 2800);
  }

  function copyToClipboard(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showToast(successMsg);
      }).catch(function () {
        fallbackCopy(text, successMsg);
      });
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      ta.remove();
      if (ok) showToast(successMsg);
      else window.prompt('Copie o texto abaixo:', text);
    } catch (e) {
      window.prompt('Copie o texto abaixo:', text);
    }
  }

  /* ========================================================================
     PASSIVE FETCH INTERCEPTOR (captures live Supabase REST reads)
     ======================================================================== */
  function installFetchInterceptor() {
    if (typeof window.fetch !== 'function' || window.fetch.__bp360Wrapped) return;
    var origFetch = window.fetch.bind(window);
    var wrapped = function (input, init) {
      var urlStr = '';
      var method = 'GET';
      try {
        urlStr = typeof input === 'string' ? input : (input && input.url) || '';
        method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      } catch (e) {}

      var promise = origFetch(input, init);
      if (urlStr.indexOf('/rest/v1/') !== -1) {
        if (method !== 'GET' && urlStr.indexOf('/rest/v1/chamados') !== -1) {
          captured.dirty = true;
          promise.then(function () {
            if (state.isOpen) setTimeout(function () { refreshData(true); }, 650);
          }).catch(function () {});
        } else if (method === 'GET' && urlStr.indexOf('head=true') === -1) {
          promise.then(function (resp) {
            if (!resp || !resp.ok) return;
            var ct = (resp.headers && resp.headers.get('content-type')) || '';
            if (ct.indexOf('application/json') === -1) return;
            var clone = resp.clone();
            clone.json().then(function (payload) {
              if (!Array.isArray(payload)) return;
              var m = urlStr.match(/\/rest\/v1\/([a-z_]+)/i);
              if (!m) return;
              var table = m[1].toLowerCase();
              if (table === 'chamados') {
                var offsetMatch = urlStr.match(/[?&]offset=(\d+)/);
                var rangeHeader = '';
                try {
                  rangeHeader = resp.headers.get('content-range') || '';
                } catch (e) {}
                var startsAtZero =
                  (offsetMatch && offsetMatch[1] === '0') ||
                  rangeHeader.indexOf('0-') === 0 ||
                  (!offsetMatch && !rangeHeader);
                if (startsAtZero) captured.byId.clear();
                for (var i = 0; i < payload.length; i++) {
                  var row = payload[i];
                  if (row && typeof row === 'object') {
                    var key = row.id != null ? String(row.id) : 'idx_' + captured.byId.size + '_' + i;
                    captured.byId.set(key, row);
                  }
                }
                captured.chamados = Array.from(captured.byId.values());
                captured.ts = Date.now();
                captured.dirty = false;
                if (state.isOpen && state.sourceKind !== 'import') {
                  applyDataset(buildCapturedBundle(), 'Base ao vivo · Supabase', 'live', captured.ts, true);
                }
              } else if (['codigos', 'colaboradores', 'controladores', 'frentes', 'info', 'turmas'].indexOf(table) !== -1) {
                captured[table] = payload;
                captured.ts = Date.now();
              }
            }).catch(function () {});
          }).catch(function () {});
        }
      }
      return promise;
    };
    wrapped.__bp360Wrapped = true;
    try {
      window.fetch = wrapped;
    } catch (e) {}
  }

  function buildCapturedBundle() {
    return {
      chamados: captured.chamados || [],
      codigos: captured.codigos || [],
      colaboradores: captured.colaboradores || [],
      controladores: captured.controladores || [],
      frentes: captured.frentes || [],
      info: captured.info || [],
      turmas: captured.turmas || []
    };
  }

  /* ========================================================================
     DATA NORMALIZATION & DOMAIN LOGIC
     ======================================================================== */
  function parseIsoDate(raw) {
    if (raw == null || raw === '') return '';
    var s = String(raw).trim();
    var mIso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (mIso) {
      var iso = mIso[1] + '-' + mIso[2].padStart(2, '0') + '-' + mIso[3].padStart(2, '0');
      var dt = new Date(iso + 'T12:00:00Z');
      return Number.isFinite(dt.getTime()) && dt.toISOString().slice(0, 10) === iso ? iso : '';
    }
    var mBr = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (mBr) {
      var isoBr = mBr[3] + '-' + mBr[2].padStart(2, '0') + '-' + mBr[1].padStart(2, '0');
      var dtBr = new Date(isoBr + 'T12:00:00Z');
      return Number.isFinite(dtBr.getTime()) && dtBr.toISOString().slice(0, 10) === isoBr ? isoBr : '';
    }
    return '';
  }

  function parseTimeHHMM(raw) {
    if (raw == null || raw === '') return '';
    var s = String(raw).trim();
    var m = s.match(/T(\d{1,2}):(\d{2})/) || s.match(/^(\d{1,2}):(\d{2})/) || s.match(/(\d{1,2}):(\d{2})/);
    if (!m) return '';
    var hh = clamp(0, 23, parseInt(m[1], 10));
    var mm = clamp(0, 59, parseInt(m[2], 10));
    return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
  }

  function parseHourNum(rawHourNum, hhmm) {
    if (rawHourNum !== '' && rawHourNum != null && Number.isFinite(Number(rawHourNum))) {
      var h = Math.floor(Number(rawHourNum));
      if (h >= 0 && h <= 23) return h;
    }
    if (hhmm && hhmm.length >= 2) {
      var h2 = parseInt(hhmm.slice(0, 2), 10);
      if (Number.isFinite(h2) && h2 >= 0 && h2 <= 23) return h2;
    }
    return null;
  }

  function normalizeTurno(rawTurno, hourNum) {
    var k = normKey(rawTurno);
    if (k === 'A' || k === 'TURNO A' || k === 'MANHA' || k === 'M' || k === '1' || k === '1O') return 'A';
    if (k === 'B' || k === 'TURNO B' || k === 'TARDE' || k === 'T' || k === '2' || k === '2O') return 'B';
    if (k === 'C' || k === 'TURNO C' || k === 'NOITE' || k === 'N' || k === '3' || k === '3O') return 'C';
    if (hourNum != null) {
      if (hourNum >= 7 && hourNum <= 14) return 'A';
      if (hourNum >= 15 && hourNum <= 22) return 'B';
      return 'C';
    }
    return '—';
  }

  function turnoLabel(t) {
    if (t === 'A') return 'Turno A (07–15h)';
    if (t === 'B') return 'Turno B (15–23h)';
    if (t === 'C') return 'Turno C (23–07h)';
    return 'Sem turno';
  }

  function computeTurma6x2(dateIso, turno) {
    if (!dateIso || (turno !== 'A' && turno !== 'B' && turno !== 'C')) return null;
    var dt = Date.parse(dateIso + 'T00:00:00Z');
    if (!Number.isFinite(dt)) return null;
    var diff = Math.floor((dt - ESCALA_EPOCH) / DAY_MS);
    for (var turma = 1; turma <= 4; turma++) {
      var pos = ((diff + TURMA_OFFSETS[turma]) % 24 + 24) % 24;
      var activeTurno = pos <= 5 ? 'C' : (pos >= 8 && pos <= 13) ? 'A' : (pos >= 16 && pos <= 21) ? 'B' : '';
      if (activeTurno === turno) return String(turma);
    }
    return null;
  }

  function normalizeImpact(raw) {
    var k = normKey(raw);
    if (!k) return 'NAO';
    if (/\bNAO\b/.test(k) || k.indexOf('NAO ') === 0) return 'NAO';
    if (k.indexOf('CRIT') !== -1) return 'CRITICO';
    if (k.indexOf('IMPACT') !== -1) return 'IMPACTANTE';
    return 'NAO';
  }

  function normalizeSuccess(raw) {
    var k = normKey(raw);
    if (!k) return '';
    if (k === 'SIM' || k === 'S' || k === 'TRUE' || k === '1' || k === 'OK' || k === 'RESOLVIDO') return 'SIM';
    if (k === 'NAO' || k === 'N' || k === 'FALSE' || k === '0' || k.indexOf('SEM SUCESSO') !== -1) return 'NAO';
    return '';
  }

  function normalizeJust(raw) {
    var k = normKey(raw);
    if (!k) return '';
    if (k.indexOf('LIDER') !== -1 || k.indexOf('FISCAL') !== -1) return 'Sim/Lider';
    if (k.indexOf('OPERADOR') !== -1 || k.indexOf('MOTORISTA') !== -1) return 'Sim/Operador';
    if (k === 'SIM' || k === 'S') return 'Sim';
    if (k === 'NAO' || k === 'N' || k === 'PENDENTE') return 'Não';
    return String(raw).trim();
  }

  function normalizeErro(raw, fallbackTipoErro) {
    var hasRaw = raw != null && String(raw).trim() !== '';
    var src = hasRaw ? raw : (fallbackTipoErro || '');
    var k = normKey(src);
    if (!k || k === 'NENHUM' || k === 'NAO' || k === 'SEM ERRO' || k === 'NORMAL' || k === 'N/A' || k === '-' || k === '—') return 'Nenhum';
    if (k.indexOf('DIVERG') !== -1) return 'Divergente';
    if (k.indexOf('INCOER') !== -1) return 'Incoerente';
    if (k.indexOf('ERRO') !== -1 || k.indexOf('OPERAC') !== -1) return 'Erro Operacional';
    return String(src).trim();
  }

  function normalizeCanal(raw) {
    var k = normKey(raw);
    if (!k) return '';
    if (k.indexOf('RADIO') !== -1) return 'RADIO';
    if (k.indexOf('WHATS') !== -1 || k.indexOf('ZAP') !== -1) return 'WHATSAPP';
    if (k.indexOf('PESSOAL') !== -1 || k.indexOf('CAMPO') !== -1 || k.indexOf('PRESENC') !== -1) return 'PESSOALMENTE';
    if (k.indexOf('TEL') !== -1 || k.indexOf('LIGAC') !== -1 || k.indexOf('CEL') !== -1) return 'TELEFONE';
    return String(raw).trim().toUpperCase();
  }

  function canalDisplay(c) {
    if (c === 'RADIO') return 'Rádio';
    if (c === 'WHATSAPP') return 'WhatsApp';
    if (c === 'PESSOALMENTE') return 'Pessoalmente';
    if (c === 'TELEFONE') return 'Telefone';
    return c || 'Não informado';
  }

  function formatFrente(f) {
    var s = String(f || '').trim();
    if (!s) return 'Sem frente';
    if (/^\d+$/.test(s)) return 'Frente ' + s;
    return s;
  }

  function isUndefinedOperator(name) {
    var k = normKey(name);
    return !k || k === 'OPERADOR INDEFINIDO' || k === 'INDEFINIDO' || k === 'NAO INFORMADO' || k === 'SEM OPERADOR' || k === 'N/A' || k === '-';
  }

  function buildLookups(bundle) {
    var lookups = { codigos: {}, info: {}, colaboradores: {}, controladores: {} };
    (bundle.codigos || []).forEach(function (c) {
      var code = String(c.CODIGO != null ? c.CODIGO : (c.codigo != null ? c.codigo : '')).trim();
      if (!code) return;
      lookups.codigos[code] = {
        descricao: String(c.DESCRICAO || c.descricao || '').trim(),
        tipoErro: String(c.TIPO_ERRO || c.tipo_erro || '').trim()
      };
    });
    (bundle.info || []).forEach(function (inf) {
      var code = String(inf.CODIGO != null ? inf.CODIGO : (inf.codigo != null ? inf.codigo : '')).trim();
      if (!code) return;
      lookups.info[code] = {
        motivo: String(inf.MOTIVO || inf.motivo || '').trim(),
        tempo: String(inf.TEMPO || inf.tempo || '').trim(),
        proprio: String(inf.PROPRIO || inf.proprio || '').trim(),
        terceiro: String(inf.TERCEIRO || inf.terceiro || '').trim(),
        motorOcioso: String(inf.MOTOR_OCIOSO || inf.motor_ocioso || '').trim(),
        antesDepois: String(inf.ANTES_DEPOIS_TROCA || inf.antes_depois_troca || '').trim()
      };
    });
    (bundle.colaboradores || []).forEach(function (col) {
      var nm = normKey(col.NOME || col.nome);
      if (!nm) return;
      lookups.colaboradores[nm] = {
        nome: String(col.NOME || col.nome || '').trim(),
        cargo: String(col.CARGO || col.cargo || '').trim(),
        frente: String(col.FRENTE || col.frente || '').trim(),
        turma: String(col.TURMA || col.turma || '').trim()
      };
    });
    (bundle.controladores || []).forEach(function (ctl) {
      var nm = normKey(ctl.NOME || ctl.nome);
      if (!nm) return;
      lookups.controladores[nm] = {
        nome: String(ctl.NOME || ctl.nome || '').trim(),
        cargo: String(ctl.CARGO || ctl.cargo || '').trim(),
        turma: String(ctl.TURMA || ctl.turma || '').trim()
      };
    });
    return lookups;
  }

  function pick(obj, keys) {
    for (var i = 0; i < keys.length; i++) {
      var v = obj[keys[i]];
      if (v !== undefined && v !== null && String(v).trim() !== '') return v;
    }
    return '';
  }

  function normalizeRow(raw, idx, lookups) {
    var codeRaw = pick(raw, ['CODIGO', 'codigo', 'COD', 'cod']);
    var code = codeRaw === '' ? '' : String(codeRaw).replace(/\.0$/, '').trim();
    var codeInfo = (code && lookups.codigos[code]) || null;
    var critMeta = (code && CRITICAL_META[code]) || null;
    var ruleInfo = (code && lookups.info[code]) || null;

    var dataIso = parseIsoDate(pick(raw, ['DATA', 'data', 'DATE', 'date', 'CRIADO_EM', 'criado_em']));
    var hora = parseTimeHHMM(pick(raw, ['HORA', 'hora', 'TIME', 'time']));
    var horaNum = parseHourNum(pick(raw, ['HORA_NUM', 'hora_num']), hora);
    var turno = normalizeTurno(pick(raw, ['TURNO', 'turno']), horaNum);
    var turma = computeTurma6x2(dataIso, turno);

    var frota = String(pick(raw, ['FROTA', 'frota', 'EQUIPAMENTO', 'equipamento'])).trim();
    var frenteRaw = String(pick(raw, ['FRENTE', 'frente'])).trim();
    var lider = String(pick(raw, ['LIDER', 'lider', 'FISCAL', 'fiscal', '__fiscal'])).trim();
    var cargo = String(pick(raw, ['CARGO', 'cargo'])).trim();
    var operador = String(pick(raw, ['OPERADOR', 'operador', 'MOTORISTA', 'motorista', '__operator'])).trim();
    var usuario = String(pick(raw, ['USUARIO', 'usuario', 'CONTROLADOR', 'controlador', '__controller'])).trim();
    var desc = String(pick(raw, ['DESCRICAO', 'descricao', '__typeLabel']) || (codeInfo && codeInfo.descricao) || (critMeta && critMeta.label) || '').trim();
    var obs = String(pick(raw, ['OBSERVACOES', 'observacoes', 'OBSERVACAO', 'observacao', 'OBS', 'obs'])).trim();
    var canal = normalizeCanal(pick(raw, ['COMUNICACAO', 'comunicacao', 'CANAL', 'canal']));
    var sucesso = normalizeSuccess(pick(raw, ['SUCESSO', 'sucesso']));
    var just = normalizeJust(pick(raw, ['JUSTIFICATIVA', 'justificativa']));
    var impacto = normalizeImpact(pick(raw, ['IMPACTANTE', 'impactante', 'IMPACTO', 'impacto']));
    var erroOp = normalizeErro(pick(raw, ['ERRO_OPERACIONAL', 'erro_operacional', 'TIPO_ERRO', 'tipo_erro']), codeInfo && codeInfo.tipoErro);
    var diaBal = pick(raw, ['DIA_BALANCA', 'dia_balanca']);
    var id = String(pick(raw, ['ID', 'id', '_row']) || ('row_' + idx));

    var colab = lider ? lookups.colaboradores[normKey(lider)] : null;
    if (!cargo && colab && colab.cargo) cargo = colab.cargo;

    var isCritical = impacto === 'CRITICO' || impacto === 'IMPACTANTE';
    var isError = erroOp !== 'Nenhum';
    var isPendingJust = (sucesso === 'NAO' || isCritical) && (!just || just === 'Não');
    var opMissing = isUndefinedOperator(operador);

    return {
      id: id,
      idx: idx,
      data: dataIso,
      hora: hora || '—',
      horaNum: horaNum,
      datetime: (dataIso || '0000-00-00') + ' ' + (hora || '00:00'),
      diaBalanca: diaBal !== '' ? String(diaBal) : '',
      turno: turno,
      turma: turma,
      frota: frota,
      frotaLabel: frota || '—',
      frente: frenteRaw,
      frenteLabel: formatFrente(frenteRaw),
      lider: lider,
      liderLabel: lider || 'Sem líder',
      liderTurma: (colab && colab.turma) || '',
      cargo: cargo,
      operador: opMissing ? '' : operador,
      operadorLabel: opMissing ? 'OPERADOR INDEFINIDO' : operador,
      opMissing: opMissing,
      usuario: usuario,
      codigo: code,
      codigoLabel: code || 'S/C',
      descricao: desc || 'Sem descrição',
      obs: obs,
      canal: canal,
      canalLabel: canalDisplay(canal),
      sucesso: sucesso,
      just: just,
      impacto: impacto,
      isCritical: isCritical,
      erroOp: erroOp,
      isError: isError,
      isPendingJust: isPendingJust,
      ruleTempo: (ruleInfo && ruleInfo.tempo) || '',
      searchBlob: normKey([frota, frenteRaw, lider, cargo, operador, usuario, code, desc, obs, canal, erroOp, just, impacto].join(' '))
    };
  }

  /* ========================================================================
     DATA LOADING (Multi-source with graceful fallbacks)
     ======================================================================== */
  function readIndexedDbSnapshot() {
    if (typeof window.indexedDB === 'undefined') return Promise.resolve(null);
    return new Promise(function (resolve) {
      var settled = false;
      var finish = function (val) {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };
      var timer = setTimeout(function () { finish(null); }, 1500);
      try {
        var req = window.indexedDB.open(CACHE_IDB_NAME);
        req.onerror = function () { clearTimeout(timer); finish(null); };
        req.onsuccess = function () {
          var db = req.result;
          try {
            if (!db.objectStoreNames || !db.objectStoreNames.contains(CACHE_IDB_STORE)) {
              db.close();
              clearTimeout(timer);
              finish(null);
              return;
            }
            var tx = db.transaction(CACHE_IDB_STORE, 'readonly');
            var getReq = tx.objectStore(CACHE_IDB_STORE).get('latest');
            getReq.onsuccess = function () {
              var res = getReq.result;
              try { db.close(); } catch (e) {}
              clearTimeout(timer);
              finish(res && res.data ? res : null);
            };
            getReq.onerror = function () {
              try { db.close(); } catch (e) {}
              clearTimeout(timer);
              finish(null);
            };
          } catch (e) {
            try { db.close(); } catch (e2) {}
            clearTimeout(timer);
            finish(null);
          }
        };
      } catch (e) {
        clearTimeout(timer);
        finish(null);
      }
    });
  }

  function readLocalStorageSnapshot() {
    try {
      var raw = window.localStorage.getItem(CACHE_LS_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (parsed && parsed.data && Array.isArray(parsed.data.chamados) && parsed.data.chamados.length) {
        return parsed;
      }
    } catch (e) {}
    return null;
  }

  function refreshData(silent) {
    return readIndexedDbSnapshot().then(function (idbSnap) {
      var lsSnap = readLocalStorageSnapshot();
      var candidates = [];

      if (Array.isArray(captured.chamados) && captured.chamados.length) {
        candidates.push({
          ts: captured.ts || Date.now(),
          bundle: buildCapturedBundle(),
          label: 'Base ao vivo · Supabase',
          kind: 'live'
        });
      }
      if (idbSnap && idbSnap.data && Array.isArray(idbSnap.data.chamados) && idbSnap.data.chamados.length) {
        candidates.push({
          ts: idbSnap.ts || 0,
          bundle: idbSnap.data,
          label: 'Cache sincronizado · IndexedDB',
          kind: 'cache'
        });
      }
      if (lsSnap && lsSnap.data && Array.isArray(lsSnap.data.chamados) && lsSnap.data.chamados.length) {
        candidates.push({
          ts: lsSnap.ts || 0,
          bundle: lsSnap.data,
          label: 'Cache sincronizado · Local',
          kind: 'cache'
        });
      }

      if (candidates.length) {
        candidates.sort(function (a, b) {
          if (a.kind === 'live' && b.kind !== 'live' && a.ts >= b.ts - 5000) return -1;
          if (b.kind === 'live' && a.kind !== 'live' && b.ts >= a.ts - 5000) return 1;
          return b.ts - a.ts;
        });
        var best = candidates[0];
        // Merge lookups from other snapshots if live capture only caught chamados
        var merged = Object.assign({}, best.bundle);
        candidates.forEach(function (c) {
          ['codigos', 'colaboradores', 'controladores', 'frentes', 'info', 'turmas'].forEach(function (k) {
            if ((!merged[k] || !merged[k].length) && c.bundle[k] && c.bundle[k].length) {
              merged[k] = c.bundle[k];
            }
          });
        });
        applyDataset(merged, best.label, best.kind, best.ts, silent);
        return true;
      }

      var globalView = Array.isArray(window.__LAST_SAFRA_VIEW__) && window.__LAST_SAFRA_VIEW__.length
        ? window.__LAST_SAFRA_VIEW__
        : (Array.isArray(window.__LAST_SAFRA_FILTERED_VIEW__) && window.__LAST_SAFRA_FILTERED_VIEW__.length
          ? window.__LAST_SAFRA_FILTERED_VIEW__
          : null);

      if (globalView) {
        applyDataset({ chamados: globalView }, 'Recorte em memória · App', 'view', Date.now(), silent);
        return true;
      }

      if (state.sourceKind !== 'import' && state.sourceKind !== 'demo') {
        state.rawRows = [];
        state.rows = [];
        state.sourceLabel = 'Sem registros em cache';
        state.sourceKind = 'empty';
        state.sourceTs = null;
        if (state.isOpen) render();
      }
      if (!silent) showToast('Nenhum chamado encontrado no cache ainda. Use Importar ou Demonstração.');
      return false;
    });
  }

  function applyDataset(bundle, label, kind, ts, silent) {
    var list = Array.isArray(bundle) ? bundle : (Array.isArray(bundle && bundle.chamados) ? bundle.chamados : []);
    state.lookups = buildLookups(Array.isArray(bundle) ? {} : (bundle || {}));
    state.rawRows = list;
    state.rows = list.map(function (r, i) { return normalizeRow(r, i, state.lookups); });
    state.sourceLabel = label;
    state.sourceKind = kind;
    state.sourceTs = ts || Date.now();
    state.auditPage = 1;

    syncDateRangeForPreset();
    if (state.isOpen) render();
    if (!silent) showToast(fmtInt(state.rows.length) + ' chamados carregados (' + label + ').');
  }

  /* CSV / JSON manual import */
  function parseCsvText(text) {
    var clean = text.replace(/^\uFEFF/, '');
    var firstLine = clean.split(/\r?\n/)[0] || '';
    var semiCount = (firstLine.match(/;/g) || []).length;
    var commaCount = (firstLine.match(/,/g) || []).length;
    var delim = semiCount >= commaCount ? ';' : ',';

    var rows = [];
    var row = [];
    var cell = '';
    var inQuotes = false;
    for (var i = 0; i < clean.length; i++) {
      var ch = clean[i];
      var next = clean[i + 1];
      if (inQuotes) {
        if (ch === '"' && next === '"') {
          cell += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cell += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delim) {
          row.push(cell.trim());
          cell = '';
        } else if (ch === '\n') {
          row.push(cell.trim());
          if (row.some(function (c) { return c !== ''; })) rows.push(row);
          row = [];
          cell = '';
        } else if (ch !== '\r') {
          cell += ch;
        }
      }
    }
    if (cell.length || row.length) {
      row.push(cell.trim());
      if (row.some(function (c) { return c !== ''; })) rows.push(row);
    }
    if (rows.length < 2) return [];
    var headers = rows[0].map(function (h) {
      return normKey(h).replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');
    });
    var alias = {
      COD: 'CODIGO', CODE: 'CODIGO',
      DESC: 'DESCRICAO', OCORRENCIA: 'DESCRICAO',
      OBS: 'OBSERVACOES', OBSERVACAO: 'OBSERVACOES',
      FISCAL: 'LIDER', LIDERANCA: 'LIDER',
      CONTROLADOR: 'USUARIO',
      CANAL: 'COMUNICACAO',
      MOTORISTA: 'OPERADOR',
      IMPACTO: 'IMPACTANTE',
      TIPO_ERRO: 'ERRO_OPERACIONAL',
      ERRO: 'ERRO_OPERACIONAL',
      JUST: 'JUSTIFICATIVA'
    };
    var out = [];
    for (var r = 1; r < rows.length; r++) {
      var obj = {};
      for (var c = 0; c < headers.length; c++) {
        var key = alias[headers[c]] || headers[c];
        if (key) obj[key] = rows[r][c] == null ? '' : rows[r][c];
      }
      out.push(obj);
    }
    return out;
  }

  function handleFileImport(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var txt = String(reader.result || '');
        if (/\.json$/i.test(file.name) || txt.trim().charAt(0) === '[' || txt.trim().charAt(0) === '{') {
          var parsed = JSON.parse(txt);
          var bundle = Array.isArray(parsed) ? { chamados: parsed } : (parsed.data && parsed.data.chamados ? parsed.data : parsed);
          if (!Array.isArray(bundle.chamados) || !bundle.chamados.length) {
            showToast('Arquivo JSON sem lista de chamados válida.');
            return;
          }
          state.period = 'all';
          applyDataset(bundle, 'Importação · ' + file.name, 'import', Date.now(), false);
        } else {
          var csvRows = parseCsvText(txt);
          if (!csvRows.length) {
            showToast('CSV vazio ou sem cabeçalho reconhecível.');
            return;
          }
          state.period = 'all';
          applyDataset({ chamados: csvRows }, 'Importação CSV · ' + file.name, 'import', Date.now(), false);
        }
      } catch (e) {
        showToast('Erro ao ler arquivo: formato inválido.');
      }
    };
    reader.readAsText(file, 'utf-8');
  }

  /* Opt-in realistic demonstration dataset (clearly labeled MODO DEMONSTRAÇÃO) */
  function generateDemoBundle() {
    var seed = 20261208;
    function rand() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    function pickWeighted(items) {
      var sum = items.reduce(function (acc, it) { return acc + it[1]; }, 0);
      var r = rand() * sum;
      for (var i = 0; i < items.length; i++) {
        r -= items[i][1];
        if (r <= 0) return items[i][0];
      }
      return items[items.length - 1][0];
    }

    var today = new Date();
    var endIso = today.toISOString().slice(0, 10);
    var codes = [
      [{ c: 953, d: 'Sem Apontamento', err: 'Erro Operacional', crit: 0.72 }, 28],
      [{ c: 40000, d: 'MOTOR OCIOSO', err: 'Incoerente', crit: 0.65 }, 24],
      [{ c: 925, d: 'Troca de Turno - HR', err: 'Divergente', crit: 0.42 }, 18],
      [{ c: 900, d: 'Refeição e/ou Café - HR', err: 'Nenhum', crit: 0.25 }, 15],
      [{ c: 301, d: 'Parada Divergente', err: 'Divergente', crit: 0.52 }, 13],
      [{ c: 963, d: 'CHECKLIST', err: 'Divergente', crit: 0.35 }, 11],
      [{ c: 302, d: 'Produtiva Divergente', err: 'Incoerente', crit: 0.48 }, 9],
      [{ c: 980, d: 'Abastecimento Motor Ligado', err: 'Erro Operacional', crit: 0.88 }, 7],
      [{ c: 998, d: 'VELOCIDADE ABAIXO', err: 'Erro Operacional', crit: 0.30 }, 6],
      [{ c: 978, d: 'Engate-Desengate de Implemento', err: 'Nenhum', crit: 0.18 }, 5],
      [{ c: 917, d: 'Aguardando Comboio - HR', err: 'Nenhum', crit: 0.20 }, 4],
      [{ c: 942, d: 'Manut./Perca de Sinal GPS - HR', err: 'Nenhum', crit: 0.40 }, 4]
    ];
    var frentes = [
      ['1', 26], ['2', 22], ['3', 19], ['4', 11],
      ['Plantio', 10], ['Fertirrigação', 7], ['Comboio', 5]
    ];
    var lideres = [
      { n: 'Carlos Eduardo Silva', c: 'LIDER COLHEITA', f: '1', t: '1' },
      { n: 'Marcos Vinícius Rocha', c: 'LIDER COLHEITA', f: '2', t: '2' },
      { n: 'Renato Oliveira Santos', c: 'LIDER COLHEITA', f: '3', t: '3' },
      { n: 'Juliano Ferreira Lima', c: 'LIDER DE PRODUÇÃO', f: '4', t: '4' },
      { n: 'Anderson Costa Pereira', c: 'LIDER DE PRODUÇÃO', f: 'Plantio', t: '1' },
      { n: 'Rodrigo Almeida Souza', c: 'LIDER DE FERTIRRIGAÇÃO', f: 'Fertirrigação', t: '2' },
      { n: 'Leandro Martins Dias', c: 'LIDER MANUTENÇÃO', f: 'Comboio', t: '3' },
      { n: 'Fabrício Gomes Ribeiro', c: 'LIDER CONTROLADOR DE FLUXO', f: '1', t: '4' }
    ];
    var operadores = [
      'José Antônio Alves', 'Lucas Gabriel Mendes', 'Paulo Roberto Nunes',
      'Edson Aparecido Cruz', 'Tiago Henrique Barros', 'Cláudio Sérgio Freitas',
      'Rafael Batista Moraes', 'Valdir José Teixeira', 'Diego Fernando Araújo',
      'Márcio Augusto Vieira', 'Roberto Carlos Duarte', 'Wesley Souza Campos',
      'OPERADOR INDEFINIDO'
    ];
    var frotas = [
      ['4102', 14], ['4118', 12], ['4205', 11], ['4311', 10], ['3109', 9],
      ['3124', 8], ['4107', 7], ['4219', 7], ['5103', 6], ['5112', 6],
      ['6201', 5], ['6208', 5], ['4322', 4], ['3140', 4], ['7105', 4]
    ];
    var controladores = ['Aline Ferreira', 'Bruno Carvalho', 'Camila Duarte', 'Daniela Lopes'];
    var canais = [['RADIO', 44], ['WHATSAPP', 31], ['TELEFONE', 15], ['PESSOALMENTE', 10]];
    var obsTemplates = [
      'Contato realizado via {canal}; equipamento orientado a regularizar apontamento imediato no terminal Solinftec.',
      'Líder acionado para validação em talhão. Motorista informou aguardo de transbordo na cabeceira.',
      'Reincidência observada no mesmo turno; solicitado acompanhamento presencial na troca de turno.',
      'Sem retorno na primeira tentativa; reforçado alerta junto ao responsável da frente.',
      'Computador de bordo sem apontamento ativo há mais de 35 min; operador confirmou retomada.'
    ];

    var chamados = [];
    for (var i = 0; i < 186; i++) {
      var daysBack = Math.floor(rand() * 14);
      var iso = shiftIsoDate(endIso, -daysBack);
      // Slight spike near shift-change hours 07, 15, 23
      var hr;
      var hrRoll = rand();
      if (hrRoll < 0.24) hr = [6, 7, 14, 15, 22, 23][Math.floor(rand() * 6)];
      else hr = Math.floor(rand() * 24);
      var min = Math.floor(rand() * 60);
      var hhmm = String(hr).padStart(2, '0') + ':' + String(min).padStart(2, '0');
      var turno = hr >= 7 && hr <= 14 ? 'A' : (hr >= 15 && hr <= 22 ? 'B' : 'C');
      var frente = pickWeighted(frentes);
      var matchingLiders = lideres.filter(function (l) { return l.f === frente; });
      var ld = matchingLiders.length && rand() < 0.82
        ? matchingLiders[Math.floor(rand() * matchingLiders.length)]
        : lideres[Math.floor(rand() * lideres.length)];
      var cd = pickWeighted(codes);
      var canal = pickWeighted(canais);
      var isRecentWeek = daysBack <= 6;
      var critBias = (frente === '1' || frente === '2') ? 1.15 : 0.9;
      var isCrit = rand() < cd.crit * critBias * (isRecentWeek ? 0.96 : 1.04);
      var impactLabel = isCrit ? (rand() < 0.68 ? 'Crítico' : 'Impactante') : 'Não Impactante';
      var canalSuccRate = canal === 'RADIO' ? 0.84 : canal === 'PESSOALMENTE' ? 0.90 : canal === 'TELEFONE' ? 0.78 : 0.71;
      var liderPenalty = ld.n.indexOf('Carlos') === 0 ? -0.14 : (ld.n.indexOf('Marcos') === 0 ? -0.08 : 0.02);
      var sucesso = rand() < clamp(0.45, 0.96, canalSuccRate + liderPenalty) ? 'SIM' : 'NÃO';
      var just = sucesso === 'SIM'
        ? (rand() < 0.55 ? 'Sim/Lider' : (rand() < 0.85 ? 'Sim/Operador' : 'Não'))
        : (rand() < 0.38 ? 'Sim/Lider' : 'Não');
      var op = rand() < 0.07 ? 'OPERADOR INDEFINIDO' : operadores[Math.floor(rand() * (operadores.length - 1))];
      var frota = pickWeighted(frotas);
      var obs = obsTemplates[Math.floor(rand() * obsTemplates.length)].replace('{canal}', canalDisplay(canal));
      var erro = rand() < 0.76 ? cd.err : 'Nenhum';

      chamados.push({
        ID: 'DEMO-' + String(1000 + i),
        DATA: iso + 'T00:00:00',
        HORA: '1899-12-30T' + hhmm + ':00',
        HORA_NUM: hr,
        DIA_BALANCA: parseInt(iso.slice(8, 10), 10),
        TURNO: turno,
        FROTA: frota,
        FRENTE: frente,
        LIDER: ld.n,
        CARGO: ld.c,
        OPERADOR: op,
        USUARIO: controladores[Math.floor(rand() * controladores.length)],
        CODIGO: cd.c,
        DESCRICAO: cd.d,
        COMUNICACAO: canal,
        SUCESSO: sucesso,
        JUSTIFICATIVA: just,
        IMPACTANTE: impactLabel,
        ERRO_OPERACIONAL: erro,
        OBSERVACOES: rand() < 0.05 ? '' : obs
      });
    }

    return {
      chamados: chamados,
      colaboradores: lideres.map(function (l) {
        return { NOME: l.n, CARGO: l.c, FRENTE: l.f, TURMA: l.t };
      }),
      info: [
        { CODIGO: 900, MOTIVO: 'REFEIÇÃO', TEMPO: 'A PARTIR DE 31 MINUTOS' },
        { CODIGO: 925, MOTIVO: 'TROCA DE TURNO', TEMPO: 'A PARTIR DE 20 MINUTOS' },
        { CODIGO: 40000, MOTIVO: 'MOTOR OCIOSO', TEMPO: 'A PARTIR DE 5 MINUTOS' },
        { CODIGO: 953, MOTIVO: 'SEM APONTAMENTO', TEMPO: 'A PARTIR DE 15 MINUTOS' },
        { CODIGO: 980, MOTIVO: 'ABAST. MOTOR LIGADO', TEMPO: 'TOLERÂNCIA ZERO' }
      ]
    };
  }

  /* ========================================================================
     FILTERING & ANALYTICS ENGINE
     ======================================================================== */
  function getDataDateBounds(rows) {
    var min = '';
    var max = '';
    for (var i = 0; i < rows.length; i++) {
      var d = rows[i].data;
      if (!d) continue;
      if (!min || d < min) min = d;
      if (!max || d > max) max = d;
    }
    return { min: min, max: max };
  }

  function syncDateRangeForPreset() {
    var bounds = getDataDateBounds(state.rows);
    if (!bounds.max) {
      state.dateFrom = '';
      state.dateTo = '';
      return;
    }
    if (state.period === 'custom') {
      if (!state.dateFrom) state.dateFrom = bounds.min;
      if (!state.dateTo) state.dateTo = bounds.max;
      return;
    }
    state.dateTo = bounds.max;
    if (state.period === 'today') {
      state.dateFrom = bounds.max;
    } else if (state.period === '7d') {
      var f7 = shiftIsoDate(bounds.max, -6);
      state.dateFrom = f7 < bounds.min ? bounds.min : f7;
    } else if (state.period === '15d') {
      var f15 = shiftIsoDate(bounds.max, -14);
      state.dateFrom = f15 < bounds.min ? bounds.min : f15;
    } else if (state.period === 'month') {
      var fm = bounds.max.slice(0, 8) + '01';
      state.dateFrom = fm < bounds.min ? bounds.min : fm;
    } else {
      state.dateFrom = bounds.min;
    }
  }

  function matchesDimensionFilters(r) {
    if (state.frente !== 'ALL' && (r.frente || '__EMPTY__') !== state.frente) return false;
    if (state.turno !== 'ALL' && r.turno !== state.turno) return false;
    if (state.turma !== 'ALL' && String(r.turma || '') !== state.turma) return false;
    if (state.impacto !== 'ALL') {
      if (state.impacto === 'CRIT_OR_IMP' && !r.isCritical) return false;
      else if (state.impacto !== 'CRIT_OR_IMP' && r.impacto !== state.impacto) return false;
    }
    if (state.canal !== 'ALL' && (r.canal || '__EMPTY__') !== state.canal) return false;
    if (state.controlador !== 'ALL' && (normKey(r.usuario) || '__SEM_CONTROLADOR__') !== state.controlador) return false;
    if (state.search) {
      var needle = normKey(state.search);
      if (needle && r.searchBlob.indexOf(needle) === -1) return false;
    }
    return true;
  }

  function computeRepeatFleetSet(rows) {
    var fleetTotal = {};
    var fleetCode = {};
    rows.forEach(function (r) {
      if (!r.frota) return;
      fleetTotal[r.frota] = (fleetTotal[r.frota] || 0) + 1;
      var k = r.frota + '|' + r.codigoLabel;
      fleetCode[k] = (fleetCode[k] || 0) + 1;
    });
    var set = new Set();
    Object.keys(fleetTotal).forEach(function (fl) {
      if (fleetTotal[fl] >= 3) set.add(fl);
    });
    Object.keys(fleetCode).forEach(function (k) {
      if (fleetCode[k] >= 2) set.add(k.split('|')[0]);
    });
    return set;
  }

  function summarizeMetrics(rows) {
    var total = rows.length;
    var crit = 0;
    var critOnly = 0;
    var impOnly = 0;
    var succSim = 0;
    var succNao = 0;
    var errors = 0;
    var pendingJust = 0;
    var fleets = new Set();
    var opUndefined = 0;
    var days = new Set();

    rows.forEach(function (r) {
      if (r.data) days.add(r.data);
      if (r.impacto === 'CRITICO') { crit++; critOnly++; }
      else if (r.impacto === 'IMPACTANTE') { crit++; impOnly++; }
      if (r.sucesso === 'SIM') succSim++;
      else if (r.sucesso === 'NAO') succNao++;
      if (r.isError) errors++;
      if (r.isPendingJust) pendingJust++;
      if (r.frota) fleets.add(r.frota);
      if (r.opMissing) opUndefined++;
    });

    var repeatSet = computeRepeatFleetSet(rows);
    var repeatTickets = 0;
    rows.forEach(function (r) {
      if (r.frota && repeatSet.has(r.frota)) repeatTickets++;
    });

    var succDenom = succSim + succNao;
    var succPct = succDenom ? pct(succSim, succDenom) : 0;
    var critPct = pct(crit, total);
    var errPct = pct(errors, total);
    var repeatFleetPct = fleets.size ? pct(repeatSet.size, fleets.size) : 0;
    var pendingPct = pct(pendingJust, total);

    var sRes = succDenom ? clamp(0, 100, succPct) : 50;
    var sCrit = total ? clamp(0, 100, 100 - critPct * 1.25) : 100;
    var sDisc = total ? clamp(0, 100, 100 - errPct * 1.20) : 100;
    var sEst = fleets.size ? clamp(0, 100, 100 - repeatFleetPct * 1.05) : 100;
    var score = total ? Math.round(sRes * 0.35 + sCrit * 0.30 + sDisc * 0.20 + sEst * 0.15) : 0;

    var tier = score >= 85
      ? { label: 'Controlado', cls: 'ok', color: '#4ade80' }
      : score >= 70
        ? { label: 'Estável', cls: 'good', color: '#e8cf7a' }
        : score >= 50
          ? { label: 'Atenção', cls: 'warn', color: '#fbbf24' }
          : { label: 'Crítico', cls: 'crit', color: '#f87171' };

    return {
      total: total,
      daysCount: days.size,
      avgPerDay: days.size ? total / days.size : 0,
      crit: crit,
      critOnly: critOnly,
      impOnly: impOnly,
      critPct: critPct,
      succSim: succSim,
      succNao: succNao,
      succDenom: succDenom,
      succPct: succPct,
      errors: errors,
      errPct: errPct,
      fleetsCount: fleets.size,
      repeatFleetSet: repeatSet,
      repeatFleetsCount: repeatSet.size,
      repeatFleetPct: repeatFleetPct,
      repeatTickets: repeatTickets,
      pendingJust: pendingJust,
      pendingPct: pendingPct,
      opUndefined: opUndefined,
      score: score,
      tier: tier,
      factors: [
        { label: 'Resolutiv.', val: Math.round(sRes), weight: '35%' },
        { label: 'Criticidade', val: Math.round(sCrit), weight: '30%' },
        { label: 'Disciplina', val: Math.round(sDisc), weight: '20%' },
        { label: 'Estabilidade', val: Math.round(sEst), weight: '15%' }
      ]
    };
  }

  function computeIntegrity(rows) {
    var total = rows.length;
    var specs = [
      { key: 'data', label: 'Data & Hora válidas', test: function (r) { return Boolean(r.data && r.hora !== '—'); } },
      { key: 'frota', label: 'Frota identificada', test: function (r) { return Boolean(r.frota); } },
      { key: 'frente', label: 'Frente preenchida', test: function (r) { return Boolean(r.frente); } },
      { key: 'codigo', label: 'Código SGPA válido', test: function (r) { return Boolean(r.codigo); } },
      { key: 'lider', label: 'Líder responsável', test: function (r) { return Boolean(r.lider); } },
      { key: 'operador', label: 'Operador identificado', test: function (r) { return !r.opMissing; } },
      { key: 'canal', label: 'Canal de comunicação', test: function (r) { return Boolean(r.canal); } },
      { key: 'sucesso', label: 'Status de sucesso (SIM/NÃO)', test: function (r) { return Boolean(r.sucesso); } },
      { key: 'just', label: 'Justificativa registrada', test: function (r) { return Boolean(r.just); } },
      { key: 'obs', label: 'Observações preenchidas', test: function (r) { return Boolean(r.obs); } }
    ];
    if (!total) return { score: 0, fields: specs.map(function (s) { return { label: s.label, ok: 0, missing: 0, pct: 0 }; }) };
    var sumPct = 0;
    var fields = specs.map(function (s) {
      var ok = 0;
      for (var i = 0; i < total; i++) if (s.test(rows[i])) ok++;
      var p = pct(ok, total);
      sumPct += p;
      return { label: s.label, ok: ok, missing: total - ok, pct: p };
    });
    return { score: Math.round(sumPct / specs.length), fields: fields };
  }

  function computePareto(rows) {
    var map = {};
    rows.forEach(function (r) {
      var k = r.codigoLabel;
      if (!map[k]) {
        map[k] = {
          code: k,
          descricao: r.descricao,
          short: (CRITICAL_META[k] && CRITICAL_META[k].short) || r.descricao.slice(0, 14).toUpperCase(),
          count: 0,
          crit: 0,
          succSim: 0,
          succDenom: 0,
          errors: 0,
          ruleTempo: r.ruleTempo,
          rows: []
        };
      }
      var it = map[k];
      it.count++;
      if (r.isCritical) it.crit++;
      if (r.sucesso === 'SIM') { it.succSim++; it.succDenom++; }
      else if (r.sucesso === 'NAO') it.succDenom++;
      if (r.isError) it.errors++;
      it.rows.push(r);
    });
    var list = Object.keys(map).map(function (k) { return map[k]; });
    list.sort(function (a, b) { return b.count - a.count || b.crit - a.crit; });
    var total = rows.length || 1;
    var acc = 0;
    var vitalCount = 0;
    list.forEach(function (it, idx) {
      var prevPct = (acc / total) * 100;
      acc += it.count;
      it.share = (it.count / total) * 100;
      it.cumPct = (acc / total) * 100;
      it.isVital = prevPct < 80 || idx === 0;
      if (it.isVital) vitalCount++;
    });
    return { items: list, vitalCount: vitalCount };
  }

  function computeDailySeries(rows, fromIso, toIso) {
    var map = {};
    rows.forEach(function (r) {
      if (!r.data) return;
      if (!map[r.data]) {
        map[r.data] = { date: r.data, total: 0, crit: 0, succSim: 0, succDenom: 0, err: 0, pend: 0, rows: [] };
      }
      var d = map[r.data];
      d.total++;
      if (r.isCritical) d.crit++;
      if (r.sucesso === 'SIM') { d.succSim++; d.succDenom++; }
      else if (r.sucesso === 'NAO') d.succDenom++;
      if (r.isError) d.err++;
      if (r.isPendingJust) d.pend++;
      d.rows.push(r);
    });
    var span = diffDaysInclusive(fromIso, toIso);
    var out = [];
    if (fromIso && toIso && span >= 1 && span <= 45) {
      for (var i = 0; i < span; i++) {
        var iso = shiftIsoDate(fromIso, i);
        out.push(map[iso] || { date: iso, total: 0, crit: 0, succSim: 0, succDenom: 0, err: 0, pend: 0, rows: [] });
      }
    } else {
      Object.keys(map).sort().forEach(function (k) { out.push(map[k]); });
    }
    return out;
  }

  function computeHourlySeries(rows) {
    var arr = [];
    for (var h = 0; h < 24; h++) {
      arr.push({ hour: h, label: String(h).padStart(2, '0') + 'h', total: 0, crit: 0, isShiftChange: h === 7 || h === 15 || h === 23, rows: [] });
    }
    rows.forEach(function (r) {
      if (r.horaNum != null && arr[r.horaNum]) {
        arr[r.horaNum].total++;
        if (r.isCritical) arr[r.horaNum].crit++;
        arr[r.horaNum].rows.push(r);
      }
    });
    return arr;
  }

  function computeFrenteTurnoMatrix(rows) {
    var map = {};
    var maxCell = 0;
    var totals = { A: 0, B: 0, C: 0, other: 0, total: 0, crit: 0, succSim: 0, succDenom: 0 };

    rows.forEach(function (r) {
      var fk = r.frente || '__EMPTY__';
      if (!map[fk]) {
        map[fk] = {
          key: fk,
          label: r.frenteLabel,
          A: [], B: [], C: [], other: [],
          total: 0, crit: 0, succSim: 0, succDenom: 0, rows: []
        };
      }
      var f = map[fk];
      if (r.turno === 'A' || r.turno === 'B' || r.turno === 'C') {
        f[r.turno].push(r);
        totals[r.turno]++;
      } else {
        f.other.push(r);
        totals.other++;
      }
      f.total++;
      totals.total++;
      if (r.isCritical) { f.crit++; totals.crit++; }
      if (r.sucesso === 'SIM') { f.succSim++; f.succDenom++; totals.succSim++; totals.succDenom++; }
      else if (r.sucesso === 'NAO') { f.succDenom++; totals.succDenom++; }
      f.rows.push(r);
    });

    var list = Object.keys(map).map(function (k) { return map[k]; });
    list.sort(function (a, b) { return b.total - a.total || b.crit - a.crit; });
    list.forEach(function (f) {
      maxCell = Math.max(maxCell, f.A.length, f.B.length, f.C.length);
    });
    return { rows: list, maxCell: maxCell || 1, totals: totals };
  }

  function computeCanais(rows) {
    var map = {};
    rows.forEach(function (r) {
      var k = r.canal || '__EMPTY__';
      if (!map[k]) map[k] = { key: k, label: r.canalLabel, total: 0, succSim: 0, succDenom: 0, crit: 0, rows: [] };
      map[k].total++;
      if (r.sucesso === 'SIM') { map[k].succSim++; map[k].succDenom++; }
      else if (r.sucesso === 'NAO') map[k].succDenom++;
      if (r.isCritical) map[k].crit++;
      map[k].rows.push(r);
    });
    return Object.keys(map).map(function (k) {
      var it = map[k];
      it.succPct = it.succDenom ? pct(it.succSim, it.succDenom) : 0;
      return it;
    }).sort(function (a, b) { return b.total - a.total; });
  }

  function computeSimpleBreakdown(rows, getter, palette) {
    var map = {};
    rows.forEach(function (r) {
      var k = getter(r);
      if (!map[k]) map[k] = { label: k, count: 0, rows: [] };
      map[k].count++;
      map[k].rows.push(r);
    });
    return Object.keys(map).map(function (k) {
      return { label: k, count: map[k].count, pct: pct(map[k].count, rows.length), color: palette[k] || '#64748b', rows: map[k].rows };
    }).sort(function (a, b) { return b.count - a.count; });
  }

  function computeTurmas(rows) {
    var out = [1, 2, 3, 4].map(function (t) {
      return { turma: String(t), total: 0, crit: 0, succSim: 0, succDenom: 0, days: new Set(), rows: [] };
    });
    rows.forEach(function (r) {
      var idx = r.turma ? parseInt(r.turma, 10) - 1 : -1;
      if (idx >= 0 && idx < 4) {
        out[idx].total++;
        if (r.isCritical) out[idx].crit++;
        if (r.sucesso === 'SIM') { out[idx].succSim++; out[idx].succDenom++; }
        else if (r.sucesso === 'NAO') out[idx].succDenom++;
        if (r.data) out[idx].days.add(r.data);
        out[idx].rows.push(r);
      }
    });
    out.forEach(function (t) {
      t.daysWorked = t.days.size;
      t.perDay = t.daysWorked ? t.total / t.daysWorked : 0;
      t.succPct = t.succDenom ? pct(t.succSim, t.succDenom) : 0;
    });
    return out;
  }

  function computeLeaderActionPlan(rows) {
    var map = {};
    rows.forEach(function (r) {
      var lk = normKey(r.lider) || '__SEM_LIDER__';
      if (!map[lk]) {
        map[lk] = {
          key: lk,
          name: r.liderLabel,
          cargo: r.cargo || 'Liderança operacional',
          turma: r.liderTurma || '',
          frentes: {},
          codes: {},
          frotas: {},
          total: 0,
          crit: 0,
          succSim: 0,
          succNao: 0,
          errors: 0,
          pendingJust: 0,
          rows: []
        };
      }
      var l = map[lk];
      l.total++;
      if (r.isCritical) l.crit++;
      if (r.sucesso === 'SIM') l.succSim++;
      else if (r.sucesso === 'NAO') l.succNao++;
      if (r.isError) l.errors++;
      if (r.isPendingJust) l.pendingJust++;
      if (r.frenteLabel) l.frentes[r.frenteLabel] = (l.frentes[r.frenteLabel] || 0) + 1;
      var ck = r.codigoLabel;
      if (!l.codes[ck]) l.codes[ck] = { code: ck, desc: r.descricao, count: 0, ruleTempo: r.ruleTempo };
      l.codes[ck].count++;
      if (r.frota) l.frotas[r.frota] = (l.frotas[r.frota] || 0) + 1;
      l.rows.push(r);
    });

    var list = Object.keys(map).map(function (k) {
      var l = map[k];
      var denom = l.succSim + l.succNao;
      l.succPct = denom ? pct(l.succSim, denom) : 100;
      l.critPct = pct(l.crit, l.total);
      l.errPct = pct(l.errors, l.total);
      l.frentesList = Object.keys(l.frentes).sort(function (a, b) { return l.frentes[b] - l.frentes[a]; });
      var sortedCodes = Object.keys(l.codes).map(function (c) { return l.codes[c]; }).sort(function (a, b) { return b.count - a.count; });
      l.topCode = sortedCodes[0] || { code: '—', desc: '—', count: 0, ruleTempo: '' };
      var sortedFrotas = Object.keys(l.frotas).sort(function (a, b) { return l.frotas[b] - l.frotas[a]; });
      l.topFrotas = sortedFrotas.slice(0, 3);
      l.repeatFrotas = sortedFrotas.filter(function (fl) { return l.frotas[fl] >= 2; }).length;

      // Priority index balancing absolute risk & rate
      var pScore =
        l.crit * 2.4 +
        l.succNao * 2.8 +
        l.pendingJust * 1.9 +
        l.errors * 1.1 +
        l.repeatFrotas * 2.0;
      l.priorityScore = pScore;

      if (l.succNao >= 4 || l.crit >= 8 || (l.total >= 5 && l.succPct < 68) || l.pendingJust >= 5) {
        l.tier = 'P1';
        l.tierLabel = 'P1 · Imediato';
        l.sla = '24h';
      } else if (l.succNao >= 2 || l.crit >= 4 || l.pendingJust >= 2 || (l.total >= 4 && l.succPct < 82)) {
        l.tier = 'P2';
        l.tierLabel = 'P2 · Atenção';
        l.sla = '72h';
      } else {
        l.tier = 'P3';
        l.tierLabel = 'P3 · Rotina';
        l.sla = '7d';
      }

      // Smart rule-based recommendation
      var meta = CRITICAL_META[l.topCode.code];
      var recParts = [];
      if (meta) {
        recParts.push(meta.action);
      } else {
        recParts.push('Revisar causa raiz de ' + l.topCode.desc + ' (Cód. ' + l.topCode.code + ') com a equipe.');
      }
      if (l.topCode.ruleTempo) {
        recParts.push('Regra SGPA: ' + l.topCode.ruleTempo + '.');
      }
      if (l.pendingJust >= 2) {
        recParts.push('Regularizar ' + l.pendingJust + ' pendências sem justificativa.');
      } else if (l.repeatFrotas >= 1 && l.topFrotas.length) {
        recParts.push('Priorizar frota(s) ' + l.topFrotas.slice(0, 2).join(', ') + '.');
      }
      l.recommendation = recParts.join(' ');

      var saved = state.actionStatuses[l.key] || {};
      l.status = saved.status || 'pendente';
      l.note = saved.note || '';
      return l;
    });

    var tierOrder = { P1: 0, P2: 1, P3: 2 };
    list.sort(function (a, b) {
      return tierOrder[a.tier] - tierOrder[b.tier] || b.priorityScore - a.priorityScore || b.total - a.total;
    });
    return list;
  }

  function getInitials(name) {
    var parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '??';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }

  function computeControladores(rows) {
    var map = {};
    var unassignedRows = [];
    rows.forEach(function (r) {
      var raw = String(r.usuario || '').trim();
      if (!raw) {
        unassignedRows.push(r);
        return;
      }
      var k = normKey(raw);
      if (!map[k]) {
        var meta = state.lookups.controladores[k] || null;
        map[k] = {
          key: k,
          name: (meta && meta.nome) || raw,
          initials: getInitials((meta && meta.nome) || raw),
          cargo: (meta && meta.cargo) || 'Controlador de Fluxo',
          turma: (meta && meta.turma) || '',
          total: 0,
          crit: 0,
          succSim: 0,
          succDenom: 0,
          errors: 0,
          pendingJust: 0,
          codes: {},
          canais: {},
          frentes: {},
          turnos: { A: 0, B: 0, C: 0 },
          rows: []
        };
      }
      var c = map[k];
      c.total++;
      if (r.isCritical) c.crit++;
      if (r.sucesso === 'SIM') { c.succSim++; c.succDenom++; }
      else if (r.sucesso === 'NAO') c.succDenom++;
      if (r.isError) c.errors++;
      if (r.isPendingJust) c.pendingJust++;
      c.codes[r.codigoLabel] = (c.codes[r.codigoLabel] || 0) + 1;
      if (r.canal) c.canais[r.canal] = (c.canais[r.canal] || 0) + 1;
      if (r.frenteLabel) c.frentes[r.frenteLabel] = (c.frentes[r.frenteLabel] || 0) + 1;
      if (r.turno === 'A' || r.turno === 'B' || r.turno === 'C') c.turnos[r.turno]++;
      c.rows.push(r);
    });

    var totalAll = rows.length || 1;
    var list = Object.keys(map).map(function (k) {
      var c = map[k];
      c.share = pct(c.total, totalAll);
      c.succPct = c.succDenom ? pct(c.succSim, c.succDenom) : null;
      c.critPct = pct(c.crit, c.total);
      var topCode = Object.keys(c.codes).sort(function (a, b) { return c.codes[b] - c.codes[a]; })[0] || '—';
      c.topCode = topCode;
      c.topCodeCount = c.codes[topCode] || 0;
      var topCanalKey = Object.keys(c.canais).sort(function (a, b) { return c.canais[b] - c.canais[a]; })[0] || '';
      c.topCanal = topCanalKey ? canalDisplay(topCanalKey) : '—';
      c.frentesCount = Object.keys(c.frentes).length;
      c.mainTurno = ['A', 'B', 'C'].sort(function (a, b) { return c.turnos[b] - c.turnos[a]; })[0];
      if (!c.turnos[c.mainTurno]) c.mainTurno = '—';
      return c;
    }).sort(function (a, b) {
      return b.total - a.total || b.crit - a.crit || a.name.localeCompare(b.name, 'pt-BR');
    });

    return { items: list, unassignedRows: unassignedRows, maxTotal: list.length ? list[0].total : 1 };
  }

  function computeTopFrotas(rows) {
    var map = {};
    rows.forEach(function (r) {
      if (!r.frota) return;
      if (!map[r.frota]) {
        map[r.frota] = {
          frota: r.frota, total: 0, crit: 0, errors: 0, succSim: 0, succDenom: 0,
          codes: {}, frentes: {}, operadores: {}, lastDt: '', rows: []
        };
      }
      var f = map[r.frota];
      f.total++;
      if (r.isCritical) f.crit++;
      if (r.isError) f.errors++;
      if (r.sucesso === 'SIM') { f.succSim++; f.succDenom++; }
      else if (r.sucesso === 'NAO') f.succDenom++;
      f.codes[r.codigoLabel] = (f.codes[r.codigoLabel] || 0) + 1;
      f.frentes[r.frenteLabel] = (f.frentes[r.frenteLabel] || 0) + 1;
      if (!r.opMissing) f.operadores[r.operador] = (f.operadores[r.operador] || 0) + 1;
      if (r.datetime > f.lastDt) f.lastDt = r.datetime;
      f.rows.push(r);
    });
    return Object.keys(map).map(function (k) {
      var f = map[k];
      var repCodes = Object.keys(f.codes).filter(function (c) { return f.codes[c] >= 2; })
        .sort(function (a, b) { return f.codes[b] - f.codes[a]; });
      var topCode = Object.keys(f.codes).sort(function (a, b) { return f.codes[b] - f.codes[a]; })[0] || '—';
      f.topCode = topCode;
      f.topCodeCount = f.codes[topCode] || 0;
      f.repCodes = repCodes;
      f.maxCodeRepeat = repCodes.length ? f.codes[repCodes[0]] : f.topCodeCount;
      f.isRepeat = f.total >= 3 || repCodes.length > 0;
      f.severity = (f.maxCodeRepeat >= 3 || f.total >= 4) ? 'alta' : (f.isRepeat ? 'reincidente' : 'monitorar');
      f.mainFrente = Object.keys(f.frentes).sort(function (a, b) { return f.frentes[b] - f.frentes[a]; })[0] || '—';
      f.mainOperador = Object.keys(f.operadores).sort(function (a, b) { return f.operadores[b] - f.operadores[a]; })[0] || '';
      f.succPct = f.succDenom ? pct(f.succSim, f.succDenom) : 0;
      return f;
    }).sort(function (a, b) {
      return (b.isRepeat ? 1 : 0) - (a.isRepeat ? 1 : 0) ||
        b.maxCodeRepeat - a.maxCodeRepeat ||
        b.total - a.total ||
        b.crit - a.crit;
    });
  }

  function computeTopOperadores(rows) {
    var map = {};
    var undefinedRows = [];
    rows.forEach(function (r) {
      if (r.opMissing) {
        undefinedRows.push(r);
        return;
      }
      var k = normKey(r.operador);
      if (!map[k]) {
        map[k] = {
          key: k, name: r.operador, total: 0, crit: 0, errors: 0, succSim: 0, succDenom: 0,
          codes: {}, frentes: {}, frotas: {}, lastDt: '', rows: []
        };
      }
      var o = map[k];
      o.total++;
      if (r.isCritical) o.crit++;
      if (r.isError) o.errors++;
      if (r.sucesso === 'SIM') { o.succSim++; o.succDenom++; }
      else if (r.sucesso === 'NAO') o.succDenom++;
      o.codes[r.codigoLabel] = (o.codes[r.codigoLabel] || 0) + 1;
      o.frentes[r.frenteLabel] = (o.frentes[r.frenteLabel] || 0) + 1;
      if (r.frota) o.frotas[r.frota] = (o.frotas[r.frota] || 0) + 1;
      if (r.datetime > o.lastDt) o.lastDt = r.datetime;
      o.rows.push(r);
    });
    var repeatCount = 0;
    var repeatTickets = 0;
    var list = Object.keys(map).map(function (k) {
      var o = map[k];
      var repCodes = Object.keys(o.codes).filter(function (c) { return o.codes[c] >= 2; })
        .sort(function (a, b) { return o.codes[b] - o.codes[a]; });
      var topCode = Object.keys(o.codes).sort(function (a, b) { return o.codes[b] - o.codes[a]; })[0] || '—';
      o.topCode = topCode;
      o.topCodeCount = o.codes[topCode] || 0;
      o.repCodes = repCodes;
      o.maxCodeRepeat = repCodes.length ? o.codes[repCodes[0]] : o.topCodeCount;
      o.isRepeat = o.total >= 3 || repCodes.length > 0;
      o.severity = (o.maxCodeRepeat >= 3 || o.total >= 4) ? 'alta' : (o.isRepeat ? 'reincidente' : 'monitorar');
      if (o.isRepeat) {
        repeatCount++;
        repeatTickets += o.total;
      }
      o.mainFrente = Object.keys(o.frentes).sort(function (a, b) { return o.frentes[b] - o.frentes[a]; })[0] || '—';
      o.topFrotas = Object.keys(o.frotas).sort(function (a, b) { return o.frotas[b] - o.frotas[a]; }).slice(0, 2);
      o.succPct = o.succDenom ? pct(o.succSim, o.succDenom) : 0;
      return o;
    }).sort(function (a, b) {
      return (b.isRepeat ? 1 : 0) - (a.isRepeat ? 1 : 0) ||
        b.maxCodeRepeat - a.maxCodeRepeat ||
        b.total - a.total ||
        b.errors - a.errors ||
        b.crit - a.crit;
    });
    return {
      items: list,
      undefinedRows: undefinedRows,
      repeatCount: repeatCount,
      repeatTickets: repeatTickets
    };
  }

  function generateNarrative(cur, prev, prevLabel, pareto, matrix, hourly, canais, leaders, frotas, integrity) {
    var findings = [];
    var actions = [];
    if (!cur.total) {
      return {
        findings: ['Nenhum chamado corresponde aos filtros selecionados no recorte atual.'],
        actions: ['Amplie o período ou limpe os filtros ativos para restaurar o diagnóstico executivo.']
      };
    }

    // Finding 1: Concentration by Pareto
    if (pareto.items.length) {
      var top = pareto.items[0];
      var vitalSum = pareto.items.slice(0, pareto.vitalCount).reduce(function (a, b) { return a + b.share; }, 0);
      findings.push(
        '<strong>Concentração Pareto:</strong> ' + pareto.vitalCount + ' código(s) explicam <strong>' +
        fmtDec(vitalSum, 0) + '%</strong> dos chamados. O ofensor #1 é <strong>Cód. ' + esc(top.code) +
        ' (' + esc(top.descricao) + ')</strong> com ' + fmtInt(top.count) + ' registros (' + fmtDec(top.share) + '%).'
      );
    }

    // Finding 2: Frente & shift peak
    var topFrente = matrix.rows[0];
    var shiftVols = [
      { t: 'Turno A (07–15h)', v: matrix.totals.A },
      { t: 'Turno B (15–23h)', v: matrix.totals.B },
      { t: 'Turno C (23–07h)', v: matrix.totals.C }
    ].sort(function (a, b) { return b.v - a.v; });
    var shiftChangeHits = (hourly[7].total + hourly[15].total + hourly[23].total);
    var shiftChangePct = pct(shiftChangeHits, cur.total);
    if (topFrente) {
      findings.push(
        '<strong>Foco geográfico e turno:</strong> <strong>' + esc(topFrente.label) + '</strong> lidera o volume com ' +
        fmtInt(topFrente.total) + ' chamados (' + fmtDec(pct(topFrente.total, cur.total)) + '%), e o <strong>' +
        shiftVols[0].t + '</strong> concentra ' + fmtInt(shiftVols[0].v) + ' registros. Viradas de turno (07h/15h/23h) respondem por <strong>' +
        fmtDec(shiftChangePct) + '%</strong> do total.'
      );
    }

    // Finding 3: Trend vs previous period or Health Score
    if (prev && prev.total > 0) {
      var volDiffPct = ((cur.total - prev.total) / prev.total) * 100;
      var succDiffPp = cur.succPct - prev.succPct;
      findings.push(
        '<strong>Tendência (' + esc(prevLabel) + '):</strong> volume ' +
        (volDiffPct >= 0 ? 'subiu <strong>+' : 'caiu <strong>') + fmtDec(volDiffPct) + '%</strong> (' +
        fmtInt(prev.total) + ' → ' + fmtInt(cur.total) + '), enquanto a taxa de sucesso variou <strong>' +
        (succDiffPp >= 0 ? '+' : '') + fmtDec(succDiffPp) + ' p.p.</strong> (atual: ' + fmtDec(cur.succPct) + '%).'
      );
    } else {
      findings.push(
        '<strong>Resolutividade e disciplina:</strong> taxa de sucesso em <strong>' + fmtDec(cur.succPct) +
        '%</strong>, com <strong>' + fmtDec(cur.critPct) + '%</strong> críticos/impactantes e <strong>' +
        fmtDec(cur.errPct) + '%</strong> classificados como erro operacional/divergência.'
      );
    }

    // Action 1: Top P1 leaders
    var p1Leaders = leaders.filter(function (l) { return l.tier === 'P1'; });
    if (p1Leaders.length) {
      var names = p1Leaders.slice(0, 2).map(function (l) { return esc(l.name); }).join(' e ');
      actions.push(
        '<strong>Alinhamento P1 (24h):</strong> acionar <strong>' + names + '</strong>' +
        (p1Leaders.length > 2 ? ' (+' + (p1Leaders.length - 2) + ')' : '') +
        ' — totalizam ' + fmtInt(p1Leaders.reduce(function (a, l) { return a + l.crit; }, 0)) +
        ' críticos e ' + fmtInt(p1Leaders.reduce(function (a, l) { return a + l.pendingJust; }, 0)) +
        ' pendências sem justificativa.'
      );
    } else if (leaders.length) {
      actions.push(
        '<strong>Acompanhamento preventivo (72h):</strong> manter rotina de checkpoint com <strong>' +
        esc(leaders[0].name) + '</strong> (' + esc(leaders[0].frentesList[0] || '—') + '), foco em Cód. ' +
        esc(leaders[0].topCode.code) + '.'
      );
    }

    // Action 2: Top repeat fleet
    var topRep = frotas.filter(function (f) { return f.isRepeat; });
    if (topRep.length) {
      var fNames = topRep.slice(0, 3).map(function (f) { return 'Frota ' + esc(f.frota) + ' (' + f.total + '×)'; }).join(', ');
      actions.push(
        '<strong>Conter reincidência em campo:</strong> ' + fmtInt(topRep.length) + ' frotas reincidentes geram <strong>' +
        fmtDec(pct(cur.repeatTickets, cur.total), 0) + '%</strong> dos chamados. Inspecionar ' + fNames + '.'
      );
    }

    // Action 3: Weakest communication channel or data hygiene
    var validCanais = canais.filter(function (c) { return c.key !== '__EMPTY__' && c.succDenom >= 3; });
    validCanais.sort(function (a, b) { return a.succPct - b.succPct; });
    if (validCanais.length >= 2 && validCanais[0].succPct < validCanais[validCanais.length - 1].succPct - 5) {
      var worst = validCanais[0];
      var best = validCanais[validCanais.length - 1];
      actions.push(
        '<strong>Otimizar canal de acionamento:</strong> <strong>' + esc(worst.label) + '</strong> converte apenas ' +
        fmtDec(worst.succPct) + '% de sucesso (vs. ' + fmtDec(best.succPct) + '% em ' + esc(best.label) +
        '). Escalar críticos sem resposta em até 10 min para ' + esc(best.label) + '.'
      );
    } else if (cur.opUndefined > 0 || integrity.score < 92) {
      actions.push(
        '<strong>Higiene cadastral (' + integrity.score + '%):</strong> regularizar <strong>' +
        fmtInt(cur.opUndefined) + '</strong> chamado(s) com operador indefinido e ' +
        fmtInt(cur.pendingJust) + ' pendência(s) sem justificativa formal.'
      );
    } else {
      actions.push(
        '<strong>Sustentar padrão de registro:</strong> integridade da base em <strong>' + integrity.score +
        '%</strong>. Compartilhar boletim no fechamento de turno com a liderança das frentes.'
      );
    }

    return { findings: findings, actions: actions };
  }

  function computeFullView() {
    var all = state.rows;
    var baseNoDate = all.filter(matchesDimensionFilters);
    var inDate = baseNoDate.filter(function (r) {
      if (state.dateFrom && r.data && r.data < state.dateFrom) return false;
      if (state.dateTo && r.data && r.data > state.dateTo) return false;
      return true;
    });

    // Previous equivalent period (before quickKpi cross-filter, so header deltas stay honest)
    var prevRows = [];
    var prevLabel = '';
    var span = diffDaysInclusive(state.dateFrom, state.dateTo);
    if (span >= 1 && state.period !== 'all') {
      var prevTo = shiftIsoDate(state.dateFrom, -1);
      var prevFrom = shiftIsoDate(state.dateFrom, -span);
      prevRows = baseNoDate.filter(function (r) {
        return r.data && r.data >= prevFrom && r.data <= prevTo;
      });
      prevLabel = 'vs. ' + fmtDateShort(prevFrom) + '–' + fmtDateShort(prevTo);
    }

    // Apply quickKpi cross-filter for visible analytical panels
    var baseRepeatSet = computeRepeatFleetSet(inDate);
    var activeRows = inDate;
    if (state.quickKpi === 'CRIT') activeRows = inDate.filter(function (r) { return r.isCritical; });
    else if (state.quickKpi === 'NOSUCCESS') activeRows = inDate.filter(function (r) { return r.sucesso === 'NAO'; });
    else if (state.quickKpi === 'ERROR') activeRows = inDate.filter(function (r) { return r.isError; });
    else if (state.quickKpi === 'REPEAT') activeRows = inDate.filter(function (r) { return r.frota && baseRepeatSet.has(r.frota); });
    else if (state.quickKpi === 'PENDING') activeRows = inDate.filter(function (r) { return r.isPendingJust; });

    var headerMetrics = summarizeMetrics(inDate);
    var prevMetrics = prevRows.length ? summarizeMetrics(prevRows) : null;

    var metrics = state.quickKpi === 'NONE' ? headerMetrics : summarizeMetrics(activeRows);
    var integrity = computeIntegrity(activeRows);
    var pareto = computePareto(activeRows);
    var dailyHeader = computeDailySeries(inDate, state.dateFrom, state.dateTo);
    var daily = state.quickKpi === 'NONE' ? dailyHeader : computeDailySeries(activeRows, state.dateFrom, state.dateTo);
    var hourly = computeHourlySeries(activeRows);
    var matrix = computeFrenteTurnoMatrix(activeRows);
    var canais = computeCanais(activeRows);
    var erros = computeSimpleBreakdown(activeRows, function (r) { return r.erroOp; }, {
      'Erro Operacional': '#b91c1c',
      'Divergente': '#b48228',
      'Incoerente': '#d97706',
      'Nenhum': '#0f5233'
    });
    var justs = computeSimpleBreakdown(activeRows, function (r) { return r.just || 'Sem registro'; }, {
      'Sim/Lider': '#0f5233',
      'Sim/Operador': '#22875a',
      'Sim': '#15803d',
      'Não': '#b91c1c',
      'Sem registro': '#94a3b8'
    });
    var turmas = computeTurmas(activeRows);
    var leaders = computeLeaderActionPlan(activeRows);
    var controladores = computeControladores(activeRows);
    var frotas = computeTopFrotas(activeRows);
    var operadores = computeTopOperadores(activeRows);
    var narrative = generateNarrative(metrics, state.quickKpi === 'NONE' ? prevMetrics : null, prevLabel, pareto, matrix, hourly, canais, leaders, frotas, integrity);

    var idSample = activeRows.slice(0, 60).map(function (r) { return r.id; }).join(',');
    var auditHash = 'AUD-' + fnv1aHash(activeRows.length + '|' + state.dateFrom + '|' + state.dateTo + '|' + idSample);

    // Available options for filter dropdowns (from full dataset so user can always switch)
    var optFrentes = Array.from(new Set(all.map(function (r) { return r.frente; }).filter(Boolean))).sort(function (a, b) {
      var na = /^\d+$/.test(a), nb = /^\d+$/.test(b);
      if (na && nb) return Number(a) - Number(b);
      if (na) return -1;
      if (nb) return 1;
      return a.localeCompare(b, 'pt-BR');
    });
    var optCanais = Array.from(new Set(all.map(function (r) { return r.canal; }).filter(Boolean))).sort();
    var ctrlMap = {};
    all.forEach(function (r) {
      var u = String(r.usuario || '').trim();
      if (!u) return;
      var k = normKey(u);
      if (!ctrlMap[k]) ctrlMap[k] = (state.lookups.controladores[k] && state.lookups.controladores[k].nome) || u;
    });
    var optControladores = Object.keys(ctrlMap).map(function (k) { return { key: k, name: ctrlMap[k] }; })
      .sort(function (a, b) { return a.name.localeCompare(b.name, 'pt-BR'); });

    return {
      allCount: all.length,
      inDate: inDate,
      activeRows: activeRows,
      headerMetrics: headerMetrics,
      prevMetrics: prevMetrics,
      prevLabel: prevLabel,
      metrics: metrics,
      integrity: integrity,
      pareto: pareto,
      dailyHeader: dailyHeader,
      daily: daily,
      hourly: hourly,
      matrix: matrix,
      canais: canais,
      erros: erros,
      justs: justs,
      turmas: turmas,
      leaders: leaders,
      controladores: controladores,
      frotas: frotas,
      operadores: operadores,
      narrative: narrative,
      auditHash: auditHash,
      spanDays: span,
      optFrentes: optFrentes,
      optCanais: optCanais,
      optControladores: optControladores
    };
  }

  /* ========================================================================
     SVG PRECISION CHARTS
     ======================================================================== */
  function renderScoreGaugeSvg(score, color) {
    var cx = 48, cy = 48, r = 36;
    var startDeg = 150, sweepDeg = 240;
    function polar(deg) {
      var rad = (deg * Math.PI) / 180;
      return (cx + r * Math.cos(rad)).toFixed(2) + ' ' + (cy + r * Math.sin(rad)).toFixed(2);
    }
    var trackPath = 'M ' + polar(startDeg) + ' A ' + r + ' ' + r + ' 0 1 1 ' + polar(startDeg + sweepDeg);
    var fillDeg = sweepDeg * clamp(0, 1, score / 100);
    var largeArc = fillDeg > 180 ? 1 : 0;
    var fillPath = fillDeg > 1
      ? 'M ' + polar(startDeg) + ' A ' + r + ' ' + r + ' 0 ' + largeArc + ' 1 ' + polar(startDeg + fillDeg)
      : '';
    return (
      '<svg viewBox="0 0 96 82" aria-hidden="true">' +
      '<path d="' + trackPath + '" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="7.5" stroke-linecap="round"/>' +
      (fillPath ? '<path d="' + fillPath + '" fill="none" stroke="' + color + '" stroke-width="7.5" stroke-linecap="round"/>' : '') +
      '</svg>'
    );
  }

  function renderSparklineSvg(values, stroke) {
    if (!values || values.length < 2) {
      return '<svg class="bp360-kpi-spark" viewBox="0 0 60 22" aria-hidden="true"><line x1="2" y1="13" x2="58" y2="13" stroke="' + stroke + '" stroke-opacity="0.28" stroke-width="1.4" stroke-dasharray="2 2"/></svg>';
    }
    var max = Math.max.apply(null, values);
    var min = Math.min.apply(null, values);
    var rng = max - min || 1;
    var pts = values.map(function (v, i) {
      var x = 2 + (i / (values.length - 1)) * 54;
      var y = 19 - ((v - min) / rng) * 14;
      return { x: x, y: y };
    });
    var poly = pts.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');
    var last = pts[pts.length - 1];
    var area = '2,21 ' + poly + ' 56,21';
    return (
      '<svg class="bp360-kpi-spark" viewBox="0 0 60 22" aria-hidden="true">' +
      '<polygon points="' + area + '" fill="' + stroke + '" fill-opacity="0.09"/>' +
      '<polyline points="' + poly + '" fill="none" stroke="' + stroke + '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="' + last.x.toFixed(1) + '" cy="' + last.y.toFixed(1) + '" r="2.2" fill="' + stroke + '"/>' +
      '</svg>'
    );
  }

  function renderParetoSvg(pareto, isDark) {
    var items = pareto.items.slice(0, 10);
    if (!items.length) return '<div class="bp360-empty"><p>Sem códigos no recorte.</p></div>';
    var W = 640, H = 236;
    var padL = 34, padR = 40, padT = 26, padB = 34;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;
    var maxVal = Math.max.apply(null, items.map(function (x) { return x.count; })) || 1;
    var slot = plotW / items.length;
    var barW = Math.min(38, Math.max(16, slot * 0.58));
    var fontSans = 'Inter,-apple-system,Segoe UI,sans-serif';
    var axisInk = isDark ? '#8b98a6' : '#64707d';
    var gridInk = isDark ? 'rgba(148,163,184,0.14)' : '#e5e9ef';
    var labelInk = isDark ? '#eef2f6' : '#161b22';
    var haloInk = isDark ? '#161b22' : '#ffffff';
    var lineGold = isDark ? '#e6b84c' : '#b47818';
    var critAccent = isDark ? '#f87171' : '#c81e1e';

    var svg = '<svg class="bp360-chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Gráfico Pareto 80/20 de códigos">';
    [0, 25, 50, 75, 100].forEach(function (p) {
      var y = padT + plotH - (p / 100) * plotH;
      svg += '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '" stroke="' + gridInk + '" stroke-width="1"' + (p > 0 ? ' stroke-dasharray="2 3"' : '') + '/>';
      var lv = Math.round((p / 100) * maxVal);
      svg += '<text x="' + (padL - 7) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end" font-size="10" font-weight="500" fill="' + axisInk + '" font-family="' + fontSans + '">' + lv + '</text>';
      svg += '<text x="' + (W - padR + 7) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="start" font-size="10" font-weight="500" fill="' + axisInk + '" font-family="' + fontSans + '">' + p + '%</text>';
    });

    var y80 = padT + plotH - 0.8 * plotH;
    svg += '<line x1="' + padL + '" y1="' + y80.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y80.toFixed(1) + '" stroke="' + lineGold + '" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.85"/>';
    svg += '<text x="' + (W - padR - 4) + '" y="' + (y80 - 5).toFixed(1) + '" text-anchor="end" font-size="9.5" font-weight="600" fill="' + lineGold + '" font-family="' + fontSans + '" style="paint-order:stroke;stroke:' + haloInk + ';stroke-width:4px;stroke-linejoin:round;">Corte 80%</text>';

    var curvePts = [];
    items.forEach(function (it, idx) {
      var cx = padL + slot * idx + slot / 2;
      var bh = (it.count / maxVal) * plotH;
      var bx = cx - barW / 2;
      var by = padT + plotH - bh;
      var fill = it.isVital
        ? (idx === 0 ? '#0b3b2b' : '#0f5233')
        : (isDark ? '#324150' : '#bcc6d0');
      if (isDark && it.isVital) fill = idx === 0 ? '#2ea06a' : '#1f7a50';

      svg += '<g class="bp360-svg-hit" data-drill="code" data-drill-val="' + esc(it.code) + '">';
      svg += '<title>Cód. ' + esc(it.code) + ' · ' + esc(it.descricao) + ': ' + it.count + ' chamados (' + fmtDec(it.share) + '% · acum. ' + fmtDec(it.cumPct) + '%)</title>';
      svg += '<rect x="' + bx.toFixed(1) + '" y="' + by.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(2, bh).toFixed(1) + '" rx="1.5" fill="' + fill + '"/>';
      if (it.crit > 0) {
        var ch = Math.min(bh, (it.crit / maxVal) * plotH);
        svg += '<rect x="' + bx.toFixed(1) + '" y="' + (padT + plotH - ch).toFixed(1) + '" width="3.5" height="' + Math.max(2, ch).toFixed(1) + '" rx="1" fill="' + critAccent + '"/>';
      }
      svg += '<text x="' + cx.toFixed(1) + '" y="' + (by - 6).toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="600" fill="' + labelInk + '" font-family="' + fontSans + '" style="paint-order:stroke;stroke:' + haloInk + ';stroke-width:3.5px;stroke-linejoin:round;">' + it.count + '</text>';
      svg += '<text x="' + cx.toFixed(1) + '" y="' + (H - 14) + '" text-anchor="middle" font-size="10" font-weight="600" fill="' + (it.isVital ? labelInk : axisInk) + '" font-family="' + fontSans + '">' + esc(it.code) + '</text>';
      svg += '</g>';

      var py = padT + plotH - (Math.min(100, it.cumPct) / 100) * plotH;
      curvePts.push({ x: cx, y: py, cum: it.cumPct });
    });

    if (curvePts.length > 1) {
      svg += '<polyline points="' + curvePts.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ') + '" fill="none" stroke="' + lineGold + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
    }
    curvePts.forEach(function (p) {
      svg += '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="3.2" fill="' + haloInk + '" stroke="' + lineGold + '" stroke-width="2"><title>Acumulado: ' + fmtDec(p.cum) + '%</title></circle>';
    });

    svg += '</svg>';
    return svg;
  }

  function renderDailyTrendSvg(daily, isDark) {
    if (!daily.length) return '<div class="bp360-empty"><p>Sem série diária disponível.</p></div>';
    var W = 490, H = 228;
    var padL = 34, padR = 26, padT = 26, padB = 34;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;
    var maxVal = Math.max.apply(null, daily.map(function (d) { return d.total; })) || 1;
    var fontSans = 'Inter,-apple-system,Segoe UI,sans-serif';
    var axisInk = isDark ? '#8b98a6' : '#64707d';
    var gridInk = isDark ? 'rgba(148,163,184,0.14)' : '#e5e9ef';
    var haloInk = isDark ? '#161b22' : '#ffffff';
    var mainStroke = isDark ? '#34d399' : '#0f5233';
    var critStroke = isDark ? '#f87171' : '#c81e1e';
    var step = daily.length > 1 ? plotW / (daily.length - 1) : 0;

    var svg = '<svg class="bp360-chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Evolução diária de chamados">';
    svg += '<defs><linearGradient id="bp360AreaGrad" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="' + mainStroke + '" stop-opacity="0.16"/>' +
      '<stop offset="100%" stop-color="' + mainStroke + '" stop-opacity="0.01"/>' +
      '</linearGradient></defs>';

    [0, 0.25, 0.5, 0.75, 1].forEach(function (f) {
      var y = padT + plotH - f * plotH;
      svg += '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '" stroke="' + gridInk + '"' + (f > 0 ? ' stroke-dasharray="2 3"' : '') + '/>';
      svg += '<text x="' + (padL - 7) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end" font-size="10" font-weight="500" fill="' + axisInk + '" font-family="' + fontSans + '">' + Math.round(f * maxVal) + '</text>';
    });

    var ptsTot = [];
    var ptsCrit = [];
    var labelEvery = Math.max(1, Math.ceil(daily.length / 8));
    daily.forEach(function (d, i) {
      var x = daily.length === 1 ? padL + plotW / 2 : padL + i * step;
      var yt = padT + plotH - (d.total / maxVal) * plotH;
      var yc = padT + plotH - (d.crit / maxVal) * plotH;
      ptsTot.push({ x: x, y: yt, d: d });
      ptsCrit.push({ x: x, y: yc, d: d });
      if (i % labelEvery === 0 || i === daily.length - 1) {
        svg += '<text x="' + x.toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" font-size="9.5" font-weight="500" fill="' + axisInk + '" font-family="' + fontSans + '">' + fmtDateShort(d.date) + '</text>';
      }
    });

    if (ptsTot.length > 1) {
      var polyArea = padL + ',' + (padT + plotH) + ' ' +
        ptsTot.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ') + ' ' +
        (W - padR) + ',' + (padT + plotH);
      svg += '<polygon points="' + polyArea + '" fill="url(#bp360AreaGrad)"/>';
      svg += '<polyline points="' + ptsTot.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ') + '" fill="none" stroke="' + mainStroke + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';
      svg += '<polyline points="' + ptsCrit.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ') + '" fill="none" stroke="' + critStroke + '" stroke-width="1.7" stroke-dasharray="4 3" stroke-linecap="round"/>';
    }

    ptsTot.forEach(function (p, i) {
      var pc = ptsCrit[i];
      svg += '<g class="bp360-svg-hit" data-drill="date" data-drill-val="' + esc(p.d.date) + '">';
      svg += '<title>' + fmtDateBr(p.d.date) + ': ' + p.d.total + ' chamados (' + p.d.crit + ' críticos/impactantes)</title>';
      svg += '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + (daily.length <= 16 ? '3.6' : '2.6') + '" fill="' + haloInk + '" stroke="' + mainStroke + '" stroke-width="2"/>';
      if (daily.length <= 12 && p.d.total > 0) {
        svg += '<text x="' + p.x.toFixed(1) + '" y="' + Math.max(13, p.y - 8).toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="600" fill="' + (isDark ? '#eef2f6' : '#161b22') + '" font-family="' + fontSans + '" style="paint-order:stroke;stroke:' + haloInk + ';stroke-width:3px;stroke-linejoin:round;">' + p.d.total + '</text>';
      }
      if (p.d.crit > 0) {
        svg += '<circle cx="' + pc.x.toFixed(1) + '" cy="' + pc.y.toFixed(1) + '" r="2.6" fill="' + critStroke + '"/>';
      }
      svg += '</g>';
    });

    svg += '</svg>';
    return svg;
  }

  function renderHourlySvg(hourly, isDark) {
    var W = 490, H = 226;
    var padL = 32, padR = 14, padT = 22, padB = 34;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;
    var maxVal = Math.max.apply(null, hourly.map(function (h) { return h.total; })) || 1;
    var slot = plotW / 24;
    var barW = Math.max(8, slot * 0.64);
    var fontSans = 'Inter,-apple-system,Segoe UI,sans-serif';
    var axisInk = isDark ? '#8b98a6' : '#64707d';
    var gridInk = isDark ? 'rgba(148,163,184,0.14)' : '#e5e9ef';

    var svg = '<svg class="bp360-chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Distribuição horária 00h a 23h">';
    [0, 0.5, 1].forEach(function (f) {
      var y = padT + plotH - f * plotH;
      svg += '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '" stroke="' + gridInk + '"' + (f > 0 ? ' stroke-dasharray="2 3"' : '') + '/>';
      svg += '<text x="' + (padL - 6) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end" font-size="9.5" font-weight="500" fill="' + axisInk + '" font-family="' + fontSans + '">' + Math.round(f * maxVal) + '</text>';
    });

    hourly.forEach(function (h, i) {
      var cx = padL + i * slot + slot / 2;
      if (h.isShiftChange) {
        svg += '<rect x="' + (padL + i * slot).toFixed(1) + '" y="' + padT + '" width="' + slot.toFixed(1) + '" height="' + plotH + '" fill="rgba(180,120,24,0.11)"/>';
        svg += '<text x="' + cx.toFixed(1) + '" y="' + (padT - 6) + '" text-anchor="middle" font-size="8" font-weight="600" fill="' + (isDark ? '#e6b84c' : '#9a6510') + '" font-family="' + fontSans + '">Troca</text>';
      }
      var bh = (h.total / maxVal) * plotH;
      var by = padT + plotH - bh;
      var fill = h.isShiftChange ? '#b47818' : (isDark ? '#2ea06a' : '#0f5233');
      svg += '<g class="bp360-svg-hit" data-drill="hour" data-drill-val="' + h.hour + '">';
      svg += '<title>' + h.label + ': ' + h.total + ' chamados (' + h.crit + ' críticos)</title>';
      if (h.total > 0) {
        svg += '<rect x="' + (cx - barW / 2).toFixed(1) + '" y="' + by.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(2, bh).toFixed(1) + '" rx="1.5" fill="' + fill + '"/>';
      }
      if (i % 3 === 0 || h.isShiftChange) {
        svg += '<text x="' + cx.toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" font-size="9" font-weight="' + (h.isShiftChange ? '600' : '500') + '" fill="' + (h.isShiftChange ? (isDark ? '#e6b84c' : '#9a6510') : axisInk) + '" font-family="' + fontSans + '">' + String(i).padStart(2, '0') + 'h</text>';
      }
      svg += '</g>';
    });

    svg += '</svg>';
    return svg;
  }

  /* ========================================================================
     DELTA BADGES & HEATMAP COLORING
     ======================================================================== */
  function renderDeltaBadge(diff, suffix, lowerIsBetter) {
    if (diff == null || !Number.isFinite(diff)) return '<span class="bp360-kpi-delta bp360-kpi-delta--flat">—</span>';
    if (Math.abs(diff) < 0.05) return '<span class="bp360-kpi-delta bp360-kpi-delta--flat">0' + suffix + '</span>';
    var isGood = lowerIsBetter ? diff < 0 : diff > 0;
    var sign = diff > 0 ? '+' : '';
    var cls = isGood ? 'good' : 'bad';
    var arrow = diff > 0 ? '\u25B2' : '\u25BC';
    return '<span class="bp360-kpi-delta bp360-kpi-delta--' + cls + '"><span class="bp360-kpi-arrow" aria-hidden="true">' + arrow + '</span>' + sign + fmtDec(diff, suffix === 'pts' ? 0 : 1) + suffix + '</span>';
  }

  function heatmapStyle(count, maxCell, isDark) {
    if (!count) return 'background:transparent;color:var(--bp-ink-muted);';
    var ratio = clamp(0.12, 1, count / maxCell);
    if (isDark) {
      var bgD = 'rgba(212, 175, 55, ' + (0.09 + ratio * 0.42).toFixed(2) + ')';
      var fgD = ratio > 0.55 ? '#061912' : '#f3e2a6';
      if (ratio <= 0.45) {
        bgD = 'rgba(22, 101, 62, ' + (0.22 + ratio * 0.55).toFixed(2) + ')';
        fgD = '#d1fae5';
      }
      return 'background:' + bgD + ';color:' + fgD + ';';
    }
    if (ratio > 0.68) {
      return 'background:rgba(11, 59, 43, ' + (0.72 + (ratio - 0.68) * 0.85).toFixed(2) + ');color:#ffffff;';
    }
    if (ratio > 0.35) {
      return 'background:rgba(15, 82, 51, ' + (0.18 + ratio * 0.45).toFixed(2) + ');color:#07261b;';
    }
    return 'background:rgba(15, 82, 51, ' + (0.08 + ratio * 0.25).toFixed(2) + ');color:#0b3b2b;';
  }

  /* ========================================================================
     MAIN REPORT RENDER
     ======================================================================== */
  function resolveTheme() {
    if (state.themeOverride === 'light' || state.themeOverride === 'dark') {
      state.resolvedTheme = state.themeOverride;
      return state.resolvedTheme;
    }
    var root = document.documentElement;
    var attr = root.getAttribute('data-theme');
    var hasDark = root.classList.contains('dark');
    state.resolvedTheme = (attr === 'dark' || hasDark) ? 'dark' : 'light';
    return state.resolvedTheme;
  }

  function renderLogoHtml(customSrc) {
    var src = customSrc || state.cachedLogoDataUrl || LOGO_URL;
    return '<img class="bp360-brand-lockup" src="' + esc(src) + '" alt="BP Agribusiness" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'block\';" />' +
      '<span style="display:none;width:58px;height:58px">' + FALLBACK_LOGO_SVG + '</span>';
  }

  function renderHealthGaugeSvg(score, tierLabel, tierCls, isDark) {
    var s = clamp(0, 100, Number(score) || 0);
    var r = 72;
    var cx = 114;
    var cy = 104;
    var halfCirc = Math.PI * r;
    var fillLen = (s / 100) * halfCirc;
    var targetVal = 85;
    var tRad = Math.PI * (1 - targetVal / 100);
    var tx1 = cx + (r - 10) * Math.cos(tRad);
    var ty1 = cy - (r - 10) * Math.sin(tRad);
    var tx2 = cx + (r + 10) * Math.cos(tRad);
    var ty2 = cy - (r + 10) * Math.sin(tRad);
    var fontSans = 'Inter,-apple-system,Segoe UI,sans-serif';
    var strokeColor = tierCls === 'ok'
      ? (isDark ? '#34d399' : '#0f5233')
      : (tierCls === 'good'
        ? (isDark ? '#4ade80' : '#1b6e44')
        : (tierCls === 'warn'
          ? (isDark ? '#f59e0b' : '#c27803')
          : (isDark ? '#f87171' : '#c81e1e')));
    var trackColor = isDark ? '#24303c' : '#e5e9ef';
    var targetInk = isDark ? '#e2e8f0' : '#1e293b';
    var inkColor = isDark ? '#f0f4f8' : '#161b22';
    var mutedColor = isDark ? '#8b98a6' : '#64707d';

    return '<svg class="bp360-gauge-svg" viewBox="0 0 248 126" role="img" aria-label="Health Score ' + s + ' de 100">' +
      '<path d="M 42 104 A 72 72 0 0 1 186 104" fill="none" stroke="' + trackColor + '" stroke-width="15" stroke-linecap="butt"/>' +
      (s > 0 ? '<path d="M 42 104 A 72 72 0 0 1 186 104" fill="none" stroke="' + strokeColor + '" stroke-width="15" stroke-linecap="butt" stroke-dasharray="' + fillLen.toFixed(1) + ' ' + (halfCirc + 6).toFixed(1) + '"/>' : '') +
      '<line x1="' + tx1.toFixed(1) + '" y1="' + ty1.toFixed(1) + '" x2="' + tx2.toFixed(1) + '" y2="' + ty2.toFixed(1) + '" stroke="' + targetInk + '" stroke-width="2.2" stroke-linecap="round"/>' +
      '<text x="' + (tx2 + 4).toFixed(1) + '" y="' + (ty2 - 2).toFixed(1) + '" text-anchor="start" font-size="8.5" font-weight="600" fill="' + mutedColor + '" font-family="' + fontSans + '">Meta 85</text>' +
      '<text x="42" y="120" text-anchor="middle" font-size="9.5" font-weight="500" fill="' + mutedColor + '" font-family="' + fontSans + '">0</text>' +
      '<text x="114" y="19" text-anchor="middle" font-size="9.5" font-weight="500" fill="' + mutedColor + '" font-family="' + fontSans + '">50</text>' +
      '<text x="186" y="120" text-anchor="middle" font-size="9.5" font-weight="500" fill="' + mutedColor + '" font-family="' + fontSans + '">100</text>' +
      '<text x="114" y="84" text-anchor="middle" font-size="35" font-weight="700" fill="' + inkColor + '" font-family="' + fontSans + '">' + s + '</text>' +
      '<text x="114" y="102" text-anchor="middle" font-size="10.5" font-weight="600" fill="' + strokeColor + '" font-family="' + fontSans + '">' + esc(String(tierLabel || 'Sem base')) + '</text>' +
      '</svg>';
  }

  function renderImpactDonutSvg(critOnly, impOnly, naoImp, total, isDark) {
    var t = Math.max(1, Number(total) || 0);
    var r = 46;
    var circ = 2 * Math.PI * r;
    var fontSans = 'Inter,-apple-system,Segoe UI,sans-serif';
    var sepColor = isDark ? '#161b22' : '#ffffff';
    var segs = [
      { label: 'Crítico', count: critOnly, color: isDark ? '#f87171' : '#c81e1e' },
      { label: 'Impactante', count: impOnly, color: isDark ? '#f59e0b' : '#c27803' },
      { label: 'Não Impactante', count: Math.max(0, naoImp), color: isDark ? '#2ea06a' : '#0f5233' }
    ];
    var activeCount = segs.filter(function (s) { return s.count > 0; }).length;
    var gap = activeCount > 1 ? 2.2 : 0;
    var offset = 0;
    var arcs = segs.map(function (seg) {
      if (!seg.count) return '';
      var rawLen = (seg.count / t) * circ;
      var len = Math.max(1.5, rawLen - gap);
      var out = '<circle cx="64" cy="64" r="' + r + '" fill="none" stroke="' + seg.color + '" stroke-width="14" stroke-dasharray="' + len.toFixed(2) + ' ' + (circ - len + 2).toFixed(2) + '" stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 64 64)"/>';
      offset += rawLen;
      return out;
    }).join('');
    var track = isDark ? '#24303c' : '#e5e9ef';
    var ink = isDark ? '#f0f4f8' : '#161b22';
    var muted = isDark ? '#8b98a6' : '#64707d';

    var svg = '<svg class="bp360-donut-svg" viewBox="0 0 128 128" role="img" aria-label="Distribuição de impacto">' +
      '<circle cx="64" cy="64" r="' + r + '" fill="none" stroke="' + track + '" stroke-width="14"/>' +
      arcs +
      '<circle cx="64" cy="64" r="' + (r - 7) + '" fill="none" stroke="' + sepColor + '" stroke-width="0.5" opacity="0.2"/>' +
      '<text x="64" y="61" text-anchor="middle" font-size="22" font-weight="700" fill="' + ink + '" font-family="' + fontSans + '">' + fmtInt(total) + '</text>' +
      '<text x="64" y="76" text-anchor="middle" font-size="9.5" font-weight="500" fill="' + muted + '" font-family="' + fontSans + '">chamados</text>' +
      '</svg>';

    var legend = '<div class="bp360-donut-legend">' + segs.map(function (seg) {
      var p = total ? pct(seg.count, total) : 0;
      return '<div class="bp360-donut-item">' +
        '<span class="bp360-donut-sw" style="background:' + seg.color + '"></span>' +
        '<span class="bp360-donut-lbl">' + seg.label + '</span>' +
        '<strong class="bp360-mono bp360-donut-val">' + fmtInt(seg.count) + '</strong>' +
        '<span class="bp360-mono bp360-donut-pct">' + fmtDec(p, 0) + '%</span>' +
        '</div>';
    }).join('') + '</div>';

    return '<div class="bp360-donut-wrap">' + svg + legend + '</div>';
  }

  function renderPodiumStrip(items, mode) {
    if (!items || !items.length) return '';
    var top3 = items.slice(0, 3);
    var ranks = ['01', '02', '03'];
    return '<div class="bp360-podium">' + top3.map(function (it, idx) {
      var isFrota = mode === 'frota';
      var drillType = isFrota ? 'frota' : 'operador';
      var drillVal = isFrota ? it.frota : it.key;
      var title = isFrota ? ('Frota ' + it.frota) : it.name;
      var sub = isFrota
        ? (it.mainFrente + (it.mainOperador ? ' · ' + it.mainOperador : ''))
        : (it.mainFrente + (it.topFrotas && it.topFrotas.length ? ' · Frota ' + it.topFrotas[0] : ''));
      var metricRight = isFrota
        ? (it.crit ? fmtInt(it.crit) + ' crít.' : '0 crít.')
        : (it.errors ? fmtInt(it.errors) + ' erro(s)' : '0 erros');
      return '<div class="bp360-podium-card bp360-podium-card--' + (idx + 1) + '" data-drill="' + drillType + '" data-drill-val="' + esc(drillVal) + '" title="Clique para abrir Raio-X: ' + esc(title) + '">' +
        '<div class="bp360-podium-top">' +
        '<span class="bp360-podium-medal bp360-podium-medal--' + (idx + 1) + '">' + ranks[idx] + '</span>' +
        '<span class="bp360-code-badge' + (it.topCodeCount >= 2 ? ' bp360-code-badge--vital' : '') + '">Cód. ' + esc(it.topCode) + ' (' + it.topCodeCount + '×)</span>' +
        '</div>' +
        '<div class="bp360-podium-name" title="' + esc(title) + '">' + esc(title) + '</div>' +
        '<div class="bp360-podium-sub" title="' + esc(sub) + '">' + esc(sub) + '</div>' +
        '<div class="bp360-podium-foot">' +
        '<strong class="bp360-mono">' + fmtInt(it.total) + ' cham.</strong>' +
        '<span class="bp360-podium-stat">' + metricRight + '</span>' +
        '</div>' +
        '</div>';
    }).join('') + '</div>';
  }

  function renderReportHtml(view, opts) {
    var o = opts || {};
    var isStandalone = Boolean(o.standalone);
    var isDark = state.resolvedTheme === 'dark';
    var hm = view.headerMetrics;
    var pm = view.prevMetrics;
    var m = view.metrics;
    var nowStr = fmtDateTimeNow(o.emittedAt || new Date());

    var rangeText = state.dateFrom && state.dateTo
      ? (state.dateFrom === state.dateTo
        ? fmtDateBr(state.dateFrom) + ' (1 dia)'
        : fmtDateBr(state.dateFrom) + ' a ' + fmtDateBr(state.dateTo) + ' (' + view.spanDays + ' dias)')
      : 'Sem período definido';

    var frentesSummary = state.frente === 'ALL'
      ? (view.matrix.rows.length ? view.matrix.rows.length + ' frentes ativas' : 'Todas as frentes')
      : formatFrente(state.frente);
    var turnoSummary = state.turno === 'ALL' ? 'Turnos A, B e C' : turnoLabel(state.turno);
    var ctrlSummary = view.controladores.items.length ? (' · ' + view.controladores.items.length + ' controladores') : '';
    var subtitle = 'Período ' + rangeText + ' · ' + frentesSummary + ' · ' + turnoSummary + ctrlSummary;

    var scoreDeltaHtml = pm
      ? (function () {
          var ds = hm.score - pm.score;
          var arrow = ds > 0 ? '▲ +' : (ds < 0 ? '▼ ' : '• ');
          return arrow + ds + ' pts ' + esc(view.prevLabel);
        })()
      : 'Índice composto de 4 pilares';

    var sourceTagCls = state.sourceKind === 'demo' ? 'bp360-gov-tag--demo' : 'bp360-gov-tag--gold';
    var sourceShort = state.sourceKind === 'demo' ? 'MODO DEMONSTRAÇÃO' : state.sourceLabel;

    // Context filter chips
    var chips = [];
    chips.push('<span class="bp360-chip"><strong>Período:</strong> ' + esc(rangeText) + '</span>');
    var hasCustomFilters = false;
    if (state.frente !== 'ALL') {
      hasCustomFilters = true;
      chips.push('<span class="bp360-chip bp360-chip--active">Frente: ' + esc(formatFrente(state.frente)) + (isStandalone ? '' : ' <button type="button" data-clear-filter="frente" aria-label="Remover filtro frente">×</button>') + '</span>');
    }
    if (state.turno !== 'ALL') {
      hasCustomFilters = true;
      chips.push('<span class="bp360-chip bp360-chip--active">Turno ' + esc(state.turno) + (isStandalone ? '' : ' <button type="button" data-clear-filter="turno" aria-label="Remover filtro turno">×</button>') + '</span>');
    }
    if (state.turma !== 'ALL') {
      hasCustomFilters = true;
      chips.push('<span class="bp360-chip bp360-chip--active">Turma ' + esc(state.turma) + ' (6×2)' + (isStandalone ? '' : ' <button type="button" data-clear-filter="turma" aria-label="Remover filtro turma">×</button>') + '</span>');
    }
    if (state.impacto !== 'ALL') {
      hasCustomFilters = true;
      var impName = state.impacto === 'CRIT_OR_IMP' ? 'Críticos + Impactantes' : (state.impacto === 'CRITICO' ? 'Crítico' : (state.impacto === 'IMPACTANTE' ? 'Impactante' : 'Não Impactante'));
      chips.push('<span class="bp360-chip bp360-chip--active">Impacto: ' + impName + (isStandalone ? '' : ' <button type="button" data-clear-filter="impacto" aria-label="Remover filtro impacto">×</button>') + '</span>');
    }
    if (state.canal !== 'ALL') {
      hasCustomFilters = true;
      chips.push('<span class="bp360-chip bp360-chip--active">Canal: ' + esc(canalDisplay(state.canal)) + (isStandalone ? '' : ' <button type="button" data-clear-filter="canal" aria-label="Remover filtro canal">×</button>') + '</span>');
    }
    if (state.controlador !== 'ALL') {
      hasCustomFilters = true;
      var ctrlObj = view.optControladores.find(function (x) { return x.key === state.controlador; });
      chips.push('<span class="bp360-chip bp360-chip--active">Controlador: ' + esc(ctrlObj ? ctrlObj.name : state.controlador) + (isStandalone ? '' : ' <button type="button" data-clear-filter="controlador" aria-label="Remover filtro controlador">×</button>') + '</span>');
    }
    if (state.search) {
      hasCustomFilters = true;
      chips.push('<span class="bp360-chip bp360-chip--active">Busca: “' + esc(state.search) + '”' + (isStandalone ? '' : ' <button type="button" data-clear-filter="search" aria-label="Limpar busca">×</button>') + '</span>');
    }
    if (state.quickKpi !== 'NONE') {
      hasCustomFilters = true;
      var qNames = { CRIT: 'Críticos & Impactantes', NOSUCCESS: 'Sem Sucesso', ERROR: 'Com Erro Operacional', REPEAT: 'Frotas Reincidentes', PENDING: 'Pendências s/ Justificativa' };
      chips.push('<span class="bp360-chip bp360-chip--active">KPI: ' + esc(qNames[state.quickKpi] || state.quickKpi) + (isStandalone ? '' : ' <button type="button" data-clear-filter="quickKpi" aria-label="Limpar filtro KPI">×</button>') + '</span>');
    }
    if (hasCustomFilters && !isStandalone) {
      chips.push('<button type="button" class="bp360-clear-link" data-action="clear-all">Limpar filtros</button>');
    }

    var intDot = view.integrity.score >= 88 ? 'ok' : (view.integrity.score >= 72 ? 'warn' : 'crit');

    // Sparkline arrays
    var spTotal = view.dailyHeader.map(function (d) { return d.total; });
    var spCrit = view.dailyHeader.map(function (d) { return d.crit; });
    var spSucc = view.dailyHeader.map(function (d) { return d.succDenom ? pct(d.succSim, d.succDenom) : 0; });
    var spErr = view.dailyHeader.map(function (d) { return d.err; });
    var spPend = view.dailyHeader.map(function (d) { return d.pend; });

    var dVolPct = pm && pm.total ? ((hm.total - pm.total) / pm.total) * 100 : null;
    var dCritPp = pm ? (hm.critPct - pm.critPct) : null;
    var dSuccPp = pm && pm.succDenom ? (hm.succPct - pm.succPct) : null;
    var dErrPp = pm ? (hm.errPct - pm.errPct) : null;
    var dRepPp = pm ? (hm.repeatFleetPct - pm.repeatFleetPct) : null;
    var dPendPp = pm ? (hm.pendingPct - pm.pendingPct) : null;

    var topFleetObj = view.frotas[0];

    var html = '';
    html += '<div class="bp360-shell">';

    // Running compact print header
    html += '<div class="bp360-print-running">' +
      '<span><strong>BRANCO PERES AGRO</strong> · Chamados Críticos Flow (' + REPORT_VERSION + ')</span>' +
      '<span>' + esc(rangeText) + ' · ' + esc(view.auditHash) + ' · Emitido ' + esc(nowStr) + '</span>' +
      '</div>';

    // Notice banner for demo or empty state
    if (!isStandalone && state.sourceKind === 'demo') {
      html += '<div class="bp360-notice bp360-no-print" role="status">' +
        '<span><strong>Modo Demonstração ativo:</strong> exibindo 186 chamados sintéticos com os códigos oficiais SGPA para visualização. Os dados reais do Supabase substituem este modo assim que disponíveis.</span>' +
        '<div class="bp360-notice-actions">' +
        '<button type="button" class="bp360-btn bp360-btn--xs" data-action="refresh">Tentar base real</button>' +
        '<button type="button" class="bp360-btn bp360-btn--xs" data-action="import">Importar CSV/JSON</button>' +
        '</div></div>';
    }

    /* ==================== PREMIUM HEADER (BRANCO PERES AGRIBUSINESS — CLEAN CHEVRON) ==================== */
    html += '<header class="bp360-header" role="banner">';
    html += '<div class="bp360-header-topwrap">';
    html += '<div class="bp360-tricolor" aria-hidden="true"></div>';
    html += '<div class="bp360-banner-frame"><div class="bp360-banner">' +
      '<div class="bp360-banner-brand">' + renderLogoHtml(o.logoDataUrl) + '</div>' +
      '<div class="bp360-vdiv" aria-hidden="true"></div>' +
      '<div class="bp360-banner-center">' +
      '<p class="bp360-eyebrow">FLOW BRANCO PERES · TORRE DE CONTROLE · ' + esc(sourceShort.toUpperCase()) + '</p>' +
      '<h1 class="bp360-h1">CHAMADOS CRÍTICOS FLOW</h1>' +
      '<p class="bp360-subtitle">' + esc(subtitle) + ' · Emissão ' + esc(nowStr) + ' · ' + esc(view.auditHash) + '</p>' +
      '</div>' +
      '<div class="bp360-banner-right">' +
      '<div class="bp360-chevron-gold" aria-hidden="true"></div>' +
      '<div class="bp360-banner-wing" title="Health Score ponderado: ' + hm.score + '/100 (' + esc(hm.tier.label) + ') · ' + esc(scoreDeltaHtml) + '">' +
      '<div class="bp360-wing-pill"><span class="bp360-wing-dot bp360-wing-dot--' + hm.tier.cls + '"></span>' +
      fmtInt(hm.total) + ' CHAMADOS · SCORE ' + hm.score + '</div>' +
      '<div class="bp360-wing-brand">BRANCO PERES</div>' +
      '<div class="bp360-wing-meta">' + esc(hm.total ? hm.tier.label.toUpperCase() : 'SEM BASE') + ' · ' + esc(scoreDeltaHtml) + '</div>' +
      '</div></div>' +
      '</div></div>'; // .bp360-banner + .bp360-banner-frame
    html += '</div>'; // .bp360-header-topwrap

    // Context & Integrity bar
    html += '<div class="bp360-contextbar">' +
      '<div class="bp360-chips">' + chips.join('') + '</div>' +
      '<div class="bp360-context-right">' +
      '<span class="bp360-count-badge">' + fmtInt(view.activeRows.length) + ' de ' + fmtInt(view.allCount) + ' chamados</span>' +
      '<button type="button" class="bp360-integrity-btn" data-action="open-integrity" title="Ver completude dos 10 campos auditados">' +
      '<span class="bp360-dot bp360-dot--' + intDot + '"></span>' +
      'Integridade ' + view.integrity.score + '%' +
      '</button>' +
      '</div></div>';

    // Action Toolbar (hidden on print) — 2 crisp balanced rows
    if (!isStandalone) {
      html += '<div class="bp360-toolbar bp360-no-print" role="region" aria-label="Filtros e ações do boletim">';
      html += '<div class="bp360-toolbar-row">' +
        '<div class="bp360-toolbar-group">' +
        '<div class="bp360-seg" role="group" aria-label="Período rápido">' +
        [
          ['today', 'Hoje'],
          ['7d', '7 dias'],
          ['15d', '15 dias'],
          ['month', 'Mês'],
          ['all', 'Safra']
        ].map(function (p) {
          return '<button type="button" class="bp360-seg-btn" data-period="' + p[0] + '" aria-pressed="' + (state.period === p[0]) + '">' + p[1] + '</button>';
        }).join('') +
        '</div>' +
        '<input type="date" class="bp360-input bp360-input--date" id="bp360-date-from" value="' + esc(state.dateFrom) + '" aria-label="Data inicial" />' +
        '<span style="font-size:11px;color:var(--bp-ink-muted)">até</span>' +
        '<input type="date" class="bp360-input bp360-input--date" id="bp360-date-to" value="' + esc(state.dateTo) + '" aria-label="Data final" />' +
        '</div>' +
        '<div class="bp360-toolbar-group">' +
        '<button type="button" class="bp360-btn" data-action="refresh" title="Recarregar base sincronizada">' + iconSvg('refresh') + 'Atualizar</button>' +
        '<button type="button" class="bp360-btn" data-action="import" title="Importar backup CSV ou JSON">' + iconSvg('upload') + 'Importar</button>' +
        '<button type="button" class="bp360-btn" id="bp360-theme-toggle-btn" data-action="toggle-theme" title="Alternar tema Claro / Escuro">' + iconSvg(isDark ? 'sun' : 'moon') + (isDark ? 'Claro' : 'Escuro') + '</button>' +
        '<div class="bp360-dropdown">' +
        '<button type="button" class="bp360-btn bp360-btn--primary" data-action="toggle-export" aria-expanded="' + state.exportMenuOpen + '" aria-haspopup="menu">' + iconSvg('download') + 'Exportar ▾</button>' +
        '<div class="bp360-dropdown-menu" role="menu"' + (state.exportMenuOpen ? '' : ' hidden') + '>' +
        '<div class="bp360-dropdown-label">Entrega Executiva</div>' +
        '<button type="button" class="bp360-dropdown-item" data-export="html"><span>HTML Standalone Premium</span><small>.html</small></button>' +
        '<button type="button" class="bp360-dropdown-item" data-export="print-a4"><span>PDF A4 · Retrato (Padrão)</span><small>210×297</small></button>' +
        '<button type="button" class="bp360-dropdown-item" data-export="print-a4-landscape"><span>PDF A4 · Paisagem (Largo)</span><small>297×210</small></button>' +
        '<button type="button" class="bp360-dropdown-item" data-export="whatsapp"><span>Copiar Resumo WhatsApp</span><small>Texto</small></button>' +
        '<div class="bp360-dropdown-sep"></div>' +
        '<div class="bp360-dropdown-label">PDF Bobina Contínua</div>' +
        '<button type="button" class="bp360-dropdown-item" data-export="bobina-210"><span>Bobina Desktop</span><small>210mm</small></button>' +
        '<button type="button" class="bp360-dropdown-item" data-export="bobina-108"><span>Bobina Celular</span><small>108mm</small></button>' +
        '<button type="button" class="bp360-dropdown-item" data-export="bobina-80"><span>Bobina Térmica</span><small>80mm</small></button>' +
        '<button type="button" class="bp360-dropdown-item" data-export="bobina-58"><span>Bobina Compacta</span><small>58mm</small></button>' +
        '<div class="bp360-dropdown-sep"></div>' +
        '<div class="bp360-dropdown-label">Dados Tabulares</div>' +
        '<button type="button" class="bp360-dropdown-item" data-export="csv"><span>Exportar CSV (Excel PT-BR)</span><small>.csv</small></button>' +
        '</div></div>' +
        '</div></div>';

      html += '<div class="bp360-toolbar-row bp360-toolbar-row--filters">' +
        '<select class="bp360-select" id="bp360-filter-controlador" aria-label="Filtrar por controlador">' +
        '<option value="ALL">Todos controladores</option>' +
        view.optControladores.map(function (ct) {
          return '<option value="' + esc(ct.key) + '"' + (state.controlador === ct.key ? ' selected' : '') + '>' + esc(ct.name) + '</option>';
        }).join('') +
        '</select>' +
        '<select class="bp360-select" id="bp360-filter-frente" aria-label="Filtrar por frente">' +
        '<option value="ALL">Todas frentes</option>' +
        view.optFrentes.map(function (f) {
          return '<option value="' + esc(f) + '"' + (state.frente === f ? ' selected' : '') + '>' + esc(formatFrente(f)) + '</option>';
        }).join('') +
        '</select>' +
        '<select class="bp360-select" id="bp360-filter-turno" aria-label="Filtrar por turno">' +
        '<option value="ALL">Todos turnos</option>' +
        '<option value="A"' + (state.turno === 'A' ? ' selected' : '') + '>Turno A (07–15h)</option>' +
        '<option value="B"' + (state.turno === 'B' ? ' selected' : '') + '>Turno B (15–23h)</option>' +
        '<option value="C"' + (state.turno === 'C' ? ' selected' : '') + '>Turno C (23–07h)</option>' +
        '</select>' +
        '<select class="bp360-select" id="bp360-filter-impacto" aria-label="Filtrar por impacto">' +
        '<option value="ALL">Todos impactos</option>' +
        '<option value="CRIT_OR_IMP"' + (state.impacto === 'CRIT_OR_IMP' ? ' selected' : '') + '>Crítico + Impactante</option>' +
        '<option value="CRITICO"' + (state.impacto === 'CRITICO' ? ' selected' : '') + '>Somente Crítico</option>' +
        '<option value="IMPACTANTE"' + (state.impacto === 'IMPACTANTE' ? ' selected' : '') + '>Somente Impactante</option>' +
        '<option value="NAO"' + (state.impacto === 'NAO' ? ' selected' : '') + '>Não Impactante</option>' +
        '</select>' +
        '<select class="bp360-select" id="bp360-filter-canal" aria-label="Filtrar por canal">' +
        '<option value="ALL">Todos canais</option>' +
        view.optCanais.map(function (c) {
          return '<option value="' + esc(c) + '"' + (state.canal === c ? ' selected' : '') + '>' + esc(canalDisplay(c)) + '</option>';
        }).join('') +
        '</select>' +
        '<input type="search" class="bp360-input bp360-input--search" id="bp360-search" value="' + esc(state.search) + '" placeholder="Buscar frota, operador, controlador, líder, código..." aria-label="Buscar chamados" />' +
        '</div></div>';
    } else {
      html += '<div class="bp360-toolbar bp360-no-print"><div class="bp360-toolbar-row">' +
        '<div class="bp360-toolbar-group"><span style="font-size:12px;color:var(--bp-ink-muted)"><strong>Snapshot offline autocontido</strong> · Clique em controladores, operadores, equipamentos ou códigos para abrir o Raio-X.</span></div>' +
        '<div class="bp360-toolbar-group">' +
        '<button type="button" class="bp360-btn" onclick="window.__bp360ToggleTheme && window.__bp360ToggleTheme()">Alternar Tema</button>' +
        '<button type="button" class="bp360-btn bp360-btn--primary" onclick="window.print()">Imprimir / Salvar PDF</button>' +
        '</div></div></div>';
    }

    html += '</header>';

    // Executive KPI Visual Strip (6 independent Power BI cross-filter cards)
    var kpiCards = [
      {
        key: 'NONE',
        label: 'Total de chamados',
        val: fmtInt(hm.total),
        valCls: '',
        sev: 'neutral',
        delta: renderDeltaBadge(dVolPct, '%', true),
        sub: fmtDec(hm.avgPerDay) + '/dia · ' + fmtInt(hm.fleetsCount) + ' frotas',
        spark: renderSparklineSvg(spTotal, isDark ? '#34d399' : '#0f5233'),
        barPct: 100,
        barColor: isDark ? '#2ea06a' : '#0f5233'
      },
      {
        key: 'CRIT',
        label: 'Críticos & impact.',
        val: fmtInt(hm.crit),
        valCls: hm.critPct > 45 ? 'bp360-kpi-val--crit' : (hm.critPct > 25 ? 'bp360-kpi-val--warn' : ''),
        sev: hm.critPct > 45 ? 'crit' : (hm.critPct > 25 ? 'warn' : 'ok'),
        delta: renderDeltaBadge(dCritPp, 'pp', true),
        sub: fmtDec(hm.critPct) + '% · Meta < 25%',
        spark: renderSparklineSvg(spCrit, isDark ? '#f87171' : '#c81e1e'),
        barPct: clamp(0, 100, hm.critPct),
        barColor: hm.critPct > 45 ? '#c81e1e' : '#c27803'
      },
      {
        key: 'NOSUCCESS',
        label: 'Taxa de sucesso',
        val: hm.succDenom ? fmtDec(hm.succPct) + '%' : '—',
        valCls: hm.succDenom ? (hm.succPct >= 85 ? 'bp360-kpi-val--ok' : (hm.succPct >= 72 ? 'bp360-kpi-val--warn' : 'bp360-kpi-val--crit')) : '',
        sev: hm.succDenom ? (hm.succPct >= 85 ? 'ok' : (hm.succPct >= 72 ? 'warn' : 'crit')) : 'neutral',
        delta: renderDeltaBadge(dSuccPp, 'pp', false),
        sub: fmtInt(hm.succSim) + ' SIM · ' + fmtInt(hm.succNao) + ' NÃO · ≥85%',
        spark: renderSparklineSvg(spSucc, isDark ? '#34d399' : '#0f5233'),
        barPct: clamp(0, 100, hm.succPct),
        barColor: hm.succPct >= 85 ? '#0f5233' : '#c27803'
      },
      {
        key: 'ERROR',
        label: 'Erro operacional',
        val: fmtInt(hm.errors),
        valCls: hm.errPct > 45 ? 'bp360-kpi-val--warn' : '',
        sev: hm.errPct > 45 ? 'warn' : 'neutral',
        delta: renderDeltaBadge(dErrPp, 'pp', true),
        sub: fmtDec(hm.errPct) + '% do recorte',
        spark: renderSparklineSvg(spErr, isDark ? '#f59e0b' : '#c27803'),
        barPct: clamp(0, 100, hm.errPct),
        barColor: '#c27803'
      },
      {
        key: 'REPEAT',
        label: 'Frotas reincidentes',
        val: fmtInt(hm.repeatFleetsCount),
        valCls: hm.repeatFleetPct > 45 ? 'bp360-kpi-val--warn' : '',
        sev: hm.repeatFleetPct > 45 ? 'warn' : 'neutral',
        delta: renderDeltaBadge(dRepPp, 'pp', true),
        sub: fmtInt(hm.repeatTickets) + ' cham.' + (topFleetObj ? ' · Top ' + topFleetObj.frota : ''),
        spark: '',
        barPct: clamp(0, 100, hm.repeatFleetPct),
        barColor: isDark ? '#64748b' : '#475569'
      },
      {
        key: 'PENDING',
        label: 'Sem justificativa',
        val: fmtInt(hm.pendingJust),
        valCls: hm.pendingJust > 0 ? (hm.pendingPct > 20 ? 'bp360-kpi-val--crit' : 'bp360-kpi-val--warn') : 'bp360-kpi-val--ok',
        sev: hm.pendingJust > 0 ? (hm.pendingPct > 20 ? 'crit' : 'warn') : 'ok',
        delta: renderDeltaBadge(dPendPp, 'pp', true),
        sub: fmtDec(hm.pendingPct) + '% pendentes',
        spark: renderSparklineSvg(spPend, isDark ? '#f87171' : '#c27803'),
        barPct: clamp(0, 100, hm.pendingPct),
        barColor: hm.pendingJust > 0 ? '#c81e1e' : '#0f5233'
      }
    ];

    html += '<div class="bp360-kpirail" role="region" aria-label="Indicadores executivos">';
    kpiCards.forEach(function (k) {
      var active = (k.key !== 'NONE' && state.quickKpi === k.key);
      html += '<button type="button" class="bp360-kpi" data-kpi="' + k.key + '" data-sev="' + k.sev + '" data-active="' + active + '" title="' + (k.key === 'NONE' ? 'Exibir todos do período' : 'Clique para filtrar o boletim por este indicador') + '">' +
        '<div class="bp360-kpi-top"><span class="bp360-kpi-label">' + k.label + '</span></div>' +
        '<div class="bp360-kpi-valrow"><span class="bp360-kpi-val ' + k.valCls + '">' + k.val + '</span>' + k.spark + '</div>' +
        '<div class="bp360-kpi-meta">' + k.delta + '<span class="bp360-kpi-sub">' + esc(k.sub) + '</span></div>' +
        '<div class="bp360-kpi-bar"><span style="width:' + k.barPct.toFixed(0) + '%;background:' + k.barColor + '"></span></div>' +
        '</button>';
    });
    html += '</div>'; // .bp360-kpirail

    /* ==================== EMPTY STATE (NO DATA AT ALL) ==================== */
    if (view.allCount === 0 && !isStandalone) {
      html += '<section class="bp360-panel"><div class="bp360-empty">' +
        '<h3>Aguardando sincronização da base de chamados</h3>' +
        '<p>Este módulo lê automaticamente os chamados carregados pelo aplicativo (Supabase / IndexedDB / Cache local). Se estiver offline ou testando localmente, você pode importar um arquivo <strong>CSV/JSON</strong> ou abrir a <strong>base de demonstração</strong>.</p>' +
        '<div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:6px;">' +
        '<button type="button" class="bp360-btn bp360-btn--primary" data-action="load-demo">Carregar base de demonstração (186 chamados)</button>' +
        '<button type="button" class="bp360-btn" data-action="import">Importar CSV ou JSON</button>' +
        '<button type="button" class="bp360-btn" data-action="refresh">Verificar cache novamente</button>' +
        '</div></div></section>';
      html += '</div>';
      return html;
    }

    /* ==================== NAVEGAÇÃO RÁPIDA EXECUTIVA (TELA & HTML) ==================== */
    html += '<nav class="bp360-jumpnav bp360-no-print" aria-label="Navegação por seção">' +
      '<span class="bp360-jumpnav-label">Visões</span>' +
      '<a href="#bp360-sec-1" class="is-active" data-sec="bp360-sec-1"><span>01</span> Saúde &amp; Síntese</a>' +
      '<a href="#bp360-sec-2" data-sec="bp360-sec-2"><span>02</span> Controladores</a>' +
      '<a href="#bp360-sec-3" data-sec="bp360-sec-3"><span>03</span> Reincidência</a>' +
      '<a href="#bp360-sec-4" data-sec="bp360-sec-4"><span>04</span> Pareto &amp; Ritmo</a>' +
      '<a href="#bp360-sec-5" data-sec="bp360-sec-5"><span>05</span> Matriz &amp; Canais</a>' +
      '<a href="#bp360-sec-6" data-sec="bp360-sec-6"><span>06</span> Plano de Ação</a>' +
      '<a href="#bp360-sec-7" data-sec="bp360-sec-7"><span>07</span> Base Auditada</a>' +
      '</nav>';

    /* ==================== 01. RADAR DE SAÚDE OPERACIONAL & SÍNTESE EXECUTIVA ==================== */
    var naoImpCount = Math.max(0, m.total - m.crit);
    html += '<section id="bp360-sec-1" class="bp360-panel bp360-radar-panel" aria-label="Radar de saúde operacional">' +
      '<div class="bp360-panel-head">' +
      '<div class="bp360-panel-head-left">' +
      '<span class="bp360-sec-num">01</span>' +
      '<div>' +
      '<p class="bp360-panel-kicker">Governança Executiva · Painel de Controle</p>' +
      '<h2 class="bp360-panel-title">Radar de Saúde Operacional &amp; Composição de Impacto</h2>' +
      '<p class="bp360-panel-desc">Índice ponderado (0–100) pelos 4 pilares operacionais e distribuição de severidade do recorte</p>' +
      '</div></div>' +
      '<span class="bp360-pill bp360-pill--' + (hm.tier.cls === 'ok' ? 'ok' : hm.tier.cls === 'crit' ? 'crit' : 'warn') + '">Score ' + hm.score + '/100 · ' + esc(hm.tier.label) + '</span>' +
      '</div>' +
      '<div class="bp360-radar-grid">' +
      // Col 1: Health Gauge SVG
      '<div class="bp360-radar-col bp360-radar-col--gauge">' +
      '<div class="bp360-radar-col-title">Health Score ponderado</div>' +
      renderHealthGaugeSvg(hm.score, hm.tier.label, hm.tier.cls, isDark) +
      '<div class="bp360-radar-footnote">' + esc(scoreDeltaHtml) + ' · Integridade ' + view.integrity.score + '%</div>' +
      '</div>' +
      // Col 2: 4 Weighted Pillars
      '<div class="bp360-radar-col bp360-radar-col--pillars">' +
      '<div class="bp360-radar-col-title">Pilares de desempenho (peso · meta 85)</div>' +
      '<div class="bp360-pillars-list">' +
      (hm.factors || []).map(function (fac) {
        var pCls = fac.val >= 85 ? 'ok' : (fac.val >= 65 ? 'gold' : 'crit');
        return '<div class="bp360-pillar-row">' +
          '<div class="bp360-pillar-top">' +
          '<span class="bp360-pillar-name">' + esc(fac.label) + ' <small>(' + esc(fac.weight) + ')</small></span>' +
          '<strong class="bp360-mono bp360-pillar-val bp360-pillar-val--' + pCls + '">' + fac.val + ' pts</strong>' +
          '</div>' +
          '<div class="bp360-pillar-track"><div class="bp360-pillar-fill bp360-pillar-fill--' + pCls + '" style="width:' + clamp(3, 100, fac.val) + '%"></div><span class="bp360-pillar-target" title="Meta 85 pts"></span></div>' +
          '</div>';
      }).join('') +
      '</div></div>' +
      // Col 3: Impact Composition Donut SVG
      '<div class="bp360-radar-col bp360-radar-col--donut">' +
      '<div class="bp360-radar-col-title">Composição de severidade</div>' +
      renderImpactDonutSvg(m.critOnly, m.impOnly, naoImpCount, m.total, isDark) +
      '</div>' +
      '</div></section>';

    html += '<section class="bp360-briefing" aria-label="Síntese executiva automática">' +
      '<div class="bp360-brief-col">' +
      '<p class="bp360-panel-kicker">Leitura de Diretoria</p>' +
      '<h2 class="bp360-panel-title">Diagnóstico automático do período</h2>' +
      '<ol class="bp360-brief-list">' +
      view.narrative.findings.map(function (txt, idx) {
        return '<li><span class="bp360-brief-num">' + (idx + 1) + '</span><span>' + txt + '</span></li>';
      }).join('') +
      '</ol></div>' +
      '<div class="bp360-brief-col">' +
      '<p class="bp360-panel-kicker">Decisão &amp; Foco</p>' +
      '<h2 class="bp360-panel-title">Prioridades recomendadas (24–72h)</h2>' +
      '<ol class="bp360-brief-list">' +
      view.narrative.actions.map(function (txt, idx) {
        return '<li><span class="bp360-brief-num bp360-brief-num--gold">' + (idx + 1) + '</span><span>' + txt + '</span></li>';
      }).join('') +
      '</ol></div>' +
      '</section>';

    /* ==================== 02. CHAMADOS POR CONTROLADOR (TORRE DE CONTROLE / FLOW) ==================== */
    var ctrlList = view.controladores.items;
    var maxCtrlVol = view.controladores.maxTotal || 1;
    html += '<section id="bp360-sec-2" class="bp360-panel bp360-panel--allow-break" aria-label="Chamados por Controlador">' +
      '<div class="bp360-panel-head">' +
      '<div class="bp360-panel-head-left">' +
      '<span class="bp360-sec-num">02</span>' +
      '<div>' +
      '<p class="bp360-panel-kicker">Torre de Controle · Flow</p>' +
      '<h2 class="bp360-panel-title">Chamados por Controlador</h2>' +
      '<p class="bp360-panel-desc">Volume, criticidade, taxa de sucesso e principal ocorrência por controlador<span class="bp360-no-print"> · Clique para abrir o Raio-X ou filtrar</span></p>' +
      '</div></div>' +
      '<span class="bp360-pill bp360-pill--neutral">' + ctrlList.length + ' controlador(es) ativo(s)</span>' +
      '</div>' +
      '<div class="bp360-panel-body bp360-panel-body--flush"><div class="bp360-table-scroll">' +
      '<table class="bp360-table bp360-table--ctrl"><thead><tr>' +
      '<th class="is-center">#</th>' +
      '<th>Controlador</th>' +
      '<th>Volume / %</th>' +
      '<th class="is-num">Críticos</th>' +
      '<th class="is-num">Sucesso</th>' +
      '<th class="is-num">S/ Just.</th>' +
      '<th>Cód. principal</th>' +
      '<th>Canal / Turno</th>' +
      '<th class="is-center bp360-no-print">Ações</th>' +
      '</tr></thead><tbody>' +
      (ctrlList.length
        ? ctrlList.map(function (c, idx) {
            var rankCls = idx < 3 ? ' bp360-rank-badge--' + (idx + 1) : '';
            var barW = clamp(6, 100, pct(c.total, maxCtrlVol));
            var sucCls = c.succPct == null ? 'neutral' : (c.succPct >= 85 ? 'ok' : c.succPct >= 72 ? 'warn' : 'crit');
            var isFiltered = state.controlador === c.key;
            return '<tr class="is-clickable" data-drill="controller" data-drill-val="' + esc(c.key) + '">' +
              '<td class="is-center"><span class="bp360-rank-badge' + rankCls + '">' + (idx + 1) + '</span></td>' +
              '<td><div class="bp360-ctrl-person">' +
              '<span class="bp360-ctrl-avatar" aria-hidden="true">' + esc(c.initials) + '</span>' +
              '<div><strong style="display:block;font-size:12.5px">' + esc(c.name) + '</strong>' +
              '<span class="bp360-reinc-sub">' + esc(c.cargo) + (c.turma ? ' · T' + esc(c.turma) : '') + ' · ' + c.frentesCount + ' fr.</span></div>' +
              '</div></td>' +
              '<td><div class="bp360-vol-meter">' +
              '<strong class="bp360-mono" style="min-width:22px">' + fmtInt(c.total) + '</strong>' +
              '<span class="bp360-vol-track"><span class="bp360-vol-fill" style="width:' + barW.toFixed(1) + '%"></span></span>' +
              '<span class="bp360-mono" style="font-size:11px;color:var(--bp-ink-muted);min-width:30px;text-align:right">' + fmtDec(c.share, 0) + '%</span>' +
              '</div></td>' +
              '<td class="is-num">' + (c.crit ? '<strong style="color:var(--bp-crit)">' + fmtInt(c.crit) + '</strong> <small style="color:var(--bp-ink-muted)">(' + fmtDec(c.critPct, 0) + '%)</small>' : '0') + '</td>' +
              '<td class="is-num"><span class="bp360-pill bp360-pill--' + sucCls + '">' + (c.succPct == null ? '—' : fmtDec(c.succPct, 0) + '%') + '</span></td>' +
              '<td class="is-num">' + (c.pendingJust ? '<span class="bp360-pill bp360-pill--warn">' + fmtInt(c.pendingJust) + '</span>' : '0') + '</td>' +
              '<td><span class="bp360-code-badge bp360-code-badge--vital">' + esc(c.topCode) + '</span> <span style="font-size:11px;color:var(--bp-ink-muted)">' + c.topCodeCount + '×</span></td>' +
              '<td>' + esc(c.topCanal) + '<span class="bp360-reinc-sub">Turno ' + esc(c.mainTurno) + '</span></td>' +
              '<td class="is-center bp360-no-print"><div class="bp360-row-actions">' +
              (isStandalone ? '' : '<button type="button" class="bp360-btn bp360-btn--xs' + (isFiltered ? ' bp360-btn--gold' : '') + '" data-filter-controller="' + esc(c.key) + '">' + (isFiltered ? 'Ativo' : 'Filtrar') + '</button>') +
              '<button type="button" class="bp360-btn bp360-btn--xs" data-drill="controller" data-drill-val="' + esc(c.key) + '">Raio-X</button>' +
              '</div></td>' +
              '</tr>';
          }).join('')
        : '<tr><td colspan="9" style="text-align:center;padding:22px;color:var(--bp-ink-muted)">Nenhum controlador identificado no recorte.</td></tr>') +
      '</tbody></table></div>' +
      (view.controladores.unassignedRows.length
        ? '<div class="bp360-hygiene-bar">' +
          '<span><strong>Higiene cadastral:</strong> ' + fmtInt(view.controladores.unassignedRows.length) + ' chamado(s) sem controlador/usuário registrado.</span>' +
          '<button type="button" class="bp360-btn bp360-btn--xs bp360-no-print" data-drill="controller-indef" data-drill-val="1">Auditar</button>' +
          '</div>'
        : '') +
      '</div></section>';

    /* ==================== 03. REINCIDÊNCIA EM FOCO: EQUIPAMENTOS & OPERADORES ==================== */
    var maxFrotaTotal = view.frotas.length ? Math.max.apply(null, view.frotas.map(function (x) { return x.total; })) : 1;
    var maxOpTotal = view.operadores.items.length ? Math.max.apply(null, view.operadores.items.map(function (x) { return x.total; })) : 1;

    html += '<div id="bp360-sec-3" class="bp360-grid-2">';

    // Equipamentos / Frotas Mais Reincidentes
    html += '<section class="bp360-panel bp360-panel--allow-break">' +
      '<div class="bp360-panel-head">' +
      '<div class="bp360-panel-head-left">' +
      '<span class="bp360-sec-num">03A</span>' +
      '<div>' +
      '<p class="bp360-panel-kicker">Reincidência de Ativos</p>' +
      '<h2 class="bp360-panel-title">Equipamentos mais reincidentes</h2>' +
      '<p class="bp360-panel-desc">≥ 2 ocorrências no mesmo código ou ≥ 3 chamados<span class="bp360-no-print"> · Clique para Raio-X</span></p>' +
      '</div></div>' +
      '<span class="bp360-pill bp360-pill--crit">' + fmtInt(m.repeatFleetsCount) + ' reinc. · ' + fmtDec(pct(m.repeatTickets, m.total), 0) + '% vol.</span>' +
      '</div>' +
      renderPodiumStrip(view.frotas, 'frota') +
      '<div class="bp360-panel-body bp360-panel-body--flush"><div class="bp360-table-scroll">' +
      '<table class="bp360-table bp360-table--compact"><thead><tr>' +
      '<th class="is-center">#</th><th>Equipamento</th><th>Cód.</th><th>Vol.</th><th class="is-num">Crít.</th><th>Nível</th>' +
      '</tr></thead><tbody>' +
      (view.frotas.length
        ? view.frotas.slice(0, 12).map(function (f, idx) {
            var rCls = idx < 3 ? ' bp360-rank-badge--' + (idx + 1) : '';
            var fw = clamp(10, 100, pct(f.total, maxFrotaTotal));
            var sevBadge = f.severity === 'alta'
              ? '<span class="bp360-pill bp360-pill--crit" title="Alta Reincidência">Alta</span>'
              : (f.isRepeat ? '<span class="bp360-pill bp360-pill--warn" title="Reincidente">Reinc.</span>' : '<span class="bp360-pill bp360-pill--neutral" title="Monitorar">Monit.</span>');
            return '<tr class="is-clickable" data-drill="frota" data-drill-val="' + esc(f.frota) + '">' +
              '<td class="is-center"><span class="bp360-rank-badge' + rCls + '">' + (idx + 1) + '</span></td>' +
              '<td class="bp360-cell-wrap"><strong class="bp360-mono" style="font-size:12px">Frota ' + esc(f.frota) + '</strong>' +
              '<span class="bp360-reinc-sub">' + esc(f.mainFrente) + (f.mainOperador ? ' · ' + esc(f.mainOperador) : '') + '</span></td>' +
              '<td style="white-space:nowrap"><span class="bp360-code-badge' + (f.topCodeCount >= 2 ? ' bp360-code-badge--vital' : '') + '">' + esc(f.topCode) + '</span> <span class="bp360-mono" style="font-size:10.5px;color:var(--bp-ink-muted)">' + f.topCodeCount + '×</span>' +
              (f.repCodes.length > 1 ? '<span class="bp360-reinc-sub">+' + (f.repCodes.length - 1) + ' cód.</span>' : '') + '</td>' +
              '<td><div class="bp360-vol-meter bp360-vol-meter--compact">' +
              '<strong class="bp360-mono">' + fmtInt(f.total) + '</strong>' +
              '<span class="bp360-vol-track"><span class="bp360-vol-fill' + (f.isRepeat ? ' bp360-vol-fill--crit' : '') + '" style="width:' + fw.toFixed(0) + '%"></span></span>' +
              '</div></td>' +
              '<td class="is-num">' + (f.crit ? '<strong style="color:var(--bp-crit)">' + fmtInt(f.crit) + '</strong>' : '0') + '</td>' +
              '<td>' + sevBadge + '</td>' +
              '</tr>';
          }).join('')
        : '<tr><td colspan="6" style="text-align:center;padding:22px;color:var(--bp-ink-muted)">Sem equipamentos no recorte.</td></tr>') +
      '</tbody></table></div></div></section>';

    // Operadores Mais Reincidentes
    html += '<section class="bp360-panel bp360-panel--allow-break">' +
      '<div class="bp360-panel-head">' +
      '<div class="bp360-panel-head-left">' +
      '<span class="bp360-sec-num">03B</span>' +
      '<div>' +
      '<p class="bp360-panel-kicker">Reincidência de Operadores · DDS</p>' +
      '<h2 class="bp360-panel-title">Operadores mais reincidentes</h2>' +
      '<p class="bp360-panel-desc">Ordenado por repetição de código e volume<span class="bp360-no-print"> · Clique para Raio-X</span></p>' +
      '</div></div>' +
      '<span class="bp360-pill bp360-pill--warn">' + fmtInt(view.operadores.repeatCount) + ' reinc. · ' + view.operadores.items.length + ' identif.</span>' +
      '</div>' +
      renderPodiumStrip(view.operadores.items, 'operador') +
      '<div class="bp360-panel-body bp360-panel-body--flush"><div class="bp360-table-scroll">' +
      '<table class="bp360-table bp360-table--compact"><thead><tr>' +
      '<th class="is-center">#</th><th>Operador</th><th>Cód.</th><th>Vol.</th><th class="is-num">Erros</th><th>Nível</th>' +
      '</tr></thead><tbody>' +
      (view.operadores.items.length
        ? view.operadores.items.slice(0, 12).map(function (op, idx) {
            var rCls = idx < 3 ? ' bp360-rank-badge--' + (idx + 1) : '';
            var ow = clamp(10, 100, pct(op.total, maxOpTotal));
            var sevBadge = op.severity === 'alta'
              ? '<span class="bp360-pill bp360-pill--crit" title="Alta Reincidência">Alta</span>'
              : (op.isRepeat ? '<span class="bp360-pill bp360-pill--warn" title="Reincidente">Reinc.</span>' : '<span class="bp360-pill bp360-pill--neutral" title="Monitorar">Monit.</span>');
            return '<tr class="is-clickable" data-drill="operador" data-drill-val="' + esc(op.key) + '">' +
              '<td class="is-center"><span class="bp360-rank-badge' + rCls + '">' + (idx + 1) + '</span></td>' +
              '<td class="bp360-cell-wrap"><strong style="font-size:11.8px">' + esc(op.name) + '</strong>' +
              '<span class="bp360-reinc-sub">' + esc(op.mainFrente) + (op.topFrotas.length ? ' · Fr. ' + esc(op.topFrotas.join(', ')) : '') + '</span></td>' +
              '<td style="white-space:nowrap"><span class="bp360-code-badge' + (op.topCodeCount >= 2 ? ' bp360-code-badge--vital' : '') + '">' + esc(op.topCode) + '</span> <span class="bp360-mono" style="font-size:10.5px;color:var(--bp-ink-muted)">' + op.topCodeCount + '×</span>' +
              (op.repCodes.length > 1 ? '<span class="bp360-reinc-sub">+' + (op.repCodes.length - 1) + ' cód.</span>' : '') + '</td>' +
              '<td><div class="bp360-vol-meter bp360-vol-meter--compact">' +
              '<strong class="bp360-mono">' + fmtInt(op.total) + '</strong>' +
              '<span class="bp360-vol-track"><span class="bp360-vol-fill' + (op.isRepeat ? ' bp360-vol-fill--gold' : '') + '" style="width:' + ow.toFixed(0) + '%"></span></span>' +
              '</div></td>' +
              '<td class="is-num">' + (op.errors ? '<strong style="color:var(--bp-warn)">' + fmtInt(op.errors) + '</strong>' : '0') + '</td>' +
              '<td>' + sevBadge + '</td>' +
              '</tr>';
          }).join('')
        : '<tr><td colspan="6" style="text-align:center;padding:22px;color:var(--bp-ink-muted)">Sem operadores identificados no recorte.</td></tr>') +
      '</tbody></table></div>' +
      (view.operadores.undefinedRows.length
        ? '<div class="bp360-hygiene-bar">' +
          '<span><strong>Higiene cadastral:</strong> ' + fmtInt(view.operadores.undefinedRows.length) + ' chamado(s) com <em>OPERADOR INDEFINIDO</em> (separados do ranking).</span>' +
          '<button type="button" class="bp360-btn bp360-btn--xs bp360-no-print" data-drill="operador-indef" data-drill-val="1">Auditar</button>' +
          '</div>'
        : '') +
      '</div></section>';

    html += '</div>'; // .bp360-grid-2

    /* ==================== 04. PARETO 80/20 + EVOLUÇÃO ==================== */
    html += '<div id="bp360-sec-4" class="bp360-grid-asym">';

    // Pareto panel
    html += '<section class="bp360-panel">' +
      '<div class="bp360-panel-head">' +
      '<div class="bp360-panel-head-left">' +
      '<span class="bp360-sec-num">04A</span>' +
      '<div>' +
      '<p class="bp360-panel-kicker">Priorização 80/20</p>' +
      '<h2 class="bp360-panel-title">Pareto de códigos e ocorrências</h2>' +
      '<p class="bp360-panel-desc">' + view.pareto.vitalCount + ' código(s) vitais concentram até 80% do volume<span class="bp360-no-print"> · Clique para Raio-X</span></p>' +
      '</div></div>' +
      '<span class="bp360-pill bp360-pill--neutral">' + view.pareto.items.length + ' códigos distintos</span>' +
      '</div>' +
      '<div class="bp360-panel-body">' +
      '<div class="bp360-chart-wrap">' + renderParetoSvg(view.pareto, isDark) + '</div>' +
      '<div class="bp360-chart-legend">' +
      '<span class="bp360-legend-item"><span class="bp360-legend-swatch bp360-legend-swatch--box" style="background:' + (isDark ? '#2ea06a' : '#0f5233') + '"></span>Vitais (até 80%)</span>' +
      '<span class="bp360-legend-item"><span class="bp360-legend-swatch bp360-legend-swatch--box" style="background:' + (isDark ? '#324150' : '#bcc6d0') + '"></span>Demais códigos</span>' +
      '<span class="bp360-legend-item"><span class="bp360-legend-swatch" style="background:' + (isDark ? '#e6b84c' : '#b47818') + '"></span>% Acumulado</span>' +
      '<span class="bp360-legend-item"><span class="bp360-legend-swatch bp360-legend-swatch--box" style="background:' + (isDark ? '#f87171' : '#c81e1e') + ';width:4px;"></span>Parcela crítica</span>' +
      '</div>' +
      (view.pareto.items.length
        ? '<div class="bp360-pareto-list">' +
          view.pareto.items.slice(0, 8).map(function (it) {
            return '<button type="button" class="bp360-pareto-row" data-drill="code" data-drill-val="' + esc(it.code) + '">' +
              '<span class="bp360-code-badge' + (it.isVital ? ' bp360-code-badge--vital' : '') + '">' + esc(it.code) + '</span>' +
              '<span class="bp360-pareto-desc" title="' + esc(it.descricao) + '">' + esc(it.descricao) + '</span>' +
              '<span class="bp360-pareto-stat">' + fmtInt(it.count) + ' · ' + fmtDec(it.share, 0) + '%</span>' +
              '</button>';
          }).join('') +
          '</div>'
        : '') +
      '</div></section>';

    // Trend / Hourly panel
    var isHourly = state.trendMode === 'hourly';
    html += '<section class="bp360-panel">' +
      '<div class="bp360-panel-head">' +
      '<div class="bp360-panel-head-left">' +
      '<span class="bp360-sec-num">04B</span>' +
      '<div>' +
      '<p class="bp360-panel-kicker">Ritmo Operacional</p>' +
      '<h2 class="bp360-panel-title">' + (isHourly ? 'Perfil horário (00h–23h)' : 'Evolução diária de chamados') + '</h2>' +
      '<p class="bp360-panel-desc">' + (isHourly ? 'Faixas âmbar marcam trocas de turno (07h, 15h e 23h)' : 'Volume total versus chamados críticos e impactantes') + '</p>' +
      '</div></div>' +
      (isStandalone ? '' :
        '<div class="bp360-seg bp360-no-print">' +
        '<button type="button" class="bp360-seg-btn" data-trend="daily" aria-pressed="' + (!isHourly) + '">Por Data</button>' +
        '<button type="button" class="bp360-seg-btn" data-trend="hourly" aria-pressed="' + isHourly + '">Por Hora</button>' +
        '</div>') +
      '</div>' +
      '<div class="bp360-panel-body">' +
      '<div class="bp360-chart-wrap">' + (isHourly ? renderHourlySvg(view.hourly, isDark) : renderDailyTrendSvg(view.daily, isDark)) + '</div>' +
      '<div class="bp360-chart-legend">' +
      (isHourly
        ? '<span class="bp360-legend-item"><span class="bp360-legend-swatch bp360-legend-swatch--box" style="background:' + (isDark ? '#2ea06a' : '#0f5233') + '"></span>Hora regular</span>' +
          '<span class="bp360-legend-item"><span class="bp360-legend-swatch bp360-legend-swatch--box" style="background:#b47818"></span>Virada de turno (07h / 15h / 23h)</span>'
        : '<span class="bp360-legend-item"><span class="bp360-legend-swatch" style="background:' + (isDark ? '#34d399' : '#0f5233') + '"></span>Total diário</span>' +
          '<span class="bp360-legend-item"><span class="bp360-legend-swatch" style="background:' + (isDark ? '#f87171' : '#c81e1e') + '"></span>Críticos &amp; Impactantes</span>') +
      '</div>' +
      '<div class="bp360-shift-grid">' +
      renderMiniShiftStat('Turno A · 07–15h', view.matrix.totals.A, m.total) +
      renderMiniShiftStat('Turno B · 15–23h', view.matrix.totals.B, m.total) +
      renderMiniShiftStat('Turno C · 23–07h', view.matrix.totals.C, m.total) +
      '</div>' +
      '</div></section>';

    html += '</div>'; // .bp360-grid-asym

    /* ==================== 05. HEATMAP FRENTE × TURNO + CANAIS / ESCALA 6×2 ==================== */
    html += '<div id="bp360-sec-5" class="bp360-grid-2">';

    // Heatmap
    html += '<section class="bp360-panel">' +
      '<div class="bp360-panel-head">' +
      '<div class="bp360-panel-head-left">' +
      '<span class="bp360-sec-num">05A</span>' +
      '<div>' +
      '<p class="bp360-panel-kicker">Mapa de Calor</p>' +
      '<h2 class="bp360-panel-title">Matriz Frente × Turno</h2>' +
      '<p class="bp360-panel-desc">Distribuição de chamados por frente e turno<span class="bp360-no-print"> · Clique na célula para Raio-X</span></p>' +
      '</div></div></div>' +
      '<div class="bp360-panel-body bp360-panel-body--flush"><div class="bp360-table-scroll">' +
      '<table class="bp360-table bp360-table--compact bp360-table--matrix">' +
      '<thead><tr>' +
      '<th>Frente</th>' +
      '<th class="is-center" title="Turno A (07h–15h)">T. A</th>' +
      '<th class="is-center" title="Turno B (15h–23h)">T. B</th>' +
      '<th class="is-center" title="Turno C (23h–07h)">T. C</th>' +
      '<th class="is-num">Total</th>' +
      '<th class="is-num">Crít.</th>' +
      '<th class="is-num">Suc.</th>' +
      '</tr></thead><tbody>' +
      (view.matrix.rows.length
        ? view.matrix.rows.map(function (f) {
            var cp = pct(f.crit, f.total);
            var sp = f.succDenom ? pct(f.succSim, f.succDenom) : null;
            return '<tr>' +
              '<td><strong>' + esc(f.label) + '</strong></td>' +
              ['A', 'B', 'C'].map(function (t) {
                var cnt = f[t].length;
                return '<td class="is-center"><button type="button" class="bp360-hm-cell" style="' + heatmapStyle(cnt, view.matrix.maxCell, isDark) + '"' +
                  (cnt ? ' data-drill="cell" data-drill-val="' + esc(f.key + '|' + t) + '"' : ' disabled') + '>' +
                  (cnt || '·') + '</button></td>';
              }).join('') +
              '<td class="is-num"><strong>' + fmtInt(f.total) + '</strong></td>' +
              '<td class="is-num"><span class="bp360-pill bp360-pill--' + (cp > 45 ? 'crit' : cp > 25 ? 'warn' : 'ok') + '">' + fmtDec(cp, 0) + '%</span></td>' +
              '<td class="is-num">' + (sp == null ? '—' : fmtDec(sp, 0) + '%') + '</td>' +
              '</tr>';
          }).join('')
        : '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--bp-ink-muted)">Sem registros no recorte.</td></tr>') +
      '</tbody>' +
      (view.matrix.rows.length
        ? '<tfoot><tr>' +
          '<td>Total Geral</td>' +
          '<td class="is-center">' + fmtInt(view.matrix.totals.A) + '</td>' +
          '<td class="is-center">' + fmtInt(view.matrix.totals.B) + '</td>' +
          '<td class="is-center">' + fmtInt(view.matrix.totals.C) + '</td>' +
          '<td class="is-num">' + fmtInt(view.matrix.totals.total) + '</td>' +
          '<td class="is-num">' + fmtDec(pct(view.matrix.totals.crit, view.matrix.totals.total), 0) + '%</td>' +
          '<td class="is-num">' + (view.matrix.totals.succDenom ? fmtDec(pct(view.matrix.totals.succSim, view.matrix.totals.succDenom), 0) + '%' : '—') + '</td>' +
          '</tr></tfoot>'
        : '') +
      '</table></div></div></section>';

    // Canais, Erros & Escala 6x2
    var maxCanal = view.canais.length ? view.canais[0].total : 1;
    html += '<section class="bp360-panel">' +
      '<div class="bp360-panel-head">' +
      '<div class="bp360-panel-head-left">' +
      '<span class="bp360-sec-num">05B</span>' +
      '<div>' +
      '<p class="bp360-panel-kicker">Canais · Disciplina · Escala 6×2</p>' +
      '<h2 class="bp360-panel-title">Resolutividade, erros e turmas</h2>' +
      '<p class="bp360-panel-desc">Efetividade por meio de contato e carga por turma (ciclo 24 dias)</p>' +
      '</div></div></div>' +
      '<div class="bp360-panel-body bp360-split-stack">' +

      // Canais
      '<div><p class="bp360-sublabel">Comunicação × Taxa de Sucesso</p><div class="bp360-bars">' +
      (view.canais.length
        ? view.canais.map(function (c) {
            var w = clamp(4, 100, pct(c.total, maxCanal));
            return '<div class="bp360-bar-row" data-drill="canal" data-drill-val="' + esc(c.key) + '" title="Clique para ver chamados via ' + esc(c.label) + '">' +
              '<span class="bp360-bar-name">' + esc(c.label) + '</span>' +
              '<span class="bp360-bar-track"><span class="bp360-bar-fill' + (c.succPct >= 82 ? ' bp360-bar-fill--ok' : ' bp360-bar-fill--gold') + '" style="width:' + w.toFixed(1) + '%"></span></span>' +
              '<span class="bp360-bar-val">' + fmtInt(c.total) + ' · ' + (c.succDenom ? fmtDec(c.succPct, 0) + '%' : '—') + '</span>' +
              '</div>';
          }).join('')
        : '<div style="font-size:12px;color:var(--bp-ink-muted)">Sem dados de canal.</div>') +
      '</div></div>' +

      // Stacked breakdown: Erro Operacional & Justificativa
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">' +
      renderStackedMini('Classificação de Erro', view.erros) +
      renderStackedMini('Status de Justificativa', view.justs) +
      '</div>' +

      // Turmas Escala 6x2
      '<div><p class="bp360-sublabel">Escala 6×2 · Comparativo de Turmas<span class="bp360-no-print"> (clique p/ filtrar)</span></p>' +
      '<div class="bp360-mini-grid">' +
      view.turmas.map(function (t) {
        var isSel = state.turma === t.turma;
        return '<button type="button" class="bp360-turma-tile" data-turma="' + t.turma + '" style="' + (isSel ? 'border-color:#b48228;box-shadow:inset 0 0 0 1px #b48228;' : '') + '">' +
          '<div class="bp360-turma-title">Turma ' + t.turma + '</div>' +
          '<div class="bp360-turma-val">' + fmtInt(t.total) + '</div>' +
          '<div class="bp360-turma-sub">' + fmtDec(t.perDay) + '/dia · ' + (t.succDenom ? fmtDec(t.succPct, 0) + '% suc.' : '—') + '</div>' +
          '</button>';
      }).join('') +
      '</div></div>' +

      '</div></section>';

    html += '</div>'; // .bp360-grid-2

    /* ==================== 4. PLANO DE AÇÃO POR LÍDER ==================== */
    var p1Count = view.leaders.filter(function (l) { return l.tier === 'P1'; }).length;
    var p2Count = view.leaders.filter(function (l) { return l.tier === 'P2'; }).length;
    var p3Count = view.leaders.filter(function (l) { return l.tier === 'P3'; }).length;
    var filteredLeaders = view.leaders.filter(function (l) {
      if (state.actionFilter === 'P1') return l.tier === 'P1';
      if (state.actionFilter === 'P2') return l.tier === 'P2';
      if (state.actionFilter === 'P3') return l.tier === 'P3';
      if (state.actionFilter === 'OPEN') return l.status !== 'concluido';
      return true;
    });

    html += '<section id="bp360-sec-6" class="bp360-panel bp360-panel--allow-break" aria-label="Plano de ação por líder">' +
      '<div class="bp360-panel-head">' +
      '<div class="bp360-panel-head-left">' +
      '<span class="bp360-sec-num">06</span>' +
      '<div>' +
      '<p class="bp360-panel-kicker">Governança &amp; Accountability</p>' +
      '<h2 class="bp360-panel-title">Plano de ação por líder</h2>' +
      '<p class="bp360-panel-desc">Priorização automática por criticidade, insucesso, reincidência e pendências · Status salvo localmente</p>' +
      '</div></div>' +
      (isStandalone ? '<span class="bp360-pill bp360-pill--neutral">' + p1Count + ' P1 · ' + p2Count + ' P2 · ' + p3Count + ' P3</span>' :
        '<div class="bp360-seg bp360-no-print">' +
        [
          ['ALL', 'Todos (' + view.leaders.length + ')'],
          ['P1', 'P1 (' + p1Count + ')'],
          ['P2', 'P2 (' + p2Count + ')'],
          ['P3', 'P3 (' + p3Count + ')'],
          ['OPEN', 'Em aberto']
        ].map(function (f) {
          return '<button type="button" class="bp360-seg-btn" data-action-filter="' + f[0] + '" aria-pressed="' + (state.actionFilter === f[0]) + '">' + f[1] + '</button>';
        }).join('') +
        '</div>') +
      '</div>' +
      '<div class="bp360-panel-body bp360-panel-body--flush"><div class="bp360-table-scroll">' +
      '<table class="bp360-table bp360-table--action">' +
      '<thead><tr>' +
      '<th>Prio.</th>' +
      '<th>Líder / Frente</th>' +
      '<th class="is-num">Vol.</th>' +
      '<th class="is-num">Crít.</th>' +
      '<th class="is-num">Suc.</th>' +
      '<th class="is-num" title="Sem Justificativa">S/J</th>' +
      '<th>Principal ofensor &amp; ação recomendada</th>' +
      '<th>Tratativa / SLA</th>' +
      (isStandalone ? '<th class="is-center bp360-no-print">Raio-X</th>' : '<th class="is-center bp360-no-print">Ações</th>') +
      '</tr></thead><tbody>' +
      (filteredLeaders.length
        ? filteredLeaders.map(function (l) {
            var pCls = l.tier.toLowerCase();
            var statusLabels = { pendente: 'Pendente', andamento: 'Em andamento', concluido: 'Concluído' };
            return '<tr>' +
              '<td style="white-space:nowrap"><span class="bp360-pill bp360-pill--' + pCls + '">' + l.tierLabel + '</span><div class="bp360-leader-meta" style="margin-top:3px;">SLA ' + l.sla + '</div></td>' +
              '<td><div class="bp360-leader-cell"><span class="bp360-leader-name">' + esc(l.name) + '</span>' +
              '<span class="bp360-leader-meta">' + esc(l.cargo) + (l.frentesList.length ? ' · ' + esc(l.frentesList.slice(0, 2).join(', ')) : '') + (l.turma ? ' · T' + esc(l.turma) : '') + '</span></div></td>' +
              '<td class="is-num"><strong>' + fmtInt(l.total) + '</strong></td>' +
              '<td class="is-num">' + (l.crit ? '<strong style="color:var(--bp-crit)">' + fmtInt(l.crit) + '</strong>' : '0') + '</td>' +
              '<td class="is-num">' + fmtDec(l.succPct, 0) + '%</td>' +
              '<td class="is-num">' + (l.pendingJust ? '<span class="bp360-pill bp360-pill--warn">' + fmtInt(l.pendingJust) + '</span>' : '0') + '</td>' +
              '<td><div class="bp360-action-text"><span class="bp360-code-badge bp360-code-badge--vital">Cód. ' + esc(l.topCode.code) + '</span> <strong>' + esc(l.topCode.desc) + '</strong> (' + l.topCode.count + '×)<br/>' + esc(l.recommendation) + '</div></td>' +
              '<td>' +
              (isStandalone
                ? '<span class="bp360-pill bp360-pill--' + (l.status === 'concluido' ? 'ok' : l.status === 'andamento' ? 'warn' : 'crit') + '">' + esc(statusLabels[l.status] || 'Pendente') + '</span>' +
                  (l.note ? '<div class="bp360-leader-meta" style="margin-top:4px;">' + esc(l.note) + '</div>' : '')
                : '<select class="bp360-select bp360-status-select" data-leader-status="' + esc(l.key) + '" data-status="' + esc(l.status) + '" aria-label="Status de ' + esc(l.name) + '">' +
                  '<option value="pendente"' + (l.status === 'pendente' ? ' selected' : '') + '>Pendente</option>' +
                  '<option value="andamento"' + (l.status === 'andamento' ? ' selected' : '') + '>Em andamento</option>' +
                  '<option value="concluido"' + (l.status === 'concluido' ? ' selected' : '') + '>Concluído</option>' +
                  '</select>' +
                  '<input type="text" class="bp360-input bp360-note-input" data-leader-note="' + esc(l.key) + '" value="' + esc(l.note) + '" placeholder="Nota / prazo..." aria-label="Observação para ' + esc(l.name) + '" />') +
              '</td>' +
              '<td class="is-center bp360-no-print"><div class="bp360-row-actions bp360-row-actions--stack">' +
              '<button type="button" class="bp360-btn bp360-btn--xs" data-drill="leader" data-drill-val="' + esc(l.key) + '" title="Ver todos os chamados deste líder">Raio-X</button>' +
              (isStandalone ? '' : '<button type="button" class="bp360-btn bp360-btn--xs" data-leader-wa="' + esc(l.key) + '" title="Copiar mensagem de alinhamento WhatsApp">WhatsApp</button>') +
              '</div></td>' +
              '</tr>';
          }).join('')
        : '<tr><td colspan="9" style="text-align:center;padding:24px;color:var(--bp-ink-muted)">Nenhum líder neste filtro de prioridade.</td></tr>') +
      '</tbody></table></div></div></section>';

    /* ==================== 6. AUDITORIA DETALHADA (COLAPSÁVEL) ==================== */
    var forPrint = Boolean(o.forPrint);
    var showAuditSection = !forPrint || state.auditOpen;
    if (showAuditSection) {
      var sortedAudit = sortAuditRows(view.activeRows);
      var totalPages = Math.max(1, Math.ceil(sortedAudit.length / state.auditPageSize));
      if (state.auditPage > totalPages) state.auditPage = totalPages;
      var startIdx = (state.auditPage - 1) * state.auditPageSize;
      var pageRows = isStandalone ? sortedAudit.slice(0, 150) : sortedAudit.slice(startIdx, startIdx + state.auditPageSize);

      html += '<section id="bp360-sec-7" class="bp360-panel bp360-panel--allow-break">' +
        '<div class="bp360-panel-head">' +
        '<div class="bp360-panel-head-left">' +
        '<span class="bp360-sec-num">07</span>' +
        '<div>' +
        '<p class="bp360-panel-kicker">Rastreabilidade Completa</p>' +
        '<h2 class="bp360-panel-title">Base auditada de chamados (' + fmtInt(view.activeRows.length) + ')</h2>' +
        '<p class="bp360-panel-desc">' + (isStandalone ? 'Exibindo até 150 registros mais recentes neste recorte.' : 'Ordenável por coluna · Expanda quando precisar consultar ou imprimir o detalhe integral') + '</p>' +
        '</div></div>' +
        (isStandalone ? '<input type="search" class="bp360-input bp360-input--search bp360-no-print" id="bp360-standalone-search" placeholder="Filtrar tabela..." oninput="window.__bp360FilterTable && window.__bp360FilterTable(this.value)" />' :
          '<button type="button" class="bp360-btn bp360-no-print" data-action="toggle-audit">' + (state.auditOpen ? 'Recolher tabela ▲' : 'Expandir tabela ▼') + '</button>') +
        '</div>';

      if (state.auditOpen || isStandalone) {
        html += '<div class="bp360-panel-body bp360-panel-body--flush"><div class="bp360-table-scroll">' +
          '<table class="bp360-table" id="bp360-audit-table"><thead><tr>' +
        renderSortTh('datetime', 'Data / Hora', isStandalone) +
        renderSortTh('frota', 'Frota', isStandalone) +
        renderSortTh('frenteLabel', 'Frente', isStandalone) +
        renderSortTh('turno', 'Turno', isStandalone) +
        renderSortTh('codigo', 'Código / Ocorrência', isStandalone) +
        renderSortTh('impacto', 'Impacto', isStandalone) +
        renderSortTh('liderLabel', 'Líder', isStandalone) +
        renderSortTh('operadorLabel', 'Operador', isStandalone) +
        renderSortTh('canalLabel', 'Canal', isStandalone) +
        renderSortTh('sucesso', 'Sucesso', isStandalone) +
        '</tr></thead><tbody>' +
        pageRows.map(function (r) {
          var impBadge = r.impacto === 'CRITICO' ? 'crit' : (r.impacto === 'IMPACTANTE' ? 'warn' : 'neutral');
          var impTxt = r.impacto === 'CRITICO' ? 'Crítico' : (r.impacto === 'IMPACTANTE' ? 'Impactante' : 'Normal');
          var sucBadge = r.sucesso === 'SIM' ? 'ok' : (r.sucesso === 'NAO' ? 'crit' : 'neutral');
          return '<tr class="is-clickable" data-drill="ticket" data-drill-val="' + esc(r.id) + '">' +
            '<td class="bp360-mono" style="white-space:nowrap">' + esc(fmtDateShort(r.data)) + ' ' + esc(r.hora) + '</td>' +
            '<td class="bp360-mono"><strong>' + esc(r.frotaLabel) + '</strong></td>' +
            '<td>' + esc(r.frenteLabel) + '</td>' +
            '<td class="is-center">' + esc(r.turno) + (r.turma ? '<small style="color:var(--bp-ink-muted)"> T' + r.turma + '</small>' : '') + '</td>' +
            '<td><span class="bp360-code-badge">' + esc(r.codigoLabel) + '</span> ' + esc(r.descricao) + '</td>' +
            '<td><span class="bp360-pill bp360-pill--' + impBadge + '">' + impTxt + '</span></td>' +
            '<td>' + esc(r.liderLabel) + '</td>' +
            '<td style="' + (r.opMissing ? 'color:var(--bp-warn);font-style:italic' : '') + '">' + esc(r.operadorLabel) + '</td>' +
            '<td>' + esc(r.canalLabel) + '</td>' +
            '<td><span class="bp360-pill bp360-pill--' + sucBadge + '">' + (r.sucesso || '—') + '</span></td>' +
            '</tr>';
        }).join('') +
        '</tbody></table></div>';

      if (!isStandalone) {
        html += '<div class="bp360-pager bp360-no-print">' +
          '<span>Mostrando <strong>' + (sortedAudit.length ? startIdx + 1 : 0) + '–' + Math.min(sortedAudit.length, startIdx + state.auditPageSize) + '</strong> de <strong>' + fmtInt(sortedAudit.length) + '</strong></span>' +
          '<div style="display:flex;align-items:center;gap:6px;">' +
          '<select class="bp360-select" id="bp360-page-size" aria-label="Linhas por página">' +
          [25, 50, 100, 500].map(function (sz) {
            return '<option value="' + sz + '"' + (state.auditPageSize === sz ? ' selected' : '') + '>' + (sz === 500 ? '500 / pág' : sz + ' / pág') + '</option>';
          }).join('') +
          '</select>' +
          '<button type="button" class="bp360-btn bp360-btn--xs" data-page="prev"' + (state.auditPage <= 1 ? ' disabled' : '') + '>‹ Anterior</button>' +
          '<span class="bp360-mono">' + state.auditPage + '/' + totalPages + '</span>' +
          '<button type="button" class="bp360-btn bp360-btn--xs" data-page="next"' + (state.auditPage >= totalPages ? ' disabled' : '') + '>Próxima ›</button>' +
          '</div></div>';
      }
      html += '</div>';
    }
      html += '</section>';
    }

    /* ==================== FOOTER ==================== */
    html += '<footer class="bp360-footer">' +
      '<span><strong>Branco Peres Agro</strong> · Torre de Controle &amp; Logística · Chamados Críticos Flow ' + REPORT_VERSION + '</span>' +
      '<span class="bp360-mono">' + esc(view.auditHash) + ' · ' + fmtInt(view.activeRows.length) + ' chamados · Integridade ' + view.integrity.score + '% · Uso interno</span>' +
      '</footer>';

    html += '</div>'; // .bp360-shell
    return html;
  }

  function renderMiniShiftStat(label, count, total) {
    var p = pct(count, total);
    return '<div class="bp360-shift-tile">' +
      '<div class="bp360-shift-tile-lbl">' + esc(label) + '</div>' +
      '<div class="bp360-shift-tile-val">' + fmtInt(count) +
      ' <small>(' + fmtDec(p, 0) + '%)</small></div></div>';
  }

  function renderStackedMini(title, items) {
    return '<div><p class="bp360-sublabel">' + esc(title) + '</p>' +
      '<div class="bp360-stacked-bar">' +
      items.map(function (it) {
        return '<span style="width:' + it.pct.toFixed(1) + '%;background:' + it.color + '" title="' + esc(it.label) + ': ' + it.count + ' (' + fmtDec(it.pct) + '%)"></span>';
      }).join('') +
      '</div>' +
      '<div class="bp360-stacked-legend">' +
      items.slice(0, 4).map(function (it) {
        return '<span class="bp360-stacked-item"><span class="bp360-stacked-sw" style="background:' + it.color + '"></span>' +
          esc(it.label) + ' <strong class="bp360-mono">' + fmtDec(it.pct, 0) + '%</strong></span>';
      }).join('') +
      '</div></div>';
  }

  function renderSortTh(key, label, isStandalone) {
    if (isStandalone) return '<th>' + label + '</th>';
    var arrow = state.auditSortKey === key ? (state.auditSortDir === 'asc' ? ' ↑' : ' ↓') : '';
    return '<th data-sort="' + key + '">' + label + arrow + '</th>';
  }

  function sortAuditRows(rows) {
    var k = state.auditSortKey;
    var mult = state.auditSortDir === 'asc' ? 1 : -1;
    return rows.slice().sort(function (a, b) {
      var va = a[k] == null ? '' : String(a[k]);
      var vb = b[k] == null ? '' : String(b[k]);
      if (k === 'codigo' || k === 'frota') {
        var na = Number(va), nb = Number(vb);
        if (Number.isFinite(na) && Number.isFinite(nb) && va !== '' && vb !== '') return (na - nb) * mult;
      }
      return va.localeCompare(vb, 'pt-BR') * mult;
    });
  }

  function iconSvg(name) {
    var paths = {
      refresh: '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>',
      upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
      download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
      sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
      moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
      shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>'
    };
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (paths[name] || '') + '</svg>';
  }

  /* ========================================================================
     MODALS (RAIO-X & INTEGRIDADE)
     ======================================================================== */
  function openModal(kicker, title, sub, rows, customBodyHtml) {
    if (!dom.modalBackdrop) {
      dom.modalBackdrop = document.createElement('div');
      dom.modalBackdrop.className = 'bp360-modal-backdrop';
      dom.modalBackdrop.setAttribute('role', 'dialog');
      dom.modalBackdrop.setAttribute('aria-modal', 'true');
      dom.modalBackdrop.hidden = true;
      dom.modalBackdrop.addEventListener('click', function (e) {
        if (e.target === dom.modalBackdrop || e.target.closest('[data-close-modal]')) {
          closeModal();
        }
      });
      document.body.appendChild(dom.modalBackdrop);
    }
    dom.modalBackdrop.setAttribute('data-bp360-theme', state.resolvedTheme);

    var statsHtml = '';
    var bodyHtml = customBodyHtml || '';
    if (!customBodyHtml && Array.isArray(rows)) {
      var mm = summarizeMetrics(rows);
      statsHtml = '<div class="bp360-modal-stats">' +
        '<span>Chamados: <strong>' + fmtInt(mm.total) + '</strong></span>' +
        '<span>Críticos/Imp.: <strong>' + fmtInt(mm.crit) + ' (' + fmtDec(mm.critPct, 0) + '%)</strong></span>' +
        '<span>Sucesso: <strong>' + (mm.succDenom ? fmtDec(mm.succPct, 0) + '%' : '—') + '</strong></span>' +
        '<span>Erros Op.: <strong>' + fmtInt(mm.errors) + '</strong></span>' +
        '<span>S/ Justif.: <strong>' + fmtInt(mm.pendingJust) + '</strong></span>' +
        '</div>';
      var ordered = rows.slice().sort(function (a, b) { return b.datetime.localeCompare(a.datetime); });
      bodyHtml = ordered.slice(0, 120).map(function (r) {
        var impCls = r.impacto === 'CRITICO' ? 'crit' : (r.impacto === 'IMPACTANTE' ? 'warn' : 'neutral');
        var sucCls = r.sucesso === 'SIM' ? 'ok' : (r.sucesso === 'NAO' ? 'crit' : 'neutral');
        return '<div class="bp360-ticket-card">' +
          '<div class="bp360-ticket-top">' +
          '<div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">' +
          '<span class="bp360-code-badge bp360-code-badge--vital">CÓD ' + esc(r.codigoLabel) + '</span>' +
          '<strong>' + esc(r.descricao) + '</strong>' +
          '<span class="bp360-pill bp360-pill--' + impCls + '">' + (r.impacto === 'CRITICO' ? 'Crítico' : r.impacto === 'IMPACTANTE' ? 'Impactante' : 'Normal') + '</span>' +
          '<span class="bp360-pill bp360-pill--' + sucCls + '">Sucesso: ' + (r.sucesso || '—') + '</span>' +
          '</div>' +
          '<span class="bp360-mono" style="font-size:11px;opacity:.75">' + esc(fmtDateBr(r.data)) + ' · ' + esc(r.hora) + '</span>' +
          '</div>' +
          '<div class="bp360-ticket-meta">' +
          '<span>Frota: <strong>' + esc(r.frotaLabel) + '</strong></span>' +
          '<span>Frente: <strong>' + esc(r.frenteLabel) + '</strong></span>' +
          '<span>Turno: <strong>' + esc(r.turno) + (r.turma ? ' (T' + r.turma + ')' : '') + '</strong></span>' +
          '<span>Líder: <strong>' + esc(r.liderLabel) + '</strong></span>' +
          '<span>Operador: <strong>' + esc(r.operadorLabel) + '</strong></span>' +
          '<span>Canal: <strong>' + esc(r.canalLabel) + '</strong></span>' +
          '<span>Justif.: <strong>' + esc(r.just || 'Não') + '</strong></span>' +
          (r.isError ? '<span>Erro: <strong>' + esc(r.erroOp) + '</strong></span>' : '') +
          (r.usuario ? '<span>Controlador: <strong>' + esc(r.usuario) + '</strong></span>' : '') +
          '</div>' +
          '<div class="bp360-ticket-obs">' + (r.obs ? esc(r.obs) : '<em style="opacity:.65">Sem observação registrada.</em>') + '</div>' +
          '</div>';
      }).join('');
      if (ordered.length > 120) {
        bodyHtml += '<p style="text-align:center;font-size:11.5px;opacity:.72">Exibindo os 120 mais recentes de ' + fmtInt(ordered.length) + ' chamados. Exporte CSV para a lista completa.</p>';
      }
    }

    dom.modalBackdrop.innerHTML =
      '<div class="bp360-modal">' +
      '<div class="bp360-modal-head">' +
      '<div><div class="bp360-modal-kicker">' + esc(kicker) + '</div>' +
      '<h3 class="bp360-modal-title">' + esc(title) + '</h3>' +
      '<div class="bp360-modal-sub">' + esc(sub) + '</div></div>' +
      '<button type="button" class="bp360-modal-close" data-close-modal="true" aria-label="Fechar janela">✕</button>' +
      '</div>' +
      statsHtml +
      '<div class="bp360-modal-body">' + bodyHtml + '</div>' +
      '</div>';

    state.modal = { title: title };
    dom.modalBackdrop.hidden = false;
    var closeBtn = dom.modalBackdrop.querySelector('[data-close-modal]');
    if (closeBtn) closeBtn.focus();
  }

  function closeModal() {
    state.modal = null;
    if (dom.modalBackdrop) dom.modalBackdrop.hidden = true;
  }

  function openIntegrityModal(view) {
    var rowsHtml = view.integrity.fields.map(function (f) {
      var cls = f.pct >= 90 ? 'ok' : (f.pct >= 72 ? 'warn' : 'crit');
      var barColor = f.pct >= 90 ? '#15803d' : (f.pct >= 72 ? '#b48228' : '#b91c1c');
      return '<div style="display:grid;grid-template-columns:195px 1fr 120px;align-items:center;gap:12px;padding:7px 0;border-bottom:1px solid rgba(128,128,128,.16);font-size:12.5px;">' +
        '<span><strong>' + esc(f.label) + '</strong></span>' +
        '<span style="height:9px;border-radius:999px;background:rgba(128,128,128,.18);overflow:hidden;display:block"><span style="display:block;height:100%;width:' + f.pct.toFixed(1) + '%;background:' + barColor + '"></span></span>' +
        '<span class="bp360-mono" style="text-align:right"><span class="bp360-pill bp360-pill--' + cls + '">' + fmtDec(f.pct, 0) + '%</span> <small>(' + f.missing + ' vaz.)</small></span>' +
        '</div>';
    }).join('');
    openModal(
      'Auditoria de Qualidade da Base',
      'Integridade: ' + view.integrity.score + '%',
      'Avaliação de preenchimento em ' + fmtInt(view.activeRows.length) + ' chamados · Assinatura ' + view.auditHash,
      null,
      '<div>' + rowsHtml + '</div>'
    );
  }

  function handleDrill(type, val) {
    var view = currentViewCache;
    if (!view) return;
    var rows = [];
    var kicker = 'Raio-X de Chamados';
    var title = val;
    var sub = 'Recorte ativo · ' + fmtDateBr(state.dateFrom) + ' a ' + fmtDateBr(state.dateTo);

    if (type === 'code') {
      rows = view.activeRows.filter(function (r) { return r.codigoLabel === val; });
      kicker = 'Raio-X · Código SGPA';
      title = 'Cód. ' + val + (rows[0] ? ' — ' + rows[0].descricao : '');
    } else if (type === 'date') {
      rows = view.activeRows.filter(function (r) { return r.data === val; });
      kicker = 'Raio-X · Dia';
      title = 'Chamados de ' + fmtDateBr(val);
    } else if (type === 'hour') {
      var hr = parseInt(val, 10);
      rows = view.activeRows.filter(function (r) { return r.horaNum === hr; });
      kicker = 'Raio-X · Janela Horária';
      title = 'Faixa ' + String(hr).padStart(2, '0') + ':00 – ' + String(hr).padStart(2, '0') + ':59';
    } else if (type === 'cell') {
      var parts = val.split('|');
      var fk = parts[0], tr = parts[1];
      rows = view.activeRows.filter(function (r) { return (r.frente || '__EMPTY__') === fk && r.turno === tr; });
      kicker = 'Raio-X · Matriz Frente × Turno';
      title = (fk === '__EMPTY__' ? 'Sem frente' : formatFrente(fk)) + ' · ' + turnoLabel(tr);
    } else if (type === 'canal') {
      rows = view.activeRows.filter(function (r) { return (r.canal || '__EMPTY__') === val; });
      kicker = 'Raio-X · Canal de Comunicação';
      title = 'Via ' + (val === '__EMPTY__' ? 'Não informado' : canalDisplay(val));
    } else if (type === 'leader') {
      rows = view.activeRows.filter(function (r) { return (normKey(r.lider) || '__SEM_LIDER__') === val; });
      kicker = 'Raio-X · Liderança';
      title = rows[0] ? rows[0].liderLabel : 'Líder';
    } else if (type === 'frota') {
      rows = view.activeRows.filter(function (r) { return r.frota === val; });
      kicker = 'Raio-X · Ativo / Frota';
      title = 'Frota ' + val;
    } else if (type === 'operador') {
      rows = view.activeRows.filter(function (r) { return !r.opMissing && normKey(r.operador) === val; });
      kicker = 'Raio-X · Operador';
      title = rows[0] ? rows[0].operador : 'Operador';
    } else if (type === 'controller') {
      rows = view.activeRows.filter(function (r) { return normKey(r.usuario) === val; });
      kicker = 'Raio-X · Controlador (Flow)';
      title = rows[0] ? rows[0].usuario : val;
    } else if (type === 'controller-indef') {
      rows = view.activeRows.filter(function (r) { return !String(r.usuario || '').trim(); });
      kicker = 'Auditoria Cadastral';
      title = 'Chamados sem Controlador Registrado';
    } else if (type === 'operador-indef') {
      rows = view.activeRows.filter(function (r) { return r.opMissing; });
      kicker = 'Auditoria Cadastral';
      title = 'Chamados com Operador Indefinido';
    } else if (type === 'ticket') {
      rows = view.activeRows.filter(function (r) { return r.id === val; });
      kicker = 'Detalhe do Chamado';
      title = rows[0] ? ('Frota ' + rows[0].frotaLabel + ' · Cód. ' + rows[0].codigoLabel) : 'Chamado';
    }

    if (!rows.length) {
      showToast('Nenhum chamado encontrado para este detalhamento.');
      return;
    }
    openModal(kicker, title, sub, rows);
  }

  /* ========================================================================
     EXPORTS: STANDALONE HTML, A4 PRINT, BOBINA, CSV, WHATSAPP
     ======================================================================== */
  function collectStylesheetText() {
    if (state.cachedCssText) return Promise.resolve(state.cachedCssText);
    try {
      for (var i = 0; i < document.styleSheets.length; i++) {
        var ss = document.styleSheets[i];
        if (ss.href && ss.href.indexOf('boletim-executivo-360.css') !== -1) {
          var rules = Array.from(ss.cssRules || []).map(function (r) { return r.cssText; }).join('\n');
          if (rules.length > 500) {
            state.cachedCssText = rules;
            return Promise.resolve(rules);
          }
        }
      }
    } catch (e) {}
    return fetch(CSS_URL).then(function (r) { return r.ok ? r.text() : ''; }).then(function (txt) {
      if (txt) state.cachedCssText = txt;
      return txt || '';
    }).catch(function () { return ''; });
  }

  function loadLogoDataUrl() {
    if (state.cachedLogoDataUrl) return Promise.resolve(state.cachedLogoDataUrl);
    return new Promise(function (resolve) {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () {
        try {
          var natW = img.naturalWidth || 480;
          var natH = img.naturalHeight || 105;
          var targetW = Math.min(520, natW);
          var targetH = Math.max(40, Math.round((natH / natW) * targetW));
          var canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);
          state.cachedLogoDataUrl = canvas.toDataURL('image/jpeg', 0.90);
          resolve(state.cachedLogoDataUrl);
        } catch (e) {
          resolve('');
        }
      };
      img.onerror = function () { resolve(''); };
      img.src = LOGO_URL;
    });
  }

  function exportStandaloneHtml(view) {
    showToast('Gerando HTML Standalone Premium…');
    Promise.all([collectStylesheetText(), loadLogoDataUrl()]).then(function (res) {
      var css = res[0] || '';
      var logoData = res[1] || ('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(FALLBACK_LOGO_SVG));
      var prevResolved = state.resolvedTheme;
      state.resolvedTheme = 'light';
      var bodyContent = renderReportHtml(view, { standalone: true, logoDataUrl: logoData, emittedAt: new Date() });
      state.resolvedTheme = prevResolved;

      // Compact JSON for offline Raio-X modal
      var compactRows = view.activeRows.map(function (r) {
        return {
          id: r.id, d: fmtDateBr(r.data), di: r.data, h: r.hora, hn: r.horaNum,
          fl: r.frota, fr: r.frente, frl: r.frenteLabel, tr: r.turno, tm: r.turma || '',
          ld: r.liderLabel, ldk: normKey(r.lider) || '__SEM_LIDER__',
          op: r.operadorLabel, opk: r.opMissing ? '__IND__' : normKey(r.operador),
          cd: r.codigoLabel, ds: r.descricao, cn: r.canal || '__EMPTY__', cnl: r.canalLabel,
          im: r.impacto, sc: r.sucesso, js: r.just || 'Não', er: r.erroOp,
          us: r.usuario, ctk: normKey(r.usuario) || '__SEM_CONTROLADOR__', ob: r.obs
        };
      });
      var safeJson = JSON.stringify(compactRows).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');

      var inlineJs =
        '(function(){var ROWS=' + safeJson + ';' +
        'function esc(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}' +
        'var root=document.getElementById("bp360-standalone-root");' +
        'var bd=document.getElementById("bp360-standalone-modal");' +
        'window.__bp360ToggleTheme=function(){var cur=root.getAttribute("data-bp360-theme")==="dark"?"light":"dark";root.setAttribute("data-bp360-theme",cur);bd.setAttribute("data-bp360-theme",cur);};' +
        'window.__bp360FilterTable=function(q){q=(q||"").toLowerCase().trim();var trs=document.querySelectorAll("#bp360-audit-table tbody tr");for(var i=0;i<trs.length;i++){trs[i].style.display=!q||trs[i].textContent.toLowerCase().indexOf(q)!==-1?"":"none";}};' +
        'function openM(title,list){if(!list.length)return;var h="<div class=\\"bp360-modal\\"><div class=\\"bp360-modal-head\\"><div><div class=\\"bp360-modal-kicker\\">Raio-X Offline</div><h3 class=\\"bp360-modal-title\\">"+esc(title)+"</h3><div class=\\"bp360-modal-sub\\">"+list.length+" chamado(s)</div></div><button type=\\"button\\" class=\\"bp360-modal-close\\" onclick=\\"document.getElementById(\'bp360-standalone-modal\').hidden=true\\">✕</button></div><div class=\\"bp360-modal-body\\">";' +
        'list.slice(0,120).forEach(function(r){h+="<div class=\\"bp360-ticket-card\\"><div class=\\"bp360-ticket-top\\"><div><span class=\\"bp360-code-badge bp360-code-badge--vital\\">CÓD "+esc(r.cd)+"</span> <strong>"+esc(r.ds)+"</strong></div><span class=\\"bp360-mono\\" style=\\"font-size:11px;opacity:.75\\">"+esc(r.d)+" · "+esc(r.h)+"</span></div><div class=\\"bp360-ticket-meta\\"><span>Frota: <strong>"+esc(r.fl||"—")+"</strong></span><span>Frente: <strong>"+esc(r.frl)+"</strong></span><span>Turno: <strong>"+esc(r.tr)+"</strong></span><span>Controlador: <strong>"+esc(r.us||"—")+"</strong></span><span>Líder: <strong>"+esc(r.ld)+"</strong></span><span>Operador: <strong>"+esc(r.op)+"</strong></span><span>Canal: <strong>"+esc(r.cnl)+"</strong></span><span>Sucesso: <strong>"+esc(r.sc||"—")+"</strong></span></div><div class=\\"bp360-ticket-obs\\">"+(r.ob?esc(r.ob):"<em>Sem observação.</em>")+"</div></div>";});' +
        'h+="</div></div>";bd.innerHTML=h;bd.hidden=false;}' +
        'document.addEventListener("click",function(e){if(e.target===bd){bd.hidden=true;return;}var el=e.target.closest("[data-drill]");if(!el)return;var t=el.getAttribute("data-drill"),v=el.getAttribute("data-drill-val"),list=[];' +
        'if(t==="code")list=ROWS.filter(function(r){return r.cd===v;});' +
        'else if(t==="date")list=ROWS.filter(function(r){return r.di===v;});' +
        'else if(t==="hour")list=ROWS.filter(function(r){return String(r.hn)===v;});' +
        'else if(t==="cell"){var p=v.split("|");list=ROWS.filter(function(r){return (r.fr||"__EMPTY__")===p[0]&&r.tr===p[1];});}' +
        'else if(t==="canal")list=ROWS.filter(function(r){return r.cn===v;});' +
        'else if(t==="leader")list=ROWS.filter(function(r){return r.ldk===v;});' +
        'else if(t==="controller")list=ROWS.filter(function(r){return r.ctk===v;});' +
        'else if(t==="controller-indef")list=ROWS.filter(function(r){return r.ctk==="__SEM_CONTROLADOR__";});' +
        'else if(t==="frota")list=ROWS.filter(function(r){return r.fl===v;});' +
        'else if(t==="operador")list=ROWS.filter(function(r){return r.opk===v;});' +
        'else if(t==="operador-indef")list=ROWS.filter(function(r){return r.opk==="__IND__";});' +
        'else if(t==="ticket")list=ROWS.filter(function(r){return r.id===v;});' +
        'openM(t.toUpperCase()+" · "+v,list);});' +
        'document.addEventListener("keydown",function(e){if(e.key==="Escape")bd.hidden=true;});})();';

      var doc = '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"/>' +
        '<meta name="viewport" content="width=device-width,initial-scale=1"/>' +
        '<title>Chamados Críticos Flow — Branco Peres (' + esc(state.dateFrom || 'safra') + ' a ' + esc(state.dateTo || 'atual') + ')</title>' +
        '<link rel="preconnect" href="https://fonts.googleapis.com"/>' +
        '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>' +
        '<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap" rel="stylesheet"/>' +
        '<style>@page{size:A4 portrait;margin:9mm 8mm 11mm;}html,body{margin:0;padding:0;min-height:100%;background:#eceff3;-webkit-print-color-adjust:exact;print-color-adjust:exact;}' + css + '</style>' +
        '</head><body class="bp360-printing-standalone">' +
        '<section id="bp360-standalone-root" class="bp360-root" data-bp360-theme="light" style="min-height:100vh;">' + bodyContent + '</section>' +
        '<div id="bp360-standalone-modal" class="bp360-modal-backdrop" data-bp360-theme="light" hidden></div>' +
        '<script>' + inlineJs + '<\/script></body></html>';

      var blob = new Blob([doc], { type: 'text/html;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'Chamados_Criticos_Flow_' + (state.dateFrom || 'inicio') + '_a_' + (state.dateTo || 'fim') + '.html';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      showToast('HTML Standalone exportado com sucesso.');
    });
  }

  function buildPrintDocumentHtml(view, orientation, css, logoData) {
    var isLandscape = orientation === 'landscape';
    var prevResolved = state.resolvedTheme;
    state.resolvedTheme = 'light';
    var bodyContent = renderReportHtml(view, { standalone: true, forPrint: true, logoDataUrl: logoData, emittedAt: new Date() });
    state.resolvedTheme = prevResolved;

    var orientCss = isLandscape
      ? '@page{size:A4 landscape;margin:8mm 9mm 10mm;}' +
        '@media print{.bp360-banner{grid-template-columns:195px 12px minmax(0,1fr) 235px!important;}.bp360-brand-lockup{width:170px!important;}.bp360-grid-2{grid-template-columns:1fr 1fr!important;}.bp360-grid-asym{grid-template-columns:1.25fr 1fr!important;}}'
      : '@page{size:A4 portrait;margin:9mm 8mm 11mm;}';

    return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"/>' +
      '<meta name="viewport" content="width=device-width,initial-scale=1"/>' +
      '<title>Chamados Críticos Flow — Branco Peres (' + esc(state.dateFrom || 'safra') + ' a ' + esc(state.dateTo || 'atual') + ')</title>' +
      '<link rel="preconnect" href="https://fonts.googleapis.com"/>' +
      '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>' +
      '<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet"/>' +
      '<style>' +
      'html,body{margin:0;padding:0;background:#ffffff;color:#161b22;-webkit-print-color-adjust:exact;print-color-adjust:exact;}' +
      css +
      orientCss +
      '</style></head><body class="bp360-print-doc">' +
      '<section class="bp360-root" data-bp360-theme="light" style="overflow:visible;height:auto;background:#ffffff;">' +
      bodyContent +
      '</section></body></html>';
  }

  function exportPrintA4(view, orientation) {
    var orient = orientation === 'landscape' ? 'landscape' : 'portrait';
    var targetView = view || currentViewCache || computeFullView();
    showToast(orient === 'landscape' ? 'Preparando PDF A4 Paisagem…' : 'Preparando PDF A4 Retrato…');

    Promise.all([collectStylesheetText(), loadLogoDataUrl()]).then(function (res) {
      var css = res[0] || '';
      var logoData = res[1] || ('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(FALLBACK_LOGO_SVG));
      var docHtml = buildPrintDocumentHtml(targetView, orient, css, logoData);

      var oldFrame = document.getElementById('bp360-print-iframe');
      if (oldFrame) oldFrame.remove();

      var iframe = document.createElement('iframe');
      iframe.id = 'bp360-print-iframe';
      iframe.setAttribute('aria-hidden', 'true');
      iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none;';
      document.body.appendChild(iframe);

      var iwin = iframe.contentWindow;
      var idoc = iframe.contentDocument || (iwin && iwin.document);
      if (!iwin || !idoc) {
        iframe.remove();
        window.print();
        return;
      }

      idoc.open();
      idoc.write(docHtml);
      idoc.close();

      var triggered = false;
      var triggerPrint = function () {
        if (triggered) return;
        triggered = true;
        var cleanup = function () {
          try { iframe.remove(); } catch (e) {}
        };
        try {
          iwin.addEventListener('afterprint', cleanup, { once: true });
        } catch (e) {}
        try {
          iwin.focus();
          iwin.print();
        } catch (e) {
          window.print();
        }
        setTimeout(cleanup, 60000);
      };

      var imgs = Array.from(idoc.images || []);
      var waitImgs = Promise.all(imgs.map(function (im) {
        if (im.complete) return im.decode ? im.decode().catch(function () {}) : Promise.resolve();
        return new Promise(function (r) {
          im.onload = r;
          im.onerror = r;
          setTimeout(r, 1200);
        });
      }));
      var waitFonts = (idoc.fonts && idoc.fonts.ready) ? idoc.fonts.ready.catch(function () {}) : Promise.resolve();

      Promise.all([waitImgs, waitFonts]).then(function () {
        setTimeout(triggerPrint, 120);
      });
      setTimeout(triggerPrint, 1500);
    });
  }

  function exportBobina(view, widthMm) {
    var m = view.metrics;
    var isCompact = widthMm <= 80;
    var fs = widthMm <= 58 ? '8.5px' : (widthMm <= 80 ? '9.5px' : (widthMm <= 108 ? '11px' : '12px'));
    var win = window.open('', '_blank', 'width=820,height=900');
    if (!win) {
      showToast('Pop-up bloqueado pelo navegador. Permita pop-ups para gerar a bobina.');
      return;
    }
    win.document.open();
    win.document.write('<!doctype html><html lang="pt-BR"><body style="font-family:sans-serif;padding:24px;color:#0e1f18">Preparando bobina ' + widthMm + 'mm…</body></html>');
    win.document.close();

    loadLogoDataUrl().then(function (logoData) {
      var logoSrc = logoData || (window.location.origin + LOGO_URL);
      var doc = '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"/>' +
        '<title>Bobina ' + widthMm + 'mm — Chamados Críticos Flow</title>' +
        '<style>' +
        '@page{size:' + widthMm + 'mm auto;margin:' + (isCompact ? '2.5mm' : '5mm') + ';}' +
        '*{box-sizing:border-box;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;}' +
        'body{margin:0;padding:12px;background:#e8eeea;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#111d2c;font-size:' + fs + ';line-height:1.35;}' +
        '.roll{width:' + widthMm + 'mm;max-width:100%;margin:0 auto;background:#fff;border:1px solid #cbd5e1;overflow-wrap:anywhere;}' +
        '.tri{height:4px;background:linear-gradient(90deg,#d62027 0%,#d62027 14%,#e5a91a 14%,#e5a91a 32%,#075e34 32%,#0a6e3e 100%);}' +
        '.hdwrap{padding:' + (isCompact ? '5px' : '9px 11px') + ';background:#fff;border-bottom:1px solid #dce5df;}' +
        '.hdcard{display:' + (isCompact ? 'block' : 'grid') + ';grid-template-columns:auto 10px 1fr auto;align-items:stretch;background:#fff;border:1px solid rgba(15,35,25,.14);border-radius:10px;overflow:hidden;}' +
        '.hdlogo{padding:' + (isCompact ? '5px 6px 3px' : '8px 10px') + ';display:flex;align-items:center;justify-content:center;background:#fff;}' +
        '.hdlogo img{width:' + (widthMm <= 58 ? '98px' : (isCompact ? '118px' : '136px')) + ';max-width:100%;height:auto;display:block;}' +
        '.hddiv{position:relative;display:' + (isCompact ? 'none' : 'flex') + ';align-items:center;justify-content:center;}' +
        '.hddiv::before{content:"";position:absolute;top:10px;bottom:10px;width:1px;background:rgba(11,82,48,.22);}' +
        '.hddiv::after{content:"";width:3px;height:20px;margin-top:-10px;border-radius:99px;background:#0a6838;}' +
        '.hdmid{padding:' + (isCompact ? '3px 6px 5px;text-align:center' : '7px 9px') + ';display:flex;flex-direction:column;justify-content:center;}' +
        '.hdmid small{color:#147a48;font-size:0.74em;letter-spacing:.10em;text-transform:uppercase;font-weight:700;display:block;}' +
        '.hdmid h1{margin:2px 0;font-size:' + (widthMm <= 58 ? '10.5px' : (isCompact ? '11.5px' : '13.5px')) + ';line-height:1.15;color:#111d2c;text-transform:uppercase;font-weight:800;}' +
        '.hdmid .sub{font-size:0.78em;color:#546874;}' +
        '.hdwing{background:linear-gradient(90deg,#064d29 0%,#0a6838 55%,#0f854a 100%);color:#fff;padding:' + (isCompact ? '5px 6px' : '7px 12px 7px 22px') + ';display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;' + (isCompact ? 'border-top:3px solid #d49d20;' : 'clip-path:polygon(0 0,100% 0,100% 100%,0 100%,14px 50%);border-left:4px solid #d49d20;') + '}' +
        '.hdpill{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;background:rgba(3,38,20,.45);border:1px solid rgba(110,231,183,.35);font-weight:800;font-size:0.82em;white-space:nowrap;}' +
        '.hddot{width:6px;height:6px;border-radius:50%;background:#e5d22e;display:inline-block;}' +
        '.hdbr{font-size:0.68em;letter-spacing:.15em;opacity:.9;font-weight:700;}' +
        '.sec{padding:' + (isCompact ? '6px 7px' : '10px 13px') + ';border-bottom:1px dashed #cbd5e1;break-inside:avoid;}' +
        '.sec--flow{break-inside:auto;}' +
        '.sec h2{margin:0 0 5px;font-size:0.86em;text-transform:uppercase;letter-spacing:.08em;color:#0b3b2b;break-after:avoid;}' +
        '.kgrid{display:grid;grid-template-columns:repeat(' + (isCompact ? 2 : 3) + ',1fr);gap:5px;}' +
        '.k{padding:4px 6px;border:1px solid #dce5df;border-radius:5px;background:#f7faf8;}' +
        '.k small{display:block;font-size:0.72em;text-transform:uppercase;color:#5f756b;font-weight:700;}' +
        '.k strong{font-size:1.3em;font-variant-numeric:tabular-nums;}' +
        'table{width:100%;border-collapse:collapse;font-size:0.88em;font-variant-numeric:tabular-nums;' + (isCompact ? 'table-layout:fixed;' : '') + '}' +
        'thead{display:table-header-group;}tr{break-inside:avoid;}' +
        'th,td{padding:3px 3.5px;border-bottom:1px solid #e2e8f0;text-align:left;word-break:break-word;overflow-wrap:anywhere;}' +
        'th{font-size:0.78em;text-transform:uppercase;color:#5f756b;}' +
        '.num{text-align:right;font-family:monospace;white-space:nowrap;}' +
        '.bar{text-align:center;margin-bottom:10px;}' +
        '.bar button{background:#0f5233;color:#fff;border:0;border-radius:6px;padding:8px 16px;font-weight:700;cursor:pointer;}' +
        '@media print{body{background:#fff;padding:0;}.roll{border:0;width:100%;}.bar{display:none;}}' +
        '</style></head><body>' +
        '<div class="bar"><button onclick="window.print()">Imprimir / Salvar PDF Bobina (' + widthMm + 'mm)</button></div>' +
        '<div class="roll">' +
        '<div class="tri"></div>' +
        '<div class="hdwrap"><div class="hdcard">' +
        '<div class="hdlogo"><img src="' + esc(logoSrc) + '" alt="BP Agribusiness"/></div>' +
        '<div class="hddiv"></div>' +
        '<div class="hdmid"><small>FLOW BRANCO PERES · TORRE DE CONTROLE</small><h1>CHAMADOS CRÍTICOS FLOW</h1>' +
        '<div class="sub">' + esc(fmtDateBr(state.dateFrom)) + ' a ' + esc(fmtDateBr(state.dateTo)) + ' · ' + esc(view.auditHash) + ' · ' + esc(fmtDateTimeNow()) + '</div></div>' +
        '<div class="hdwing"><span class="hdpill"><span class="hddot"></span>' + fmtInt(m.total) + ' CHAMADOS · SCORE ' + m.score + '</span><span class="hdbr">BRANCO PERES</span></div>' +
        '</div></div>' +
      '<div class="sec"><h2>Indicadores-Chave</h2><div class="kgrid">' +
      '<div class="k"><small>Chamados</small><strong>' + fmtInt(m.total) + '</strong></div>' +
      '<div class="k"><small>Críticos/Imp.</small><strong>' + fmtInt(m.crit) + ' (' + fmtDec(m.critPct, 0) + '%)</strong></div>' +
      '<div class="k"><small>Sucesso</small><strong>' + fmtDec(m.succPct, 0) + '%</strong></div>' +
      '<div class="k"><small>Erro Op.</small><strong>' + fmtInt(m.errors) + '</strong></div>' +
      '<div class="k"><small>Reincidentes</small><strong>' + fmtInt(m.repeatFleetsCount) + ' frot.</strong></div>' +
      '<div class="k"><small>S/ Justif.</small><strong>' + fmtInt(m.pendingJust) + '</strong></div>' +
      '</div></div>' +
      '<div class="sec"><h2>Chamados por Controlador</h2><table><thead><tr><th>Controlador</th><th class="num">Qtd</th><th class="num">Crít.</th><th class="num">% Suc.</th></tr></thead><tbody>' +
      view.controladores.items.slice(0, 10).map(function (c) {
        return '<tr><td>' + esc(c.name) + '</td><td class="num"><strong>' + c.total + '</strong></td><td class="num">' + c.crit + '</td><td class="num">' + (c.succPct == null ? '—' : fmtDec(c.succPct, 0) + '%') + '</td></tr>';
      }).join('') +
      '</tbody></table></div>' +
      '<div class="sec"><h2>Equipamentos Mais Reincidentes</h2><table><thead><tr><th>Frota</th><th>Top Cód.</th><th class="num">Qtd</th><th class="num">Crít.</th></tr></thead><tbody>' +
      view.frotas.slice(0, 8).map(function (f) {
        return '<tr><td><strong>' + esc(f.frota) + '</strong> (' + esc(f.mainFrente) + ')</td><td>' + esc(f.topCode) + ' (' + f.topCodeCount + '×)</td><td class="num"><strong>' + f.total + '</strong></td><td class="num">' + f.crit + '</td></tr>';
      }).join('') +
      '</tbody></table></div>' +
      '<div class="sec"><h2>Operadores Mais Reincidentes</h2><table><thead><tr><th>Operador</th><th>Top Cód.</th><th class="num">Qtd</th><th class="num">Err.</th></tr></thead><tbody>' +
      view.operadores.items.slice(0, 8).map(function (op) {
        return '<tr><td>' + esc(op.name) + '</td><td>' + esc(op.topCode) + ' (' + op.topCodeCount + '×)</td><td class="num"><strong>' + op.total + '</strong></td><td class="num">' + op.errors + '</td></tr>';
      }).join('') +
      '</tbody></table></div>' +
      '<div class="sec"><h2>Top Códigos (Pareto)</h2><table><thead><tr><th>Cód.</th><th>Descrição</th><th class="num">Qtd</th><th class="num">%</th></tr></thead><tbody>' +
      view.pareto.items.slice(0, 8).map(function (it) {
        return '<tr><td class="num">' + esc(it.code) + '</td><td>' + esc(it.descricao) + '</td><td class="num">' + it.count + '</td><td class="num">' + fmtDec(it.share, 0) + '%</td></tr>';
      }).join('') +
      '</tbody></table></div>' +
      '<div class="sec"><h2>Frente × Turno</h2><table><thead><tr><th>Frente</th><th class="num">A</th><th class="num">B</th><th class="num">C</th><th class="num">Tot</th></tr></thead><tbody>' +
      view.matrix.rows.map(function (f) {
        return '<tr><td>' + esc(f.label) + '</td><td class="num">' + f.A.length + '</td><td class="num">' + f.B.length + '</td><td class="num">' + f.C.length + '</td><td class="num"><strong>' + f.total + '</strong></td></tr>';
      }).join('') +
      '</tbody></table></div>' +
      '<div class="sec"><h2>Plano de Ação (Líderes)</h2>' +
      view.leaders.slice(0, 10).map(function (l) {
        return '<div style="padding:5px 0;border-bottom:1px solid #e2e8f0"><strong>[' + l.tier + '] ' + esc(l.name) + '</strong> (' + l.total + ' ch. · ' + l.crit + ' crít. · ' + fmtDec(l.succPct, 0) + '% suc.)<br/>' +
          '<span style="color:#374f45">Top Cód ' + esc(l.topCode.code) + ': ' + esc(l.recommendation) + '</span></div>';
      }).join('') +
      '</div>' +
      '<div class="sec" style="text-align:center;font-size:.78em;color:#5f756b">Branco Peres Agribusiness · Torre de Controle · Integridade ' + view.integrity.score + '% · Bobina ' + widthMm + 'mm</div>' +
      '</div></body></html>';
      win.document.open();
      win.document.write(doc);
      win.document.close();
    });
  }

  function csvSafeCell(v) {
    var s = String(v == null ? '' : v).replace(/\r?\n/g, ' ');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function exportCsv(view) {
    var headers = ['ID', 'DATA', 'HORA', 'DIA_BALANCA', 'TURNO', 'TURMA_6X2', 'FROTA', 'FRENTE', 'CODIGO', 'DESCRICAO', 'IMPACTANTE', 'ERRO_OPERACIONAL', 'COMUNICACAO', 'SUCESSO', 'JUSTIFICATIVA', 'LIDER', 'CARGO', 'OPERADOR', 'CONTROLADOR', 'OBSERVACOES'];
    var lines = [headers.join(';')];
    view.activeRows.forEach(function (r) {
      lines.push([
        r.id, fmtDateBr(r.data), r.hora, r.diaBalanca, r.turno, r.turma ? 'T' + r.turma : '',
        r.frota, r.frente, r.codigo, r.descricao, r.impacto, r.erroOp,
        r.canalLabel, r.sucesso, r.just, r.lider, r.cargo, r.operadorLabel, r.usuario, r.obs
      ].map(csvSafeCell).join(';'));
    });
    var blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'Chamados_Criticos_Flow_' + (state.dateFrom || 'inicio') + '_a_' + (state.dateTo || 'fim') + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
    showToast('CSV exportado (' + fmtInt(view.activeRows.length) + ' linhas).');
  }

  function buildWhatsappSummary(view) {
    var m = view.metrics;
    var lines = [
      '*BRANCO PERES AGRIBUSINESS — CHAMADOS CRÍTICOS FLOW*',
      'Período: ' + fmtDateBr(state.dateFrom) + ' a ' + fmtDateBr(state.dateTo) + ' (' + view.auditHash + ')',
      '',
      '*Health Score:* ' + m.score + '/100 (' + m.tier.label + ')',
      '• Total de chamados: *' + fmtInt(m.total) + '* (' + fmtDec(m.avgPerDay) + '/dia)',
      '• Críticos & Impactantes: *' + fmtInt(m.crit) + '* (' + fmtDec(m.critPct) + '%)',
      '• Taxa de sucesso: *' + (m.succDenom ? fmtDec(m.succPct) + '%' : '—') + '* (' + fmtInt(m.succSim) + ' SIM / ' + fmtInt(m.succNao) + ' NÃO)',
      '• Erro operacional/diverg.: *' + fmtInt(m.errors) + '* (' + fmtDec(m.errPct) + '%)',
      '• Equipamentos reincidentes: *' + fmtInt(m.repeatFleetsCount) + '* (' + fmtInt(m.repeatTickets) + ' cham.)',
      '• Operadores reincidentes: *' + fmtInt(view.operadores.repeatCount) + '* (' + fmtInt(view.operadores.repeatTickets) + ' cham.)',
      '• Pendências s/ justificativa: *' + fmtInt(m.pendingJust) + '*'
    ];
    if (view.controladores.items.length) {
      lines.push('', '*Chamados por Controlador (Top 5):*');
      view.controladores.items.slice(0, 5).forEach(function (c, i) {
        lines.push((i + 1) + '. ' + c.name + ': *' + c.total + '* (' + fmtDec(c.share, 0) + '% · ' + c.crit + ' crít.)');
      });
    }
    var repFrotas = view.frotas.slice(0, 5);
    if (repFrotas.length) {
      lines.push('', '*Equipamentos Mais Reincidentes:*');
      repFrotas.forEach(function (f, i) {
        lines.push((i + 1) + '. Frota ' + f.frota + ' (' + f.mainFrente + '): *' + f.total + '×* · Top Cód. ' + f.topCode + ' (' + f.topCodeCount + '×)');
      });
    }
    var repOps = view.operadores.items.slice(0, 5);
    if (repOps.length) {
      lines.push('', '*Operadores Mais Reincidentes:*');
      repOps.forEach(function (op, i) {
        lines.push((i + 1) + '. ' + op.name + ': *' + op.total + '×* · Top Cód. ' + op.topCode + ' (' + op.topCodeCount + '×)');
      });
    }
    lines.push('', '*Top 3 Códigos (Pareto):*');
    view.pareto.items.slice(0, 3).forEach(function (it, i) {
      lines.push((i + 1) + '. Cód. ' + it.code + ' — ' + it.descricao + ': *' + it.count + '* (' + fmtDec(it.share, 0) + '%)');
    });
    var p1 = view.leaders.filter(function (l) { return l.tier === 'P1'; }).slice(0, 3);
    if (p1.length) {
      lines.push('', '*Ação Imediata (P1 · 24h):*');
      p1.forEach(function (l) {
        lines.push('• ' + l.name + ' (' + (l.frentesList[0] || '—') + '): ' + l.crit + ' crít., ' + fmtDec(l.succPct, 0) + '% suc., ' + l.pendingJust + ' s/ just.');
      });
    }
    lines.push('', 'Integridade da base: ' + view.integrity.score + '% · Emitido em ' + fmtDateTimeNow());
    return lines.join('\n');
  }

  function buildLeaderWhatsapp(leader) {
    return [
      'Olá, *' + leader.name + '*! Tudo bem?',
      'Segue o alinhamento do *Chamados Críticos Flow* (' + fmtDateBr(state.dateFrom) + ' a ' + fmtDateBr(state.dateTo) + '):',
      '',
      '• Prioridade: *' + leader.tierLabel + '* (SLA ' + leader.sla + ')',
      '• Frente(s): ' + (leader.frentesList.join(', ') || '—'),
      '• Volume: *' + leader.total + '* chamados | Críticos: *' + leader.crit + '* | Sucesso: *' + fmtDec(leader.succPct, 0) + '%*',
      '• Pendências s/ justificativa: *' + leader.pendingJust + '*',
      '• Principal ofensor: *Cód. ' + leader.topCode.code + ' — ' + leader.topCode.desc + '* (' + leader.topCode.count + '×)',
      (leader.topFrotas.length ? '• Frotas em foco: ' + leader.topFrotas.join(', ') : ''),
      '',
      '*Ação sugerida:* ' + leader.recommendation,
      (leader.note ? '*Observação:* ' + leader.note : ''),
      '',
      'Qualquer apoio da Torre de Controle, estamos à disposição.'
    ].filter(Boolean).join('\n');
  }

  /* ========================================================================
     WORKSPACE DOM & EVENT DELEGATION
     ======================================================================== */
  function updateJumpnavActive() {
    if (!dom.workspace) return;
    var nav = dom.workspace.querySelector('.bp360-jumpnav');
    if (!nav) return;
    var links = Array.from(nav.querySelectorAll('a[data-sec]'));
    if (!links.length) return;
    var rootRect = dom.workspace.getBoundingClientRect();
    var activeId = links[0].getAttribute('data-sec');
    for (var i = 0; i < links.length; i++) {
      var sid = links[i].getAttribute('data-sec');
      var el = dom.workspace.querySelector('#' + sid);
      if (!el) continue;
      var topRel = el.getBoundingClientRect().top - rootRect.top;
      if (topRel <= 130) activeId = sid;
    }
    links.forEach(function (a) {
      a.classList.toggle('is-active', a.getAttribute('data-sec') === activeId);
    });
  }

  function ensureWorkspace() {
    if (dom.workspace) return dom.workspace;
    var sec = document.createElement('section');
    sec.setAttribute(WORKSPACE_ATTR, 'true');
    sec.setAttribute('data-testid', 'boletim-360-workspace');
    sec.setAttribute('aria-label', 'Chamados Críticos Flow');
    sec.className = 'bp360-root';
    sec.hidden = true;

    sec.addEventListener('click', onWorkspaceClick);
    sec.addEventListener('change', onWorkspaceChange);
    sec.addEventListener('input', onWorkspaceInput);
    var scrollRaf = false;
    sec.addEventListener('scroll', function () {
      if (scrollRaf) return;
      scrollRaf = true;
      window.requestAnimationFrame(function () {
        scrollRaf = false;
        updateJumpnavActive();
      });
    }, { passive: true });

    dom.workspace = sec;

    // Hidden file input for CSV/JSON import
    var fi = document.createElement('input');
    fi.type = 'file';
    fi.accept = '.csv,.json,text/csv,application/json';
    fi.style.display = 'none';
    fi.addEventListener('change', function () {
      if (fi.files && fi.files[0]) handleFileImport(fi.files[0]);
      fi.value = '';
    });
    document.body.appendChild(fi);
    dom.fileInput = fi;

    return sec;
  }

  function render() {
    if (!dom.workspace) return;
    resolveTheme();
    dom.workspace.setAttribute('data-bp360-theme', state.resolvedTheme);

    var focusedId = document.activeElement && dom.workspace.contains(document.activeElement)
      ? document.activeElement.id
      : '';
    var selStart = focusedId === 'bp360-search' ? document.activeElement.selectionStart : null;
    var scrollTop = dom.workspace.scrollTop;

    currentViewCache = computeFullView();
    dom.workspace.innerHTML = renderReportHtml(currentViewCache);
    dom.workspace.scrollTop = scrollTop;
    updateJumpnavActive();

    if (focusedId === 'bp360-search') {
      var inp = document.getElementById('bp360-search');
      if (inp) {
        inp.focus();
        if (selStart != null) {
          try { inp.setSelectionRange(selStart, selStart); } catch (e) {}
        }
      }
    }
  }

  function onWorkspaceClick(e) {
    var target = e.target;
    if (!(target instanceof Element)) return;

    // Sticky page-tab navigation
    var jumpLink = target.closest('.bp360-jumpnav a[data-sec]');
    if (jumpLink) {
      e.preventDefault();
      var secId = jumpLink.getAttribute('data-sec');
      var secEl = dom.workspace.querySelector('#' + secId);
      if (secEl) {
        secEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        var allLinks = dom.workspace.querySelectorAll('.bp360-jumpnav a[data-sec]');
        Array.from(allLinks).forEach(function (a) {
          a.classList.toggle('is-active', a === jumpLink);
        });
      }
      return;
    }

    // Export dropdown item
    var expBtn = target.closest('[data-export]');
    if (expBtn) {
      e.stopPropagation();
      var kind = expBtn.getAttribute('data-export');
      state.exportMenuOpen = false;
      var menu = dom.workspace.querySelector('.bp360-dropdown-menu');
      if (menu) menu.hidden = true;
      var view = currentViewCache || computeFullView();
      if (kind === 'html') exportStandaloneHtml(view);
      else if (kind === 'print-a4') exportPrintA4(view, 'portrait');
      else if (kind === 'print-a4-landscape') exportPrintA4(view, 'landscape');
      else if (kind === 'bobina-210') exportBobina(view, 210);
      else if (kind === 'bobina-108') exportBobina(view, 108);
      else if (kind === 'bobina-80') exportBobina(view, 80);
      else if (kind === 'bobina-58') exportBobina(view, 58);
      else if (kind === 'csv') exportCsv(view);
      else if (kind === 'whatsapp') copyToClipboard(buildWhatsappSummary(view), 'Resumo executivo copiado para o WhatsApp.');
      return;
    }

    // Close export dropdown if clicking outside it
    if (state.exportMenuOpen && !target.closest('.bp360-dropdown')) {
      state.exportMenuOpen = false;
      var m = dom.workspace.querySelector('.bp360-dropdown-menu');
      if (m) m.hidden = true;
    }

    // General actions
    var actEl = target.closest('[data-action]');
    if (actEl) {
      var act = actEl.getAttribute('data-action');
      if (act === 'toggle-export') {
        state.exportMenuOpen = !state.exportMenuOpen;
        var dm = dom.workspace.querySelector('.bp360-dropdown-menu');
        if (dm) dm.hidden = !state.exportMenuOpen;
        actEl.setAttribute('aria-expanded', String(state.exportMenuOpen));
      } else if (act === 'refresh') {
        refreshData(false);
      } else if (act === 'import') {
        if (dom.fileInput) dom.fileInput.click();
      } else if (act === 'load-demo') {
        state.period = '7d';
        applyDataset(generateDemoBundle(), 'Modo Demonstração', 'demo', Date.now(), false);
      } else if (act === 'toggle-theme') {
        e.preventDefault();
        e.stopPropagation();
        var curTheme = (dom.workspace && dom.workspace.getAttribute('data-bp360-theme')) || state.resolvedTheme;
        var next = curTheme === 'dark' ? 'light' : 'dark';
        state.themeOverride = next;
        state.resolvedTheme = next;
        writeStorage(THEME_OVERRIDE_KEY, next);
        render();
      } else if (act === 'clear-all') {
        state.frente = 'ALL';
        state.turno = 'ALL';
        state.turma = 'ALL';
        state.impacto = 'ALL';
        state.canal = 'ALL';
        state.controlador = 'ALL';
        state.quickKpi = 'NONE';
        state.search = '';
        state.auditPage = 1;
        render();
      } else if (act === 'open-integrity') {
        openIntegrityModal(currentViewCache || computeFullView());
      } else if (act === 'toggle-audit') {
        state.auditOpen = !state.auditOpen;
        render();
      }
      return;
    }

    // Filter by controller button (toggle)
    var fCtrl = target.closest('[data-filter-controller]');
    if (fCtrl) {
      e.stopPropagation();
      var ck = fCtrl.getAttribute('data-filter-controller');
      state.controlador = state.controlador === ck ? 'ALL' : ck;
      state.auditPage = 1;
      render();
      return;
    }

    // Clear single filter chip
    var clr = target.closest('[data-clear-filter]');
    if (clr) {
      var fk = clr.getAttribute('data-clear-filter');
      if (fk === 'search') state.search = '';
      else if (fk === 'quickKpi') state.quickKpi = 'NONE';
      else state[fk] = 'ALL';
      state.auditPage = 1;
      render();
      return;
    }

    // Period quick segment
    var per = target.closest('[data-period]');
    if (per) {
      state.period = per.getAttribute('data-period');
      syncDateRangeForPreset();
      state.auditPage = 1;
      render();
      return;
    }

    // Trend toggle
    var trBtn = target.closest('[data-trend]');
    if (trBtn) {
      state.trendMode = trBtn.getAttribute('data-trend');
      render();
      return;
    }

    // Action plan tier filter
    var afBtn = target.closest('[data-action-filter]');
    if (afBtn) {
      state.actionFilter = afBtn.getAttribute('data-action-filter');
      render();
      return;
    }

    // Leader WhatsApp copy
    var waBtn = target.closest('[data-leader-wa]');
    if (waBtn && currentViewCache) {
      var lk = waBtn.getAttribute('data-leader-wa');
      var ld = currentViewCache.leaders.find(function (x) { return x.key === lk; });
      if (ld) copyToClipboard(buildLeaderWhatsapp(ld), 'Mensagem copiada para ' + ld.name + '.');
      return;
    }

    // KPI cross-filter
    var kpiEl = target.closest('[data-kpi]');
    if (kpiEl) {
      var kk = kpiEl.getAttribute('data-kpi');
      state.quickKpi = (kk === 'NONE' || state.quickKpi === kk) ? 'NONE' : kk;
      state.auditPage = 1;
      render();
      return;
    }

    // Escala 6x2 Turma tile filter
    var tmEl = target.closest('[data-turma]');
    if (tmEl) {
      var tv = tmEl.getAttribute('data-turma');
      state.turma = state.turma === tv ? 'ALL' : tv;
      state.auditPage = 1;
      render();
      return;
    }

    // Audit table sort
    var sortEl = target.closest('[data-sort]');
    if (sortEl) {
      var sk = sortEl.getAttribute('data-sort');
      if (state.auditSortKey === sk) state.auditSortDir = state.auditSortDir === 'asc' ? 'desc' : 'asc';
      else { state.auditSortKey = sk; state.auditSortDir = sk === 'datetime' ? 'desc' : 'asc'; }
      render();
      return;
    }

    // Pagination
    var pgEl = target.closest('[data-page]');
    if (pgEl) {
      var dir = pgEl.getAttribute('data-page');
      state.auditPage = dir === 'prev' ? Math.max(1, state.auditPage - 1) : state.auditPage + 1;
      render();
      return;
    }

    // Drill-down Raio-X (avoid triggering when interacting with select/input)
    if (target.closest('select, input')) return;
    var drillEl = target.closest('[data-drill]');
    if (drillEl) {
      handleDrill(drillEl.getAttribute('data-drill'), drillEl.getAttribute('data-drill-val'));
    }
  }

  function onWorkspaceChange(e) {
    var el = e.target;
    if (!(el instanceof Element)) return;
    var id = el.id;
    if (id === 'bp360-date-from') {
      state.period = 'custom';
      state.dateFrom = el.value;
      state.auditPage = 1;
      render();
    } else if (id === 'bp360-date-to') {
      state.period = 'custom';
      state.dateTo = el.value;
      state.auditPage = 1;
      render();
    } else if (id === 'bp360-filter-controlador') {
      state.controlador = el.value;
      state.auditPage = 1;
      render();
    } else if (id === 'bp360-filter-frente') {
      state.frente = el.value;
      state.auditPage = 1;
      render();
    } else if (id === 'bp360-filter-turno') {
      state.turno = el.value;
      state.auditPage = 1;
      render();
    } else if (id === 'bp360-filter-impacto') {
      state.impacto = el.value;
      state.auditPage = 1;
      render();
    } else if (id === 'bp360-filter-canal') {
      state.canal = el.value;
      state.auditPage = 1;
      render();
    } else if (id === 'bp360-page-size') {
      state.auditPageSize = Number(el.value) || 25;
      state.auditPage = 1;
      render();
    } else if (el.hasAttribute('data-leader-status')) {
      var lk = el.getAttribute('data-leader-status');
      var prev = state.actionStatuses[lk] || {};
      state.actionStatuses[lk] = { status: el.value, note: prev.note || '', updatedAt: Date.now() };
      el.setAttribute('data-status', el.value);
      writeStorage(ACTION_STATUS_KEY, JSON.stringify(state.actionStatuses));
      showToast('Status de tratativa atualizado.');
    }
  }

  function onWorkspaceInput(e) {
    var el = e.target;
    if (!(el instanceof Element)) return;
    if (el.id === 'bp360-search') {
      var val = el.value;
      clearTimeout(lastSearchDebounce);
      lastSearchDebounce = setTimeout(function () {
        state.search = val;
        state.auditPage = 1;
        render();
      }, 180);
    } else if (el.hasAttribute('data-leader-note')) {
      var lk = el.getAttribute('data-leader-note');
      var prev = state.actionStatuses[lk] || {};
      state.actionStatuses[lk] = { status: prev.status || 'pendente', note: el.value, updatedAt: Date.now() };
      writeStorage(ACTION_STATUS_KEY, JSON.stringify(state.actionStatuses));
    }
  }

  /* ========================================================================
     SIDEBAR INJECTION & ROUTING (#boletim-executivo-360)
     Matches the exact non-destructive pattern used by #gestao-ordens
     ======================================================================== */
  function findHostMain() {
    var mains = document.querySelectorAll('main');
    for (var i = 0; i < mains.length; i++) {
      if (!mains[i].hasAttribute(WORKSPACE_ATTR) && !mains[i].hasAttribute('data-bp-orders-workspace')) {
        return mains[i];
      }
    }
    return null;
  }

  function attachWorkspaceToHost() {
    var hostMain = findHostMain();
    var ws = ensureWorkspace();
    if (!hostMain) return false;

    // Ensure Gestão de Ordens workspace stays hidden if switching directly from it
    var ordersWs = document.querySelector('[data-bp-orders-workspace]');
    if (ordersWs && !ordersWs.hidden) ordersWs.hidden = true;

    if (dom.hiddenMain && dom.hiddenMain !== hostMain) {
      dom.hiddenMain.style.display = dom.hiddenMainPrevDisplay;
    }
    if (dom.hiddenMain !== hostMain) {
      dom.hiddenMain = hostMain;
      dom.hiddenMainPrevDisplay = hostMain.style.display === 'none' ? '' : hostMain.style.display;
      hostMain.style.display = 'none';
    } else if (hostMain.style.display !== 'none') {
      hostMain.style.display = 'none';
    }

    var parent = hostMain.parentElement;
    if (parent && (ws.parentElement !== parent || ws.previousElementSibling !== hostMain)) {
      hostMain.insertAdjacentElement('afterend', ws);
    }
    ws.hidden = false;
    return true;
  }

  function updateNavActiveState() {
    document.querySelectorAll('a[' + NAV_ATTR + '="true"]').forEach(function (a) {
      if (state.isOpen) {
        a.setAttribute('data-bp360-active', 'true');
        a.setAttribute('aria-current', 'page');
      } else {
        a.removeAttribute('data-bp360-active');
        a.removeAttribute('aria-current');
      }
    });
  }

  function closeMobileSidebarIfOpen() {
    if (window.innerWidth >= 1024) return;
    var closeBtn = document.querySelector('aside[data-testid="sidebar"] [data-testid="sidebar-close-mobile"]');
    if (closeBtn && typeof closeBtn.click === 'function') {
      closeBtn.click();
    }
  }

  function openWorkspace(pushHistory) {
    if (pushHistory && window.location.hash !== HASH) {
      try {
        var u = new URL(window.location.href);
        u.hash = HASH.slice(1);
        window.history.pushState({ bpBoletim360: true }, '', u.toString());
      } catch (e) {
        window.location.hash = HASH;
      }
    }
    state.isOpen = true;
    document.body.classList.add('bp360-open');
    ensureWorkspace();
    attachWorkspaceToHost();
    updateNavActiveState();
    closeMobileSidebarIfOpen();
    render();
    refreshData(true);
  }

  function closeWorkspace(clearHash, keepMainHidden) {
    if (clearHash && window.location.hash === HASH) {
      try {
        var u = new URL(window.location.href);
        u.hash = '';
        window.history.replaceState({}, '', u.toString());
      } catch (e) {}
    }
    state.isOpen = false;
    document.body.classList.remove('bp360-open');
    state.exportMenuOpen = false;
    closeModal();
    if (dom.workspace) dom.workspace.hidden = true;
    if (dom.hiddenMain) {
      if (!keepMainHidden) dom.hiddenMain.style.display = dom.hiddenMainPrevDisplay;
      dom.hiddenMain = null;
      dom.hiddenMainPrevDisplay = '';
    }
    updateNavActiveState();
  }

  function injectSidebarItem() {
    var sidebars = document.querySelectorAll('aside[data-testid="sidebar"]');
    sidebars.forEach(function (aside) {
      var nav = aside.querySelector('nav');
      if (!nav) return;

      // Anchor inside "Relatórios Gerenciais" right before Consolidado Mensal, or after Relatório Executivo
      var anchorBefore =
        nav.querySelector('a[data-testid="nav-rel-consolidado"]') ||
        nav.querySelector('a[href="/relatorios/consolidado"]');
      var anchorAfter =
        nav.querySelector('a[data-testid="nav-relatorio"]') ||
        nav.querySelector('a[href="/relatorio"]') ||
        nav.querySelector('a[data-testid="nav-dashboard"]');

      var sampleLink = Array.from(nav.querySelectorAll('a')).find(function (a) {
        return !a.hasAttribute(NAV_ATTR) &&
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
        link.setAttribute('data-testid', 'nav-boletim-360');
        link.setAttribute('href', HASH);
        link.setAttribute('aria-label', 'Chamados Críticos Flow');
        link.innerHTML =
          '<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>' +
          '<path d="m9 12 2 2 4-4"/>' +
          '</svg>' +
          '<span class="flex-1">Chamados Críticos Flow</span>' +
          '<span class="bp360-nav-pill">BI</span>';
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

    updateNavActiveState();
    if (window.location.hash === HASH) {
      if (!state.isOpen) openWorkspace(false);
      else attachWorkspaceToHost();
    }
  }

  function scheduleSync() {
    if (rafScheduled) return;
    rafScheduled = true;
    window.requestAnimationFrame(function () {
      rafScheduled = false;
      injectSidebarItem();
    });
  }

  function bindGlobalListeners() {
    // Capture phase clicks to cooperate cleanly with React Router and #gestao-ordens
    document.addEventListener('click', function (e) {
      var target = e.target;
      if (!(target instanceof Element)) return;

      if (target.closest('a[' + NAV_ATTR + '="true"]')) {
        e.preventDefault();
        var fromOrders = window.location.hash === '#gestao-ordens';
        if (fromOrders) {
          // Let #gestao-ordens capture handler run first to restore <main> and clear its state
          setTimeout(function () { openWorkspace(true); }, 0);
        } else {
          e.stopPropagation();
          openWorkspace(true);
        }
        return;
      }

      if (state.isOpen) {
        var clickedOrders = target.closest('a[data-bp-orders-navigation]');
        if (clickedOrders) {
          var ordersWs = document.querySelector('[data-bp-orders-workspace]');
          var ordersAlreadyOpen = Boolean(ordersWs && !ordersWs.hidden);
          closeWorkspace(false, ordersAlreadyOpen);
          return;
        }
        var clickedOtherNav = target.closest('aside[data-testid="sidebar"] nav a, aside[data-testid="sidebar"] nav button');
        if (clickedOtherNav) {
          closeWorkspace(true, false);
        }
      }
    }, true);

    document.addEventListener('keydown', function (e) {
      if (!state.isOpen || e.key !== 'Escape') return;
      if (state.exportMenuOpen) {
        e.preventDefault();
        e.stopPropagation();
        state.exportMenuOpen = false;
        var dm = dom.workspace && dom.workspace.querySelector('.bp360-dropdown-menu');
        if (dm) dm.hidden = true;
        return;
      }
      if (state.modal) {
        e.preventDefault();
        e.stopPropagation();
        closeModal();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      closeWorkspace(true, false);
    }, true);

    var onRouteChange = function () {
      if (window.location.hash === HASH) {
        openWorkspace(false);
      } else if (state.isOpen) {
        var switchingToOrders = window.location.hash === '#gestao-ordens';
        closeWorkspace(false, switchingToOrders);
      }
    };
    window.addEventListener('hashchange', onRouteChange);
    window.addEventListener('popstate', onRouteChange);

    // Sync theme changes made in the host app
    var htmlObs = new MutationObserver(function () {
      if (state.isOpen && state.themeOverride === 'auto') {
        var prev = state.resolvedTheme;
        if (resolveTheme() !== prev) render();
      }
    });
    htmlObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });

    // Watch for React sidebar mount / re-render
    var bodyObs = new MutationObserver(scheduleSync);
    bodyObs.observe(document.body, { childList: true, subtree: true });

    // Cross-tab localStorage updates
    window.addEventListener('storage', function (e) {
      if (e.key === CACHE_LS_KEY && state.isOpen && state.sourceKind !== 'import') {
        refreshData(true);
      }
    });
  }

  /* ========================================================================
     PUBLIC API & BOOTSTRAP
     ======================================================================== */
  window.BPBoletim360 = {
    version: REPORT_VERSION,
    open: function () { openWorkspace(true); },
    close: function () { closeWorkspace(true, false); },
    refresh: function () { return refreshData(false); },
    loadDemo: function () {
      state.period = '7d';
      applyDataset(generateDemoBundle(), 'Modo Demonstração', 'demo', Date.now(), false);
    },
    loadRows: function (rows, label) {
      state.period = 'all';
      applyDataset({ chamados: rows || [] }, label || 'Base externa', 'import', Date.now(), false);
    },
    getSnapshot: function () {
      return currentViewCache || computeFullView();
    },
    buildPrintHtml: function (orientation) {
      var view = currentViewCache || computeFullView();
      return Promise.all([collectStylesheetText(), loadLogoDataUrl()]).then(function (res) {
        return buildPrintDocumentHtml(view, orientation || 'portrait', res[0] || '', res[1] || '');
      });
    }
  };

  installFetchInterceptor();

  function boot() {
    bindGlobalListeners();
    injectSidebarItem();
    // Warm up live cache gently in background
    refreshData(true);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
