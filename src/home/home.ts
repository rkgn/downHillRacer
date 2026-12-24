type HomeTab = 'boards' | 'daily' | 'shop';

type HomeLevel = {
  id: number;
  x: number;
  y: number;
  stars: number;
  maxStars: number;
  status: 'completed' | 'current' | 'locked';
  isBoss?: boolean;
};

export type HomeState = {
  totalStars: number;
  coins: number;
  currentLevel: number;
  selectedLevel: number;
  gateRequiredStars: number;
  activeTab: HomeTab;
  levels: HomeLevel[];
};

export type HomeScreen = {
  setState: (state: HomeState) => void;
  onPlay?: (levelId: number) => void;
  onSelectLevel?: (levelId: number, level: HomeLevel) => void;
  onTabChange?: (tab: HomeTab) => void;
};


/**
 * Downhill Legends — Home Screen (Level Map)
 * Renders the home map and forwards user interactions.
 */
const DEFAULT_HOME_STATE: HomeState = {
  totalStars: 27,
  coins: 1245,
  currentLevel: 9,
  selectedLevel: 9,
  gateRequiredStars: 30,
  activeTab: 'boards',
  levels: [
    { id: 1, x: 29.2, y: 72.6, stars: 3, maxStars: 3, status: 'completed' },
    { id: 2, x: 47.1, y: 68.3, stars: 3, maxStars: 3, status: 'completed' },
    { id: 3, x: 66.3, y: 63.9, stars: 3, maxStars: 3, status: 'completed' },
    { id: 4, x: 61.8, y: 56.8, stars: 3, maxStars: 3, status: 'completed' },
    { id: 5, x: 43.9, y: 52.0, stars: 3, maxStars: 3, status: 'completed' },
    { id: 6, x: 52.7, y: 45.5, stars: 2, maxStars: 3, status: 'completed' },
    { id: 7, x: 63.8, y: 38.4, stars: 2, maxStars: 3, status: 'completed' },
    { id: 8, x: 35.0, y: 27.6, stars: 1, maxStars: 3, status: 'completed' },
    { id: 9, x: 51.2, y: 33.4, stars: 0, maxStars: 3, status: 'current' },
    { id: 10, x: 71.5, y: 11.2, stars: 0, maxStars: 3, status: 'locked', isBoss: true }
  ]
};

function requireElement(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing home element #${id}`);
  return element;
}

