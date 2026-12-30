#!/usr/bin/env python3
"""Genera conta-presenze-offline.html: un solo file, senza server né Firebase, solo modalità prova."""
import pathlib, re
root = pathlib.Path(__file__).parent
read = lambda p: (root / p).read_text(encoding='utf-8')
footer = re.search(r'<footer.*?</footer>', read('index.html')).group(0)

def must(src, old, new):
    assert old in src, old[:40]
    return src.replace(old, new)

store = read('js/store.js')
store = store[:store.index('async function firebaseStore()')] + store[store.index('function demoStore()'):]
store = must(store, "import { firebaseConfig } from './config.js?v=3.0';", "const firebaseConfig = {};")
store = must(store, "const SDK = 'https://www.gstatic.com/firebasejs/13.5.0';\n", "")
store = must(store, "export const createStore = () => isDemo ? Promise.resolve(demoStore()) : firebaseStore();",
             "export const createStore = () => Promise.resolve(demoStore());")

def strip(src):
    src = re.sub(r"^import [^\n]*\n", "", src, flags=re.M)
    return re.sub(r"^export ", "", src, flags=re.M)

js = "\n".join(strip(s) for s in [read('js/ui.js'), read('js/schedule.js'), read('js/log.js'), read('js/pdf.js'), read('js/backup.js'), read('js/crop.js'), read('js/share.js'), store, read('js/special.js'), read('js/user.js'), read('js/admin.js'), read('js/home.js'), read('js/app.js')])
js = js.replace('Configura Firebase per condividerli.', 'Versione di prova offline.')
js = js.replace('</script', '<\\/script')
html = f"""<!doctype html>
<html lang="it"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Gestore Presenze (prova offline)</title>
<style>{read('style.css')}</style></head>
<body><div id="banner" hidden></div><div class="topbar">{footer}<button type="button" id="logbtn" hidden>Mostra Log</button><button type="button" id="adminbtn">ADMIN</button></div><main id="app"><p class="muted">Caricamento…</p></main><div id="toast" role="status" hidden></div>
<script>(async () => {{ 'use strict';
{js}
}})();</script></body></html>
"""
out = root.parent / 'conta-presenze-offline.html'
out.write_text(html, encoding='utf-8')
print(out, len(html) // 1024, 'KB')
