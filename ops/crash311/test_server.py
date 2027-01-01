import json
import sqlite3
from contextlib import closing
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

    def test_321_file_and_admin(self):
        import io
        from email.message import Message
        from types import SimpleNamespace
        t=self.data["at"]
        info=dict(screen="world",position=["overworld",8,70,29],frames=[22,0,3],
                  gpu="NVIDIA GeForce GTX 1660",backend="vulkan",driver="621.14",logState="ok",events=[])
        doc=dict(state=[0,None,60,1,None],truncated=False,errors=[dict(type="java.lang.RuntimeException",
            code="entity_vertex",frames=[["net.caffeinemc.mods.sodium.client.VertexSerializerFactory.createMemoryTransferList",177],
                                         ["net.caffeinemc.mods.sodium.client.EntityRenderer.renderCuboid",34]])])
        sample=Path(__file__).with_name("sample.json")
        if sample.is_file():
            doc=json.loads(sample.read_bytes())
            self.assertEqual(len(doc["errors"][0]["frames"]),35)
        data=dict(self.data,version="3.1.21",stage="render",reason="render",details=info,diagnostic=doc,
                  related=[dict(id="sodium",version=cr.CATALOG["sodium"])])
        def submit(body):
            headers=Message()
            headers["Content-Type"]="application/json"
            headers["Content-Length"]=str(len(body))
            return cr.receive(SimpleNamespace(headers=headers,rfile=io.BytesIO(body),reply=lambda status,obj:(status,obj)))
        self.assertEqual(submit(b"x"*20481)[0],413)
        for bad in (dict(doc,raw="private"),dict(doc,state=[0,0,1,1,6000]),
                    dict(doc,errors=[dict(doc["errors"][0],frames=[["C:/Users/PRIVATE",7]])]),
                    dict(doc,errors=[dict(doc["errors"][0],code="secret")])):
            self.assertEqual(submit(json.dumps(dict(data,diagnostic=bad)).encode())[0],400)
        self.assertFalse(cr.valid(dict(data,version="3.1.20"),t))
        self.assertEqual(submit(json.dumps(data).encode()),(201,{"ok":True,"diagnostic":True}))
        app=Flask(__name__)
        app.secret_key="isolated-test-only"
        cr.install_admin(app)
        client=app.test_client()
        row=cr.reports()[0]
        self.assertNotIn("diagnostic",row)
        self.assertIn("177",row["finding"]["fault"])
        url="/api/crash-reports/"+row["record"]+"/diagnostic"
        self.assertEqual(client.get(url).status_code,401)
        with client.session_transaction() as session:session["authenticated"]=True
        out=client.get(url)
        self.assertEqual(out.status_code,200)
        self.assertIn("no-store",out.headers["Cache-Control"])
        self.assertTrue(out.json["name"].endswith("-client.txt"))
        text=out.json["text"]
        for term in ("mc_Entity RG16_UINT offset:28","물 접촉","177","겉날개","오버월드","sodium","[추정]"):
            self.assertIn(term,text)
        self.assertNotIn("Example",text)
        self.assertEqual(client.get(url.replace(str(t),str(t+1))).status_code,404)
        self.assertEqual(client.post(url).status_code,405)

    def test_release_320(self):
        self.assertNotIn('punchy', cr.CATALOG)
        self.assertNotIn('craftguide_ko', cr.CATALOG)
        for mod in ('fwa','subtle_effects','respackopts','libjf','fzzy_config','create_lantern'):
            self.assertEqual(cr.CATALOG[mod], cr.CATALOG_319[mod])
        for catalog, version in ((cr.CATALOG,'3.1.22'),(cr.CATALOG_321,'3.1.21'),(cr.CATALOG_320,'3.1.20'),(cr.CATALOG_319,'3.1.19')):
            for key in ('create_server_guide','punchy','create_frames','fwa','subtle_effects','wildevents',
                        'vanillaraid','vanillareforge','create_companion','create_korean_ui','create_sorting_ui'):
                for old in [cr.CATALOG_319, cr.CATALOG_320, cr.CATALOG_321, cr.CATALOG]:
                    if key not in old: continue
                    sample=dict(self.data,version=version,related=[dict(id=key,version=old[key])])
                    self.assertEqual(cr.valid(sample,sample['at']),catalog.get(key)==old[key],(version,key))
        
    def test_animations_319(self):
        pair = [dict(id='punchy', version='3.2d'), dict(id='fwa', version='1.3.19')]
        for version, mods, expected in [('3.1.19', pair, True), ('3.1.18', pair[:1], False),
                                        ('3.1.18', pair[1:], False), ('3.1.17', pair, False),
                                        ('3.1.19', [dict(id='punchy', version='3.2c')], False),
                                        ('3.1.19', [dict(id='fwa', version='1.3.18')], False)]:
            sample = dict(self.data, version=version, related=mods)
            self.assertEqual(cr.valid(sample, sample['at']), expected)

    def test_visual_effects_319(self):
        for mod in ('subtle_effects', 'fzzy_config', 'respackopts', 'libjf'):
            for version, mod_version, expected in [('3.1.19', cr.CATALOG_319[mod], True),
                                                   ('3.1.19', '0.0.0', False),
                                                   ('3.1.18', cr.CATALOG_319[mod], False)]:
                sample = dict(self.data, version=version, related=[dict(id=mod, version=mod_version)])
                self.assertEqual(cr.valid(sample, sample['at']), expected)
        self.assertNotIn('drigo', cr.CATALOG)
        self.assertNotIn('punched_backpacks', cr.CATALOG)

    def test_content_319(self):
        for mid in ('create_companion','create_server_guide','wildevents','vanillaraid','vanillareforge'):
            old, current = cr.CATALOG_318[mid], cr.CATALOG_319[mid]
            self.assertNotEqual(old,current)
            for version,v,ok in [('3.1.18',old,True),('3.1.19',current,True),('3.1.18',current,False),('3.1.19',old,False)]:
                sample=dict(self.data,version=version,related=[dict(id=mid,version=v)])
                self.assertEqual(cr.valid(sample,sample['at']),ok,(version,mid,v))
        self.assertNotIn('craftguide_ko',cr.CATALOG)

    def test_release_318(self):
        self.assertEqual(set(cr.CATALOG_318)-set(cr.CATALOG_317), {'create_food_compat','create_flywheel_vulkan'})
        self.assertEqual({k for k,v in cr.CATALOG_317.items() if cr.CATALOG_318[k]!=v}, {'create_server_guide','create_nickname','vanillareforge'})
        for v in ('3.1.11','3.1.12','3.1.13','3.1.14','3.1.15','3.1.16','3.1.17','3.1.18'):
            for mod,ver in [('create_flywheel_vulkan','0.3.0'),('create_server_guide','1.1.18'),('create_food_compat','0.1.0'),('create_nickname','1.2.1'),('vanillareforge','1.0.0-alpha.10+26.4')]:
                sample = dict(self.data, version=v, related=[dict(id=mod,version=ver)])
                self.assertEqual(cr.valid(sample, sample['at']), v=='3.1.18')
        pair = [dict(id='create_food_compat', version='0.1.0'),dict(id='create_server_guide',version='1.1.18')]
        ok = dict(self.data, version='3.1.18', related=pair)
        self.assertEqual(cr.store(ok), 201)
        self.assertEqual(cr.store(dict(ok, chat='private')), 400)
        for invalid in [('create_flywheel_vulkan','0.3.0-dev'),('create_server_guide','1.1.17'),('create_food_compat','0.1.0-lab'),('lab_food_probe','0.1.0-test')]:
            self.assertFalse(cr.valid(dict(ok,related=[dict(id=invalid[0],version=invalid[1])]), ok['at']))

    def test_release_317(self):
        # Both real client lists must work together during a rolling launcher update.
        self.assertEqual(set(cr.CATALOG_317), set(cr.CATALOG_316))
        self.assertEqual({k for k,v in cr.CATALOG_317.items() if cr.CATALOG_316[k]!=v},
                         {'create_server_guide','vanillareforge'})
        self.assertNotIn('craftguide_ko',cr.CATALOG)
        for v,guide,forge,other in [('3.1.17','1.1.17','1.0.0-alpha.8+26.4','3.1.16'),
                                    ('3.1.16','1.1.16','1.0.0-alpha.7+26.4','3.1.17')]:
            self.data['at']+=1
            mods=[dict(id='create_server_guide',version=guide),dict(id='vanillareforge',version=forge)]
            sample=dict(self.data,version=v,related=mods)
            self.assertEqual(cr.store(sample),201)
            self.assertEqual(cr.store(dict(sample,version=other)),400)
            self.assertEqual(cr.store(dict(sample,chat='private')),400)
            self.assertEqual(cr.store(dict(sample,related=[dict(id='craftguide_ko',version='1.1.7')])),400)
        with closing(sqlite3.connect(cr.DB)) as db:
            rows=[json.loads(b) for (b,) in db.execute("SELECT body FROM crashes")]
        self.assertEqual({r['version'] for r in rows},{'3.1.16','3.1.17'})
        self.assertTrue(all(len(r['related'])==2 for r in rows))

    def test_release_316(self):
        for mod, version in {
            "create_server_guide": "1.1.16",
            "create_trade": "0.2.0",
            "create_join_client": "0.1.2-cache",
            "create_companion": "0.1.1",
            "create_skin_layers_bridge": "0.1.0",
            "vanillaraid": "0.10.6+26.4.hard.21.jei.1.scroll.3",
            "vanillareforge": "1.0.0-alpha.7+26.4",
            "wildevents": "0.1.0-alpha.6+26.4.return.2",
        }.items():
            with self.subTest(mod=mod):
                sample = dict(self.data, version="3.1.16", related=[dict(id=mod, version=version)])
                self.assertTrue(cr.valid(sample, sample["at"]))
                for old in ("3.1.11","3.1.12","3.1.13","3.1.14","3.1.15"):
                    self.assertFalse(cr.valid(dict(sample, version=old), sample["at"]))
                sample["related"][0]["version"] += "-unknown"
                self.assertFalse(cr.valid(sample, sample["at"]))
        for v in ("3.1.14","3.1.15"):
            old = dict(self.data, version=v, related=[
                dict(id="create_trade", version="0.1.0"),
                dict(id="vanillaraid", version="0.10.1+26.4.hard.16"),
                dict(id="create_server_guide",version="1.1.14")])
            self.assertTrue(cr.valid(old,old["at"]))
            self.assertFalse(cr.valid(dict(old,version="3.1.16"),old["at"]))
        server_only = dict(self.data, version="3.1.16", related=[dict(id="craftguide_ko",version="1.1.6")])
        self.assertFalse(cr.valid(server_only,server_only["at"]))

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
