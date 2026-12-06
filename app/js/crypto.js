// Cifrado de extremo a extremo de los datos sincronizados.
// AES-GCM 256 con clave derivada de una contraseña (PBKDF2-SHA256). Todo ocurre en el teléfono:
// a GitHub solo llega texto cifrado. Sin la contraseña, el archivo no se puede leer.

const ITER = 310000; // iteraciones PBKDF2 (recomendación OWASP para SHA-256)
const enc = new TextEncoder(), dec = new TextDecoder();

const b64 = (buf) => { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

const keyCache = new Map(); // `${salt}|${iter}|${pass}` → CryptoKey
async function deriveKey(pass, saltB64, iter) {
  const k = `${saltB64}|${iter}|${pass}`;
  if (keyCache.has(k)) return keyCache.get(k);
  const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(saltB64), iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  keyCache.set(k, key);
  return key;
}

/** Cifra un objeto. Reusa la sal del archivo existente (si hay) para no re-derivar la clave en cada guardado. */
export async function encryptJSON(obj, pass, saltB64 = null) {
  const salt = saltB64 || b64(crypto.getRandomValues(new Uint8Array(16)));
  const iv = crypto.getRandomValues(new Uint8Array(12)); // IV nuevo en cada escritura
  const key = await deriveKey(pass, salt, ITER);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj)));
  return { formato: 'finanzas-hogar/cifrado', v: 1, alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iter: ITER, salt, iv: b64(iv), datos: b64(ct) };
}

/** Descifra. Lanza Error('Contraseña incorrecta…') si la contraseña no coincide (GCM verifica integridad). */
export async function decryptJSON(env, pass) {
  if (!env || env.formato !== 'finanzas-hogar/cifrado') throw new Error('El archivo de datos no tiene el formato esperado.');
  const key = await deriveKey(pass, env.salt, env.iter || ITER);
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, key, unb64(env.datos));
    return JSON.parse(dec.decode(pt));
  } catch {
    throw new Error('Contraseña incorrecta (o archivo dañado).');
  }
}
