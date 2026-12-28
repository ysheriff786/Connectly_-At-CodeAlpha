/* Connectly app */
(function () {
  const API = window.ConnectlyAPI;
  let page = window.ConnectlyPage || {};
  let currentUser = null;
  let modalReturnFocus = null;

  // ---------- utils ----------
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function fmtTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    const now = new Date();
    const diff = (now - d) / 1000;
    if (diff < 60) return 'Just now';
    if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
    if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
    if (diff < 604800) return Math.floor(diff / 86400) + 'd ago';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined });
  }
  function toast(msg, type) {
    const region = document.getElementById('toastRegion');
    if (!region) return;
    const el = document.createElement('div');
    el.className = 'toast ' + (type || '');
    el.textContent = msg;
    region.appendChild(el);
    setTimeout(() => { el.remove(); }, 3200);
  }
  function setBtnLoading(btn, loading, label) {
    if (!btn) return;
    if (loading) {
      btn.dataset.label = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner" aria-hidden="true"></span><span>' + esc(label || 'Loading...') + '</span>';
    } else {
      btn.disabled = false;
      btn.innerHTML = btn.dataset.label || label || 'Submit';
    }
  }
  function avatarHTML(user, sizeClass) {
    const url = user && user.avatar_url ? user.avatar_url : '/static/images/default-avatar.svg';
    const name = (user && user.username) ? user.username : '?';
    const initial = esc(name.charAt(0).toUpperCase());
    return '<div class="avatar ' + (sizeClass || '') + '"><img src="' + esc(url) + '" alt="' + esc(name) + ' avatar" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'flex\'"><span class="avatar-fallback" style="display:none">' + initial + '</span></div>';
  }
  function avatarImg(url, name, cls) {
    const safeUrl = url || '/static/images/default-avatar.svg';
    const initial = esc((name || '?').charAt(0).toUpperCase());
    return '<img class="' + (cls || 'comment-avatar') + '" src="' + esc(safeUrl) + '" alt="' + esc(name || 'User') + ' avatar" onerror="this.style.display=\'none\';this.insertAdjacentHTML(\'afterend\',\'<div class=\\\'avatar avatar-sm\\\' style=\\\'display:flex\\\'><span class=\\\'avatar-fallback\\\'>' + initial + '</span></div>\')">';
  }

  // ---------- auth / header ----------
  async function loadMe() {
    try {
      const data = await API.get('/api/me/');
      currentUser = data.authenticated ? data.user : null;
    } catch (e) {
      currentUser = null;
    }
    renderHeader();
    return currentUser;
  }

  // ---------- theme ----------
  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }
  function updateThemeUI() {
    const theme = currentTheme();
    document.querySelectorAll('[data-set-theme]').forEach(b => {
      const on = b.dataset.setTheme === theme;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const toggle = document.getElementById('themeToggleBtn');
    if (toggle) toggle.textContent = theme === 'dark' ? 'Light mode' : 'Dark mode';
    document.querySelectorAll('[data-theme-toggle]').forEach(b => {
      b.setAttribute('aria-label', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
      b.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
    });
  }
  function applyTheme(theme, persist) {
    if (theme === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
    else document.documentElement.removeAttribute('data-theme');
    if (persist !== false) {
      try { localStorage.setItem('connectly-theme', theme); } catch (e) { /* storage unavailable */ }
    }
    updateThemeUI();
  }
  function toggleTheme() {
    applyTheme(currentTheme() === 'dark' ? 'light' : 'dark');
  }

  function renderHeader() {
    const area = document.getElementById('headerAuthArea');
    const profileLink = document.getElementById('navProfileLink');
    const selfProfile = page.type === 'profile' && currentUser && page.profileUsername && currentUser.username.toLowerCase() === page.profileUsername.toLowerCase();
    if (profileLink) {
      profileLink.href = currentUser ? '/u/' + encodeURIComponent(currentUser.username) + '/' : '/login/';
    }
    document.querySelectorAll('[data-profile-link]').forEach(a => {
      a.href = currentUser ? '/u/' + encodeURIComponent(currentUser.username) + '/' : '/login/';
    });
    document.querySelectorAll('.nav-link[data-nav]').forEach(a => {
      const nav = a.dataset.nav;
      const active = (nav === 'home' && page.type === 'feed') ||
                     (nav === 'discover' && page.type === 'discover') ||
                     (nav === 'reels' && page.type === 'reels') ||
                     (nav === 'messages' && page.type === 'messages') ||
                     (nav === 'notifications' && page.type === 'notifications') ||
                     (nav === 'saved' && page.type === 'saved') ||
                     (nav === 'settings' && page.type === 'settings') ||
                     (nav === 'profile' && !!selfProfile);
      a.classList.toggle('is-active', !!active);
    });

    // Sync topbar avatar + sidebar profile
    const avatarUrl = (currentUser && currentUser.avatar_url) ? currentUser.avatar_url : '/static/images/default-avatar.svg';
    const topbarAvatar = document.getElementById('topbarAvatar');
    if (topbarAvatar) topbarAvatar.innerHTML = '<img src="' + esc(avatarUrl) + '" alt="' + esc((currentUser && currentUser.username) || 'Profile') + '">';
    const sidebarAvatar = document.getElementById('sidebarAvatar');
    if (sidebarAvatar) sidebarAvatar.innerHTML = '<img src="' + esc(avatarUrl) + '" alt="">';
    const quickAvatar = document.getElementById('quickComposerAvatar');
    if (quickAvatar) quickAvatar.innerHTML = '<img src="' + esc(avatarUrl) + '" alt="">';
    const sidebarName = document.getElementById('sidebarProfileName');
    if (sidebarName) sidebarName.textContent = currentUser ? currentUser.username : 'Welcome';
    const sidebarHandle = document.getElementById('sidebarProfileHandle');
    if (sidebarHandle) sidebarHandle.textContent = currentUser ? ('@' + currentUser.username) : '@connectly';
    const sidebarEdit = document.getElementById('sidebarEditProfileBtn');
    if (sidebarEdit) {
      sidebarEdit.href = currentUser ? '/u/' + encodeURIComponent(currentUser.username) + '/' : '/login/';
      sidebarEdit.textContent = currentUser ? 'Edit Profile' : 'Sign in';
    }

    updateThemeUI();
    if (!area) return;
    if (currentUser) {
      area.innerHTML =
        '<div class="dropdown-auth">' +
          '<p class="dropdown-auth-name">' + esc(currentUser.username) + '</p>' +
          '<button class="menu-item" id="logoutBtn" type="button">Log out</button>' +
        '</div>';
      const lb = document.getElementById('logoutBtn');
      if (lb) lb.addEventListener('click', handleLogout);
    } else {
      area.innerHTML =
        '<a class="menu-item" href="/login/">Sign in</a>' +
        '<a class="menu-item" href="/register/">Create account</a>';
    }
  }

  async function handleLogout() {
    try {
      await API.postJSON('/api/logout/', {});
      currentUser = null;
      toast('You have been signed out.');
      window.location.href = '/login/';
    } catch (e) {
      toast(e.message || 'Could not log out.', 'error');
    }
  }
  // ---------- custom video player ----------
  const VP_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];
  const VP_ICON_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.2v13.6L19 12 8 5.2Z"/></svg>';
  const VP_ICON_PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4.4" height="14" rx="1"/><rect x="13.6" y="5" width="4.4" height="14" rx="1"/></svg>';
  const VP_ICON_BACK = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5a7 7 0 1 1-6.6 4.7" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M5.2 4.2v5h5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><text x="12.4" y="15.6" text-anchor="middle" font-size="7.4" font-weight="700" fill="currentColor" stroke="none">10</text></svg>';
  const VP_ICON_FWD = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5a7 7 0 1 0 6.6 4.7" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M18.8 4.2v5h-5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><text x="11.6" y="15.6" text-anchor="middle" font-size="7.4" font-weight="700" fill="currentColor" stroke="none">10</text></svg>';
  const VP_ICON_VOL = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z" fill="currentColor"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M17.8 6.8a7.4 7.4 0 0 1 0 10.4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  const VP_ICON_MUTED = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z" fill="currentColor"/><path d="m16 9.5 5 5m0-5-5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  const VP_ICON_FS = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const VP_ICON_FS_EXIT = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const VP_ICON_BOOKMARK = active => '<svg viewBox="0 0 24 24" fill="' + (active ? 'currentColor' : 'none') + '" aria-hidden="true"><path d="M6.5 3.5h11a1 1 0 0 1 1 1V21l-6.5-3.9L5.5 21V4.5a1 1 0 0 1 1-1Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
  const VP_ICON_SHARE = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M12 15V3M8 7l4-4 4 4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function vpPlayerHTML(post) {
    const label = 'Video player for post by ' + esc(post.user.username);
    return '<div class="video-player" data-video-player tabindex="0" role="group" aria-label="' + label + '">' +
      '<video class="vp-video" src="' + esc(post.video_url) + '" playsinline preload="metadata"></video>' +
      '<div class="vp-center"><button class="vp-center-btn" type="button" data-vp-toggle aria-label="Play video">' + VP_ICON_PLAY + '</button></div>' +
      '<div class="vp-loading" data-vp-loading><span class="spinner" aria-hidden="true"></span></div>' +
      '<div class="vp-error" data-vp-error hidden><p>This video could not be played.</p><button class="btn btn-secondary btn-small" type="button" data-vp-retry>Retry</button></div>' +
      '<div class="vp-controls" data-vp-controls>' +
        '<button class="vp-btn" type="button" data-vp-toggle aria-label="Play">' + VP_ICON_PLAY + '</button>' +
        '<button class="vp-btn vp-skip" type="button" data-vp-skip="-10" aria-label="Back 10 seconds">' + VP_ICON_BACK + '</button>' +
        '<button class="vp-btn vp-skip" type="button" data-vp-skip="10" aria-label="Forward 10 seconds">' + VP_ICON_FWD + '</button>' +
        '<span class="vp-time" data-vp-time>0:00 / 0:00</span>' +
        '<div class="vp-progress" data-vp-progress role="slider" tabindex="0" aria-label="Seek video" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">' +
          '<div class="vp-progress-track"><div class="vp-buffer" data-vp-buffer></div><div class="vp-fill" data-vp-fill></div><div class="vp-thumb" data-vp-thumb></div></div>' +
        '</div>' +
        '<button class="vp-btn" type="button" data-vp-mute aria-label="Mute">' + VP_ICON_VOL + '</button>' +
        '<input class="vp-volume" data-vp-volume type="range" min="0" max="1" step="0.05" value="1" aria-label="Volume">' +
        '<select class="vp-speed" data-vp-speed aria-label="Playback speed">' +
          VP_RATES.map(r => '<option value="' + r + '">' + r + 'x</option>').join('') +
        '</select>' +
        '<button class="vp-btn" type="button" data-vp-fullscreen aria-label="Enter fullscreen">' + VP_ICON_FS + '</button>' +
      '</div>' +
    '</div>';
  }

  function vpStoreGet(key) {
    try { return sessionStorage.getItem(key); } catch (e) { return null; }
  }
  function vpStoreSet(key, value) {
    try { sessionStorage.setItem(key, value); } catch (e) { /* storage unavailable */ }
  }
  function fmtClock(sec) {
    sec = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(s).padStart(2, '0');
  }

  function bindVideoPlayers(container) {
    if (!container) return;
    container.querySelectorAll('[data-video-player]').forEach(initVideoPlayer);
  }

  function initVideoPlayer(root) {
    if (root.dataset.vpBound) return;
    root.dataset.vpBound = '1';
    const video = root.querySelector('video');
    const progress = root.querySelector('[data-vp-progress]');
    const fill = root.querySelector('[data-vp-fill]');
    const bufferBar = root.querySelector('[data-vp-buffer]');
    const thumb = root.querySelector('[data-vp-thumb]');
    const timeEl = root.querySelector('[data-vp-time]');
    const loadingEl = root.querySelector('[data-vp-loading]');
    const errorEl = root.querySelector('[data-vp-error]');
    const muteBtn = root.querySelector('[data-vp-mute]');
    const volInput = root.querySelector('[data-vp-volume]');
    const speedSel = root.querySelector('[data-vp-speed]');
    const fsBtn = root.querySelector('[data-vp-fullscreen]');
    const toggleBtns = root.querySelectorAll('[data-vp-toggle]');
    if (!video || !progress) return;
    let hideTimer = null;
    let dragging = false;
    const isReelPlayer = !!root.closest('.reels-list');

    // session-scoped preferences
    const savedVol = parseFloat(vpStoreGet('connectly-vp-volume'));
    video.volume = isNaN(savedVol) ? 1 : Math.min(Math.max(savedVol, 0), 1);
    video.muted = vpStoreGet('connectly-vp-muted') === '1';
    const savedRate = parseFloat(vpStoreGet('connectly-vp-rate'));
    video.playbackRate = VP_RATES.includes(savedRate) ? savedRate : 1;

    // Reel-only minimal overlay (immersive mode)
    let reelProgressFill = null;
    let reelMuteBtn = null;
    if (isReelPlayer) {
      root.classList.add('is-reel-player');
      video.addEventListener('loadedmetadata', () => { video.classList.toggle('is-landscape', (video.videoWidth || 0) > (video.videoHeight || 0)); });
      const prog = document.createElement('div');
      prog.className = 'reel-progress';
      prog.innerHTML = '<div class="reel-progress-fill"></div>';
      reelProgressFill = prog.querySelector('.reel-progress-fill');
      root.appendChild(prog);
      const floats = document.createElement('div');
      floats.className = 'reel-float-controls';
      floats.innerHTML = '<button type="button" class="reel-float-btn" data-reel-mute aria-label="Mute"></button><button type="button" class="reel-float-btn" data-reel-fs aria-label="Fullscreen"></button>';
      root.appendChild(floats);
      reelMuteBtn = floats.querySelector('[data-reel-mute]');
      const reelFsBtn = floats.querySelector('[data-reel-fs]');
      if (reelMuteBtn) reelMuteBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleMute(); });
      if (reelFsBtn) { reelFsBtn.innerHTML = VP_ICON_FS; reelFsBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleFullscreen(); }); }
    }

    function syncToggleIcons() {
      const playing = !video.paused && !video.ended;
      root.classList.toggle('is-playing', playing);
      toggleBtns.forEach(btn => {
        btn.innerHTML = playing ? VP_ICON_PAUSE : VP_ICON_PLAY;
        btn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
      });
    }
    function updateMuteUI() {
      const silent = video.muted || video.volume === 0;
      if (muteBtn) {
        muteBtn.innerHTML = silent ? VP_ICON_MUTED : VP_ICON_VOL;
        muteBtn.setAttribute('aria-label', silent ? 'Unmute' : 'Mute');
      }
      if (reelMuteBtn) {
        reelMuteBtn.innerHTML = silent ? VP_ICON_MUTED : VP_ICON_VOL;
        reelMuteBtn.setAttribute('aria-label', silent ? 'Unmute' : 'Mute');
      }
      if (volInput) {
        const shown = video.muted ? 0 : video.volume;
        volInput.value = String(shown);
        volInput.style.setProperty('--vp-vol', Math.round(shown * 100) + '%');
      }
    }
    function updateTime() {
      const dur = isFinite(video.duration) ? video.duration : 0;
      const cur = isFinite(video.currentTime) ? video.currentTime : 0;
      const pct = dur > 0 ? Math.min(Math.max(cur / dur, 0), 1) * 100 : 0;
      if (fill) fill.style.width = pct + '%';
      if (thumb) thumb.style.left = pct + '%';
      progress.setAttribute('aria-valuenow', String(Math.round(pct)));
      progress.setAttribute('aria-valuetext', fmtClock(cur) + ' of ' + fmtClock(dur));
      if (timeEl) timeEl.textContent = fmtClock(cur) + ' / ' + fmtClock(dur);
      if (reelProgressFill) reelProgressFill.style.width = pct + '%';
    }
    function updateBuffer() {
      if (!bufferBar) return;
      let pct = 0;
      if (isFinite(video.duration) && video.duration > 0 && video.buffered && video.buffered.length) {
        try { pct = Math.min(video.buffered.end(video.buffered.length - 1) / video.duration, 1) * 100; } catch (e) { pct = 0; }
      }
      bufferBar.style.width = pct + '%';
    }
    function setLoading(on) {
      root.classList.toggle('is-loading', !!on);
      if (loadingEl) loadingEl.hidden = !on;
    }
    function showError(on) {
      root.classList.toggle('has-error', !!on);
      if (errorEl) errorEl.hidden = !on;
      if (on) setLoading(false);
    }
    function wake() {
      root.classList.remove('controls-hidden');
      clearTimeout(hideTimer);
      if (video.paused || video.ended) return;
      hideTimer = setTimeout(() => {
        if (!video.paused && !video.ended && !root.matches(':focus-within')) root.classList.add('controls-hidden');
      }, 2600);
    }
    function togglePlay() {
      if (video.paused || video.ended) {
        const p = video.play();
        if (p && p.catch) p.catch(() => {});
      } else {
        video.pause();
      }
    }
    function nudge(seconds) {
      if (!isFinite(video.duration)) return;
      video.currentTime = Math.min(Math.max(video.currentTime + seconds, 0), video.duration);
      updateTime();
      wake();
    }
    function percentFromEvent(e) {
      const rect = progress.getBoundingClientRect();
      if (!rect.width) return 0;
      return Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1);
    }
    function seekToRatio(ratio) {
      if (!isFinite(video.duration) || video.duration <= 0) return;
      video.currentTime = ratio * video.duration;
      updateTime();
    }
    function toggleMute() {
      if (video.muted || video.volume === 0) {
        video.muted = false;
        if (video.volume === 0) video.volume = 0.6;
      } else {
        video.muted = true;
      }
      vpStoreSet('connectly-vp-muted', video.muted ? '1' : '0');
      vpStoreSet('connectly-vp-volume', String(video.volume));
      updateMuteUI();
      wake();
    }
    function fsElement() {
      return document.fullscreenElement || document.webkitFullscreenElement || null;
    }
    function toggleFullscreen() {
      try {
        if (fsElement() === root) {
          const exit = document.exitFullscreen || document.webkitExitFullscreen;
          if (exit) { const r = exit.call(document); if (r && r.catch) r.catch(() => {}); }
        } else {
          const req = root.requestFullscreen || root.webkitRequestFullscreen;
          if (!req) { toast('Fullscreen is not available in this browser.', 'error'); return; }
          const res = req.call(root);
          if (res && res.catch) res.catch(() => toast('Fullscreen is not available in this browser.', 'error'));
        }
      } catch (e) {
        toast('Fullscreen is not available in this browser.', 'error');
      }
    }
    function syncFullscreenUI() {
      const on = fsElement() === root;
      root.classList.toggle('is-fullscreen', on);
      if (fsBtn) {
        fsBtn.innerHTML = on ? VP_ICON_FS_EXIT : VP_ICON_FS;
        fsBtn.setAttribute('aria-label', on ? 'Exit fullscreen' : 'Enter fullscreen');
      }
      const reelFs = root.querySelector('[data-reel-fs]');
      if (reelFs) {
        reelFs.innerHTML = on ? VP_ICON_FS_EXIT : VP_ICON_FS;
        reelFs.setAttribute('aria-label', on ? 'Exit fullscreen' : 'Enter fullscreen');
      }
      wake();
    }

    // buttons
    toggleBtns.forEach(btn => btn.addEventListener('click', (e) => { e.stopPropagation(); togglePlay(); root.focus({ preventScroll: true }); }));
    root.querySelectorAll('[data-vp-skip]').forEach(btn => btn.addEventListener('click', (e) => { e.stopPropagation(); nudge(parseInt(btn.dataset.vpSkip, 10)); }));
    const retryBtn = root.querySelector('[data-vp-retry]');
    if (retryBtn) retryBtn.addEventListener('click', () => { showError(false); updateTime(); video.load(); });
    video.addEventListener('click', () => { togglePlay(); root.focus({ preventScroll: true }); });
    video.addEventListener('dblclick', (e) => { e.preventDefault(); toggleFullscreen(); });
    if (muteBtn) muteBtn.addEventListener('click', toggleMute);
    if (volInput) volInput.addEventListener('input', () => {
      const v = Math.min(Math.max(parseFloat(volInput.value) || 0, 0), 1);
      video.volume = v;
      video.muted = v === 0;
      vpStoreSet('connectly-vp-volume', String(v));
      vpStoreSet('connectly-vp-muted', video.muted ? '1' : '0');
      updateMuteUI();
      wake();
    });
    if (speedSel) speedSel.addEventListener('change', () => {
      const rate = parseFloat(speedSel.value);
      if (VP_RATES.includes(rate)) {
        video.playbackRate = rate;
        vpStoreSet('connectly-vp-rate', String(rate));
      }
      speedSel.blur();
      wake();
    });
    if (fsBtn) fsBtn.addEventListener('click', toggleFullscreen);

    // progress bar: click + drag
    progress.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      dragging = true;
      try { progress.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      seekToRatio(percentFromEvent(e));
      wake();
      e.preventDefault();
    });
    progress.addEventListener('pointermove', (e) => { if (dragging) seekToRatio(percentFromEvent(e)); });
    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      try { progress.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    };
    progress.addEventListener('pointerup', endDrag);
    progress.addEventListener('pointercancel', endDrag);

    // keyboard shortcuts while the player (or one of its controls) has focus
    root.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      const key = e.key;
      if (key === ' ' || key === 'Spacebar' || key === 'k' || key === 'K') { e.preventDefault(); togglePlay(); wake(); }
      else if (key === 'ArrowLeft') { e.preventDefault(); nudge(-5); }
      else if (key === 'ArrowRight') { e.preventDefault(); nudge(5); }
      else if (key === 'f' || key === 'F') { e.preventDefault(); toggleFullscreen(); }
      else if (key === 'm' || key === 'M') { e.preventDefault(); toggleMute(); }
    });
    root.addEventListener('pointermove', wake);
    root.addEventListener('pointerdown', wake);
    root.addEventListener('focusin', () => { root.classList.remove('controls-hidden'); clearTimeout(hideTimer); });
    root.addEventListener('focusout', () => { if (!video.paused && !video.ended) wake(); });

    // media events
    video.addEventListener('loadedmetadata', () => { setLoading(false); root.classList.add('is-ready'); updateTime(); updateBuffer(); });
    video.addEventListener('durationchange', updateTime);
    video.addEventListener('timeupdate', updateTime);
    video.addEventListener('progress', updateBuffer);
    video.addEventListener('play', () => {
      document.querySelectorAll('[data-video-player] video').forEach(v => { if (v !== video && !v.paused) v.pause(); });
      syncToggleIcons();
      wake();
    });
    video.addEventListener('playing', () => { setLoading(false); root.classList.add('is-ready'); syncToggleIcons(); wake(); });
    video.addEventListener('pause', () => { syncToggleIcons(); wake(); clearTimeout(hideTimer); root.classList.remove('controls-hidden'); });
    video.addEventListener('ended', () => { syncToggleIcons(); clearTimeout(hideTimer); root.classList.remove('controls-hidden'); updateTime(); });
    video.addEventListener('waiting', () => { if (!video.paused) setLoading(true); });
    video.addEventListener('seeking', () => { if (!video.paused) setLoading(true); });
    video.addEventListener('seeked', () => { setLoading(false); updateTime(); });
    video.addEventListener('canplay', () => { setLoading(false); });
    video.addEventListener('error', () => { showError(true); syncToggleIcons(); });
    video.addEventListener('volumechange', updateMuteUI);
    video.addEventListener('ratechange', () => { if (speedSel && VP_RATES.includes(video.playbackRate)) speedSel.value = String(video.playbackRate); });
    document.addEventListener('fullscreenchange', syncFullscreenUI);
    document.addEventListener('webkitfullscreenchange', syncFullscreenUI);

    // initial state
    video.defaultMuted = video.muted;
    syncToggleIcons();
    updateMuteUI();
    if (speedSel) speedSel.value = String(video.playbackRate);
    updateTime();
    if (video.error) showError(true);
    if (video.readyState >= 1) root.classList.add('is-ready');
    if (video.readyState >= 1 && video.readyState < 3 && video.preload !== 'none') setLoading(true);
  }

  // ---------- feed ----------
  let feedFilter = 'latest';
  let feedPageNum = 1;
  let feedHasNext = false;
  let feedHasPosts = false;
  let feedLoading = false;
  let feedErrorShown = false;
  let feedRequestSeq = 0;
  let feedObserver = null;

  function postMediaHTML(post, extraClass) {
    const frame = (post.frame_style && post.frame_style !== 'none') ? ' frame-' + esc(post.frame_style) : '';
    const wrapClass = 'post-media-wrap' + frame + (extraClass ? ' ' + extraClass : '');
    if (post.video_url || post.media_type === 'video') {
      if (!post.video_url) return '';
      return '<div class="' + wrapClass + ' video-wrap">' + vpPlayerHTML(post) + '</div>';
    }
    if (post.image_url) {
      return '<div class="' + wrapClass + '"><img class="post-media" src="' + esc(post.image_url) + '" alt="Post image by ' + esc(post.user.username) + '" loading="lazy"></div>';
    }
    return '';
  }

  function postCardHTML(post) {
    const media = postMediaHTML(post, '');
    const likedClass = post.is_liked ? ' is-liked' : '';
    const bookmarkedClass = post.is_bookmarked ? ' is-bookmarked' : '';
    const heart = post.is_liked
      ? '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 21s-7.5-4.35-10.2-8.7C.33 9.96 1.1 7.1 3.34 5.34A5.4 5.4 0 0 1 12 6.24a5.4 5.4 0 0 1 8.66-.9c2.24 1.76 3.01 4.62 1.54 6.96C19.5 16.65 12 21 12 21Z" fill="currentColor" stroke="currentColor" stroke-width="1.5"/></svg>'
      : '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 21s-7.5-4.35-10.2-8.7C.33 9.96 1.1 7.1 3.34 5.34A5.4 5.4 0 0 1 12 6.24a5.4 5.4 0 0 1 8.66-.9c2.24 1.76 3.01 4.62 1.54 6.96C19.5 16.65 12 21 12 21Z" stroke="currentColor" stroke-width="1.7"/></svg>';
    const commentIcon = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
    const shareIcon = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M12 15V3M8 7l4-4 4 4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const bookmarkIcon = post.is_bookmarked
      ? '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4.5h12a1 1 0 0 1 1 1V20l-7-4.2L5 20V5.5a1 1 0 0 1 1-1Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>'
      : '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 4.5h12a1 1 0 0 1 1 1V20l-7-4.2L5 20V5.5a1 1 0 0 1 1-1Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
    const menuBtn = '<button class="icon-btn post-menu-btn" type="button" aria-label="Post options" data-menu-btn="' + post.id + '">' +
      '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>' +
    '</button>';
    const postMenu = post.is_owner ? (
      '<div class="post-menu">' + menuBtn +
        '<div class="menu-dropdown" id="menu-' + post.id + '">' +
          '<a class="menu-item" href="/posts/' + post.id + '/">Open / edit</a>' +
          '<button class="menu-item" type="button" data-share-post="' + post.id + '">Copy link</button>' +
          '<button class="menu-item danger" type="button" data-delete-post="' + post.id + '">Delete post</button>' +
        '</div>' +
      '</div>'
    ) : (currentUser ? (
      '<div class="post-menu">' + menuBtn +
        '<div class="menu-dropdown" id="menu-' + post.id + '">' +
          '<button class="menu-item" type="button" data-share-post="' + post.id + '">Copy link</button>' +
          '<button class="menu-item danger" type="button" data-report-post="' + post.id + '">Report post</button>' +
        '</div>' +
      '</div>'
    ) : '');
    const caption = post.content ? (
      '<div class="post-caption-line"><span class="caption-user">' + esc(post.user.username) + '</span><span>' + esc(post.content) + '</span></div>'
    ) : '';
    const commentsPreview = Number(post.comments_count || 0) > 0
      ? '<div class="post-comments-preview"><a class="post-view-comments" href="/posts/' + post.id + '/#comments">View all <span id="comment-count-' + post.id + '">' + post.comments_count + '</span> comments</a></div>'
      : '<div class="post-comments-preview"><a class="post-view-comments" href="/posts/' + post.id + '/#comments"><span id="comment-count-' + post.id + '" style="display:none">' + post.comments_count + '</span>View comments</a></div>';
    const addComment = currentUser ? (
      '<form class="post-add-comment" data-inline-comment-form="' + post.id + '">' +
        avatarHTML(currentUser, 'avatar-xs') +
        '<input class="post-comment-input" type="text" name="comment" maxlength="500" placeholder="Add a comment..." aria-label="Add a comment">' +
        '<button type="button" class="post-comment-emoji" data-emoji-btn="' + post.id + '" aria-label="Add emoji">&#128578;</button>' +
        '<button type="submit" class="post-comment-submit">Post</button>' +
      '</form>'
    ) : (
      '<div class="post-add-comment"><a class="text-link small" href="/login/">Sign in to comment</a></div>'
    );

    return '<article class="card post-card" id="post-' + post.id + '" data-post-id="' + post.id + '">' +
      '<div class="post-card-header">' +
        '<div class="post-author">' +
          avatarHTML(post.user, 'avatar-sm') +
          '<div class="post-author-meta">' +
            '<a class="post-author-name" href="/u/' + esc(encodeURIComponent(post.user.username)) + '/">' + esc(post.user.username) + '</a>' +
            '<span class="post-time">' + esc(fmtTime(post.created_at)) + '</span>' +
          '</div>' +
        '</div>' +
        postMenu +
      '</div>' +
      media +
      '<div class="post-actions">' +
        '<button class="action-btn like-btn' + likedClass + '" type="button" data-like-post="' + post.id + '" aria-pressed="' + (post.is_liked ? 'true' : 'false') + '" aria-label="Like">' +
          heart + '<span class="count" id="like-count-' + post.id + '">' + post.likes_count + '</span>' +
        '</button>' +
        '<a class="action-btn" href="/posts/' + post.id + '/#comments" aria-label="Comment">' +
          commentIcon + '<span class="count" id="action-comment-count-' + post.id + '">' + post.comments_count + '</span>' +
        '</a>' +
        '<button class="action-btn share-btn" type="button" data-share-post="' + post.id + '" aria-label="Share">' +
          shareIcon +
        '</button>' +
        '<button class="action-btn bookmark-btn post-action-right' + bookmarkedClass + '" type="button" data-bookmark-post="' + post.id + '" aria-pressed="' + (post.is_bookmarked ? 'true' : 'false') + '" aria-label="Save post">' +
          bookmarkIcon +
        '</button>' +
      '</div>' +
      caption +
      commentsPreview +
      addComment +
    '</article>';
  }

  function feedEmptyHTML() {
    if (feedFilter === 'following') {
      if (!currentUser) {
        return '<div class="empty-state"><h3>Follow people to see their posts</h3><p>Sign in and follow people to build your Following feed.</p><a class="btn btn-primary" href="/login/" style="margin-top:10px;">Sign in</a></div>';
      }
      return '<div class="empty-state"><h3>Your Following feed is quiet</h3><p>Follow people from Discover and their new posts will show up here.</p><a class="btn btn-secondary" href="/discover/" style="margin-top:10px;">Find people</a></div>';
    }
    if (feedFilter === 'popular') {
      return '<div class="empty-state"><h3>Nothing popular yet</h3><p>Like and comment on posts to shape what is popular on Connectly.</p></div>';
    }
    return '<div class="empty-state"><h3>No posts yet</h3><p>When people share on Connectly, their posts will show up here. Be the first to post something.</p></div>';
  }

  function updateFeedChrome() {
    const loadMore = document.getElementById('feedLoadMoreBtn');
    const end = document.getElementById('feedEnd');
    const err = document.getElementById('feedError');
    if (loadMore) loadMore.style.display = (feedHasNext && !feedLoading && !feedErrorShown) ? 'inline-flex' : 'none';
    if (end) end.hidden = !(feedHasPosts && !feedHasNext && !feedLoading && !feedErrorShown);
    if (err) err.hidden = !(feedErrorShown && !feedLoading);
  }

  function maybeAutoLoadMore() {
    if (page.type !== 'feed' || feedLoading || !feedHasNext || feedErrorShown) return;
    const sentinel = document.getElementById('feedSentinel');
    if (!sentinel) return;
    const rect = sentinel.getBoundingClientRect();
    if (rect.top < window.innerHeight + 600) loadFeed(false);
  }

  async function loadFeed(reset) {
    const list = document.getElementById('feedList');
    if (!list) return;
    if (!reset && (feedLoading || !feedHasNext || feedErrorShown)) return;
    if (reset) {
      feedPageNum = 1;
      feedHasNext = false;
      feedHasPosts = false;
      feedErrorShown = false;
      list.innerHTML = '<div class="card skeleton-card" aria-hidden="true"></div><div class="card skeleton-card" aria-hidden="true"></div>';
    }
    const seq = ++feedRequestSeq;
    const pageNum = reset ? 1 : feedPageNum + 1;
    feedLoading = true;
    const oldRow = document.getElementById('feedLoadingRow');
    if (oldRow) oldRow.remove();
    if (!reset) list.insertAdjacentHTML('beforeend', '<div class="card skeleton-card" id="feedLoadingRow" aria-hidden="true"></div>');
    updateFeedChrome();
    try {
      const data = await API.get('/api/posts/?filter=' + encodeURIComponent(feedFilter) + '&page=' + pageNum + '&limit=10');
      if (seq !== feedRequestSeq) return;
      const posts = data.posts || [];
      if (reset) list.innerHTML = '';
      if (posts.length) {
        list.insertAdjacentHTML('beforeend', posts.map(postCardHTML).join(''));
        feedHasPosts = true;
      } else if (reset) {
        list.innerHTML = feedEmptyHTML();
        feedHasPosts = false;
      }
      feedPageNum = pageNum;
      feedHasNext = !!data.has_next;
      bindPostActions(list);
    } catch (e) {
      if (seq !== feedRequestSeq) return;
      if (reset) {
        feedHasPosts = false;
        feedHasNext = false;
        list.innerHTML = '<div class="empty-state"><h3>Could not load feed</h3><p>' + esc(e.message || 'Something went wrong.') + '</p><button class="btn btn-secondary" type="button" data-feed-retry style="margin-top:10px;">Try again</button></div>';
        bindFeedRetry(list);
      } else {
        feedErrorShown = true;
      }
    } finally {
      if (seq === feedRequestSeq) {
        feedLoading = false;
        const row = document.getElementById('feedLoadingRow');
        if (row) row.remove();
        updateFeedChrome();
        if (!feedErrorShown && feedHasNext) setTimeout(maybeAutoLoadMore, 60);
      }
    }
  }

  function bindFeedRetry(container) {
    container.querySelectorAll('[data-feed-retry]').forEach(btn => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => loadFeed(true));
    });
  }

  function setupFeedInfinite() {
    const sentinel = document.getElementById('feedSentinel');
    if (!sentinel) return;
    if ('IntersectionObserver' in window) {
      feedObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => { if (entry.isIntersecting) maybeAutoLoadMore(); });
      }, { rootMargin: '600px 0px' });
      feedObserver.observe(sentinel);
    }
    const retry = document.getElementById('feedRetryBtn');
    if (retry) retry.addEventListener('click', () => {
      if (feedLoading) return;
      feedErrorShown = false;
      updateFeedChrome();
      loadFeed(false);
    });
    const loadMore = document.getElementById('feedLoadMoreBtn');
    if (loadMore) loadMore.addEventListener('click', () => loadFeed(false));
  }

  function bindPostActions(container) {
    if (!container) return;
    bindVideoPlayers(container);
    container.querySelectorAll('[data-like-post]').forEach(btn => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => handleLike(btn.dataset.likePost, btn));
    });
    container.querySelectorAll('[data-bookmark-post]').forEach(btn => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => handleBookmark(btn.dataset.bookmarkPost));
    });
    container.querySelectorAll('[data-share-post]').forEach(btn => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => handleShare(btn.dataset.sharePost));
    });
    container.querySelectorAll('[data-report-post]').forEach(btn => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => openReport('post', btn.dataset.reportPost, 'Report post'));
    });
    container.querySelectorAll('[data-menu-btn]').forEach(btn => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const menu = document.getElementById('menu-' + btn.dataset.menuBtn);
        document.querySelectorAll('.menu-dropdown.open').forEach(m => { if (m !== menu) m.classList.remove('open'); });
        if (menu) menu.classList.toggle('open');
      });
    });
    container.querySelectorAll('[data-delete-post]').forEach(btn => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => handleDeletePost(btn.dataset.deletePost));
    });
    container.querySelectorAll('[data-inline-comment-form]').forEach(form => {
      if (form.dataset.bound) return;
      form.dataset.bound = '1';
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!currentUser) { window.location.href = '/login/'; return; }
        const postId = form.dataset.inlineCommentForm;
        const input = form.querySelector('input[name="comment"]');
        const submit = form.querySelector('button[type="submit"]');
        const content = (input && input.value || '').trim();
        if (!content) return;
        if (submit) submit.disabled = true;
        try {
          const data = await API.postJSON('/api/posts/' + encodeURIComponent(postId) + '/comments/create/', { content: content });
          if (input) input.value = '';
          const countEl = document.getElementById('comment-count-' + postId);
          if (countEl && data && typeof data.comments_count !== 'undefined') {
            countEl.textContent = data.comments_count;
            countEl.style.display = '';
            const link = countEl.closest('.post-view-comments');
            if (link) link.innerHTML = 'View all <span id="comment-count-' + postId + '">' + data.comments_count + '</span> comments';
          }
          const actionCount = document.getElementById('action-comment-count-' + postId);
          if (actionCount && data && typeof data.comments_count !== 'undefined') actionCount.textContent = data.comments_count;
          toast('Comment posted.', 'success');
        } catch (err) {
          toast((err && err.message) || 'Could not post comment.', 'error');
        } finally {
          if (submit) submit.disabled = false;
        }
      });
    });
    container.querySelectorAll('[data-emoji-btn]').forEach(btn => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => {
        const form = btn.closest('form');
        const input = form && form.querySelector('input[name="comment"]');
        if (input) { input.value = (input.value || '') + '😊'; input.focus(); }
      });
    });
  }

  async function handleLike(postId, btn) {
    if (!currentUser) { window.location.href = '/login/'; return; }
    btn.disabled = true;
    try {
      const data = await API.postJSON('/api/posts/' + postId + '/like/', {});
      const countEl = document.getElementById('like-count-' + postId);
      if (countEl) countEl.textContent = data.likes_count;
      btn.classList.toggle('is-liked', !!data.liked);
      btn.setAttribute('aria-pressed', data.liked ? 'true' : 'false');
      btn.querySelector('span:nth-of-type(1)').textContent = data.liked ? 'Liked' : 'Like';
      // swap icon
      const svg = btn.querySelector('svg');
      if (svg) svg.outerHTML = data.liked
        ? '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 21s-7.5-4.35-10.2-8.7C.33 9.96 1.1 7.1 3.34 5.34A5.4 5.4 0 0 1 12 6.24a5.4 5.4 0 0 1 8.66-.9c2.24 1.76 3.01 4.62 1.54 6.96C19.5 16.65 12 21 12 21Z" fill="currentColor" stroke="currentColor" stroke-width="1.5"/></svg>'
        : '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 21s-7.5-4.35-10.2-8.7C.33 9.96 1.1 7.1 3.34 5.34A5.4 5.4 0 0 1 12 6.24a5.4 5.4 0 0 1 8.66-.9c2.24 1.76 3.01 4.62 1.54 6.96C19.5 16.65 12 21 12 21Z" stroke="currentColor" stroke-width="1.7"/></svg>';
    } catch (e) {
      toast(e.message || 'Could not update like.', 'error');
    } finally {
      btn.disabled = false;
    }
  }

  async function handleDeletePost(postId) {
    if (!confirm('Delete this post? This cannot be undone.')) return;
    try {
      await API.del('/api/posts/' + postId + '/delete/');
      const el = document.getElementById('post-' + postId);
      if (el) el.remove();
      toast('Post deleted.');
      // if on detail page, go to feed
      if (page.type === 'post_detail') window.location.href = '/feed/';
    } catch (e) {
      toast(e.message || 'Could not delete post.', 'error');
    }
  }
  // ---------- bookmarks / share / reports ----------
  async function handleBookmark(postId) {
    if (!currentUser) { window.location.href = '/login/'; return; }
    const btns = document.querySelectorAll('[data-bookmark-post="' + postId + '"]');
    btns.forEach(b => { b.disabled = true; });
    try {
      const data = await API.postJSON('/api/posts/' + postId + '/bookmark/', {});
      document.querySelectorAll('[data-bookmark-post="' + postId + '"]').forEach(b => {
        b.classList.toggle('is-bookmarked', !!data.bookmarked);
        b.setAttribute('aria-pressed', data.bookmarked ? 'true' : 'false');
        const svg = b.querySelector('svg');
        if (svg) svg.outerHTML = VP_ICON_BOOKMARK(data.bookmarked);
        const label = b.querySelector('span');
        if (label) label.textContent = data.bookmarked ? 'Saved' : 'Save';
        b.setAttribute('aria-label', 'Save post');
      });
      toast(data.bookmarked ? 'Saved to your collection.' : 'Removed from saved.', 'success');
      if (page.type === 'saved' && !data.bookmarked) await loadSaved(true);
    } catch (e) {
      toast(e.message || 'Could not update saved posts.', 'error');
    } finally {
      document.querySelectorAll('[data-bookmark-post="' + postId + '"]').forEach(b => { b.disabled = false; });
    }
  }

  function postShareURL(postId) {
    const origin = (window.location && window.location.origin && window.location.origin !== 'null') ? window.location.origin : '';
    return origin + '/posts/' + postId + '/';
  }
  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* fall through */ }
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }
  async function handleShare(postId) {
    const url = postShareURL(postId);
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Connectly post', url });
        toast('Shared.', 'success');
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    const ok = await copyText(url);
    toast(ok ? 'Link copied to clipboard.' : 'Copy this link: ' + url, ok ? 'success' : '');
  }

  let reportState = null;
  let reportReturnFocus = null;
  function openReport(type, targetId, title) {
    if (!currentUser) { window.location.href = '/login/'; return; }
    const modal = document.getElementById('reportModal');
    const form = document.getElementById('reportForm');
    if (!modal || !form) return;
    reportState = { type, targetId: String(targetId) };
    const titleEl = document.getElementById('reportTitle');
    if (titleEl) titleEl.textContent = title || 'Report';
    form.reset();
    const err = document.getElementById('reportError');
    if (err) err.textContent = '';
    document.querySelectorAll('.menu-dropdown.open').forEach(m => m.classList.remove('open'));
    reportReturnFocus = document.activeElement;
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    const reason = document.getElementById('reportReason');
    if (reason) reason.focus();
  }
  function closeReport() {
    const modal = document.getElementById('reportModal');
    if (!modal) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    reportState = null;
    if (reportReturnFocus && document.contains(reportReturnFocus)) reportReturnFocus.focus();
    reportReturnFocus = null;
  }
  function initReportModal() {
    const modal = document.getElementById('reportModal');
    if (!modal) return;
    const form = document.getElementById('reportForm');
    const closeBtn = document.getElementById('closeReportBtn');
    const cancelBtn = document.getElementById('cancelReportBtn');
    const backdrop = document.getElementById('reportBackdrop');
    if (closeBtn) closeBtn.addEventListener('click', closeReport);
    if (cancelBtn) cancelBtn.addEventListener('click', closeReport);
    if (backdrop) backdrop.addEventListener('click', closeReport);
    if (!form) return;
    const err = document.getElementById('reportError');
    const submit = document.getElementById('reportSubmitBtn');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!reportState) return;
      err.textContent = '';
      const reason = document.getElementById('reportReason').value;
      const description = document.getElementById('reportDescription').value.trim();
      setBtnLoading(submit, true, 'Sending...');
      try {
        const data = await API.postJSON('/api/reports/', {
          target_type: reportState.type,
          target_id: reportState.targetId,
          reason,
          description,
        });
        closeReport();
        toast(data.message || 'Thanks. Your report was sent for review.', 'success');
      } catch (ex) {
        err.textContent = (ex.data && ex.data.error) || ex.message || 'Could not send report.';
      } finally {
        setBtnLoading(submit, false, 'Submit report');
      }
    });
  }

  function initComposer() {
    const form = document.getElementById('createPostForm');
    const signedOut = document.getElementById('composerSignedOut');
    const avatar = document.getElementById('composerAvatar');
    const content = document.getElementById('postContent');
    const count = document.getElementById('postCharCount');
    const imageInput = document.getElementById('postImage');
    const videoInput = document.getElementById('postVideo');
    const previewWrap = document.getElementById('imagePreviewWrap');
    const preview = document.getElementById('imagePreview');
    const videoPreview = document.getElementById('videoPreview');
    const frameStyle = document.getElementById('postFrameStyle');
    const removeBtn = document.getElementById('removeImageBtn');
    const nameEl = document.getElementById('imageName');
    const err = document.getElementById('composerError');
    const submit = document.getElementById('postSubmitBtn');
    const usernameEl = document.getElementById('composerUsername');
    if (!form) return;

    if (currentUser) {
      form.style.display = 'flex';
      signedOut.style.display = 'none';
      if (submit) submit.hidden = false;
      if (usernameEl) usernameEl.textContent = currentUser.username || '';
      if (avatar) avatar.innerHTML = '<img src="' + esc(currentUser.avatar_url) + '" alt="' + esc(currentUser.username) + ' avatar" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'flex\'"><span class="avatar-fallback" style="display:none">' + esc(currentUser.username.charAt(0).toUpperCase()) + '</span>';
    } else {
      form.style.display = 'none';
      signedOut.style.display = 'flex';
      if (submit) submit.hidden = true;
      return;
    }

    const card = document.getElementById('composerCard');
    function setComposerHasMedia(has) { if (card) card.classList.toggle('has-media', !!has); }

    // Create post modal
    const createModal = document.getElementById('createPostModal');
    const createBackdrop = document.getElementById('createPostBackdrop');
    const createClose = document.getElementById('closeCreatePostBtn');
    function openCreatePost() {
      if (!createModal) { window.location.href = '/feed/#composerMount'; return; }
      createModal.classList.add('open');
      createModal.setAttribute('aria-hidden', 'false');
      document.body.classList.add('modal-open');
      setTimeout(() => { try { content && content.focus(); } catch (e) {} }, 60);
    }
    function closeCreatePost() {
      if (!createModal) return;
      createModal.classList.remove('open');
      createModal.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('modal-open');
    }
    if (createClose) createClose.addEventListener('click', closeCreatePost);
    if (createBackdrop) createBackdrop.addEventListener('click', closeCreatePost);
    document.querySelectorAll('[data-open-composer]').forEach(btn => {
      btn.addEventListener('click', openCreatePost);
    });
    document.querySelectorAll('.topbar-create-btn[href*="#composerMount"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        if (createModal) { e.preventDefault(); openCreatePost(); }
      });
    });
    if (window.location.hash === '#composerMount' && createModal) openCreatePost();
    window.__openCreatePost = openCreatePost;
    window.__closeCreatePost = closeCreatePost;
    function clearMedia() {
      if (imageInput) imageInput.value = '';
      if (videoInput) videoInput.value = '';
      if (previewWrap) previewWrap.style.display = 'none';
      if (preview) { preview.removeAttribute('src'); preview.style.display = 'none'; }
      if (videoPreview) { videoPreview.pause?.(); videoPreview.removeAttribute('src'); videoPreview.load?.(); videoPreview.style.display = 'none'; }
      if (nameEl) nameEl.textContent = '';
      setComposerHasMedia(false);
    }
    function showImage(file) {
      if (videoInput) videoInput.value = '';
      err.textContent = '';
      nameEl.textContent = file.name;
      preview.src = URL.createObjectURL(file);
      preview.style.display = 'block';
      if (videoPreview) { videoPreview.style.display = 'none'; videoPreview.removeAttribute('src'); }
      previewWrap.style.display = 'block';
      setComposerHasMedia(true);
    }
    function showVideo(file) {
      if (imageInput) imageInput.value = '';
      err.textContent = '';
      nameEl.textContent = file.name;
      videoPreview.src = URL.createObjectURL(file);
      videoPreview.style.display = 'block';
      if (preview) { preview.style.display = 'none'; preview.removeAttribute('src'); }
      previewWrap.style.display = 'block';
      setComposerHasMedia(true);
    }

    content.addEventListener('input', () => { count.textContent = String(content.value.length); });
    imageInput && imageInput.addEventListener('change', () => {
      const file = imageInput.files && imageInput.files[0];
      if (!file) { if (!videoInput?.files?.[0]) clearMedia(); return; }
      if (!file.type.startsWith('image/')) { err.textContent = 'Please choose an image file.'; imageInput.value = ''; return; }
      if (file.size > 5 * 1024 * 1024) { err.textContent = 'Image must be 5MB or smaller.'; imageInput.value = ''; return; }
      showImage(file);
    });
    videoInput && videoInput.addEventListener('change', () => {
      const file = videoInput.files && videoInput.files[0];
      if (!file) { if (!imageInput?.files?.[0]) clearMedia(); return; }
      if (!file.type.startsWith('video/')) { err.textContent = 'Please choose a video file.'; videoInput.value = ''; return; }
      if (file.size > 25 * 1024 * 1024) { err.textContent = 'Video must be 25MB or smaller.'; videoInput.value = ''; return; }
      showVideo(file);
    });
    removeBtn && removeBtn.addEventListener('click', clearMedia);

    if (card) {
      const stopDrop = (e) => { e.preventDefault(); e.stopPropagation(); };
      card.addEventListener('dragover', (e) => { stopDrop(e); card.classList.add('is-dragover'); });
      card.addEventListener('dragleave', (e) => { if (!card.contains(e.relatedTarget)) card.classList.remove('is-dragover'); });
      card.addEventListener('drop', (e) => {
        stopDrop(e);
        card.classList.remove('is-dragover');
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (!file) return;
        const target = file.type.startsWith('video/') ? videoInput : (file.type.startsWith('image/') ? imageInput : null);
        if (!target) { err.textContent = 'Please drop an image or video file.'; return; }
        try {
          const dt = new DataTransfer();
          dt.items.add(file);
          target.files = dt.files;
          target.dispatchEvent(new Event('change'));
        } catch (ex) {
          err.textContent = 'Could not add the dropped file. Please use the Photo or Video button.';
        }
      });
    }

    if (window.location.hash === '#composerMount') {
      setTimeout(() => { try { content.focus({ preventScroll: false }); card && card.classList.add('has-media'); } catch (e) {} }, 120);
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.textContent = '';
      const text = content.value.trim();
      const imgFile = imageInput && imageInput.files && imageInput.files[0];
      const vidFile = videoInput && videoInput.files && videoInput.files[0];
      if (!text && !imgFile && !vidFile) { err.textContent = 'Write something or add an image/video.'; return; }
      if (text.length > 2200) { err.textContent = 'Post is too long.'; return; }
      const fd = new FormData();
      fd.append('content', text);
      if (imgFile) fd.append('image', imgFile);
      if (vidFile) fd.append('video', vidFile);
      if (frameStyle) fd.append('frame_style', frameStyle.value || 'none');
      setBtnLoading(submit, true, 'Posting...');
      try {
        await API.postForm('/api/posts/create/', fd);
        form.reset();
        count.textContent = '0';
        clearMedia();
        toast('Your post was shared.', 'success');
        closeCreatePost();
        await loadFeed(true);
      } catch (ex) {
        err.textContent = (ex.data && ex.data.error) || ex.message || 'Could not create post.';
      } finally {
        setBtnLoading(submit, false, 'Share');
      }
    });
  }

  // ---------- stories ----------
  const storyState = {
    authors: [],
    authorIndex: 0,
    storyIndex: 0,
    paused: false,
    objectUrl: '',
    uploadXhr: null,
  };

  function groupStories(stories) {
    const map = new Map();
    (stories || []).forEach(s => {
      if (!s || !s.author) return;
      if (!map.has(s.author.id)) map.set(s.author.id, { author: s.author, stories: [] });
      map.get(s.author.id).stories.push(s);
    });
    const groups = Array.from(map.values());
    if (currentUser) {
      const ownIdx = groups.findIndex(g => g.author.id === currentUser.id);
      if (ownIdx > 0) groups.unshift(groups.splice(ownIdx, 1)[0]);
    }
    return groups;
  }

  function renderStories(authors) {
    const row = document.getElementById('storiesRow');
    if (!row) return;
    storyState.authors = authors || [];
    if (!currentUser) {
      row.innerHTML =
        '<a class="story-item" href="/login/?next=/feed/" aria-label="Sign in to view and add stories">' +
          '<span class="story-ring is-me story-plus"><span class="avatar avatar-story"><img src="/static/images/default-avatar.svg" alt=""></span><span class="story-plus-badge">+</span></span>' +
          '<span class="story-name">Your Story</span>' +
        '</a>' +
        '<p class="muted small story-empty-note">Sign in to see stories.</p>';
      return;
    }
    const tiles = [];
    const ownIdx = storyState.authors.findIndex(g => g.author.id === currentUser.id);
    const own = ownIdx >= 0 ? storyState.authors[ownIdx] : null;
    if (own) {
      const viewed = own.stories.every(s => s.is_viewed);
      tiles.push(
        '<div class="story-item story-item-own">' +
          '<div class="story-ring-wrap">' +
            '<button type="button" class="story-ring story-open-btn' + (viewed ? ' is-viewed' : '') + '" data-story-author="' + ownIdx + '" aria-label="Open your story">' + avatarHTML(own.author || currentUser, 'avatar-story') + '</button>' +
            '<button type="button" class="story-plus-badge story-add-btn" data-story-add aria-label="Add to your story">+</button>' +
          '</div>' +
          '<span class="story-name">Your Story</span>' +
        '</div>'
      );
    } else {
      tiles.push(
        '<button type="button" class="story-item story-add-tile" data-story-add aria-label="Add to your story">' +
          '<span class="story-ring is-me story-plus">' + avatarHTML(currentUser, 'avatar-story') + '<span class="story-plus-badge">+</span></span>' +
          '<span class="story-name">Your Story</span>' +
        '</button>'
      );
    }
    storyState.authors.forEach((g, idx) => {
      if (currentUser && g.author.id === currentUser.id) return;
      const viewed = g.stories.every(s => s.is_viewed);
      tiles.push(
        '<button type="button" class="story-item story-open-tile" data-story-author="' + idx + '" aria-label="View ' + esc(g.author.username) + (g.stories.length > 1 ? "'s " + g.stories.length + ' stories' : "'s story") + '">' +
          '<span class="story-ring' + (viewed ? ' is-viewed' : '') + '">' + avatarHTML(g.author, 'avatar-story') + '</span>' +
          '<span class="story-name">' + esc(g.author.username) + '</span>' +
        '</button>'
      );
    });
    row.innerHTML = tiles.join('');
  }

  function setupStories() {
    const row = document.getElementById('storiesRow');
    if (!row || row.dataset.ready === '1') return;
    row.dataset.ready = '1';
    row.addEventListener('click', (e) => {
      const add = e.target.closest('[data-story-add]');
      if (add) { e.preventDefault(); openStoryCreate(); return; }
      const tile = e.target.closest('[data-story-author]');
      if (tile) {
        e.preventDefault();
        openStoryViewer(parseInt(tile.dataset.storyAuthor, 10), 0);
      }
    });
  }

  async function loadStories() {
    const row = document.getElementById('storiesRow');
    if (!row) return;
    setupStories();
    setupStoryViewer();
    setupStoryCreate();
    if (!currentUser) { renderStories([]); return; }
    try {
      const data = await API.get('/api/stories/');
      renderStories(groupStories(data.stories || []));
    } catch (e) {
      row.innerHTML = '<p class="muted small story-empty-note">Could not load stories.</p>';
    }
  }

  function currentStoryEntry() {
    const group = storyState.authors[storyState.authorIndex];
    if (!group) return null;
    const story = group.stories[storyState.storyIndex];
    if (!story) return null;
    return { group, story };
  }

  function closeStoryViewer(refresh) {
    const viewer = document.getElementById('storyViewer');
    if (!viewer || viewer.hidden) return;
    viewer.hidden = true;
    viewer.classList.remove('is-open', 'is-paused');
    document.body.classList.remove('story-viewer-open');
    const wrap = document.getElementById('storyMediaWrap');
    if (wrap) {
      const vid = wrap.querySelector('video');
      if (vid) { try { vid.pause(); } catch (e) { /* media already disposed */ } }
      wrap.innerHTML = '';
    }
    storyState.paused = false;
    storyState.authorIndex = 0;
    storyState.storyIndex = 0;
    const panel = document.getElementById('storyViewersPanel');
    if (panel) { panel.hidden = true; panel.innerHTML = ''; }
    if (refresh !== false && currentUser) loadStories();
  }

  function setStoryPaused(paused) {
    const viewer = document.getElementById('storyViewer');
    if (!viewer || viewer.hidden) return;
    storyState.paused = !!paused;
    viewer.classList.toggle('is-paused', storyState.paused);
    const vid = document.querySelector('#storyMediaWrap video');
    if (vid) {
      if (storyState.paused) { try { vid.pause(); } catch (e) { /* ignore */ } }
      else { try { const p = vid.play(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ } }
    }
  }

  function renderStoryProgress(group, idx) {
    const bar = document.getElementById('storyProgress');
    if (!bar) return;
    bar.innerHTML = group.stories.map((s, i) => {
      const cls = i < idx ? 'is-done' : (i === idx ? 'is-active' : '');
      return '<span class="story-progress-seg"><span class="story-progress-fill ' + cls + '"></span></span>';
    }).join('');
    const active = bar.querySelector('.story-progress-fill.is-active');
    if (active) {
      const story = group.stories[idx];
      active.style.animationDuration = (story.media_type === 'video' ? 15000 : 5000) + 'ms';
      active.addEventListener('animationend', () => {
        if (!storyState.paused) nextStory();
      });
    }
  }

  function renderStoryViewer() {
    const viewer = document.getElementById('storyViewer');
    if (!viewer || viewer.hidden) return;
    const entry = currentStoryEntry();
    if (!entry) { closeStoryViewer(false); return; }
    const { group, story } = entry;
    const author = story.author || group.author;

    renderStoryProgress(group, storyState.storyIndex);

    const avatar = document.getElementById('storyViewerAvatar');
    if (avatar) {
      avatar.innerHTML = '<img src="' + esc(author.avatar_url || '/static/images/default-avatar.svg') + '" alt="">';
    }
    const nameEl = document.getElementById('storyViewerName');
    if (nameEl) nameEl.textContent = author.username;
    const isOwner = !!story.is_owner;
    const timeEl = document.getElementById('storyViewerTime');
    if (timeEl) {
      timeEl.textContent = fmtTime(story.created_at) + (isOwner ? ' · ' + (story.viewers_count ?? 0) + ' views' : '');
    }

    const wrap = document.getElementById('storyMediaWrap');
    if (wrap) {
      const src = story.media_url || '';
      if (story.media_type === 'video') {
        wrap.innerHTML = '<video class="story-media" src="' + esc(src) + '" playsinline autoplay></video>';
        const vid = wrap.querySelector('video');
        if (vid) {
          vid.addEventListener('ended', () => { if (!storyState.paused) nextStory(); });
          vid.addEventListener('error', () => { wrap.innerHTML = '<p class="story-media-error">This video could not be loaded.</p>'; });
          try {
            const p = vid.play();
            if (p && p.catch) p.catch(() => { vid.controls = true; });
          } catch (e) { vid.controls = true; }
        }
      } else {
        wrap.innerHTML = '<img class="story-media" src="' + esc(src) + '" alt="' + esc(author.username) + ' story">';
        const img = wrap.querySelector('img');
        if (img) img.addEventListener('error', () => { wrap.innerHTML = '<p class="story-media-error">This image could not be loaded.</p>'; });
      }
    }
    const captionEl = document.getElementById('storyViewerCaption');
    if (captionEl) {
      captionEl.textContent = story.caption || '';
      captionEl.hidden = !story.caption;
    }
    const viewersBtn = document.getElementById('storyViewersBtn');
    const delBtn = document.getElementById('storyDeleteBtn');
    if (viewersBtn) {
      viewersBtn.hidden = !isOwner;
      if (isOwner) viewersBtn.textContent = 'Viewers ' + (story.viewers_count ?? 0);
    }
    if (delBtn) delBtn.hidden = !isOwner;
    const panel = document.getElementById('storyViewersPanel');
    if (panel) { panel.hidden = true; panel.innerHTML = ''; }

    if (!story.is_viewed) {
      story.is_viewed = true;
      const storyId = story.id;
      API.postJSON('/api/stories/' + storyId + '/view/', {}).then(res => {
        if (!res || !res.ok) return;
        story.viewers_count = res.viewers_count;
        if (isOwner) {
          const t = document.getElementById('storyViewerTime');
          if (t) t.textContent = fmtTime(story.created_at) + ' · ' + story.viewers_count + ' views';
          const vb = document.getElementById('storyViewersBtn');
          if (vb) vb.textContent = 'Viewers ' + story.viewers_count;
        }
      }).catch(() => { /* view tracking must never block the viewer */ });
    }
  }

  function openStoryViewer(authorIndex, storyIndex) {
    const viewer = document.getElementById('storyViewer');
    if (!viewer || !storyState.authors[authorIndex]) return;
    storyState.authorIndex = authorIndex;
    storyState.storyIndex = storyIndex || 0;
    storyState.paused = false;
    viewer.hidden = false;
    viewer.classList.add('is-open');
    viewer.classList.remove('is-paused');
    document.body.classList.add('story-viewer-open');
    renderStoryViewer();
  }

  function nextStory() {
    const current = storyState.authors[storyState.authorIndex];
    if (!current) { closeStoryViewer(); return; }
    if (storyState.storyIndex < current.stories.length - 1) {
      storyState.storyIndex += 1;
      renderStoryViewer();
      return;
    }
    if (storyState.authorIndex < storyState.authors.length - 1) {
      storyState.authorIndex += 1;
      storyState.storyIndex = 0;
      renderStoryViewer();
      return;
    }
    closeStoryViewer();
  }

  function prevStory() {
    const current = storyState.authors[storyState.authorIndex];
    if (!current) return;
    if (storyState.storyIndex > 0) {
      storyState.storyIndex -= 1;
    } else if (storyState.authorIndex > 0) {
      storyState.authorIndex -= 1;
      const prev = storyState.authors[storyState.authorIndex];
      storyState.storyIndex = Math.max(0, prev.stories.length - 1);
    }
    renderStoryViewer();
  }

  async function deleteCurrentStory() {
    const entry = currentStoryEntry();
    if (!entry || !entry.story.is_owner) return;
    if (!window.confirm('Delete this story?')) return;
    try {
      await API.del('/api/stories/' + entry.story.id + '/');
      closeStoryViewer(false);
      toast('Story deleted.', 'success');
      loadStories();
    } catch (e) {
      toast((e.data && e.data.error) || e.message || 'Could not delete story.', 'error');
    }
  }

  async function toggleStoryViewers() {
    const entry = currentStoryEntry();
    const panel = document.getElementById('storyViewersPanel');
    if (!entry || !panel) return;
    if (!panel.hidden) { panel.hidden = true; panel.innerHTML = ''; return; }
    panel.hidden = false;
    panel.innerHTML = '<p class="muted small">Loading viewers…</p>';
    try {
      const data = await API.get('/api/stories/' + entry.story.id + '/viewers/');
      const viewers = data.viewers || [];
      panel.innerHTML =
        '<div class="story-viewers-head"><strong>' + (data.viewers_count ?? viewers.length) + ' viewers</strong><button type="button" class="icon-btn" id="storyViewersCloseBtn" aria-label="Close viewers">×</button></div>' +
        (viewers.length
          ? '<ul class="story-viewers-list">' + viewers.map(v =>
              '<li><span class="avatar avatar-xs"><img src="' + esc(v.avatar_url || '/static/images/default-avatar.svg') + '" alt=""></span><span>' + esc(v.username) + '</span><span class="muted small">' + esc(fmtTime(v.viewed_at)) + '</span></li>'
            ).join('') + '</ul>'
          : '<p class="muted small">No viewers yet.</p>');
      const closeBtn = document.getElementById('storyViewersCloseBtn');
      if (closeBtn) closeBtn.addEventListener('click', () => { panel.hidden = true; panel.innerHTML = ''; });
    } catch (e) {
      panel.innerHTML = '<p class="muted small">Could not load viewers.</p>';
    }
  }

  function setupStoryViewer() {
    const viewer = document.getElementById('storyViewer');
    if (!viewer || viewer.dataset.ready === '1') return;
    viewer.dataset.ready = '1';
    const closeBtn = document.getElementById('storyCloseBtn');
    if (closeBtn) closeBtn.addEventListener('click', () => closeStoryViewer());
    viewer.querySelectorAll('[data-story-close]').forEach(el => el.addEventListener('click', () => closeStoryViewer()));
    const prevBtn = document.getElementById('storyPrevBtn');
    if (prevBtn) prevBtn.addEventListener('click', (e) => { e.stopPropagation(); prevStory(); });
    const nextBtn = document.getElementById('storyNextBtn');
    if (nextBtn) nextBtn.addEventListener('click', (e) => { e.stopPropagation(); nextStory(); });
    const delBtn = document.getElementById('storyDeleteBtn');
    if (delBtn) delBtn.addEventListener('click', deleteCurrentStory);
    const viewersBtn = document.getElementById('storyViewersBtn');
    if (viewersBtn) viewersBtn.addEventListener('click', toggleStoryViewers);
    const stage = document.getElementById('storyViewerStage');
    if (stage) {
      stage.addEventListener('click', (e) => {
        if (e.target.closest('button') || e.target.closest('#storyViewersPanel')) return;
        const rect = stage.getBoundingClientRect();
        const x = e.clientX - rect.left;
        if (x < rect.width * 0.32) prevStory();
        else if (x > rect.width * 0.68) nextStory();
        else setStoryPaused(!storyState.paused);
      });
    }
    document.addEventListener('keydown', (e) => {
      if (viewer.hidden) return;
      if (e.key === 'Escape') { closeStoryViewer(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); nextStory(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); prevStory(); }
      else if (e.key === ' ') { e.preventDefault(); setStoryPaused(!storyState.paused); }
    });
    if (stage) {
      let touchStart = null;
      let pausedByTouch = false;
      const isInteractiveTouch = (target) => !!(target && target.closest && target.closest('button, a, #storyViewersPanel'));
      stage.addEventListener('touchstart', (e) => {
        pausedByTouch = false;
        if (e.touches.length !== 1) { touchStart = null; return; }
        const t = e.touches[0];
        touchStart = { x: t.clientX, y: t.clientY };
        if (isInteractiveTouch(e.target) || storyState.paused) return;
        pausedByTouch = true;
        setStoryPaused(true);
      }, { passive: true });
      stage.addEventListener('touchend', (e) => {
        if (!touchStart) return;
        const t = e.changedTouches[0];
        const dx = t.clientX - touchStart.x;
        const dy = t.clientY - touchStart.y;
        touchStart = null;
        if (isInteractiveTouch(e.target)) {
          if (pausedByTouch && !viewer.hidden) setStoryPaused(false);
          pausedByTouch = false;
          return;
        }
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          if (dx < 0) nextStory(); else prevStory();
        } else if (dy > 60 && dy > Math.abs(dx) * 1.2) {
          pausedByTouch = false;
          closeStoryViewer();
          return;
        }
        if (pausedByTouch && !viewer.hidden) setStoryPaused(false);
        pausedByTouch = false;
      }, { passive: true });
      stage.addEventListener('touchcancel', () => {
        touchStart = null;
        if (pausedByTouch && !viewer.hidden) setStoryPaused(false);
        pausedByTouch = false;
      }, { passive: true });
    }
  }

  function revokeStoryPreview() {
    if (!storyState.objectUrl) return;
    try { URL.revokeObjectURL(storyState.objectUrl); } catch (e) { /* ignore */ }
    storyState.objectUrl = '';
  }

  function openStoryCreate() {
    if (!currentUser) { window.location.href = '/login/?next=/feed/'; return; }
    const modal = document.getElementById('storyCreateModal');
    if (!modal) return;
    const form = document.getElementById('storyCreateForm');
    if (form) form.reset();
    revokeStoryPreview();
    const preview = document.getElementById('storyPreviewWrap');
    if (preview) { preview.hidden = true; preview.innerHTML = ''; }
    const err = document.getElementById('storyCreateError');
    if (err) err.textContent = '';
    const prog = document.getElementById('storyUploadProgress');
    if (prog) prog.hidden = true;
    const bar = document.getElementById('storyUploadBar');
    if (bar) bar.style.width = '0%';
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    const input = document.getElementById('storyMediaInput');
    if (input) input.focus();
  }

  function closeStoryCreate() {
    const modal = document.getElementById('storyCreateModal');
    if (!modal) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    revokeStoryPreview();
    if (storyState.uploadXhr) {
      try { storyState.uploadXhr.abort(); } catch (e) { /* ignore */ }
      storyState.uploadXhr = null;
    }
    const submit = document.getElementById('storySubmitBtn');
    if (submit) { submit.disabled = false; submit.textContent = 'Share story'; }
  }

  function submitStoryForm() {
    const form = document.getElementById('storyCreateForm');
    const err = document.getElementById('storyCreateError');
    const submit = document.getElementById('storySubmitBtn');
    const input = document.getElementById('storyMediaInput');
    if (!form || !input) return;
    if (err) err.textContent = '';
    if (!input.files || !input.files[0]) {
      if (err) err.textContent = 'Choose a photo or video for your story.';
      return;
    }
    if (storyState.uploadXhr) return;
    const progress = document.getElementById('storyUploadProgress');
    const bar = document.getElementById('storyUploadBar');
    if (progress) progress.hidden = false;
    if (bar) bar.style.width = '0%';
    if (submit) { submit.disabled = true; submit.textContent = 'Sharing…'; }
    const xhr = new XMLHttpRequest();
    storyState.uploadXhr = xhr;
    xhr.open('POST', '/api/stories/create/');
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-CSRFToken', API.getCookie('csrftoken'));
    xhr.upload.onprogress = (ev) => {
      if (!ev.lengthComputable || !bar) return;
      bar.style.width = Math.max(2, Math.min(99, Math.round((ev.loaded / ev.total) * 100))) + '%';
    };
    xhr.onload = () => {
      storyState.uploadXhr = null;
      let data = {};
      try { data = JSON.parse(xhr.responseText || '{}'); } catch (e2) { data = {}; }
      const modal = document.getElementById('storyCreateModal');
      if (!modal || !modal.classList.contains('open')) return;
      if (xhr.status >= 200 && xhr.status < 300) {
        if (bar) bar.style.width = '100%';
        closeStoryCreate();
        toast('Your story was shared.', 'success');
        loadStories();
      } else {
        if (bar) bar.style.width = '0%';
        if (err) err.textContent = data.error || 'Could not share your story.';
        if (progress) progress.hidden = true;
        if (submit) { submit.disabled = false; submit.textContent = 'Share story'; }
      }
    };
    xhr.onerror = () => {
      storyState.uploadXhr = null;
      if (err) err.textContent = 'Upload failed. Check your connection and try again.';
      if (progress) progress.hidden = true;
      if (submit) { submit.disabled = false; submit.textContent = 'Share story'; }
    };
    xhr.onabort = () => {
      storyState.uploadXhr = null;
      if (submit) { submit.disabled = false; submit.textContent = 'Share story'; }
    };
    xhr.send(new FormData(form));
  }

  function setupStoryCreate() {
    const modal = document.getElementById('storyCreateModal');
    if (!modal || modal.dataset.ready === '1') return;
    modal.dataset.ready = '1';
    modal.querySelectorAll('[data-story-create-close]').forEach(btn => btn.addEventListener('click', closeStoryCreate));
    const input = document.getElementById('storyMediaInput');
    if (input) {
      input.addEventListener('change', () => {
        const file = input.files && input.files[0];
        const preview = document.getElementById('storyPreviewWrap');
        const err = document.getElementById('storyCreateError');
        if (err) err.textContent = '';
        revokeStoryPreview();
        if (!preview) return;
        preview.innerHTML = '';
        if (!file) { preview.hidden = true; return; }
        storyState.objectUrl = URL.createObjectURL(file);
        if ((file.type || '').indexOf('video/') === 0) {
          preview.innerHTML = '<video class="story-preview-media" src="' + esc(storyState.objectUrl) + '" controls muted playsinline></video>';
        } else {
          preview.innerHTML = '<img class="story-preview-media" src="' + esc(storyState.objectUrl) + '" alt="Story preview">';
        }
        preview.hidden = false;
      });
    }
    const form = document.getElementById('storyCreateForm');
    if (form) form.addEventListener('submit', (e) => { e.preventDefault(); submitStoryForm(); });
  }

  async function loadAside() {
    const profileEl = document.getElementById('asideProfile');
    const suggEl = document.getElementById('asideSuggestions');
    if (profileEl) {
      if (currentUser) {
        profileEl.innerHTML =
          '<div class="aside-profile-top">' +
            avatarHTML(currentUser, 'avatar-md') +
            '<div class="aside-profile-meta">' +
              '<a class="aside-profile-name" href="/u/' + esc(encodeURIComponent(currentUser.username)) + '/">' + esc(currentUser.username) + '</a>' +
              '<p class="aside-profile-handle">' + esc(currentUser.bio ? currentUser.bio : 'No bio yet.') + '</p>' +
            '</div>' +
          '</div>' +
          '<div class="aside-stats">' +
            '<div class="aside-stat"><strong>' + (currentUser.posts_count ?? 0) + '</strong><span>Posts</span></div>' +
            '<div class="aside-stat"><strong>' + (currentUser.followers_count ?? 0) + '</strong><span>Followers</span></div>' +
            '<div class="aside-stat"><strong>' + (currentUser.following_count ?? 0) + '</strong><span>Following</span></div>' +
          '</div>' +
          '<a class="btn btn-secondary btn-small" href="/u/' + esc(encodeURIComponent(currentUser.username)) + '/">View profile</a>';
      } else {
        profileEl.innerHTML = '<p class="muted">Sign in to share posts and follow people.</p><a class="btn btn-primary btn-small" href="/login/">Sign in</a>';
      }
    }
    if (suggEl) {
      try {
        const data = await API.get('/api/users/');
        let users = (data.users || []).filter(u => !u.is_self).slice(0, 4);
        if (users.length === 0) {
          suggEl.innerHTML = '<p class="muted small">No people to show yet.</p>';
        } else {
          suggEl.innerHTML = users.map(u => (
            '<div class="suggestion-item">' +
              '<div class="suggestion-left">' +
                avatarHTML(u, 'avatar-sm') +
                '<div class="suggestion-meta-wrap">' +
                  '<a class="suggestion-name" href="/u/' + esc(encodeURIComponent(u.username)) + '/">' + esc(u.username) + '</a>' +
                  '<span class="suggestion-meta">' + esc(u.followers_count) + ' followers · ' + esc(u.posts_count || 0) + ' posts</span>' +
                '</div>' +
              '</div>' +
              (currentUser ? '<button class="btn btn-secondary btn-small follow-btn" data-follow-user="' + esc(u.username) + '" data-following="' + (u.is_following ? '1' : '0') + '">' + (u.is_following ? 'Following' : 'Follow') + '</button>' : '<a class="btn btn-secondary btn-small" href="/u/' + esc(encodeURIComponent(u.username)) + '/">View</a>') +
            '</div>'
          )).join('');
          suggEl.querySelectorAll('[data-follow-user]').forEach(btn => {
            btn.addEventListener('click', () => toggleFollow(btn.dataset.followUser, btn));
          });
        }
      } catch (e) {
        suggEl.innerHTML = '<p class="muted small">Could not load suggestions.</p>';
      }
    }
    loadTrendingTopics();
  }

  async function loadTrendingTopics() {
    const el = document.getElementById('trendingTopics');
    if (!el) return;
    try {
      const data = await API.get('/api/posts/?page=1&filter=popular');
      const posts = (data.posts || []);
      const counts = {};
      posts.forEach(p => {
        const text = (p.content || '');
        const tags = text.match(/#[A-Za-z0-9_]+/g) || [];
        tags.forEach(t => { const k = t.toLowerCase(); counts[k] = (counts[k] || 0) + 1; });
      });
      let tags = Object.keys(counts).sort((a,b) => counts[b]-counts[a]).slice(0,5).map(k => ({ tag: k, count: counts[k] }));
      if (!tags.length) {
        tags = [
          { tag: '#connectly', count: posts.length || 1 },
          { tag: '#photography', count: Math.max(1, Math.floor(posts.length/2)) },
          { tag: '#design', count: Math.max(1, Math.floor(posts.length/3)) },
          { tag: '#moments', count: Math.max(1, Math.floor(posts.length/4)) }
        ].slice(0,4);
      }
      el.innerHTML = tags.map(t => (
        '<a class="trending-item" href="/discover/?q=' + encodeURIComponent(t.tag.replace('#','')) + '">' +
          '<span class="trending-tag">' + esc(t.tag) + '</span>' +
          '<span class="trending-count">' + esc(String(t.count)) + ' posts</span>' +
        '</a>'
      )).join('');
    } catch (e) {
      el.innerHTML = '<p class="muted small">Could not load topics.</p>';
    }
  }

  async function toggleFollow(username, btn) {
    if (!currentUser) { window.location.href = '/login/'; return; }
    btn.disabled = true;
    try {
      const data = await API.postJSON('/api/users/' + encodeURIComponent(username) + '/follow/', {});
      btn.dataset.following = data.following ? '1' : '0';
      btn.textContent = data.following ? 'Following' : 'Follow';
      btn.className = 'btn btn-small follow-btn ' + (data.following ? 'btn-secondary' : 'btn-primary');
      toast(data.following ? 'You are now following @' + username : 'Unfollowed @' + username);
      // refresh profile/aside counts if on those pages
      if (page.type === 'profile') loadProfile();
      if (page.type === 'feed') loadAside();
    } catch (e) {
      toast(e.message || 'Could not update follow.', 'error');
    } finally {
      btn.disabled = false;
    }
  }
  // ---------- auth pages ----------
  function initLogin() {
    const form = document.getElementById('loginForm');
    if (!form) return;
    const err = document.getElementById('loginError');
    const btn = document.getElementById('loginBtn');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.textContent = '';
      const username = document.getElementById('loginUsername').value.trim();
      const password = document.getElementById('loginPassword').value;
      if (!username || !password) { err.textContent = 'Please enter your username/email and password.'; return; }
      setBtnLoading(btn, true, 'Signing in...');
      try {
        await API.postJSON('/api/login/', { username, password });
        window.location.href = '/feed/';
      } catch (ex) {
        err.textContent = (ex.data && ex.data.error) || ex.message || 'Could not sign in.';
      } finally {
        setBtnLoading(btn, false, 'Sign in');
      }
    });
  }

  function initRegister() {
    const form = document.getElementById('registerForm');
    if (!form) return;
    const err = document.getElementById('registerError');
    const btn = document.getElementById('registerBtn');
    const fieldErr = (name, msg) => { const el = document.getElementById('err-' + name); if (el) el.textContent = msg || ''; };
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.textContent = '';
      ['username','email','password','confirm_password'].forEach(n => fieldErr(n, ''));
      const payload = {
        username: document.getElementById('regUsername').value.trim(),
        email: document.getElementById('regEmail').value.trim(),
        password: document.getElementById('regPassword').value,
        confirm_password: document.getElementById('regConfirm').value,
      };
      setBtnLoading(btn, true, 'Creating account...');
      try {
        await API.postJSON('/api/register/', payload);
        window.location.href = '/feed/';
      } catch (ex) {
        const data = ex.data || {};
        if (data.errors) {
          Object.keys(data.errors).forEach(k => fieldErr(k, data.errors[k]));
        }
        err.textContent = data.error || (!data.errors ? (ex.message || 'Could not create account.') : '');
      } finally {
        setBtnLoading(btn, false, 'Create account');
      }
    });
  }
  // ---------- profile ----------
  let profileState = { tab: 'posts', posts: [] };

  function isVideoPost(post) {
    return post.media_type === 'video' || (!!post.video_url && !post.image_url);
  }

  function profilePostCardHTML(post) {
    const isVideo = isVideoPost(post);
    const label = isVideo ? 'View video post' : (post.image_url ? 'View photo post' : 'View post');
    let media;
    if (post.image_url) {
      media = '<img src="' + esc(post.image_url) + '" alt="Post image" loading="lazy">';
    } else if (isVideo && post.video_url) {
      media = '<video src="' + esc(post.video_url) + '#t=0.1" preload="metadata" muted playsinline></video>';
    } else {
      const text = esc(post.content_preview || 'Post');
      media = '<div class="profile-grid-text"><span>' + text + '</span></div>';
    }
    const play = isVideo ? '<span class="profile-grid-play" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5L8 5.5Z"/></svg></span>' : '';
    return '<a class="profile-grid-item" href="/posts/' + post.id + '/" aria-label="' + label + '">' +
      media +
      play +
      '<div class="profile-grid-overlay">' +
        '<span class="profile-grid-stat"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21s-7.5-4.35-10.2-8.7C.33 9.96 1.1 7.1 3.34 5.34A5.4 5.4 0 0 1 12 6.24a5.4 5.4 0 0 1 8.66-.9c2.24 1.76 3.01 4.62 1.54 6.96C19.5 16.65 12 21 12 21Z"/></svg>' + post.likes_count + '</span>' +
        '<span class="profile-grid-stat"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10Z"/></svg>' + post.comments_count + '</span>' +
      '</div>' +
    '</a>';
  }

  function renderProfileGrid() {
    const grid = document.getElementById('profilePostsGrid');
    if (!grid) return;
    const posts = profileState.posts || [];
    const shown = profileState.tab === 'videos' ? posts.filter(isVideoPost) : posts;
    document.querySelectorAll('[data-profile-tab]').forEach(btn => {
      const on = btn.dataset.profileTab === profileState.tab;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (!shown.length) {
      const self = currentUser && page.profileUsername && currentUser.username.toLowerCase() === page.profileUsername.toLowerCase();
      grid.innerHTML = profileState.tab === 'videos'
        ? '<div class="empty-state" style="grid-column:1/-1;"><h3>No videos yet</h3><p>' + (self ? 'Share a video from the feed and it will show up here.' : 'This user has not posted any videos yet.') + '</p></div>'
        : '<div class="empty-state" style="grid-column:1/-1;"><h3>No posts yet</h3><p>' + (self ? 'Share your first post from the feed.' : 'This user has not posted anything yet.') + '</p></div>';
      return;
    }
    grid.innerHTML = shown.map(profilePostCardHTML).join('');
  }

  function initProfileTabs() {
    document.querySelectorAll('[data-profile-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        profileState.tab = btn.dataset.profileTab === 'videos' ? 'videos' : 'posts';
        renderProfileGrid();
      });
    });
  }

  let followListReturnFocus = null;
  function closeFollowList() {
    const modal = document.getElementById('followListModal');
    if (!modal) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    if (followListReturnFocus && document.contains(followListReturnFocus)) followListReturnFocus.focus();
    followListReturnFocus = null;
  }

  async function openFollowList(kind) {
    const modal = document.getElementById('followListModal');
    if (!modal) return;
    const title = document.getElementById('followListTitle');
    const body = document.getElementById('followListBody');
    if (title) title.textContent = kind === 'followers' ? 'Followers' : 'Following';
    if (body) body.innerHTML = '<p class="muted">Loadingâ€¦</p>';
    followListReturnFocus = document.activeElement;
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    const closeBtn = document.getElementById('closeFollowListBtn');
    if (closeBtn) closeBtn.focus();
    try {
      const data = await API.get('/api/users/' + encodeURIComponent(page.profileUsername) + '/' + kind + '/');
      const users = data.users || [];
      if (!users.length) {
        body.innerHTML = '<div class="empty-state" style="padding:22px 10px;"><h3>' + (kind === 'followers' ? 'No followers yet' : 'Not following anyone yet') + '</h3><p>' + (kind === 'followers' ? 'When people follow this profile, they will appear here.' : 'Accounts this profile follows will appear here.') + '</p></div>';
        return;
      }
      body.innerHTML = users.map(u => {
        const action = u.is_self
          ? '<span class="muted small">You</span>'
          : (currentUser
              ? '<button class="btn btn-small ' + (u.is_following ? 'btn-secondary' : 'btn-primary') + '" type="button" data-follow-list-user="' + esc(u.username) + '" data-following="' + (u.is_following ? '1' : '0') + '">' + (u.is_following ? 'Following' : 'Follow') + '</button>'
              : '<a class="btn btn-secondary btn-small" href="/login/">Sign in</a>');
        return '<div class="follow-list-item">' +
          '<a class="follow-list-user" href="/u/' + esc(encodeURIComponent(u.username)) + '/">' +
            avatarHTML(u, 'avatar-sm') +
            '<span class="follow-list-meta"><span class="follow-list-name">' + esc(u.username) + '</span><span class="follow-list-bio">' + esc(u.bio || 'No bio yet.') + '</span></span>' +
          '</a>' + action +
        '</div>';
      }).join('');
      body.querySelectorAll('[data-follow-list-user]').forEach(btn => {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          try {
            const res = await API.postJSON('/api/users/' + encodeURIComponent(btn.dataset.followListUser) + '/follow/', {});
            btn.dataset.following = res.following ? '1' : '0';
            btn.textContent = res.following ? 'Following' : 'Follow';
            btn.className = 'btn btn-small ' + (res.following ? 'btn-secondary' : 'btn-primary');
          } catch (e) {
            toast(e.message || 'Could not update follow.', 'error');
          } finally { btn.disabled = false; }
        });
      });
    } catch (e) {
      body.innerHTML = '<div class="empty-state" style="padding:22px 10px;"><h3>Could not load list</h3><p>' + esc(e.message || 'Try again.') + '</p></div>';
    }
  }

  function initFollowListModal() {
    const modal = document.getElementById('followListModal');
    if (!modal) return;
    const closeBtn = document.getElementById('closeFollowListBtn');
    const backdrop = document.getElementById('followListBackdrop');
    if (closeBtn) closeBtn.addEventListener('click', closeFollowList);
    if (backdrop) backdrop.addEventListener('click', closeFollowList);
  }

  async function loadProfile() {
    const hero = document.getElementById('profileHero');
    const grid = document.getElementById('profilePostsGrid');
    if (!hero) return;
    try {
      const data = await API.get('/api/users/' + encodeURIComponent(page.profileUsername) + '/');
      const p = data.profile;
      const isSelf = currentUser && currentUser.username.toLowerCase() === p.username.toLowerCase();
      const followBtn = (!isSelf && currentUser)
        ? '<button class="btn ' + (p.is_following ? 'btn-secondary' : 'btn-primary') + '" id="profileFollowBtn" type="button" data-following="' + (p.is_following ? '1' : '0') + '">' + (p.is_following ? 'Following' : 'Follow') + '</button>'
        : (!currentUser ? '<a class="btn btn-primary" href="/login/">Sign in to follow</a>' : '');
      const messageBtn = (!isSelf && currentUser)
        ? '<a class="btn btn-secondary" href="/messages/?username=' + encodeURIComponent(p.username) + '">Message</a>'
        : '';
      const editBtn = isSelf ? '<button class="btn btn-primary" id="editProfileBtn" type="button">Edit profile</button>' : '';
      const settingsLink = isSelf
        ? '<a class="profile-top-icon" href="/settings/" aria-label="Settings"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="3.2" stroke="currentColor" stroke-width="1.7"/><path d="M19 12a7 7 0 0 0-.1-1l2.1-1.6-1.8-3.1-2.5 1a7.2 7.2 0 0 0-1.7-1l-.4-2.6h-3.6l-.4 2.6c-.6.2-1.2.6-1.7 1l-2.5-1-1.8 3.1L5.1 11a7 7 0 0 0 0 2l-2.1 1.6 1.8 3.1 2.5-1c.5.4 1.1.8 1.7 1l.4 2.6h3.6l.4-2.6c.6-.2 1.2-.6 1.7-1l2.5 1 1.8-3.1L18.9 13c.1-.3.1-.7.1-1Z" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg></a>'
        : '';
      const reportBtn = (!isSelf && currentUser)
        ? '<button class="btn btn-ghost btn-small profile-report-link" type="button" id="profileReportBtn">Report</button>'
        : '';

      hero.innerHTML =
        '<div class="profile-topbar">' +
          '<span class="profile-topbar-name">' + esc(p.username) + '</span>' +
          '<div class="profile-topbar-actions">' +
            '<a class="profile-top-icon" href="/saved/" aria-label="Saved posts"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 4.5h12a1 1 0 0 1 1 1V20l-7-4.2L5 20V5.5a1 1 0 0 1 1-1Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg></a>' +
            settingsLink +
          '</div>' +
        '</div>' +
        '<div class="profile-top">' +
          '<div class="profile-avatar-wrap">' + avatarHTML(p, 'avatar-lg') + '</div>' +
          '<div class="profile-stats">' +
            '<div class="profile-stat"><strong>' + p.posts_count + '</strong><span>Posts</span></div>' +
            '<button class="profile-stat profile-stat-btn" type="button" data-follow-list="followers" aria-label="View followers"><strong id="profileFollowersCount">' + p.followers_count + '</strong><span>Followers</span></button>' +
            '<button class="profile-stat profile-stat-btn" type="button" data-follow-list="following" aria-label="View following"><strong id="profileFollowingCount">' + p.following_count + '</strong><span>Following</span></button>' +
          '</div>' +
        '</div>' +
        '<div class="profile-identity">' +
          '<h1 class="profile-username">' + esc(p.username) + '</h1>' +
          '<p class="profile-bio ' + (p.bio ? '' : 'empty') + '">' + (p.bio ? esc(p.bio) : 'No bio yet.') + '</p>' +
        '</div>' +
        '<div class="profile-actions">' + editBtn + followBtn + messageBtn + reportBtn + '</div>';

      hero.querySelectorAll('[data-follow-list]').forEach(btn => {
        btn.addEventListener('click', () => openFollowList(btn.dataset.followList));
      });

      const fb = document.getElementById('profileFollowBtn');
      if (fb) fb.addEventListener('click', async () => {
        fb.disabled = true;
        try {
          const res = await API.postJSON('/api/users/' + encodeURIComponent(p.username) + '/follow/', {});
          fb.dataset.following = res.following ? '1' : '0';
          fb.textContent = res.following ? 'Following' : 'Follow';
          fb.className = 'btn ' + (res.following ? 'btn-secondary' : 'btn-primary');
          const fc = document.getElementById('profileFollowersCount');
          if (fc) fc.textContent = res.followers_count;
          toast(res.following ? 'Following @' + p.username : 'Unfollowed @' + p.username);
        } catch (e) {
          toast(e.message || 'Could not update follow.', 'error');
        } finally { fb.disabled = false; }
      });

      const eb = document.getElementById('editProfileBtn');
      if (eb) eb.addEventListener('click', () => openEditProfile(p));
      const rb = document.getElementById('profileReportBtn');
      if (rb) rb.addEventListener('click', () => openReport('user', p.username, 'Report @' + p.username));

      profileState.posts = p.posts || [];
      renderProfileGrid();
      document.title = p.username + ' \u00B7 Connectly';
    } catch (e) {
      hero.innerHTML = '<div class="empty-state"><h3>Profile not found</h3><p>We could not find this profile.</p><a class="btn btn-secondary" href="/discover/" style="margin-top:14px;">Discover people</a></div>';
      if (grid) grid.innerHTML = '';
    }
  }

  function openEditProfile(p) {
    const modal = document.getElementById('editProfileModal');
    const bio = document.getElementById('editBio');
    const count = document.getElementById('bioCharCount');
    const err = document.getElementById('editProfileError');
    const preview = document.getElementById('editAvatarPreview');
    const fileInput = document.getElementById('editAvatar');
    const remove = document.getElementById('removeAvatar');
    const username = document.getElementById('editUsername');
    bio.value = p.bio || '';
    count.textContent = String(bio.value.length);
    err.textContent = '';
    if (username) username.value = p.username || '';
    if (fileInput) fileInput.value = '';
    if (remove) remove.checked = false;
    if (preview) preview.src = p.avatar_url || '/static/images/default-avatar.svg';
    modalReturnFocus = document.activeElement;
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    if (bio) bio.focus();
  }
  function closeEditProfile() {
    const modal = document.getElementById('editProfileModal');
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    if (modalReturnFocus && document.contains(modalReturnFocus)) modalReturnFocus.focus();
    modalReturnFocus = null;
  }

  function initEditProfile() {
    const modal = document.getElementById('editProfileModal');
    if (!modal) return;
    const close = closeEditProfile;
    document.getElementById('closeEditProfileBtn').addEventListener('click', close);
    document.getElementById('cancelEditProfileBtn').addEventListener('click', close);
    document.getElementById('editProfileBackdrop').addEventListener('click', close);
    const bio = document.getElementById('editBio');
    const count = document.getElementById('bioCharCount');
    const avatarInput = document.getElementById('editAvatar');
    const preview = document.getElementById('editAvatarPreview');
    const remove = document.getElementById('removeAvatar');
    bio.addEventListener('input', () => { count.textContent = String(bio.value.length); });
    if (avatarInput) {
      avatarInput.addEventListener('change', () => {
        const file = avatarInput.files && avatarInput.files[0];
        if (!file) return;
        if (!file.type.startsWith('image/')) {
          document.getElementById('editProfileError').textContent = 'Please choose a valid image file.';
          avatarInput.value = '';
          return;
        }
        if (file.size > 5 * 1024 * 1024) {
          document.getElementById('editProfileError').textContent = 'Image must be 5MB or smaller.';
          avatarInput.value = '';
          return;
        }
        document.getElementById('editProfileError').textContent = '';
        if (remove) remove.checked = false;
        if (preview) preview.src = URL.createObjectURL(file);
      });
    }
    if (remove) {
      remove.addEventListener('change', () => {
        if (remove.checked) {
          if (avatarInput) avatarInput.value = '';
          if (preview) preview.src = '/static/images/default-avatar.svg';
        } else if (currentUser && preview) {
          preview.src = currentUser.avatar_url || '/static/images/default-avatar.svg';
        }
      });
    }
    const form = document.getElementById('editProfileForm');
    const err = document.getElementById('editProfileError');
    const btn = document.getElementById('saveProfileBtn');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.textContent = '';
      const fd = new FormData();
      const oldUsername = currentUser ? currentUser.username : '';
      const usernameInput = document.getElementById('editUsername');
      const newUsername = usernameInput ? usernameInput.value.trim() : '';
      if (usernameInput && (newUsername.length < 3 || newUsername.length > 30 || !/^[\p{L}\p{N}_.]+$/u.test(newUsername))) {
        err.textContent = (newUsername.length < 3 || newUsername.length > 30)
          ? 'Username must be 3-30 characters.'
          : 'Use letters, numbers, dots, or underscores.';
        usernameInput.focus();
        return;
      }
      if (usernameInput) fd.append('username', newUsername);
      fd.append('bio', bio.value.trim());
      const file = avatarInput && avatarInput.files && avatarInput.files[0];
      if (file) fd.append('profile_image', file);
      if (remove && remove.checked) fd.append('remove_avatar', '1');
      setBtnLoading(btn, true, 'Saving...');
      try {
        const data = await API.postForm('/api/profile/update/', fd);
        currentUser = data.user;
        // keep the URL/profile in sync when the username itself changed
        if (oldUsername && currentUser.username.toLowerCase() !== oldUsername.toLowerCase() &&
            page.type === 'profile' && page.profileUsername && page.profileUsername.toLowerCase() === oldUsername.toLowerCase()) {
          page.profileUsername = currentUser.username;
          if (window.history && history.replaceState) {
            history.replaceState(null, '', '/u/' + encodeURIComponent(currentUser.username) + '/');
          }
        }
        close();
        toast('Profile updated.', 'success');
        renderHeader();
        const composerAvatar = document.getElementById('composerAvatar');
        if (composerAvatar && currentUser) {
          composerAvatar.innerHTML = '<img src="' + esc(currentUser.avatar_url) + '" alt="' + esc(currentUser.username) + ' avatar" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'flex\'"><span class="avatar-fallback" style="display:none">' + esc(currentUser.username.charAt(0).toUpperCase()) + '</span>';
        }
        await loadProfile();
        refreshNotifBadge();
      } catch (ex) {
        const data = ex.data || {};
        let msg = data.error || ex.message || 'Could not update profile.';
        if (data.errors) {
          const first = Object.keys(data.errors).map(k => data.errors[k]).filter(Boolean)[0];
          if (first) msg = first;
        }
        err.textContent = msg;
      } finally {
        setBtnLoading(btn, false, 'Save changes');
      }
    });
  }
  // ---------- discover ----------
  function userCardsHTML(users) {
    return users.map(u => {
      const isSelf = currentUser && currentUser.username.toLowerCase() === u.username.toLowerCase();
      const action = isSelf
        ? '<a class="btn btn-secondary btn-small btn-full" href="/u/' + esc(encodeURIComponent(u.username)) + '/">Your profile</a>'
        : (currentUser
            ? '<button class="btn btn-small btn-full ' + (u.is_following ? 'btn-secondary' : 'btn-primary') + '" type="button" data-follow-user="' + esc(u.username) + '" data-following="' + (u.is_following ? '1' : '0') + '">' + (u.is_following ? 'Following' : 'Follow') + '</button>'
            : '<a class="btn btn-secondary btn-small btn-full" href="/login/">Sign in to follow</a>');
      return '<div class="card discover-user-card">' +
          avatarHTML(u, 'avatar-lg') +
          '<a class="discover-user-name" href="/u/' + esc(encodeURIComponent(u.username)) + '/">' + esc(u.username) + '</a>' +
          '<p class="discover-user-bio">' + esc(u.bio || 'No bio yet.') + '</p>' +
          '<div class="discover-user-stats"><span>' + u.posts_count + ' posts</span><span>' + u.followers_count + ' followers</span></div>' +
          '<div style="width:100%;margin-top:auto;">' + action + '</div>' +
      '</div>';
    }).join('');
  }

  function bindFollowButtons(container) {
    if (!container) return;
    container.querySelectorAll('[data-follow-user]').forEach(btn => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', async () => {
        if (!currentUser) { window.location.href = '/login/'; return; }
        btn.disabled = true;
        try {
          const res = await API.postJSON('/api/users/' + encodeURIComponent(btn.dataset.followUser) + '/follow/', {});
          btn.dataset.following = res.following ? '1' : '0';
          btn.textContent = res.following ? 'Following' : 'Follow';
          const baseCls = btn.classList.contains('btn-full') ? 'btn btn-small btn-full ' : 'btn btn-small ';
          btn.className = baseCls + (res.following ? 'btn-secondary' : 'btn-primary');
        } catch (e) {
          toast(e.message || 'Could not update follow.', 'error');
        } finally { btn.disabled = false; }
      });
    });
  }

  function discoverPostTileHTML(post) {
    const isVideo = post.media_type === 'video' || (!!post.video_url && !post.image_url);
    const img = post.image_url || '';
    const authorName = post.user ? post.user.username : 'user';
    const label = 'Open post by ' + esc(authorName);
    const author = '<div class="discover-post-author">' +
        avatarHTML(post.user, 'avatar-xs') +
        '<span class="discover-post-author-name">' + esc(authorName) + '</span>' +
        '<span class="discover-post-bookmark" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M6.5 4.5h11a1 1 0 0 1 1 1V20l-6.5-3.9L5.5 20V5.5a1 1 0 0 1 1-1Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg></span>' +
      '</div>';
    let media;
    if (isVideo) {
      const poster = img
        ? '<img class="discover-post-media" src="' + esc(img) + '" alt="" loading="lazy" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'flex\'">'
        : '';
      const fallback = '<div class="discover-post-fallback"' + (img ? ' style="display:none"' : '') + '><svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m8 6 10 6-10 6V6Z"/></svg><span>Video</span></div>';
      media = '<div class="discover-post-media-wrap">' + poster + fallback + '<span class="discover-post-badge" aria-label="Video"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m8 6 10 6-10 6V6Z"/></svg></span></div>';
    } else if (img) {
      media = '<div class="discover-post-media-wrap"><img class="discover-post-media" src="' + esc(img) + '" alt="" loading="lazy" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'flex\'"><div class="discover-post-fallback" style="display:none"><span>Post</span></div></div>';
    } else {
      media = '<div class="discover-post-media-wrap"><div class="discover-post-text">' + esc((post.content || 'Post').slice(0, 80)) + '</div></div>';
    }
    return '<a class="discover-post-tile" href="/posts/' + post.id + '/" aria-label="' + label + '">' + media + author + '</a>';
  }

  async function loadDiscoverPosts() {
    const grid = document.getElementById('discoverPostsGrid');
    if (!grid) return;
    grid.innerHTML = Array.from({length:9}).map(() => '<div class="discover-post-tile discover-post-skel" aria-hidden="true"></div>').join('');
    try {
      const data = await API.get('/api/posts/?page=1&page_size=18');
      const posts = (data.posts || []).filter(p => p.image_url || p.video_url || p.content);
      if (!posts.length) {
        grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;"><h3>No posts yet</h3><p>New posts will show up here.</p></div>';
        return;
      }
      grid.innerHTML = posts.map(discoverPostTileHTML).join('');
    } catch (e) {
      grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;"><h3>Could not load posts</h3><p class="muted">' + esc(e.message || 'Please try again.') + '</p><button class="btn btn-secondary btn-small" type="button" id="retryDiscoverPosts">Retry</button></div>';
      const retry = document.getElementById('retryDiscoverPosts');
      if (retry) retry.addEventListener('click', loadDiscoverPosts);
    }
  }

  async function loadUsers(query) {
    const list = document.getElementById('usersList');
    if (!list) return;
    list.innerHTML = '<div class="card skeleton-card"></div><div class="card skeleton-card"></div>';
    try {
      const q = query ? ('?search=' + encodeURIComponent(query)) : '';
      const data = await API.get('/api/users/' + q);
      const users = data.users || [];
      if (!users.length) {
        list.innerHTML = '<div class="empty-state" style="grid-column:1/-1;"><h3>No people found</h3><p>Try a different search.</p></div>';
        return;
      }
      list.innerHTML = userCardsHTML(users);
      bindFollowButtons(list);
    } catch (e) {
      list.innerHTML = '<div class="empty-state" style="grid-column:1/-1;"><h3>Could not load users</h3><p>' + esc(e.message) + '</p></div>';
    }
  }

  let searchSeq = 0;
  let searchTimer = null;
  function showDiscoverDefault() {
    const def = document.getElementById('discoverDefault');
    const res = document.getElementById('searchResults');
    if (def) def.hidden = false;
    if (res) res.hidden = true;
  }
  async function runSearch(query) {
    const q = (query || '').trim();
    const def = document.getElementById('discoverDefault');
    const res = document.getElementById('searchResults');
    const usersEl = document.getElementById('searchUsersList');
    const postsEl = document.getElementById('searchPostsList');
    if (!res || !usersEl || !postsEl) return;
    if (!q) { showDiscoverDefault(); return; }
    const seq = ++searchSeq;
    if (def) def.hidden = true;
    res.hidden = false;
    usersEl.innerHTML = '<div class="card skeleton-card"></div><div class="card skeleton-card"></div>';
    postsEl.innerHTML = '<div class="card skeleton-card"></div>';
    try {
      const data = await API.get('/api/search/?q=' + encodeURIComponent(q));
      if (seq !== searchSeq) return;
      const users = data.users || [];
      const posts = data.posts || [];
      usersEl.innerHTML = users.length
        ? userCardsHTML(users)
        : '<div class="empty-state" style="grid-column:1/-1;"><h3>No people found</h3><p>No users match "' + esc(q) + '".</p></div>';
      bindFollowButtons(usersEl);
      if (posts.length) {
        postsEl.innerHTML = '<div class="discover-posts-grid discover-posts-grid-results">' + posts.map(discoverPostTileHTML).join('') + '</div>';
      } else {
        postsEl.innerHTML = '<div class="empty-state"><h3>No posts found</h3><p>No captions match "' + esc(q) + '".</p></div>';
      }
    } catch (e) {
      if (seq !== searchSeq) return;
      usersEl.innerHTML = '';
      postsEl.innerHTML = '<div class="empty-state"><h3>Search failed</h3><p>' + esc(e.message || 'Try again.') + '</p></div>';
    }
  }

  function initDiscover() {
    const form = document.getElementById('userSearchForm');
    const input = document.getElementById('userSearchInput');
    if (!form || !input) return;
    const params = new URLSearchParams(window.location.search);
    const initialQ = (params.get('q') || '').trim();
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      clearTimeout(searchTimer);
      runSearch(input.value);
    });
    input.addEventListener('input', () => {
      clearTimeout(searchTimer);
      const val = input.value;
      if (!val.trim()) { searchSeq += 1; showDiscoverDefault(); return; }
      searchTimer = setTimeout(() => runSearch(val), 300);
    });
    if (initialQ) {
      input.value = initialQ;
      loadDiscoverPosts();
      runSearch(initialQ);
    } else {
      loadDiscoverPosts();
      loadUsers('');
    }
  }
  // ---------- saved ----------
  let savedPageNum = 1;
  let savedHasNext = false;
  let savedLoading = false;

  async function loadSaved(reset) {
    const list = document.getElementById('savedList');
    const empty = document.getElementById('savedEmpty');
    const more = document.getElementById('savedLoadMoreBtn');
    if (!list) return;
    if (!currentUser) {
      list.innerHTML = '<div class="empty-state"><h3>Sign in to see your saved posts</h3><p>Saved posts are private to your account.</p><a class="btn btn-primary" href="/login/" style="margin-top:10px;">Sign in</a></div>';
      if (empty) empty.hidden = true;
      if (more) more.style.display = 'none';
      return;
    }
    if (!reset && (savedLoading || !savedHasNext)) return;
    if (reset) {
      savedPageNum = 1;
      savedHasNext = false;
      list.innerHTML = '<div class="card skeleton-card" aria-hidden="true"></div>';
    }
    const pageNum = reset ? 1 : savedPageNum + 1;
    savedLoading = true;
    if (more) more.style.display = 'none';
    try {
      const data = await API.get('/api/bookmarks/?page=' + pageNum + '&limit=10');
      const posts = data.posts || [];
      if (reset) list.innerHTML = '';
      if (posts.length) list.insertAdjacentHTML('beforeend', posts.map(postCardHTML).join(''));
      savedHasNext = !!data.has_next;
      savedPageNum = pageNum;
      bindPostActions(list);
      if (reset && !posts.length) {
        list.innerHTML = '';
        if (empty) empty.hidden = false;
      } else if (empty) {
        empty.hidden = true;
      }
      if (!posts.length) savedHasNext = false;
      if (more) more.style.display = savedHasNext ? 'inline-flex' : 'none';
    } catch (e) {
      if (reset) {
        list.innerHTML = '<div class="empty-state"><h3>Could not load saved posts</h3><p>' + esc(e.message || 'Something went wrong.') + '</p></div>';
        if (empty) empty.hidden = true;
      } else {
        toast(e.message || 'Could not load more saved posts.', 'error');
      }
    } finally {
      savedLoading = false;
    }
  }

  // ---------- notifications ----------
  let notifPollTimer = null;

  function setNotifBadge(count) {
    const n = Math.max(0, Number(count) || 0);
    document.querySelectorAll('[data-notif-badge]').forEach(el => {
      el.textContent = n > 99 ? '99+' : String(n);
      el.hidden = n <= 0;
    });
  }
  async function refreshNotifBadge() {
    if (!currentUser) { setNotifBadge(0); return; }
    try {
      const data = await API.get('/api/notifications/unread-count/');
      setNotifBadge(data.unread_count || 0);
    } catch (e) { /* keep the last known badge */ }
  }
  function startNotifPolling() {
    if (notifPollTimer) clearInterval(notifPollTimer);
    if (!currentUser) { setNotifBadge(0); return; }
    refreshNotifBadge();
    notifPollTimer = setInterval(() => {
      if (!document.hidden) refreshNotifBadge();
    }, 20000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshNotifBadge(); });
  }

  function notifHref(n) {
    if (n.type === 'follow' || !n.post_id) return '/u/' + encodeURIComponent(n.actor.username) + '/';
    if (n.type === 'comment' && n.comment_id) return '/posts/' + n.post_id + '/#comment-' + n.comment_id;
    return '/posts/' + n.post_id + '/#comments';
  }
  function notifText(n) {
    const actor = '<strong>' + esc(n.actor.username) + '</strong>';
    if (n.type === 'like') return actor + ' liked your post.';
    if (n.type === 'comment') return actor + ' commented on your post' + (n.comment_preview ? ': &ldquo;' + esc(n.comment_preview) + '&rdquo;' : '.');
    if (n.type === 'follow') return actor + ' started following you.';
    return actor + ' interacted with your content.';
  }
  function notifThumbURL(n) {
    if (!n.post_thumb) return '';
    // Video frames cannot be generated without ffmpeg, so render a play tile instead of a broken image.
    if (/\.(mp4|webm|mov|m4v)(\?|$)/i.test(n.post_thumb)) return '';
    return n.post_thumb;
  }
  async function loadNotifications() {
    const list = document.getElementById('notificationsList');
    const markAll = document.getElementById('markAllReadBtn');
    if (!list) return;
    if (!currentUser) {
      list.innerHTML = '<div class="empty-state" style="padding:28px 16px;"><h3>Sign in to see notifications</h3><p>Get notified when people like, comment, or follow you.</p><a class="btn btn-primary" href="/login/" style="margin-top:10px;">Sign in</a></div>';
      if (markAll) markAll.hidden = true;
      return;
    }
    try {
      const data = await API.get('/api/notifications/');
      const items = data.notifications || [];
      setNotifBadge(data.unread_count || 0);
      if (markAll) markAll.hidden = items.length === 0;
      if (!items.length) {
        list.innerHTML = '<div class="empty-state" style="padding:28px 16px;"><h3>No notifications yet</h3><p>When someone likes your post, comments, or follows you, you will see it here.</p></div>';
        return;
      }
      const todayKey = new Date().toDateString();
      const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const groups = [];
      items.forEach(n => {
        const stamp = new Date(n.created_at);
        const title = stamp.toDateString() === todayKey ? 'Today' : (stamp.getTime() >= weekAgo ? 'This week' : 'Earlier');
        let group = groups.find(g => g.title === title);
        if (!group) { group = { title, items: [] }; groups.push(group); }
        group.items.push(n);
      });
      list.innerHTML = groups.map(group => {
        const rows = group.items.map(n => {
          const thumb = notifThumbURL(n);
          const isVideoThumb = !!n.post_thumb && !thumb;
          const thumbHTML = thumb
            ? '<img class="notif-thumb" src="' + esc(thumb) + '" alt="" loading="lazy">'
            : (isVideoThumb ? '<span class="notif-thumb notif-thumb-video" aria-hidden="true">&#9654;</span>' : '');
          const followHTML = n.type === 'follow' ? '<span class="notif-follow-pill" aria-hidden="true">Follow</span>' : '';
          return '<a class="notif-item' + (n.is_read ? '' : ' is-unread') + '" href="' + notifHref(n) + '" data-notif-id="' + n.id + '" data-notif-read="' + (n.is_read ? '1' : '0') + '">' +
            (n.is_read ? '' : '<span class="notif-dot" aria-label="Unread"></span>') +
            avatarHTML(n.actor, 'avatar-md') +
            '<span class="notif-body"><span class="notif-text">' + notifText(n) + '</span><span class="notif-meta">' + esc(fmtTime(n.created_at)) + '</span></span>' +
            thumbHTML + followHTML +
          '</a>';
        }).join('');
        return '<section class="notif-group"><h2 class="notif-group-title">' + group.title + '</h2><div class="notif-group-card">' + rows + '</div></section>';
      }).join('');
      list.querySelectorAll('[data-notif-id]').forEach(item => {
        item.addEventListener('click', async (e) => {
          if (item.dataset.notifRead === '1') return;
          e.preventDefault();
          const href = item.getAttribute('href');
          try {
            const res = await API.postJSON('/api/notifications/' + item.dataset.notifId + '/read/', {});
            setNotifBadge(res.unread_count || 0);
          } catch (err) { /* still allow navigation */ }
          window.location.href = href;
        });
      });
    } catch (e) {
      list.innerHTML = '<div class="empty-state" style="padding:28px 16px;"><h3>Could not load notifications</h3><p>' + esc(e.message || 'Something went wrong.') + '</p></div>';
    }
  }
  function initNotifications() {
    loadNotifications();
    const markAll = document.getElementById('markAllReadBtn');
    if (markAll) markAll.addEventListener('click', async () => {
      markAll.disabled = true;
      try {
        await API.postJSON('/api/notifications/read-all/', {});
        setNotifBadge(0);
        toast('All notifications marked as read.');
        await loadNotifications();
      } catch (e) {
        toast(e.message || 'Could not mark notifications as read.', 'error');
      } finally { markAll.disabled = false; }
    });
  }

  // ---------- settings ----------
  function initSettings() {
    document.querySelectorAll('[data-set-theme]').forEach(btn => {
      if (btn.dataset.themeBound) return;
      btn.dataset.themeBound = '1';
      btn.addEventListener('click', () => {
        const theme = btn.dataset.setTheme === 'dark' ? 'dark' : 'light';
        if (currentTheme() === theme) { updateThemeUI(); return; }
        applyTheme(theme);
        toast(theme === 'dark' ? 'Dark mode on.' : 'Light mode on.');
      });
    });
    const account = document.getElementById('settingsAccount');
    if (!account) return;
    if (!currentUser) {
      account.innerHTML = '<p class="muted" style="margin:12px 0 14px;">You are browsing as a guest. Sign in to manage your profile, saved posts, and notifications.</p><div class="inline-actions"><a class="btn btn-primary" href="/login/">Sign in</a><a class="btn btn-secondary" href="/register/">Create account</a></div>';
      return;
    }
    account.innerHTML =
      '<div class="settings-account-row">' +
        avatarHTML(currentUser, 'avatar-md') +
        '<div class="settings-account-meta"><strong>' + esc(currentUser.username) + '</strong><span class="muted small">' + esc(currentUser.bio || 'No bio yet.') + '</span></div>' +
      '</div>' +
      '<div class="settings-links">' +
        '<a class="btn btn-secondary btn-small" href="/u/' + esc(encodeURIComponent(currentUser.username)) + '/">View profile</a>' +
        '<a class="btn btn-secondary btn-small" href="/saved/">Saved posts</a>' +
        '<a class="btn btn-secondary btn-small" href="/notifications/">Notifications</a>' +
        '<button class="btn btn-danger btn-small" type="button" id="settingsLogoutBtn">Log out</button>' +
      '</div>';
    const logout = document.getElementById('settingsLogoutBtn');
    if (logout) logout.addEventListener('click', handleLogout);
  }

  // ---------- post detail ----------
  async function loadPostDetail() {
    const card = document.getElementById('postDetailCard');
    const list = document.getElementById('commentsList');
    if (!card) return;
    try {
      const data = await API.get('/api/posts/' + page.postId + '/');
      renderPostDetail(data.post);
      renderComments(data.comments || []);
      setupCommentForm();
      if (window.location.hash && window.location.hash.indexOf('#comment-') === 0) {
        const target = document.getElementById(window.location.hash.slice(1));
        if (target) target.scrollIntoView({ block: 'center' });
      }
    } catch (e) {
      card.innerHTML = '<div class="empty-state"><h3>Post not found</h3><p>This post may have been removed.</p><a class="btn btn-secondary" href="/feed/" style="margin-top:14px;">Back to feed</a></div>';
      if (list) list.innerHTML = '';
    }
  }

  function renderPostDetail(post) {
    const card = document.getElementById('postDetailCard');
    const likedClass = post.is_liked ? ' is-liked' : '';
    const heart = post.is_liked
      ? '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 21s-7.5-4.35-10.2-8.7C.33 9.96 1.1 7.1 3.34 5.34A5.4 5.4 0 0 1 12 6.24a5.4 5.4 0 0 1 8.66-.9c2.24 1.76 3.01 4.62 1.54 6.96C19.5 16.65 12 21 12 21Z" fill="currentColor" stroke="currentColor" stroke-width="1.5"/></svg>'
      : '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 21s-7.5-4.35-10.2-8.7C.33 9.96 1.1 7.1 3.34 5.34A5.4 5.4 0 0 1 12 6.24a5.4 5.4 0 0 1 8.66-.9c2.24 1.76 3.01 4.62 1.54 6.96C19.5 16.65 12 21 12 21Z" stroke="currentColor" stroke-width="1.7"/></svg>';
    const ownerActions = post.is_owner ? (
      '<div class="owner-actions">' +
        '<button class="btn btn-secondary btn-small" id="editPostBtn" type="button">Edit</button>' +
        '<button class="btn btn-danger btn-small" id="deletePostBtn" type="button">Delete</button>' +
      '</div>'
    ) : '';
    card.innerHTML =
      '<div class="post-detail-header">' +
        '<div class="post-author">' +
          avatarHTML(post.user, 'avatar-md') +
          '<div class="post-author-meta">' +
            '<a class="post-author-name" href="/u/' + esc(encodeURIComponent(post.user.username)) + '/">' + esc(post.user.username) + '</a>' +
            '<span class="post-time">' + esc(fmtTime(post.created_at)) + (post.updated_at !== post.created_at ? ' Â· edited' : '') + '</span>' +
          '</div>' +
        '</div>' +
      '</div>' +
      (function(){
        const frame = (post.frame_style && post.frame_style !== 'none') ? ' frame-' + esc(post.frame_style) : '';
        if (post.video_url || post.media_type === 'video') {
          if (!post.video_url) return '';
          return '<div class="post-detail-media-wrap video-wrap' + frame + '">' + vpPlayerHTML(post) + '</div>';
        }
        if (post.image_url) return '<div class="post-detail-media-wrap' + frame + '"><img class="post-detail-media" src="' + esc(post.image_url) + '" alt="Post image by ' + esc(post.user.username) + '"></div>';
        return '';
      })() +
      (post.content ? '<div class="post-detail-body"><p class="post-detail-content">' + esc(post.content) + '</p></div>' : '') +
      '<div class="post-detail-actions">' +
        '<button class="action-btn like-btn' + likedClass + '" type="button" id="detailLikeBtn" aria-pressed="' + (post.is_liked ? 'true' : 'false') + '">' +
          heart + '<span>' + (post.is_liked ? 'Liked' : 'Like') + '</span><span class="count" id="detailLikeCount">' + post.likes_count + '</span>' +
        '</button>' +
        '<div class="action-btn" style="cursor:default">' +
          '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>' +
          '<span>Comments</span><span class="count" id="detailCommentCount">' + post.comments_count + '</span>' +
        '</div>' +
        '<button class="action-btn bookmark-btn' + (post.is_bookmarked ? ' is-bookmarked' : '') + '" type="button" data-bookmark-post="' + post.id + '" aria-pressed="' + (post.is_bookmarked ? 'true' : 'false') + '" aria-label="Save post">' +
          VP_ICON_BOOKMARK(post.is_bookmarked) + '<span>' + (post.is_bookmarked ? 'Saved' : 'Save') + '</span>' +
        '</button>' +
        '<button class="action-btn share-btn" type="button" data-share-post="' + post.id + '" aria-label="Share post">' + VP_ICON_SHARE + '<span>Share</span></button>' +
        (!post.is_owner && currentUser
          ? '<button class="action-btn report-btn" type="button" data-report-post="' + post.id + '" aria-label="Report post"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 21V4.5M5 5h9.5l-1.6 3.4L14.5 12H5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Report</span></button>'
          : '') +
        ownerActions +
      '</div>';

    bindPostActions(card);
    const likeBtn = document.getElementById('detailLikeBtn');
    if (likeBtn) likeBtn.addEventListener('click', () => handleDetailLike(post.id));
    const delBtn = document.getElementById('deletePostBtn');
    if (delBtn) delBtn.addEventListener('click', () => handleDeletePost(post.id));
    const editBtn = document.getElementById('editPostBtn');
    if (editBtn) editBtn.addEventListener('click', () => openEditPost(post));
    document.title = post.user.username + "'s post Â· Connectly";
  }

  async function handleDetailLike(postId) {
    if (!currentUser) { window.location.href = '/login/'; return; }
    const btn = document.getElementById('detailLikeBtn');
    btn.disabled = true;
    try {
      const data = await API.postJSON('/api/posts/' + postId + '/like/', {});
      document.getElementById('detailLikeCount').textContent = data.likes_count;
      btn.classList.toggle('is-liked', !!data.liked);
      btn.setAttribute('aria-pressed', data.liked ? 'true' : 'false');
      btn.querySelector('span:nth-of-type(1)').textContent = data.liked ? 'Liked' : 'Like';
      const svg = btn.querySelector('svg');
      if (svg) svg.outerHTML = data.liked
        ? '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 21s-7.5-4.35-10.2-8.7C.33 9.96 1.1 7.1 3.34 5.34A5.4 5.4 0 0 1 12 6.24a5.4 5.4 0 0 1 8.66-.9c2.24 1.76 3.01 4.62 1.54 6.96C19.5 16.65 12 21 12 21Z" fill="currentColor" stroke="currentColor" stroke-width="1.5"/></svg>'
        : '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 21s-7.5-4.35-10.2-8.7C.33 9.96 1.1 7.1 3.34 5.34A5.4 5.4 0 0 1 12 6.24a5.4 5.4 0 0 1 8.66-.9c2.24 1.76 3.01 4.62 1.54 6.96C19.5 16.65 12 21 12 21Z" stroke="currentColor" stroke-width="1.7"/></svg>';
    } catch (e) {
      toast(e.message || 'Could not update like.', 'error');
    } finally { btn.disabled = false; }
  }

  function renderComments(comments) {
    const list = document.getElementById('commentsList');
    const label = document.getElementById('commentsCountLabel');
    if (label) label.textContent = comments.length + (comments.length === 1 ? ' comment' : ' comments');
    if (!comments.length) {
      list.innerHTML = '<p class="muted">No comments yet. Start the conversation.</p>';
      return;
    }
    list.innerHTML = comments.map(c => (
      '<div class="comment-item" id="comment-' + c.id + '">' +
        avatarImg(c.user.avatar_url, c.user.username, 'comment-avatar') +
        '<div class="comment-body">' +
          '<div class="comment-meta">' +
            '<a class="comment-author" href="/u/' + esc(encodeURIComponent(c.user.username)) + '/">' + esc(c.user.username) + '</a>' +
            '<span class="comment-time">' + esc(fmtTime(c.created_at)) + '</span>' +
            (c.is_owner
              ? '<button class="comment-delete" type="button" data-delete-comment="' + c.id + '">Delete</button>'
              : (currentUser ? '<button class="comment-delete comment-report" type="button" data-report-comment="' + c.id + '">Report</button>' : '')) +
          '</div>' +
          '<p class="comment-text">' + esc(c.content) + '</p>' +
        '</div>' +
      '</div>'
    )).join('');
    list.querySelectorAll('[data-delete-comment]').forEach(btn => {
      btn.addEventListener('click', () => handleDeleteComment(btn.dataset.deleteComment));
    });
    list.querySelectorAll('[data-report-comment]').forEach(btn => {
      btn.addEventListener('click', () => openReport('comment', btn.dataset.reportComment, 'Report comment'));
    });
  }

  function setupCommentForm() {
    const form = document.getElementById('commentForm');
    const prompt = document.getElementById('commentSignInPrompt');
    if (!form) return;
    if (currentUser) {
      form.style.display = 'flex';
      prompt.style.display = 'none';
      if (form.dataset.bound) return;
      form.dataset.bound = '1';
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const input = document.getElementById('commentInput');
        const err = document.getElementById('commentError');
        const btn = document.getElementById('commentSubmitBtn');
        err.textContent = '';
        const content = input.value.trim();
        if (!content) { err.textContent = 'Write a comment first.'; return; }
        setBtnLoading(btn, true, 'Posting...');
        try {
          await API.postJSON('/api/posts/' + page.postId + '/comments/create/', { content });
          input.value = '';
          const data = await API.get('/api/posts/' + page.postId + '/comments/');
          renderComments(data.comments || []);
          const countEl = document.getElementById('detailCommentCount');
          if (countEl) countEl.textContent = (data.comments || []).length;
        } catch (ex) {
          err.textContent = (ex.data && ex.data.error) || ex.message || 'Could not post comment.';
        } finally {
          setBtnLoading(btn, false, 'Post');
        }
      });
    } else {
      form.style.display = 'none';
      prompt.style.display = 'block';
    }
  }

  async function handleDeleteComment(commentId) {
    if (!confirm('Delete this comment?')) return;
    try {
      const data = await API.del('/api/comments/' + commentId + '/delete/');
      const el = document.getElementById('comment-' + commentId);
      if (el) el.remove();
      const countEl = document.getElementById('detailCommentCount');
      if (countEl) countEl.textContent = data.comments_count;
      const label = document.getElementById('commentsCountLabel');
      const remaining = document.querySelectorAll('.comment-item').length;
      if (label) label.textContent = remaining + (remaining === 1 ? ' comment' : ' comments');
      if (remaining === 0) document.getElementById('commentsList').innerHTML = '<p class="muted">No comments yet. Start the conversation.</p>';
      toast('Comment deleted.');
    } catch (e) {
      toast(e.message || 'Could not delete comment.', 'error');
    }
  }
  function openEditPost(post) {
    const modal = document.getElementById('editPostModal');
    document.getElementById('editPostContent').value = post.content || '';
    document.getElementById('editPostError').textContent = '';
    const img = document.getElementById('editPostImage');
    const vid = document.getElementById('editPostVideo');
    const frame = document.getElementById('editPostFrame');
    const remImg = document.getElementById('removePostImage');
    const remVid = document.getElementById('removePostVideo');
    if (img) img.value = '';
    if (vid) vid.value = '';
    if (frame) frame.value = post.frame_style || 'none';
    if (remImg) remImg.checked = false;
    if (remVid) remVid.checked = false;
    modalReturnFocus = document.activeElement;
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    const content = document.getElementById('editPostContent');
    if (content) content.focus();
  }
  function closeEditPost() {
    const modal = document.getElementById('editPostModal');
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    if (modalReturnFocus && document.contains(modalReturnFocus)) modalReturnFocus.focus();
    modalReturnFocus = null;
  }
  function initEditPost() {
    const modal = document.getElementById('editPostModal');
    if (!modal) return;
    document.getElementById('closeEditPostBtn').addEventListener('click', closeEditPost);
    document.getElementById('cancelEditPostBtn').addEventListener('click', closeEditPost);
    document.getElementById('editPostBackdrop').addEventListener('click', closeEditPost);
    const form = document.getElementById('editPostForm');
    const err = document.getElementById('editPostError');
    const btn = document.getElementById('savePostBtn');
    const imgInput = document.getElementById('editPostImage');
    const vidInput = document.getElementById('editPostVideo');
    const remImg = document.getElementById('removePostImage');
    const remVid = document.getElementById('removePostVideo');
    if (imgInput && vidInput) {
      imgInput.addEventListener('change', () => { if (imgInput.files[0]) { vidInput.value=''; if (remVid) remVid.checked = false; } });
      vidInput.addEventListener('change', () => { if (vidInput.files[0]) { imgInput.value=''; if (remImg) remImg.checked = false; } });
    }
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.textContent = '';
      const fd = new FormData();
      fd.append('content', document.getElementById('editPostContent').value.trim());
      const file = imgInput && imgInput.files[0];
      const vfile = vidInput && vidInput.files[0];
      const frame = document.getElementById('editPostFrame');
      if (file) fd.append('image', file);
      if (vfile) fd.append('video', vfile);
      if (frame) fd.append('frame_style', frame.value || 'none');
      if (remImg && remImg.checked) fd.append('remove_image', '1');
      if (remVid && remVid.checked) fd.append('remove_video', '1');
      if (file && vfile) { err.textContent = 'Choose either an image or a video, not both.'; return; }
      setBtnLoading(btn, true, 'Saving...');
      try {
        await API.postForm('/api/posts/' + page.postId + '/update/', fd);
        closeEditPost();
        toast('Post updated.', 'success');
        await loadPostDetail();
      } catch (ex) {
        err.textContent = (ex.data && ex.data.error) || ex.message || 'Could not update post.';
      } finally {
        setBtnLoading(btn, false, 'Save changes');
      }
    });
  }


  // ---------- boot ----------
  function initTopbar() {
    const btn = document.getElementById('topbarProfileBtn');
    const menu = document.getElementById('topbarDropdown');
    if (btn && menu) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const open = menu.classList.toggle('is-open');
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      document.addEventListener('click', (e) => {
        if (!menu.contains(e.target) && !btn.contains(e.target)) {
          menu.classList.remove('is-open');
          btn.setAttribute('aria-expanded', 'false');
        }
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { menu.classList.remove('is-open'); btn.setAttribute('aria-expanded', 'false'); }
      });
    }
    const mobileBtn = document.getElementById('mobileMenuBtn');
    const rail = document.getElementById('sideRail');
    const overlay = document.getElementById('sidebarOverlay');
    function closeMobileNav() {
      document.body.classList.remove('mobile-nav-open');
      if (mobileBtn) mobileBtn.setAttribute('aria-expanded', 'false');
    }
    if (mobileBtn) {
      mobileBtn.addEventListener('click', () => {
        const open = document.body.classList.toggle('mobile-nav-open');
        mobileBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    }
    if (overlay) overlay.addEventListener('click', closeMobileNav);
    if (rail) rail.querySelectorAll('a').forEach(a => a.addEventListener('click', closeMobileNav));
    // Set initial icon/aria state for theme toggles injected by templates
    updateThemeUI();
    document.querySelectorAll('[data-theme-toggle]').forEach(btn => {
      if (btn.dataset.themeBound) return;
      btn.dataset.themeBound = '1';
      btn.addEventListener('click', toggleTheme);
    });
  }

  async function loadReels() {
    const list = document.getElementById('reelsList');
    const empty = document.getElementById('reelsEmpty');
    const more = document.getElementById('reelsLoadMoreBtn');
    if (!list) return;
    let pageNum = 1;
    let items = [];
    let hasNext = false;
    async function render(reset) {
      if (reset) { pageNum = 1; items = []; list.innerHTML = '<div class="card skeleton-card" aria-hidden="true"></div>'; }
      try {
        let data;
        let tries = 0;
        let nextPage = pageNum;
        // collect video posts across pages
        while (tries < 4) {
          data = await API.get('/api/posts/?page=' + nextPage + '&filter=latest');
          const posts = (data.posts || []).filter(p => p.media_type === 'video' || p.video_url);
          items = items.concat(posts);
          hasNext = !!data.has_next;
          nextPage = (data.page || nextPage) + 1;
          tries++;
          if (items.length >= 6 || !hasNext) break;
        }
        pageNum = nextPage;
        if (!items.length) {
          list.innerHTML = '';
          if (empty) empty.hidden = false;
          if (more) more.style.display = 'none';
          return;
        }
        if (empty) empty.hidden = true;
        list.innerHTML = items.map(postCardHTML).join('');
        bindPostActions(list);
        if (more) {
          more.style.display = hasNext ? 'inline-flex' : 'none';
          more.onclick = () => render(false);
        }
        setupReelObserver(list);
      } catch (e) {
        list.innerHTML = '<div class="empty-state"><h3>Could not load reels</h3><p class="muted">' + esc(e.message || 'Please try again.') + '</p></div>';
      }
    }
    render(true);
  }

  function setupReelObserver(list) {
    if (!list || list._reelObserver) return;
    const obs = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        const video = entry.target.querySelector('video');
        if (!video) return;
        if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
          video.muted = true;
          video.play().catch(() => {});
        } else {
          video.pause();
        }
      });
    }, { threshold: [0, 0.6, 1] });
    list._reelObserver = obs;
    list.querySelectorAll('.post-card').forEach(card => obs.observe(card));
    // observe future additions
    const mo = new MutationObserver(() => list.querySelectorAll('.post-card').forEach(card => { if (!card._reelObserved) { card._reelObserved = true; obs.observe(card); } }));
    mo.observe(list, { childList: true });
    list.querySelectorAll('.post-card').forEach(card => { card._reelObserved = true; });
  }

  // ---------- messages ----------
  const msgState = {
    conversations: [],
    activeId: null,
    messages: [],
    lastId: 0,
    searchTimer: null,
    pollTimer: null,
    polling: false,
    sending: false,
    searchReq: 0,
  };

  function updateUnreadBadge(count) {
    const badge = document.getElementById('messagesUnreadBadge');
    if (!badge) return;
    if (count > 0) {
      badge.textContent = count > 99 ? '99+' : String(count);
      badge.hidden = false;
    } else {
      badge.hidden = true;
    }
  }

  function convoItemHTML(c) {
    const other = c.other_user || {};
    const last = c.last_message;
    const snippet = last
      ? ((last.is_self ? 'You: ' : '') + last.content)
      : 'Start the conversation';
    const active = msgState.activeId === c.id ? ' is-active' : '';
    const unread = c.unread_count > 0
      ? '<span class="message-convo-unread">' + (c.unread_count > 99 ? '99+' : c.unread_count) + '</span>'
      : '';
    const stamped = (last && last.created_at) || c.updated_at || '';
    const time = stamped ? '<span class="message-convo-time">' + esc(fmtTime(stamped)) + '</span>' : '';
    return (
      '<button type="button" class="message-convo-item' + active + (c.unread_count > 0 ? ' has-unread' : '') + '" data-convo-id="' + c.id + '">' +
        avatarHTML(other, 'avatar-md') +
        '<span class="message-convo-meta">' +
          '<span class="message-convo-name">' + esc(other.username || 'Unknown') + '</span>' +
          '<span class="message-convo-snippet">' + esc(snippet) + '</span>' +
        '</span>' +
        '<span class="message-convo-side">' + time + unread + '</span>' +
      '</button>'
    );
  }

  function renderMessagesAvatars() {
    const row = document.getElementById('messagesAvatarRow');
    if (!row) return;
    const seen = new Set();
    const people = [];
    (msgState.conversations || []).forEach(c => {
      const u = c.other_user;
      if (!u || !u.id || seen.has(u.id)) return;
      seen.add(u.id);
      people.push({ user: u, convoId: c.id });
    });
    row.hidden = people.length === 0;
    row.innerHTML = people.map(p =>
      '<button type="button" class="message-avatar-item" data-convo-id="' + p.convoId + '">' +
        avatarHTML(p.user, 'avatar-lg') +
        '<span class="message-avatar-name">' + esc(p.user.username || '') + '</span>' +
      '</button>'
    ).join('');
  }

  function renderConversations() {
    const list = document.getElementById('messagesConversationList');
    if (!list) return;
    renderMessagesAvatars();
    if (!msgState.conversations.length) {
      list.innerHTML = '<p class="muted small messages-empty-note">No conversations yet. Start one with New.</p>';
      return;
    }
    list.innerHTML = msgState.conversations.map(convoItemHTML).join('');
  }

  function renderSearchResults(convos, users) {
    const list = document.getElementById('messagesConversationList');
    if (!list) return;
    let html = '';
    if (convos.length) html += convos.map(convoItemHTML).join('');
    if (users.length) {
      html += '<p class="messages-list-heading muted small">People</p>';
      html += users.map(u =>
        '<button type="button" class="message-convo-item" data-start-user="' + u.id + '">' +
          avatarHTML(u, 'avatar-md') +
          '<span class="message-convo-meta">' +
            '<span class="message-convo-name">' + esc(u.username) + '</span>' +
            '<span class="message-convo-snippet">' + esc(u.bio || 'Start a chat') + '</span>' +
          '</span>' +
        '</button>'
      ).join('');
    }
    if (!html) html = '<p class="muted small messages-empty-note">No conversations or people found.</p>';
    list.innerHTML = html;
  }

  async function showPeopleDirectory() {
    const list = document.getElementById('messagesConversationList');
    if (!list) return;
    try {
      const data = await API.get('/api/conversations/users/');
      const users = data.users || [];
      if (!users.length) {
        list.innerHTML = '<p class="muted small messages-empty-note">No other people on Connectly yet.</p>';
        return;
      }
      renderSearchResults([], users);
    } catch (e) {
      list.innerHTML = '<p class="muted small messages-empty-note">Could not load people.</p>';
    }
  }

  async function handleConversationSearch() {
    const input = document.getElementById('messageSearchInput');
    if (!input) return;
    const q = (input.value || '').trim();
    const req = ++msgState.searchReq;
    if (!q) {
      renderConversations();
      return;
    }
    try {
      const [convoData, userData] = await Promise.all([
        API.get('/api/conversations/?q=' + encodeURIComponent(q)),
        API.get('/api/conversations/users/?q=' + encodeURIComponent(q)),
      ]);
      if (req !== msgState.searchReq) return;
      const convos = convoData.conversations || [];
      const users = (userData.users || []).filter(u => !u.conversation_id);
      renderSearchResults(convos, users);
    } catch (e) {
      /* keep the current list on a failed search */
    }
  }

  function scrollThreadToBottom() {
    const el = document.getElementById('messagesThreadMessages');
    if (el) el.scrollTop = el.scrollHeight;
  }

  function messageBubbleHTML(m) {
    const cls = m.is_self ? 'is-self' : 'is-other';
    return (
      '<div class="message-row ' + cls + '" data-message-id="' + m.id + '">' +
        '<div class="message-bubble">' +
          '<p class="message-text">' + esc(m.content) + '</p>' +
          '<span class="message-time">' + esc(fmtTime(m.created_at)) + '</span>' +
        '</div>' +
      '</div>'
    );
  }

  function setThreadHeader(other) {
    const nameEl = document.getElementById('messagesThreadName');
    const avatarEl = document.getElementById('messagesThreadAvatar');
    const linkEl = document.getElementById('messagesThreadProfileLink');
    if (nameEl) nameEl.textContent = other.username || '';
    if (avatarEl) {
      avatarEl.innerHTML = '<img src="' + esc(other.avatar_url || '/static/images/default-avatar.svg') + '" alt="">';
    }
    if (linkEl) linkEl.href = '/u/' + encodeURIComponent(other.username || '') + '/';
  }

  async function loadThreadMessages(replace) {
    const id = msgState.activeId;
    if (!id) return false;
    const el = document.getElementById('messagesThreadMessages');
    if (!el) return false;
    const url = '/api/conversations/' + id + '/messages/' + (!replace && msgState.lastId ? '?after=' + msgState.lastId : '');
    const data = await API.get(url);
    if (msgState.activeId !== id) return false;
    if (replace) {
      msgState.messages = [];
      msgState.lastId = 0;
      el.innerHTML = '';
    }
    let added = false;
    (data.messages || []).forEach(m => {
      if (msgState.messages.some(x => x.id === m.id)) return;
      msgState.messages.push(m);
      msgState.lastId = Math.max(msgState.lastId, m.id);
      el.insertAdjacentHTML('beforeend', messageBubbleHTML(m));
      added = true;
    });
    if (added) scrollThreadToBottom();
    return added;
  }

  async function markActiveRead(id) {
    const cid = id || msgState.activeId;
    if (!cid) return;
    try {
      const res = await API.postJSON('/api/conversations/' + cid + '/read/', {});
      updateUnreadBadge(res.unread_count || 0);
      const convo = msgState.conversations.find(c => c.id === cid);
      if (convo) convo.unread_count = 0;
    } catch (e) { /* read receipts are best-effort */ }
  }

  async function openConversation(id) {
    if (!id) return;
    let convo = msgState.conversations.find(c => c.id === id);
    if (!convo) {
      try {
        const data = await API.get('/api/conversations/' + id + '/');
        convo = data.conversation;
      } catch (e) {
        toast((e.data && e.data.error) || 'Conversation unavailable.', 'error');
        return;
      }
    }
    if (!convo) return;
    msgState.activeId = id;
    const shell = document.getElementById('messagesShell');
    const empty = document.getElementById('messagesThreadEmpty');
    const thread = document.getElementById('messagesThread');
    const messagesEl = document.getElementById('messagesThreadMessages');
    const errEl = document.getElementById('messageComposeError');
    if (shell) shell.classList.add('has-active');
    document.body.classList.add('messages-thread-open');
    if (empty) empty.hidden = true;
    if (thread) thread.hidden = false;
    if (errEl) errEl.textContent = '';
    if (messagesEl) messagesEl.innerHTML = '<p class="muted small messages-empty-note">Loading messages…</p>';
    setThreadHeader(convo.other_user || {});
    renderConversations();
    try {
      await loadThreadMessages(true);
    } catch (e) {
      if (msgState.activeId === id && messagesEl) {
        messagesEl.innerHTML = '<p class="muted small messages-empty-note">Could not load messages.</p>';
      }
    }
    convo.unread_count = 0;
    await markActiveRead(id);
    renderConversations();
    const input = document.getElementById('messageComposeInput');
    if (input) input.focus();
  }

  async function startConversation(userId) {
    try {
      const data = await API.postJSON('/api/conversations/', { user_id: userId });
      const convo = data.conversation;
      if (!convo) return;
      const existing = msgState.conversations.find(c => c.id === convo.id);
      if (existing) Object.assign(existing, convo);
      else msgState.conversations.unshift(convo);
      const search = document.getElementById('messageSearchInput');
      if (search) search.value = '';
      renderConversations();
      await openConversation(convo.id);
    } catch (e) {
      toast((e.data && e.data.error) || e.message || 'Could not start conversation.', 'error');
    }
  }

  async function sendMessage() {
    const btn = document.getElementById('messageComposeBtn');
    const input = document.getElementById('messageComposeInput');
    const err = document.getElementById('messageComposeError');
    const id = msgState.activeId;
    if (!id || !input || msgState.sending) return;
    const text = (input.value || '').trim();
    if (!text) {
      if (err) err.textContent = 'Write a message first.';
      return;
    }
    if (err) err.textContent = '';
    msgState.sending = true;
    if (btn) btn.disabled = true;
    try {
      const data = await API.postJSON('/api/conversations/' + id + '/messages/', { content: text });
      const m = data.message;
      if (m && msgState.activeId === id && !msgState.messages.some(x => x.id === m.id)) {
        msgState.messages.push(m);
        msgState.lastId = Math.max(msgState.lastId, m.id);
        const el = document.getElementById('messagesThreadMessages');
        if (el) {
          el.insertAdjacentHTML('beforeend', messageBubbleHTML(m));
          scrollThreadToBottom();
        }
      }
      if (input.value.trim() === text) {
        input.value = '';
        input.style.height = 'auto';
      }
      const convo = msgState.conversations.find(c => c.id === id);
      if (convo && m) {
        convo.last_message = m;
        convo.updated_at = m.created_at;
        msgState.conversations = [convo, ...msgState.conversations.filter(c => c.id !== id)];
        const search = document.getElementById('messageSearchInput');
        if (!search || !search.value.trim()) renderConversations();
      }
    } catch (e) {
      if (err) err.textContent = (e.data && e.data.error) || e.message || 'Could not send message.';
    } finally {
      msgState.sending = false;
      if (btn) btn.disabled = false;
      input.focus();
    }
  }

  async function pollMessages() {
    if (msgState.polling || !currentUser || page.type !== 'messages' || document.visibilityState === 'hidden') return;
    msgState.polling = true;
    try {
      const data = await API.get('/api/conversations/');
      msgState.conversations = data.conversations || [];
      updateUnreadBadge(data.total_unread_count || 0);
      const search = document.getElementById('messageSearchInput');
      const searching = search && search.value.trim();
      if (!searching) renderConversations();
      if (msgState.activeId) {
        await loadThreadMessages(false);
        await markActiveRead();
        if (!searching) renderConversations();
      }
    } catch (e) {
      /* polling retries on the next tick */
    } finally {
      msgState.polling = false;
    }
  }

  function closeActiveConversation() {
    msgState.activeId = null;
    const shell = document.getElementById('messagesShell');
    const empty = document.getElementById('messagesThreadEmpty');
    const thread = document.getElementById('messagesThread');
    if (shell) shell.classList.remove('has-active');
    document.body.classList.remove('messages-thread-open');
    if (thread) thread.hidden = true;
    if (empty) empty.hidden = false;
    renderConversations();
  }

  function setupMessages() {
    const shell = document.getElementById('messagesShell');
    if (!shell || shell.dataset.ready === '1') return;
    shell.dataset.ready = '1';

    const list = document.getElementById('messagesConversationList');
    if (list) {
      list.addEventListener('click', (e) => {
        const convoBtn = e.target.closest('[data-convo-id]');
        if (convoBtn) { openConversation(parseInt(convoBtn.dataset.convoId, 10)); return; }
        const userBtn = e.target.closest('[data-start-user]');
        if (userBtn) startConversation(parseInt(userBtn.dataset.startUser, 10));
      });
    }
    const avatarRow = document.getElementById('messagesAvatarRow');
    if (avatarRow) {
      avatarRow.addEventListener('click', (e) => {
        const convoBtn = e.target.closest('[data-convo-id]');
        if (convoBtn) openConversation(parseInt(convoBtn.dataset.convoId, 10));
      });
    }

    const search = document.getElementById('messageSearchInput');
    if (search) {
      search.addEventListener('input', () => {
        clearTimeout(msgState.searchTimer);
        msgState.searchTimer = setTimeout(handleConversationSearch, 250);
      });
    }

    const newBtn = document.getElementById('newMessageBtn');
    if (newBtn) {
      newBtn.addEventListener('click', () => {
        if (search) search.value = '';
        msgState.searchReq += 1;
        showPeopleDirectory();
        if (search) search.focus();
      });
    }

    const backBtn = document.getElementById('messagesBackBtn');
    if (backBtn) backBtn.addEventListener('click', closeActiveConversation);

    const sendBtn = document.getElementById('messageComposeBtn');
    if (sendBtn) sendBtn.addEventListener('click', sendMessage);

    const input = document.getElementById('messageComposeInput');
    if (input) {
      input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
        e.preventDefault();
        sendMessage();
      });
      input.addEventListener('input', () => {
        input.style.height = 'auto';
        input.style.height = Math.min(input.scrollHeight, 140) + 'px';
      });
    }
  }

  async function loadMessages() {
    const list = document.getElementById('messagesConversationList');
    if (!list) return;
    const prompt = document.getElementById('messagesAuthPrompt');
    const shell = document.getElementById('messagesShell');
    if (!currentUser) {
      if (prompt) prompt.hidden = false;
      if (shell) shell.hidden = true;
      return;
    }
    if (prompt) prompt.hidden = true;
    if (shell) shell.hidden = false;
    setupMessages();
    list.innerHTML = '<p class="muted small messages-empty-note">Loading conversations…</p>';
    try {
      const data = await API.get('/api/conversations/');
      msgState.conversations = data.conversations || [];
      updateUnreadBadge(data.total_unread_count || 0);
      renderConversations();
    } catch (e) {
      list.innerHTML = '<p class="muted small messages-empty-note">Could not load conversations.</p>';
    }
    const targetUser = new URLSearchParams(window.location.search).get('username');
    if (targetUser) { try { const clean = String(targetUser || '').toLowerCase(); const existing = (msgState.conversations || []).find(cv => cv.other_user && String(cv.other_user.username || '').toLowerCase() === clean); if (existing) { await openConversation(existing.id); } else { const data = await API.get('/api/users/?search=' + encodeURIComponent(targetUser)); const match = (data.users || []).find(u => String(u.username || '').toLowerCase() === clean); if (match) await startConversation(match.id); } } catch(e){} }
    if (msgState.pollTimer) clearInterval(msgState.pollTimer);
    msgState.pollTimer = setInterval(pollMessages, 4000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && currentUser && page.type === 'messages') pollMessages();
    });
  }

  async function boot() {
    page = window.ConnectlyPage || page || {};
    await loadMe();
    initReportModal();
    initTopbar();

    document.querySelectorAll('[data-toggle-password]').forEach(btn => {
      const input = document.getElementById(btn.dataset.togglePassword);
      if (!input) return;
      btn.addEventListener('click', () => {
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.textContent = show ? 'Hide' : 'Show';
        btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        btn.setAttribute('aria-pressed', show ? 'true' : 'false');
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const open = document.querySelector('.modal.open');
      if (open) {
        if (open.id === 'editProfileModal') closeEditProfile();
        else if (open.id === 'editPostModal') closeEditPost();
        else if (open.id === 'reportModal') closeReport();
        else if (open.id === 'followListModal') closeFollowList();
      }
      document.querySelectorAll('.menu-dropdown.open').forEach(m => m.classList.remove('open'));
    });

    // close menus on outside click
    document.addEventListener('click', () => {
      document.querySelectorAll('.menu-dropdown.open').forEach(m => m.classList.remove('open'));
    });

    document.addEventListener('click', (e) => {
      if (e.target && e.target.closest) {
        const retry = e.target.closest('[data-feed-retry]');
        if (retry) loadFeed(true);
      }
    });

    startNotifPolling();

    if (page.type === 'feed') {
      initComposer();
      loadStories();
      loadFeed(true);
      loadAside();
      const refresh = document.getElementById('refreshFeedBtn');
      if (refresh) refresh.addEventListener('click', () => { loadStories(); loadFeed(true); loadAside(); });
      document.querySelectorAll('#feedFilters [data-filter]').forEach(btn => {
        btn.addEventListener('click', () => {
          const next = btn.dataset.filter;
          if (next === feedFilter) return;
          feedFilter = next === 'following' || next === 'popular' ? next : 'latest';
          document.querySelectorAll('#feedFilters [data-filter]').forEach(b => {
            const on = b.dataset.filter === feedFilter;
            b.classList.toggle('is-active', on);
            b.setAttribute('aria-selected', on ? 'true' : 'false');
          });
          loadFeed(true);
        });
      });
      setupFeedInfinite();
    }
    if (page.type === 'login') initLogin();
    if (page.type === 'register') initRegister();
    if (page.type === 'profile') { initProfileTabs(); initFollowListModal(); initEditProfile(); loadProfile(); }
    if (page.type === 'discover') initDiscover();
    if (page.type === 'post_detail') { initEditPost(); loadPostDetail(); }
    if (page.type === 'saved') {
      loadSaved(true);
      const more = document.getElementById('savedLoadMoreBtn');
      if (more) more.addEventListener('click', () => loadSaved(false));
    }
    if (page.type === 'notifications') initNotifications();
    if (page.type === 'settings') initSettings();
    if (page.type === 'reels') loadReels();
    if (page.type === 'messages') loadMessages();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

