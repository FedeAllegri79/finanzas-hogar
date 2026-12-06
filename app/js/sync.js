// Sincronización entre teléfonos usando un repositorio PRIVADO de GitHub (finanzas-datos).
// Ciclo: bajar → descifrar → fusionar por registro → cifrar → subir.
// La subida usa el "sha" del archivo como control de concurrencia: si el otro teléfono subió
// algo en el medio, GitHub rechaza (409/422) y se repite el ciclo, así nunca se pisa nada.
// El token y la contraseña quedan solo en este teléfono (localStorage); nunca viajan al repositorio.
import { syncPayload, applyMerged, onLocalEdit, whoAmI } from './store.js';
import { encryptJSON, decryptJSON } from './crypto.js';
import { debounce } from './util.js';

const PATH = 'datos/finanzas.enc.json';
const API = 'https://api.github.com';
export const DEFAULT_REPO = 'FedeAllegri79/finanzas-datos';

const ls = (k, v) => (v === undefined ? localStorage.getItem(k) || '' : v ? localStorage.setItem(k, String(v).trim()) : localStorage.removeItem(k));
export const syncCfg = {
  get repo() { return ls('fin.gh.repo') || DEFAULT_REPO; }, set repo(v) { ls('fin.gh.repo', v); },
  get token() { return ls('fin.gh.token'); }, set token(v) { ls('fin.gh.token', v); },
  get pass() { return ls('fin.gh.pass'); }, set pass(v) { ls('fin.gh.pass', v); },
  get ok() { return !!(this.token && this.pass && this.repo && localStorage.getItem('fin.gh.linked')); },
};
export const syncStatus = { state: 'off', at: Number(localStorage.getItem('fin.gh.at')) || null, error: null, busy: false };
const statusListeners = new Set();
export const onSyncStatus = (fn) => statusListeners.add(fn);
const setStatus = (p) => { Object.assign(syncStatus, p); statusListeners.forEach((fn) => fn(syncStatus)); };

export class Conflict extends Error {}
export async function gh(path, opts = {}) {
  const r = await fetch(API + path, {
    ...opts,
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${syncCfg.token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
    cache: 'no-store',
  });
  if (r.status === 401) throw new Error('Token inválido o vencido (401). Generá uno nuevo en GitHub.');
  if (r.status === 403) throw new Error('El token no tiene permiso sobre el repositorio (403). Necesita "Contents: Read and write".');
  if (r.status === 404) return null;
  if (r.status === 409 || r.status === 422) throw new Conflict('conflicto');
  if (!r.ok) throw new Error(`GitHub respondió ${r.status}`);
  return r.json();
}

const toB64 = (s) => { const b = new TextEncoder().encode(s); let o = ''; for (let i = 0; i < b.length; i += 0x8000) o += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(o); };
const fromB64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

/** Lee un archivo cifrado del repositorio. Devuelve {env, sha} o null si todavía no existe. */
export async function readRemote(path = PATH) {
  const f = await gh(`/repos/${syncCfg.repo}/contents/${path}`);
  if (!f) return null;
  let b64 = f.content;
  if (!b64 || f.encoding === 'none') b64 = (await gh(`/repos/${syncCfg.repo}/git/blobs/${f.sha}`)).content; // archivos > 1 MB
  return { env: JSON.parse(fromB64(b64)), sha: f.sha };
}
export async function writeRemote(obj, prev, path = PATH, pass = syncCfg.pass) {
  const env = await encryptJSON(obj, pass, prev?.env?.salt);
  const body = { message: `sync: ${whoAmI()} ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`, content: toB64(JSON.stringify(env, null, 1)) };
  if (prev?.sha) body.sha = prev.sha;
  await gh(`/repos/${syncCfg.repo}/contents/${path}`, { method: 'PUT', body: JSON.stringify(body) });
}

/** Primer enlace del teléfono: verifica acceso, que el repo sea privado y la contraseña. Si el archivo no existe, lo crea (solo si se confirma). */
export async function link({ crearSiFalta }) {
  const repoInfo = await gh(`/repos/${syncCfg.repo}`);
  if (!repoInfo) throw new Error('No encuentro el repositorio. Revisá el nombre (usuario/repositorio) y que el token tenga acceso a él.');
  if (!repoInfo.private) throw new Error('El repositorio de datos es PÚBLICO. Hacelo privado antes de sincronizar.');
  const rem = await readRemote();
  if (rem) await decryptJSON(rem.env, syncCfg.pass); // valida la contraseña
  else if (!crearSiFalta) return 'falta';
  else await writeRemote(syncPayload(), null);
  localStorage.setItem('fin.gh.linked', '1');
  await syncNow();
  return rem ? 'enlazado' : 'creado';
}
export function unlink() { ['fin.gh.token', 'fin.gh.pass', 'fin.gh.linked'].forEach((k) => localStorage.removeItem(k)); setStatus({ state: 'off', error: null }); }

let running = null, again = false;
export function syncNow() {
  if (!syncCfg.ok) { setStatus({ state: 'off' }); return Promise.resolve(); }
  if (running) { again = true; return running; }
  running = (async () => {
    setStatus({ busy: true, state: 'syncing', error: null });
    try {
      for (let intento = 0; intento < 4; intento++) {
        try {
          const rem = await readRemote();
          let remoteData = null;
          if (rem) { remoteData = await decryptJSON(rem.env, syncCfg.pass); applyMerged(remoteData); }
          const mine = syncPayload();
          if (!remoteData || JSON.stringify(mine) !== JSON.stringify(remoteData)) await writeRemote(mine, rem);
          break;
        } catch (e) {
          if (!(e instanceof Conflict) || intento === 3) throw e;
          await new Promise((r) => setTimeout(r, 400 + Math.random() * 800)); // el otro teléfono subió justo: reintentar
        }
      }
      const at = Date.now();
      localStorage.setItem('fin.gh.at', at);
      setStatus({ busy: false, state: 'ok', at });
    } catch (e) {
      setStatus({ busy: false, state: navigator.onLine === false ? 'offline' : 'error', error: e.message });
    } finally {
      running = null;
      if (again) { again = false; syncNow(); }
    }
  })();
  return running;
}

export function startAutoSync() {
  const later = debounce(syncNow, 2500);
  onLocalEdit(later);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
  window.addEventListener('online', () => syncNow());
  setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, 120000);
  syncNow();
}
