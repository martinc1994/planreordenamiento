(function () {
  const D = window.DATA;
  const fmt = (n, d = 1) => Number(n).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const int = n => Number(n).toLocaleString('es-AR');
  const $ = s => document.querySelector(s);

  /* ---------- helpers ---------- */
  function ringArea(ring) { // km², equirectangular local
    const lat0 = ring.reduce((a, c) => a + c[1], 0) / ring.length * Math.PI / 180;
    const kx = 111.32 * Math.cos(lat0), ky = 110.57;
    let s = 0;
    for (let i = 0; i < ring.length - 1; i++) s += (ring[i][0] * kx) * (ring[i + 1][1] * ky) - (ring[i + 1][0] * kx) * (ring[i][1] * ky);
    return Math.abs(s / 2);
  }
  function featArea(f) {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    return polys.reduce((a, p) => a + ringArea(p[0]) - p.slice(1).reduce((b, h) => b + ringArea(h), 0), 0);
  }
  const secNum = f => parseInt(f.properties.Name.split(' ')[1], 10);
  const secs = D.sectores.features.slice().sort((a, b) => secNum(a) - secNum(b));
  const S1 = D.stats[1], S2 = D.stats[2], S3 = D.stats[3], S4 = D.stats[4], S5 = D.stats[5], S6 = D.stats[6];
  const LETTER = 'ABCDEFG';
  const short = s => s.replace('Linea ', 'L');

  // Unidades óptimas para frecuencias según plan (frecuencias ideales)
  const UNIDADES_OPTIMAS = {
    'A-1': 9,  // San Ramon
    'A-2': 6,  // Colombres-Costanera
    'A-3': 6,  // B° Obispo Piedrabuena
    'A-4': 8,  // El Molino
    'B-5': 10, // El Bosque-Lola Mora
    'B-6': 8,  // Kennedy
    'B-7': 7,  // Municipal
    'B-8': 7,  // Mitre
    'C-9': 10, // Oeste x Dean Funes-Aget
    'C-10': 10,// Oeste x 25-Oconnor
    'C-11': 8, // San Martin por Poviña
    'C-12': 9, // Agrimensor
    'D-13': 11,// Smata-San Miguel
    'D-14': 10,// Smata-Manantial Sur
    'D-15': 7, // Roca Universidad
    'E-1': 9,  // Manantial Sur
    'E-2': 9,  // San Alberto
    'E-3': 7,  // B° Terán (no contemplado en flota prioritaria)
    'E-4': 7,  // 11 de Marzo
    'F-1': 9,  // Mercofrut Autopista
    'F-2': 8,  // Villa Amalia / San Cayetano
    'F-3': 9   // Villa Angelina
  };

  /* ---------- HERO KPIs & TABLAS DE SECTORES (INDEX) ---------- */
  const loadedSectorNums = [1, 2, 3, 4, 5, 6, 7].filter(n => Boolean(D.stats[n]));
  const totalPropRoutes = (D.propuesta && D.propuesta.features) ? D.propuesta.features.length : 0;
  const totalPropStops = (D.paradas_propuesta && D.paradas_propuesta.features) ? D.paradas_propuesta.features.length : 0;

  if ($('#heroKpis')) {
    const totTrx = 2637500;
    $('#heroKpis').innerHTML = [
      [`${loadedSectorNums.length} / ${secs.length}`, 'Sectores cargados con cartografía'],
      [String(totalPropRoutes), 'Recorridos propuestos georreferenciados'],
      [int(totalPropStops), 'Paradas reales vinculadas'],
      [int(totTrx), 'Transacciones mensuales analizadas']
    ].map(k => `<div class="kpi reveal"><b>${k[0]}</b><span>${k[1]}</span></div>`).join('');
  }

  if ($('#tblSectores') && $('#chartSectores')) {
    const maxTrx = Math.max(...secs.map(f => f.properties.TRX_MES));
    $('#tblSectores').innerHTML = `<thead><tr><th>Sector</th><th>Línea</th><th>Superficie (km²)</th><th>Transacciones/mes</th><th>Tarjetas/mes</th><th>Trx por km²</th><th>Estado en visor</th></tr></thead><tbody>` +
      secs.map(f => {
        const n = secNum(f), a = featArea(f), p = f.properties;
        const ln = LETTER[n - 1];
        const hasProp = Boolean(D.stats[n]);
        const routeCnt = hasProp ? D.stats[n].recorridos.length : 0;
        const stopCnt = hasProp && D.paradas_propuesta ? D.paradas_propuesta.features.filter(s => Number(s.properties.sector) === n).length : 0;
        const statusHtml = hasProp
          ? `<span class="tag ${ln.toLowerCase()}">${routeCnt} rec. · ${stopCnt} par.</span>`
          : `<span class="tag l">Pendiente</span>`;
        return `<tr class="${hasProp ? 'hl' : ''}"><td>Sector ${n}</td><td><span class="tag ${ln.toLowerCase()}">${ln}</span></td><td>${fmt(a, 1)}</td><td>${int(p.TRX_MES)}</td><td>${int(p.TARJ_MES)}</td><td>${int(p.TRX_MES / a)}</td><td>${statusHtml}</td></tr>`;
      }).join('') + '</tbody>';

    $('#chartSectores').innerHTML = '<div class="chart-title">Transacciones mensuales por sector</div>' +
      secs.map(f => {
        const n = secNum(f), v = f.properties.TRX_MES;
        const hasProp = Boolean(D.stats[n]);
        return `<div class="bar-row ${hasProp ? 'hl' : ''}"><span>Sector ${n} · Línea ${LETTER[n - 1]}</span><div class="track"><div class="fill" data-w="${v / maxTrx * 100}"></div></div><span class="v">${int(v)}</span></div>`;
      }).join('');

    if ($('#sectoresNote')) {
      const loadedTxt = loadedSectorNums.map(n => `<b>${n} (Línea ${LETTER[n - 1]})</b>`).join(', ');
      const pendingNums = [1, 2, 3, 4, 5, 6, 7].filter(n => !D.stats[n]);
      const pendingTxt = pendingNums.length
        ? ` · Pendientes de incorporación: ${pendingNums.map(n => `Sector ${n} (Línea ${LETTER[n - 1]})`).join(' y ')}.`
        : ' · Cobertura completa de los 7 sectores.';
      $('#sectoresNote').innerHTML = `Sectores cargados actualmente en el visor: ${loadedTxt}${pendingTxt}`;
    }
  }

  /* ---------- Comparativa, Tablas, Conclusiones y Animaciones (INDEX) ---------- */
  if ($('#compare')) {
    const mk = (S, cls, letter) => {
      const m = S.metod, pct = m.propuesta / m.actual * 100, red = 100 - pct;
      const trx = letter === 'E' ? 242043 : 265705;
      return `<article class="cmp reveal">
        <header><h3>${S.nombre}</h3><span class="tag ${cls}">Línea ${letter}</span></header>
        <div class="big"><div><small>Reducción de km</small><b>−${fmt(red)}<span>%</span></b></div><div><small>Propuesta / actual</small><b>${fmt(pct)}<span>%</span></b></div></div>
        <div class="dual">
          <div class="lbl"><span>Red actual</span><b>${fmt(m.actual, 2)} km</b></div><div class="track"><div class="fill a" data-w="100"></div></div>
          <div class="lbl"><span>Red propuesta</span><b>${fmt(m.propuesta, 2)} km</b></div><div class="track"><div class="fill ${cls === 'e' ? 'pe' : 'pf'}" data-w="${pct}"></div></div>
        </div>
        <div class="mini">
          <div><b>${fmt(m.actual - m.propuesta, 2)} km</b><small>menos kilómetros de red</small></div>
          <div><b>${S.recorridos.length}</b><small>recorridos propuestos</small></div>
          <div><b>${int(trx)}</b><small>transacciones/mes · ${fmt(S.area_km2, 1)} km²</small></div>
        </div>
      </article>`;
    };
    $('#compare').innerHTML = mk(S5, 'e', 'E') + mk(S6, 'f', 'F');
  }
  if ($('#bufTxt')) $('#bufTxt').textContent = '350';

  if ($('#tblProp')) {
    const propSectors = loadedSectorNums.map(n => [n, D.stats[n]]);
    let grandRoutes = 0, grandStops = 0, grandKm = 0, grandUnits = 0;
    const bodyHtml = propSectors.map(([n, S]) => {
      const lnLetter = LETTER[n - 1];
      const tagCls = lnLetter.toLowerCase();
      let totUnidades = 0;
      let totStops = 0;
      const rows = S.recorridos.map((r, i) => {
        const feat = D.propuesta.features.find(f => f.properties.sector === n && f.properties.Recorrido === r.Recorrido);
        const fid = feat ? feat.properties.fid : (i + 1);
        const routeKey = `${lnLetter}-${fid}`;
        const un = UNIDADES_OPTIMAS[routeKey];
        const stopsCnt = D.paradas_propuesta ? D.paradas_propuesta.features.filter(s => s.properties.route_key === routeKey).length : 0;
        if (un) totUnidades += un;
        totStops += stopsCnt;
        return `<tr><td>${i === 0 ? 'Sector ' + n : ''}</td><td><span class="tag ${tagCls}">${r.Linea}</span></td><td>${r.Recorrido}</td><td>${stopsCnt > 0 ? int(stopsCnt) : '—'}</td><td>${fmt(r.Longitud, 2)}</td><td><b>${un !== undefined && un > 0 ? un + ' unidades' : '—'}</b></td></tr>`;
      }).join('');
      const totKm = S.recorridos.reduce((a, r) => a + r.Longitud, 0);
      grandRoutes += S.recorridos.length;
      grandStops += totStops;
      grandKm += totKm;
      grandUnits += totUnidades;
      return rows + `<tr class="hl"><td colspan="3"><b>Total Línea ${lnLetter} (Sector ${n})</b></td><td><b>${int(totStops)}</b></td><td><b>${fmt(totKm, 2)}</b></td><td><b>${totUnidades} unidades</b></td></tr>`;
    }).join('');
    const totalRow = `<tr class="hl"><td colspan="3"><b>Total general cargado (${propSectors.length} sectores · ${grandRoutes} recorridos)</b></td><td><b>${int(grandStops)}</b></td><td><b>${fmt(grandKm, 2)}</b></td><td><b>${grandUnits} unidades</b></td></tr>`;
    $('#tblProp').innerHTML = '<thead><tr><th>Sector</th><th>Línea</th><th>Recorrido</th><th>Paradas reales</th><th>Longitud (km)</th><th>Unidades Requeridas (flota)</th></tr></thead><tbody>' + bodyHtml + totalRow + '</tbody>';
  }

  if ($('#tblL5') && $('#tblL6')) {
    const lt = (S, id, n) => {
      const main = S.metod.lineas.map(x => 'Linea ' + x);
      $(id).innerHTML = `<caption>Sector ${n}</caption><thead><tr><th>Línea actual</th><th>km dentro</th><th></th></tr></thead><tbody>` +
        Object.entries(S.lineas_km).map(([k, v]) => `<tr class="${main.includes(k) ? 'hl' : ''}"><td>${short(k)}</td><td>${fmt(v, 2)}</td><td>${main.includes(k) ? '<span class="tag l">principal</span>' : ''}</td></tr>`).join('') + '</tbody>';
    };
    lt(S5, '#tblL5', 5); lt(S6, '#tblL6', 6);
  }

  if ($('#concl')) {
    const r5 = (1 - S5.metod.propuesta / S5.metod.actual) * 100, r6 = (1 - S6.metod.propuesta / S6.metod.actual) * 100;
    const ahorro = ((S5.metod.actual - S5.metod.propuesta) + (S6.metod.actual - S6.metod.propuesta));
    const base = S5.metod.actual + S6.metod.actual;
    $('#concl').innerHTML = `
      <div class="cc reveal"><h3>Sector 5 · Línea E</h3><ul>
        <li>La red propuesta (${fmt(S5.metod.propuesta, 2)} km) equivale al <b>${fmt(100 - r5)}%</b> de la actual (${fmt(S5.metod.actual, 2)} km): <b>−${fmt(r5)}%</b>.</li>
        <li>Hoy lo cubren con ramales puntuales las líneas <b>L6, L17 y L11</b>.</li>
        <li>Cobertura territorial a ≤350 m: el <b>98,4%</b> del sector cuenta con servicio accesible a pie, representando las parcelas sin cobertura sólo una minoría del <b>1,6%</b> (0,18 km²) concentrada en límites periféricos.</li></ul></div>
      <div class="cc reveal"><h3>Sector 6 · Línea F</h3><ul>
        <li>La red propuesta (${fmt(S6.metod.propuesta, 2)} km) equivale al <b>${fmt(100 - r6)}%</b> de la actual (${fmt(S6.metod.actual, 2)} km): <b>−${fmt(r6)}%</b>.</li>
        <li>Hoy lo cubren con ramales puntuales las líneas <b>L6, L11, L4, L8, L1 y L10</b>: seis líneas contra un único servicio unificado.</li>
        <li>Cobertura territorial a ≤350 m: el <b>71,8%</b> del sector dispone de servicio directo. Las áreas sin cobertura representan el <b>28,2%</b> restante y corresponden en su gran mayoría a zonas no residenciales (tierras periurbanas y márgenes ribereños) que incluso el sistema actual no cubre.</li></ul></div>
      <div class="cc wide reveal"><h3>Lectura conjunta del piloto</h3><ul>
        <li>Entre ambos sectores se pasaría de <b>${fmt(base, 2)} km</b> a <b>${fmt(S5.metod.propuesta + S6.metod.propuesta, 2)} km</b> de red: <b>−${fmt(ahorro, 2)} km (${fmt(ahorro / base * 100)}%)</b>.</li>
        <li>El Sector 5 reduce más (${fmt(r5)}%) que el Sector 6 (${fmt(r6)}%): el 6 tiene mayor superficie y una red actual más extensa por sumarse varias líneas.</li>
        <li>El análisis objetivo de cobertura a 350 metros confirma una cobertura casi total en el tejido residencial urbano, asegurando un servicio de proximidad directo y eficiente.</li></ul></div>`;
  }

  if ($('#modelTabs') && $('#modelPanels')) {
    const allSectorNums = [1, 2, 3, 4, 5, 6, 7];
    const indicators = [
      'Configuración de red',
      'Flota en hora pico (07:00 – 09:30)',
      'Flota en hora no pico / valle',
      'Tiempo de vuelta (ciclo completo)',
      'Frecuencia y espera en parada',
      'Cobertura territorial (≤ 350 m)'
    ];
    $('#modelTabs').innerHTML = allSectorNums.map((n, idx) => {
      const ln = LETTER[n - 1];
      return `<button class="m-tab ${idx === 0 ? 'on' : ''}" data-sec="${n}">Sector ${n} · Línea ${ln}</button>`;
    }).join('');
    $('#modelPanels').innerHTML = allSectorNums.map((n, idx) => {
      const ln = LETTER[n - 1];
      const rows = indicators.map(ind => `<tr><td><b>${ind}</b></td><td>—</td><td>—</td><td>—</td></tr>`).join('');
      return `
        <div class="model-panel ${idx === 0 ? 'on' : ''}" id="modelSec${n}">
          <div class="comp-table-card">
            <h4>Matriz comparativa de variables operativas · Sector ${n} (Línea ${ln})</h4>
            <div class="table-scroll">
              <table class="tbl">
                <thead>
                  <tr>
                    <th>Variable / Indicador</th>
                    <th>Sistema Actual (Diagnóstico)</th>
                    <th>Modelo Propuesto (Línea ${ln})</th>
                    <th>Impacto para el Usuario</th>
                  </tr>
                </thead>
                <tbody>${rows}</tbody>
              </table>
            </div>
          </div>
        </div>`;
    }).join('');
  }

  document.querySelectorAll('.m-tab').forEach(b => {
    b.addEventListener('click', () => {
      document.querySelectorAll('.m-tab').forEach(t => t.classList.remove('on'));
      b.classList.add('on');
      const s = b.dataset.sec;
      document.querySelectorAll('.model-panel').forEach(p => p.classList.remove('on'));
      const target = $('#modelSec' + s);
      if (target) target.classList.add('on');
    });
  });

  if (typeof IntersectionObserver !== 'undefined') {
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      e.target.querySelectorAll('[data-w]').forEach(f => f.style.width = f.dataset.w + '%');
      if (e.target.dataset.w) e.target.style.width = e.target.dataset.w + '%';
      io.unobserve(e.target);
    }), { threshold: .15 });
    document.querySelectorAll('.reveal,.chart,.bar-row .fill').forEach(el => io.observe(el));
    document.querySelectorAll('.chart').forEach(c => { const o = new IntersectionObserver(es => { if (es[0].isIntersecting) { c.querySelectorAll('[data-w]').forEach(f => f.style.width = f.dataset.w + '%'); o.disconnect(); } }, { threshold: .2 }); o.observe(c); });
    document.querySelectorAll('.sec h2, .sec .sub, .roadmap, .impact, .card, .step, .comp-table-card, .model-intro').forEach(el => { el.classList.add('reveal'); io.observe(el); });
  }

  /* ---------- MAPA & SIMULACIÓN (VISOR) ---------- */
  const hasMapWorkspace = Boolean($('#map') && typeof L !== 'undefined');
  let map = null;
  if (!hasMapWorkspace) {
    window.startSimulationForRoute = function (routeKey) {
      window.location.href = `/visor?mode=sim&route=${encodeURIComponent(routeKey || '')}`;
    };
  }
  if (hasMapWorkspace) {
  map = L.map('map', { zoomControl: true, preferCanvas: false });
  const light = L.layerGroup([
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', { attribution: 'Tiles © Esri', maxZoom: 16, maxNativeZoom: 16 }),
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxZoom: 16, maxNativeZoom: 16 })
  ]).addTo(map);
  ['sectores', 'actuales', 'afectados', 'cobertura', 'propuesta', 'highlight'].forEach((p, i) => { map.createPane(p); map.getPane(p).style.zIndex = 400 + i * 10; });

  const LINE_PAL = { 'Linea 1': '#b45309', 'Linea 3': '#7c3aed', 'Linea 4': '#0891b2', 'Linea 5': '#ea580c', 'Linea 6': '#be185d', 'Linea 7': '#15803d', 'Linea 8': '#1d4ed8', 'Linea 9': '#9333ea', 'Linea 10': '#a16207', 'Linea 11': '#0f766e', 'Linea 12': '#b91c1c', 'Linea 17': '#4d7c0f', 'Linea 18': '#c026d3', 'Linea 19': '#047857' };
  // Paleta diferenciada de 7 familias cromáticas (Sectores 1 a 7 · Líneas A a G)
  const A_COL = ['#db2777', '#be185d', '#e11d48', '#f43f5e']; // Sector 1 · Línea A (Magenta / Fucsia)
  const B_COL = ['#16a34a', '#15803d', '#65a30d', '#22c55e']; // Sector 2 · Línea B (Verde Esmeralda)
  const C_COL = ['#d97706', '#b45309', '#ca8a04', '#eab308']; // Sector 3 · Línea C (Ámbar / Dorado)
  const D_COL = ['#7c3aed', '#6d28d9', '#9333ea', '#a855f7']; // Sector 4 · Línea D (Violeta / Púrpura)
  const E_COL = ['#0066ff', '#1d4ed8', '#0284c7', '#1e3a8a']; // Sector 5 · Línea E (Azul Cobalto)
  const F_COL = ['#ea580c', '#dc2626', '#c2410c', '#f97316']; // Sector 6 · Línea F (Naranja / Rojo Coral)
  const G_COL = ['#0d9488', '#0f766e', '#0891b2', '#14b8a6']; // Sector 7 · Línea G (Turquesa / Teal)
  const SECTOR_ROUTE_COLORS = { 1: A_COL, 2: B_COL, 3: C_COL, 4: D_COL, 5: E_COL, 6: F_COL, 7: G_COL };
  const GRIS = '#94a3b8';
  const DEFAULT_TIP = '<b>Tip:</b> tocá una línea o un sector para ver sus datos.';
  let activeInfoLayer = null;
  const info = $('#mapInfo');
  const setInfo = (h, layer = null) => {
    info.innerHTML = h;
    activeInfoLayer = layer;
  };
  const resetInfo = () => {
    info.innerHTML = DEFAULT_TIP;
    activeInfoLayer = null;
  };

  // ---------- SECTORES: GESTIÓN DIFERENCIADA (SECTORES 1 A 7) ----------
  const SEC_PALETTE = {
    1: { fill: '#db2777', border: '#9d174d' }, // Sector 1 · Línea A (Magenta)
    2: { fill: '#16a34a', border: '#166534' }, // Sector 2 · Línea B (Verde)
    3: { fill: '#d97706', border: '#92400e' }, // Sector 3 · Línea C (Ámbar)
    4: { fill: '#7c3aed', border: '#5b21b6' }, // Sector 4 · Línea D (Violeta)
    5: { fill: '#0066ff', border: '#1d4ed8' }, // Sector 5 · Línea E (Azul · Piloto)
    6: { fill: '#ea580c', border: '#c2410c' }, // Sector 6 · Línea F (Naranja · Piloto)
    7: { fill: '#0d9488', border: '#115e59' }  // Sector 7 · Línea G (Turquesa)
  };

  const lSectGroup = L.layerGroup().addTo(map);
  const activeSectors = new Map(); // n -> { layer, feat, n }
  const sectorLayersMap = new Map();

  function createSectorLayer(f, n) {
    const isPilot = n === 5 || n === 6;
    const pal = SEC_PALETTE[n] || { fill: '#94a3b8', border: '#94a3b8' };
    const layer = L.geoJSON(f, {
      pane: 'sectores',
      style: () => ({
        color: isPilot ? '#64748b' : '#94a3b8',
        weight: isPilot ? 1.6 : 1.3,
        fillColor: isPilot ? (n === 5 ? '#3b82f6' : '#ea580c') : pal.fill,
        fillOpacity: isPilot ? 0.08 : 0.06,
        opacity: 0.75,
        dashArray: '5 5'
      }),
      onEachFeature: (feat, l) => {
        l.on('click', () => {
          setInfo(`<h5>${feat.properties.Name}</h5>
            <div class="m">
              <b>${int(feat.properties.TRX_MES)}</b> transacciones/mes · <b>${int(feat.properties.TARJ_MES)}</b> tarjetas<br>
              Superficie: <b>${fmt(featArea(feat), 1)} km²</b> · Densidad: <b>${int(feat.properties.TRX_MES / featArea(feat))} trx/km²</b><br>
              <span class="tag ${n === 5 ? 'e' : n === 6 ? 'f' : 'l'}">Línea ${LETTER[n - 1]}${isPilot ? ' · Piloto' : ''}</span>
            </div>`, l);
        });
        l.on('mouseover', () => {
          l.setStyle({ fillOpacity: isPilot ? 0.20 : 0.16, weight: 2.2, opacity: 0.95 });
        });
        l.on('mouseout', () => {
          layer.resetStyle(l);
        });
        l.bindTooltip(`Sector ${n} · Línea ${LETTER[n - 1]}`, {
          permanent: true,
          direction: 'center',
          className: 'sector-label'
        });
      }
    });
    return layer;
  }

  function toggleSector(n, shouldZoom = false) {
    const feat = D.sectores.features.find(x => secNum(x) === n);
    if (!feat) return;

    if (activeSectors.has(n)) {
      // DESACTIVAR
      const item = activeSectors.get(n);
      lSectGroup.removeLayer(item.layer);
      activeSectors.delete(n);
      if (activeInfoLayer === item.layer) resetInfo();
    } else {
      // ACTIVAR
      let layer = sectorLayersMap.get(n);
      if (!layer) {
        layer = createSectorLayer(feat, n);
        sectorLayersMap.set(n, layer);
      }
      lSectGroup.addLayer(layer);
      activeSectors.set(n, { layer, feat, n });

      if (shouldZoom) {
        map.fitBounds(layer.getBounds(), { padding: [35, 35] });
      }

      setInfo(`<h5>${feat.properties.Name}</h5>
        <div class="m">
          <b>${int(feat.properties.TRX_MES)}</b> transacciones/mes · <b>${int(feat.properties.TARJ_MES)}</b> tarjetas<br>
          Superficie: <b>${fmt(featArea(feat), 1)} km²</b> · Densidad: <b>${int(feat.properties.TRX_MES / featArea(feat))} trx/km²</b><br>
          <span class="tag ${n === 5 ? 'e' : n === 6 ? 'f' : 'l'}">Línea ${LETTER[n - 1]}${n === 5 || n === 6 ? ' · Piloto' : ''}</span>
        </div>`, layer);
    }

    syncSectorsUI();
    checkAnyActiveLayers();
  }

  function setAllSectors(enabled) {
    secs.forEach(f => {
      const n = secNum(f);
      const isActive = activeSectors.has(n);
      if (enabled && !isActive) {
        toggleSector(n, false);
      } else if (!enabled && isActive) {
        toggleSector(n, false);
      }
    });
  }

  function setPilotSectors() {
    secs.forEach(f => {
      const n = secNum(f);
      const shouldBeActive = n === 5 || n === 6;
      const isActive = activeSectors.has(n);
      if (shouldBeActive && !isActive) {
        toggleSector(n, false);
      } else if (!shouldBeActive && isActive) {
        toggleSector(n, false);
      }
    });
    map.fitBounds(b56(), { padding: [35, 35] });
  }

  function syncSectorsUI() {
    const cbMaster = $('#L-sectores');
    const count = activeSectors.size;

    if (cbMaster) {
      if (count === secs.length) {
        cbMaster.checked = true;
        cbMaster.indeterminate = false;
      } else if (count > 0) {
        cbMaster.checked = false;
        cbMaster.indeterminate = true;
      } else {
        cbMaster.checked = false;
        cbMaster.indeterminate = false;
      }
    }

    const subtxt = $('#sectorsSubtxt');
    if (subtxt) {
      if (count === 0) {
        subtxt.textContent = '7 polígonos delimitados (individuales)';
      } else if (count === secs.length) {
        subtxt.textContent = 'Todos los sectores activos (7 de 7)';
      } else {
        const activeNames = [...activeSectors.keys()].sort((a,b)=>a-b).map(n => `S${n}`).join(', ');
        subtxt.textContent = `${count} de 7 activos (${activeNames})`;
      }
    }

    secs.forEach(f => {
      const n = secNum(f);
      const isActive = activeSectors.has(n);
      const row = $(`#sectorsList .sec-item-row[data-sec="${n}"]`);
      const cb = $(`#sec-cb-${n}`);
      if (row) row.classList.toggle('active', isActive);
      if (cb) cb.checked = isActive;
    });
  }

  function renderSectorsList() {
    const container = $('#sectorsList');
    if (!container) return;
    const html = secs.map(f => {
      const n = secNum(f);
      const a = featArea(f);
      const pal = SEC_PALETTE[n] || { fill: '#94a3b8' };
      const isPilot = n === 5 || n === 6;
      const tag = isPilot ? `<span class="sec-tag-piloto ${n === 5 ? 'e' : 'f'}">Piloto</span>` : '';
      return `
        <div class="sec-item-row" data-sec="${n}">
          <input type="checkbox" class="sec-item-cb" id="sec-cb-${n}">
          <i class="sec-item-sw" style="background:${pal.fill}"></i>
          <div class="sec-item-info">
            <span class="sec-item-title">Sector ${n}</span>
            <span class="sec-item-line">· Línea ${LETTER[n - 1]}</span>
            ${tag}
          </div>
          <span class="sec-item-km">${fmt(a, 1)} km²</span>
          <button type="button" class="sec-item-zoom" title="Enfocar Sector ${n}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          </button>
        </div>
      `;
    }).join('');

    container.innerHTML = html;

    container.addEventListener('click', e => {
      const zoomBtn = e.target.closest('.sec-item-zoom');
      const row = e.target.closest('.sec-item-row');
      if (!row) return;
      const n = parseInt(row.dataset.sec, 10);
      if (zoomBtn) {
        e.stopPropagation();
        if (!activeSectors.has(n)) toggleSector(n, false);
        const feat = D.sectores.features.find(x => secNum(x) === n);
        if (feat) map.fitBounds(L.geoJSON(feat).getBounds(), { padding: [35, 35] });
        return;
      }
      toggleSector(n, false);
    });
  }

  renderSectorsList();

  // red actual completa (todos los ramales de la ciudad)
  const lAct = L.geoJSON(D.actuales, {
    pane: 'actuales', style: () => ({ color: '#94a3b8', weight: 1.8, opacity: .45 }),
    onEachFeature: (f, l) => {
      l.on('mouseover', () => l.setStyle({ weight: 4.5, opacity: 1, color: '#64748b' }));
      l.on('mouseout', () => lAct.resetStyle(l));
      l.on('click', () => setInfo(`<h5>${f.properties.Nombre}</h5><div class="m">Red actual completa (ciudad) · Ramal: ${f.properties.Ramal}</div>`, lAct));
    }
  });

  // zonas sin cobertura (> 350m de la red propuesta)
  const lCob = L.geoJSON(D.sin_cobertura, {
    pane: 'cobertura',
    style: () => ({
      color: '#dc2626',
      weight: 1.5,
      dashArray: '4 4',
      fillColor: '#ef4444',
      fillOpacity: 0.38
    }),
    onEachFeature: (f, l) => {
      l.on('mouseover', () => l.setStyle({ fillOpacity: 0.65, weight: 2.5 }));
      l.on('mouseout', () => lCob.resetStyle(l));
      l.on('click', () => setInfo(`<h5>Zona sin cobertura (&gt;350 m)</h5><div class="m">Sector ${f.properties.sector} · Superficie: <b>${fmt(f.properties.area_ha, 1)} ha</b> (${fmt(f.properties.area_km2, 2)} km²)<br>Distancia al trazado propuesto más cercano: <b>&gt; 350 metros</b></div>`, lCob));
    }
  });

  // ---------- RAMALES PROPUESTOS: GESTIÓN INDIVIDUAL ----------
  const lPropHighlights = L.layerGroup().addTo(map);
  const activeProposedLayers = new Map(); // key ('E-1', 'E-2', etc.) -> { grp, casing, lineLayer, feat, key }

  const getPropKey = f => `${f.properties.Linea}-${f.properties.fid}`;
  const getPropColor = f => {
    const pal = SECTOR_ROUTE_COLORS[f.properties.sector] || E_COL;
    return pal[(f.properties.fid - 1) % pal.length];
  };

  // ---------- PARADAS REALES DE LA PROPUESTA (LÍNEAS A, B, C, D, E, F) ----------
  const LINEA_A_ROUTES = [
    { key: 'A-1', linea: 'A', sector: 1, ramal: 'San Ramon', label: 'San Ramón', color: A_COL[0], sourceFile: 'ParadasLineaAsector1.geojson' },
    { key: 'A-2', linea: 'A', sector: 1, ramal: 'Colombres-Costanera', label: 'Colombres-Costanera', color: A_COL[1], sourceFile: 'ParadasLineaAsector1.geojson' },
    { key: 'A-3', linea: 'A', sector: 1, ramal: 'B Obispo Piedrabuena', label: 'B° Obispo Piedrabuena', color: A_COL[2], sourceFile: 'ParadasLineaAsector1.geojson' },
    { key: 'A-4', linea: 'A', sector: 1, ramal: 'El Molino', label: 'El Molino', color: A_COL[3], sourceFile: 'ParadasLineaAsector1.geojson' }
  ];

  const LINEA_B_ROUTES = [
    { key: 'B-5', linea: 'B', sector: 2, ramal: 'El Bosque/Lola Mora', label: 'El Bosque-Lola Mora', color: B_COL[0], sourceFile: 'ParadasLineaB.geojson' },
    { key: 'B-6', linea: 'B', sector: 2, ramal: 'Kennedy', label: 'Kennedy', color: B_COL[1], sourceFile: 'ParadasLineaB.geojson' },
    { key: 'B-7', linea: 'B', sector: 2, ramal: 'B Municipal', label: 'Municipal', color: B_COL[2], sourceFile: 'ParadasLineaB.geojson' },
    { key: 'B-8', linea: 'B', sector: 2, ramal: 'Mitre', label: 'Mitre', color: B_COL[3], sourceFile: 'ParadasLineaB.geojson' }
  ];

  const LINEA_C_ROUTES = [
    { key: 'C-9',  linea: 'C', sector: 3, ramal: 'Oeste x Dean Funes/AGET', label: 'Oeste x Dean Funes-Aget', color: C_COL[0], sourceFile: 'ParadasLineaC.geojson' },
    { key: 'C-10', linea: 'C', sector: 3, ramal: 'Oeste x 25/O connor', label: 'Oeste x 25-Oconnor', color: C_COL[1], sourceFile: 'ParadasLineaC.geojson' },
    { key: 'C-11', linea: 'C', sector: 3, ramal: 'B San Martin x Poviña', label: 'San Martin por Poviña', color: C_COL[2], sourceFile: 'ParadasLineaC.geojson' },
    { key: 'C-12', linea: 'C', sector: 3, ramal: 'Agrimensor', label: 'Agrimensor', color: C_COL[3], sourceFile: 'ParadasLineaC.geojson' }
  ];

  const LINEA_D_ROUTES = [
    { key: 'D-13', linea: 'D', sector: 4, ramal: 'Smata-San Miguel', label: 'Smata-San Miguel', color: D_COL[0], sourceFile: 'ParadasLineaD.geojson' },
    { key: 'D-14', linea: 'D', sector: 4, ramal: 'Smata-Manantial Sur', label: 'Smata-Manantial Sur', color: D_COL[1], sourceFile: 'ParadasLineaD.geojson' },
    { key: 'D-15', linea: 'D', sector: 4, ramal: 'Roca-Universidad', label: 'Roca Universidad', color: D_COL[2], sourceFile: 'ParadasLineaD.geojson' }
  ];

  const LINEA_E_ROUTES = [
    { key: 'E-1', linea: 'E', sector: 5, ramal: 'Manantial Sur', label: 'Manantial Sur', color: E_COL[0], sourceFile: 'paradasLineaE.geojson' },
    { key: 'E-2', linea: 'E', sector: 5, ramal: 'San Alberto', label: 'San Alberto', color: E_COL[1], sourceFile: 'paradasLineaE.geojson' },
    { key: 'E-3', linea: 'E', sector: 5, ramal: 'B Teran', label: 'B° Terán', color: E_COL[2], sourceFile: 'paradasLineaE.geojson' },
    { key: 'E-4', linea: 'E', sector: 5, ramal: 'B 11 de Marzo', label: 'B 11 de Marzo', color: E_COL[3], sourceFile: 'paradasLineaE.geojson' }
  ];

  const LINEA_F_ROUTES = [
    { key: 'F-1', linea: 'F', sector: 6, ramal: 'Mercofrut-Autopista', label: 'Mercofrut-Autopista', color: F_COL[0], sourceFile: 'ParadasLineaF.geojson' },
    { key: 'F-2', linea: 'F', sector: 6, ramal: 'Villa Amalia-San Cayetano', label: 'Villa Amalia-San Cayetano', color: F_COL[1], sourceFile: 'ParadasLineaF.geojson' },
    { key: 'F-3', linea: 'F', sector: 6, ramal: 'Villa Angelina', label: 'Villa Angelina', color: F_COL[2], sourceFile: 'ParadasLineaF.geojson' }
  ];

  const ALL_REAL_STOP_ROUTES = [
    ...LINEA_A_ROUTES,
    ...LINEA_B_ROUTES,
    ...LINEA_C_ROUTES,
    ...LINEA_D_ROUTES,
    ...LINEA_E_ROUTES,
    ...LINEA_F_ROUTES
  ];

  function normalizeRamalName(s) {
    return (s || '').toLowerCase().replace(/°/g, '').replace(/\s+/g, ' ').trim();
  }

  function getRealStopsForRoute(routeKey) {
    if (!D.paradas_propuesta || !D.paradas_propuesta.features) return [];
    const meta = ALL_REAL_STOP_ROUTES.find(r => r.key === routeKey);
    if (!meta) return [];
    const targetNorm = normalizeRamalName(meta.ramal);
    return D.paradas_propuesta.features
      .filter(f => {
        const p = f.properties || {};
        if (p.route_key) return p.route_key === routeKey;
        return normalizeRamalName(p.Ramal) === targetNorm;
      })
      .slice()
      .sort((a, b) => (Number(a.properties.Secuencia) || 0) - (Number(b.properties.Secuencia) || 0));
  }

  function isRouteWithRealStops(routeKey) {
    return getRealStopsForRoute(routeKey).length > 0;
  }

  const lMapStopsGroup = L.layerGroup().addTo(map);
  let isSimActive = false;
  let showMapStops = true;

  const StopsToggle = L.Control.extend({
    options: { position: 'topleft' },
    onAdd() {
      const b = L.DomUtil.create('button', 'flow-toggle on');
      b.type = 'button';
      b.id = 'stopsToggle';
      b.innerHTML = '<span class="fdot"></span><span class="ftxt">Paradas: activadas</span>';
      b.title = 'Mostrar u ocultar las paradas de todos los recorridos activos';
      L.DomEvent.disableClickPropagation(b);
      b.addEventListener('click', () => {
        showMapStops = !showMapStops;
        b.classList.toggle('on', showMapStops);
        b.querySelector('.ftxt').textContent = 'Paradas: ' + (showMapStops ? 'activadas' : 'desactivadas');
        updateMapStops();
      });
      return b;
    }
  });
  const stopsToggleBtn = new StopsToggle().addTo(map).getContainer();
  stopsToggleBtn.style.display = 'none';

  const TOTAL_STOPS_A = LINEA_A_ROUTES.reduce((acc, r) => acc + getRealStopsForRoute(r.key).length, 0);
  const TOTAL_STOPS_B = LINEA_B_ROUTES.reduce((acc, r) => acc + getRealStopsForRoute(r.key).length, 0);
  const TOTAL_STOPS_C = LINEA_C_ROUTES.reduce((acc, r) => acc + getRealStopsForRoute(r.key).length, 0);
  const TOTAL_STOPS_D = LINEA_D_ROUTES.reduce((acc, r) => acc + getRealStopsForRoute(r.key).length, 0);
  const TOTAL_STOPS_E = LINEA_E_ROUTES.reduce((acc, r) => acc + getRealStopsForRoute(r.key).length, 0);
  const TOTAL_STOPS_F = LINEA_F_ROUTES.reduce((acc, r) => acc + getRealStopsForRoute(r.key).length, 0);

  function updateMapStops() {
    lMapStopsGroup.clearLayers();
    if (stopsToggleBtn) {
      stopsToggleBtn.style.display = (!isSimActive && activeProposedLayers.size > 0) ? '' : 'none';
    }
    if (isSimActive || !showMapStops || activeProposedLayers.size === 0) return;

    // Agrupar por coordenada para conservar todos los ramales activos (E y F) y sus secuencias cuando comparten parada
    const grouped = new Map();

    ALL_REAL_STOP_ROUTES.forEach(meta => {
      if (!activeProposedLayers.has(meta.key)) return;
      getRealStopsForRoute(meta.key).forEach(f => {
        const p = f.properties || {};
        const coords = f.geometry.coordinates;
        const lat = coords[1], lon = coords[0];
        const coordKey = `${lat.toFixed(5)}_${lon.toFixed(5)}`;

        if (!grouped.has(coordKey)) {
          grouped.set(coordKey, {
            lat,
            lon,
            direccion: p.Direccion || 'Parada sin dirección',
            tipo: p.Tipo || 'Parada Simple',
            color: meta.color,
            entries: []
          });
        }
        const g = grouped.get(coordKey);
        if ((p.Tipo || '').toLowerCase().includes('refugio')) {
          g.tipo = p.Tipo;
        }
        g.entries.push({
          id: p.id,
          linea: p.Linea || meta.linea,
          sector: meta.sector,
          ramal: p.Ramal || meta.label,
          label: meta.label,
          secuencia: p.Secuencia,
          tipo: p.Tipo || 'Parada Simple',
          layer: p.layer || '',
          color: meta.color
        });
      });
    });

    grouped.forEach(g => {
      const isRefugio = (g.tipo || '').toLowerCase().includes('refugio');
      const isShared = g.entries.length > 1;
      const baseRadius = isRefugio ? 5.6 : 4.5;

      const marker = L.circleMarker([g.lat, g.lon], {
        pane: 'highlight',
        radius: baseRadius,
        color: isShared ? '#0f172a' : '#ffffff',
        weight: isRefugio ? 2.2 : 1.7,
        fillColor: g.color,
        fillOpacity: 0.95
      });

      const ramalesTooltip = g.entries
        .map(e => `<span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${e.color};margin-right:4px;"></span>L${e.linea} · ${e.label} · <b>Sec. #${e.secuencia}</b>`)
        .join('<br>');

      marker.bindTooltip(
        `<b>🚏 ${g.direccion}</b><br>` +
        `<small style="color:#fde68a">${g.tipo}</small><br>` +
        `<small style="color:#e2e8f0">${ramalesTooltip}</small>`,
        {
          direction: 'top',
          className: 'leaflet-tooltip'
        }
      );

      marker.on('click', () => {
        const typeCls = isRefugio ? 'refugio' : 'simple';
        const uniqueLines = [...new Set(g.entries.map(e => e.linea))];
        const lineBadges = uniqueLines.map(ln => {
          const idx = LETTER.indexOf(ln);
          const sec = idx >= 0 ? idx + 1 : 5;
          const cls = (ln || 'e').toLowerCase();
          return `<span class="tag ${cls}">Línea ${ln} · Sector ${sec}</span>`;
        }).join(' ');
        const ramalDetails = g.entries.map(e =>
          `<div style="margin-top:3px;"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${e.color};margin-right:5px;"></span><b>Línea ${e.linea} · ${e.ramal}</b> · Secuencia <b>#${e.secuencia}</b> <small style="color:#64748b">(ID ${e.id})</small></div>`
        ).join('');
        setInfo(`<h5>🚏 ${g.direccion}</h5>
          <div class="m">
            <span class="stop-type-badge ${typeCls}">${g.tipo}</span>
            ${lineBadges}
            ${ramalDetails}
            <div style="margin-top:5px;"><small style="color:#64748b">Coordenadas: ${g.lat.toFixed(6)}, ${g.lon.toFixed(6)}</small></div>
          </div>`, marker);
      });

      marker.on('mouseover', () => marker.setRadius(baseRadius + 2.5));
      marker.on('mouseout', () => marker.setRadius(baseRadius));

      lMapStopsGroup.addLayer(marker);
    });
  }

  function syncSingleProposedSectorUI(sectorNum, cbId, subtxtId, totalStops) {
    const feats = D.propuesta.features.filter(f => f.properties.sector === sectorNum);
    const activeFeats = feats.filter(f => activeProposedLayers.has(getPropKey(f)));
    const activeCount = activeFeats.length;
    const cb = $(cbId);
    if (cb) {
      if (activeCount === feats.length && feats.length > 0) {
        cb.checked = true;
        cb.indeterminate = false;
      } else if (activeCount > 0) {
        cb.checked = false;
        cb.indeterminate = true;
      } else {
        cb.checked = false;
        cb.indeterminate = false;
      }
    }

    const subtxt = $(subtxtId);
    if (subtxt) {
      if (activeCount === 0) {
        subtxt.textContent = `Sector ${sectorNum} · ${feats.length} recorridos · ${totalStops} paradas`;
      } else if (activeCount === feats.length) {
        subtxt.textContent = `${feats.length} recorridos activos · ${totalStops} paradas`;
      } else {
        const activeStops = activeFeats.reduce((acc, f) => acc + getRealStopsForRoute(getPropKey(f)).length, 0);
        subtxt.textContent = `${activeCount} de ${feats.length} activos · ${activeStops} paradas`;
      }
    }

    feats.forEach(f => {
      const key = getPropKey(f);
      const isActive = activeProposedLayers.has(key);
      const row = $(`.prop-route-row[data-prop-key="${key}"]`);
      const rowCb = $(`#prop-cb-${key}`);
      if (row) row.classList.toggle('active', isActive);
      if (rowCb) rowCb.checked = isActive;
    });
  }

  function syncProposedMasterCheckboxes() {
    syncSingleProposedSectorUI(1, '#L-A', '#propASubtxt', TOTAL_STOPS_A);
    syncSingleProposedSectorUI(2, '#L-B', '#propBSubtxt', TOTAL_STOPS_B);
    syncSingleProposedSectorUI(3, '#L-C', '#propCSubtxt', TOTAL_STOPS_C);
    syncSingleProposedSectorUI(4, '#L-D', '#propDSubtxt', TOTAL_STOPS_D);
    syncSingleProposedSectorUI(5, '#L-E', '#propESubtxt', TOTAL_STOPS_E);
    syncSingleProposedSectorUI(6, '#L-F', '#propFSubtxt', TOTAL_STOPS_F);
    checkAnyActiveLayers();
    updateMapStops();
  }

  function toggleProposed(key, shouldZoom = false) {
    const f = D.propuesta.features.find(x => getPropKey(x) === key);
    if (!f) return;

    if (activeProposedLayers.has(key)) {
      // DESACTIVAR RECORRIDO Y SUS PARADAS VINCULADAS
      const item = activeProposedLayers.get(key);
      lPropHighlights.removeLayer(item.grp);
      activeProposedLayers.delete(key);
      if (activeInfoLayer === item.grp) resetInfo();
    } else {
      // ACTIVAR RECORRIDO Y SUS PARADAS VINCULADAS
      const col = getPropColor(f);
      const casing = L.geoJSON(f, {
        pane: 'propuesta',
        interactive: false,
        style: () => ({ color: '#ffffff', weight: 8.5, opacity: 0.95, lineCap: 'round', lineJoin: 'round' })
      });
      const lineLayer = L.geoJSON(f, {
        pane: 'propuesta',
        interactive: true,
        style: () => ({ color: col, weight: 5.5, opacity: 0.98, lineCap: 'round', lineJoin: 'round' })
      });

      const grp = L.layerGroup([casing, lineLayer]).addTo(lPropHighlights);
      activeProposedLayers.set(key, { grp, casing, lineLayer, feat: f, key });

      if (shouldZoom) {
        map.fitBounds(lineLayer.getBounds(), { padding: [40, 40], maxZoom: 15 });
      }

      const realStopsCount = getRealStopsForRoute(key).length;
      const unReq = UNIDADES_OPTIMAS[key] || Math.max(1, Math.round(f.properties.Longitud / 2.5));
      const showRouteInfo = () => {
        setInfo(`<h5>Línea ${f.properties.Linea} · ${f.properties.Recorrido}</h5>
          <div class="m">Propuesta Sector ${f.properties.sector} · Longitud: <b>${fmt(f.properties.Longitud, 2)} km</b> (ida y vuelta)<br>
          Paradas vinculadas: <b>${realStopsCount} paradas reales</b> · Flota proyectada: <b>${unReq} unidades</b>.</div>`, grp);
      };

      lineLayer.on('click', showRouteInfo);
      lineLayer.on('mouseover', () => lineLayer.setStyle({ weight: 8 }));
      lineLayer.on('mouseout', () => lineLayer.setStyle({ weight: 5.5 }));

      showRouteInfo();
    }

    syncProposedMasterCheckboxes();
    Flow.refresh();
  }

  function setProposedSectorAll(sectorNum, enabled) {
    D.propuesta.features.filter(f => f.properties.sector === sectorNum).forEach(f => {
      const key = getPropKey(f);
      const isActive = activeProposedLayers.has(key);
      if (enabled && !isActive) {
        toggleProposed(key, false);
      } else if (!enabled && isActive) {
        toggleProposed(key, false);
      }
    });
    if (!enabled) checkAnyActiveLayers();
  }

  function renderProposedSectorList(sectorNum, containerId) {
    const container = $(containerId);
    if (!container) return;
    const feats = D.propuesta.features.filter(f => f.properties.sector === sectorNum);
    container.innerHTML = feats.map(f => {
      const key = getPropKey(f);
      const c = getPropColor(f);
      const isActive = activeProposedLayers.has(key);
      const stopsCount = getRealStopsForRoute(key).length;
      return `
        <div class="sec-item-row prop-route-row ${isActive ? 'active' : ''}" data-prop-key="${key}" data-sec="${sectorNum}">
          <input type="checkbox" class="sec-item-cb" id="prop-cb-${key}" ${isActive ? 'checked' : ''}>
          <i class="sec-item-sw" style="background:${c}"></i>
          <div class="prop-route-info">
            <span class="prop-route-title">${f.properties.Recorrido}</span>
            <div class="prop-route-meta">
              <span class="badge-stops-pill compact" title="${stopsCount} paradas reales vinculadas">🚏 ${stopsCount} paradas</span>
              <span class="prop-route-km">${fmt(f.properties.Longitud, 1)} km</span>
            </div>
          </div>
          <button type="button" class="sec-item-zoom" title="Enfocar recorrido ${f.properties.Recorrido}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          </button>
        </div>
      `;
    }).join('');

    container.addEventListener('click', e => {
      const zoomBtn = e.target.closest('.sec-item-zoom');
      const row = e.target.closest('.prop-route-row');
      if (!row) return;
      const key = row.dataset.propKey;
      if (zoomBtn) {
        e.stopPropagation();
        if (!activeProposedLayers.has(key)) {
          toggleProposed(key, true);
        } else {
          const item = activeProposedLayers.get(key);
          if (item && item.lineLayer) {
            map.fitBounds(item.lineLayer.getBounds(), { padding: [40, 40], maxZoom: 15 });
          }
        }
        return;
      }
      toggleProposed(key, false);
    });
  }

  renderProposedSectorList(1, '#propAList');
  renderProposedSectorList(2, '#propBList');
  renderProposedSectorList(3, '#propCList');
  renderProposedSectorList(4, '#propDList');
  renderProposedSectorList(5, '#propEList');
  renderProposedSectorList(6, '#propFList');

  /* ---- Partículas de sentido de circulación (siguen el orden de vértices de cada trazo) ---- */
  const Flow = (() => {
    const cv = document.createElement('canvas');
    cv.className = 'flow-canvas';
    map.getContainer().appendChild(cv);
    const ctx = cv.getContext('2d');
    const tracks = []; // [{key, pts, cum, total, color, n, phase}]
    const REDUCE = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const SPEED = 220, TRAIL = 7; // m/s, puntos de estela
    let raf = null, last = 0, hidden = false, enabled = true;

    function build() {
      tracks.length = 0;
      D.propuesta.features.forEach(f => {
        const key = getPropKey(f);
        const col = getPropColor(f);
        const nReq = UNIDADES_OPTIMAS[key] - 2 !== undefined ? UNIDADES_OPTIMAS[key] - 2 : Math.max(1, Math.round(f.properties.Longitud / 2.5));
        if (nReq <= 0) return;

        const parts = f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates];
        parts.forEach(pts => {
          if (pts.length < 2) return;
          const lat0 = pts[0][1] * Math.PI / 180, kx = 111320 * Math.cos(lat0), ky = 110570;
          const cum = [0];
          for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot((pts[i][0] - pts[i - 1][0]) * kx, (pts[i][1] - pts[i - 1][1]) * ky));
          const total = cum[cum.length - 1];
          if (total < 50) return;
          tracks.push({ key, pts, cum, total, color: col, n: nReq, phase: Math.random() });
        });
      });
    }

    function at(r, d) {
      const c = r.cum; let lo = 0, hi = c.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; c[m] <= d ? lo = m : hi = m; }
      const t = (d - c[lo]) / ((c[hi] - c[lo]) || 1), a = r.pts[lo], b = r.pts[hi];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    function resize() {
      const s = map.getSize(), dpr = window.devicePixelRatio || 1;
      cv.width = s.x * dpr; cv.height = s.y * dpr; cv.style.width = s.x + 'px'; cv.style.height = s.y + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function frame(ts) {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (ts - last) / 1000 || 0); last = ts;
      const s = map.getSize();
      ctx.clearRect(0, 0, s.x, s.y);
      if (hidden || !enabled) return;
      const z = map.getZoom(), size = Math.max(3, Math.min(6.5, 2.2 + (z - 12) * .6));
      tracks.forEach(r => {
        // Solo renderizar si el ramal está activo individualmente
        if (!activeProposedLayers.has(r.key)) return;

        r.phase = (r.phase + (REDUCE ? 0 : dt * SPEED / r.total)) % 1;
        const gap = 1 / r.n;
        for (let k = 0; k < r.n; k++) {
          for (let j = 0; j < TRAIL; j++) {
            let u = ((r.phase + k * gap) % 1) - j * (16 / r.total);
            if (u < 0) u += 1;
            const p = map.latLngToContainerPoint(L.latLng(...at(r, u * r.total).reverse()));
            if (p.x < -10 || p.y < -10 || p.x > s.x + 10 || p.y > s.y + 10) continue;
            const a = 1 - j / TRAIL, rad = size * (0.45 + 0.55 * a);
            ctx.globalAlpha = a;
            ctx.beginPath(); ctx.arc(p.x, p.y, rad, 0, 6.2832);
            ctx.fillStyle = j === 0 ? '#fff' : r.color; ctx.fill();
            if (j === 0) { ctx.lineWidth = 2.2; ctx.strokeStyle = r.color; ctx.stroke(); }
          }
        }
      });
      ctx.globalAlpha = 1;
    }
    function start() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
    function refresh() {
      const any = activeProposedLayers.size > 0;
      btn.style.display = any ? '' : 'none';
      if (any) start(); else if (raf) { cancelAnimationFrame(raf); raf = null; ctx.clearRect(0, 0, cv.width, cv.height); }
    }
    const Toggle = L.Control.extend({
      options: { position: 'topleft' },
      onAdd() {
        const b = L.DomUtil.create('button', 'flow-toggle on');
        b.type = 'button'; b.id = 'flowToggle';
        b.innerHTML = '<span class="fdot"></span><span class="ftxt">Sentido: activado</span>';
        b.title = 'Mostrar u ocultar las partículas de sentido de circulación';
        L.DomEvent.disableClickPropagation(b);
        b.addEventListener('click', () => {
          enabled = !enabled;
          b.classList.toggle('on', enabled);
          b.querySelector('.ftxt').textContent = 'Sentido: ' + (enabled ? 'activado' : 'desactivado');
          if (!enabled) ctx.clearRect(0, 0, cv.width, cv.height);
        });
        return b;
      }
    });
    const btn = new Toggle().addTo(map).getContainer();
    btn.style.display = 'none';
    build();
    resize();
    map.on('resize', resize);
    map.on('zoomstart', () => { hidden = true; });
    map.on('zoomend', () => { hidden = false; });
    document.addEventListener('visibilitychange', () => { if (document.hidden && raf) { cancelAnimationFrame(raf); raf = null; } else refresh(); });
    refresh();
    return { refresh };
  })();

  // ---------- RAMALES DEL SISTEMA ACTUAL ----------
  const cleanStr = s => (s || '').replace(/\ufffd/g, 'ñ').replace(/Chaaritos|Chaaritos/g, 'Chañaritos').replace(/Pea|Pea/g, 'Peña');
  function calcKm(coords) {
    let d = 0;
    for (let i = 1; i < coords.length; i++) {
      const lat0 = (coords[i][1] + coords[i - 1][1]) / 2 * Math.PI / 180;
      const kx = 111.32 * Math.cos(lat0), ky = 110.57;
      d += Math.hypot((coords[i][0] - coords[i - 1][0]) * kx, (coords[i][1] - coords[i - 1][1]) * ky);
    }
    return d;
  }

  // Ordenar numéricamente por línea (1, 3, 4, ... 19) y luego por nombre de ramal
  const getLineNum = f => parseInt((f.properties.Line || '').replace(/\D/g, ''), 10) || 0;
  const actSorted = D.actuales.features.slice().sort((a, b) => {
    const nA = getLineNum(a), nB = getLineNum(b);
    if (nA !== nB) return nA - nB;
    return (a.properties.Ramal || '').localeCompare(b.properties.Ramal || '');
  });

  const lActHighlights = L.layerGroup().addTo(map);
  const activeActualLayers = new Map(); // fid -> { grp, lineLayer }

  const ACT_COL = '#526071'; // Tonalidad grisácea para todo el sistema actual

  function renderActualesList(filterText = '') {
    const term = filterText.toLowerCase().trim();
    const rows = [];
    actSorted.forEach(f => {
      const fid = f.properties.fid;
      const lineName = cleanStr(f.properties.Line);
      const ramalName = cleanStr(f.properties.Ramal);
      const fullName = cleanStr(f.properties.Nombre);
      if (term && !fullName.toLowerCase().includes(term) && !lineName.toLowerCase().includes(term) && !ramalName.toLowerCase().includes(term)) {
        return;
      }
      const col = ACT_COL;
      const km = f.km || (f.km = calcKm(f.geometry.coordinates));
      const isActive = activeActualLayers.has(fid);
      rows.push(`<div class="lg-row ${isActive ? 'active' : ''}" data-fid="${fid}" title="${fullName} · ${fmt(km, 1)} km"><i style="background:${col}"></i><span>${fullName}</span><small style="color:#667085">${fmt(km, 1)} km</small></div>`);
    });
    const container = $('#legendActuales');
    if (container) {
      container.innerHTML = rows.length ? rows.join('') : '<div style="padding:10px 0;font-size:12px;color:var(--mut)">No se encontraron ramales</div>';
    }
  }

  function toggleActual(fid) {
    const f = D.actuales.features.find(x => x.properties.fid == fid);
    if (!f) return;
    const rowEl = $(`#legendActuales .lg-row[data-fid="${fid}"]`);
    const btnClear = $('#btnClearActuales');

    if (activeActualLayers.has(fid)) {
      // DESACTIVAR
      const item = activeActualLayers.get(fid);
      lActHighlights.removeLayer(item.grp);
      activeActualLayers.delete(fid);
      if (rowEl) rowEl.classList.remove('active');

      if (activeActualLayers.size === 0) {
        if (btnClear) btnClear.style.display = 'none';
        resetInfo();
      } else {
        if (btnClear) btnClear.textContent = `Limpiar (${activeActualLayers.size})`;
      }
    } else {
      // ACTIVAR
      const casing = L.geoJSON(f, {
        pane: 'highlight',
        interactive: false,
        style: () => ({ color: '#ffffff', weight: 7.5, opacity: 0.95, lineCap: 'round', lineJoin: 'round' })
      });
      const lineLayer = L.geoJSON(f, {
        pane: 'highlight',
        interactive: true,
        style: () => ({ color: ACT_COL, weight: 4.8, opacity: 1, lineCap: 'round', lineJoin: 'round' })
      });

      const grp = L.layerGroup([casing, lineLayer]).addTo(lActHighlights);
      activeActualLayers.set(fid, { grp, lineLayer });
      if (rowEl) rowEl.classList.add('active');

      if (btnClear) {
        btnClear.style.display = '';
        btnClear.textContent = activeActualLayers.size > 1 ? `Limpiar (${activeActualLayers.size})` : 'Limpiar';
      }

      // Zoom al trazo
      map.fitBounds(lineLayer.getBounds(), { padding: [40, 40], maxZoom: 15 });

      // Click sobre el trazado resaltado en el mapa permite desactivarlo
      lineLayer.on('click', () => {
        toggleActual(fid);
      });
      lineLayer.on('mouseover', () => lineLayer.setStyle({ weight: 6.8, color: '#334155' }));
      lineLayer.on('mouseout', () => lineLayer.setStyle({ weight: 4.8, color: ACT_COL }));

      // Info card
      const cName = cleanStr(f.properties.Nombre);
      const km = f.km || calcKm(f.geometry.coordinates);
      setInfo(`<h5>${cName}</h5><div class="m">Ramal actual · <b>${cleanStr(f.properties.Ramal)}</b><br>Longitud total: <b>${fmt(km, 1)} km</b></div>`, lActHighlights);
    }
  }

  // Render inicial de ramales actuales
  renderActualesList();

  // Eventos de lista y búsqueda
  $('#legendActuales')?.addEventListener('click', e => {
    const r = e.target.closest('.lg-row');
    if (!r) return;
    const fid = parseInt(r.dataset.fid, 10);
    toggleActual(fid);
  });

  $('#btnClearActuales')?.addEventListener('click', () => {
    lActHighlights.clearLayers();
    activeActualLayers.clear();
    document.querySelectorAll('#legendActuales .lg-row.active').forEach(el => el.classList.remove('active'));
    $('#btnClearActuales').style.display = 'none';
    resetInfo();
  });

  $('#searchActuales')?.addEventListener('input', e => {
    renderActualesList(e.target.value);
  });

  // toggles
  const checkAnyActiveLayers = () => {
    const anyChecked = [...document.querySelectorAll('input[id^="L-"]')].some(c => c.checked || c.indeterminate) ||
      (activeActualLayers && activeActualLayers.size > 0) ||
      (activeProposedLayers && activeProposedLayers.size > 0) ||
      (activeSectors && activeSectors.size > 0);
    if (!anyChecked) {
      resetInfo();
    }
  };

  const bind = (id, layer) => {
    const el = $(id);
    if (el) {
      el.addEventListener('change', e => {
        if (e.target.checked) {
          layer.addTo(map);
        } else {
          map.removeLayer(layer);
          if (activeInfoLayer === layer) {
            resetInfo();
          }
        }
        checkAnyActiveLayers();
      });
    }
  };
  bind('#L-actuales', lAct);
  bind('#L-cob', lCob);

  // Toggle master para Sectores (1 a 7)
  $('#L-sectores')?.addEventListener('change', e => {
    const isChecked = e.target.checked;
    e.target.indeterminate = false;
    setAllSectors(isChecked);
  });

  // Toggle colapso/despliegue del subpanel de sectores
  const toggleSectorsSubpanel = (forceState = null) => {
    const panel = $('#sectorsSubpanel');
    const btn = $('#btnToggleSecSub');
    const txt = $('#txtToggleSecSub');
    if (!panel) return;
    const isCurrentlyCollapsed = panel.classList.contains('collapsed');
    const nextCollapsed = forceState !== null ? forceState : !isCurrentlyCollapsed;
    panel.classList.toggle('collapsed', nextCollapsed);
    if (btn) btn.classList.toggle('collapsed', nextCollapsed);
    if (txt) txt.textContent = nextCollapsed ? 'Desplegar' : 'Contraer';
  };

  $('#btnToggleSecSub')?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleSectorsSubpanel();
  });

  // Botones de acción rápida de sectores
  $('#btnSecAll')?.addEventListener('click', () => setAllSectors(true));
  $('#btnSecNone')?.addEventListener('click', () => setAllSectors(false));
  $('#btnSecPiloto')?.addEventListener('click', () => setPilotSectors());

  // Sector 1 · Propuesta Línea A (recorridos + paradas vinculadas)
  $('#L-A')?.addEventListener('change', e => {
    const isChecked = e.target.checked;
    e.target.indeterminate = false;
    setProposedSectorAll(1, isChecked);
  });

  $('#btnTogglePropASub')?.addEventListener('click', e => {
    e.stopPropagation();
    const panel = $('#propASubpanel');
    const btn = $('#btnTogglePropASub');
    const txt = $('#txtTogglePropASub');
    if (!panel) return;
    const nextCollapsed = panel.classList.toggle('collapsed');
    if (btn) btn.classList.toggle('collapsed', nextCollapsed);
    if (txt) txt.textContent = nextCollapsed ? 'Desplegar' : 'Contraer';
  });

  $('#btnPropAAll')?.addEventListener('click', () => setProposedSectorAll(1, true));
  $('#btnPropANone')?.addEventListener('click', () => setProposedSectorAll(1, false));

  // Sector 2 · Propuesta Línea B (recorridos + paradas vinculadas)
  $('#L-B')?.addEventListener('change', e => {
    const isChecked = e.target.checked;
    e.target.indeterminate = false;
    setProposedSectorAll(2, isChecked);
  });

  $('#btnTogglePropBSub')?.addEventListener('click', e => {
    e.stopPropagation();
    const panel = $('#propBSubpanel');
    const btn = $('#btnTogglePropBSub');
    const txt = $('#txtTogglePropBSub');
    if (!panel) return;
    const nextCollapsed = panel.classList.toggle('collapsed');
    if (btn) btn.classList.toggle('collapsed', nextCollapsed);
    if (txt) txt.textContent = nextCollapsed ? 'Desplegar' : 'Contraer';
  });

  $('#btnPropBAll')?.addEventListener('click', () => setProposedSectorAll(2, true));
  $('#btnPropBNone')?.addEventListener('click', () => setProposedSectorAll(2, false));

  // Sector 3 · Propuesta Línea C (recorridos + paradas vinculadas)
  $('#L-C')?.addEventListener('change', e => {
    const isChecked = e.target.checked;
    e.target.indeterminate = false;
    setProposedSectorAll(3, isChecked);
  });

  $('#btnTogglePropCSub')?.addEventListener('click', e => {
    e.stopPropagation();
    const panel = $('#propCSubpanel');
    const btn = $('#btnTogglePropCSub');
    const txt = $('#txtTogglePropCSub');
    if (!panel) return;
    const nextCollapsed = panel.classList.toggle('collapsed');
    if (btn) btn.classList.toggle('collapsed', nextCollapsed);
    if (txt) txt.textContent = nextCollapsed ? 'Desplegar' : 'Contraer';
  });

  $('#btnPropCAll')?.addEventListener('click', () => setProposedSectorAll(3, true));
  $('#btnPropCNone')?.addEventListener('click', () => setProposedSectorAll(3, false));

  // Sector 4 · Propuesta Línea D (recorridos + paradas vinculadas)
  $('#L-D')?.addEventListener('change', e => {
    const isChecked = e.target.checked;
    e.target.indeterminate = false;
    setProposedSectorAll(4, isChecked);
  });

  $('#btnTogglePropDSub')?.addEventListener('click', e => {
    e.stopPropagation();
    const panel = $('#propDSubpanel');
    const btn = $('#btnTogglePropDSub');
    const txt = $('#txtTogglePropDSub');
    if (!panel) return;
    const nextCollapsed = panel.classList.toggle('collapsed');
    if (btn) btn.classList.toggle('collapsed', nextCollapsed);
    if (txt) txt.textContent = nextCollapsed ? 'Desplegar' : 'Contraer';
  });

  $('#btnPropDAll')?.addEventListener('click', () => setProposedSectorAll(4, true));
  $('#btnPropDNone')?.addEventListener('click', () => setProposedSectorAll(4, false));

  // Sector 5 · Propuesta Línea E (recorridos + paradas vinculadas)
  $('#L-E')?.addEventListener('change', e => {
    const isChecked = e.target.checked;
    e.target.indeterminate = false;
    setProposedSectorAll(5, isChecked);
  });

  $('#btnTogglePropESub')?.addEventListener('click', e => {
    e.stopPropagation();
    const panel = $('#propESubpanel');
    const btn = $('#btnTogglePropESub');
    const txt = $('#txtTogglePropESub');
    if (!panel) return;
    const nextCollapsed = panel.classList.toggle('collapsed');
    if (btn) btn.classList.toggle('collapsed', nextCollapsed);
    if (txt) txt.textContent = nextCollapsed ? 'Desplegar' : 'Contraer';
  });

  $('#btnPropEAll')?.addEventListener('click', () => setProposedSectorAll(5, true));
  $('#btnPropENone')?.addEventListener('click', () => setProposedSectorAll(5, false));

  // Sector 6 · Propuesta Línea F (recorridos + paradas vinculadas)
  $('#L-F')?.addEventListener('change', e => {
    const isChecked = e.target.checked;
    e.target.indeterminate = false;
    setProposedSectorAll(6, isChecked);
  });

  $('#btnTogglePropFSub')?.addEventListener('click', e => {
    e.stopPropagation();
    const panel = $('#propFSubpanel');
    const btn = $('#btnTogglePropFSub');
    const txt = $('#txtTogglePropFSub');
    if (!panel) return;
    const nextCollapsed = panel.classList.toggle('collapsed');
    if (btn) btn.classList.toggle('collapsed', nextCollapsed);
    if (txt) txt.textContent = nextCollapsed ? 'Desplegar' : 'Contraer';
  });

  $('#btnPropFAll')?.addEventListener('click', () => setProposedSectorAll(6, true));
  $('#btnPropFNone')?.addEventListener('click', () => setProposedSectorAll(6, false));

  document.querySelectorAll('input[id^="L-"]').forEach(c => {
    c.checked = false;
    c.indeterminate = false;
  });

  // foco
  const b56 = () => L.geoJSON(D.propuesta).getBounds();
  const bSec = n => {
    const f = D.sectores.features.find(x => secNum(x) === n);
    return f ? L.geoJSON(f).getBounds() : b56();
  };
  function focus(f) {
    document.querySelectorAll('#focus button').forEach(b => b.classList.toggle('on', b.dataset.f === f));
    const b = f === 'all' ? b56() : f === 'city' ? L.geoJSON(D.sectores).getBounds() : bSec(+f);
    map.flyToBounds(b, { padding: [30, 30], duration: .9 });
  }
  $('#focus')?.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const f = b.dataset.f;
    focus(f);
    if (f === '5' || f === '6') {
      const n = parseInt(f, 10);
      if (!activeSectors.has(n)) toggleSector(n, false);
    }
  });
  map.fitBounds(b56(), { padding: [30, 30] });
  setInfo('<b>Tip:</b> tocá una línea o un sector para ver sus datos.');

  /* ==========================================================================
     MOTOR Y ESTUDIO DE SIMULACIÓN DE TRANSPORTE PÚBLICO (DIRECTIVA)
     ========================================================================== */
  const CENTRO_BOUNDS = {
    latMin: -26.840,
    latMax: -26.820,
    lngMin: -65.220,
    lngMax: -65.195
  };

  function isPointInCentro(lng, lat) {
    return lat >= CENTRO_BOUNDS.latMin && lat <= CENTRO_BOUNDS.latMax &&
           lng >= CENTRO_BOUNDS.lngMin && lng <= CENTRO_BOUNDS.lngMax;
  }

  function haversineM(c1, c2) {
    const lat0 = (c1[1] + c2[1]) / 2 * Math.PI / 180;
    const kx = 111320 * Math.cos(lat0), ky = 110570;
    return Math.hypot((c2[0] - c1[0]) * kx, (c2[1] - c1[1]) * ky);
  }

  const Sim = {
    active: false,
    routeKey: 'E-1',
    routeFeature: null,
    fleetCount: 9,
    speedPeri: 22,      // km/h
    speedCentro: 16,    // km/h
    dwellTime: 30,      // s (promedio de detención en parada)
    timeSpeed: 15,      // multiplicador de velocidad
    currentTime: 25200, // 07:00:00 (segundos desde las 00:00)
    startTime: 21600,   // 06:00:00
    endTime: 46800,     // 13:00:00
    isPlaying: true,
    rafId: null,
    lastTs: 0,
    lastFleetRenderTs: 0,
    showStops: true,
    showCentroArea: true,

    // Geometría y paradas reales
    totalMeters: 0,
    periMeters: 0,
    centroMeters: 0,
    stops: [],
    cumDists: [],
    coords: [],

    // Capas de mapa Leaflet
    layerGroup: L.layerGroup().addTo(map),
    layerRoute: null,
    layerStops: L.layerGroup(),
    layerBuses: L.layerGroup(),
    layerFieldSegments: L.layerGroup(),
    layerActiveSegment: L.layerGroup(),
    layerCentroArea: null,

    // Relevamiento operativo real por segmentos + Visor de video
    fieldSurvey: null,
    fieldScenario: 'valle', // 'valle' | 'pico' | 'auto'
    lastAutoScenario: 'valle',
    fieldMediaFiles: [],
    localSegmentMedia: {},
    showFieldCam: true,
    followTrackedBus: false,
    trackedBusId: 1,
    lastRenderedSegId: null,
    activeMediaIdx: 0,

    // Unidades
    buses: [],
    selectedBusId: null
  };

  Sim.layerGroup.addLayer(Sim.layerFieldSegments);
  Sim.layerGroup.addLayer(Sim.layerActiveSegment);
  Sim.layerGroup.addLayer(Sim.layerStops);
  Sim.layerGroup.addLayer(Sim.layerBuses);

  // Inicializar polígono del área central (Macrocentro)
  const centroPolyCoords = [
    [CENTRO_BOUNDS.latMax, CENTRO_BOUNDS.lngMin],
    [CENTRO_BOUNDS.latMax, CENTRO_BOUNDS.lngMax],
    [CENTRO_BOUNDS.latMin, CENTRO_BOUNDS.lngMax],
    [CENTRO_BOUNDS.latMin, CENTRO_BOUNDS.lngMin]
  ];
  Sim.layerCentroArea = L.polygon(centroPolyCoords, {
    pane: 'sectores',
    color: '#ea580c',
    weight: 1.8,
    dashArray: '6 6',
    fillColor: '#f97316',
    fillOpacity: 0.08,
    interactive: true
  }).bindTooltip('Área Central / Macrocentro (Zona de Congestión · 15-20 km/h)', { sticky: true });

  function getCoordAtDist(d) {
    const cum = Sim.cumDists, pts = Sim.coords;
    if (!cum.length || pts.length < 2) return { coord: [-65.20, -26.83], angle: 0, segIndex: 0 };
    const target = ((d % Sim.totalMeters) + Sim.totalMeters) % Sim.totalMeters;
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      cum[m] <= target ? lo = m : hi = m;
    }
    const span = (cum[hi] - cum[lo]) || 1;
    const t = Math.max(0, Math.min(1, (target - cum[lo]) / span));
    const a = pts[lo], b = pts[hi];
    const lng = a[0] + (b[0] - a[0]) * t;
    const lat = a[1] + (b[1] - a[1]) * t;
    const angle = Math.atan2((b[1] - a[1]) * 1.1, (b[0] - a[0])) * 180 / Math.PI;
    return { coord: [lng, lat], angle, segIndex: lo };
  }

  /* ---- MOTOR DE RELEVAMIENTO REAL POR SEGMENTOS & VISOR DE VIDEO ---- */
  function getFieldSurvey(routeKey) {
    return (window.RELEVAMIENTOS && window.RELEVAMIENTOS[routeKey]) || null;
  }

  function getActiveFieldScenario() {
    if (Sim.fieldScenario === 'auto') {
      const sec = Sim.currentTime || 25200;
      const isPeak = (sec >= 25200 && sec <= 34200) || (sec >= 43200 && sec <= 48600);
      return isPeak ? 'pico' : 'valle';
    }
    return Sim.fieldScenario === 'pico' ? 'pico' : 'valle';
  }

  function getFieldSegmentDurationMin(seg, scenario = null) {
    const sc = scenario || getActiveFieldScenario();
    return sc === 'pico' ? (seg.timePicoMin || seg.timeValleMin) : seg.timeValleMin;
  }

  function getFieldSurveyMaxKm(survey) {
    if (!survey || !survey.segments || !survey.segments.length) return 1;
    return Math.max(...survey.segments.map(s => s.endKm)) || 1;
  }

  function getFieldSegmentAtDist(distMeters) {
    const survey = Sim.fieldSurvey;
    if (!survey || !survey.segments || !survey.segments.length) return null;
    const totalM = Sim.totalMeters || 1;
    const maxKm = getFieldSurveyMaxKm(survey);
    const normD = ((distMeters % totalM) + totalM) % totalM;
    const km = (normD / totalM) * maxKm;

    let seg = survey.segments.find(s => km >= s.startKm && km < s.endKm);
    if (!seg) seg = survey.segments[survey.segments.length - 1];

    const segSpanKm = Math.max(0.05, seg.endKm - seg.startKm);
    const segLenMeters = (segSpanKm / maxKm) * totalM;
    const scenario = getActiveFieldScenario();
    const durationMin = getFieldSegmentDurationMin(seg, scenario);
    const durationSec = Math.max(10, durationMin * 60);
    const speedMs = segLenMeters / durationSec;
    const speedKmH = speedMs * 3.6;

    // Velocidad de marcha entre paradas dentro del tramo:
    // compensa el tiempo real de detención en las paradas del segmento para que
    // marcha + detenciones cumplan exactamente el tiempo medido del tramo (91m Valle / 100m Pico).
    const startM = (seg.startKm / maxKm) * totalM;
    const endM = (seg.endKm / maxKm) * totalM;
    const stopsInSeg = (Sim.stops || []).filter(st => st.distMeters >= startM && st.distMeters < endM).length;
    const expectedDwellSec = Math.min(durationSec * 0.62, stopsInSeg * (Sim.dwellTime || 30));
    const driveSec = Math.max(15, durationSec - expectedDwellSec);
    const driveSpeedMs = segLenMeters / driveSec;
    const driveSpeedKmH = driveSpeedMs * 3.6;

    const progressPct = Math.max(0, Math.min(100, ((km - seg.startKm) / segSpanKm) * 100));

    // Calcular acumulado en orden de la tabla para el escenario actual
    const ordered = survey.segments.slice().sort((a, b) => a.tableOrder - b.tableOrder);
    let acumMin = 0;
    for (const s of ordered) {
      acumMin += getFieldSegmentDurationMin(s, scenario);
      if (s.id === seg.id) break;
    }

    return {
      seg,
      segLenMeters,
      durationMin,
      durationSec,
      speedMs,
      speedKmH,
      driveSpeedMs,
      driveSpeedKmH,
      stopsInSeg,
      progressPct,
      scenario,
      acumMin
    };
  }

  function getSegmentLatLngs(seg) {
    const survey = Sim.fieldSurvey;
    if (!survey || !Sim.coords.length || !Sim.cumDists.length) return [];
    const totalM = Sim.totalMeters || 1;
    const maxKm = getFieldSurveyMaxKm(survey);
    const startM = (seg.startKm / maxKm) * totalM;
    const endM = (seg.endKm / maxKm) * totalM;
    const out = [];
    const pStart = getCoordAtDist(startM).coord;
    out.push([pStart[1], pStart[0]]);
    for (let i = 0; i < Sim.cumDists.length; i++) {
      if (Sim.cumDists[i] > startM && Sim.cumDists[i] < endM) {
        out.push([Sim.coords[i][1], Sim.coords[i][0]]);
      }
    }
    const pEnd = getCoordAtDist(endM).coord;
    out.push([pEnd[1], pEnd[0]]);
    return out;
  }

  function resolveRemoteMediaUrl(rawUrl) {
    if (!rawUrl) return '';
    if (/^https?:\/\//i.test(rawUrl) || rawUrl.startsWith('/') || rawUrl.startsWith('blob:')) {
      return rawUrl;
    }
    const base = (Sim.fieldSurvey && Sim.fieldSurvey.mediaBaseUrl || '').replace(/\/+$/, '');
    return base ? `${base}/${rawUrl.replace(/^\/+/, '')}` : rawUrl;
  }

  function getMediaForSegment(seg) {
    if (!seg || !Sim.fieldSurvey) return [];
    const key = `${Sim.routeKey}:${seg.id}`;
    const localList = Sim.localSegmentMedia[key] || [];

    // Videos/imágenes remotos declarados en relevamientos.js (ej. Cloudflare R2)
    const configuredList = [];
    if (Array.isArray(seg.media)) {
      seg.media.forEach(item => {
        const url = resolveRemoteMediaUrl(item && item.url);
        if (url) {
          configuredList.push({
            kind: item.kind || 'video',
            name: item.name || url.split('/').pop() || seg.id,
            url,
            source: item.source || 'cloudflare-r2'
          });
        }
      });
    }
    if (seg.videoUrl) {
      const url = resolveRemoteMediaUrl(seg.videoUrl);
      if (url) {
        configuredList.push({
          kind: 'video',
          name: url.split('/').pop() || `${seg.id}.mp4`,
          url,
          source: 'cloudflare-r2'
        });
      }
    }

    const hints = (seg.mediaHints || [seg.id]).map(h => h.toLowerCase());
    const serverList = (Sim.fieldMediaFiles || []).filter(file => {
      const nm = (file.name || '').toLowerCase();
      return hints.some(h => nm.includes(h));
    });

    // Local previews primero, luego Cloudflare R2 / remoto, luego archivos locales del servidor
    const seenUrls = new Set();
    return [...localList, ...configuredList, ...serverList].filter(item => {
      if (!item || !item.url || seenUrls.has(item.url)) return false;
      seenUrls.add(item.url);
      return true;
    });
  }

  function renderFieldSegmentsOnMap() {
    Sim.layerFieldSegments.clearLayers();
    Sim.layerActiveSegment.clearLayers();
    const survey = Sim.fieldSurvey;
    if (!survey || !survey.segments) return;

    const totalM = Sim.totalMeters || 1;
    const maxKm = getFieldSurveyMaxKm(survey);
    const sevColors = { crit: '#dc2626', warn: '#d97706', ok: '#16a34a' };

    survey.segments.forEach(seg => {
      const midM = (((seg.startKm + seg.endKm) / 2) / maxKm) * totalM;
      const midPt = getCoordAtDist(midM).coord;
      const col = sevColors[seg.severity] || '#0284c7';
      const dur = getFieldSegmentDurationMin(seg);

      const dot = L.circleMarker([midPt[1], midPt[0]], {
        pane: 'highlight',
        radius: 6,
        color: '#ffffff',
        weight: 2,
        fillColor: col,
        fillOpacity: 0.95
      }).bindTooltip(
        `<b>Tramo ${seg.label} (${seg.zone})</b><br>` +
        `<small>${seg.streets}</small><br>` +
        `<small style="color:#fde68a">⏱️ ${dur} min · ${seg.severityLabel}</small>`,
        { direction: 'top' }
      );

      dot.on('click', () => {
        jumpTrackedBusToSegment(seg.id);
      });

      Sim.layerFieldSegments.addLayer(dot);
    });
  }

  function highlightActiveFieldSegment(seg) {
    Sim.layerActiveSegment.clearLayers();
    if (!seg || !Sim.fieldSurvey) return;
    const latlngs = getSegmentLatLngs(seg);
    if (latlngs.length < 2) return;
    const sevColors = { crit: '#ef4444', warn: '#f59e0b', ok: '#10b981' };
    const col = sevColors[seg.severity] || '#38bdf8';
    const glow = L.polyline(latlngs, {
      pane: 'highlight',
      color: col,
      weight: 12,
      opacity: 0.35,
      interactive: false,
      lineCap: 'round',
      lineJoin: 'round'
    });
    const core = L.polyline(latlngs, {
      pane: 'highlight',
      color: '#fde047',
      weight: 4.5,
      opacity: 0.95,
      dashArray: '8 6',
      interactive: false,
      lineCap: 'round',
      lineJoin: 'round'
    });
    Sim.layerActiveSegment.addLayer(glow);
    Sim.layerActiveSegment.addLayer(core);
  }

  function fetchFieldMedia(routeKey) {
    Sim.fieldMediaFiles = [];
    if (!Sim.fieldSurvey) return;
    fetch(`/api/media/${encodeURIComponent(routeKey)}`, { credentials: 'same-origin' })
      .then(r => {
        if (r.status === 401) { window.location.replace('/login?expired=1'); return null; }
        return r.ok ? r.json() : null;
      })
      .then(data => {
        if (!data || data.routeKey !== Sim.routeKey) return;
        Sim.fieldMediaFiles = data.files || [];
        renderFieldSegStrip();
        updateFieldCamCard(true);
      })
      .catch(() => {});
  }

  function renderFieldSegStrip() {
    const strip = $('#fcSegStrip');
    if (!strip || !Sim.fieldSurvey) return;
    const ordered = Sim.fieldSurvey.segments.slice().sort((a, b) => a.tableOrder - b.tableOrder);
    strip.innerHTML = ordered.map(seg => {
      const hasMedia = getMediaForSegment(seg).length > 0;
      const isOn = Sim.lastRenderedSegId === seg.id;
      return `<button type="button" class="fc-seg-pill ${isOn ? 'on' : ''} ${hasMedia ? 'has-media' : ''}" data-seg-id="${seg.id}" title="Segmento ${seg.label} · ${seg.streets} (${getFieldSegmentDurationMin(seg)} min)">${seg.label.replace(/\s+/g, '')}</button>`;
    }).join('');
  }

  function jumpTrackedBusToSegment(segId) {
    if (!Sim.fieldSurvey || !Sim.buses.length) return;
    const seg = Sim.fieldSurvey.segments.find(s => s.id === segId);
    if (!seg) return;
    const bus = Sim.buses.find(b => b.id === Sim.trackedBusId) || Sim.buses[0];
    if (!bus) return;
    Sim.trackedBusId = bus.id;
    Sim.selectedBusId = bus.id;
    const maxKm = getFieldSurveyMaxKm(Sim.fieldSurvey);
    bus.s = ((seg.startKm + 0.02) / maxKm) * Sim.totalMeters;
    const pos = getCoordAtDist(bus.s);
    bus.marker.setLatLng([pos.coord[1], pos.coord[0]]);
    map.panTo([pos.coord[1], pos.coord[0]], { animate: true });
    highlightBusInList(bus.id);
    if (!Sim.showFieldCam) {
      Sim.showFieldCam = true;
      updateFieldCamVisibilityUI();
    }
    updateFieldCamCard(true);
  }

  function renderFieldMediaStage(seg) {
    const videoEl = $('#fcVideo');
    const imgEl = $('#fcImage');
    const phEl = $('#fcMediaPlaceholder');
    const switcherEl = $('#fcMediaSwitcher');
    if (!videoEl || !imgEl || !phEl) return;

    const mediaList = getMediaForSegment(seg);
    if (Sim.activeMediaIdx >= mediaList.length) Sim.activeMediaIdx = 0;

    if (mediaList.length > 0) {
      const item = mediaList[Sim.activeMediaIdx];
      phEl.style.display = 'none';
      if (item.kind === 'video') {
        imgEl.style.display = 'none';
        videoEl.style.display = 'block';
        videoEl.onerror = () => {
          videoEl.style.display = 'none';
          phEl.style.display = 'flex';
          const tEl = $('#fcPhTitle');
          if (tEl) tEl.textContent = `Segmento ${seg.label}`;
          const hEl = $('#fcPhHint');
          if (hEl) hEl.innerHTML = `No se pudo cargar el video remoto (<code>${item.name || 'R2'}</code>). Verificá tu conexión o cargá un archivo local.`;
        };
        if (videoEl.dataset.src !== item.url) {
          videoEl.dataset.src = item.url;
          videoEl.src = item.url;
          videoEl.load();
          videoEl.play().catch(() => {});
        }
      } else {
        videoEl.onerror = null;
        videoEl.pause();
        videoEl.style.display = 'none';
        videoEl.dataset.src = '';
        imgEl.style.display = 'block';
        imgEl.src = item.url;
      }

      if (switcherEl) {
        switcherEl.style.display = 'flex';
        switcherEl.innerHTML = mediaList.map((m, idx) =>
          `<button type="button" class="fc-media-chip ${idx === Sim.activeMediaIdx ? 'on' : ''}" data-midx="${idx}">${m.kind === 'video' ? '🎬' : '📷'} ${idx + 1}</button>`
        ).join('') + `<button type="button" class="fc-media-chip" data-add-local="1" title="Adjuntar otro archivo local">+ 📎</button>`;
      }
    } else {
      videoEl.onerror = null;
      videoEl.pause();
      videoEl.style.display = 'none';
      videoEl.dataset.src = '';
      imgEl.style.display = 'none';
      phEl.style.display = 'flex';
      if (switcherEl) switcherEl.style.display = 'none';

      const zEl = $('#fcPhZone');
      if (zEl) {
        zEl.textContent = seg.zone;
        zEl.className = 'fc-zone-pill ' + (seg.zoneType || '');
      }
      const sEl = $('#fcPhSev');
      if (sEl) {
        sEl.textContent = seg.severityLabel;
        sEl.className = 'fc-sev-pill ' + (seg.severity || '');
      }
      const tEl = $('#fcPhTitle');
      if (tEl) tEl.textContent = `Segmento ${seg.label}`;
      const hEl = $('#fcPhHint');
      if (hEl) {
        const expectedFile = `seg_${seg.id.replace('-', '_')}.mp4`;
        hEl.innerHTML = Sim.fieldSurvey && Sim.fieldSurvey.mediaBaseUrl
          ? `Pendiente de carga en Cloudflare R2 (<code>${expectedFile}</code>) o adjunto local`
          : `Guardá <code>web/media/${Sim.routeKey}/${expectedFile}</code> para reproducción automática`;
      }
    }
  }

  function updateFieldCamVisibilityUI() {
    const dock = $('#simFieldDock');
    const card = $('#simFieldCamCard');
    const btn = $('#btnToggleFieldCam');
    const txt = $('#txtToggleFieldCam');
    const hasSurvey = Boolean(Sim.active && Sim.fieldSurvey);

    if (dock) dock.style.display = hasSurvey ? 'flex' : 'none';
    if (!hasSurvey) {
      const videoEl = $('#fcVideo');
      if (videoEl) videoEl.pause();
      return;
    }

    if (card) card.classList.toggle('hidden', !Sim.showFieldCam);
    if (btn) btn.classList.toggle('on', Sim.showFieldCam);
    if (txt) txt.textContent = Sim.showFieldCam ? '🎥 Vista en Territorio: activada' : '🎥 Vista en Territorio: oculta';

    if (!Sim.showFieldCam) {
      const videoEl = $('#fcVideo');
      if (videoEl) videoEl.pause();
      Sim.layerActiveSegment.clearLayers();
    } else {
      updateFieldCamCard(true);
    }
  }

  function updateFieldCamCard(forceMediaRefresh = false) {
    if (!Sim.active || !Sim.fieldSurvey || !Sim.showFieldCam || !Sim.buses.length) return;
    let bus = Sim.buses.find(b => b.id === Sim.trackedBusId);
    if (!bus) {
      bus = Sim.buses[0];
      Sim.trackedBusId = bus.id;
    }
    const segInfo = getFieldSegmentAtDist(bus.s);
    if (!segInfo) return;
    const { seg, durationMin, speedKmH, progressPct, acumMin } = segInfo;

    const unitBadge = $('#fcUnitBadge');
    if (unitBadge) unitBadge.textContent = `🚍 Coche ${bus.idStr}`;
    const progressEl = $('#fcSegProgressBar');
    if (progressEl) progressEl.style.width = `${progressPct.toFixed(1)}%`;

    if (forceMediaRefresh || Sim.lastRenderedSegId !== seg.id) {
      Sim.lastRenderedSegId = seg.id;
      Sim.activeMediaIdx = 0;

      const segBadge = $('#fcSegBadge');
      if (segBadge) segBadge.textContent = `Segmento ${seg.label} · ${seg.zone}`;
      const segTime = $('#fcSegTime');
      if (segTime) segTime.textContent = `⏱️ ${durationMin} min (Acum. ${acumMin} min)`;
      const segSpeed = $('#fcSegSpeed');
      if (segSpeed) segSpeed.textContent = `${fmt(speedKmH, 1)} km/h`;
      const segStreets = $('#fcSegStreets');
      if (segStreets) segStreets.textContent = seg.streets;
      const segObs = $('#fcSegObs');
      if (segObs) segObs.textContent = seg.observations;

      highlightActiveFieldSegment(seg);
      renderFieldMediaStage(seg);
      renderFieldSegStrip();
    }
  }

  function updateFieldSurveyUI() {
    const box = $('#simFieldSurveyBox');
    const speedsBox = $('#simSpeedsBox');
    const badge = $('#simFieldCycleBadge');
    const note = $('#simFieldNote');
    const hasSurvey = Boolean(Sim.fieldSurvey);

    if (box) box.style.display = hasSurvey ? '' : 'none';
    if (speedsBox) speedsBox.classList.toggle('field-locked', hasSurvey);

    if (hasSurvey) {
      const sc = getActiveFieldScenario();
      const totMin = Sim.fieldSurvey.segments.reduce((acc, s) => acc + getFieldSegmentDurationMin(s, sc), 0);
      if (badge) {
        badge.textContent = `${totMin} min (${sc === 'pico' ? 'Pico' : 'Valle'})`;
      }
      if (note) {
        note.textContent = Sim.fieldScenario === 'auto'
          ? `Modo automático por reloj (${sc === 'pico' ? 'Pico: ' + totMin + ' min' : 'Valle: ' + totMin + ' min'}). 9 segmentos con tiempos reales.`
          : `9 segmentos medidos en territorio (circulación + paradas). Vuelta exacta: ${totMin} min.`;
      }
      document.querySelectorAll('#simFieldScenarioGroup .sim-scen-btn').forEach(b => {
        b.classList.toggle('on', b.dataset.scenario === Sim.fieldScenario);
      });
    }

    updateFieldCamVisibilityUI();
  }

  function setupRouteGeometry(feature) {
    Sim.routeFeature = feature;
    const parts = feature.geometry.type === 'MultiLineString' ? feature.geometry.coordinates : [feature.geometry.coordinates];
    let allCoords = [];
    parts.forEach(p => { allCoords = allCoords.concat(p); });
    Sim.coords = allCoords;

    const cum = [0];
    let peri = 0, centro = 0;
    let maxLat = -999, maxLatIdx = 0;

    for (let i = 1; i < allCoords.length; i++) {
      const d = haversineM(allCoords[i - 1], allCoords[i]);
      cum.push(cum[i - 1] + d);
      const midLng = (allCoords[i - 1][0] + allCoords[i][0]) / 2;
      const midLat = (allCoords[i - 1][1] + allCoords[i][1]) / 2;
      if (isPointInCentro(midLng, midLat)) {
        centro += d;
      } else {
        peri += d;
      }
      if (allCoords[i][1] > maxLat) {
        maxLat = allCoords[i][1];
        maxLatIdx = i;
      }
    }
    Sim.cumDists = cum;
    Sim.totalMeters = cum[cum.length - 1] || 1;
    Sim.periMeters = peri;
    Sim.centroMeters = centro;
    Sim.dCentro = cum[maxLatIdx] || (Sim.totalMeters * 0.55);
    Sim.dVuelta = Sim.totalMeters - Sim.dCentro;
    Sim.originCoord = allCoords[0];
    Sim.apexCoord = allCoords[maxLatIdx];

    // Dibujar traza del recorrido en mapa con alto contraste y claridad
    if (Sim.layerRoute) Sim.layerGroup.removeLayer(Sim.layerRoute);
    const col = getPropColor(feature);
    const casing = L.geoJSON(feature, {
      pane: 'highlight',
      interactive: false,
      style: () => ({ color: '#ffffff', weight: 9.5, opacity: 0.98, lineCap: 'round', lineJoin: 'round' })
    });
    const mainLine = L.geoJSON(feature, {
      pane: 'highlight',
      interactive: true,
      style: () => ({ color: col, weight: 6, opacity: 1, lineCap: 'round', lineJoin: 'round' })
    }).bindTooltip(`Recorrido: Línea ${feature.properties.Linea} · ${feature.properties.Recorrido}`, { sticky: true });

    // Marcadores visuales de las dos Cabeceras de Despacho (Origen y Destino)
    const barrioIcon = L.divIcon({
      className: 'sim-terminal-marker',
      iconSize: [220, 28],
      iconAnchor: [110, 14],
      html: `<div class="sim-terminal-pin barrio">🚩 Cabecera ${feature.properties.Recorrido} (65% flota)</div>`
    });
    const mBarrio = L.marker([Sim.originCoord[1], Sim.originCoord[0]], { icon: barrioIcon, pane: 'highlight' });

    const centroIcon = L.divIcon({
      className: 'sim-terminal-marker',
      iconSize: [220, 28],
      iconAnchor: [110, 14],
      html: `<div class="sim-terminal-pin centro">🏛️ Retorno Macrocentro (35% flota)</div>`
    });
    const mCentro = L.marker([Sim.apexCoord[1], Sim.apexCoord[0]], { icon: centroIcon, pane: 'highlight' });

    Sim.layerRoute = L.layerGroup([casing, mainLine, mBarrio, mCentro]);
    Sim.layerGroup.addLayer(Sim.layerRoute);
  }

  function projectRealStopsToRoute(realFeatures) {
    const cum = Sim.cumDists;
    const pts = Sim.coords;
    if (!cum || !cum.length || !pts || pts.length < 2) return [];

    const lat0 = pts[0][1] * Math.PI / 180;
    const kx = 111320 * Math.cos(lat0);
    const ky = 110570;

    const segments = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i][0] * kx, ay = pts[i][1] * ky;
      const bx = pts[i + 1][0] * kx, by = pts[i + 1][1] * ky;
      const vx = bx - ax, vy = by - ay;
      const lenSq = vx * vx + vy * vy;
      segments.push({ i, ax, ay, bx, by, vx, vy, lenSq, cum0: cum[i], len: Math.sqrt(lenSq) });
    }

    const mapped = [];
    realFeatures.forEach((f, idx) => {
      const coords = f.geometry.coordinates;
      const px = coords[0] * kx, py = coords[1] * ky;

      let minDistSq = Infinity;
      let bestAlong = 0;

      for (let s = 0; s < segments.length; s++) {
        const seg = segments[s];
        if (seg.lenSq === 0) continue;
        const wx = px - seg.ax, wy = py - seg.ay;
        let t = (wx * seg.vx + wy * seg.vy) / seg.lenSq;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        const projX = seg.ax + t * seg.vx;
        const projY = seg.ay + t * seg.vy;
        const dx = px - projX, dy = py - projY;
        const distSq = dx * dx + dy * dy;
        if (distSq < minDistSq) {
          minDistSq = distSq;
          bestAlong = seg.cum0 + t * seg.len;
        }
      }

      const isCentro = isPointInCentro(coords[0], coords[1]);
      const p = f.properties || {};
      const dir = p.Direccion || `Parada #${idx + 1}`;
      const seq = Number(p.Secuencia) || (idx + 1);
      const tipo = p.Tipo || 'Parada Simple';

      mapped.push({
        id: p.id || (idx + 1),
        secuencia: seq,
        tipo,
        layer: p.layer || '',
        coord: coords,
        distMeters: bestAlong,
        isCentro,
        direccion: dir,
        ramal: p.Ramal || '',
        name: `${dir} (Sec. #${seq} · ${isCentro ? 'Centro · Congestión' : 'Periferia / Barrio'}) · km ${(bestAlong / 1000).toFixed(2)}`
      });
    });

    mapped.sort((a, b) => a.distMeters - b.distMeters);
    mapped.forEach((s, i) => { s.index = i; });
    return mapped;
  }

  function generateStops() {
    Sim.layerStops.clearLayers();
    const realFeats = getRealStopsForRoute(Sim.routeKey);
    const stops = realFeats.length ? projectRealStopsToRoute(realFeats) : [];
    Sim.stops = stops;

    if (Sim.showStops && stops.length > 0) {
      stops.forEach(s => {
        const isRefugio = (s.tipo || '').toLowerCase().includes('refugio');
        const marker = L.circleMarker([s.coord[1], s.coord[0]], {
          pane: 'highlight',
          radius: s.secuencia === 1 ? 6.5 : (isRefugio ? 5.4 : 4.4),
          color: s.isCentro ? '#b45309' : '#0369a1',
          weight: isRefugio ? 2.1 : 1.6,
          fillColor: s.isCentro ? '#f59e0b' : '#38bdf8',
          fillOpacity: 0.95
        }).bindTooltip(
          `<b>🚏 ${s.direccion}</b><br>` +
          `<small style="color:#fde68a">${s.tipo} · Secuencia #${s.secuencia}</small><br>` +
          `<small>Ramal ${s.ramal} · km ${(s.distMeters / 1000).toFixed(2)} · ${s.isCentro ? 'Centro' : 'Periferia / Barrio'}</small>`,
          { direction: 'top' }
        );
        Sim.layerStops.addLayer(marker);
      });
    }
  }

  function setupBuses() {
    Sim.layerBuses.clearLayers();
    Sim.buses = [];
    const count = Sim.fleetCount;

    // Criterio operativo de inicio de servicio:
    // 60-70% inicia en Cabecera de Periferia / Barrio (Sentido Ida: Barrio -> Centro)
    // 30-40% inicia en Punto Céntrico (Sentido Vuelta: Centro -> Barrio)
    const fleetPeri = Math.max(1, Math.round(count * 0.65));
    const fleetCentro = Math.max(1, count - fleetPeri);

    const dCentro = Sim.dCentro || (Sim.totalMeters * 0.55);
    const dVuelta = Sim.totalMeters - dCentro;

    // Actualizar indicador en UI
    const txtSplit = $('#simDispatchSplitTxt');
    if (txtSplit) {
      txtSplit.textContent = `${Math.round(fleetPeri / count * 100)}% Cabecera Barrio (${fleetPeri} coches) · ${Math.round(fleetCentro / count * 100)}% Punto Céntrico (${fleetCentro} coches)`;
    }

    // Progreso simulado según tiempo transcurrido desde inicio de servicio (06:00 = 21600s)
    const elapsedSec = Math.max(0, (Sim.currentTime || 21600) - (Sim.startTime || 21600));
    const avgSpeedMs = (((Sim.speedPeri || 22) + (Sim.speedCentro || 16)) / 2) * (1000 / 3600);
    const progressMeters = elapsedSec * avgSpeedMs;

    let busIndex = 0;

    // Grupo 1: Cabecera Periferia / Barrio (Ida)
    for (let k = 0; k < fleetPeri; k++) {
      busIndex++;
      const s0 = (k / fleetPeri) * dCentro;
      const s = (s0 + progressMeters) % Sim.totalMeters;
      const pos = getCoordAtDist(s);
      const inCentro = isPointInCentro(pos.coord[0], pos.coord[1]);
      const isIda = s < dCentro;
      const idNum = busIndex.toString().padStart(2, '0');

      const icon = L.divIcon({
        className: 'sim-bus-marker',
        iconSize: [32, 32],
        iconAnchor: [16, 16],
        html: `
          <div class="sim-bus-pin ${inCentro ? 'centro' : ''}" data-bus="${busIndex}" title="Unidad ${idNum} · ${isIda ? 'Ida (Barrio ➔ Centro)' : 'Vuelta (Centro ➔ Barrio)'}">
            <span>${idNum}</span>
          </div>
          <div class="sim-bus-status-tag" style="background:${isIda ? '#0284c7' : '#ea580c'};">${isIda ? 'Ida ➔ Centro' : 'Vuelta ➔ Barrio'}</div>
        `
      });

      const marker = L.marker([pos.coord[1], pos.coord[0]], {
        icon,
        pane: 'highlight',
        zIndexOffset: 1000 + busIndex
      });

      marker.on('click', () => {
        Sim.selectedBusId = busIndex;
        Sim.trackedBusId = busIndex;
        highlightBusInList(busIndex);
        map.panTo(marker.getLatLng(), { animate: true });
        if (Sim.fieldSurvey) updateFieldCamCard(true);
      });

      Sim.layerBuses.addLayer(marker);

      Sim.buses.push({
        id: busIndex,
        idStr: idNum,
        s,
        s0,
        leg: isIda ? 'ida' : 'vuelta',
        origin: 'Cabecera Barrio',
        state: 'driving',
        dwellTimer: 0,
        dwellTotal: Sim.dwellTime,
        lastStoppedIdx: -1,
        currentStopName: '',
        currentStopSeq: null,
        speed: inCentro ? Sim.speedCentro : Sim.speedPeri,
        isCentro: inCentro,
        marker
      });
    }

    // Grupo 2: Punto Céntrico / Macrocentro (Vuelta)
    for (let j = 0; j < fleetCentro; j++) {
      busIndex++;
      const s0 = dCentro + (j / fleetCentro) * dVuelta;
      const s = (s0 + progressMeters) % Sim.totalMeters;
      const pos = getCoordAtDist(s);
      const inCentro = isPointInCentro(pos.coord[0], pos.coord[1]);
      const isIda = s < dCentro;
      const idNum = busIndex.toString().padStart(2, '0');

      const icon = L.divIcon({
        className: 'sim-bus-marker',
        iconSize: [32, 32],
        iconAnchor: [16, 16],
        html: `
          <div class="sim-bus-pin ${inCentro ? 'centro' : ''}" data-bus="${busIndex}" title="Unidad ${idNum} · ${isIda ? 'Ida (Barrio ➔ Centro)' : 'Vuelta (Centro ➔ Barrio)'}">
            <span>${idNum}</span>
          </div>
          <div class="sim-bus-status-tag" style="background:${isIda ? '#0284c7' : '#ea580c'};">${isIda ? 'Ida ➔ Centro' : 'Vuelta ➔ Barrio'}</div>
        `
      });

      const marker = L.marker([pos.coord[1], pos.coord[0]], {
        icon,
        pane: 'highlight',
        zIndexOffset: 1000 + busIndex
      });

      marker.on('click', () => {
        Sim.selectedBusId = busIndex;
        Sim.trackedBusId = busIndex;
        highlightBusInList(busIndex);
        map.panTo(marker.getLatLng(), { animate: true });
        if (Sim.fieldSurvey) updateFieldCamCard(true);
      });

      Sim.layerBuses.addLayer(marker);

      Sim.buses.push({
        id: busIndex,
        idStr: idNum,
        s,
        s0,
        leg: isIda ? 'ida' : 'vuelta',
        origin: 'Punto Céntrico',
        state: 'driving',
        dwellTimer: 0,
        dwellTotal: Sim.dwellTime,
        lastStoppedIdx: -1,
        currentStopName: '',
        currentStopSeq: null,
        speed: inCentro ? Sim.speedCentro : Sim.speedPeri,
        isCentro: inCentro,
        marker
      });
    }

    renderFleetList();
  }

  function updateKPIs() {
    const distTotalKm = Sim.totalMeters / 1000;
    const distPeriKm = Sim.periMeters / 1000;
    const distCentroKm = Sim.centroMeters / 1000;

    const numStopsPeri = Sim.stops.filter(s => !s.isCentro).length;
    const numStopsCentro = Sim.stops.filter(s => s.isCentro).length;
    const totalStops = Sim.stops.length;

    let timeDrivePeriMin, timeDriveCentroMin, timeCycleMin;

    if (Sim.fieldSurvey && Sim.fieldSurvey.segments && Sim.fieldSurvey.segments.length) {
      const sc = getActiveFieldScenario();
      timeDriveCentroMin = Sim.fieldSurvey.segments
        .filter(s => s.zoneType === 'centro')
        .reduce((acc, s) => acc + getFieldSegmentDurationMin(s, sc), 0);
      timeDrivePeriMin = Sim.fieldSurvey.segments
        .filter(s => s.zoneType !== 'centro')
        .reduce((acc, s) => acc + getFieldSegmentDurationMin(s, sc), 0);
      timeCycleMin = timeDrivePeriMin + timeDriveCentroMin;
    } else {
      // Tiempos de marcha pura
      timeDrivePeriMin = (distPeriKm / Sim.speedPeri) * 60;
      timeDriveCentroMin = (distCentroKm / Sim.speedCentro) * 60;

      // Detención real en paradas (100% de las paradas relevadas con tiempo promedio configurado)
      const timeDwellMin = (totalStops * Sim.dwellTime) / 60;

      // Regulación en cabecera (5% de colchón operativo)
      const timeBufferMin = (timeDrivePeriMin + timeDriveCentroMin + timeDwellMin) * 0.05;

      // Ciclo completo (vuelta redonda)
      timeCycleMin = timeDrivePeriMin + timeDriveCentroMin + timeDwellMin + timeBufferMin;
    }

    const headwayMin = timeCycleMin / Sim.fleetCount;
    const avgWaitMin = headwayMin / 2;
    const effectiveSpeedKmH = distTotalKm / ((timeCycleMin || 1) / 60);

    // Actualizar elementos DOM
    $('#simKpiHeadway').innerHTML = `${fmt(headwayMin, 1)} <span style="font-size:14px;font-weight:500;">min</span>`;
    $('#simKpiCycle').innerHTML = `${fmt(timeCycleMin, 0)} <span style="font-size:14px;font-weight:500;">min</span> <small style="font-size:11px;color:#64748b;font-weight:normal;">(${(timeCycleMin / 60).toFixed(1)} h)</small>`;
    $('#simKpiSpeed').innerHTML = `${fmt(effectiveSpeedKmH, 1)} <span style="font-size:14px;font-weight:500;">km/h</span>`;
    $('#simKpiWait').innerHTML = `${fmt(avgWaitMin, 1)} <span style="font-size:14px;font-weight:500;">min</span>`;

    // Barras proporcionales
    const totalTimeDriving = timeDrivePeriMin + timeDriveCentroMin;
    const pctPeri = Math.round((timeDrivePeriMin / (totalTimeDriving || 1)) * 100);
    const pctCentro = 100 - pctPeri;

    $('#simBarPeri').style.width = pctPeri + '%';
    $('#simBarCentro').style.width = pctCentro + '%';
    if (Sim.fieldSurvey) {
      const sc = getActiveFieldScenario();
      const segsCentro = Sim.fieldSurvey.segments.filter(s => s.zoneType === 'centro').length;
      const segsPeri = Sim.fieldSurvey.segments.length - segsCentro;
      $('#simPeriStats').textContent = `${fmt(timeDrivePeriMin, 0)} min (${pctPeri}%) · ${segsPeri} tramos (Perif./Trans.)`;
      $('#simCentroStats').textContent = `${fmt(timeDriveCentroMin, 0)} min (${pctCentro}%) · ${segsCentro} tramos Centro`;
      $('#simTotalStopsBadge').textContent = `Relevamiento real (${sc === 'pico' ? 'Pico' : 'Valle'}): ${fmt(timeCycleMin, 0)} min · ${Sim.fieldSurvey.segments.length} segmentos`;
    } else {
      $('#simPeriStats').textContent = `${fmt(timeDrivePeriMin, 0)} min (${pctPeri}%) · ${numStopsPeri} paradas`;
      $('#simCentroStats').textContent = `${fmt(timeDriveCentroMin, 0)} min (${pctCentro}%) · ${numStopsCentro} paradas`;
      if (totalStops > 0) {
        $('#simTotalStopsBadge').textContent = `${totalStops} paradas reales (${numStopsPeri} barrio / ${numStopsCentro} centro)`;
      } else {
        $('#simTotalStopsBadge').textContent = `0 paradas reales cargadas (traza de ${distTotalKm.toFixed(1)} km)`;
      }
    }

    // Criterio de despacho
    const fleetPeri = Math.max(1, Math.round(Sim.fleetCount * 0.65));
    const fleetCentro = Math.max(1, Sim.fleetCount - fleetPeri);
    const txtSplit = $('#simDispatchSplitTxt');
    if (txtSplit) {
      txtSplit.textContent = `${Math.round(fleetPeri / Sim.fleetCount * 100)}% Cabecera Barrio (${fleetPeri} coches) · ${Math.round(fleetCentro / Sim.fleetCount * 100)}% Punto Céntrico (${fleetCentro} coches)`;
    }
  }

  function formatTime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }

  function updateClockDisplay(sec) {
    const clockEl = $('#simClock');
    if (clockEl) clockEl.textContent = formatTime(sec);

    const badge = $('#simPeriodBadge');
    if (badge) {
      if (sec >= 25200 && sec <= 34200) { // 07:00 a 09:30
        badge.textContent = '🔴 HORA PICO MAÑANA (07:00–09:30)';
        badge.className = 'sim-period-badge';
      } else if (sec > 34200 && sec < 43200) { // 09:30 a 12:00
        badge.textContent = '🟢 HORA VALLE MEDIA MAÑANA';
        badge.className = 'sim-period-badge valle';
      } else if (sec >= 43200 && sec <= 48600) { // 12:00 a 13:30
        badge.textContent = '🔴 HORA PICO MEDIODÍA';
        badge.className = 'sim-period-badge';
      } else {
        badge.textContent = '🟡 SERVICIO REGULAR';
        badge.className = 'sim-period-badge valle';
      }
    }
  }

  function renderFleetList() {
    const listEl = $('#simFleetList');
    if (!listEl) return;
    const html = Sim.buses.map(b => {
      const isSel = Sim.selectedBusId === b.id;
      const isStopped = b.state === 'stopped';
      const remSec = Math.max(0, Math.ceil(b.dwellTimer || 0));
      const pctRem = b.dwellTotal ? Math.max(0, Math.min(100, (b.dwellTimer / b.dwellTotal) * 100)) : 0;
      const legBadge = isStopped
        ? `<span class="sim-unit-badge stop">🚏 Parada · ${remSec}s</span>`
        : (b.leg === 'ida'
          ? '<span class="sim-unit-badge peri">Ida · A Centro</span>'
          : '<span class="sim-unit-badge centro">Vuelta · A Barrio</span>');
      const kmProg = (b.s / 1000).toFixed(1);
      const stopLine = isStopped
        ? `<div class="sim-unit-stop-line" title="${b.currentStopName || ''}">📍 ${b.currentStopName || 'En parada'}${b.currentStopSeq ? ` (Sec. #${b.currentStopSeq})` : ''}</div>
           <div class="sim-dwell-bar"><div class="sim-dwell-bar-fill" style="width:${pctRem.toFixed(0)}%"></div></div>`
        : '';
      const segInfoTxt = (!isStopped && Sim.fieldSurvey && b.currentSeg) ? `Tramo ${b.currentSeg.label.replace(/\s+/g, '')} · ` : '';
      return `
        <div class="sim-unit-card ${isSel ? 'active' : ''} ${isStopped ? 'stopped' : ''}" data-bus="${b.id}">
          <div class="sim-unit-top">
            <div class="sim-unit-id">
              <span>🚍 Coche ${b.idStr}</span>
              ${legBadge}
            </div>
            <div class="sim-unit-speed">
              <span>${isStopped ? '0 km/h' : Math.round(b.speed) + ' km/h'}</span>
            </div>
          </div>
          <div class="sim-unit-speed">
            <span>km ${kmProg} · ${segInfoTxt}${b.origin}</span>
          </div>
          ${stopLine}
        </div>
      `;
    }).join('');
    listEl.innerHTML = html;
  }

  function highlightBusInList(id) {
    document.querySelectorAll('.sim-unit-card').forEach(c => {
      c.classList.toggle('active', parseInt(c.dataset.bus, 10) === id);
    });
  }

  $('#simFleetList')?.addEventListener('click', e => {
    const card = e.target.closest('.sim-unit-card');
    if (!card) return;
    const id = parseInt(card.dataset.bus, 10);
    Sim.selectedBusId = id;
    Sim.trackedBusId = id;
    highlightBusInList(id);
    const bus = Sim.buses.find(b => b.id === id);
    if (bus) {
      map.panTo(bus.marker.getLatLng(), { animate: true });
      if (Sim.fieldSurvey) updateFieldCamCard(true);
    }
  });

  function simStep(dt) {
    Sim.currentTime += dt;
    if (Sim.currentTime > Sim.endTime) {
      Sim.currentTime = Sim.startTime;
    }

    updateClockDisplay(Sim.currentTime);

    const slider = $('#simTimeline');
    if (slider && document.activeElement !== slider) {
      slider.value = Sim.currentTime;
    }

    const dCentro = Sim.dCentro || (Sim.totalMeters * 0.55);

    if (Sim.fieldSurvey && Sim.fieldScenario === 'auto') {
      const curSc = getActiveFieldScenario();
      if (curSc !== Sim.lastAutoScenario) {
        Sim.lastAutoScenario = curSc;
        updateFieldSurveyUI();
        updateKPIs();
        renderFieldSegmentsOnMap();
        updateFieldCamCard(true);
      }
    }

    // Actualizar movimiento de cada colectivo
    Sim.buses.forEach(bus => {
      if (bus.state === 'stopped') {
        bus.dwellTimer -= dt;
        bus.speed = 0;
        if (bus.dwellTimer <= 0) {
          bus.state = 'driving';
          bus.dwellTimer = 0;
          // Avanzar ligeramente para no re-disparar la misma parada en el siguiente frame
          bus.s = (bus.s + 1.2) % Sim.totalMeters;
        }
      } else {
        const prevS = bus.s;
        let speedMs;

        if (Sim.fieldSurvey) {
          // Modo Relevamiento Real por Segmentos:
          // Usa la velocidad de marcha calibrada del tramo para que circulación + detenciones
          // de 30s en paradas cumplan exactamente 91 min (Valle) o 100 min (Pico).
          const segInfo = getFieldSegmentAtDist(bus.s);
          bus.isCentro = segInfo.seg.zoneType === 'centro';
          bus.speed = segInfo.driveSpeedKmH;
          bus.currentSeg = segInfo.seg;
          bus.segProgress = segInfo.progressPct;
          speedMs = segInfo.driveSpeedMs;
        } else {
          // Regulación anti-bunching: verificar separación con la unidad que precede
          let tooClose = false;
          for (const other of Sim.buses) {
            if (other.id === bus.id) continue;
            const gap = (other.s - bus.s + Sim.totalMeters) % Sim.totalMeters;
            if (gap > 0 && gap < 90) {
              tooClose = true;
              break;
            }
          }

          const pt = getCoordAtDist(bus.s);
          bus.isCentro = isPointInCentro(pt.coord[0], pt.coord[1]);
          const baseSpeed = bus.isCentro ? Sim.speedCentro : Sim.speedPeri;
          bus.speed = tooClose ? Math.max(4, baseSpeed * 0.35) : baseSpeed;
          speedMs = bus.speed * (1000 / 3600);
        }

        const ds = speedMs * dt;
        const nextS = (prevS + ds) % Sim.totalMeters;

        // Sentido de recorrido dinámico: Ida (0 -> dCentro) o Vuelta (dCentro -> total)
        bus.leg = (nextS < dCentro) ? 'ida' : 'vuelta';

        // Comprobar si cruza una parada real (ordenado por distancia a lo largo de la traza)
        let crossedStop = null;
        if (Sim.stops && Sim.stops.length > 0) {
          for (let i = 0; i < Sim.stops.length; i++) {
            const st = Sim.stops[i];
            if (st.index === bus.lastStoppedIdx) continue;
            const hit = nextS >= prevS
              ? (st.distMeters > prevS && st.distMeters <= nextS)
              : (st.distMeters > prevS || st.distMeters <= nextS);
            if (hit) {
              crossedStop = st;
              break;
            }
          }
        }

        if (crossedStop) {
          bus.state = 'stopped';
          bus.dwellTotal = Sim.dwellTime;
          bus.dwellTimer = Sim.dwellTime;
          bus.lastStoppedIdx = crossedStop.index;
          bus.s = crossedStop.distMeters;
          bus.speed = 0;
          bus.currentStopName = crossedStop.direccion || crossedStop.name;
          bus.currentStopSeq = crossedStop.secuencia || null;
        } else {
          bus.s = nextS;
        }
      }

      // Actualizar posición exacta de marcador en Leaflet
      const pos = getCoordAtDist(bus.s);
      bus.marker.setLatLng([pos.coord[1], pos.coord[0]]);

      const el = bus.marker.getElement();
      if (el) {
        const pin = el.querySelector('.sim-bus-pin');
        const tag = el.querySelector('.sim-bus-status-tag');
        if (pin) {
          pin.classList.toggle('centro', bus.isCentro);
          pin.classList.toggle('stopped', bus.state === 'stopped');
        }
        if (tag) {
          if (bus.state === 'stopped') {
            const remSec = Math.max(1, Math.ceil(bus.dwellTimer));
            const shortStop = bus.currentStopName
              ? (bus.currentStopName.length > 22 ? bus.currentStopName.slice(0, 21) + '…' : bus.currentStopName)
              : 'En parada';
            tag.textContent = `🚏 ${remSec}s · ${shortStop}`;
            tag.style.background = '#dc2626';
          } else if (Sim.fieldSurvey && bus.currentSeg) {
            const zCol = bus.currentSeg.zoneType === 'centro' ? '#dc2626' : (bus.currentSeg.zoneType === 'transicion' ? '#d97706' : '#0284c7');
            tag.textContent = `Tramo ${bus.currentSeg.label.replace(/\s+/g, '')} · ${Math.round(bus.speed)} km/h`;
            tag.style.background = zCol;
          } else {
            const dirLabel = bus.leg === 'ida' ? 'Ida ➔ Centro' : 'Vuelta ➔ Barrio';
            tag.textContent = `${dirLabel} · ${Math.round(bus.speed)}km/h`;
            tag.style.background = bus.leg === 'ida' ? '#0284c7' : '#ea580c';
          }
        }
      }
    });

    if (Sim.fieldSurvey && Sim.showFieldCam) {
      updateFieldCamCard(false);
      if (Sim.followTrackedBus) {
        const tracked = Sim.buses.find(b => b.id === Sim.trackedBusId);
        if (tracked) map.panTo(tracked.marker.getLatLng(), { animate: false });
      }
    }

    const nowMs = performance.now();
    if (nowMs - (Sim.lastFleetRenderTs || 0) >= 140) {
      Sim.lastFleetRenderTs = nowMs;
      renderFleetList();
    }
  }

  function simLoop(ts) {
    if (!Sim.active) return;
    if (Sim.isPlaying) {
      if (!Sim.lastTs) Sim.lastTs = ts;
      const realDt = Math.min(0.1, (ts - Sim.lastTs) / 1000 || 0);
      Sim.lastTs = ts;
      const simDt = realDt * Sim.timeSpeed;
      simStep(simDt);
    } else {
      Sim.lastTs = ts;
    }
    Sim.rafId = requestAnimationFrame(simLoop);
  }

  function startSimulation() {
    if (!Sim.active) return;
    Sim.isPlaying = true;
    $('#simIconPlay').style.display = 'none';
    $('#simIconPause').style.display = '';
    if (!Sim.rafId) {
      Sim.lastTs = performance.now();
      Sim.rafId = requestAnimationFrame(simLoop);
    }
  }

  function pauseSimulation() {
    Sim.isPlaying = false;
    $('#simIconPlay').style.display = '';
    $('#simIconPause').style.display = 'none';
  }

  function resetSimulation() {
    Sim.currentTime = 23400; // 06:30:00
    setupBuses();
    updateClockDisplay(Sim.currentTime);
    const slider = $('#simTimeline');
    if (slider) slider.value = Sim.currentTime;
    updateKPIs();
  }

  function selectSimRoute(routeKey, fitMap = true) {
    Sim.routeKey = routeKey;
    const feat = D.propuesta.features.find(f => getPropKey(f) === routeKey);
    if (!feat) return;

    // Actualizar unidades sugeridas
    const optimalFleet = UNIDADES_OPTIMAS[routeKey] || Math.max(1, Math.round(feat.properties.Longitud / 2.5));
    Sim.fleetCount = optimalFleet;
    const fleetInput = $('#simFleetInput');
    if (fleetInput) {
      fleetInput.value = optimalFleet;
      $('#simFleetVal').textContent = `${optimalFleet} unidades`;
    }

    // Cargar relevamiento en territorio si existe para este recorrido
    Sim.fieldSurvey = getFieldSurvey(routeKey);
    Sim.lastRenderedSegId = null;
    Sim.trackedBusId = 1;
    Sim.activeMediaIdx = 0;

    // Actualizar indicador de paradas reales del recorrido seleccionado
    updateRealStopsInfoUI();

    // Configurar geometría y mapa
    setupRouteGeometry(feat);
    generateStops();
    renderFieldSegmentsOnMap();
    setupBuses();
    updateFieldSurveyUI();
    updateKPIs();

    if (Sim.fieldSurvey) {
      renderFieldSegStrip();
      updateFieldCamCard(true);
      fetchFieldMedia(routeKey);
    }

    if (fitMap && Sim.layerRoute) {
      const rightPad = $('#simDrawer')?.classList.contains('open') ? 375 : 50;
      map.fitBounds(Sim.layerRoute.getBounds(), {
        paddingTopLeft: [45, 85],
        paddingBottomRight: [rightPad, 35],
        maxZoom: 15
      });
    }

    const selectEl = $('#simRouteSelect');
    if (selectEl && selectEl.value !== routeKey) {
      selectEl.value = routeKey;
    }
  }

  function updateRealStopsInfoUI() {
    const realFeats = getRealStopsForRoute(Sim.routeKey);
    const badge = $('#simBadgeSource');
    const realBox = $('#simRealStopsBox');
    const countTxt = $('#simRealStopsCountTxt');
    const descTxt = $('#simRealStopsDescTxt');
    const meta = ALL_REAL_STOP_ROUTES.find(r => r.key === Sim.routeKey);

    if (realFeats.length > 0) {
      const refugioCount = realFeats.filter(f => ((f.properties && f.properties.Tipo) || '').toLowerCase().includes('refugio')).length;
      const simpleCount = realFeats.length - refugioCount;
      const maxSeq = Math.max(...realFeats.map(f => Number(f.properties.Secuencia) || 0));
      const srcName = meta ? meta.sourceFile : 'GeoJSON';

      if (realBox) realBox.classList.remove('no-stops');
      if (badge) {
        badge.textContent = 'GeoJSON Real';
        badge.className = 'sim-badge-source reales';
      }
      if (countTxt) countTxt.textContent = `${realFeats.length} paradas reales · ${meta ? meta.label : Sim.routeKey}`;
      if (descTxt) descTxt.textContent = `${refugioCount} c/Refugio · ${simpleCount} Simples · Sec. 1 a ${maxSeq} (${srcName})`;
    } else {
      if (realBox) realBox.classList.add('no-stops');
      if (badge) {
        badge.textContent = 'Pendiente';
        badge.className = 'sim-badge-source no-stops';
      }
      if (countTxt) countTxt.textContent = 'Capa de paradas, pendiente';
      if (descTxt) descTxt.textContent = 'Recorrido sin archivo GeoJSON de paradas reales vinculado.';
    }
  }

  function setSimulationMode(enabled) {
    Sim.active = enabled;
    isSimActive = enabled;
    const cockpit = $('#simCockpit');
    const btnModeMap = $('#btnModeMap');
    const btnModeSim = $('#btnModeSim');

    if (enabled) {
      if (cockpit) cockpit.style.display = '';
      if (btnModeMap) btnModeMap.classList.remove('on');
      if (btnModeSim) btnModeSim.classList.add('on');

      // Ocultar capa de paradas del visor cartográfico mientras corre el simulador
      updateMapStops();

      // Añadir polígono de centro si está tildado
      if (Sim.showCentroArea && Sim.layerCentroArea && !map.hasLayer(Sim.layerCentroArea)) {
        Sim.layerCentroArea.addTo(map);
      }

      selectSimRoute(Sim.routeKey, true);
      startSimulation();
    } else {
      pauseSimulation();
      if (Sim.rafId) {
        cancelAnimationFrame(Sim.rafId);
        Sim.rafId = null;
      }
      if (cockpit) cockpit.style.display = 'none';
      if (btnModeMap) btnModeMap.classList.add('on');
      if (btnModeSim) btnModeSim.classList.remove('on');

      // Limpiar capas temporales de simulación
      Sim.layerStops.clearLayers();
      Sim.layerBuses.clearLayers();
      Sim.layerFieldSegments.clearLayers();
      Sim.layerActiveSegment.clearLayers();
      if (Sim.layerRoute) Sim.layerGroup.removeLayer(Sim.layerRoute);
      if (Sim.layerCentroArea && map.hasLayer(Sim.layerCentroArea)) {
        map.removeLayer(Sim.layerCentroArea);
      }
      updateFieldCamVisibilityUI();

      // Restaurar paradas reales del visor cartográfico según control de capas
      updateMapStops();
    }
  }

  // Inicializar UI y listeners de simulación
  function initSimulationUI() {
    const routeSelect = $('#simRouteSelect');
    if (routeSelect) {
      const options = D.propuesta.features.map(f => {
        const key = getPropKey(f);
        const cnt = getRealStopsForRoute(key).length;
        const survey = getFieldSurvey(key);
        const tagSurvey = survey ? ` ★ Relevamiento ${survey.totalMinValle}/${survey.totalMinPico}m + Video` : '';
        const tagReal = cnt > 0 ? ` · ${cnt} paradas` : (survey ? '' : ' · sin paradas aún');
        return `<option value="${key}">Línea ${f.properties.Linea} · ${f.properties.Recorrido} (${fmt(f.properties.Longitud, 1)} km${tagReal}${tagSurvey})</option>`;
      });
      routeSelect.innerHTML = options.join('');
      routeSelect.addEventListener('change', e => {
        selectSimRoute(e.target.value, true);
      });
    }

    // Play/Pause
    $('#simBtnPlay')?.addEventListener('click', () => {
      if (Sim.isPlaying) pauseSimulation(); else startSimulation();
    });

    // Reset
    $('#simBtnReset')?.addEventListener('click', resetSimulation);

    // Botones de velocidad de simulación
    document.querySelectorAll('.sim-speed-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.sim-speed-btn').forEach(b => b.classList.remove('on'));
        btn.classList.add('on');
        Sim.timeSpeed = parseFloat(btn.dataset.spd) || 15;
      });
    });

    // Slider de tiempo (Timeline scrubber)
    const timeline = $('#simTimeline');
    if (timeline) {
      timeline.addEventListener('input', e => {
        Sim.currentTime = parseFloat(e.target.value);
        updateClockDisplay(Sim.currentTime);
        // Distribuir unidades al nuevo instante temporal
        setupBuses();
      });
    }

    // Flota slider
    $('#simFleetInput')?.addEventListener('input', e => {
      Sim.fleetCount = parseInt(e.target.value, 10);
      $('#simFleetVal').textContent = `${Sim.fleetCount} unidades`;
      setupBuses();
      updateKPIs();
    });

    // Dwell slider
    $('#simDwellInput')?.addEventListener('input', e => {
      Sim.dwellTime = parseInt(e.target.value, 10);
      $('#simDwellVal').textContent = `${Sim.dwellTime} seg`;
      updateKPIs();
    });

    // Velocidades comerciales
    $('#simSpeedPeri')?.addEventListener('change', e => {
      Sim.speedPeri = Math.max(5, parseFloat(e.target.value) || 22);
      updateKPIs();
    });

    $('#simSpeedCentro')?.addEventListener('change', e => {
      Sim.speedCentro = Math.max(5, parseFloat(e.target.value) || 16);
      updateKPIs();
    });

    // Selector de escenario del Relevamiento Real (Valle 91 min / Pico 100 min / Auto Reloj)
    $('#simFieldScenarioGroup')?.addEventListener('click', e => {
      const btn = e.target.closest('.sim-scen-btn');
      if (!btn) return;
      Sim.fieldScenario = btn.dataset.scenario || 'valle';
      Sim.lastAutoScenario = getActiveFieldScenario();
      updateFieldSurveyUI();
      updateKPIs();
      renderFieldSegmentsOnMap();
      updateFieldCamCard(true);
    });

    // Botón en el lienzo para mostrar/ocultar Vista en Territorio (Video / Tramo)
    $('#btnToggleFieldCam')?.addEventListener('click', () => {
      Sim.showFieldCam = !Sim.showFieldCam;
      updateFieldCamVisibilityUI();
    });

    $('#fcBtnClose')?.addEventListener('click', () => {
      Sim.showFieldCam = false;
      updateFieldCamVisibilityUI();
    });

    $('#fcBtnFollow')?.addEventListener('click', () => {
      Sim.followTrackedBus = !Sim.followTrackedBus;
      $('#fcBtnFollow')?.classList.toggle('on', Sim.followTrackedBus);
    });

    $('#fcPrevBus')?.addEventListener('click', () => {
      if (!Sim.buses.length) return;
      const idx = Sim.buses.findIndex(b => b.id === Sim.trackedBusId);
      const prev = Sim.buses[(idx - 1 + Sim.buses.length) % Sim.buses.length];
      Sim.trackedBusId = prev.id;
      Sim.selectedBusId = prev.id;
      highlightBusInList(prev.id);
      updateFieldCamCard(true);
    });

    $('#fcNextBus')?.addEventListener('click', () => {
      if (!Sim.buses.length) return;
      const idx = Sim.buses.findIndex(b => b.id === Sim.trackedBusId);
      const next = Sim.buses[(idx + 1) % Sim.buses.length];
      Sim.trackedBusId = next.id;
      Sim.selectedBusId = next.id;
      highlightBusInList(next.id);
      updateFieldCamCard(true);
    });

    $('#fcSegStrip')?.addEventListener('click', e => {
      const pill = e.target.closest('.fc-seg-pill');
      if (!pill) return;
      jumpTrackedBusToSegment(pill.dataset.segId);
    });

    $('#fcBtnAttachLocal')?.addEventListener('click', () => {
      $('#fcLocalFileInput')?.click();
    });

    $('#fcMediaSwitcher')?.addEventListener('click', e => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.dataset.addLocal) {
        $('#fcLocalFileInput')?.click();
        return;
      }
      const idx = parseInt(btn.dataset.midx, 10);
      if (!isNaN(idx)) {
        Sim.activeMediaIdx = idx;
        if (Sim.fieldSurvey && Sim.lastRenderedSegId) {
          const seg = Sim.fieldSurvey.segments.find(s => s.id === Sim.lastRenderedSegId);
          if (seg) renderFieldMediaStage(seg);
        }
      }
    });

    $('#fcLocalFileInput')?.addEventListener('change', e => {
      const file = e.target.files && e.target.files[0];
      if (!file || !Sim.fieldSurvey || !Sim.lastRenderedSegId) return;
      const url = URL.createObjectURL(file);
      const kind = file.type.startsWith('video/') ? 'video' : 'image';
      const key = `${Sim.routeKey}:${Sim.lastRenderedSegId}`;
      if (!Sim.localSegmentMedia[key]) Sim.localSegmentMedia[key] = [];
      Sim.localSegmentMedia[key].unshift({ kind, url, name: file.name });
      Sim.activeMediaIdx = 0;
      const seg = Sim.fieldSurvey.segments.find(s => s.id === Sim.lastRenderedSegId);
      if (seg) {
        renderFieldMediaStage(seg);
        renderFieldSegStrip();
      }
      e.target.value = '';
    });

    // Toggles de visualización
    $('#simCheckStops')?.addEventListener('change', e => {
      Sim.showStops = e.target.checked;
      if (Sim.showStops) {
        if (!Sim.layerGroup.hasLayer(Sim.layerStops)) Sim.layerGroup.addLayer(Sim.layerStops);
        generateStops();
      } else {
        Sim.layerStops.clearLayers();
      }
    });

    $('#simCheckCentroArea')?.addEventListener('change', e => {
      Sim.showCentroArea = e.target.checked;
      if (Sim.showCentroArea) {
        if (!map.hasLayer(Sim.layerCentroArea)) Sim.layerCentroArea.addTo(map);
      } else {
        if (map.hasLayer(Sim.layerCentroArea)) map.removeLayer(Sim.layerCentroArea);
      }
    });

    // Toggle panel derecho vertical de parámetros operativos
    const setSimDrawerOpen = (isOpen) => {
      const drawer = $('#simDrawer');
      const cockpit = $('#simCockpit');
      const btn = $('#simBtnToggleDrawer');
      const btnTxt = $('#simDrawerBtnTxt');
      if (!drawer) return;
      drawer.classList.toggle('open', isOpen);
      if (cockpit) cockpit.classList.toggle('drawer-open', isOpen);
      if (btn) btn.classList.toggle('on', isOpen);
      if (btnTxt) btnTxt.textContent = isOpen ? 'Parámetros' : 'Ver Parámetros';
    };

    const setSimTelemetryOpen = (isOpen) => {
      const panel = $('#simTelemetryPanel');
      const cockpit = $('#simCockpit');
      const btn = $('#simBtnToggleTelemetry');
      const btnTxt = $('#simTelemetryBtnTxt');
      if (!panel) return;
      panel.classList.toggle('open', isOpen);
      if (cockpit) cockpit.classList.toggle('telemetry-open', isOpen);
      if (btn) btn.classList.toggle('on', isOpen);
      if (btnTxt) btnTxt.textContent = isOpen ? 'Telemetría' : 'Ver Telemetría';
    };

    $('#simBtnToggleDrawer')?.addEventListener('click', () => {
      const isOpen = !$('#simDrawer')?.classList.contains('open');
      setSimDrawerOpen(isOpen);
    });
    $('#simBtnCollapseRight')?.addEventListener('click', () => setSimDrawerOpen(false));
    $('#simEdgeTabRight')?.addEventListener('click', () => setSimDrawerOpen(true));

    $('#simBtnToggleTelemetry')?.addEventListener('click', () => {
      const isOpen = !$('#simTelemetryPanel')?.classList.contains('open');
      setSimTelemetryOpen(isOpen);
    });
    $('#simBtnCollapseLeft')?.addEventListener('click', () => setSimTelemetryOpen(false));
    $('#simEdgeTabLeft')?.addEventListener('click', () => setSimTelemetryOpen(true));

    // Botón cerrar simulación
    $('#simBtnClose')?.addEventListener('click', () => {
      setSimulationMode(false);
    });

    // Selector de modo superior
    $('#btnModeSim')?.addEventListener('click', () => {
      setSimulationMode(true);
    });

    $('#btnModeMap')?.addEventListener('click', () => {
      setSimulationMode(false);
    });

    $('#navSimLink')?.addEventListener('click', e => {
      e.preventDefault();
      setSimulationMode(true);
    });

    // Copiar Ficha de Simulación para Directiva
    $('#simBtnCopyReport')?.addEventListener('click', () => {
      const f = Sim.routeFeature;
      if (!f) return;
      const distTotalKm = (Sim.totalMeters / 1000).toFixed(2);
      const distPeriKm = (Sim.periMeters / 1000).toFixed(2);
      const distCentroKm = (Sim.centroMeters / 1000).toFixed(2);
      const pctPeri = ((Sim.periMeters / Sim.totalMeters) * 100).toFixed(1);
      const pctCentro = ((Sim.centroMeters / Sim.totalMeters) * 100).toFixed(1);
      const numStopsPeri = Sim.stops.filter(s => !s.isCentro).length;
      const numStopsCentro = Sim.stops.filter(s => s.isCentro).length;
      const numRefugio = Sim.stops.filter(s => (s.tipo || '').toLowerCase().includes('refugio')).length;
      const numSimple = Sim.stops.length - numRefugio;

      let timeDrivePeriMin, timeDriveCentroMin, timeCycleMin, extraFieldBlock = '';
      if (Sim.fieldSurvey && Sim.fieldSurvey.segments) {
        const sc = getActiveFieldScenario();
        timeDriveCentroMin = Sim.fieldSurvey.segments
          .filter(s => s.zoneType === 'centro')
          .reduce((acc, s) => acc + getFieldSegmentDurationMin(s, sc), 0);
        timeDrivePeriMin = Sim.fieldSurvey.segments
          .filter(s => s.zoneType !== 'centro')
          .reduce((acc, s) => acc + getFieldSegmentDurationMin(s, sc), 0);
        timeCycleMin = timeDrivePeriMin + timeDriveCentroMin;

        const ordered = Sim.fieldSurvey.segments.slice().sort((a, b) => a.tableOrder - b.tableOrder);
        let accT = 0;
        const lines = ordered.map(s => {
          const t = getFieldSegmentDurationMin(s, sc);
          accT += t;
          return `  - Tramo ${s.label} (${s.zone}): ${t} min (Acum. ${accT} min) · ${s.streets}`;
        }).join('\n');
        extraFieldBlock = `\nRELEVAMIENTO REAL POR SEGMENTOS (${sc === 'pico' ? 'HORARIO PICO' : 'HORARIO VALLE'}):\n${lines}\n`;
      } else {
        timeDrivePeriMin = (distPeriKm / Sim.speedPeri) * 60;
        timeDriveCentroMin = (distCentroKm / Sim.speedCentro) * 60;
        const timeDwellMin = (Sim.stops.length * Sim.dwellTime) / 60;
        timeCycleMin = (timeDrivePeriMin + timeDriveCentroMin + timeDwellMin) * 1.05;
      }

      const headwayMin = timeCycleMin / Sim.fleetCount;
      const avgWaitMin = headwayMin / 2;
      const effectiveSpeedKmH = distTotalKm / (timeCycleMin / 60);

      const reportText = `===============================================================
PLAN PILOTO DE REORDENAMIENTO DEL TRANSPORTE PÚBLICO
FICHA TÉCNICA Y DICTAMEN DE SIMULACIÓN OPERATIVA
Secretaría de Movilidad Urbana · Municipalidad de San Miguel de Tucumán
===============================================================
• Recorrido Evaluado: Línea ${f.properties.Linea} · ${f.properties.Recorrido} (Sector ${f.properties.sector})
• Longitud Total del Circuito: ${distTotalKm} km (Ida y Vuelta)
  - Tramo en Barrios/Periferia: ${distPeriKm} km (${pctPeri}%)
  - Tramo en Macrocentro (Congestión): ${distCentroKm} km (${pctCentro}%)

PARÁMETROS OPERATIVOS INGRESADOS:
• Flota Asignada en Servicio: ${Sim.fleetCount} unidades
• Esquema de Paradas Reales (Plan de Reordenamiento · GeoJSON):
  - Total de Paradas del Circuito: ${Sim.stops.length} paradas (${numRefugio} c/Refugio · ${numSimple} Simples)
  - En Periferia / Barrios: ${numStopsPeri} paradas
  - En Macrocentro (Congestión): ${numStopsCentro} paradas
• Velocidades Comerciales:
  - En Periferia / Barrios: ${Sim.fieldSurvey ? 'Calibrada por relevamiento real' : Sim.speedPeri.toFixed(1) + ' km/h'}
  - En Macrocentro: ${Sim.fieldSurvey ? 'Calibrada por relevamiento real' : Sim.speedCentro.toFixed(1) + ' km/h'}
  - Tiempo de Detención por Parada (Dwell time): ${Sim.fieldSurvey ? 'Incluido en tiempo real relevado' : Sim.dwellTime + ' segundos'}
${extraFieldBlock}
RESULTADOS DEL MODELO PREDICTIVO (MÉTRICAS PARA LA DIRECTIVA):
• Frecuencia Promedio de Paso (Headway): ${headwayMin.toFixed(1)} minutos
• Tiempo Medio de Espera del Usuario en Parada: ${avgWaitMin.toFixed(1)} minutos
• Tiempo de Ciclo Completo (Vuelta Total): ${timeCycleMin.toFixed(0)} minutos (${(timeCycleMin / 60).toFixed(1)} h)
  - Tiempo en tramo barrial/transición: ${timeDrivePeriMin.toFixed(0)} min
  - Tiempo en tramo céntrico: ${timeDriveCentroMin.toFixed(0)} min
• Velocidad Comercial Global Resultante: ${effectiveSpeedKmH.toFixed(1)} km/h
===============================================================`;

      navigator.clipboard.writeText(reportText).then(() => {
        const badge = $('#simReportCopied');
        if (badge) {
          badge.style.display = 'inline';
          setTimeout(() => { badge.style.display = 'none'; }, 3500);
        }
      });
    });
  }

  // Método expuesto globalmente para iniciar simulación de un recorrido puntual
  window.startSimulationForRoute = function (routeKey) {
    setSimulationMode(true);
    selectSimRoute(routeKey, true);
    const el = document.getElementById('mapa');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  // CONTROL DE PANTALLA COMPLETA (PROYECCIÓN PARA REUNIONES Y DIRECTIVA)
  const mapShell = document.getElementById('mapShell');
  const btnToggleFs = document.getElementById('btnToggleFullscreen');
  const btnFloatingFs = document.getElementById('btnFloatingFullscreen');
  const txtFs = document.getElementById('txtBtnFullscreen');

  function updateFullscreenUI(isFs) {
    [btnToggleFs, btnFloatingFs].forEach(b => {
      if (!b) return;
      b.classList.toggle('on', isFs);
      const exp = b.querySelector('.icon-expand');
      const comp = b.querySelector('.icon-compress');
      if (exp) exp.style.display = isFs ? 'none' : '';
      if (comp) comp.style.display = isFs ? '' : 'none';
    });
    if (txtFs) txtFs.textContent = isFs ? 'Salir Pantalla Completa' : 'Pantalla Completa';
    if (mapShell) mapShell.classList.toggle('is-fullscreen', isFs);
    setTimeout(() => {
      if (map) map.invalidateSize();
    }, 180);
  }

  function toggleFullscreen() {
    if (!mapShell) return;
    const isCurrentlyFs = document.fullscreenElement === mapShell || mapShell.classList.contains('is-fullscreen');

    if (!isCurrentlyFs) {
      if (mapShell.requestFullscreen) {
        mapShell.requestFullscreen().catch(() => {
          updateFullscreenUI(true);
        });
      } else {
        updateFullscreenUI(true);
      }
    } else {
      if (document.exitFullscreen && document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
      updateFullscreenUI(false);
    }
  }

  btnToggleFs?.addEventListener('click', toggleFullscreen);
  btnFloatingFs?.addEventListener('click', toggleFullscreen);

  document.addEventListener('fullscreenchange', () => {
    const isFs = document.fullscreenElement === mapShell;
    updateFullscreenUI(isFs);
  });

  initSimulationUI();
  updateMapStops(); // Sincroniza estado inicial (lienzo limpio sin paradas activas)

  // Activar automáticamente modo simulación si se llega con ?mode=sim o ?route=...
  const visorParams = new URLSearchParams(window.location.search);
  const reqMode = visorParams.get('mode');
  const reqRoute = visorParams.get('route');
  if (reqMode === 'sim' || reqRoute) {
    setSimulationMode(true);
    if (reqRoute) selectSimRoute(reqRoute, true);
  }

  window.addEventListener('load', () => setTimeout(() => map.invalidateSize(), 300));
  } // fin hasMapWorkspace

  /* ==========================================================================
     MÓDULO DE SESIÓN Y GESTIÓN DE USUARIOS (ADMIN)
     ========================================================================== */
  (function initAuthModule() {
    const navAuth = $('#navAuth');
    const navUserPill = $('#navUserPill');
    const btnOpenUsers = $('#btnOpenUsersModal');
    const btnLogout = $('#btnLogout');
    const modal = $('#usersModal');
    const btnClose = $('#btnCloseUsersModal');
    const msgBox = $('#usersModalMsg');
    const tbodyUsers = $('#usersTableBody');
    const tbodyAudit = $('#auditTableBody');
    const formCreate = $('#formCreateUser');
    const ACTIVITY_STORAGE_KEY = 'smu_last_activity';
    const LOGOUT_STORAGE_KEY = 'smu_logout_event';
    const DEFAULT_IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutos
    const PING_INTERVAL_MS = 60 * 1000;
    const ACTIVITY_THROTTLE_MS = 2000;
    const IDLE_CHECK_INTERVAL_MS = 10 * 1000;

    let currentUser = null;
    let idleTimeoutMs = DEFAULT_IDLE_TIMEOUT_MS;
    let lastActivityAt = Date.now();
    let lastServerPingAt = Date.now();
    let isClosingSession = false;

    function readSharedLastActivity() {
      try {
        const stored = Number(localStorage.getItem(ACTIVITY_STORAGE_KEY) || 0);
        return Math.max(lastActivityAt, Number.isFinite(stored) ? stored : 0);
      } catch {
        return lastActivityAt;
      }
    }

    function writeSharedLastActivity(ts) {
      lastActivityAt = ts;
      try {
        localStorage.setItem(ACTIVITY_STORAGE_KEY, String(ts));
      } catch {}
    }

    async function expireSessionByInactivity() {
      if (isClosingSession) return;
      isClosingSession = true;
      try {
        localStorage.setItem(LOGOUT_STORAGE_KEY, 'idle:' + Date.now());
        localStorage.removeItem(ACTIVITY_STORAGE_KEY);
      } catch {}
      try {
        await fetch('/api/logout?reason=idle', { method: 'POST', credentials: 'same-origin' });
      } catch {}
      window.location.replace('/login?expired=1');
    }

    function startIdleSessionMonitor(timeoutMs) {
      if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
        idleTimeoutMs = timeoutMs;
      }
      const nowInit = Date.now();
      writeSharedLastActivity(nowInit);
      lastServerPingAt = nowInit;

      const onUserActivity = () => {
        if (isClosingSession) return;
        const now = Date.now();
        const latest = readSharedLastActivity();
        if (now - latest >= idleTimeoutMs) {
          expireSessionByInactivity();
          return;
        }
        if (now - lastActivityAt < ACTIVITY_THROTTLE_MS) return;
        writeSharedLastActivity(now);

        if (now - lastServerPingAt >= PING_INTERVAL_MS) {
          lastServerPingAt = now;
          fetch('/api/session/ping', { method: 'POST', credentials: 'same-origin' })
            .then(res => {
              if (res.status === 401) {
                window.location.replace('/login?expired=1');
              }
            })
            .catch(() => {});
        }
      };

      const checkIdleTimeout = () => {
        if (isClosingSession) return;
        const latest = readSharedLastActivity();
        if (Date.now() - latest >= idleTimeoutMs) {
          expireSessionByInactivity();
        }
      };

      ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach(evt => {
        window.addEventListener(evt, onUserActivity, { passive: true, capture: true });
      });

      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) checkIdleTimeout();
      });
      window.addEventListener('focus', checkIdleTimeout);

      window.addEventListener('storage', (e) => {
        if (e.key === ACTIVITY_STORAGE_KEY && e.newValue) {
          const ts = Number(e.newValue);
          if (Number.isFinite(ts) && ts > lastActivityAt) {
            lastActivityAt = ts;
          }
        } else if (e.key === LOGOUT_STORAGE_KEY && e.newValue && !isClosingSession) {
          isClosingSession = true;
          const isIdle = String(e.newValue).startsWith('idle:');
          window.location.replace(isIdle ? '/login?expired=1' : '/login');
        }
      });

      setInterval(checkIdleTimeout, IDLE_CHECK_INTERVAL_MS);
    }

    function showModalMsg(text, isError = false) {
      if (!msgBox) return;
      msgBox.textContent = text;
      msgBox.className = 'auth-modal-msg ' + (isError ? 'err' : 'ok');
      msgBox.style.display = 'block';
      clearTimeout(showModalMsg._t);
      showModalMsg._t = setTimeout(() => { msgBox.style.display = 'none'; }, 4500);
      
    }

    function escapeHtml(s) {
      return String(s == null ? '' : s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    async function loadUsersAndAudit() {
      try {
        const res = await fetch('/api/users', { credentials: 'same-origin' });
        if (res.status === 401) { window.location.replace('/login?expired=1'); return; }
        const data = await res.json();
        if (!res.ok) {
          showModalMsg(data.error || 'No se pudo cargar la lista de usuarios.', true);
          return;
        }
        renderUsersTable(data.users || []);
        renderAuditTable(data.audit || []);
      } catch {
        showModalMsg('Error de conexión con el servidor.', true);
      }
    }

    function renderUsersTable(users) {
      if (!tbodyUsers) return;
      tbodyUsers.innerHTML = users.map(u => {
        const isSelf = currentUser && u.username === currentUser.username;
        const roleCls = u.role === 'admin' ? 'admin' : 'invitado';
        const statusCls = u.active ? 'active' : 'inactive';
        return `
          <tr data-u="${escapeHtml(u.username)}">
            <td><b>${escapeHtml(u.username)}</b>${isSelf ? ' <small style="color:#64748b">(vos)</small>' : ''}</td>
            <td>${escapeHtml(u.name || '')}</td>
            <td><span class="nav-role-tag ${roleCls}">${escapeHtml(u.role)}</span></td>
            <td><span class="auth-status-pill ${statusCls}">${u.active ? 'Activo' : 'Inactivo'}</span></td>
            <td><small style="color:#64748b">${escapeHtml(u.last_login || 'Nunca')}</small></td>
            <td class="auth-actions-cell">
              <button type="button" class="auth-mini-btn" data-act="pwd" title="Cambiar contraseña">Clave</button>
              ${!isSelf ? `<button type="button" class="auth-mini-btn" data-act="toggle" data-active="${u.active ? '1' : '0'}">${u.active ? 'Desactivar' : 'Activar'}</button>` : ''}
              ${!isSelf ? `<button type="button" class="auth-mini-btn danger" data-act="del" title="Eliminar usuario">Eliminar</button>` : ''}
            </td>
          </tr>
        `;
      }).join('');
    }

    function renderAuditTable(audit) {
      if (!tbodyAudit) return;
      if (!audit.length) {
        tbodyAudit.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#64748b;padding:18px;">Sin registros aún</td></tr>';
        return;
      }
      tbodyAudit.innerHTML = audit.map(a => `
        <tr>
          <td><small>${escapeHtml(a.ts)}</small></td>
          <td><span class="auth-evt-tag ${escapeHtml(a.event)}">${escapeHtml(a.event)}</span></td>
          <td><b>${escapeHtml(a.username)}</b></td>
          <td><small>${escapeHtml(a.ip)}</small></td>
          <td><small style="color:#475569">${escapeHtml(a.detail || '')}</small></td>
        </tr>
      `).join('');
    }

    tbodyUsers?.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const tr = btn.closest('tr[data-u]');
      if (!tr) return;
      const uname = tr.dataset.u;
      const act = btn.dataset.act;

      if (act === 'pwd') {
        const newPwd = window.prompt(`Nueva contraseña para "${uname}" (mínimo 6 caracteres):`);
        if (!newPwd) return;
        const res = await fetch(`/api/users/${encodeURIComponent(uname)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ password: newPwd })
        });
        if (res.status === 401) { window.location.replace('/login?expired=1'); return; }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return showModalMsg(data.error || 'Error al actualizar contraseña.', true);
        showModalMsg(`Contraseña actualizada para "${uname}".`);
        loadUsersAndAudit();
      } else if (act === 'toggle') {
        const isActive = btn.dataset.active === '1';
        const res = await fetch(`/api/users/${encodeURIComponent(uname)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ active: !isActive })
        });
        if (res.status === 401) { window.location.replace('/login?expired=1'); return; }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return showModalMsg(data.error || 'No se pudo actualizar el estado.', true);
        showModalMsg(`Usuario "${uname}" ${isActive ? 'desactivado' : 'activado'}.`);
        loadUsersAndAudit();
      } else if (act === 'del') {
        if (!window.confirm(`¿Eliminar definitivamente al usuario "${uname}"?`)) return;
        const res = await fetch(`/api/users/${encodeURIComponent(uname)}`, {
          method: 'DELETE',
          credentials: 'same-origin'
        });
        if (res.status === 401) { window.location.replace('/login?expired=1'); return; }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return showModalMsg(data.error || 'No se pudo eliminar el usuario.', true);
        showModalMsg(`Usuario "${uname}" eliminado.`);
        loadUsersAndAudit();
      }
    });

    formCreate?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const username = $('#newUserUsername').value.trim();
      const name = $('#newUserName').value.trim();
      const password = $('#newUserPassword').value;
      const role = $('#newUserRole').value;

      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ username, name, password, role })
      });
      if (res.status === 401) { window.location.replace('/login?expired=1'); return; }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showModalMsg(data.error || 'No se pudo crear el usuario.', true);
        return;
      }
      formCreate.reset();
      showModalMsg(`Usuario "${username}" (${role}) creado correctamente.`);
      loadUsersAndAudit();
    });

    document.querySelectorAll('.auth-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.auth-tab').forEach(t => t.classList.remove('on'));
        tab.classList.add('on');
        const target = tab.dataset.authTab;
        $('#authPaneUsers')?.classList.toggle('on', target === 'users');
        $('#authPaneAudit')?.classList.toggle('on', target === 'audit');
      });
    });

    btnOpenUsers?.addEventListener('click', () => {
      if (modal) {
        modal.style.display = 'flex';
        loadUsersAndAudit();
      }
    });

    btnClose?.addEventListener('click', () => {
      if (modal) modal.style.display = 'none';
    });

    modal?.addEventListener('click', (e) => {
      if (e.target === modal) modal.style.display = 'none';
    });

    btnLogout?.addEventListener('click', async () => {
      isClosingSession = true;
      try {
        localStorage.setItem(LOGOUT_STORAGE_KEY, 'manual:' + Date.now());
        localStorage.removeItem(ACTIVITY_STORAGE_KEY);
      } catch {}
      try {
        await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' });
      } finally {
        window.location.replace('/login');
      }
    });

    fetch('/api/me', { credentials: 'same-origin' })
      .then(async res => {
        if (res.status === 401) {
          const errData = await res.json().catch(() => ({}));
          window.location.replace(errData.expired ? '/login?expired=1' : '/login');
          return;
        }
        if (!res.ok) return;
        const data = await res.json();
        if (!data || !data.user) return;
        currentUser = data.user;
        const timeoutSec = Number(data.idle_timeout_seconds) || (30 * 60);
        startIdleSessionMonitor(timeoutSec * 1000);
        if (navAuth) navAuth.style.display = 'flex';
        if (navUserPill) {
          const roleCls = currentUser.role === 'admin' ? 'admin' : 'invitado';
          const mins = Math.round(timeoutSec / 60);
          navUserPill.title = `Sesión activa · Expira tras ${mins} min sin actividad`;
          navUserPill.innerHTML = `<span class="nav-user-name">${escapeHtml(currentUser.username)}</span><span class="nav-role-tag ${roleCls}">${escapeHtml(currentUser.role)}</span>`;
        }
        if (btnOpenUsers) {
          btnOpenUsers.style.display = currentUser.role === 'admin' ? 'inline-flex' : 'none';
        }
      })
      .catch(() => {
        // Sin servidor backend (modo archivo estático)
      });
  })();
})();
