// Preserve the existing admin tools' fetch calls with cookie-authenticated writes.
(() => {
  const original = window.fetch.bind(window);
  window.fetch = (input, options = {}) => {
    const request = input instanceof Request;
    const url = new URL(request ? input.url : String(input), location.href);
    const method = String(options.method || (request && input.method) || 'GET').toUpperCase();
    if (url.origin === location.origin && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      const headers = new Headers(options.headers || (request ? input.headers : undefined));
      headers.set('X-Eleveden-Request', '1');
      options = { ...options, headers };
    }
    return original(input, options);
  };
})();
