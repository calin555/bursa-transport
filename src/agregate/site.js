// Unde rulează modulul Agregate. Implicit: sub platforma CargoBursa, la /agregate/.
// Cu VITE_AGG_STANDALONE=1 (build-ul pentru constructbursa.ro): aplicația e la rădăcina domeniului, cu numele ConstructBursa,
// iar paginile platformei principale (termeni, confidențialitate, resetarea parolei, transporturi) sunt la VITE_MAIN_URL.
// Fișier fără importuri: îl folosește și vite.config.js (în Node, unde import.meta.env lipsește).
const env = import.meta.env || globalThis.process?.env || {};
const B = env.BASE_URL || globalThis.process?.env?.BASE_PATH || '/';
export const STANDALONE = env.VITE_AGG_STANDALONE === '1' || globalThis.process?.env?.VITE_AGG_STANDALONE === '1';
export const AGG_BASE = STANDALONE ? B : `${B}agregate/`;          // calea aplicației (paginile locale sunt sub ea)
export const AGG_ASSETS = `${B}agregate/`;                          // imaginile din public/agregate/
export const MAIN = (env.VITE_MAIN_URL || globalThis.process?.env?.VITE_MAIN_URL || B).replace(/\/?$/, '/');
export const BRAND = STANDALONE ? 'ConstructBursa' : 'CargoBursa Agregate';
export const SHORT_BRAND = STANDALONE ? 'ConstructBursa' : 'Agregate';
export const AGG_URL = env.VITE_AGG_URL || AGG_BASE;                 // selectorul de piață din platforma principală
