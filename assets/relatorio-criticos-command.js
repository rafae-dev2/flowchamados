/* ==========================================================================
   Branco Peres · Dossiê de Chamados Críticos
   Dados ao vivo (Supabase REST) · motor analítico · SVG · dossiê · CSV
   ========================================================================== */
(function () {
  'use strict';

  /* ---------------------------------------------------------------------- */
  /* Configuração                                                           */
  /* ---------------------------------------------------------------------- */
  const CFG = {
    url: 'https://ghujwfgwxjbbwevppqhs.supabase.co',
    key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdodWp3Zmd3eGpiYndldnBwcWhzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU5ODA4NjUsImV4cCI6MjEwMTU1Njg2NX0.pocbAQ0sG5HGPbtVn8qfD7RgGY2lJs_PYRR4m24vOq0',
    pageSize: 1000,
    timeout: 25000,
    themeKey: 'bp-criticos-theme'
  };

  const SCOPES = {
    crit: { label: 'Somente Críticos', noun: 'críticos' },
    critfail: { label: 'Críticos + Sem Sucesso', noun: 'críticos ou sem sucesso' },
    all: { label: 'Base Completa', noun: 'chamados' }
  };

  const ERROS = [
    { key: 'CRITICO', label: 'Crítico', cls: 'crit' },
    { key: 'ERRO OPERACIONAL', label: 'Erro Operacional', cls: 'erro' },
    { key: 'DIVERGENTE', label: 'Divergente', cls: 'div' },
    { key: 'INCOERENTE', label: 'Incoerente', cls: 'inc' },
    { key: 'NENHUM', label: 'Nenhum', cls: 'none' },
    { key: 'NA', label: 'Não classificado', cls: 'na' }
  ];

  const CANAIS = {
    RADIO: 'Rádio',
    PESSOALMENTE: 'Pessoalmente',
    WHATSAPP: 'WhatsApp',
    TELEFONE: 'Telefone',
    NA: 'Não informado'
  };

  const TURNOS = ['A', 'B', 'C'];

  const ENTITY = {
    frota: { tab: 'Frotas', one: 'Frota', field: 'frota' },
    operador: { tab: 'Operadores', one: 'Operador', field: 'operadorK' },
    lider: { tab: 'Líderes', one: 'Líder', field: 'liderK' },
    usuario: { tab: 'Controladores COA', one: 'Controlador COA', field: 'usuarioK' }
  };

  const FILTER_LABELS = {
    frente: 'Frente', turno: 'Turno', erro: 'Tipo de erro', canal: 'Canal',
    sucesso: 'Sucesso', q: 'Busca', causa: 'Causa', hora: 'Hora', dia: 'Dia'
  };

  function emptyFilters() {
    return { frente: '', turno: '', erro: '', canal: '', sucesso: '', q: '', causa: '', hora: '', dia: '' };
  }

  const state = {
    rows: [],
    turmas: [],
    labels: { frota: new Map(), operadorK: new Map(), liderK: new Map(), usuarioK: new Map(), causaK: new Map(), frente: new Map() },
    loadedAt: null,
    loading: false,
    minDay: 0,
    maxDay: 0,
    scope: 'crit',
    preset: 'all',
    from: '',
    to: '',
    f: emptyFilters(),
    sort: { key: 'data', dir: 'desc' },
    page: 1,
    perPage: 25,
    tab: 'frota',
    radarAll: false,
    printWidth: 0,
    drawer: null
  };

  /* ---------------------------------------------------------------------- */
  /* Utilidades                                                             */
  /* ---------------------------------------------------------------------- */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
  }
  const h = escapeHtml;

  function clean(value) {
    return value === null || value === undefined ? '' : String(value).replace(/\s+/g, ' ').trim();
  }
  function norm(value) {
    return clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  }

  const nfInt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
  const fmtInt = (n) => nfInt.format(n || 0);
  const ratio = (a, b) => (b ? a / b : 0);
  const fmtPct = (r) => (r === null ? '—' : nf1.format(r * 100) + '%');
  const plural = (n, one, many) => fmtInt(n) + ' ' + (n === 1 ? one : many);

  function fmtDur(minutes) {
    const total = Math.round(minutes || 0);
    if (!total) return minutes > 0 ? '<1m' : '0m';
    const hours = Math.floor(total / 60);
    const mins = total % 60;
    if (!hours) return mins + 'm';
    return fmtInt(hours) + 'h ' + String(mins).padStart(2, '0') + 'm';
  }

  function isoToDay(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000) : null;
  }
  const dayToIso = (day) => new Date(day * 86400000).toISOString().slice(0, 10);
  function fmtDay(day) {
    if (day === null || !Number.isFinite(day)) return '—';
    const p = dayToIso(day).split('-');
    return p[2] + '/' + p[1] + '/' + p[0];
  }
  const fmtDayShort = (day) => fmtDay(day).slice(0, 5);

  function countBy(list, keyFn) {
    const map = new Map();
    for (const item of list) {
      const key = keyFn(item);
      if (key === '' || key === null || key === undefined) continue;
      map.set(key, (map.get(key) || 0) + 1);
    }
    return map;
  }
  function topEntry(map) {
    let best = null;
    for (const entry of map) if (!best || entry[1] > best[1]) best = entry;
    return best;
  }

  function toast(message) {
    const el = $('#toast');
    el.textContent = message;
    el.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { el.hidden = true; }, 3600);
  }

  /* Ícones de traço fino, mesma família (viewBox 20, stroke 1.5 via CSS). */
  const icon = (d, cls) => '<svg class="ico' + (cls ? ' ' + cls : '') + '" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="' + d + '"/></svg>';
  const ICONS = {
    up: icon('M10 16V4M5.5 8.5 10 4l4.5 4.5', 'ico--sm'),
    down: icon('M10 4v12M5.5 11.5 10 16l4.5-4.5', 'ico--sm'),
    close: icon('m5.5 5.5 9 9M14.5 5.5l-9 9', 'ico--sm'),
    first: icon('m10 5-5 5 5 5M15.5 5l-5 5 5 5'),
    prev: icon('m12.5 5-5 5 5 5'),
    next: icon('m7.5 5 5 5-5 5'),
    last: icon('m4.5 5 5 5-5 5M10 5l5 5-5 5')
  };

  /* ---------------------------------------------------------------------- */
  /* Camada de dados                                                        */
  /* ---------------------------------------------------------------------- */
  async function request(path, extraHeaders) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CFG.timeout);
    try {
      const response = await fetch(CFG.url + path, {
        headers: Object.assign({ apikey: CFG.key, Authorization: 'Bearer ' + CFG.key }, extraHeaders || {}),
        signal: controller.signal,
        cache: 'no-store'
      });
      if (response.status === 416) return { data: [], total: null };
      if (!response.ok) throw new Error('O servidor respondeu HTTP ' + response.status);
      const range = response.headers.get('content-range') || '';
      const totalMatch = /\/(\d+)$/.exec(range);
      return { data: await response.json(), total: totalMatch ? Number(totalMatch[1]) : null };
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('Tempo de resposta esgotado');
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchAllChamados(onProgress) {
    const rows = [];
    let total = null;
    for (;;) {
      const start = rows.length;
      const page = await request('/rest/v1/chamados?select=*&order=data.desc,hora.desc,id.desc', {
        'Range-Unit': 'items',
        Range: start + '-' + (start + CFG.pageSize - 1),
        Prefer: 'count=exact'
      });
      if (!Array.isArray(page.data)) throw new Error('Resposta inesperada do servidor');
      if (page.total !== null) total = page.total;
      rows.push(...page.data);
      onProgress(rows.length, total);
      if (!page.data.length) break;
      if (total !== null ? rows.length >= total : page.data.length < CFG.pageSize) break;
    }
    const seen = new Set();
    return rows.filter((row) => {
      if (row.id === null || row.id === undefined) return true;
      if (seen.has(row.id)) return false;
      seen.add(row.id);
      return true;
    });
  }

  /* Duração no padrão "0 DIA(S) 00: 37: 00" -> minutos. Usa a maior ocorrência. */
  const DURATION_RE = /(\d+)\s*DIA\s*(?:\(\s*S\s*\)|S)?\s*(\d{1,3})\s*:\s*(\d{1,2})(?:\s*:\s*(\d{1,2}))?/gi;
  function parseDuration(text) {
    if (!text) return 0;
    let best = 0;
    for (const m of String(text).matchAll(DURATION_RE)) {
      const value = Number(m[1]) * 1440 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4] || 0) / 60;
      if (value > best) best = value;
    }
    return best;
  }

  /* Mesmo nome com grafias diferentes (caixa, acento, espaços) vira uma única chave. */
  function canonical(field, value) {
    const label = clean(value);
    if (!label) return { key: '', label: '' };
    const key = norm(label);
    const map = state.labels[field];
    if (!map.has(key)) map.set(key, label);
    return { key, label: map.get(key) };
  }

  function normalizeRecord(raw, index) {
    const frota = canonical('frota', raw.frota);
    const operador = canonical('operadorK', raw.operador);
    const lider = canonical('liderK', raw.lider);
    const usuario = canonical('usuarioK', raw.usuario);
    const causa = canonical('causaK', clean(raw.descricao) || 'Sem descrição');
    const frente = canonical('frente', clean(raw.frente) || 'Não informada');

    const erroNorm = norm(raw.erro_operacional);
    const erro = ERROS.find((e) => e.key === erroNorm) || ERROS[ERROS.length - 1];

    const canalNorm = norm(raw.comunicacao);
    const canal = Object.prototype.hasOwnProperty.call(CANAIS, canalNorm) ? canalNorm : 'NA';

    const sucessoNorm = norm(raw.sucesso);
    const sucesso = sucessoNorm === 'SIM' || sucessoNorm === 'NAO' ? sucessoNorm : '';

    const turnoMatch = /^(?:TURNO |TURMA )?([ABC])$/.exec(norm(raw.turno));

    const horaTxt = clean(raw.hora);
    const horaMatch = /^(\d{1,2}):(\d{2})/.exec(horaTxt);
    let hora = raw.hora_num === null || raw.hora_num === undefined || raw.hora_num === '' ? NaN : Number(raw.hora_num);
    if (!(Number.isInteger(hora) && hora >= 0 && hora <= 23)) {
      hora = horaMatch && Number(horaMatch[1]) <= 23 ? Number(horaMatch[1]) : null;
    }
    const minuteOfDay = horaMatch ? Number(horaMatch[1]) * 60 + Number(horaMatch[2]) : (hora || 0) * 60;

    const day = isoToDay(raw.data);
    const observacoes = raw.observacoes === null || raw.observacoes === undefined ? '' : String(raw.observacoes).trim();

    const record = {
      k: String(index),
      id: clean(raw.id),
      frota: frota.key,
      frotaL: frota.label,
      operadorK: operador.key,
      operador: operador.label,
      liderK: lider.key,
      lider: lider.label,
      usuarioK: usuario.key,
      usuario: usuario.label,
      causaK: causa.key,
      causa: causa.label,
      frente: frente.label,
      erro: erro.key,
      erroL: erro.label,
      canal,
      canalL: CANAIS[canal],
      sucesso,
      sucessoL: sucesso === 'NAO' ? 'NÃO' : sucesso || '—',
      turno: turnoMatch ? turnoMatch[1] : '',
      hora,
      horaL: horaMatch ? horaMatch[1].padStart(2, '0') + ':' + horaMatch[2] : '—',
      day,
      stamp: (day || 0) * 1440 + minuteOfDay,
      cargo: clean(raw.cargo),
      codigo: clean(raw.codigo),
      impactante: clean(raw.impactante),
      justificativa: clean(raw.justificativa),
      diaBalanca: clean(raw.dia_balanca),
      observacoes,
      min: parseDuration(observacoes),
      crit: norm(raw.impactante) === 'CRITICO' || erroNorm === 'CRITICO'
    };
    record.hay = norm([record.frotaL, record.operador, record.lider, record.codigo, record.causa, record.observacoes].join(' | '));
    return record;
  }

  async function load() {
    if (state.loading) return;
    state.loading = true;
    const first = !state.loadedAt;
    setSync('loading', first ? 'Conectando à base…' : 'Atualizando…', 'Supabase · ao vivo');
    $('#btn-refresh').disabled = true;
    if (first) {
      $('#state-loading').hidden = false;
      $('#state-error').hidden = true;
    }

    try {
      const [rawRows, turmas] = await Promise.all([
        fetchAllChamados((loaded, total) => {
          setSync('loading', 'Carregando ' + fmtInt(loaded) + (total ? ' de ' + fmtInt(total) : '') + '…', 'Supabase · ao vivo');
        }),
        request('/rest/v1/turmas?select=*').then((r) => (Array.isArray(r.data) ? r.data : [])).catch(() => null)
      ]);

      Object.values(state.labels).forEach((map) => map.clear());
      state.rows = rawRows.map(normalizeRecord);
      if (turmas !== null) state.turmas = turmas;
      state.loadedAt = new Date();

      let min = Infinity;
      let max = -Infinity;
      for (const r of state.rows) {
        if (r.day === null) continue;
        if (r.day < min) min = r.day;
        if (r.day > max) max = r.day;
      }
      if (!Number.isFinite(min)) {
        min = max = Math.floor(Date.now() / 86400000);
      }
      state.minDay = min;
      state.maxDay = max;
      if (state.preset !== 'custom') applyPreset(state.preset);

      populateSelects();
      $('#state-loading').hidden = true;
      $('#state-error').hidden = true;
      $('#report').hidden = false;
      $('#btn-csv').disabled = false;
      $('#btn-print').disabled = false;
      const time = state.loadedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      setSync('live', plural(state.rows.length, 'chamado carregado', 'chamados carregados'),
        'Atualizado às ' + time + (turmas === null ? ' · líderes de turma indisponíveis' : ''));
      render();
    } catch (error) {
      console.error(error);
      if (first) {
        $('#state-loading').hidden = true;
        $('#state-error').hidden = false;
        $('#error-detail').textContent = error.message || 'Falha de rede';
        setSync('error', 'Sem conexão com a base', 'Nenhum dado carregado');
      } else {
        const time = state.loadedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        setSync('error', 'Falha ao atualizar', 'Exibindo dados das ' + time);
        toast('Não foi possível atualizar: ' + (error.message || 'falha de rede'));
      }
    } finally {
      state.loading = false;
      $('#btn-refresh').disabled = false;
    }
  }

  function setSync(status, title, detail) {
    $('#sync').dataset.state = status;
    $('#sync-title').textContent = title;
    $('#sync-detail').textContent = detail;
  }

  /* ---------------------------------------------------------------------- */
  /* Filtros                                                                */
  /* ---------------------------------------------------------------------- */
  function applyPreset(preset) {
    state.preset = preset;
    state.f.dia = '';
    const days = Number(preset);
    const from = preset === 'all' ? state.minDay : state.maxDay - days + 1;
    state.from = dayToIso(from);
    state.to = dayToIso(state.maxDay);
  }

  function inScope(record, scope) {
    if (scope === 'all') return true;
    if (scope === 'critfail') return record.crit || record.sucesso === 'NAO';
    return record.crit;
  }

  /* Aplica escopo, período e filtros; "skip" libera uma dimensão (filtro cruzado). */
  function select(options) {
    const o = options || {};
    const skip = o.skip || [];
    const scope = o.scope || state.scope;
    const from = o.from !== undefined ? o.from : isoToDay(state.from);
    const to = o.to !== undefined ? o.to : isoToDay(state.to);
    const f = state.f;
    const on = (key) => f[key] !== '' && !skip.includes(key);
    const terms = on('q') ? norm(f.q).split(' ').filter(Boolean) : [];
    const dia = on('dia') ? Number(f.dia) : null;

    return state.rows.filter((r) => {
      if (!inScope(r, scope)) return false;
      if (from !== null && (r.day === null || r.day < from)) return false;
      if (to !== null && (r.day === null || r.day > to)) return false;
      if (dia !== null && r.day !== dia) return false;
      if (on('frente') && r.frente !== f.frente) return false;
      if (on('turno') && r.turno !== f.turno) return false;
      if (on('erro') && r.erro !== f.erro) return false;
      if (on('canal') && r.canal !== f.canal) return false;
      if (on('sucesso') && r.sucesso !== f.sucesso) return false;
      if (on('causa') && r.causaK !== f.causa) return false;
      if (on('hora') && String(r.hora) !== f.hora) return false;
      return terms.every((t) => r.hay.includes(t));
    });
  }

  function setFilter(field, value) {
    state.f[field] = value;
    state.page = 1;
  }
  function toggleFilter(field, value) {
    setFilter(field, state.f[field] === value ? '' : value);
    render();
  }

  function filterValueLabel(field, value) {
    switch (field) {
      case 'erro': return (ERROS.find((e) => e.key === value) || {}).label || value;
      case 'canal': return CANAIS[value] || value;
      case 'sucesso': return value === 'NAO' ? 'NÃO' : value;
      case 'causa': return state.labels.causaK.get(value) || value;
      case 'hora': return String(value).padStart(2, '0') + 'h';
      case 'dia': return fmtDay(Number(value));
      default: return value;
    }
  }

  function populateSelects() {
    const fill = (id, field, options) => {
      const el = $(id);
      const current = state.f[field];
      const list = options.slice();
      if (current && !list.some((o) => o[0] === current)) list.push([current, filterValueLabel(field, current)]);
      el.innerHTML = '<option value="">Todos</option>' +
        list.map((o) => '<option value="' + h(o[0]) + '">' + h(o[1]) + '</option>').join('');
      el.value = current;
    };
    const unique = (fn) => Array.from(new Set(state.rows.map(fn))).filter(Boolean);

    fill('#f-frente', 'frente', unique((r) => r.frente).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })).map((v) => [v, v]));
    fill('#f-turno', 'turno', TURNOS.map((t) => [t, 'Turno ' + t]));
    const erros = new Set(unique((r) => r.erro));
    fill('#f-erro', 'erro', ERROS.filter((e) => erros.has(e.key)).map((e) => [e.key, e.label]));
    const canais = new Set(unique((r) => r.canal));
    fill('#f-canal', 'canal', Object.keys(CANAIS).filter((c) => canais.has(c)).map((c) => [c, CANAIS[c]]));
    fill('#f-sucesso', 'sucesso', [['SIM', 'SIM'], ['NAO', 'NÃO']]);
  }

  function syncControls() {
    ['frente', 'turno', 'erro', 'canal', 'sucesso'].forEach((field) => {
      const el = $('#f-' + field);
      const value = state.f[field];
      if (value && !Array.from(el.options).some((o) => o.value === value)) {
        el.add(new Option(filterValueLabel(field, value), value));
      }
      el.value = value;
    });
    const search = $('#f-q');
    if (document.activeElement !== search) search.value = state.f.q;
    $('#f-from').value = state.from;
    $('#f-to').value = state.to;
    $$('[data-act="scope"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.scope === state.scope)));
    $$('[data-act="preset"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.preset === state.preset)));
  }

  function renderChips() {
    const chips = Object.keys(state.f)
      .filter((key) => state.f[key] !== '')
      .map((key) => {
        const value = filterValueLabel(key, state.f[key]);
        return '<button type="button" class="chip" data-act="clear" data-field="' + key + '" aria-label="' +
          h('Remover filtro ' + FILTER_LABELS[key] + ': ' + value) + '">' +
          h(FILTER_LABELS[key]) + ' <b>' + h(value) + '</b> ' + ICONS.close + '</button>';
      });
    const changed = chips.length || state.scope !== 'crit' || state.preset !== 'all';
    $('#chips').innerHTML = chips.join('') +
      (changed ? '<button type="button" class="chips__clear" data-act="clear-all">Limpar tudo</button>' : '');
    const count = Object.values(state.f).filter((v) => v !== '').length;
    $('#filters-count').textContent = count ? ' (' + count + ')' : '';
  }

  function scopeDescription() {
    const parts = [
      SCOPES[state.scope].label,
      fmtDay(isoToDay(state.from)) + ' a ' + fmtDay(isoToDay(state.to))
    ];
    Object.keys(state.f).forEach((key) => {
      if (state.f[key] !== '') parts.push(FILTER_LABELS[key] + ': ' + filterValueLabel(key, state.f[key]));
    });
    return parts.join(' · ');
  }

  /* ---------------------------------------------------------------------- */
  /* Motor analítico                                                        */
  /* ---------------------------------------------------------------------- */
  function summarize(list) {
    const s = { n: list.length, crit: 0, yes: 0, no: 0, min: 0, withMin: 0, maxMin: 0, maxRec: null, last: null };
    for (const r of list) {
      if (r.crit) s.crit++;
      if (r.sucesso === 'SIM') s.yes++;
      if (r.sucesso === 'NAO') s.no++;
      if (r.min > 0) {
        s.withMin++;
        s.min += r.min;
        if (r.min > s.maxMin) { s.maxMin = r.min; s.maxRec = r; }
      }
      if (!s.last || r.stamp > s.last.stamp) s.last = r;
    }
    s.rate = s.n ? s.yes / s.n : null;
    return s;
  }

  /*
   * Índice de Criticidade (0–100), relativo ao maior valor do próprio ranking:
   * 40 volume de críticos · 20 reincidência (dias distintos) · 20 sem sucesso · 20 minutos excedidos.
   */
  function rank(list, field) {
    const groups = new Map();
    for (const r of list) {
      const key = r[field];
      if (!key) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    }
    const items = Array.from(groups, ([key, records]) => {
      const item = summarize(records);
      item.key = key;
      item.label = field === 'frente' ? key : state.labels[field].get(key) || key;
      item.days = new Set(records.filter((r) => r.crit || r.sucesso === 'NAO').map((r) => r.day)).size;
      const cause = topEntry(countBy(records, (r) => r.causaK));
      item.cause = cause ? state.labels.causaK.get(cause[0]) : '—';
      item.causeCount = cause ? cause[1] : 0;
      return item;
    });
    const max = (prop) => items.reduce((m, i) => Math.max(m, i[prop]), 0);
    const maxCrit = max('crit');
    const maxDays = max('days');
    const maxNo = max('no');
    const maxMin = max('min');
    for (const item of items) {
      item.score = Math.round(
        40 * ratio(item.crit, maxCrit) +
        20 * (maxDays > 1 ? Math.max(0, item.days - 1) / (maxDays - 1) : 0) +
        20 * ratio(item.no, maxNo) +
        20 * ratio(item.min, maxMin)
      );
    }
    return items.sort((a, b) => b.score - a.score || b.crit - a.crit || b.min - a.min || b.n - a.n);
  }

  /* Período anterior equivalente; sem histórico suficiente, compara os dias finais. */
  function comparison() {
    if (state.f.dia !== '') return null;
    const from = isoToDay(state.from);
    const to = isoToDay(state.to);
    if (from === null || to === null) return null;
    const length = to - from + 1;
    if (from - length >= state.minDay) {
      return {
        cur: select(),
        prev: select({ from: from - length, to: from - 1 }),
        label: 'vs. ' + length + 'd anteriores'
      };
    }
    const n = Math.min(30, Math.floor(length / 2));
    if (n < 1 || to - 2 * n + 1 < state.minDay) return null;
    return {
      cur: select({ from: to - n + 1, to }),
      prev: select({ from: to - 2 * n + 1, to: to - n }),
      label: 'últimos ' + n + 'd vs. ant.'
    };
  }

  function delta(cmp, metric, options) {
    const o = options || {};
    if (!cmp) return '<span class="delta">sem base comparável</span>';
    const cur = metric(cmp.cur);
    const prev = metric(cmp.prev);
    const note = '<span class="delta-note">' + h(cmp.label) + '</span>';
    if (cur === null || prev === null) return '<span class="delta">sem base</span>' + note;

    let diff;
    let text;
    if (o.points) {
      diff = (cur - prev) * 100;
      text = nf1.format(Math.abs(diff)) + ' p.p.';
    } else if (prev === 0) {
      diff = cur;
      text = cur ? 'antes zero' : '0%';
    } else {
      diff = ((cur - prev) / prev) * 100;
      text = nf1.format(Math.abs(diff)) + '%';
    }
    if (Math.abs(diff) < 0.05) return '<span class="delta">= estável</span>' + note;
    const good = o.upIsGood ? diff > 0 : diff < 0;
    return '<span class="delta delta--' + (good ? 'good' : 'bad') + '">' + (diff > 0 ? ICONS.up : ICONS.down) +
      '<span class="sr-only">' + (diff > 0 ? 'alta de ' : 'queda de ') + '</span>' + h(text) + '</span>' + note;
  }

  /* Agrupa o período em até ~30 pontos (dias ou blocos de N dias). */
  function buckets(list) {
    const from = isoToDay(state.from);
    const to = isoToDay(state.to);
    const length = Math.max(1, to - from + 1);
    const size = length > 45 ? Math.max(7, Math.ceil(length / 30)) : 1;
    const out = Array.from({ length: Math.ceil(length / size) }, () => []);
    for (const r of list) {
      const offset = to - r.day;
      if (r.day === null || offset < 0 || offset >= length) continue;
      out[out.length - 1 - Math.floor(offset / size)].push(r);
    }
    return out;
  }

  function sparkline(values, title) {
    const points = values.map((v, i) => [i, v]).filter((p) => p[1] !== null);
    if (points.length < 2) return '<svg class="spark" viewBox="0 0 120 34" aria-hidden="true"></svg>';
    const max = Math.max(...points.map((p) => p[1]), 0.0001);
    const x = (i) => (i / (values.length - 1)) * 120;
    const y = (v) => 32 - (v / max) * 29;
    const line = points.map((p, i) => (i ? 'L' : 'M') + x(p[0]).toFixed(1) + ' ' + y(p[1]).toFixed(1)).join('');
    const area = line + 'L' + x(points[points.length - 1][0]).toFixed(1) + ' 34L' + x(points[0][0]).toFixed(1) + ' 34Z';
    return '<svg class="spark" viewBox="0 0 120 34" preserveAspectRatio="none" role="img" aria-label="' + h(title) + '" data-tip="' + h(title) + '">' +
      '<path class="a" d="' + area + '"/><path class="l" vector-effect="non-scaling-stroke" d="' + line + '"/></svg>';
  }

  /* ---------------------------------------------------------------------- */
  /* KPIs                                                                   */
  /* ---------------------------------------------------------------------- */
  function kpiCard(o) {
    return '<article class="kpi' + (o.crit ? ' kpi--crit' : '') + '">' +
      '<h3 class="kpi__label">' + h(o.label) + '</h3>' +
      '<p class="kpi__value' + (o.text ? ' kpi__value--text' : '') + '">' + h(o.value) + '</p>' +
      '<p class="kpi__sub">' + o.sub + '</p>' +
      '<div class="kpi__foot">' + o.delta + o.spark + '</div></article>';
  }

  function renderKPIs(sel) {
    const s = summarize(sel);
    const cmp = comparison();
    const bk = buckets(sel);
    const grain = bk.length && isoToDay(state.to) - isoToDay(state.from) + 1 > 45 ? 'por bloco de dias' : 'por dia';
    const critList = sel.filter((r) => r.crit);

    // 1. Volume crítico
    const baseTotal = select({ scope: 'all' }).length;
    const card1 = kpiCard({
      crit: true,
      label: 'Chamados Críticos',
      value: fmtInt(s.crit),
      sub: '<strong>' + fmtPct(baseTotal ? s.crit / baseTotal : null) + '</strong> de ' + plural(baseTotal, 'chamado', 'chamados') + ' da base no período' +
        (state.scope === 'crit' ? '' : ' · ' + fmtInt(s.n) + ' no escopo'),
      delta: delta(cmp, (l) => l.filter((r) => r.crit).length),
      spark: sparkline(bk.map((b) => b.filter((r) => r.crit).length), 'Críticos ' + grain)
    });

    // 2. Efetividade de contato
    const card2 = kpiCard({
      label: 'Efetividade de Contato',
      value: fmtPct(s.rate),
      sub: '<strong class="' + (s.no ? 'bad' : '') + '">' + plural(s.no, 'chamado NÃO', 'chamados NÃO') + '</strong> sem sucesso · ' + fmtInt(s.yes) + ' SIM',
      delta: delta(cmp, (l) => summarize(l).rate, { points: true, upIsGood: true }),
      spark: sparkline(bk.map((b) => summarize(b).rate), 'Taxa de sucesso ' + grain)
    });

    // 3. Tempo excedido
    const card3 = kpiCard({
      label: 'Tempo Excedido Acumulado',
      value: fmtDur(s.min),
      text: true,
      sub: s.withMin
        ? 'Média ' + h(fmtDur(s.min / s.withMin)) + ' em ' + plural(s.withMin, 'chamado', 'chamados') + ' · pico ' +
          '<button type="button" class="link" data-act="record" data-k="' + h(s.maxRec.k) + '" data-fk="kpi-peak">' + h(fmtDur(s.maxMin)) + '</button>'
        : 'Nenhuma duração registrada nas observações',
      delta: delta(cmp, (l) => summarize(l).min),
      spark: sparkline(bk.map((b) => summarize(b).min), 'Minutos excedidos ' + grain)
    });

    // 4. Reincidência de frotas
    const fleetCounts = countBy(critList, (r) => r.frota);
    const recurring = Array.from(fleetCounts.values()).filter((v) => v >= 2).length;
    const top5 = Array.from(fleetCounts.values()).sort((a, b) => b - a).slice(0, 5).reduce((a, b) => a + b, 0);
    const recurringOf = (list) => Array.from(countBy(list.filter((r) => r.crit), (r) => r.frota).values()).filter((v) => v >= 2).length;
    const card4 = kpiCard({
      label: 'Frotas Reincidentes',
      value: fmtInt(recurring),
      sub: 'com 2+ críticos, de ' + fmtInt(fleetCounts.size) + ' frotas · Top 5 concentra <strong>' + fmtPct(critList.length ? top5 / critList.length : null) + '</strong>',
      delta: delta(cmp, recurringOf),
      spark: sparkline(bk.map((b) => new Set(b.filter((r) => r.crit && fleetCounts.get(r.frota) >= 2).map((r) => r.frota)).size), 'Frotas reincidentes ativas ' + grain)
    });

    // 5. Frente de maior pressão
    const fronts = rank(sel, 'frente').sort((a, b) => b.crit - a.crit || b.score - a.score);
    const front = fronts.find((f) => f.crit > 0);
    const shareOfFront = (list) => {
      const critical = list.filter((r) => r.crit);
      return critical.length && front ? critical.filter((r) => r.frente === front.key).length / critical.length : null;
    };
    const card5 = kpiCard({
      label: 'Frente de Maior Pressão',
      value: front ? front.label : '—',
      text: true,
      sub: front
        ? '<strong>' + fmtPct(ratio(front.crit, s.crit)) + '</strong> dos críticos (' + fmtInt(front.crit) + ') · índice de risco <strong>' + front.score + '/100</strong>'
        : 'Sem críticos na seleção',
      delta: delta(cmp, shareOfFront, { points: true }),
      spark: sparkline(bk.map((b) => (front ? b.filter((r) => r.crit && r.frente === front.key).length : 0)), 'Críticos da frente líder ' + grain)
    });

    // 6. Janela e turno de pico
    const shift = topEntry(countBy(critList, (r) => r.turno));
    const hour = topEntry(countBy(critList, (r) => (r.hora === null ? '' : String(r.hora))));
    const hh = hour ? String(hour[0]).padStart(2, '0') : '';
    const card6 = kpiCard({
      label: 'Janela & Turno de Pico',
      value: (shift ? 'Turno ' + shift[0] : '—') + (hour ? ' · ' + hh + 'h' : ''),
      text: true,
      sub: (shift ? 'Turno ' + h(shift[0]) + ': <strong>' + fmtPct(shift[1] / critList.length) + '</strong> dos críticos' : 'Sem turno identificado') +
        (hour ? ' · faixa ' + hh + ':00–' + hh + ':59 soma ' + fmtInt(hour[1]) : ''),
      delta: delta(cmp, (l) => (shift ? l.filter((r) => r.crit && r.turno === shift[0]).length : null)),
      spark: sparkline(bk.map((b) => (shift ? b.filter((r) => r.crit && r.turno === shift[0]).length : 0)), 'Críticos do turno de pico ' + grain)
    });

    $('#kpis').innerHTML = card1 + card2 + card3 + card4 + card5 + card6;
  }

  /* ---------------------------------------------------------------------- */
  /* Síntese executiva                                                      */
  /* ---------------------------------------------------------------------- */
  function insightCard(tag, title, text, action, tone) {
    return '<article class="insight' + (tone ? ' insight--' + tone : '') + '">' +
      '<p class="insight__tag">' + h(tag) + '</p><h3>' + h(title) + '</h3><p class="insight__text">' + h(text) + '</p>' + (action || '') + '</article>';
  }
  function actionButton(label, attrs) {
    const data = Object.keys(attrs).map((k) => ' data-' + k + '="' + h(attrs[k]) + '"').join('');
    return '<button type="button" class="btn btn--sm"' + data + '>' + h(label) + '</button>';
  }

  function renderInsights(sel) {
    const box = $('#insights');
    if (!sel.length) {
      box.innerHTML = '<div class="card empty">Nenhum chamado na seleção atual. Ajuste o período ou remova filtros para gerar a leitura.</div>';
      return;
    }
    const noun = SCOPES[state.scope].noun;
    const cards = [];

    // 1. Causa raiz
    const causes = Array.from(countBy(sel, (r) => r.causaK)).sort((a, b) => b[1] - a[1]);
    let acc = 0;
    let vital = 0;
    for (const c of causes) {
      acc += c[1];
      vital++;
      if (acc / sel.length >= 0.8) break;
    }
    const causeName = state.labels.causaK.get(causes[0][0]);
    cards.push(insightCard('Causa raiz · Pareto', causeName,
      'Responde por ' + fmtPct(causes[0][1] / sel.length) + ' da seleção (' + fmtInt(causes[0][1]) + ' de ' + fmtInt(sel.length) + ' ' + noun + '). ' +
      plural(vital, 'causa concentra', 'causas concentram') + ' 80% das ocorrências, de um total de ' + fmtInt(causes.length) + '.',
      actionButton(state.f.causa ? 'Remover filtro de causa' : 'Filtrar esta causa', { act: 'filter', field: 'causa', value: causes[0][0], fk: 'ins-causa' })));

    // 2. Reincidência
    const fleets = rank(sel, 'frota');
    const operators = rank(sel, 'operadorK');
    if (fleets.length) {
      const fleet = fleets[0];
      const op = operators[0];
      cards.push(insightCard('Foco de reincidência', 'Frota ' + fleet.label,
        'Índice ' + fleet.score + '/100: ' + plural(fleet.n, 'ocorrência', 'ocorrências') + ' em ' + plural(fleet.days, 'dia distinto', 'dias distintos') +
        ', ' + fmtDur(fleet.min) + ' excedidos; causa mais frequente: ' + fleet.cause + '.' +
        (op ? ' Entre operadores, o maior índice é de ' + op.label + ' (' + op.score + '/100, ' + plural(op.n, 'ocorrência', 'ocorrências') + ').' : ''),
        actionButton('Abrir dossiê da frota', { act: 'entity', type: 'frota', value: fleet.key, fk: 'ins-frota' })));
    } else {
      cards.push(insightCard('Foco de reincidência', 'Sem frota identificada', 'Os registros da seleção não informam frota.'));
    }

    // 3. Gargalo de turno e horário
    const cells = countBy(sel, (r) => (r.turno && r.hora !== null ? r.turno + '|' + r.hora : ''));
    const cell = topEntry(cells);
    if (cell) {
      const [turno, hora] = cell[0].split('|');
      const shiftCount = sel.filter((r) => r.turno === turno).length;
      const hh = hora.padStart(2, '0');
      cards.push(insightCard('Gargalo de turno e horário', 'Turno ' + turno + ' às ' + hh + 'h',
        'É a célula mais densa do mapa de calor, com ' + plural(cell[1], 'ocorrência', 'ocorrências') + '. O Turno ' + turno + ' soma ' +
        fmtPct(shiftCount / sel.length) + ' da seleção. Vale reforçar a cobertura do COA e do líder entre ' + hh + ':00 e ' + hh + ':59.',
        actionButton('Filtrar turno e hora', { act: 'cell', turno, hora, fk: 'ins-cell' }), 'warn'));
    } else {
      cards.push(insightCard('Gargalo de turno e horário', 'Sem turno ou hora', 'Os registros da seleção não informam turno e horário.', '', 'warn'));
    }

    // 4. Sem sucesso
    const failed = sel.filter((r) => r.sucesso === 'NAO');
    const failedBase = select({ scope: 'all', skip: ['sucesso'] }).filter((r) => r.sucesso === 'NAO').length;
    if (failed.length) {
      const channel = topEntry(countBy(failed, (r) => r.canal));
      const front = topEntry(countBy(failed, (r) => r.frente));
      cards.push(insightCard('Contato sem sucesso', plural(failed.length, 'chamado sem retorno', 'chamados sem retorno'),
        'Canal mais comum nas falhas: ' + CANAIS[channel[0]] + ' (' + fmtInt(channel[1]) + '). Frente mais afetada: ' + front[0] + ' (' + fmtInt(front[1]) + '). ' +
        'Recomendação: repetir o contato por um segundo canal e, persistindo a falha, acionar o líder da frente antes da troca de turno. ' +
        'Base do período: ' + fmtInt(failedBase) + ' chamados NÃO.',
        actionButton(state.f.sucesso === 'NAO' ? 'Remover filtro NÃO' : 'Ver chamados sem sucesso', { act: 'filter', field: 'sucesso', value: 'NAO', fk: 'ins-no' }), 'crit'));
    } else {
      cards.push(insightCard('Contato sem sucesso', 'Nenhuma falha na seleção',
        'Não há chamados marcados como NÃO neste recorte. A base do período tem ' + fmtInt(failedBase) + ' chamados sem sucesso.',
        failedBase ? actionButton('Incluir sem sucesso no escopo', { act: 'scope', scope: 'critfail', fk: 'ins-no' }) : ''));
    }

    box.innerHTML = cards.join('');
  }

  /* ---------------------------------------------------------------------- */
  /* Gráficos                                                               */
  /* ---------------------------------------------------------------------- */
  const chartWidth = (el) => state.printWidth || Math.max(280, Math.floor(el.clientWidth));
  const svgOpen = (w, hgt, label) => '<svg viewBox="0 0 ' + w + ' ' + hgt + '" role="group" aria-label="' + h(label) + '">';
  const text = (x, y, value, cls, anchor) =>
    '<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '"' + (cls ? ' class="' + cls + '"' : '') +
    (anchor ? ' text-anchor="' + anchor + '"' : '') + '>' + h(value) + '</text>';
  const rect = (x, y, w, hgt, cls, rx, extra) =>
    '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + Math.max(0, w).toFixed(1) + '" height="' + Math.max(0, hgt).toFixed(1) +
    '" class="' + cls + '"' + (rx ? ' rx="' + rx + '"' : '') + (extra || '') + '/>';
  const truncate = (value, max) => (value.length > max ? value.slice(0, Math.max(1, max - 1)).trimEnd() + '…' : value);

  function markOpen(attrs, tip, pressed, cls) {
    const data = Object.keys(attrs).map((k) => ' data-' + k + '="' + h(attrs[k]) + '"').join('');
    return '<g class="mark' + (cls ? ' ' + cls : '') + '" tabindex="0" role="button" aria-pressed="' + Boolean(pressed) + '"' + data +
      ' data-tip="' + h(tip) + '" aria-label="' + h(tip.replace(/\n/g, '. ')) + '">';
  }

  function niceMax(value) {
    if (value <= 40) return Math.max(4, Math.ceil(value / 4) * 4);
    const raw = value / 4;
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    const f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p * 4;
  }

  function dataTable(selector, headers, rows) {
    const box = $(selector);
    const open = box.querySelector('details');
    const wasOpen = open ? open.open : false;
    box.innerHTML = '<details class="datatable"' + (wasOpen ? ' open' : '') + '><summary>Ver dados em tabela</summary>' +
      '<div class="datatable__scroll"><table><thead><tr>' + headers.map((x) => '<th scope="col">' + h(x) + '</th>').join('') +
      '</tr></thead><tbody>' + rows.map((row) => '<tr>' + row.map((c) => '<td>' + h(c) + '</td>').join('') + '</tr>').join('') +
      '</tbody></table></div></details>';
  }

  /* Gráfico 1 — Pulso diário */
  function renderDaily() {
    const box = $('#chart-daily');
    const all = select({ skip: ['dia'], from: null, to: null });
    const from = isoToDay(state.from);
    const to = isoToDay(state.to);
    const byDay = new Map();
    for (const r of all) {
      if (r.day === null) continue;
      if (!byDay.has(r.day)) byDay.set(r.day, []);
      byDay.get(r.day).push(r);
    }
    const series = [];
    for (let d = from; d <= to; d++) {
      let sum = 0;
      let span = 0;
      for (let k = d - 6; k <= d; k++) {
        if (k < state.minDay) continue;
        sum += byDay.has(k) ? byDay.get(k).length : 0;
        span++;
      }
      const list = byDay.get(d) || [];
      series.push({ day: d, n: list.length, stats: summarize(list), ma: span ? sum / span : 0 });
    }
    const total = series.reduce((a, b) => a + b.n, 0);
    if (!total) {
      box.innerHTML = '<div class="empty">Sem ocorrências no período selecionado.</div>';
      $('#table-daily').innerHTML = '';
      return;
    }

    const W = chartWidth(box);
    const H = W < 500 ? 220 : 280;
    const m = { l: 30, r: 6, t: 26, b: 24 };
    const iw = W - m.l - m.r;
    const ih = H - m.t - m.b;
    const max = niceMax(Math.max(...series.map((s) => Math.max(s.n, s.ma))));
    const slot = iw / series.length;
    const bw = Math.min(36, slot >= 4 ? slot - 2 : slot * 0.8);
    const x = (i) => m.l + i * slot + slot / 2;
    const y = (v) => m.t + ih - (v / max) * ih;

    let peak = 0;
    series.forEach((s, i) => { if (s.n >= series[peak].n) peak = i; });

    let out = svgOpen(W, H, 'Chamados por dia com média móvel de 7 dias');
    for (let t = 0; t <= 4; t++) {
      const value = (max / 4) * t;
      out += '<line class="' + (t ? 'grid-line' : 'axis-line') + '" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + y(value) + '" y2="' + y(value) + '"/>';
      out += text(m.l - 6, y(value) + 3, fmtInt(value), 't-mono t-muted', 'end');
    }
    series.forEach((s, i) => {
      if (!s.n) return;
      const left = x(i) - bw / 2;
      const top = y(s.n);
      const r = Math.min(1, bw / 2, m.t + ih - top);
      const cls = state.f.dia === String(s.day) ? 'bar-sel' : i === peak ? 'bar-peak' : 'bar-day' + (state.f.dia !== '' ? ' is-dim' : '');
      out += '<path class="' + cls + '" d="M' + left.toFixed(2) + ' ' + (m.t + ih) + 'V' + (top + r).toFixed(2) +
        'Q' + left.toFixed(2) + ' ' + top.toFixed(2) + ' ' + (left + r).toFixed(2) + ' ' + top.toFixed(2) +
        'H' + (left + bw - r).toFixed(2) + 'Q' + (left + bw).toFixed(2) + ' ' + top.toFixed(2) + ' ' + (left + bw).toFixed(2) + ' ' + (top + r).toFixed(2) +
        'V' + (m.t + ih) + 'Z"/>';
    });
    if (series.length > 1) {
      out += '<path class="line-ma" d="' + series.map((s, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(s.ma).toFixed(1)).join('') + '"/>';
    }
    const peakX = Math.min(Math.max(x(peak), m.l + 58), W - m.r - 58);
    out += text(peakX, Math.max(11, y(series[peak].n) - 7), 'Pico ' + fmtDayShort(series[peak].day) + ' · ' + series[peak].n, 't-crit', 'middle');

    const step = Math.max(1, Math.ceil(52 / slot));
    for (let i = series.length - 1; i >= 0; i -= step) {
      out += text(Math.min(Math.max(x(i), m.l + 14), W - 16), H - 8, fmtDayShort(series[i].day), 't-mono t-muted', 'middle');
    }
    out += '<line class="crosshair" y1="' + m.t + '" y2="' + (m.t + ih) + '" visibility="hidden"/>';
    out += rect(m.l, m.t, iw, ih, 'overlay', 0,
      ' tabindex="0" role="button" data-hover-own="1" data-fk="daily" aria-label="Série diária. Use as setas para percorrer os dias e Enter para filtrar."');
    out += '</svg>';
    box.innerHTML = out;

    const overlay = $('.overlay', box);
    const cross = $('.crosshair', box);
    let current = state.f.dia !== '' ? Math.max(0, series.findIndex((s) => String(s.day) === state.f.dia)) : peak;

    const show = (i, clientX, clientY) => {
      current = i;
      const s = series[i];
      cross.setAttribute('x1', x(i));
      cross.setAttribute('x2', x(i));
      cross.setAttribute('visibility', 'visible');
      const tip = fmtDay(s.day) + '\n' + fmtInt(s.n) + ' ' + SCOPES[state.scope].noun +
        (state.scope === 'crit' ? '' : ' · ' + s.stats.crit + ' críticos') +
        '\nMédia móvel 7d: ' + nf1.format(s.ma) + '\nSem sucesso: ' + s.stats.no + '\nExcedido: ' + fmtDur(s.stats.min);
      const box2 = overlay.getBoundingClientRect();
      showTip(tip, clientX === undefined ? box2.left + ((i + 0.5) / series.length) * box2.width : clientX,
        clientY === undefined ? box2.top + 20 : clientY);
    };
    const indexAt = (event) => {
      const b = overlay.getBoundingClientRect();
      return Math.min(series.length - 1, Math.max(0, Math.floor(((event.clientX - b.left) / b.width) * series.length)));
    };
    const leave = () => { cross.setAttribute('visibility', 'hidden'); hideTip(); };

    overlay.addEventListener('pointermove', (e) => show(indexAt(e), e.clientX, e.clientY));
    overlay.addEventListener('pointerleave', leave);
    overlay.addEventListener('blur', leave);
    overlay.addEventListener('focus', () => { if (overlay.matches(':focus-visible')) show(current); });
    overlay.addEventListener('click', (e) => {
      const s = series[indexAt(e)];
      hideTip();
      if (s.n || state.f.dia === String(s.day)) toggleFilter('dia', String(s.day));
    });
    overlay.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        show(Math.min(series.length - 1, Math.max(0, current + (e.key === 'ArrowRight' ? 1 : -1))));
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        hideTip();
        toggleFilter('dia', String(series[current].day));
      }
    });

    dataTable('#table-daily', ['Dia', 'Ocorrências', 'Média 7d', 'Sem sucesso'],
      series.filter((s) => s.n).reverse().map((s) => [fmtDay(s.day), s.n, nf1.format(s.ma), s.stats.no]));
  }

  /* Gráfico 2 — Pareto: barras (volume) e painel próprio para o acumulado. */
  function renderPareto() {
    const box = $('#chart-pareto');
    const list = select({ skip: ['causa'] });
    const causes = Array.from(countBy(list, (r) => r.causaK)).sort((a, b) => b[1] - a[1]);
    if (!causes.length) {
      box.innerHTML = '<div class="empty">Sem causas na seleção.</div>';
      $('#table-pareto').innerHTML = '';
      return;
    }
    let acc = 0;
    const rows = causes.map(([key, n]) => {
      const before = acc / list.length;
      acc += n;
      return { key, n, label: state.labels.causaK.get(key), share: n / list.length, cum: acc / list.length, vital: before < 0.8 };
    });
    const top = rows.slice(0, 10);

    const W = chartWidth(box);
    const narrow = W < 500;
    const rowH = narrow ? 46 : 32;
    const head = 18;
    const cumW = narrow ? 76 : Math.min(150, W * 0.24);
    const gap = 14;
    const labelW = narrow ? 0 : Math.min(230, W * 0.34);
    const barX = labelW;
    const barW = W - labelW - cumW - gap - 34;
    const cumX = W - cumW;
    const H = head + top.length * rowH + 4;
    const maxN = top[0].n;
    const cx = (share) => cumX + 4 + share * (cumW - 42);

    let out = svgOpen(W, H, 'Pareto das dez principais causas');
    out += text(barX, 11, 'Ocorrências', 't-muted');
    out += text(cumX + 4, 11, narrow ? 'Acum. %' : 'Acumulado %', 't-muted');
    top.forEach((row, i) => {
      const y = head + i * rowH;
      const selected = state.f.causa === row.key;
      const dim = state.f.causa !== '' && !selected;
      const tip = row.label + '\n' + plural(row.n, 'ocorrência', 'ocorrências') + ' (' + fmtPct(row.share) + ')\nAcumulado: ' + fmtPct(row.cum);
      out += markOpen({ act: 'filter', field: 'causa', value: row.key, fk: 'pareto-' + row.key }, tip, selected, dim ? 'is-dim' : '');
      out += rect(0, y, W, rowH, 'hit', 4);
      const barY = narrow ? y + 20 : y + 8;
      if (narrow) {
        out += text(0, y + 14, truncate(row.label, Math.floor((W - cumW - gap) / 6.4)), selected ? 't-strong' : '');
      } else {
        out += text(labelW - 8, y + rowH / 2 + 4, truncate(row.label, Math.floor((labelW - 8) / 6.4)), selected ? 't-strong' : '', 'end');
      }
      const w = Math.max(3, (row.n / maxN) * barW);
      out += rect(barX, barY, w, 12, row.vital ? 'bar-main' : 'bar-rest', 0);
      out += text(barX + w + 6, barY + 11, fmtInt(row.n), 't-mono t-strong');
      out += '</g>';
    });
    const mid = (i) => head + i * rowH + (narrow ? 27 : rowH / 2);
    out += '<g pointer-events="none">';
    out += '<line class="ref-80" x1="' + cx(0.8) + '" x2="' + cx(0.8) + '" y1="' + head + '" y2="' + (H - 4) + '"/>';
    out += '<path class="line-cum" d="' + top.map((r, i) => (i ? 'L' : 'M') + cx(r.cum).toFixed(1) + ' ' + mid(i)).join('') + '"/>';
    top.forEach((r, i) => {
      out += '<circle class="dot-cum" cx="' + cx(r.cum).toFixed(1) + '" cy="' + mid(i) + '" r="4"/>';
      out += text(W, mid(i) + 4, Math.round(r.cum * 100) + '%', 't-mono t-muted', 'end');
    });
    out += '</g></svg>';
    const rest = rows.slice(10);
    if (rest.length) {
      out += '<p class="chart-foot">Outras ' + fmtInt(rest.length) + ' causas somam ' + fmtInt(rest.reduce((a, b) => a + b.n, 0)) + ' ocorrências.</p>';
    }
    box.innerHTML = out;
    dataTable('#table-pareto', ['Causa', 'Ocorrências', '%', 'Acumulado'],
      rows.map((r) => [r.label, r.n, fmtPct(r.share), fmtPct(r.cum)]));
  }

  /* Gráfico 3 — Mapa de calor 24h × turno (transposto em telas estreitas). */
  function renderHeatmap() {
    const box = $('#chart-heat');
    const list = select({ skip: ['turno', 'hora'] });
    const matrix = { A: new Array(24).fill(0), B: new Array(24).fill(0), C: new Array(24).fill(0) };
    let placed = 0;
    for (const r of list) {
      if (!r.turno || r.hora === null) continue;
      matrix[r.turno][r.hora]++;
      placed++;
    }
    if (!placed) {
      box.innerHTML = '<div class="empty">Sem turno e horário na seleção.</div>';
      $('#table-heat').innerHTML = '';
      return;
    }
    const max = Math.max(...TURNOS.map((t) => Math.max(...matrix[t])));
    const W = chartWidth(box);
    const vertical = W < 540;

    const cell = (turno, hour, x, y, w, hgt) => {
      const value = matrix[turno][hour];
      const intensity = value ? 0.14 + 0.86 * (value / max) : 0;
      const hasFilter = state.f.turno !== '' || state.f.hora !== '';
      const selected = hasFilter && (state.f.turno === '' || state.f.turno === turno) && (state.f.hora === '' || state.f.hora === String(hour));
      const tip = 'Turno ' + turno + ' · ' + String(hour).padStart(2, '0') + ':00–' + String(hour).padStart(2, '0') + ':59\n' +
        plural(value, 'ocorrência', 'ocorrências') + ' (' + fmtPct(value / placed) + ')';
      let out = markOpen({ act: 'cell', turno, hora: hour, fk: 'heat-' + turno + hour }, tip, selected);
      out += rect(x, y, w, hgt, value ? 'cell cell--on' : 'cell', 1, value ? ' fill-opacity="' + intensity.toFixed(2) + '"' : '');
      if (selected) out += rect(x + 1, y + 1, w - 2, hgt - 2, 'cell-ring', 1);
      if (value && w >= 18 && hgt >= 16) out += text(x + w / 2, y + hgt / 2 + 3.5, value, 't-mono ' + (intensity > 0.72 ? 't-on' : 't-strong'), 'middle');
      return out + '</g>';
    };

    let out;
    if (vertical) {
      const labelW = 34;
      const cw = (W - labelW) / 3;
      const ch = 32;
      const H = 20 + 24 * ch;
      out = svgOpen(W, H, 'Mapa de calor por hora e turno');
      TURNOS.forEach((t, j) => { out += text(labelW + j * cw + cw / 2, 12, 'Turno ' + t, 't-strong', 'middle'); });
      for (let hour = 0; hour < 24; hour++) {
        const y = 20 + hour * ch;
        out += text(labelW - 8, y + ch / 2 + 4, String(hour).padStart(2, '0') + 'h', 't-mono t-muted', 'end');
        TURNOS.forEach((t, j) => { out += cell(t, hour, labelW + j * cw + 1, y + 1, cw - 2, ch - 2); });
      }
    } else {
      const labelW = 54;
      const totalW = 40;
      const cw = (W - labelW - totalW) / 24;
      const ch = 46;
      const H = 22 + 3 * ch;
      out = svgOpen(W, H, 'Mapa de calor por turno e hora');
      for (let hour = 0; hour < 24; hour++) {
        out += text(labelW + hour * cw + cw / 2, 13, String(hour).padStart(2, '0'), 't-mono t-muted', 'middle');
      }
      out += text(W, 13, 'Total', 't-muted', 'end');
      TURNOS.forEach((t, j) => {
        const y = 22 + j * ch;
        out += text(0, y + ch / 2 + 4, 'Turno ' + t, 't-strong');
        for (let hour = 0; hour < 24; hour++) out += cell(t, hour, labelW + hour * cw + 1, y + 1, cw - 2, ch - 2);
        out += text(W, y + ch / 2 + 4, fmtInt(matrix[t].reduce((a, b) => a + b, 0)), 't-mono t-strong', 'end');
      });
    }
    out += '</svg>';
    if (placed < list.length) out += '<p class="chart-foot">' + fmtInt(list.length - placed) + ' registro(s) sem turno ou hora ficaram fora do mapa.</p>';
    box.innerHTML = out;

    const rows = [];
    for (let hour = 0; hour < 24; hour++) rows.push([String(hour).padStart(2, '0') + 'h', matrix.A[hour], matrix.B[hour], matrix.C[hour]]);
    dataTable('#table-heat', ['Hora', 'Turno A', 'Turno B', 'Turno C'], rows);
  }

  /* Gráfico 4 — Frente × tipo de erro + índice de criticidade. */
  function renderFronts() {
    const box = $('#chart-front');
    const list = select({ skip: ['frente'] });
    const fronts = rank(list, 'frente').sort((a, b) => b.n - a.n || b.score - a.score);
    if (!fronts.length) {
      box.innerHTML = '<div class="empty">Sem frentes na seleção.</div>';
      $('#legend-front').innerHTML = '';
      $('#table-front').innerHTML = '';
      return;
    }
    const present = ERROS.filter((e) => list.some((r) => r.erro === e.key));
    $('#legend-front').innerHTML = present.map((e) => '<span><i class="k-' + e.cls + '"></i>' + h(e.label) + '</span>').join('');

    const byFront = new Map(fronts.map((f) => [f.key, new Map()]));
    for (const r of list) {
      const map = byFront.get(r.frente);
      map.set(r.erro, (map.get(r.erro) || 0) + 1);
    }

    const W = chartWidth(box);
    const narrow = W < 560;
    const rowH = narrow ? 46 : 34;
    const labelW = narrow ? 0 : 130;
    const scoreW = narrow ? 44 : 100;
    const barW = W - labelW - scoreW - 40;
    const head = 18;
    const H = head + fronts.length * rowH;
    const maxN = Math.max(...fronts.map((f) => f.n));

    let out = svgOpen(W, H, 'Ocorrências por frente e tipo de erro, com índice de criticidade');
    out += text(labelW, 11, 'Ocorrências por tipo de erro', 't-muted');
    out += text(W, 11, narrow ? 'Índice' : 'Índice 0–100', 't-muted', 'end');
    fronts.forEach((front, i) => {
      const y = head + i * rowH;
      const selected = state.f.frente === front.key;
      const dim = state.f.frente !== '' && !selected;
      const counts = byFront.get(front.key);
      const parts = present.filter((e) => counts.get(e.key));
      const tip = front.label + '\n' + plural(front.n, 'ocorrência', 'ocorrências') + ' · índice ' + front.score + '/100\n' +
        parts.map((e) => e.label + ': ' + counts.get(e.key)).join('\n') +
        '\nSem sucesso: ' + front.no + ' · Excedido: ' + fmtDur(front.min);
      out += markOpen({ act: 'filter', field: 'frente', value: front.key, fk: 'front-' + front.key }, tip, selected, dim ? 'is-dim' : '');
      out += rect(0, y, W, rowH, 'hit', 4);
      const barY = narrow ? y + 22 : y + 9;
      if (narrow) out += text(0, y + 15, front.label, 't-strong');
      else out += text(labelW - 10, y + rowH / 2 + 4, truncate(front.label, 18), selected ? 't-strong' : '', 'end');

      const total = Math.max(4, (front.n / maxN) * barW);
      let x = labelW;
      parts.forEach((e) => {
        const w = (counts.get(e.key) / front.n) * total;
        out += rect(x, barY, w > 3 ? w - 1 : w, 14, 'seg-' + e.cls, 0);
        x += w;
      });
      out += text(labelW + total + 6, barY + 12, fmtInt(front.n), 't-mono t-strong');

      if (!narrow) {
        out += rect(W - scoreW + 12, barY + 5, scoreW - 46, 4, 'track', 0);
        out += rect(W - scoreW + 12, barY + 5, (scoreW - 46) * (front.score / 100), 4, 'bar-score', 0);
      }
      out += text(W, barY + 12, front.score, 't-mono t-strong', 'end');
      out += '</g>';
    });
    out += '</svg>';
    box.innerHTML = out;

    dataTable('#table-front', ['Frente', 'Total'].concat(present.map((e) => e.label), ['Índice']),
      fronts.map((f) => [f.label, f.n].concat(present.map((e) => byFront.get(f.key).get(e.key) || 0), [f.score])));
  }

  /* Gráfico 5 — Turnos e eficácia por canal. */
  const LEADER_FIELDS = [
    ['frente_1', 'Frente 1'], ['frente_2', 'Frente 2'], ['frente_3', 'Frente 3'],
    ['producao', 'Produção'], ['preparo', 'Preparo'], ['industria', 'Indústria']
  ];

  function leadersFor(turno) {
    const rows = state.turmas.filter((t) => {
      const m = /(?:^|\s)([ABC])$/.exec(norm(t.turno));
      return m && m[1] === turno;
    });
    return LEADER_FIELDS.map(([field, label]) => {
      const names = Array.from(new Set(rows.map((r) => clean(r[field])).filter(Boolean)));
      return [label, names.join(', ')];
    }).filter((pair) => pair[1]);
  }

  function renderShifts() {
    const list = select({ skip: ['turno'] });
    const total = list.length;
    $('#shifts').innerHTML = TURNOS.map((turno) => {
      const s = summarize(list.filter((r) => r.turno === turno));
      const share = ratio(s.n, total);
      const leaders = leadersFor(turno);
      return '<button type="button" class="shift" data-act="filter" data-field="turno" data-value="' + turno + '" data-fk="shift-' + turno +
        '" aria-pressed="' + (state.f.turno === turno) + '">' +
        '<span class="shift__top"><span class="shift__letter">Turno ' + turno + '</span>' +
        '<span class="shift__count">' + fmtInt(s.crit) + '<small>críticos</small></span></span>' +
        '<span><span class="sub">' + fmtPct(total ? share : null) + ' da seleção · ' + fmtInt(s.n) + ' ocorrências</span>' +
        '<span class="meter"><span style="width:' + (share * 100).toFixed(1) + '%"></span></span></span>' +
        '<span class="shift__stats"><span><span>Excedido</span><b>' + h(fmtDur(s.min)) + '</b></span>' +
        '<span><span>Sucesso</span><b>' + fmtPct(s.rate) + '</b></span>' +
        '<span><span>Sem sucesso</span><b>' + fmtInt(s.no) + '</b></span></span>' +
        '<span class="leaders">' + (leaders.length
          ? leaders.map((p) => '<span class="leader-row"><span>' + h(p[0]) + '</span><span>' + h(p[1]) + '</span></span>').join('')
          : '<span class="sub">Líderes não cadastrados na tabela de turmas.</span>') +
        '</span></button>';
    }).join('');

    renderChannels();
  }

  function renderChannels() {
    const box = $('#chart-channel');
    const list = select({ skip: ['canal'] });
    const items = Object.keys(CANAIS)
      .map((key) => Object.assign({ key, label: CANAIS[key] }, summarize(list.filter((r) => r.canal === key))))
      .filter((c) => c.n > 0 || c.key !== 'NA')
      .sort((a, b) => b.n - a.n);
    if (!list.length) {
      box.innerHTML = '<div class="empty">Sem chamados na seleção.</div>';
      $('#table-channel').innerHTML = '';
      return;
    }
    const W = chartWidth(box);
    const narrow = W < 560;
    const rowH = narrow ? 52 : 36;
    const labelW = narrow ? 0 : 120;
    const rateW = narrow ? 88 : Math.min(220, W * 0.28);
    const barW = W - labelW - rateW - 100;
    const head = 18;
    const H = head + items.length * rowH;
    const maxN = Math.max(...items.map((c) => c.n), 1);
    const rateX = W - rateW;

    let out = svgOpen(W, H, 'Volume e taxa de sucesso por canal de comunicação');
    out += text(labelW, 11, 'Volume', 't-muted');
    out += text(rateX, 11, narrow ? 'Sucesso' : 'Taxa de sucesso', 't-muted');
    items.forEach((c, i) => {
      const y = head + i * rowH;
      const selected = state.f.canal === c.key;
      const dim = state.f.canal !== '' && !selected;
      const tip = c.label + '\n' + plural(c.n, 'chamado', 'chamados') + ' (' + fmtPct(c.n / list.length) + ')\nSucesso: ' + fmtPct(c.rate) + ' · NÃO: ' + c.no;
      out += markOpen({ act: 'filter', field: 'canal', value: c.key, fk: 'canal-' + c.key }, tip, selected, dim ? 'is-dim' : '');
      out += rect(0, y, W, rowH, 'hit', 4);
      const barY = narrow ? y + 24 : y + 11;
      if (narrow) out += text(0, y + 16, c.label, 't-strong');
      else out += text(labelW - 10, barY + 11, c.label, selected ? 't-strong' : '', 'end');
      const w = c.n ? Math.max(3, (c.n / maxN) * Math.max(40, barW)) : 0;
      out += rect(labelW, barY, w, 12, 'bar-main', 0);
      out += text(labelW + w + 6, barY + 11, fmtInt(c.n) + (narrow ? '' : ' · ' + fmtPct(c.n / list.length)), 't-mono t-strong');
      out += rect(rateX, barY + 4, rateW - 46, 4, 'track', 0);
      out += rect(rateX, barY + 4, (rateW - 46) * (c.rate || 0), 4, 'bar-main', 0);
      out += text(W, barY + 11, c.rate === null ? '—' : Math.round(c.rate * 100) + '%', 't-mono t-strong', 'end');
      out += '</g>';
    });
    out += '</svg>';
    box.innerHTML = out;
    dataTable('#table-channel', ['Canal', 'Chamados', 'Sucesso', 'NÃO'], items.map((c) => [c.label, c.n, fmtPct(c.rate), c.no]));
  }

  /* ---------------------------------------------------------------------- */
  /* Radar de reincidência                                                  */
  /* ---------------------------------------------------------------------- */
  function renderRadar(sel) {
    const type = ENTITY[state.tab];
    const items = rank(sel, type.field);
    $$('[data-act="tab"]').forEach((b) => {
      const active = b.dataset.tab === state.tab;
      b.setAttribute('aria-selected', String(active));
      b.tabIndex = active ? 0 : -1;
    });
    $('#radar').setAttribute('aria-labelledby', 'tab-' + state.tab);
    $('#radar-note').textContent = type.tab + ' · ' + (state.tab === 'usuario'
      ?'Controladores COA registram os chamados: o índice mede carga atendida e desfecho, não responsabilidade pela ocorrência.'
      : 'Índice relativo à seleção: 40% volume crítico, 20% reincidência em dias distintos, 20% sem sucesso, 20% minutos excedidos.');

    const visible = state.radarAll ? items : items.slice(0, 10);
    $('#radar').innerHTML = visible.length
      ? '<ol class="rank">' + visible.map((item, i) =>
        '<li><button type="button" class="rank__row" data-act="entity" data-type="' + state.tab + '" data-value="' + h(item.key) +
        '" data-fk="rank-' + h(item.key) + '">' +
        '<span class="rank__pos">' + String(i + 1).padStart(2, '0') + '</span>' +
        '<span class="rank__name' + (state.tab === 'frota' ? ' mono' : '') + '">' + h(item.label) + '</span>' +
        '<span class="rank__score"><b>' + item.score + '</b><span class="meter meter--risk" aria-hidden="true"><span style="width:' + item.score + '%"></span></span></span>' +
        '<span class="rank__meta"><span><b>' + fmtInt(item.crit) + '</b> críticos</span>' +
        (state.scope === 'crit' ? '' : '<span><b>' + fmtInt(item.n) + '</b> no escopo</span>') +
        '<span class="' + (item.no ? 'bad' : '') + '"><b>' + fmtInt(item.no) + '</b> sem sucesso</span>' +
        '<span><b>' + h(fmtDur(item.min)) + '</b> excedido</span>' +
        '<span>última <b>' + fmtDayShort(item.last.day) + ' ' + h(item.last.horaL) + '</b></span></span>' +
        '<span class="rank__cause">' + h(item.cause) + ' (' + item.causeCount + ')</span>' +
        '</button></li>').join('') + '</ol>'
      : '<div class="empty">Nenhum registro com ' + h(type.one.toLowerCase()) + ' informado na seleção.</div>';

    const more = $('#radar-more');
    more.hidden = items.length <= 10;
    more.textContent = state.radarAll ? 'Mostrar só o top 10' : 'Ver ranking completo (' + fmtInt(items.length) + ')';
  }

  /* ---------------------------------------------------------------------- */
  /* Tabela de auditoria                                                    */
  /* ---------------------------------------------------------------------- */
  const COLUMNS = [
    { key: 'data', label: 'Data / Hora', get: (r) => r.stamp },
    { key: 'frota', label: 'Frota', get: (r) => r.frotaL },
    { key: 'frente', label: 'Frente', get: (r) => r.frente },
    { key: 'turno', label: 'Turno', get: (r) => r.turno },
    { key: 'causa', label: 'Causa', get: (r) => r.causa },
    { key: 'erro', label: 'Tipo de Erro', get: (r) => r.erroL },
    { key: 'min', label: 'Excedido', get: (r) => r.min },
    { key: 'sucesso', label: 'Sucesso', get: (r) => r.sucesso }
  ];

  function sorted(list) {
    const column = COLUMNS.find((c) => c.key === state.sort.key) || COLUMNS[0];
    const dir = state.sort.dir === 'asc' ? 1 : -1;
    return list.slice().sort((a, b) => {
      const va = column.get(a);
      const vb = column.get(b);
      const cmp = typeof va === 'number' ? va - vb : String(va).localeCompare(String(vb), 'pt-BR', { numeric: true });
      return cmp * dir || b.stamp - a.stamp;
    });
  }

  const successBadge = (r) =>
    '<span class="badge ' + (r.sucesso === 'SIM' ? 'badge--ok' : r.sucesso === 'NAO' ? 'badge--crit' : '') + '">' + h(r.sucessoL) + '</span>';

  function renderTable(sel) {
    const list = sorted(sel);
    const pages = Math.max(1, Math.ceil(list.length / state.perPage));
    state.page = Math.min(Math.max(1, state.page), pages);
    const start = (state.page - 1) * state.perPage;
    const slice = list.slice(start, start + state.perPage);

    $('#table-count').textContent = plural(list.length, 'registro filtrado', 'registros filtrados');
    $('#audit-head').innerHTML = '<tr>' + COLUMNS.map((c) => {
      const active = state.sort.key === c.key;
      const aria = active ? (state.sort.dir === 'asc' ? 'ascending' : 'descending') : 'none';
      return '<th scope="col" aria-sort="' + aria + '"><button type="button" data-act="sort" data-key="' + c.key + '" data-fk="sort-' + c.key + '">' +
        h(c.label) + (active ? (state.sort.dir === 'asc' ? ' ↑' : ' ↓') : '') + '</button></th>';
    }).join('') + '</tr>';
    $('#sort-mobile').value = state.sort.key + ':' + state.sort.dir;

    $('#audit-body').innerHTML = slice.map((r) =>
      '<tr data-act="record" data-k="' + h(r.k) + '">' +
      '<td data-label="Data / Hora"><span><button type="button" class="link mono" data-act="record" data-k="' + h(r.k) + '" data-fk="row-' + h(r.k) + '">' +
      h(fmtDay(r.day)) + '</button><span class="sub mono">' + h(r.horaL) + '</span></span></td>' +
      '<td data-label="Frota"><span>' + (r.frota
        ? '<button type="button" class="link mono" data-act="entity" data-type="frota" data-value="' + h(r.frota) + '" data-fk="fleet-' + h(r.k) + '">' + h(r.frotaL) + '</button>'
        : '—') + '<span class="sub">' + h(r.operador) + '</span></span></td>' +
      '<td data-label="Frente"><span>' + h(r.frente) + '</span></td>' +
      '<td data-label="Turno"><span class="mono">' + h(r.turno || '—') + '</span></td>' +
      '<td data-label="Causa"><span>' + h(r.causa) + (r.codigo ? '<span class="sub mono">cód. ' + h(r.codigo) + '</span>' : '') + '</span></td>' +
      '<td data-label="Tipo de erro"><span><span class="badge ' + (r.erro === 'CRITICO' ? 'badge--crit' : '') + '">' + h(r.erroL) + '</span>' +
      (r.crit && r.erro !== 'CRITICO' ? '<span class="sub">impacto crítico</span>' : '') + '</span></td>' +
      '<td data-label="Excedido"><span class="mono">' + (r.min ? h(fmtDur(r.min)) : '—') + '</span></td>' +
      '<td data-label="Sucesso"><span>' + successBadge(r) + '</span></td></tr>'
    ).join('') || '<tr><td colspan="8"><div class="empty">Nenhum chamado corresponde aos filtros.</div></td></tr>';

    $('#pager').innerHTML =
      '<span>' + (list.length ? fmtInt(start + 1) + '–' + fmtInt(start + slice.length) + ' de ' + fmtInt(list.length) : '0 registros') + '</span>' +
      '<span class="tabletools__group">' +
      '<button type="button" class="btn btn--sm" data-act="page" data-page="1" data-fk="p-first"' + (state.page === 1 ? ' disabled' : '') + ' aria-label="Primeira página">' + ICONS.first + '</button>' +
      '<button type="button" class="btn btn--sm" data-act="page" data-page="' + (state.page - 1) + '" data-fk="p-prev"' + (state.page === 1 ? ' disabled' : '') + '>' + ICONS.prev + 'Anterior</button>' +
      '<span class="mono">' + state.page + ' / ' + pages + '</span>' +
      '<button type="button" class="btn btn--sm" data-act="page" data-page="' + (state.page + 1) + '" data-fk="p-next"' + (state.page === pages ? ' disabled' : '') + '>Próxima' + ICONS.next + '</button>' +
      '<button type="button" class="btn btn--sm" data-act="page" data-page="' + pages + '" data-fk="p-last"' + (state.page === pages ? ' disabled' : '') + ' aria-label="Última página">' + ICONS.last + '</button>' +
      '</span>';
  }

  /* ---------------------------------------------------------------------- */
  /* Render                                                                 */
  /* ---------------------------------------------------------------------- */
  function renderCharts() {
    renderDaily();
    renderPareto();
    renderHeatmap();
    renderFronts();
    renderShifts();
  }

  function render() {
    if (!state.loadedAt) return;
    hideTip();
    const active = document.activeElement;
    const focusKey = active && active.getAttribute ? active.getAttribute('data-fk') : null;

    const sel = select();
    syncControls();
    renderChips();
    renderKPIs(sel);
    renderInsights(sel);
    renderCharts();
    renderRadar(sel);
    renderTable(sel);
    renderStamps(sel);
    $('#print-scope').textContent = 'Recorte: ' + scopeDescription() + ' · ' + plural(sel.length, 'registro', 'registros') +
      ' · emitido em ' + new Date().toLocaleString('pt-BR');

    if (focusKey && !state.drawer) {
      const target = $('[data-fk="' + CSS.escape(focusKey) + '"]');
      if (target && target !== document.activeElement) target.focus({ preventScroll: true });
    }
  }

  /* Período e resumo no cabeçalho chevron; atualização da base e emissão no rodapé. */
  function auditHash(sel, fromIso, toIso) {
    const seed = [fromIso, toIso, state.scope, sel.length, sel[0] ? sel[0].id : '', sel[sel.length - 1] ? sel[sel.length - 1].id : ''].join('|');
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return 'AUD-' + (h >>> 0).toString(16).toUpperCase().padStart(6, '0').slice(0, 6);
  }

  function renderStamps(sel) {
    const now = new Date();
    const stamp = (date) => date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
    const rows = sel || [];
    const fromD = isoToDay(state.from);
    const toD = isoToDay(state.to);
    const nDays = fromD !== null && toD !== null ? Math.max(1, toD - fromD + 1) : 0;

    const frentes = new Set();
    const turnos = new Set();
    const ctrl = new Set();
    let critCount = 0;
    for (const r of rows) {
      if (r.frente && r.frente !== 'Não informada') frentes.add(r.frente);
      if (r.turno) turnos.add(r.turno);
      if (r.usuarioK) ctrl.add(r.usuarioK);
      if (r.crit) critCount++;
    }
    const turnosList = TURNOS.filter((t) => turnos.has(t));
    const turnosTxt = turnosList.length === 0 ? '—' :
      turnosList.length === 1 ? 'Turno ' + turnosList[0] :
      'Turnos ' + turnosList.slice(0, -1).join(', ') + ' e ' + turnosList[turnosList.length - 1];

    $('#masthead-period').textContent =
      'Período ' + fmtDay(fromD) + ' a ' + fmtDay(toD) +
      (nDays ? ' (' + plural(nDays, 'dia', 'dias') + ')' : '') +
      ' · ' + plural(frentes.size, 'frente ativa', 'frentes ativas') +
      ' · ' + turnosTxt +
      ' · ' + plural(ctrl.size, 'controlador', 'controladores') +
      ' · Emissão ' + stamp(now).replace(',', '') +
      ' · ' + auditHash(rows, state.from, state.to);

    const base = select({ scope: 'all' });
    const pillEl = $('#masthead-pill');
    if (pillEl) {
      if (state.scope === 'all') {
        const pctCrit = rows.length ? nf1.format((critCount / rows.length) * 100) + '%' : '0%';
        pillEl.textContent = fmtInt(rows.length) + ' CHAMADOS · ' + pctCrit + ' CRÍTICOS';
      } else {
        const share = base.length ? nf1.format((rows.length / base.length) * 100) + '% DA BASE' : '0%';
        const word = state.scope === 'crit' ? (rows.length === 1 ? 'CRÍTICO' : 'CRÍTICOS') : (rows.length === 1 ? 'REGISTRO' : 'REGISTROS');
        pillEl.textContent = fmtInt(rows.length) + ' ' + word + ' · ' + share;
      }
    }

    const deltaEl = $('#masthead-delta');
    if (deltaEl) {
      const cmp = comparison();
      if (!cmp) {
        deltaEl.textContent = 'RECUPERADO AO VIVO';
      } else {
        const cur = cmp.cur.length;
        const prev = cmp.prev.length;
        if (prev === 0) {
          deltaEl.textContent = cur ? 'ALTA · antes zero' : 'ESTÁVEL · 0%';
        } else {
          const diff = ((cur - prev) / prev) * 100;
          if (Math.abs(diff) < 0.05) {
            deltaEl.textContent = 'ESTÁVEL · ' + cmp.label;
          } else {
            const arrow = diff > 0 ? '▲ +' : '▼ -';
            const tag = diff > 0 ? 'ALTA' : 'QUEDA';
            deltaEl.textContent = tag + ' · ' + arrow + nf1.format(Math.abs(diff)) + '% (' + cmp.label + ')';
          }
        }
      }
    }

    $('#foot-updated').textContent = stamp(state.loadedAt);
    $('#foot-generated').textContent = stamp(now);
  }

  /* ---------------------------------------------------------------------- */
  /* Drawer de dossiê                                                       */
  /* ---------------------------------------------------------------------- */
  function openDrawer(spec) {
    hideTip();
    const wasOpen = Boolean(state.drawer);
    const returnFocus = wasOpen ? state.drawer.returnFocus : document.activeElement;
    state.drawer = Object.assign({ onlyCrit: false, returnFocus }, spec);
    renderDrawer();
    $('#drawer').classList.add('is-open');
    $('#drawer').removeAttribute('aria-hidden');
    $('#backdrop').hidden = false;
    $('#app').inert = true;
    document.body.classList.add('is-locked');
    $('#drawer-body').scrollTop = 0;
    requestAnimationFrame(() => $('#drawer-close').focus());
  }

  function closeDrawer() {
    if (!state.drawer) return;
    const returnFocus = state.drawer.returnFocus;
    state.drawer = null;
    $('#drawer').classList.remove('is-open');
    $('#drawer').setAttribute('aria-hidden', 'true');
    $('#backdrop').hidden = true;
    $('#app').inert = false;
    document.body.classList.remove('is-locked');
    if (returnFocus && returnFocus.isConnected && returnFocus.focus) returnFocus.focus({ preventScroll: true });
  }

  const stat = (label, value, isText) =>
    '<div><dt>' + h(label) + '</dt><dd' + (isText ? ' class="text"' : '') + '>' + h(value === '' ? '—' : value) + '</dd></div>';

  const entityLink = (type, key, label) => (key
    ? '<button type="button" class="link" data-act="entity" data-type="' + type + '" data-value="' + h(key) + '">' + h(label) + '</button>'
    : '—');

  function eventItem(r, focused) {
    return '<li class="' + (r.crit ? 'is-crit' : '') + '"><div class="event' + (focused ? ' is-focus' : '') + '">' +
      '<div class="event__head"><span class="event__when">' + h(fmtDay(r.day) + ' · ' + r.horaL) + '</span>' +
      (r.crit ? '<span class="badge badge--crit">Crítico</span>' : '') +
      (r.min ? '<span class="badge badge--warn">+' + h(fmtDur(r.min)) + ' excedido</span>' : '') +
      successBadge(r) + '</div>' +
      '<p class="event__title">' + h(r.causa) + '</p>' +
      '<p class="event__meta">' + h([
        r.codigo && 'cód. ' + r.codigo, r.frente, r.turno && 'Turno ' + r.turno, r.erroL, r.canalL
      ].filter(Boolean).join(' · ')) + '</p>' +
      '<p class="event__meta">Frota ' + entityLink('frota', r.frota, r.frotaL) + ' · Operador ' + entityLink('operador', r.operadorK, r.operador) + '</p>' +
      '<p class="event__meta">Líder ' + entityLink('lider', r.liderK, r.lider) + ' · COA ' + entityLink('usuario', r.usuarioK, r.usuario) + '</p>' +
      (r.justificativa ? '<p class="event__meta">Justificativa: ' + h(r.justificativa) + '</p>' : '') +
      (r.observacoes ? '<div class="event__obs">' + h(r.observacoes) + '</div>' : '<p class="event__meta">Sem observações.</p>') +
      '</div></li>';
  }

  function renderDrawer() {
    const d = state.drawer;
    const body = $('#drawer-body');
    const from = isoToDay(state.from);
    const to = isoToDay(state.to);
    const inPeriod = (r) => r.day !== null && r.day >= from && r.day <= to;

    if (d.type === 'record') {
      const r = state.rows.find((x) => x.k === d.key);
      if (!r) { body.innerHTML = '<div class="empty">Registro não encontrado.</div>'; return; }
      const related = r.frota
        ? state.rows.filter((x) => x.frota === r.frota && x.k !== r.k && inPeriod(x)).sort((a, b) => b.stamp - a.stamp)
        : [];
      $('#drawer-kicker').textContent = 'Dossiê do chamado' + (r.id ? ' · ' + r.id : '');
      $('#drawer-title').textContent = r.causa;
      body.innerHTML = '<dl class="statgrid">' +
        stat('Data e hora', fmtDay(r.day) + ' ' + r.horaL) +
        stat('Tempo excedido', r.min ? fmtDur(r.min) : '—') +
        stat('Sucesso', r.sucessoL) +
        stat('Frota', r.frotaL) +
        stat('Turno', r.turno) +
        stat('Código', r.codigo) +
        stat('Frente', r.frente, true) +
        stat('Tipo de erro', r.erroL, true) +
        stat('Impactante', r.impactante, true) +
        stat('Canal', r.canalL, true) +
        stat('Operador', r.operador, true) +
        stat('Líder', r.lider, true) +
        stat('Cargo', r.cargo, true) +
        stat('Controlador COA', r.usuario, true) +
        stat('Justificativa', r.justificativa, true) +
        '</dl>' +
        '<h3>Ocorrência selecionada</h3><ol class="timeline">' + eventItem(r, true) + '</ol>' +
        '<h3>Histórico da frota no período (' + fmtInt(related.length) + ')</h3>' +
        (related.length ? '<ol class="timeline">' + related.map((x) => eventItem(x, false)).join('') + '</ol>' : '<p class="sub">Não há outras ocorrências desta frota no período.</p>');
      return;
    }

    const type = ENTITY[d.type];
    const all = state.rows.filter((r) => r[type.field] === d.key && inPeriod(r)).sort((a, b) => b.stamp - a.stamp);
    const label = state.labels[type.field].get(d.key) || d.key;
    const s = summarize(all);
    const ranking = rank(select(), type.field);
    const position = ranking.findIndex((i) => i.key === d.key);
    const causes = Array.from(countBy(all, (r) => r.causaK)).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const list = d.onlyCrit ? all.filter((r) => r.crit) : all;

    $('#drawer-kicker').textContent = 'Dossiê · ' + type.one + ' · ' + fmtDay(from) + ' a ' + fmtDay(to);
    $('#drawer-title').textContent = (d.type === 'frota' ? 'Frota ' : '') + label;
    body.innerHTML = '<dl class="statgrid">' +
      stat('Índice de criticidade', position >= 0 ? ranking[position].score + '/100' : '—') +
      stat('Posição no ranking', position >= 0 ? (position + 1) + 'º de ' + ranking.length : '—') +
      stat('Críticos', fmtInt(s.crit)) +
      stat('Total de chamados', fmtInt(s.n)) +
      stat('Sem sucesso', fmtInt(s.no)) +
      stat('Efetividade', fmtPct(s.rate)) +
      stat('Tempo excedido', fmtDur(s.min)) +
      stat('Maior pico', s.maxMin ? fmtDur(s.maxMin) : '—') +
      stat('Última ocorrência', s.last ? fmtDay(s.last.day) + ' ' + s.last.horaL : '—') +
      '</dl>' +
      (causes.length ? '<h3>Principais causas</h3>' + causes.map((c) =>
        '<div style="margin-bottom:8px"><div style="display:flex;justify-content:space-between;gap:10px;font-size:12px"><span>' +
        h(state.labels.causaK.get(c[0])) + '</span><b class="mono">' + c[1] + '</b></div>' +
        '<span class="meter"><span style="width:' + ((c[1] / s.n) * 100).toFixed(1) + '%"></span></span></div>').join('') : '') +
      '<h3>Linha do tempo</h3>' +
      '<div class="presets" style="margin-bottom:10px">' +
      '<button type="button" data-act="drawer-mode" data-mode="all" aria-pressed="' + !d.onlyCrit + '">Todas (' + fmtInt(all.length) + ')</button>' +
      '<button type="button" data-act="drawer-mode" data-mode="crit" aria-pressed="' + d.onlyCrit + '">Somente críticos (' + fmtInt(s.crit) + ')</button>' +
      '</div>' +
      '<p class="sub" style="margin-bottom:10px">Mais recente primeiro. Considera o período selecionado, sem os demais filtros.</p>' +
      (list.length ? '<ol class="timeline">' + list.map((r) => eventItem(r, false)).join('') + '</ol>' : '<p class="sub">Sem ocorrências para exibir.</p>');
  }

  /* ---------------------------------------------------------------------- */
  /* Exportação e impressão                                                 */
  /* ---------------------------------------------------------------------- */
  function csvCell(value) {
    let s = String(value === null || value === undefined ? '' : value);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // evita execução de fórmulas no Excel
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function exportCSV() {
    const list = sorted(select());
    if (!list.length) { toast('Nada para exportar com os filtros atuais.'); return; }
    const header = ['ID', 'Data', 'Hora', 'Turno', 'Frente', 'Frota', 'Operador', 'Líder', 'Cargo', 'Código', 'Causa', 'Tipo de Erro',
      'Impactante', 'Crítico', 'Comunicação', 'Sucesso', 'Tempo Excedido (min)', 'Tempo Excedido', 'Justificativa', 'Controlador COA', 'Dia Balança', 'Observações'];
    const lines = list.map((r) => [
      r.id, fmtDay(r.day), r.horaL, r.turno, r.frente, r.frotaL, r.operador, r.lider, r.cargo, r.codigo, r.causa, r.erroL,
      r.impactante, r.crit ? 'SIM' : 'NÃO', r.canalL, r.sucessoL, r.min ? Math.round(r.min) : '', r.min ? fmtDur(r.min) : '',
      r.justificativa, r.usuario, r.diaBalanca, r.observacoes
    ]);
    const csv = '\uFEFF' + [header].concat(lines).map((row) => row.map(csvCell).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'chamados-criticos_' + state.from + '_a_' + state.to + '.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(plural(list.length, 'registro exportado', 'registros exportados') + '.');
  }

  function preparePrint() {
    if (!state.loadedAt) return;
    state.printWidth = 700;
    renderStamps();
    renderCharts();
    const list = sorted(select());
    const widths = ['11%', '8%', '10%', '4%', '24%', '13%', '8%', '7%', '15%'];
    $('#print-table').innerHTML = '<table class="print-table"><colgroup>' + widths.map((w) => '<col style="width:' + w + '">').join('') +
      '</colgroup><thead><tr>' + ['Data/Hora', 'Frota', 'Frente', 'T.', 'Causa', 'Tipo de erro', 'Excedido', 'Sucesso', 'Líder']
        .map((x) => '<th>' + x + '</th>').join('') + '</tr></thead><tbody>' +
      list.map((r) => '<tr>' + [fmtDayShort(r.day) + ' ' + r.horaL, r.frotaL, r.frente, r.turno, r.causa, r.erroL,
        r.min ? fmtDur(r.min) : '—', r.sucessoL, r.lider].map((c) => '<td>' + h(c) + '</td>').join('') + '</tr>').join('') +
      '</tbody></table>';
  }

  function finishPrint() {
    if (!state.loadedAt) return;
    state.printWidth = 0;
    $('#print-table').innerHTML = '';
    renderCharts();
  }

  /* ---------------------------------------------------------------------- */
  /* Tooltip                                                                */
  /* ---------------------------------------------------------------------- */
  function showTip(content, x, y) {
    const tip = $('#tooltip');
    tip.textContent = '';
    String(content).split('\n').forEach((line, i) => {
      const el = document.createElement(i ? 'div' : 'strong');
      el.textContent = line;
      tip.appendChild(el);
    });
    tip.hidden = false;
    const box = tip.getBoundingClientRect();
    const left = x + 14 + box.width > window.innerWidth - 8 ? x - box.width - 14 : x + 14;
    const top = y + 14 + box.height > window.innerHeight - 8 ? y - box.height - 12 : y + 14;
    tip.style.left = Math.max(8, left) + 'px';
    tip.style.top = Math.max(8, top) + 'px';
  }
  function hideTip() {
    $('#tooltip').hidden = true;
  }

  /* ---------------------------------------------------------------------- */
  /* Tema                                                                   */
  /* ---------------------------------------------------------------------- */
  function setTheme(theme, persist) {
    document.documentElement.dataset.theme = theme;
    $('#btn-theme-label').textContent = theme === 'dark' ? 'Modo claro' : 'Modo noturno';
    $('#btn-theme').setAttribute('aria-pressed', String(theme === 'dark'));
    $('meta[name="theme-color"]').setAttribute('content', theme === 'dark' ? '#102219' : '#0E2E1F');
    if (persist) {
      try { localStorage.setItem(CFG.themeKey, theme); } catch (e) { /* armazenamento indisponível */ }
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Eventos                                                                */
  /* ---------------------------------------------------------------------- */
  const ACTIONS = {
    filter: (el) => toggleFilter(el.dataset.field, el.dataset.value),
    cell: (el) => {
      const same = state.f.turno === el.dataset.turno && state.f.hora === el.dataset.hora;
      setFilter('turno', same ? '' : el.dataset.turno);
      setFilter('hora', same ? '' : el.dataset.hora);
      render();
    },
    clear: (el) => { setFilter(el.dataset.field, ''); render(); },
    'clear-all': () => {
      state.f = emptyFilters();
      state.scope = 'crit';
      state.page = 1;
      applyPreset('all');
      $('#f-q').value = '';
      render();
    },
    scope: (el) => { state.scope = el.dataset.scope; state.page = 1; render(); },
    preset: (el) => { applyPreset(el.dataset.preset); state.page = 1; render(); },
    tab: (el) => { state.tab = el.dataset.tab; state.radarAll = false; renderRadar(select()); },
    'radar-all': () => { state.radarAll = !state.radarAll; renderRadar(select()); },
    entity: (el) => openDrawer({ type: el.dataset.type, key: el.dataset.value }),
    record: (el) => openDrawer({ type: 'record', key: el.dataset.k }),
    'drawer-mode': (el) => {
      state.drawer.onlyCrit = el.dataset.mode === 'crit';
      renderDrawer();
      const button = $('[data-act="drawer-mode"][data-mode="' + el.dataset.mode + '"]');
      if (button) button.focus({ preventScroll: true });
    },
    'close-drawer': closeDrawer,
    sort: (el) => {
      const key = el.dataset.key;
      const defaultDir = key === 'data' || key === 'min' ? 'desc' : 'asc';
      state.sort = state.sort.key === key
        ? { key, dir: state.sort.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: defaultDir };
      state.page = 1;
      render();
    },
    page: (el) => {
      state.page = Number(el.dataset.page);
      renderTable(select());
      $('#audit-section').scrollIntoView({ block: 'start' });
    },
    refresh: load,
    csv: exportCSV,
    print: () => window.print(),
    theme: () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark', true),
    'toggle-filters': (el) => {
      const open = $('#filterbar').classList.toggle('is-open');
      el.setAttribute('aria-expanded', String(open));
    }
  };

  function runAction(el) {
    const action = ACTIONS[el.dataset.act];
    if (action) action(el);
  }

  function bind() {
    document.addEventListener('click', (event) => {
      const el = event.target.closest('[data-act]');
      if (el && !el.disabled) runAction(el);
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (state.drawer) closeDrawer();
        else hideTip();
        return;
      }
      // Marcas SVG com role="button" não disparam clique nativo pelo teclado.
      const mark = event.target.closest && event.target.closest('g[data-act]');
      if (mark && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        runAction(mark);
      }
      if (event.target.getAttribute && event.target.getAttribute('role') === 'tab' &&
        (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        const keys = Object.keys(ENTITY);
        const step = event.key === 'ArrowRight' ? 1 : -1;
        state.tab = keys[(keys.indexOf(state.tab) + step + keys.length) % keys.length];
        state.radarAll = false;
        renderRadar(select());
        $('#tab-' + state.tab).focus();
      }
    });

    document.addEventListener('pointermove', (event) => {
      if (event.target.closest('[data-hover-own]')) return;
      const el = event.target.closest('[data-tip]');
      if (el) showTip(el.dataset.tip, event.clientX, event.clientY);
      else hideTip();
    });
    document.addEventListener('focusin', (event) => {
      const el = event.target.closest('[data-tip]');
      if (el && el.matches(':focus-visible')) {
        const box = el.getBoundingClientRect();
        showTip(el.dataset.tip, box.left + Math.min(box.width / 2, 160), box.bottom - 6);
      }
    });
    document.addEventListener('focusout', (event) => { if (event.target.closest('[data-tip]')) hideTip(); });
    window.addEventListener('scroll', hideTip, { passive: true });

    ['frente', 'turno', 'erro', 'canal', 'sucesso'].forEach((field) => {
      $('#f-' + field).addEventListener('change', (e) => { setFilter(field, e.target.value); render(); });
    });

    let searchTimer;
    $('#f-q').addEventListener('input', (e) => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => { setFilter('q', e.target.value.trim()); render(); }, 180);
    });

    const onDate = () => {
      let from = $('#f-from').value || dayToIso(state.minDay);
      let to = $('#f-to').value || dayToIso(state.maxDay);
      if (from > to) [from, to] = [to, from];
      // limita intervalos digitados pela metade (ex.: ano "0002")
      if (isoToDay(from) < state.minDay - 366 || isoToDay(to) > state.maxDay + 366) return;
      state.from = from;
      state.to = to;
      state.preset = 'custom';
      state.f.dia = '';
      state.page = 1;
      render();
    };
    $('#f-from').addEventListener('change', onDate);
    $('#f-to').addEventListener('change', onDate);

    $('#per-page').addEventListener('change', (e) => {
      state.perPage = Number(e.target.value);
      state.page = 1;
      renderTable(select());
    });
    $('#sort-mobile').addEventListener('change', (e) => {
      const [key, dir] = e.target.value.split(':');
      state.sort = { key, dir };
      state.page = 1;
      renderTable(select());
    });

    let resizeTimer;
    let lastWidth = window.innerWidth;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (window.innerWidth === lastWidth || !state.loadedAt || state.printWidth) return;
        lastWidth = window.innerWidth;
        renderCharts();
      }, 160);
    });

    window.addEventListener('beforeprint', preparePrint);
    window.addEventListener('afterprint', finishPrint);
  }

  function init() {
    setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light', false);
    bind();
    trackFilterbar();
    load();
  }

  /* Publica a altura da barra de filtros para o cabeçalho fixo da tabela. */
  function trackFilterbar() {
    const bar = $('#filterbar');
    if (!window.ResizeObserver) return;
    new ResizeObserver(() => {
      document.documentElement.style.setProperty('--filterbar-h', bar.offsetHeight + 'px');
    }).observe(bar);
  }

  init();
})();
