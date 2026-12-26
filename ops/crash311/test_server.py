import json
import sqlite3
import tempfile
import time
import unittest
from pathlib import Path
from flask import Flask
import crash_reports as cr


class CrashTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        cr.CACHE = Path(tmp.name)/"usercache.json"
        cr.DB = Path(tmp.name)/"test.sqlite"
        cr.CACHE.write_text('[{"name":"Example"}]', encoding="utf-8")
        self.data = dict(name="Example",at=int(time.time()*1000),reason="vk_timeout_6s",
                         stage="gui_before_blur",related=[dict(id="xaeroworldmap",version="1.47.5")],
                         memory=4096, version="3.1.11")

    def test_chat_face_upgrade(self):
        for version, mod, mod_version, expected in [
            ("3.1.11", "chat_heads", "1.3.5", True),
            ("3.1.11", "create_skin", "0.2.1", True),
            ("3.1.14", "create_lantern", "0.1.0", True),
            ("3.1.13", "create_lantern", "0.1.0", False),
            ("3.1.14", "create_map", "0.1.0", True),
            ("3.1.13", "create_map", "0.1.0", False),
            ("3.1.14", "create_nickname", "1.2.0", True),
            ("3.1.13", "create_nickname", "1.2.0", False),
            ("3.1.14", "create_recall", "0.1.0", True),
            ("3.1.13", "create_recall", "0.1.0", False),
            ("3.1.14", "create_server_guide", "1.1.14", True),
            ("3.1.13", "create_server_guide", "1.1.14", False),
            ("3.1.14", "create_trade", "0.1.0", True),
            ("3.1.13", "create_trade", "0.1.0", False),
            ("3.1.13", "create_nickname", "1.1.2", True),
            ("3.1.14", "create_nickname", "1.1.2", False),
            ("3.1.13", "create_server_guide", "1.1.12", True),
            ("3.1.14", "create_server_guide", "1.1.12", False),
            ("3.1.13", "create_skin", "0.2.3", True),
            ("3.1.13", "create_skin_faces", "0.2.3", True),
            ("3.1.13", "create_vulkan_guard", "0.1.1", True),
            ("3.1.12", "create_vulkan_guard", "0.1.1", False),
            ("3.1.12", "chat_heads", "1.3.5", False),
            ("3.1.12", "create_skin", "0.2.2", True),
            ("3.1.12", "create_skin", "0.2.1", False),
        ]:
            data = dict(self.data, version=version, related=[dict(id=mod, version=mod_version)])
            self.assertEqual(cr.valid(data, data["at"]), expected)

    def test_closed_payload(self):
        for extra in [dict(chat="chat"), dict(reason="message"), dict(name="../path"),
                      dict(memory=True), dict(related=[{"id":"unknown","version":"1"}]),
                      dict(related=[{"id":"xaeroworldmap","version":"personal info"}]),
                      dict(stage="sensitive"), dict(version="raw"), dict(at=0)]:
            self.assertEqual(cr.store({**self.data, **extra}),400)
        self.assertEqual(cr.store({**self.data, "name":"Unknown"}),403)
        self.assertFalse(cr.DB.exists())

    def test_admin(self):
        app=Flask(__name__)
        app.secret_key="only-for-isolated-test"
        cr.install_admin(app)
        client=app.test_client()
        url="/api/crash-reports"
        self.assertEqual(client.get(url).status_code,401)
        with client.session_transaction() as session:
            session["authenticated"]=True
        self.assertEqual(client.get(url).json["reports"],[])
        self.assertEqual(cr.store(self.data),201)
        self.assertEqual(cr.store(self.data),200)
        saved=client.get(url).json["reports"]
        self.assertEqual(len(saved),1)
        self.assertIn("Vulkan",saved[0]["summary"])
        self.assertEqual(client.post(url).status_code,405)

    def test_capacity(self):
        old = cr.LIMIT
        self.addCleanup(setattr,cr,"LIMIT",old)
        for i in range(8):
            self.assertEqual(cr.store({**self.data,"at":self.data["at"]-i}),201)
        self.assertEqual(cr.store({**self.data,"at":self.data["at"]-9}),429)
        db=sqlite3.connect(cr.DB)
        db.execute("UPDATE crashes SET received=0")
        db.commit()
        db.close()
        cr.LIMIT=3
        self.assertEqual(cr.store({**self.data,"at":self.data["at"]-10}),201)
        self.assertEqual(len(cr.reports()),3)


if __name__ == "__main__":
    unittest.main()

