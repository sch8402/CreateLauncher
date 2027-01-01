"""Validate bounded diagnostics from supported Create Launcher versions."""
import json
import re
import sqlite3
import time
import threading
from contextlib import closing
from diagnostic_file import valid_file, make_file, overview
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DB = ROOT / "create-api" / "crash-reports.sqlite3"
CACHE = ROOT / "create-server" / "usercache.json"
CATALOG = json.loads(Path(__file__).with_name("crash-mods.json").read_text("utf-8"))
# Preserve the exact diagnostic allowlists of older clients.
CATALOG_321 = json.loads(Path(__file__).with_name("crash-mods-321.json").read_text("utf-8"))
CATALOG_320 = {**CATALOG_321, "create_server_guide":"1.1.20"}
CATALOG_319 = json.loads(Path(__file__).with_name("crash-mods-319.json").read_text("utf-8"))
CATALOG_318 = json.loads(Path(__file__).with_name("crash-mods-318.json").read_text("utf-8"))
CATALOG_317 = {k: v for k, v in CATALOG_318.items() if k not in ("create_food_compat", "create_flywheel_vulkan")}
CATALOG_317.update(create_server_guide="1.1.17",create_nickname="1.2.0",vanillareforge="1.0.0-alpha.8+26.4")
CATALOG_316 = {**CATALOG_317, "vanillareforge": "1.0.0-alpha.7+26.4", "create_server_guide": "1.1.16"}
CATALOG_315 = {k: v for k, v in CATALOG_316.items()
               if k not in ("vanillareforge", "wildevents", "create_join_client", "create_companion", "create_skin_layers_bridge")}
CATALOG_315.update(vanillaraid="0.10.1+26.4.hard.16", create_trade="0.1.0", create_server_guide="1.1.14")
CATALOG_313 = {k: v for k, v in CATALOG_315.items() if k not in ("create_map", "create_trade", "create_recall", "create_lantern")}
CATALOG_313.update(create_nickname="1.1.2", create_server_guide="1.1.12")
CATALOG_312 = {k: v for k, v in CATALOG_313.items() if k not in ("create_skin_faces", "create_vulkan_guard")}
CATALOG_312["create_skin"] = "0.2.2"
CATALOG_311 = {**CATALOG_312, "chat_heads": "1.3.5", "create_skin": "0.2.1", "vanillaraid": "0.6.1+26.4", "create_server_guide": "1.1.11"}
REASONS = {
    "vk_timeout_6s": "Vulkan 동기화 대기 6초 초과",
    "gpu_lost": "그래픽 장치 연결 손실",
    "memory": "메모리 부족", "mixin": "모드 코드 적용 실패",
    "linkage": "클래스 또는 메서드 로드 실패", "null_pointer": "빈 객체 참조",
    "index": "범위 밖 인덱스 접근", "stack": "호출 스택 초과",
    "state": "잘못된 실행 상태", "native": "네이티브 메모리 접근 오류",
    "render": "화면 렌더링 오류", "other": "기타 예외", "unknown": "비정상 종료 · 원인 미확인"
}
STAGES = {"gui_before_blur": "GUI 흐림 효과 직전", "render": "화면 렌더링",
          "startup": "시작 중", "unknown": "단계 미확인"}
FIELDS = {"name", "at", "version", "memory", "reason", "stage", "related"}
DAY = 86400000
LIMIT = 1000
LOCK = threading.Lock()


DIAGNOSTICS = {"screen","position","frames","gpu","driver","backend","logState","events"}
GPU = re.compile(
    r"(?:AMD Radeon (?:RX )?\d{3,4}(?:M|S|G| XT| XTX| GRE)?|"
    r"NVIDIA (?:GeForce )?(?:GTX|RTX|GT) \d{3,4}(?: Ti)?(?: SUPER)?(?: Laptop GPU)?|"
    r"Intel(?:\(R\))? Arc(?:\(TM\))? [AB]\d{3,4}M?)", re.ASCII | re.IGNORECASE)
SCREENS = "unknown loading world chat inventory enchant xaero pause container craft title settings guide disconnected other".split()
EVENTS = "vk_wait gpu_lost memory map font vulkan gl texture shader mixin network resources exception other".split()


