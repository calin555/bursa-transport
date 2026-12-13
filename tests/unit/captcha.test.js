import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// DOM minimal (fără jsdom): doar ce folosește captcha.js
function makeDom() {
  const nodes = new Map();
  const body = { appendChild(el) { nodes.set(el.id, el); el.parent = body; } };
  const document = {
    body,
    head: { appendChild() {} },
    getElementById: (id) => nodes.get(id) || null,
    createElement: () => {
      const el = { id: '', className: '', remove() { if (nodes.get(el.id) === el) nodes.delete(el.id); } };
      return el;
    },
  };
  return document;
}

// Turnstile fals: reține opțiunile de randare ca testul să declanșeze callback-urile
function makeTurnstile() {
  let n = 0;
  const widgets = new Map();
  return {
    widgets,
    removed: [],
    render(el, opts) { const id = 'w' + (++n); widgets.set(id, { el, opts }); return id; },
    execute() {},
    remove(id) { this.removed.push(id); widgets.delete(id); },
    last() { return [...widgets.values()].at(-1); },
  };
}

let ts;
async function loadModule() {
  vi.resetModules();
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'test-site-key');
  return import('../../src/data/captcha.js');
}
const tick = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });
  globalThis.document = makeDom();
  ts = makeTurnstile();
  globalThis.window = { turnstile: ts, document: globalThis.document };
});

describe('Turnstile: widgetul dispare după verificare', () => {
  it('la succes întoarce tokenul și scoate widgetul și #bt-captcha din pagină', async () => {
    const { captchaToken } = await loadModule();
    const p = captchaToken();
    await tick();
    expect(document.getElementById('bt-captcha')).not.toBeNull();
    ts.last().opts.callback('tok-1');
    expect(await p).toBe('tok-1');
    expect(document.getElementById('bt-captcha')).toBeNull();
    expect(ts.widgets.size).toBe(0);
  });

  it('la eroare respinge și curăță', async () => {
    const { captchaToken } = await loadModule();
    const p = captchaToken();
    const assertion = expect(p).rejects.toThrow('Verificarea anti-robot a eșuat');
    await tick();
    ts.last().opts['error-callback']('x');
    await assertion;
    expect(document.getElementById('bt-captcha')).toBeNull();
    expect(ts.widgets.size).toBe(0);
  });

  it('la expirare respinge și curăță', async () => {
    const { captchaToken } = await loadModule();
    const p = captchaToken();
    const assertion = expect(p).rejects.toThrow('expirat');
    await tick();
    ts.last().opts['expired-callback']();
    await assertion;
    expect(document.getElementById('bt-captcha')).toBeNull();
  });

  it('la timeout (60 s) respinge și curăță', async () => {
    const { captchaToken, CAPTCHA_TIMEOUT_MS } = await loadModule();
    const p = captchaToken();
    const assertion = expect(p).rejects.toThrow('durează prea mult');
    await tick();
    expect(document.getElementById('bt-captcha')).not.toBeNull();
    vi.advanceTimersByTime(CAPTCHA_TIMEOUT_MS + 1);
    await assertion;
    expect(document.getElementById('bt-captcha')).toBeNull();
    expect(ts.widgets.size).toBe(0);
  });

  it('o nouă cerere după succes (ex. ieșire și reintrare în cont) merge și se curăță din nou', async () => {
    const { captchaToken } = await loadModule();
    const p1 = captchaToken();
    await tick();
    ts.last().opts.callback('tok-1');
    expect(await p1).toBe('tok-1');

    const p2 = captchaToken();
    await tick();
    expect(document.getElementById('bt-captcha')).not.toBeNull();
    ts.last().opts.callback('tok-2');
    expect(await p2).toBe('tok-2');
    expect(document.getElementById('bt-captcha')).toBeNull();
    expect(ts.removed.length).toBe(2);
  });

  it('timeout-ul unei cereri vechi nu strică cererea următoare', async () => {
    const { captchaToken, CAPTCHA_TIMEOUT_MS } = await loadModule();
    const p1 = captchaToken();
    await tick();
    ts.last().opts.callback('tok-1');
    await p1;
    const p2 = captchaToken();
    await tick();
    vi.advanceTimersByTime(CAPTCHA_TIMEOUT_MS + 1); // timerul primei cereri a fost oprit; al doilea expiră abia acum
    await expect(p2).rejects.toThrow('durează prea mult');
    const p3 = captchaToken();
    await tick();
    ts.last().opts.callback('tok-3');
    expect(await p3).toBe('tok-3');
    expect(document.getElementById('bt-captcha')).toBeNull();
  });

  it('cererile simultane rulează pe rând și fiecare primește tokenul ei', async () => {
    const { captchaToken } = await loadModule();
    const a = captchaToken();
    const b = captchaToken();
    await tick();
    expect(ts.widgets.size).toBe(1);
    ts.last().opts.callback('tok-a');
    expect(await a).toBe('tok-a');
    await tick();
    ts.last().opts.callback('tok-b');
    expect(await b).toBe('tok-b');
    expect(document.getElementById('bt-captcha')).toBeNull();
  });

  it('cleanupCaptcha scoate un rest vechi și nu dă eroare dacă nu există nimic', async () => {
    const { cleanupCaptcha } = await loadModule();
    const el = document.createElement('div'); el.id = 'bt-captcha'; document.body.appendChild(el);
    cleanupCaptcha();
    expect(document.getElementById('bt-captcha')).toBeNull();
    expect(() => cleanupCaptcha()).not.toThrow();
  });
});
