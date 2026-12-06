// Generează public/og-image.png (1200×630) pentru previzualizările de link (Open Graph). Rulare: node scripts/make-og-image.mjs
import fs from 'node:fs';
import { chromium } from 'playwright-core';
const svg = fs.readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8');
const html = `<!doctype html><html><body style="margin:0;width:1200px;height:630px;font-family:Inter,'DejaVu Sans',Arial,sans-serif;background:linear-gradient(135deg,#0a1730 0%,#12306b 60%,#1f5eff 100%);color:#fff;display:flex;align-items:center">
<div style="padding:0 90px">
  <div style="display:flex;align-items:center;gap:22px;margin-bottom:38px"><div style="width:84px;height:84px">${svg.replace('<svg', '<svg width="84" height="84"')}</div>
  <div style="font-size:46px;font-weight:800;letter-spacing:-.5px">Bursa Transport</div></div>
  <div style="font-size:60px;font-weight:800;line-height:1.08;letter-spacing:-1px;max-width:980px">Licitații de transport marfă în România și Europa</div>
  <div style="font-size:30px;opacity:.85;margin-top:26px">Încărcături · camioane libere · oferte în timp real · cont gratuit în 60 de secunde</div>
</div></body></html>`;
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.setContent(html);
await p.screenshot({ path: new URL('../public/og-image.png', import.meta.url).pathname });
await b.close();
console.log('public/og-image.png');