def valid_details(d):
    if not isinstance(d,dict) or set(d)!=DIAGNOSTICS:
        return False
    if d["screen"] not in SCREENS or d["backend"] not in (None,"vulkan","opengl"):
        return False
    gpu,driver=d["gpu"],d["driver"]
    if gpu is not None and (type(gpu) is not str or not GPU.fullmatch(gpu)):
        return False
    if driver is not None and (type(driver) is not str or not re.fullmatch(
            r"[0-9]{1,5}(?:\.[0-9]{1,5}){1,4}",driver)):
        return False
    pos=d["position"]
    if pos is not None and not (type(pos) is list and len(pos)==4 and
            pos[0] in ("overworld","nether","end","keep","raid_realm") and
            all(type(n) is int and abs(n)<=bound for n,bound in zip(pos[1:],(30000000,4096,30000000)))):
        return False
    frames=d["frames"]
    if frames is not None and not (type(frames) is list and len(frames)==3 and
            all(type(n) is int and 0<=n<=bound for n,bound in zip(frames,(60000,9999,60000)))):
        return False
    if d["logState"] not in ("ok","limited","missing","no_window"):
        return False
    items=d["events"]
    return (type(items) is list and len(items)<=60 and
            all(type(row) is list and len(row)==4 and type(row[0]) is int and 0<=row[0]<=30
                and row[1] in ("WARN","ERROR","FATAL") and row[2] in EVENTS
                and type(row[3]) is int and 1<=row[3]<=9999 for row in items))



def valid(data, now):
    if not isinstance(data, dict) or set(data) not in (FIELDS, FIELDS | {"details"}, FIELDS | {"details","diagnostic"}):
        return False
    if "diagnostic" in data and (data["version"] not in ("3.1.21","3.1.22") or not valid_file(data["diagnostic"])):
        return False
    if "details" in data and not valid_details(data["details"]):
        return False
    if not all(type(data[key]) is str for key in ("name", "version", "reason", "stage")):
        return False
    if not (re.fullmatch(r"[A-Za-z0-9_]{1,16}", data["name"])
            and re.fullmatch(r"\d{1,3}\.\d{1,3}\.\d{1,3}", data["version"], re.ASCII)
            and data["reason"] in REASONS and data["stage"] in STAGES
            and type(data["at"]) is int and now - 7*DAY <= data["at"] <= now + 300000):
        return False
    memory = data["memory"]
    if memory is not None and not (type(memory) is int and 1 <= memory <= 262144):
        return False
    catalog = {"3.1.11": CATALOG_311, "3.1.12": CATALOG_312, "3.1.13": CATALOG_313,
               "3.1.16": CATALOG_316, "3.1.17": CATALOG_317, "3.1.18": CATALOG_318, "3.1.19": CATALOG_319,
               "3.1.20": CATALOG_320, "3.1.21": CATALOG_321, "3.1.22": CATALOG}.get(data["version"], CATALOG_315)
    items = data["related"]
    return (isinstance(items, list) and len(items) <= 3 and
            all(isinstance(item, dict) and set(item) == {"id", "version"}
                and type(item["id"]) is str and item["id"] in catalog
                and item["version"] == catalog[item["id"]] for item in items))


def store(data):
    now = int(time.time()*1000)
    if not valid(data, now):
        return 400
    if not LOCK.acquire(timeout=0.25):
        return 429
    try:
        # Offline names are hints, not authenticated identities. Never use them for moderation.
        known = json.loads(CACHE.read_text("utf-8"))
        name = data["name"]
        if not any(isinstance(p, dict) and p.get("name") == name for p in known):
            return 403
        if not DB.exists():
            DB.touch(mode=0o600, exist_ok=True)
        with closing(sqlite3.connect(DB, timeout=1)) as db, db:
            db.execute("""CREATE TABLE IF NOT EXISTS crashes (
                received INTEGER, name TEXT, stamp INTEGER, body TEXT,
                UNIQUE(name,stamp))""")
            if db.execute("SELECT 1 FROM crashes WHERE name=? AND stamp=?",
                          (name, data["at"])).fetchone():
                return 200
            total, per_name = db.execute(
                "SELECT count(*),count(CASE WHEN name=? THEN 1 END) FROM crashes WHERE received>?",
                (name, now-60000)).fetchone()
            if total >= 60 or per_name >= 8:
                return 429
            db.execute("INSERT INTO crashes VALUES(?,?,?,?)",
                       (now, name, data["at"], json.dumps(data, separators=(",", ":"))))
            db.execute("""DELETE FROM crashes WHERE rowid IN
                       (SELECT rowid FROM crashes ORDER BY rowid DESC LIMIT -1 OFFSET ?)""", (LIMIT,))
        return 201
    finally:
        LOCK.release()


