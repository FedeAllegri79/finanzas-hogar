"""Consultorio: sincronización cifrada con contraseña propia (repositorio simulado, varios archivos).

Uso: python3 -m http.server 8765 --directory app &  y luego  python3 tests/e2e_consultorio.py
Verifica: los datos de pacientes y los comprobantes llegan cifrados; el otro teléfono (solo hogar) no los ve
pero sí el total del mes como ingreso; otro teléfono con la contraseña correcta recupera todo (incluida la imagen);
con una contraseña incorrecta no se activa.
"""
import asyncio, base64, json, hashlib, os
from playwright.async_api import async_playwright

URL = os.environ.get('APP_URL', 'http://localhost:8765/')
FILES = {}
H = {'content-type': 'application/json', 'access-control-allow-origin': '*'}
IMG = 'data:image/jpeg;base64,' + base64.b64encode(b'\xff\xd8\xff\xe0' + b'0' * 64).decode()

async def github(route):
    req, u = route.request, route.request.url
    if req.method == 'GET' and u.endswith('/repos/FedeAllegri79/finanzas-datos'):
        return await route.fulfill(status=200, body=json.dumps({'private': True}), headers=H)
    path = u.split('/contents/')[-1] if '/contents/' in u else None
    if req.method == 'GET' and path:
        f = FILES.get(path)
        return await route.fulfill(status=200 if f else 404, body=json.dumps({**f, 'encoding': 'base64'}) if f else '{}', headers=H)
    if req.method == 'PUT' and path:
        body = json.loads(req.post_data); f = FILES.get(path)
        if f and body.get('sha') != f['sha']: return await route.fulfill(status=409, body='{}', headers=H)
        FILES[path] = {'content': body['content'], 'sha': hashlib.sha1(body['content'].encode()).hexdigest()}
        return await route.fulfill(status=200, body='{}', headers=H)
    await route.fulfill(status=200, body='', headers={**H, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'})

async def phone(b, yo):
    c = await b.new_context(viewport={'width': 390, 'height': 844})
    await c.route('https://api.github.com/**', github)
    await c.add_init_script(f"localStorage.setItem('fin.yo','{yo}')")
    p = await c.new_page(); errs = []
    p.on('pageerror', lambda e: errs.append(str(e)))
    p.on('dialog', lambda d: asyncio.ensure_future(d.accept('clave-hogar-123') if d.type == 'prompt' else d.accept()))
    await p.goto(URL); await p.wait_for_timeout(1500)
    await p.evaluate("import('./js/ctx.js').then(m=>m.ctx.go('ajustes',{},false))"); await p.wait_for_timeout(800)
    await p.fill('#tok', 'github_pat_TEST'); await p.fill('#pass', 'clave-hogar-123')
    await p.click('[data-act="connect"]'); await p.wait_for_timeout(2000)
    print('  conectado', yo, await p.evaluate("[localStorage.getItem('fin.gh.linked'), document.querySelector('.toast')?.textContent]"))
    return p, errs

async def activar(p, clave):
    await p.evaluate("import('./js/ctx.js').then(m=>m.ctx.go('consultorio',{},false))"); await p.wait_for_timeout(300)
    await p.fill('#p1', clave); await p.fill('#p2', clave); await p.click('#act'); await p.wait_for_timeout(2500)

async def main():
    ok = True
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
        A, ea = await phone(b, 'april')
        await activar(A, 'clave-consultorio-1')
        await A.evaluate(f"""import('./js/consultorio/datos.js').then(async K=>{{
          const p=K.guardar('pacientes',{{nombre:'Paciente Secreto',cuitFactura:'20111111112',pagadores:[]}});
          await K.guardarImagen('cob1','{IMG}');
          K.guardar('cobros',{{id:'cob1',fecha:'2026-12-02',monto:30000,pacienteId:p.id,banco:'Mercado Pago',tieneComp:true}});
          await K.sincronizar();}})""")
        await A.evaluate("import('./js/sync.js').then(m=>m.syncNow())"); await A.wait_for_timeout(1500)
        planos = {k: base64.b64decode(v['content']).decode() for k, v in FILES.items()}
        cif = all('Paciente Secreto' not in t and 'finanzas-hogar/cifrado' in t for t in planos.values())
        print('archivos:', sorted(FILES)); print('todo cifrado, sin nombres:', cif); ok &= cif
        ok &= 'datos/consultorio/comp/cob1.enc.json' in FILES
        F, ef = await phone(b, 'fede')
        ing = await F.evaluate("import('./js/store.js').then(s=>s.live('movs').filter(m=>m.consultorio).map(m=>m.monto+':'+m.deQuien))")
        print('Fede ve el ingreso del mes:', ing); ok &= ing == ['30000:april']
        nada = await F.evaluate("import('./js/consultorio/datos.js').then(K=>K.cs.pacientes.length)")
        print('Fede no tiene pacientes:', nada == 0); ok &= nada == 0
        X, ex = await phone(b, 'april')
        await activar(X, 'clave-incorrecta-99')
        mal = await X.evaluate("localStorage.getItem('fin.cons.on')")
        print('contraseña incorrecta no activa:', mal is None); ok &= mal is None
        C, ec = await phone(b, 'april')
        await activar(C, 'clave-consultorio-1'); await C.wait_for_timeout(1500)
        r = await C.evaluate("import('./js/consultorio/datos.js').then(async K=>[K.vivos('pacientes').map(p=>p.nombre).join(), (await K.imagen('cob1'))?.slice(0,22)])")
        print('otro teléfono de April recupera:', r); ok &= r[0] == 'Paciente Secreto' and r[1] == 'data:image/jpeg;base64'
        errs = ea + ef + ex + ec
        print('errores de página:', errs or 'ninguno'); ok &= not errs
        await b.close()
    print('RESULTADO:', 'OK' if ok else 'FALLA')
asyncio.run(main())
