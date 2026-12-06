// Precios y datos de mercado: Finnhub (acciones, CEDEARs vía subyacente, SPY) y CoinGecko (cripto).
import { state, setCache, live } from './store.js';
import { D } from './util.js';

let CEDEARS = null, SPY = null;
export async function cedears() {
  if (!CEDEARS) CEDEARS = await (await fetch('./data/cedears.json')).json();
  return CEDEARS;
}
export async function spyHist() {
  if (!SPY) SPY = await (await fetch('./data/spy.json')).json();
  return SPY;
}

const key = () => (state.config.finnhubKey || '').trim();
async function finnhub(path) {
  const r = await fetch(`https://finnhub.io/api/v1${path}${path.includes('?') ? '&' : '?'}token=${encodeURIComponent(key())}`);
  if (r.status === 429) throw new Error('Finnhub: demasiadas consultas, probá en un minuto.');
  if (r.status === 401 || r.status === 403) throw new Error('Finnhub: API key inválida o sin acceso a este dato.');
  if (!r.ok) throw new Error('Finnhub ' + r.status);
  return r.json();
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Tickers de mercado (EE.UU.) de la cartera: subyacentes de CEDEARs, acciones/ETFs y SPY. */
export function tickersCartera() {
  const set = new Set(['SPY']);
  for (const A of live('activos')) if (['cedear', 'accionUS'].includes(A.tipo) && A.ticker && !A.usarManual) set.add((A.usTicker || A.ticker).toUpperCase());
  return [...set];
}

/** Actualiza precios vencidos (más de 15 min). Devuelve {ok, err}. */
export async function refreshPrecios({ force = false } = {}) {
  const res = { ok: 0, err: null };
  if (key()) {
    for (const t of tickersCartera()) {
      const q = state.cache.precios[t];
      if (!force && q && Date.now() - q.at < 15 * 60e3) continue;
      try {
        const j = await finnhub(`/quote?symbol=${encodeURIComponent(t)}`);
        if (j && j.c) { setCache({ precios: { ...state.cache.precios, [t]: { c: j.c, dp: j.dp, pc: j.pc, d: D.today(), at: Date.now() } } }); res.ok++; }
      } catch (e) { res.err = e.message; if (/demasiadas/.test(e.message)) break; }
      await sleep(250);
    }
  } else res.err = 'Falta la API key de Finnhub (Ajustes).';
  // Cripto
  const ids = [...new Set(live('activos').filter((A) => A.tipo === 'cripto' && A.cgId && !A.usarManual).map((A) => A.cgId))];
  if (ids.length) {
    try {
      const r = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${ids.join(',')}&vs_currencies=usd&include_24hr_change=true`);
      const j = await r.json();
      const p = { ...state.cache.precios };
      for (const id of ids) if (j[id]?.usd) { p['cg:' + id] = { c: j[id].usd, dp: j[id].usd_24h_change, d: D.today(), at: Date.now() }; res.ok++; }
      setCache({ precios: p });
    } catch (e) { res.err = res.err || 'CoinGecko: ' + e.message; }
  }
  return res;
}

/** Métricas fundamentales básicas + tendencia de recomendaciones de analistas (endpoints gratuitos de Finnhub). */
export async function refreshFundamentals(ticker, { force = false } = {}) {
  const t = ticker.toUpperCase();
  const m = state.cache.metricas[t];
  if (!force && m && Date.now() - m.at < 24 * 3600e3) return m;
  const [met, rec, prof] = await Promise.all([
    finnhub(`/stock/metric?symbol=${t}&metric=all`).catch(() => null),
    finnhub(`/stock/recommendation?symbol=${t}`).catch(() => null),
    finnhub(`/stock/profile2?symbol=${t}`).catch(() => null),
  ]);
  const x = met?.metric || {};
  const out = {
    at: Date.now(),
    nombre: prof?.name, sector: prof?.finnhubIndustry, pais: prof?.country, logo: prof?.logo, web: prof?.weburl,
    mktCap: x.marketCapitalization, pe: x.peTTM ?? x.peBasicExclExtraTTM, pb: x.pbQuarterly, ps: x.psTTM,
    eps: x.epsTTM, epsGrowth: x.epsGrowthTTMYoy, revGrowth: x.revenueGrowthTTMYoy, margenNeto: x.netProfitMarginTTM,
    roe: x.roeTTM, deudaPatrimonio: x['totalDebt/totalEquityQuarterly'], divYield: x.currentDividendYieldTTM ?? x.dividendYieldIndicatedAnnual,
    beta: x.beta, hi52: x['52WeekHigh'], lo52: x['52WeekLow'], ret52: x['52WeekPriceReturnDaily'],
    reco: Array.isArray(rec) && rec[0] ? rec[0] : null,
  };
  setCache({ metricas: { ...state.cache.metricas, [t]: out } });
  return out;
}

export async function buscarCripto(q) {
  const r = await fetch(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q)}`);
  const j = await r.json();
  return (j.coins || []).slice(0, 8).map((c) => ({ id: c.id, nombre: c.name, symbol: c.symbol }));
}