def receive(handler):
    if handler.headers.get_content_type() != "application/json":
        return handler.reply(415, {"ok": False})
    try:
        size = int(handler.headers.get("Content-Length", "0"))
        if size <= 0 or size > 20480 or handler.headers.get("Transfer-Encoding"):
            return handler.reply(413, {"ok": False})
        raw = handler.rfile.read(size)
        if len(raw) != size:
            return handler.reply(400, {"ok": False})
        data = json.loads(raw.decode("utf-8"))
    except (ValueError, RecursionError):
        return handler.reply(400, {"ok": False})
    try:
        status = store(data)
    except (OSError, ValueError, sqlite3.Error, TypeError):
        status = 503
    # A duplicate must never claim a second diagnostic was stored.
    attached = status == 201 and "diagnostic" in data
    return handler.reply(status, {"ok": status in (200, 201), "diagnostic": attached})


def reports():
    if not DB.is_file():
        return []
    with closing(sqlite3.connect(DB.as_uri()+"?mode=ro", uri=True, timeout=1)) as db:
        if not db.execute("SELECT 1 FROM sqlite_master WHERE name='crashes'").fetchone():
            return []
        rows = db.execute("""SELECT rowid,body FROM crashes ORDER BY stamp DESC LIMIT ?""", (LIMIT,))
        result = []
        for key, body in rows:
            item = json.loads(body)
            doc=item.pop("diagnostic",None)
            if doc and valid_file(doc):
                item["record"]=str(key)+"-"+str(item["at"])
                item["finding"]=overview(doc)
            item["summary"] = REASONS[item["reason"]]
            item["phase"] = STAGES[item["stage"]]
            result.append(item)
        return result


def install_admin(app):
    from flask import jsonify, session, make_response

    def private(data,status=200):
        response=make_response(jsonify(data),status)
        response.headers["Cache-Control"]="private, no-store"
        response.headers["X-Content-Type-Options"]="nosniff"
        return response

    @app.get("/api/crash-reports/<int:record>-<int:stamp>/diagnostic")
    def crash_report_file(record, stamp):
        if not session.get("authenticated"):
            return private({"error":"로그인이 필요합니다."},401)
        if not DB.is_file() or max(record,stamp)>2**63-1:
            return private({"error":"해당 진단 파일이 없습니다."},404)
        try:
            with closing(sqlite3.connect(DB.as_uri()+"?mode=ro", uri=True, timeout=1)) as db:
                row=db.execute("SELECT body FROM crashes WHERE rowid=? AND stamp=?",(record,stamp)).fetchone()
            item=json.loads(row[0]) if row else None
            if not item or "diagnostic" not in item or not valid(item,item["at"]):
                return private({"error":"해당 진단 파일이 없습니다."},404)
            item["summary"]=REASONS[item["reason"]]
            item["phase"]=STAGES[item["stage"]]
            return private(make_file(item))
        except (OSError, ValueError, KeyError, TypeError, sqlite3.Error):
            return private({"error":"진단 파일을 읽지 못했습니다."},503)

    @app.get("/api/crash-reports")
    def crash_reports_list():
        if not session.get("authenticated"):
            return jsonify(error="로그인이 필요합니다."), 401
        try:
            return private({"reports":reports()})
        except (OSError, ValueError, KeyError, sqlite3.Error):
            return jsonify(error="크래시 기록을 읽을 수 없습니다."), 503
