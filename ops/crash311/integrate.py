"""Apply to an offline copy of the Create stack. Existing login and proxy stay in place."""
from pathlib import Path
import argparse
import shutil

HERE = Path(__file__).resolve().parent


def snippet(name):
    return (HERE / name).read_text(encoding="utf-8").strip()


def replace(source, anchor, value):
    if source.count(anchor) != 1:
        raise ValueError("Unexpected source layout: " + anchor[:50])
    return source.replace(anchor, value, 1)


def integrate(root):
    api = root / "create-api/skin_api.py"
    app = root / "create-webadmin/app.py"
    dashboard = root / "create-webadmin/templates/dashboard.html"
    common = root / "create-common"
    a, b, html = [p.read_text("utf-8") for p in [api, app, dashboard]]
    if "crash_reports" in a+b or "crash-panel" in html:
        raise ValueError("Already integrated or partial upgrade")
    for file in ("crash_reports.py", "diagnostic_file.py", "crash-mods.json", "crash-mods-318.json", "crash-mods-319.json"):
        if (common / file).exists():
            raise ValueError("Existing module: " + file)
    a = replace(a, "class API(BaseHTTPRequestHandler):", '''sys.path.insert(0, str(ROOT.parent / "create-common"))
import crash_reports


class API(BaseHTTPRequestHandler):''')
    a = replace(a, "    def do_PUT(self):", '''    def do_PUT(self):
        if self.path == "/v1/offline/reports/crash":
            return crash_reports.receive(self)
''')
    b = replace(b, "\ninstall(app)\n", "\ninstall(app)\nimport crash_reports\ncrash_reports.install_admin(app)\n")
    nav = '  <button class="nav-item" data-page="players">'
    html = replace(html, nav, '  <button class="nav-item" data-page="crashes">크래시 관리</button>\n' + nav)
    html = replace(html, '</style>', snippet('panel.css') + '\n</style>')
    html = replace(html, '</main>', snippet('panel.html') + '\n</main>')
    html = replace(html, 'function setupNavigation(){', snippet('panel.js')+'\n\nfunction setupNavigation(){')
    html = replace(html, '  const definitions = {', """  const definitions = {
    crashes:['크래시 관리','동의한 플레이어의 게임 비정상 종료 보고'],""")
    html = replace(html, "    if(node.querySelector('#admin-console'))", """    if(node.id === 'crash-panel') page = 'crashes';
    else if(node.querySelector('#admin-console'))""")
    html = replace(html, '  function navigate(key){', """  const loadCrashes = installCrashPanel();
  function navigate(key){
    if(key === 'crashes') loadCrashes();""")
    compile(a, str(api), "exec")
    compile(b, str(app), "exec")
    common.mkdir(exist_ok=True)
    for file in ("crash_reports.py", "diagnostic_file.py", "crash-mods.json", "crash-mods-318.json", "crash-mods-319.json"):
        shutil.copyfile(HERE / file, common / file)
    for file, content in [(api,a), (app,b), (dashboard,html)]:
        file.write_text(content, encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("staging", type=Path)
    integrate(parser.parse_args().staging)

