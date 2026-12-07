export function initNetLog() {
  const send = (level, args) => {
    const body = level + ' ' + args.map((a) => (a && a.stack) || (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
    try {
      fetch('http://127.0.0.1:8777/log', { method: 'POST', body, mode: 'no-cors' });
    } catch (e) {
      /* ignore */
    }
  };
  for (const l of ['log', 'warn', 'error']) {
    const o = console[l].bind(console);
    console[l] = (...a) => {
      o(...a);
      send(l, a);
    };
  }
  window.addEventListener('error', (e) => send('EXC', [e.message, e.filename, e.lineno, (e.error && e.error.stack) || '']));
  window.addEventListener('unhandledrejection', (e) => send('REJ', [e.reason]));
  window.__send = send;
  return send;
}
