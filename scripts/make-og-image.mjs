// Generează public/og-image.png (1200×630) pentru previzualizările de link (Open Graph). Rulare: node scripts/make-og-image.mjs
import fs from 'node:fs';
import { chromium } from 'playwright-core';
const logo = 'data:image/png;base64,' + fs.readFileSync(new URL('../public/brand/logo-full.png', import.meta.url)).toString('base64');
const html = `<!doctype html><html><body style="margin:0;width:1200px;height:630px;font-family:Inter,'DejaVu Sans',Arial,sans-serif;background:#fff;color:#0b2457;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:44px">
  <img src="${logo}" style="width:880px">
  <div style="font-size:34px;font-weight:700;letter-spacing:-.3px;text-align:center;max-width:1000px">Încărcături · camioane libere · licitații în timp real</div>
  <div style="position:absolute;bottom:0;left:0;right:0;height:14px;background:linear-gradient(90deg,#0b2457 0 60%,#ff6a13 60% 100%)"></div>
</body></html>`;
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.setContent(html);
await p.screenshot({ path: new URL('../public/og-image.png', import.meta.url).pathname });
await b.close();
console.log('public/og-image.png');