export function initHome(): HomeScreen {
  const state = structuredClone(DEFAULT_HOME_STATE);

  function starSvg(earned: boolean, isMid: boolean) {
    const cls = 'level-star' + (isMid ? ' level-star--mid' : '');
    const fill = earned ? 'url(#starGoldGrad)' : 'url(#starGrayGrad)';
    const stroke = earned ? '#6b3800' : '#3a3f46';
    const shine = earned ? 'rgba(255,255,255,0.72)' : 'rgba(255,255,255,0.35)';
    return `
      <svg class="${cls}" viewBox="0 0 36 36" aria-hidden="true">
        <path d="M18 3.2l4.3 8.8 9.7 1.4-7 6.8 1.7 9.6L18 25.2l-8.7 4.6 1.7-9.6-7-6.8 9.7-1.4z"
              fill="${fill}" stroke="${stroke}" stroke-width="2.6" stroke-linejoin="round"/>
        <path d="M18 6.4l2.9 5.9 5.8.9-3.6 3.5c-2.8-1.4-7.1-2-10.6-1.2l2.6-3.2z"
              fill="${shine}"/>
      </svg>`;
  }

  let toastTimer: number | undefined;
  function showToast(msg: string) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => el.classList.remove('is-visible'), 1700);
  }

  function renderHud() {
    requireElement('hud-stars').textContent = state.totalStars.toLocaleString('en-US');
    requireElement('hud-coins').textContent = state.coins.toLocaleString('en-US');
    requireElement('gate-label').textContent = `${state.gateRequiredStars} stars needed`;
  }

  function renderNodes() {
    const container = requireElement('nodes-container');
    container.innerHTML = '';

    for (const lvl of state.levels) {
      if (lvl.isBoss) {
        requireElement('boss-num').textContent = String(lvl.id);
        continue;
      }

      if (lvl.id === state.currentLevel) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'current-node';
        btn.dataset.level = String(lvl.id);
        btn.style.left = lvl.x + '%';
        btn.style.top = lvl.y + '%';
        btn.setAttribute('aria-label', `Current Level ${lvl.id}`);
        btn.innerHTML = `
          <div class="portal-aura"></div>
          <div class="portal-ring"></div>
          <div class="portal-rays"></div>
          <div class="hero-sprite-wrap">
            <img class="hero-sprite" src="./home/assets/hero-rider.png" alt="Hero Rider" />
          </div>
          <span class="current-node__num">${lvl.id}</span>
        `;
        btn.addEventListener('click', () => selectLevel(lvl));
        container.appendChild(btn);
        continue;
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'level-node' + (state.selectedLevel === lvl.id ? ' is-selected' : '');
      btn.dataset.level = String(lvl.id);
      btn.style.left = lvl.x + '%';
      btn.style.top = lvl.y + '%';
      btn.setAttribute('aria-label', `Level ${lvl.id}, ${lvl.stars} of ${lvl.maxStars} stars`);
      btn.innerHTML = `
        <div class="level-disc">
          <div class="level-disc__face">
            <span class="level-disc__num">${lvl.id}</span>
          </div>
        </div>
        <div class="level-stars">
          ${starSvg(lvl.stars >= 1, false)}
          ${starSvg(lvl.stars >= 2, true)}
          ${starSvg(lvl.stars >= 3, false)}
        </div>
      `;
      btn.addEventListener('click', () => selectLevel(lvl));
      container.appendChild(btn);
    }
  }

  function renderTabs() {
    document.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.tab === state.activeTab);
    });
  }

  function selectLevel(lvl: HomeLevel) {
    const levelId = lvl.id;
    state.selectedLevel = levelId;
    renderNodes();
    console.log('[DownhillHome] selectLevel', levelId, lvl);
    showToast(levelId === state.currentLevel ? `Level ${levelId} — Ready to race!` : `Selected Level ${levelId} (${lvl.stars}/3 stars)`);
    home.onSelectLevel?.(levelId, lvl);
  }

  function setupInteractions() {
    requireElement('play-btn').addEventListener('click', () => {
      console.log('[DownhillHome] PLAY level', state.selectedLevel);
      showToast(`Starting Level ${state.selectedLevel}...`);
      home.onPlay?.(state.selectedLevel);
    });

    requireElement('boss-node').addEventListener('click', () => {
      const needed = Math.max(0, state.gateRequiredStars - state.totalStars);
      showToast(needed > 0 ? `Boss Level 10 locked — need ${needed} more stars` : 'Boss Level 10 unlocked!');
    });

    requireElement('locked-gate').addEventListener('click', () => {
      const needed = Math.max(0, state.gateRequiredStars - state.totalStars);
      showToast(needed > 0 ? `Collect ${needed} more stars to open the gate!` : 'Gate unlocked!');
    });

    requireElement('hud-stars-btn').addEventListener('click', () => showToast(`Stars: ${state.totalStars} / ${state.gateRequiredStars} for Boss Gate`));
    requireElement('hud-coins-btn').addEventListener('click', () => showToast(`Coins: ${state.coins.toLocaleString('en-US')}`));
    requireElement('hud-settings-btn').addEventListener('click', () => showToast('Settings'));

    document.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        if (tab !== 'boards' && tab !== 'daily' && tab !== 'shop') return;
        state.activeTab = tab;
        renderTabs();
        console.log('[DownhillHome] tab', state.activeTab);
        home.onTabChange?.(state.activeTab);
      });
    });
  }

  /* Subtle alpine falling snow particles */
  function startSnow() {
    const element = document.getElementById('snow-canvas');
    if (!(element instanceof HTMLCanvasElement)) throw new Error('Missing home snow canvas');
    const canvas: HTMLCanvasElement = element;
    const context = canvas.getContext('2d');
    if (!context) return;
    const ctx: CanvasRenderingContext2D = context;
    let w = 0, h = 0;

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = rect.width;
      h = rect.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener('resize', resize);

    const flakes = Array.from({ length: 26 }, (_, i) => ({
      x: ((i * 73.7) % 100) / 100,
      y: ((i * 41.3) % 100) / 100,
      r: 1.1 + (i % 4) * 0.55,
      vy: 0.025 + (i % 5) * 0.009,
      vx: 0.008 + (i % 3) * 0.005,
      phase: i * 1.1,
      alpha: 0.25 + (i % 4) * 0.14
    }));

    let last = performance.now();
    function frame(now: number) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += f.vy * dt;
        f.x += (f.vx + Math.sin(now * 0.0012 + f.phase) * 0.008) * dt;
        if (f.y > 0.72) { f.y = -0.02; f.x = (f.x + 0.37) % 1; }
        if (f.x > 1.02) f.x = -0.02;
        if (f.x < -0.02) f.x = 1.02;
        // Fade flakes gently before lower lush grass area
        const fade = f.y > 0.52 ? Math.max(0, 1 - (f.y - 0.52) / 0.20) : 1;
        ctx.beginPath();
        ctx.arc(f.x * w, f.y * h, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${(f.alpha * fade).toFixed(3)})`;
        ctx.fill();
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  const home: HomeScreen = {
    setState(next) {
      Object.assign(state, next);
      renderHud();
      renderNodes();
      renderTabs();
    }
  };

  renderHud();
  renderNodes();
  renderTabs();
  setupInteractions();
  startSnow();
  return home;
}
