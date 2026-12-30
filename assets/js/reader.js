/* Reader for the whole library: sidebar, outline, search, progress, review cards,
   runnable JS, zoomable diagrams and link previews. It works on the rendered lesson HTML,
   so lessons stay plain Markdown. State is per browser, in localStorage under "pl:". */
{
  const $ = id => document.getElementById(id);
  const all = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const el = (tag, cls, html = '') => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    e.innerHTML = html;
    return e;
  };
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem('pl:' + k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem('pl:' + k, JSON.stringify(v)); } catch { /* storage off */ } },
  };

  const { base, v, track, path } = document.body.dataset;
  const article = document.querySelector('article');
  const NAMES = { SystemDesign: 'System Design' };
  const nameOf = t => NAMES[t] || t;
  const trackOf = p => p.split('/')[0];
  const fileOf = p => p.split('/')[1];
  const urlOf = p => base + p.replace(/index$/, '') + (p.endsWith('/index') ? '' : '.html');
  const plain = s => s.replace(/[`*]/g, '').replace(/\\(.)/g, '$1').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  const norm = s => plain(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const squash = s => norm(s).replace(/[^\p{L}\p{N}]/gu, '');

  /* ---------- Lesson index ---------- */
  const shortTitle = t => plain(t).replace(/^(Lesson|Chapter|Module|Review|Capstone)\s+\w+\s*[—–:-]\s*/, '');
  const numOf = p => (fileOf(p).match(/^([RP]?\d+)_/) || [, ''])[1];
  const isLesson = p => !!numOf(p) && !/^00_|answer_key|exercises_reference/.test(fileOf(p));
  const orderOf = ({ p, t }) => {
    const n = numOf(p);
    if (!n) return 0.5; // journals and notes, right after the roadmap
    if (n[0] === 'P') return 1000 + +n.slice(1);
    if (n[0] === 'R') return +(t.match(/(\d+)\)\s*$/) || [, 999])[1] + 0.5; // "(Lessons 01–04)" goes after 04
    return +n;
  };
  const ready = fetch(`${base}assets/nav.json?v=${v}`).then(r => r.json()).then(list => {
    const pages = list.map(x => ({ ...x, t: x.t || x.p }));
    const of = t => pages.filter(x => trackOf(x.p) === t && fileOf(x.p) !== 'index').sort((a, b) => orderOf(a) - orderOf(b));
    return { pages, of, by: new Map(pages.map(x => [x.p, x])) };
  });

  let done = store.get('done', {});
  const progress = lessons => {
    const ls = lessons.filter(x => isLesson(x.p));
    return { n: ls.filter(x => done[x.p]).length, total: ls.length };
  };
  const meter = ({ n, total }, color) => `<span class="meter"><i style="width:${total ? n / total * 100 : 0}%${color ? `;--c:${color}` : ''}"></i></span>`;

  /* ---------- Sidebar, previous/next, completed ---------- */
  const paintTrack = ({ of }) => {
    const lessons = of(track);
    const pr = progress(lessons);
    $('progress').innerHTML = `${meter(pr)}${pr.n} de ${pr.total} completadas`;
    $('lessons').innerHTML = lessons.map(x =>
      `<a href="${urlOf(x.p)}" class="${x.p === path ? 'on' : ''} ${done[x.p] ? 'done' : ''}"${x.p === path ? ' aria-current="page"' : ''}><small><span>${numOf(x.p).replace(/^00$/, '')}</span></small><span>${esc(shortTitle(x.t))}</span></a>`).join('');
    markLinks();
  };
  const buildEnd = ({ of }) => {
    const lessons = of(track);
    const i = lessons.findIndex(x => x.p === path);
    if (i < 0) return;
    const link = (x, label, cls) => x ? `<a class="${cls}" href="${urlOf(x.p)}"><small>${label}</small><span lang="en">${esc(shortTitle(x.t))}</span></a>` : '';
    $('end').innerHTML = `${isLesson(path) ? '<button id="done"></button>' : ''}<div class="pn">${link(lessons[i - 1], 'Anterior', 'prev')}${link(lessons[i + 1], 'Siguiente', 'next')}</div>`;
  };
  const paintDone = () => {
    if (!$('done')) return;
    $('done').textContent = done[path] ? 'Completada. Pulsa para desmarcar' : 'Marcar como completada';
    $('done').classList.toggle('on', !!done[path]);
  };
  const pathOfLink = a => {
    if (a.origin !== location.origin || !a.pathname.startsWith(base)) return null;
    const p = decodeURIComponent(a.pathname.slice(base.length)).replace(/\.html$/, '');
    return p.endsWith('/') ? p + 'index' : p;
  };
  const markLinks = () => all('a[href]', article).forEach(a => a.classList.toggle('done', !!done[pathOfLink(a)]));

  if (track) {
    ready.then(nav => {
      paintTrack(nav);
      buildEnd(nav);
      paintDone();
      const on = document.querySelector('#lessons .on');
      if (on) $('nav').scrollTop = on.offsetTop - $('nav').clientHeight / 3;
      if ($('done')) $('done').onclick = () => {
        done = store.get('done', {});
        if (done[path]) delete done[path]; else done[path] = 1;
        store.set('done', done);
        paintDone();
        paintTrack(nav);
      };
    });
    $('burger').onclick = () => $('burger').setAttribute('aria-expanded', $('nav').classList.toggle('open'));
    $('content').addEventListener('click', () => { $('nav').classList.remove('open'); $('burger').setAttribute('aria-expanded', false); });
  }

  /* ---------- Outline, reading bar, last position ---------- */
  const heads = all('h2[id]', article).filter(h => !h.closest('details'));
  if (track && heads.length > 1) {
    $('toc').innerHTML = '<h2>En esta página</h2>' + heads.map(h => `<a lang="en" href="#${encodeURIComponent(h.id)}">${esc(h.textContent)}</a>`).join('');
  }
  let current = null, saveTimer;
  const title = article.querySelector('h1')?.textContent || document.title;
  const onScroll = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    $('bar').style.width = track && max > 0 ? Math.min(100, scrollY / max * 100) + '%' : 0;
    if (pop) pop.hidden = true;
    let c = null;
    for (const h of heads) { if (h.getBoundingClientRect().top < 140) c = h; else break; }
    if (c !== current) {
      current = c;
      all('#toc a').forEach((a, i) => {
        const on = heads[i] === c;
        a.classList.toggle('on', on);
        if (on) { const box = a.closest('aside'); box.scrollTop = a.offsetTop - box.clientHeight / 2; }
      });
    }
    clearTimeout(saveTimer);
    if (track && isLesson(path)) saveTimer = setTimeout(() => store.set('last', { p: path, t: title, id: current?.id || '', s: current?.textContent || '' }), 300);
  };

  /* ---------- Text size ---------- */
  let fs = store.get('fs', 17);
  const size = d => {
    fs = Math.min(23, Math.max(14, fs + d));
    document.documentElement.style.setProperty('--fs', fs + 'px');
    store.set('fs', fs);
  };
  $('less').onclick = () => size(-1);
  $('more').onclick = () => size(1);

  /* ---------- Dark or light ---------- */
  const root = document.documentElement;
  const paintTheme = () => {
    const light = root.dataset.theme === 'light';
    $('theme').textContent = light ? 'Oscuro' : 'Claro';
    document.querySelector('meta[name="theme-color"]').content = light ? '#fbf7ef' : '#161310';
  };
  $('theme').onclick = () => {
    root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
    store.set('theme', root.dataset.theme);
    paintTheme();
    drawDiagrams(diagrams);
  };
  paintTheme();

  /* ---------- Code: copy and run ---------- */
  const LANGS = { js: 'JavaScript', javascript: 'JavaScript', ts: 'TypeScript', typescript: 'TypeScript', rust: 'Rust', sql: 'SQL', css: 'CSS', scss: 'SCSS', html: 'HTML', python: 'Python', py: 'Python', toml: 'TOML', bash: 'Shell', sh: 'Shell', yaml: 'YAML', json: 'JSON', jsonc: 'JSON', jsx: 'JSX', tsx: 'TSX', markdown: 'Markdown', dockerfile: 'Dockerfile' };

  // Runs inside the worker: console output is formatted there and posted back.
  const prelude = () => {
    const fmt = (x, d = 0, seen = []) => {
      if (typeof x === 'string') return d ? `'${x}'` : x;
      if (typeof x === 'bigint') return x + 'n';
      if (Object.is(x, -0)) return '-0';
      if (typeof x === 'function') return /^class\b/.test(Function.prototype.toString.call(x)) ? `[class ${x.name}]` : `[Function: ${x.name || '(anonymous)'}]`;
      if (x === null || typeof x !== 'object') return String(x);
      if (x instanceof Error) return d ? `[${x}]` : String(x);
      if (x instanceof Date) return isNaN(x) ? 'Invalid Date' : x.toISOString();
      if (x instanceof RegExp) return String(x);
      if (x instanceof Promise) return 'Promise {}';
      if (seen.includes(x)) return '[Circular]';
      const name = Object.getPrototypeOf(x)?.constructor?.name;
      if (d > 2) return Array.isArray(x) ? '[Array]' : `[${name || 'Object'}]`;
      const sub = y => fmt(y, d + 1, [...seen, x]);
      if (Array.isArray(x)) return `[${Array.from(x, sub).join(', ')}]`;
      if (x instanceof Map) return `Map(${x.size}) {${[...x].map(([k, y]) => `${sub(k)} => ${sub(y)}`).join(', ')}}`;
      if (x instanceof Set) return `Set(${x.size}) {${[...x].map(sub).join(', ')}}`;
      const body = Reflect.ownKeys(x).filter(k => Object.prototype.propertyIsEnumerable.call(x, k)).map(k => {
        const g = Object.getOwnPropertyDescriptor(x, k);
        return `${typeof k === 'symbol' ? `[${String(k)}]` : k}: ${g && g.get ? '[Getter]' : sub(x[k])}`;
      }).join(', ');
      const tag = !name ? '[Object: null prototype] ' : name === 'Object' ? '' : name + ' ';
      return tag + (body ? `{ ${body} }` : '{}');
    };
    const post = self.postMessage.bind(self);
    const say = kind => (...a) => post([kind, a.map(x => fmt(x)).join(' ')]);
    for (const k of ['log', 'info', 'debug', 'dir', 'table']) console[k] = say('log');
    for (const k of ['error', 'warn']) console[k] = say('err');
    setTimeout(() => post(['end'])); // fires once the sample's sync code and microtasks are done
    self.addEventListener('unhandledrejection', e => post(['err', 'Uncaught (in promise) ' + fmt(e.reason)]));
  };
  const AsyncFunction = (async () => {}).constructor;
  const parses = (F, s) => { try { new F(s); return true; } catch { return false; } };
  // Returns worker-ready source, or null when the sample can't run on its own in a browser.
  const runnable = src => {
    const bare = src.replace(/\/\*[^]*?\*\/|\/\/.*/g, '').replace(/"[^"\n]*"|'[^'\n]*'/g, '""');
    if (!/\bconsole\.\w+\(/.test(bare)) return null;
    if (/\b(import|export|require|document|window|process|module|exports|global|__dirname|localStorage|getComputedStyle|matchMedia|setImmediate|requestAnimationFrame|fetch)\b/.test(bare)) return null;
    if (parses(Function, src)) return src;
    return parses(AsyncFunction, src) ? `(async () => {\n${src}\n})()` : null;
  };
  const run = (code, out) => {
    out.worker?.terminate();
    out.hidden = false;
    out.innerHTML = '<div class="note" lang="es">Ejecutando…</div>';
    let lines = 0;
    const line = (cls, text) => { if (!lines) out.textContent = ''; const d = el('div', cls); d.textContent = text || ' '; out.append(d); };
    const url = URL.createObjectURL(new Blob([`(${prelude})();\n${code}`], { type: 'text/javascript' }));
    const w = out.worker = new Worker(url);
    const stop = note => { clearTimeout(limit); w.terminate(); URL.revokeObjectURL(url); if (note) line('note', note); };
    const limit = setTimeout(() => stop(lines ? '' : 'Detenido a los 8 segundos, sin salida.'), 8000);
    w.onmessage = ({ data: [kind, text] }) => {
      if (out.worker !== w) return;
      if (kind === 'end') { if (!lines) line('note', 'Sin salida: el ejemplo solo define código o espera a un temporizador.'); return; }
      line(kind, text);
      if (++lines === 300) stop('Salida cortada en 300 líneas.');
    };
    w.onerror = e => { e.preventDefault(); if (out.worker === w) { line('err', e.message); lines++; } };
  };

  const enhanceCode = root => {
    const blocks = [
      ...all('div.highlighter-rouge', root),
      ...all('pre > code[class*="language-"]', root).filter(c => !c.closest('.highlighter-rouge')).map(c => c.parentElement),
    ].filter(b => !b.closest('.box') && !b.matches('.language-mermaid') && !b.querySelector('.language-mermaid'));
    for (const b of blocks) {
      const code = b.querySelector('code');
      const lang = ((b.className + ' ' + code.className).match(/language-([\w-]+)/) || [])[1];
      const src = code.textContent.replace(/\n$/, '');
      const box = el('div', 'box', `<div class="tools" lang="es"><span>${LANGS[lang] || ''}</span><button class="copy">Copiar</button></div>`);
      b.replaceWith(box);
      box.append(b);
      const copy = box.querySelector('.copy');
      copy.onclick = async () => {
        try { await navigator.clipboard.writeText(src); copy.textContent = 'Copiado'; } catch { copy.textContent = 'No se pudo copiar'; }
        setTimeout(() => { copy.textContent = 'Copiar'; }, 1500);
      };
      const ready = /^(js|javascript)$/.test(lang) && runnable(src);
      if (ready) {
        const btn = el('button', 'run', 'Ejecutar');
        const out = el('div', 'out');
        out.hidden = true;
        out.setAttribute('aria-live', 'polite');
        btn.onclick = () => run(ready, out);
        box.querySelector('.tools').append(btn);
        box.append(out);
      }
    }
  };

  /* ---------- Mermaid diagrams ---------- */
  let mermaidLib;
  const loadMermaid = () => mermaidLib ??= import('https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs').then(m => m.default);
  const DARK = {
    bg: '#1e1a15', ink: '#e6dccb', dim: '#b0a593', edge: '#6b6052', soft: '#231f19', up: '#29241d', third: '#221e18',
    amber: '#e0a05f', amberBg: '#33271a', active: '#4a3a26', teal: '#74c0b1', tealBg: '#1b2f2a', number: '#161310',
  };
  const LIGHT = {
    bg: '#f3ecdf', ink: '#3a3127', dim: '#6b5f4f', edge: '#a3957d', soft: '#ece3d3', up: '#e8dfce', third: '#f8f3e9',
    amber: '#96591b', amberBg: '#f8e6cd', active: '#efcfa3', teal: '#1f6f62', tealBg: '#dcebe3', number: '#fbf7ef',
  };
  const diagramConfig = () => {
    const light = root.dataset.theme === 'light', c = light ? LIGHT : DARK;
    return {
      startOnLoad: false, theme: 'base', fontFamily: 'IBM Plex Sans, sans-serif',
      themeVariables: {
        darkMode: !light, background: c.bg, fontSize: '15px',
        primaryColor: c.amberBg, primaryBorderColor: c.amber, primaryTextColor: c.ink,
        secondaryColor: c.tealBg, secondaryBorderColor: c.teal, secondaryTextColor: c.ink,
        tertiaryColor: c.third, tertiaryBorderColor: c.edge, tertiaryTextColor: c.ink,
        lineColor: c.dim, textColor: c.ink, edgeLabelBackground: c.up,
        clusterBkg: c.soft, clusterBorder: c.edge, titleColor: c.ink,
        noteBkgColor: c.tealBg, noteBorderColor: c.teal, noteTextColor: c.ink,
        actorBkg: c.amberBg, actorBorder: c.amber, actorTextColor: c.ink, actorLineColor: c.edge,
        signalColor: c.dim, signalTextColor: c.ink, labelBoxBkgColor: c.up, labelBoxBorderColor: c.edge,
        labelTextColor: c.ink, loopTextColor: c.ink, activationBkgColor: c.active, activationBorderColor: c.amber,
        sequenceNumberColor: c.number,
        attributeBackgroundColorOdd: c.soft, attributeBackgroundColorEven: c.up, rowOdd: c.soft, rowEven: c.up,
      },
    };
  };
  const diagrams = []; // every diagram on the page, redrawn when the theme changes
  let diagramId = 0;
  const enhanceDiagrams = async root => {
    const found = all('.language-mermaid', root).filter(e => !e.parentElement.closest('.language-mermaid'));
    if (!found.length) return;
    const boxes = found.map(e => {
      const src = e.textContent.trim();
      const box = el('div', 'box', '<div class="tools" lang="es"><span>Diagrama</span><button>Ampliar</button></div><div class="dia"></div>');
      (e.tagName === 'CODE' ? e.parentElement : e).replaceWith(box);
      box.querySelector('button').onclick = () => openZoom(box.querySelector('svg'));
      return { src, box, dia: box.querySelector('.dia') };
    });
    diagrams.push(...boxes);
    await drawDiagrams(boxes);
  };
  const drawDiagrams = async boxes => {
    if (!boxes.length) return;
    const fallback = b => {
      if (diagrams.includes(b)) diagrams.splice(diagrams.indexOf(b), 1);
      b.dia.replaceWith(Object.assign(el('pre'), { textContent: b.src }));
      b.box.querySelector('button')?.remove();
    };
    let m;
    try { m = await loadMermaid(); await document.fonts?.ready; } catch { [...boxes].forEach(fallback); return; }
    for (const b of [...boxes]) {
      const theme = root.dataset.theme, id = `diagram-${++diagramId}`;
      if (b.theme === theme) continue;
      try {
        m.initialize(diagramConfig());
        const { svg } = await m.render(id, b.src);
        if (root.dataset.theme === theme) { b.dia.innerHTML = svg; b.theme = theme; } // else a newer pass redraws it
      } catch (e) { console.error('Mermaid', e); $('d' + id)?.remove(); if (diagrams.includes(b)) fallback(b); }
    }
  };

  let view = { z: 1, x: 0, y: 0 };
  const openZoom = svg => {
    if (!svg) return;
    let d = $('zoom');
    if (!d) {
      d = el('dialog', '', '<div class="tools"><span>Diagrama</span><button class="sq" aria-label="Alejar">−</button><button class="sq" aria-label="Acercar">+</button><button>Cerrar</button></div><div id="stage"></div>');
      d.id = 'zoom';
      d.lang = 'es';
      document.body.append(d);
      const stage = $('stage'), move = () => { stage.firstElementChild.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.z})`; };
      const zoom = f => { view.z = Math.min(8, Math.max(0.5, view.z * f)); move(); };
      const [out, inn, close] = all('button', d);
      out.onclick = () => zoom(1 / 1.3);
      inn.onclick = () => zoom(1.3);
      close.onclick = () => d.close();
      stage.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.004)); }, { passive: false });
      let drag = null;
      stage.onpointerdown = e => { drag = [e.clientX - view.x, e.clientY - view.y]; stage.setPointerCapture(e.pointerId); };
      stage.onpointermove = e => { if (drag) { view.x = e.clientX - drag[0]; view.y = e.clientY - drag[1]; move(); } };
      stage.onpointerup = stage.onpointercancel = () => { drag = null; };
      closeOutside(d);
    }
    view = { z: 1, x: 0, y: 0 };
    $('stage').replaceChildren(svg.cloneNode(true));
    d.showModal();
  };
  const closeOutside = d => d.addEventListener('click', e => { if (e.target === d) d.close(); });

  /* ---------- Review cards: collapsibles that hold answers ---------- */
  const isAnswer = s => /answer|solution|explanation|discussion|review comments/i.test(s) && !/\bhint/i.test(s);
  const cardsIn = root => all('details', root).filter(d => !d.parentElement.closest('details') && isAnswer(d.querySelector('summary')?.textContent || ''));
  // Inside a list item, the question is that item. Otherwise it is whatever sits between
  // the previous heading (or collapsible) and the answer.
  const questionOf = d => {
    const li = d.parentElement.closest('li');
    if (li) {
      const q = el('div');
      q.append(...[...li.cloneNode(true).childNodes].filter(n => n.nodeName !== 'DETAILS'));
      return { nodes: [q], start: li, section: q.textContent.trim().replace(/\s+/g, ' ').slice(0, 180) };
    }
    const nodes = [];
    let e = d.previousElementSibling;
    while (e && !/^(H[1-6]|HR|DETAILS)$/.test(e.tagName)) { nodes.unshift(e); e = e.previousElementSibling; }
    while (e && !/^H[1-6]$/.test(e.tagName)) e = e.previousElementSibling;
    return { nodes, start: nodes[0] || d, section: e ? e.textContent.trim() : '' };
  };
  let marks = store.get('marks', {});
  const setMark = (key, val) => {
    marks = store.get('marks', {});
    if (val) marks[key] = val; else delete marks[key];
    store.set('marks', marks);
  };
  const enhanceCards = () => cardsIn(article).forEach((d, i) => {
    const key = `${path}#${i}`;
    d.id ||= `repaso-${i}`;
    const { section } = questionOf(d);
    const bar = el('div', 'marks', '<button class="y">Lo sabía</button><button class="n">A repasar</button>');
    bar.lang = 'es';
    const paint = () => all('button', bar).forEach(b => {
      const on = marks[key]?.v === b.classList[0];
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
    });
    all('button', bar).forEach(b => b.onclick = () => {
      const val = b.classList[0];
      setMark(key, marks[key]?.v === val ? null : { v: val, s: section, t: title });
      paint();
    });
    d.append(bar);
    paint();
  });

  const paintReview = () => {
    const pending = Object.entries(marks).filter(([, m]) => m.v === 'n');
    $('review').innerHTML = pending.length ? `<h2>A repasar (${pending.length})</h2>` : '';
    for (const [key, m] of pending) {
      const [p, i] = key.split('#');
      const d = el('details', '', `<summary><span lang="en">${esc(m.s || m.t)}</span><small lang="en">${esc(nameOf(trackOf(p)))} · ${esc(m.t)}</small></summary><div class="q" lang="en"></div><div class="marks"><button>Ya lo sé</button><a href="${urlOf(p)}#repaso-${esc(i)}">Ir a la lección</a></div>`);
      d.querySelector('button').onclick = () => { setMark(key, { ...m, v: 'y' }); paintReview(); };
      d.addEventListener('toggle', async () => {
        const q = d.querySelector(':scope > .q');
        if (!d.open || q.dataset.loaded) return;
        q.dataset.loaded = 1;
        q.textContent = 'Cargando…';
        try {
          const res = await fetch(urlOf(p));
          if (!res.ok) throw new Error(res.status);
          const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
          const card = cardsIn(doc.querySelector('article'))[+i];
          const { nodes } = questionOf(card);
          all('a[href]', doc).forEach(a => a.setAttribute('href', new URL(a.getAttribute('href'), new URL(urlOf(p), location.href)).href));
          q.replaceChildren(...nodes, card);
          enhanceCode(q);
          enhanceDiagrams(q);
        } catch { delete q.dataset.loaded; q.textContent = 'No se pudo cargar la pregunta. Ábrela desde la lección.'; }
      });
      $('review').append(d);
    }
  };

  /* ---------- Hub ---------- */
  if (!track) {
    const last = store.get('last', null);
    if (last && $('resume')) $('resume').innerHTML = `<a href="${urlOf(last.p)}${last.id ? '#' + encodeURIComponent(last.id) : ''}"><span>Continuar donde lo dejaste<b lang="en">${esc(last.t)}</b><span lang="en">${esc(nameOf(trackOf(last.p)))}${last.s ? ' · ' + esc(last.s) : ''}</span></span><span aria-hidden="true">→</span></a>`;
    if ($('review')) paintReview();
    ready.then(({ of }) => all('.lang-card[href]').forEach(card => {
      const pr = progress(of(card.getAttribute('href').replace(/\/$/, '')));
      if (!pr.total) return;
      card.insertAdjacentHTML('beforeend', `${meter(pr, getComputedStyle(card.querySelector('.lang-badge')).backgroundColor)}<span class="count" lang="es">${pr.n} de ${pr.total}</span>`);
    }));
    addEventListener('pageshow', e => { if (e.persisted) location.reload(); }); // progress may have changed
  }

  /* ---------- Search ---------- */
  let hits = [], sel = 0, items;
  const palette = () => {
    if ($('pal')) return $('pal');
    const d = el('dialog', '', '<input id="q" placeholder="Buscar lecciones y secciones" aria-label="Buscar" autocomplete="off" spellcheck="false"><div id="res"></div>');
    d.id = 'pal';
    d.lang = 'es';
    document.body.append(d);
    closeOutside(d);
    $('q').oninput = search;
    $('q').onkeydown = e => {
      if (e.key === 'Enter') { all('#res a')[sel]?.click(); }
      else if (/^Arrow(Up|Down)$/.test(e.key) && hits.length) {
        e.preventDefault();
        sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length;
        all('#res a').forEach((a, i) => { a.classList.toggle('on', i === sel); if (i === sel) a.scrollIntoView({ block: 'nearest' }); });
      }
    };
    $('res').onclick = e => { if (e.target.closest('a') && !e.metaKey && !e.ctrlKey) d.close(); };
    return d;
  };
  const search = () => {
    if (!items) return;
    const q = norm($('q').value).trim(), terms = q.split(/\s+/);
    hits = [];
    for (const it of items) {
      if (!terms.every(t => it.k.includes(t))) continue;
      // Titles before sections, exact phrases first, current track first
      const score = (it.sec ? 0 : 4) + (it.main.startsWith(q) ? 3 : it.main.includes(q) ? 2 : 0) + (it.tr === track ? 1.5 : 0);
      if (q || (!it.sec && it.tr === (track || it.tr))) hits.push([score, it]);
    }
    hits = hits.sort((a, b) => b[0] - a[0]).slice(0, 40).map(h => h[1]);
    sel = 0;
    $('res').innerHTML = hits.map((h, i) => `<a href="${esc(h.url)}" class="${i ? '' : 'on'}"><span lang="en">${esc(h.label)}</span><small lang="en">${esc(h.sub)}</small></a>`).join('') || '<p>Sin resultados. Busca por título o sección, por ejemplo “event loop”.</p>';
  };
  const openSearch = async () => {
    const d = palette();
    if (document.querySelector('dialog[open]')) return;
    $('q').value = '';
    d.showModal();
    try {
      const { pages } = await ready;
      items ??= pages.flatMap(x => {
        const tr = trackOf(x.p), n = numOf(x.p), t = shortTitle(x.t), where = `${nameOf(tr)}${n && n !== '00' ? ' ' + n : ''}`;
        const make = (label, sub, url, sec) => ({ label, sub, url, sec, tr, main: norm(label), k: norm(`${label} ${sub}`) });
        return [make(t, where, urlOf(x.p), false), ...x.h.map(h => make(plain(h), `${where} · ${t}`, `${urlOf(x.p)}#s=${encodeURIComponent(squash(h))}`, true))];
      });
      search();
    } catch { $('res').innerHTML = '<p>No se pudo cargar el índice. Recarga la página.</p>'; }
  };
  $('find').onclick = openSearch;
  if (!/Mac|iP(hone|ad)/.test(navigator.platform)) document.querySelector('#find kbd').textContent = 'Ctrl K';
  addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); } });

  /* ---------- Link previews ---------- */
  let pop = null, popTimer;
  if (matchMedia('(hover: hover)').matches) {
    pop = el('div');
    pop.id = 'pop';
    pop.hidden = true;
    document.body.append(pop);
    const hide = () => { clearTimeout(popTimer); pop.hidden = true; };
    article.addEventListener('mouseover', e => {
      const a = e.target.closest('a[href]:not(.lang-card)');
      const p = a && pathOfLink(a);
      if (!p || p === path) return;
      clearTimeout(popTimer);
      popTimer = setTimeout(async () => {
        const x = (await ready).by.get(p);
        if (!x || !a.matches(':hover')) return;
        pop.innerHTML = `<b>${esc(shortTitle(x.t))}</b>${esc(nameOf(trackOf(p)))} ${esc(numOf(p).replace(/^00$/, ''))}${x.h.length ? `<ul>${x.h.slice(0, 5).map(h => `<li>${esc(plain(h))}</li>`).join('')}</ul>` : ''}`;
        pop.hidden = false;
        const r = a.getBoundingClientRect();
        const below = r.bottom + pop.offsetHeight + 16 < innerHeight;
        pop.style.left = Math.max(12, Math.min(r.left, innerWidth - pop.offsetWidth - 12)) + 'px';
        pop.style.top = (below ? r.bottom + 8 : r.top - pop.offsetHeight - 8) + scrollY + 'px';
      }, 250);
    });
    article.addEventListener('mouseout', e => { if (e.target.closest('a[href]')) hide(); });
  }

  /* ---------- Arriving from search (#s=…) or from the review list (#repaso-N) ---------- */
  const jump = e => e?.scrollIntoView({ behavior: 'instant' });
  const land = () => {
    const h = location.hash;
    if (h.startsWith('#s=')) {
      const want = decodeURIComponent(h.slice(3));
      const target = heads.find(x => squash(x.textContent) === want);
      if (target) { history.replaceState(null, '', '#' + encodeURIComponent(target.id)); jump(target); }
    } else if (h.startsWith('#repaso-')) {
      const d = $(h.slice(1));
      if (d) { d.open = true; jump(questionOf(d).start); }
    }
  };

  enhanceCode(article);
  if (track) enhanceCards();
  // Diagrams and web fonts change the page height, so land again after them, unless the reader has moved
  let moved = false;
  for (const ev of ['wheel', 'touchmove', 'keydown', 'pointerdown']) addEventListener(ev, () => { moved = true; }, { once: true, passive: true });
  const arrive = location.hash;
  land();
  const loaded = new Promise(r => document.readyState === 'complete' ? r() : addEventListener('load', r)).then(() => document.fonts?.ready);
  Promise.all([enhanceDiagrams(article), loaded]).then(() => {
    if (!arrive || moved) return;
    if (arrive.startsWith('#repaso-')) land();
    else jump($(decodeURIComponent(location.hash.slice(1))));
  });
  addEventListener('hashchange', land);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}
