"""Prueba de punta a punta: dos "teléfonos" sincronizando por un repositorio privado simulado.

Uso (desde la raíz del repositorio):
    python3 -m http.server 8765 --directory app &
    python3 tests/e2e_sync.py
Requiere: pip install playwright && playwright install chromium
Verifica: cifrado (el servidor nunca ve texto plano), fusión de altas/bajas, control de concurrencia por sha
y rechazo de contraseña incorrecta.
"""
import asyncio, base64, json, hashlib, os
from playwright.async_api import async_playwright

URL = os.environ.get('APP_URL', 'http://localhost:8765/')
FILE = {'content': None, 'sha': None}
H = {'content-type': 'application/json', 'access-control-allow-origin': '*'}

async def github(route):
    req, u = route.request, route.request.url
    if req.method == 'GET' and u.endswith('/repos/FedeAllegri79/finanzas-datos'):
        return await route.fulfill(status=200, body=json.dumps({'private': True}), headers=H)
    if req.method == 'GET' and '/contents/' in u:
        if not FILE['content']:
            return await route.fulfill(status=404, body='{}', headers=H)
        return await route.fulfill(status=200, body=json.dumps({'content': FILE['content'], 'sha': FILE['sha'], 'encoding': 'base64'}), headers=H)
    if req.method == 'PUT':
        body = json.loads(req.post_data)
        if FILE['sha'] and body.get('sha') != FILE['sha']:
            return await route.fulfill(status=409, body='{}', headers=H)  # alguien subió antes
        FILE['content'] = body['content']
        FILE['sha'] = hashlib.sha1(body['content'].encode()).hexdigest()
        return await route.fulfill(status=200, body='{}', headers=H)
    await route.fulfill(status=200, body='', headers={**H, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'})

async def phone(browser):
    c = await browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    await c.route('https://api.github.com/**', github)
    p = await c.new_page()
    errs = []
    p.on('pageerror', lambda e: errs.append(str(e)))
    p.on('dialog', lambda d: asyncio.ensure_future(d.accept('clave-de-prueba-123') if d.type == 'prompt' else d.accept()))
    await p.goto(URL, wait_until='domcontentloaded'); await p.wait_for_timeout(600)
    return p, errs

async def go(p, view):
    await p.evaluate(f"import('./js/ctx.js').then(m=>m.ctx.go('{view}',{{}},false))"); await p.wait_for_timeout(250)

async def connect(p, password='clave-de-prueba-123'):
    await go(p, 'ajustes')
    await p.fill('#tok', 'github_pat_TEST'); await p.fill('#pass', password)
    await p.click('[data-act="connect"]'); await p.wait_for_timeout(2500)

async def add_gasto(p, monto, desc):
    await go(p, 'resumen')
    await p.click('#fab'); await p.wait_for_timeout(300)
    await p.fill('.sheet input[data-k="monto"]', monto)
    await p.fill('.sheet input[data-k="desc"]', desc)
    await p.select_option('.sheet select[data-k="categoriaId"]', 'cat_variable_supermercado')
    await p.click('.sheet .hd .r'); await p.wait_for_timeout(300)

descs = "import('./js/store.js').then(s=>s.live('movs').map(m=>m.desc).sort())"
sync = "import('./js/sync.js').then(m=>m.syncNow())"

async def main():
    ok = True
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
        A, ea = await phone(b); B, eb = await phone(b)
        await connect(A)
        await add_gasto(A, '12.345,50', 'Coto'); await A.wait_for_timeout(3500)
        plano = base64.b64decode(FILE['content']).decode()
        cifrado = 'Coto' not in plano and '"formato": "finanzas-hogar/cifrado"' in plano
        print('cifrado en el repositorio:', cifrado); ok &= cifrado
        await B.evaluate("localStorage.setItem('fin.yo','april')")
        await connect(B)
        await add_gasto(B, '1000', 'Verdulería'); await B.wait_for_timeout(3500)
        await A.evaluate(sync); await A.wait_for_timeout(1500)
        la, lb = await A.evaluate(descs), await B.evaluate(descs)
        print('A:', la, 'B:', lb); ok &= la == lb == ['Coto', 'Verdulería']
        # Edición simultánea: los dos cargan y sincronizan a la vez (fuerza 409 y reintento)
        await add_gasto(A, '1', 'A-simultaneo'); await add_gasto(B, '2', 'B-simultaneo')
        await asyncio.gather(A.evaluate(sync), B.evaluate(sync)); await A.wait_for_timeout(4000)
        await A.evaluate(sync); await B.evaluate(sync); await A.wait_for_timeout(1500)
        la, lb = await A.evaluate(descs), await B.evaluate(descs)
        print('tras simultáneo A:', la); ok &= la == lb and 'A-simultaneo' in la and 'B-simultaneo' in la
        # Baja en B → desaparece en A
        await B.evaluate("import('./js/store.js').then(s=>s.remove('movs', s.live('movs').find(m=>m.desc==='Coto').id))"); await B.wait_for_timeout(3500)
        await A.evaluate(sync); await A.wait_for_timeout(1500)
        la = await A.evaluate(descs); print('A tras baja en B:', la); ok &= 'Coto' not in la
        # Contraseña incorrecta en un tercer teléfono
        C, ec = await phone(b)
        await connect(C, 'otra-clave-equivocada')
        estado = await C.evaluate("import('./js/sync.js').then(m=>m.syncCfg.ok)")
        print('tercer teléfono con contraseña incorrecta enlazado:', estado); ok &= estado is False
        errs = ea + eb + ec
        print('errores de página:', errs or 'ninguno'); ok &= not errs
        await b.close()
    print('RESULTADO:', 'OK' if ok else 'FALLA')
    raise SystemExit(0 if ok else 1)

asyncio.run(main())
