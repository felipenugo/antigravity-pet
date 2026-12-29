(() => {
  const { CONCEPTS, POSES, getSprite, exportSpriteSheetDataUrl, ConceptAnimator } = window.DESIGN_STUDIO;

  let activeConcept = 'gravita'; // gravita | geminyx | aero | compare
  let activeState = 'idle';
  let activeScale = 192;
  let activeMotion = 'calm';
  let showcaseTimer = null;

  const el = {
    conceptTabs: document.getElementById('concept-tabs'),
    backdropTabs: document.getElementById('backdrop-tabs'),
    stage: document.getElementById('stage'),
    singleView: document.getElementById('single-view'),
    compareView: document.getElementById('compare-view'),
    heroWrap: document.getElementById('hero-wrap'),
    heroCanvas: document.getElementById('hero-canvas'),
    tagline: document.getElementById('concept-tagline'),
    name: document.getElementById('concept-name'),
    desc: document.getElementById('concept-desc'),
    swatches: document.getElementById('swatches'),
    stateButtons: document.getElementById('state-buttons'),
    scaleButtons: document.getElementById('scale-buttons'),
    motionButtons: document.getElementById('motion-buttons'),
    poseStrip: document.getElementById('pose-strip'),
    btnPat: document.getElementById('btn-pat'),
    btnAuto: document.getElementById('btn-auto'),
    btnExport: document.getElementById('btn-export'),
  };

  const heroAnimator = new ConceptAnimator(el.heroCanvas, activeConcept, activeScale);
  const compareAnimators = [];

  function renderConceptTabs() {
    el.conceptTabs.innerHTML = '';
    const items = [...CONCEPTS.map((c) => ({ id: c.id, label: c.name })), { id: 'compare', label: 'Comparar los 3' }];
    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = item.label;
      btn.className = item.id === activeConcept ? 'active' : '';
      btn.addEventListener('click', () => selectConcept(item.id));
      el.conceptTabs.appendChild(btn);
    }
  }

  function clearCompareAnimators() {
    while (compareAnimators.length) {
      compareAnimators.pop().destroy();
    }
  }

  function renderCompareView() {
    clearCompareAnimators();
    el.compareView.innerHTML = '';
    const size = Math.min(168, activeScale);
    for (const c of CONCEPTS) {
      const card = document.createElement('div');
      card.className = 'compare-card';
      const canvas = document.createElement('canvas');
      const title = document.createElement('strong');
      title.textContent = c.name;
      const sub = document.createElement('span');
      sub.textContent = c.tagline;
      card.append(canvas, title, sub);
      card.addEventListener('click', () => selectConcept(c.id));
      el.compareView.appendChild(card);

      const anim = new ConceptAnimator(canvas, c.id, size);
      anim.setStatus(activeState);
      anim.setMotion(activeMotion);
      compareAnimators.push(anim);
    }
  }

  function renderPoseStrip() {
    const id = activeConcept === 'compare' ? 'gravita' : activeConcept;
    el.poseStrip.innerHTML = '';
    for (const p of POSES) {
      const tile = document.createElement('div');
      tile.className = 'pose-tile';
      const c = document.createElement('canvas');
      c.width = 48;
      c.height = 48;
      const ctx = c.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(getSprite(id, p.id), 0, 0);
      const label = document.createElement('span');
      label.textContent = p.label;
      tile.append(c, label);
      tile.addEventListener('click', () => {
        const mapped =
          p.id === 'idleBreathe' || p.id === 'blink'
            ? 'idle'
            : p.id === 'sleep'
              ? 'sleeping'
              : p.id === 'work1' || p.id === 'work2'
                ? 'working'
                : p.id === 'approval1' || p.id === 'approval2'
                  ? 'approval'
                  : p.id;
        setState(mapped);
      });
      el.poseStrip.appendChild(tile);
    }
  }

  function selectConcept(id) {
    activeConcept = id;
    renderConceptTabs();

    if (id === 'compare') {
      el.singleView.classList.add('hidden');
      el.compareView.classList.remove('hidden');
      renderCompareView();
      renderPoseStrip();
      return;
    }

    clearCompareAnimators();
    el.compareView.classList.add('hidden');
    el.singleView.classList.remove('hidden');

    const meta = CONCEPTS.find((c) => c.id === id) || CONCEPTS[0];
    el.tagline.textContent = meta.tagline;
    el.name.textContent = meta.name;
    el.desc.textContent = meta.description;
    el.swatches.innerHTML = meta.swatches
      .map((s) => `<span class="swatch"><i style="background:${s.hex}"></i>${s.name}</span>`)
      .join('');

    heroAnimator.setConcept(meta.id);
    heroAnimator.setStatus(activeState);
    heroAnimator.setMotion(activeMotion);
    heroAnimator.resize(activeScale);
    renderPoseStrip();
  }

  function setState(state) {
    activeState = state;
    el.stateButtons.querySelectorAll('button[data-state]').forEach((b) => {
      b.classList.toggle('active', b.dataset.state === state);
    });
    heroAnimator.setStatus(state);
    for (const a of compareAnimators) a.setStatus(state);
  }

  function stopShowcase() {
    if (showcaseTimer) {
      clearInterval(showcaseTimer);
      showcaseTimer = null;
    }
    el.btnAuto.classList.remove('active');
    el.btnAuto.textContent = 'Auto Showcase';
  }

  // Wire buttons
  el.backdropTabs.querySelectorAll('button[data-bg]').forEach((b) => {
    b.addEventListener('click', () => {
      el.backdropTabs.querySelectorAll('button').forEach((x) => {
        x.classList.remove('active');
      });
      b.classList.add('active');
      el.stage.className = `stage bg-${b.dataset.bg}`;
    });
  });

  el.stateButtons.querySelectorAll('button[data-state]').forEach((b) => {
    b.addEventListener('click', () => {
      stopShowcase();
      setState(b.dataset.state);
    });
  });

  el.scaleButtons.querySelectorAll('button[data-scale]').forEach((b) => {
    b.addEventListener('click', () => {
      el.scaleButtons.querySelectorAll('button').forEach((x) => {
        x.classList.remove('active');
      });
      b.classList.add('active');
      activeScale = Number(b.dataset.scale);
      heroAnimator.resize(activeScale);
      if (activeConcept === 'compare') renderCompareView();
    });
  });

  el.motionButtons.querySelectorAll('button[data-motion]').forEach((b) => {
    b.addEventListener('click', () => {
      el.motionButtons.querySelectorAll('button').forEach((x) => {
        x.classList.remove('active');
      });
      b.classList.add('active');
      activeMotion = b.dataset.motion;
      heroAnimator.setMotion(activeMotion);
      for (const a of compareAnimators) a.setMotion(activeMotion);
    });
  });

  el.heroWrap.addEventListener('click', () => heroAnimator.pat());
  el.btnPat.addEventListener('click', () => {
    heroAnimator.pat();
    for (const a of compareAnimators) a.pat();
  });

  el.btnAuto.addEventListener('click', () => {
    if (showcaseTimer) {
      stopShowcase();
      return;
    }
    const seq = ['idle', 'thinking', 'working', 'approval', 'done', 'sleeping', 'error'];
    let idx = 0;
    setState(seq[idx]);
    el.btnAuto.classList.add('active');
    el.btnAuto.textContent = 'Stop Showcase';
    showcaseTimer = setInterval(() => {
      idx = (idx + 1) % seq.length;
      setState(seq[idx]);
    }, 2200);
  });

  el.btnExport.addEventListener('click', () => {
    const id = activeConcept === 'compare' ? 'gravita' : activeConcept;
    const url = exportSpriteSheetDataUrl(id);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${id}-48x48-sheet.png`;
    a.click();
  });

  // Allow URL query `?concept=compare&bg=codex&state=idle` for quick screenshots/bookmarks
  const qp = new URLSearchParams(window.location.search);
  if (qp.get('bg')) {
    const bgBtn = el.backdropTabs.querySelector(`button[data-bg="${qp.get('bg')}"]`);
    if (bgBtn) bgBtn.click();
  }
  if (qp.get('scale')) {
    const scBtn = el.scaleButtons.querySelector(`button[data-scale="${qp.get('scale')}"]`);
    if (scBtn) scBtn.click();
  }
  if (qp.get('state')) {
    activeState = qp.get('state');
  }
  selectConcept(qp.get('concept') || 'compare');
  setState(activeState);
})();
