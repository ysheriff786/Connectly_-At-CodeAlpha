/* Connectly API helper */
(function () {
  function getCookie(name) {
    const value = `; ${document.cookie}`;
    const parts = value.split(`; ${name}=`);
    if (parts.length === 2) return decodeURIComponent(parts.pop().split(';').shift());
    return '';
  }

  async function apiFetch(url, options = {}) {
    const opts = { credentials: 'same-origin', ...options };
    opts.headers = opts.headers || {};
    const method = (opts.method || 'GET').toUpperCase();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      opts.headers['X-CSRFToken'] = getCookie('csrftoken');
    }
    // Don't set Content-Type for FormData
    if (opts.body && !(opts.body instanceof FormData) && !opts.headers['Content-Type']) {
      opts.headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(url, opts);
    let data = null;
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      data = await res.json();
    } else {
      data = { ok: res.ok, error: await res.text() };
    }
    if (!res.ok) {
      const err = new Error((data && (data.error || data.message)) || 'Request failed');
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  window.ConnectlyAPI = {
    getCookie,
    apiFetch,
    get: (url) => apiFetch(url),
    postJSON: (url, body) => apiFetch(url, { method: 'POST', body: JSON.stringify(body) }),
    putJSON: (url, body) => apiFetch(url, { method: 'PUT', body: JSON.stringify(body) }),
    postForm: (url, formData) => apiFetch(url, { method: 'POST', body: formData }),
    putForm: (url, formData) => apiFetch(url, { method: 'PUT', body: formData }),
    del: (url) => apiFetch(url, { method: 'DELETE' }),
  };
})();
