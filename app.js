/* Calificación CNAE — lógica de la app.
 * Los datos viven en data/cnae2025.json (INE) y data/calificacion.json (claves y notas de calificación).
 * Si la página trae los datos incrustados (window.CNAE_DATA), se usan sin descargar nada.
 * La lógica no contiene criterios jurídicos: todo sale de los archivos de datos.
 */
(function () {
  'use strict';

  const ESTADOS = {
    defecto: { cls: 'v-defecto', txt: 'Con defecto: procede nota de calificación',
      sub: 'La clase comprende actividades que no pueden figurar sin la declaración, exclusión o acreditación que exige la norma.' },
    gen: { cls: 'v-gen', txt: 'Inscribible, sin defecto',
      sub: 'Comprende actividades sujetas a requisitos administrativos que se exigen al iniciar la actividad. Basta, si se quiere, la cláusula general de exclusión (GEN).' },
    libre: { cls: 'v-libre', txt: 'Permitido',
      sub: 'La clase no comprende actividades sujetas a legislación especial con incidencia en la calificación del objeto social.' }
  };

  let INE = null, CAL = null, byCode = {}, groups = {}, divs = {}, secs = {}, searchIdx = [];

  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  async function load() {
    if (window.CNAE_DATA) return window.CNAE_DATA;
    const [a, b] = await Promise.all([fetch('data/cnae2025.json').then(r => r.json()), fetch('data/calificacion.json').then(r => r.json())]);
    return { ine: a, cal: b };
  }

  function index() {
    INE.clases.forEach(c => { byCode[c.c] = c; });
    INE.grupos.forEach(g => { groups[g.c] = g; });
    INE.divisiones.forEach(d => { divs[d.c] = d; });
    INE.secciones.forEach(s => { secs[s.c] = s; });
    searchIdx = INE.clases.map(c => {
      const n = c.n || {};
      return { c: c.c, t: norm(c.t), body: norm([...(n.intro || []), ...(n.comprende || []), ...(n.tambien || [])].join(' ')) };
    });
  }

  const estadoDe = code => (CAL.clases[code] || { estado: 'libre' }).estado;

  /* ---------- interpretación de la entrada ---------- */
  function parse(q) {
    q = q.trim();
    if (!q) return { kind: 'empty' };
    const toks = q.match(/\d{2}[.,]?\d{0,2}/g);
    const letters = q.replace(/[\d\s.,;:\/\-]/g, '');
    if (toks && !letters) {
      return { kind: 'codes', items: toks.map(t => t.replace(',', '.').replace('.', '')).map(d => d.length >= 3 ? d.slice(0, 2) + '.' + d.slice(2) : d) };
    }
    if (/^[A-Va-v]$/.test(q)) return { kind: 'codes', items: [q.toUpperCase()] };
    return { kind: 'text', q };
  }

  /* ---------- presentación ---------- */
  function chips(code) {
    const e = CAL.clases[code];
    if (!e || !e.claves) return '';
    const seen = new Set();
    const out = e.claves.filter(k => { const key = k.clave + '|' + (k.parte || ''); if (seen.has(key)) return false; seen.add(key); return true; })
      .map(k => `<span class="chip k-${k.clave}" title="${esc((CAL.claves[k.clave] || {}).categoria)}"><b>${k.clave}</b>${k.parte ? esc(k.parte) : esc(((CAL.claves[k.clave] || {}).categoria) || '')}</span>`);
    return `<div class="chips">${out.join('')}</div>`;
  }

  function notaHTML(n) {
    return n.parrafos.map(p => {
      let h = esc(p);
      h = h.replace(/^(MOTIVO DEL DEFECTO\.|HECHOS\.|FUNDAMENTOS DE DERECHO\.|OBSERVACIÓN\.|ACTIVIDADES QUE[^.]*?SOCIAL)/, '<span class="lbl">$1</span>');
      h = h.replace(/ ((?:Primero|Segundo|Tercero|Cuarto|Quinto|Sexto|Séptimo|Octavo|Noveno|Décimo)\.—)/g, '<span class="fd">$1').replace(/<span class="fd">([^]*?)(?=<span class="fd">|$)/g, '<span class="fd">$1</span>');
      return `<p>${h}</p>`;
    }).join('');
  }

  function notaTexto(code, n) {
    return `CNAE ${code} — ${n.titulo}\n\n` + n.parrafos.join('\n\n');
  }

  function ineHTML(c) {
    const n = c.n || {};
    const li = s => {
      const cls = s.startsWith('•') ? 'l2' : s.startsWith('o ') ? 'l3' : '';
      return `<li class="${cls}">${esc(s.replace(/^[–•]\s*|^o\s+/, ''))}</li>`;
    };
    const block = (t, arr) => arr && arr.length ? `<h4>${t}</h4><ul>${arr.map(li).join('')}</ul>` : '';
    const intro = n.intro && n.intro.length ? `<p>${n.intro.map(esc).join(' ')}</p>` : '';
    const body = intro + block('Comprende', n.comprende) + block('Comprende también', n.tambien) + block('No comprende', n.no);
    return body || '<p class="muted">La nota explicativa del INE no desarrolla esta clase.</p>';
  }

  function estudioHTML(idx) {
    return idx.map(i => {
      const r = CAL.estudio[i];
      return `<dl class="est"><dt>Actividad comprendida (${esc(r.codigos)})</dt><dd>${esc(r.actividad)}</dd>
        <dt>Legislación aplicable</dt><dd>${esc(r.legislacion)}</dd>
        <dt>Requisitos para el ejercicio</dt><dd>${esc(r.requisitos)}</dd>
        <dt>Clave</dt><dd>${esc(r.clave)}</dd></dl>`;
    }).join('');
  }

  function claseCard(code, open) {
    const c = byCode[code];
    const e = CAL.clases[code] || { estado: 'libre' };
    const st = ESTADOS[e.estado];
    const g = groups[code.slice(0, 4)], d = divs[code.slice(0, 2)], s = secs[c.s];
    let h = `<article class="card" id="c-${code.replace('.', '')}">
      <div class="code">${code}</div><h2>${esc(c.t)}</h2>
      <div class="path">Sección ${esc(s ? s.c : '')} · División ${esc(d ? d.c + ' ' + d.t : '')}${g ? ' · Grupo ' + esc(g.c) : ''}</div>
      <div class="verdict ${st.cls}">${st.txt}<small>${e.nota ? esc(e.nota.motivo) : st.sub}</small></div>`;
    h += chips(code);
    if (e.observacion) h += `<p><strong>Observación.</strong> ${esc(e.observacion)}</p>`;
    if (e.nota) {
      h += `<details ${open ? 'open' : ''}><summary>Nota de calificación</summary>
        <div class="nota">${notaHTML(e.nota)}</div>
        <div class="actions"><button class="btn" data-copy="${code}">Copiar nota</button><button class="btn" data-share="${code}">Compartir</button></div></details>`;
    }
    if (e.estudio) h += `<details><summary>Legislación especial aplicable</summary>${estudioHTML(e.estudio)}</details>`;
    if (e.estado === 'gen' && CAL.clausulas.length) {
      const gen = CAL.clausulas.find(x => x.startsWith('GEN'));
      if (gen) h += `<details><summary>Cláusula general recomendada</summary><p>${esc(gen.replace(/^GEN\.\s*/, ''))}</p></details>`;
    }
    h += `<details><summary>Contenido de la clase según el INE</summary><div class="ine">${ineHTML(c)}</div></details>`;
    return h + '</article>';
  }

  function listHTML(codes, title, note) {
    const lis = codes.map(code => `<li><button data-go="${code}"><span class="dot ${estadoDe(code)}"></span><span class="c">${code}</span><span class="t">${esc(byCode[code].t)}</span></button></li>`).join('');
    return `<article class="card"><h2>${title}</h2>${note ? `<p class="muted">${note}</p>` : ''}<ul class="list">${lis}</ul></article>`;
  }

  /* Lista en vivo: clases CNAE-2025 cuyo código empieza por los dígitos tecleados, agrupadas por división */
  function liveList(d) {
    const cl = INE.clases.filter(c => c.c.replace('.', '').startsWith(d));
    if (!cl.length) return `<article class="card"><div class="verdict v-none">Ningún código CNAE-2025 empieza por ${esc(d)}<small>Revise los dígitos. Si es un código de la CNAE-2009, compruebe su equivalencia en la CNAE-2025.</small></div></article>`;
    const n = { defecto: 0, gen: 0, libre: 0 }; cl.forEach(c => n[estadoDe(c.c)]++);
    let h = `<article class="card live"><div class="live-head"><b>${cl.length} ${cl.length === 1 ? 'clase empieza' : 'clases empiezan'} por ${esc(d)}</b>
      <span class="muted">🔴 ${n.defecto} · 🟡 ${n.gen} · 🟢 ${n.libre}</span></div>`;
    let div = null, open = false;
    cl.forEach(c => {
      const dv = c.c.slice(0, 2);
      if (dv !== div) { if (open) h += '</ul>'; div = dv; open = true; h += `<h3 class="live-div">${dv} · ${esc((divs[dv] || {}).t || '')}</h3><ul class="list">`; }
      h += `<li><button data-go="${c.c}"><span class="dot ${estadoDe(c.c)}"></span><span class="c">${c.c}</span><span class="t">${esc(c.t)}</span></button></li>`;
    });
    return h + (open ? '</ul>' : '') + '</article>';
  }

  function notFound(code) {
    const digits = code.replace('.', '');
    let sub = 'Ese código no existe en la CNAE-2025.';
    if (digits.length === 4) sub += ' Puede ser un código de la CNAE-2009: compruebe su equivalencia con la tabla de correspondencias del INE.';
    else sub += ' Introduzca un código de cuatro dígitos.';
    return `<article class="card"><div class="code">${esc(code)}</div><div class="verdict v-none">Código no encontrado<small>${sub}</small></div></article>`;
  }

  function renderCodes(items) {
    const out = []; const found = [];
    items.forEach(code => {
      if (byCode[code]) { found.push(code); out.push(claseCard(code, items.length === 1)); return; }
      if (secs[code]) { const cl = INE.clases.filter(c => c.s === code).map(c => c.c); out.push(listHTML(cl, `Sección ${code}. ${esc(secs[code].t)}`, 'Elija una clase de cuatro dígitos.')); return; }
      if (/^\d{2}\.\d$/.test(code) && groups[code]) { out.push(listHTML(INE.clases.filter(c => c.c.startsWith(code)).map(c => c.c), `Grupo ${code}. ${esc(groups[code].t)}`, 'Es un grupo (tres dígitos). Elija la clase:')); return; }
      if (/^\d{2}$/.test(code) && divs[code]) { out.push(listHTML(INE.clases.filter(c => c.c.startsWith(code + '.')).map(c => c.c), `División ${code}. ${esc(divs[code].t)}`, 'Es una división (dos dígitos). Elija la clase:')); return; }
      out.push(notFound(code));
    });
    let head = '';
    if (items.length > 1) {
      const n = { defecto: 0, gen: 0, libre: 0 };
      found.forEach(c => n[estadoDe(c)]++);
      head = `<div class="summary-row"><span>${found.length} clases</span><span>🔴 ${n.defecto} con defecto</span><span>🟡 ${n.gen} con requisitos</span><span>🟢 ${n.libre} permitidas</span></div>`;
      if (n.defecto) head += `<div class="actions" style="margin-bottom:12px"><button class="btn" data-copyall="${found.filter(c => estadoDe(c) === 'defecto').join(',')}">Copiar todas las notas (${n.defecto})</button></div>`;
    }
    return head + out.join('');
  }

  function renderText(q) {
    const words = norm(q).split(/\s+/).filter(w => w.length > 1).map(w => w.length >= 6 ? w.slice(0, Math.max(5, w.length - 2)) : w);
    const inTitle = [], inBody = [];
    searchIdx.forEach(x => {
      if (words.every(w => x.t.includes(w))) inTitle.push(x.c);
      else if (words.every(w => x.t.includes(w) || x.body.includes(w))) inBody.push(x.c);
    });
    const res = [...inTitle, ...inBody].slice(0, 60);
    if (!res.length) return `<p class="empty">No hay clases que contengan «${esc(q)}».</p>`;
    return listHTML(res, `Clases que contienen «${esc(q)}»`, `${inTitle.length} en el título y ${inBody.length} en la nota explicativa del INE${res.length < inTitle.length + inBody.length ? ' (se muestran 60)' : ''}.`);
  }

  function run(q, push = true) {
    const p = parse(q); const box = $('#results');
    if (p.kind === 'empty') { box.innerHTML = welcome(); return; }
    box.innerHTML = p.kind === 'codes' ? renderCodes(p.items) : renderText(p.q);
    if (push) { try { history.replaceState(null, '', '#' + encodeURIComponent(q)); } catch (e) { } }
  }

  function welcome() {
    const m = CAL.meta.cifras;
    return `<article class="card"><h2>Cómo funciona</h2>
      <p>Introduzca la clase CNAE-2025 de cuatro dígitos. La app le dice si es <b style="color:var(--ok)">permitida</b>,
      si es <b style="color:var(--warn)">inscribible con requisitos administrativos</b> (GEN) o si tiene
      <b style="color:var(--bad)">defecto</b>, con su clave y la nota de calificación preparada.</p>
      <p class="muted">${m.clases} clases de la CNAE-2025 y ${m.notas} notas de calificación.</p>
      <p class="autor">Trabajo realizado por ${esc(CAL.meta.autor)}.</p>
      <div class="biblio"><p>Se han tenido en cuenta los siguientes trabajos de los Registradores Mercantiles de Madrid Manuel Ballesteros y Gonzalo Aguilera:</p>
      <ul><li>Manuel Ballesteros Alonso, «El objeto social en la doctrina de la DGSJFP», Congreso de Málaga, 2023.</li>
      <li>Gonzalo Aguilera Anegón, «Doctrina de la Dirección General sobre el objeto social».</li></ul></div></article>`;
  }

  function info() {
    const k = Object.entries(CAL.claves).map(([c, d]) => `<div class="kdef"><span class="chip k-${c}"><b>${c}</b>${esc(d.categoria)}</span>
      <p><strong>Cuándo:</strong> ${esc(d.cuando)}</p><p><strong>Tratamiento:</strong> ${esc(d.tratamiento)}</p></div>`).join('');
    const cl = CAL.clausulas.map(x => `<p>${esc(x)}</p>`).join('');
    const al = CAL.alcance.filter(x => x !== 'Alcance').map(x => `<p>${esc(x)}</p>`).join('');
    return `${k}<h3>Cláusulas de referencia</h3>${cl}<h3>Alcance de las notas</h3>${al}`;
  }

  function footer() {
    const m = CAL.meta;
    return `<p class="autor">Trabajo realizado por ${esc(m.autor)}.</p><p>Contenido de las clases: ${esc(m.fuentes.ine)}. Versión de datos ${esc(m.version)}.</p>
      <p>Las notas parten de un objeto expresado por remisión a la clase CNAE o con su descripción literal, sin la declaración, exclusión o acreditación que exige la norma. Si el título las contiene, la nota no procede o debe ajustarse.</p>`;
  }

  async function copy(text, btn) {
    try { await navigator.clipboard.writeText(text); }
    catch (e) { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); }
    if (btn) { const o = btn.textContent; btn.textContent = 'Copiada ✓'; btn.classList.add('done'); setTimeout(() => { btn.textContent = o; btn.classList.remove('done'); }, 1600); }
  }

  /* Salir: un navegador no deja cerrar una app web instalada en iPhone. Se intenta cerrar (Android y Windows lo permiten
     a veces); si no se puede, se limpia la consulta y se muestra cómo cerrarla con el gesto del sistema. */
  function salir() {
    $('#q').value = ''; run('', false);
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { }
    try { window.close(); } catch (e) { }
    setTimeout(() => { $('#salida').hidden = false; }, 250);
  }

  function bind() {
    const q = $('#q');
    $('#form').addEventListener('submit', ev => { ev.preventDefault(); run(q.value); q.blur(); });
    let t; q.addEventListener('input', () => {
      clearTimeout(t);
      const v = q.value.trim(), d = v.replace(/[.,\s]/g, '');
      // Mientras se teclea un código: lista inmediata de las clases existentes que empiezan por esos dígitos
      if (/^\d{1,3}$/.test(d) && /^[\d.,\s]+$/.test(v)) { $('#results').innerHTML = liveList(d); return; }
      if (/^\d{4}$/.test(d) && /^[\d.,\s]+$/.test(v)) { run(v); return; }
      t = setTimeout(() => { const p = parse(q.value); if (p.kind === 'codes' && p.items.every(x => byCode[x])) run(q.value); else if (p.kind === 'text' && q.value.trim().length >= 3) run(q.value); else if (p.kind === 'empty') run(''); }, 350);
    });
    document.addEventListener('click', ev => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.go) { q.value = b.dataset.go.replace('.', ''); run(b.dataset.go); window.scrollTo({ top: 0, behavior: 'smooth' }); }
      if (b.dataset.copy) { const c = b.dataset.copy; copy(notaTexto(c, CAL.clases[c].nota), b); }
      if (b.dataset.copyall) { copy(b.dataset.copyall.split(',').map(c => notaTexto(c, CAL.clases[c].nota)).join('\n\n\n'), b); }
      if (b.dataset.share) { const c = b.dataset.share; const text = notaTexto(c, CAL.clases[c].nota); if (navigator.share) navigator.share({ title: 'Nota CNAE ' + c, text }).catch(() => { }); else copy(text, b); }
      if (b.id === 'infoBtn') { $('#infoBody').innerHTML = info(); $('#info').showModal(); }
      if (b.hasAttribute('data-close')) $('#info').close();
      if (b.id === 'exitBtn') salir();
      if (b.id === 'volverBtn') { $('#salida').hidden = true; }
    });
    $('#info').addEventListener('click', ev => { if (ev.target.id === 'info') $('#info').close(); });
  }

  load().then(d => {
    INE = d.ine; CAL = d.cal; index(); bind();
    $('#foot').innerHTML = footer();
    const h = decodeURIComponent(location.hash.slice(1));
    $('#q').value = h; run(h, false);
    window.addEventListener('hashchange', () => { const v = decodeURIComponent(location.hash.slice(1)); if (v !== $('#q').value) { $('#q').value = v; run(v, false); } });
  }).catch(err => { $('#results').innerHTML = `<p class="empty">No se han podido cargar los datos (${esc(err.message)}).</p>`; });

  /* Actualización automática: busca una versión nueva al abrir y al volver a la app, y recarga cuando la hay */
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.CNAE_DATA) {
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloading) { reloading = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      reg.update().catch(() => { });
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => { }); });
    }).catch(() => { });
  }
})();
