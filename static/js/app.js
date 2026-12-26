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

    // session-scoped preferences
    const savedVol = parseFloat(vpStoreGet('connectly-vp-volume'));
    video.volume = isNaN(savedVol) ? 1 : Math.min(Math.max(savedVol, 0), 1);
    video.muted = vpStoreGet('connectly-vp-muted') === '1';
    const savedRate = parseFloat(vpStoreGet('connectly-vp-rate'));
    video.playbackRate = VP_RATES.includes(savedRate) ? savedRate : 1;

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
    if (!form) return;

    if (currentUser) {
      form.style.display = 'flex';
      signedOut.style.display = 'none';
      if (avatar) avatar.innerHTML = '<img src="' + esc(currentUser.avatar_url) + '" alt="' + esc(currentUser.username) + ' avatar" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'flex\'"><span class="avatar-fallback" style="display:none">' + esc(currentUser.username.charAt(0).toUpperCase()) + '</span>';
    } else {
      form.style.display = 'none';
      signedOut.style.display = 'flex';
      return;
    }

    function clearMedia() {
      if (imageInput) imageInput.value = '';
      if (videoInput) videoInput.value = '';
      if (previewWrap) previewWrap.style.display = 'none';
      if (preview) { preview.removeAttribute('src'); preview.style.display = 'none'; }
      if (videoPreview) { videoPreview.pause?.(); videoPreview.removeAttribute('src'); videoPreview.load?.(); videoPreview.style.display = 'none'; }
      if (nameEl) nameEl.textContent = '';
    }
    function showImage(file) {
      if (videoInput) videoInput.value = '';
      err.textContent = '';
      nameEl.textContent = file.name;
      preview.src = URL.createObjectURL(file);
      preview.style.display = 'block';
      if (videoPreview) { videoPreview.style.display = 'none'; videoPreview.removeAttribute('src'); }
      previewWrap.style.display = 'block';
    }
    function showVideo(file) {
      if (imageInput) imageInput.value = '';
      err.textContent = '';
      nameEl.textContent = file.name;
      videoPreview.src = URL.createObjectURL(file);
      videoPreview.style.display = 'block';
      if (preview) { preview.style.display = 'none'; preview.removeAttribute('src'); }
      previewWrap.style.display = 'block';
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

    const card = document.getElementById('composerCard');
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
        await loadFeed(true);
      } catch (ex) {
        err.textContent = (ex.data && ex.data.error) || ex.message || 'Could not create post.';
      } finally {
        setBtnLoading(submit, false, 'Share post');
      }
    });
  }

  async function loadStories() {
    const row = document.getElementById('storiesRow');
    if (!row) return;
    try {
      const data = await API.get('/api/users/');
      const users = (data.users || []).slice(0, 10);
      const me = currentUser ? (
        '<a class="story-item story-item-me" href="/u/' + esc(encodeURIComponent(currentUser.username)) + '/" aria-label="Your story">' +
          '<span class="story-ring is-me story-plus">' + avatarHTML(currentUser, 'avatar-story') + '<span class="story-plus-badge">+</span></span>' +
          '<span class="story-name">Your Story</span>' +
        '</a>'
      ) : (
        '<a class="story-item story-item-me" href="/login/" aria-label="Sign in">' +
          '<span class="story-ring is-me story-plus"><span class="avatar avatar-story"><img src="/static/images/default-avatar.svg" alt=""></span><span class="story-plus-badge">+</span></span>' +
          '<span class="story-name">Your Story</span>' +
        '</a>'
      );
      const rest = users.filter(u => !currentUser || u.username !== currentUser.username).slice(0, 9).map(u => (
        '<a class="story-item" href="/u/' + esc(encodeURIComponent(u.username)) + '/" aria-label="View ' + esc(u.username) + '\'s profile">' +
          '<span class="story-ring">' + avatarHTML(u, 'avatar-story') + '</span>' +
          '<span class="story-name">' + esc(u.username) + '</span>' +
        '</a>'
      )).join('');
      row.innerHTML = me + rest;
    } catch (e) {
      row.innerHTML = '<p class="muted small">Could not load people.</p>';
    }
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
      const editBtn = isSelf ? '<button class="btn btn-secondary" id="editProfileBtn" type="button">Edit profile</button>' : '';
      const reportBtn = (!isSelf && currentUser)
        ? '<button class="btn btn-danger btn-small" type="button" id="profileReportBtn">Report</button>'
        : '';

      hero.innerHTML =
        '<div class="profile-top">' +
          '<div class="profile-avatar-wrap">' + avatarHTML(p, 'avatar-lg') + '</div>' +
          '<div class="profile-identity">' +
            '<div class="profile-name-row"><h1 class="profile-username">' + esc(p.username) + '</h1></div>' +
            '<div class="profile-stats">' +
              '<div class="profile-stat"><strong>' + p.posts_count + '</strong> posts</div>' +
              '<button class="profile-stat profile-stat-btn" type="button" data-follow-list="followers" aria-label="View followers"><strong id="profileFollowersCount">' + p.followers_count + '</strong> followers</button>' +
              '<button class="profile-stat profile-stat-btn" type="button" data-follow-list="following" aria-label="View following"><strong id="profileFollowingCount">' + p.following_count + '</strong> following</button>' +
            '</div>' +
            '<p class="profile-bio ' + (p.bio ? '' : 'empty') + '">' + (p.bio ? esc(p.bio) : 'No bio yet.') + '</p>' +
          '</div>' +
          '<div class="profile-actions">' + followBtn + editBtn + reportBtn + '</div>' +
        '</div>';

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
      document.title = p.username + ' Â· Connectly';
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
        postsEl.innerHTML = posts.map(postCardHTML).join('');
        bindPostActions(postsEl);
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
      runSearch(initialQ);
    } else {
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
      list.innerHTML = items.map(n => {
        const thumb = notifThumbURL(n);
        const isVideoThumb = !!n.post_thumb && !thumb;
        const thumbHTML = thumb
          ? '<img class="notif-thumb" src="' + esc(thumb) + '" alt="" loading="lazy">'
          : (isVideoThumb ? '<span class="notif-thumb notif-thumb-video" aria-hidden="true">&#9654;</span>' : '');
        const typeLabel = n.type === 'like' ? 'Like' : (n.type === 'comment' ? 'Comment' : 'Follow');
        return '<a class="notif-item' + (n.is_read ? '' : ' is-unread') + '" href="' + notifHref(n) + '" data-notif-id="' + n.id + '" data-notif-read="' + (n.is_read ? '1' : '0') + '">' +
          avatarHTML(n.actor, 'avatar-md') +
          '<span class="notif-body"><span class="notif-text">' + notifText(n) + '</span><span class="notif-meta">' + esc(typeLabel) + ' Â· ' + esc(fmtTime(n.created_at)) + '</span></span>' +
          (n.is_read ? '' : '<span class="notif-dot" aria-label="Unread"></span>') +
          thumbHTML +
        '</a>';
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
      } catch (e) {
        list.innerHTML = '<div class="empty-state"><h3>Could not load reels</h3><p class="muted">' + esc(e.message || 'Please try again.') + '</p></div>';
      }
    }
    render(true);
  }

  async function loadMessages() {
    const list = document.getElementById('messagesConversationList');
    if (!list) return;
    try {
      const data = await API.get('/api/users/');
      const users = (data.users || []).filter(u => !u.is_self).slice(0, 20);
      if (!users.length) { list.innerHTML = '<p class="muted small" style="padding:16px;">No people found yet.</p>'; return; }
      list.innerHTML = users.map(u => (
        '<button type="button" class="message-convo-item" data-msg-user="' + esc(u.username) + '" data-msg-avatar="' + esc(u.avatar_url || '/static/images/default-avatar.svg') + '">' +
          avatarHTML(u, 'avatar-sm') +
          '<div class="message-convo-meta">' +
            '<span class="message-convo-name">' + esc(u.username) + '</span>' +
            '<span class="message-convo-snippet">Tap to open conversation</span>' +
          '</div>' +
        '</button>'
      )).join('');
      const threadEmpty = document.getElementById('messagesThreadEmpty');
      const thread = document.getElementById('messagesThread');
      const threadName = document.getElementById('messagesThreadName');
      const threadAvatar = document.getElementById('messagesThreadAvatar');
      const threadLink = document.getElementById('messagesThreadProfileLink');
      list.querySelectorAll('[data-msg-user]').forEach(btn => {
        btn.addEventListener('click', () => {
          list.querySelectorAll('.message-convo-item').forEach(b => b.classList.remove('is-active'));
          btn.classList.add('is-active');
          const name = btn.dataset.msgUser;
          const avatar = btn.dataset.msgAvatar || '/static/images/default-avatar.svg';
          if (threadEmpty) threadEmpty.hidden = true;
          if (thread) thread.hidden = false;
          if (threadName) threadName.textContent = name;
          if (threadAvatar) threadAvatar.innerHTML = '<img src="' + esc(avatar) + '" alt="">';
          if (threadLink) threadLink.href = '/u/' + encodeURIComponent(name) + '/';
        });
      });
      const sendBtn = document.getElementById('messageComposeBtn');
      const input = document.getElementById('messageComposeInput');
      const msgs = document.getElementById('messagesThreadMessages');
      function sendPreview() {
        if (!input || !msgs) return;
        const text = (input.value || '').trim();
        if (!text) return;
        const div = document.createElement('div');
        div.className = 'message-bubble message-bubble-out';
        div.innerHTML = '<p>' + esc(text) + '</p><span class="message-time">Just now</span>';
        msgs.appendChild(div);
        input.value = '';
        msgs.scrollTop = msgs.scrollHeight;
      }
      if (sendBtn) sendBtn.addEventListener('click', sendPreview);
      if (input) input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); sendPreview(); } });
    } catch (e) {
      list.innerHTML = '<p class="muted small" style="padding:16px;">Could not load conversations.</p>';
    }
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

