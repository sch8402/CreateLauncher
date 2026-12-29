"""Strictly typed, bounded game diagnostics. Only generate text from validated fields."""
import hashlib
import json
import re
from datetime import datetime, timedelta, timezone

MESSAGES = {
    "entity_vertex": "Source format is missing element mc_Entity RG16_UINT offset:28 as required by destination format",
    "vertex_format": "렌더링에 필요한 정점 형식이 일치하지 않음",
    "vk_wait": "6s timeout reached when waiting for VK semaphore",
    "gpu_lost": "그래픽 장치 연결 손실", "video_memory": "VK_ERROR_OUT_OF_DEVICE_MEMORY",
    "heap": "Java heap space", "gc_limit": "GC overhead limit exceeded",
    "direct_memory": "Direct buffer memory", "mixin": "모드 코드 적용 실패",
    "null": "빈 객체 참조", "index": "범위 밖 인덱스 접근", "stack": "호출 스택 초과",
    "missing_method": "필요한 메서드가 없음", "class_missing": "클래스를 불러올 수 없음",
    "linkage": "라이브러리 연결 오류", "compile": "셰이더 컴파일 실패",
    "unclassified": "분류되지 않은 예외 · 자유 형식의 원문은 전송하지 않음"
}
PREFIXES = tuple(x+"." for x in (
    "java javax jdk sun net.minecraft net.fabricmc net.caffeinemc net.irisshaders net.neoforged "
    "net.p3pp3rf1y org.lwjgl org.spongepowered org.joml com.mojang com.google com.simibubi "
    "com.llamalad7 com.vanillaraid einstein.subtle_effects it.unimi io.netty kr.createserver "
    "mezz.jei snownee.jade de.maxhenkel xaero dev.engine_room vanillaraid vanillareforge "
    "wildevents create.diagnostics").split())
SYMBOL = re.compile(r"[a-zA-Z_$][\w$]*(?:\.[a-zA-Z_$][\w$]*)+(?:\.(?:[\w$]+|<init>|<clinit>))?",re.ASCII)
SECRET = re.compile("password|bearer|access_token|client_secret|sessionid|apikey",re.I)
DIMENSIONS = {"overworld":"오버월드","nether":"네더","end":"엔드","keep":"원정대 거점","raid_realm":"레이드 차원"}
SCREENS = dict(zip("unknown loading world chat inventory enchant xaero pause container craft title settings guide disconnected other".split(),
                   "미확인 로딩 월드 채팅 인벤토리 마법부여 지도 일시정지 보관함 제작 타이틀 설정 가이드 연결종료 기타".split()))
KST = timezone(timedelta(hours=9))

def symbol(value):
    return (isinstance(value,str) and len(value)<=210 and value.startswith(PREFIXES)
            and not SECRET.search(value) and SYMBOL.fullmatch(value) is not None)

def valid_file(doc):
    if type(doc) is not dict or set(doc)!={"state","errors","truncated"} or type(doc["truncated"]) is not bool:
        return False
    state=doc["state"]
    if state is not None and not (type(state) is list and len(state)==5 and
            all(v is None or (type(v) is int and 0<=v<=(1 if i==3 else 5000)) for i,v in enumerate(state))):
        return False
    errors=doc["errors"]
    if type(errors) is not list or not 1<=len(errors)<=6:
        return False
    count=0
    for e in errors:
        if type(e) is not dict or set(e)!={"type","code","frames"}:
            return False
        if e["type"]!="unknown" and not (symbol(e["type"]) and e["type"].endswith(("Exception","Error","Throwable"))):
            return False
        if type(e["code"]) is not str or e["code"] not in MESSAGES:
            return False
        if type(e["frames"]) is not list or len(e["frames"])>36:
            return False
        count+=len(e["frames"])
        if count>52 or not all(type(f) is list and len(f)==2 and symbol(f[0]) and type(f[1]) is int and
                               0<=f[1]<=999999 for f in e["frames"]):
            return False
    return True

def where(frame):
    method,line=frame
    return method+(" · "+str(line)+"행" if line else "")

def overview(doc):
    cause=doc["errors"][-1]
    frame=next((e["frames"][0] for e in reversed(doc["errors"]) if e["frames"]),None)
    # Keep grouping stable across different coordinates. Unknowns never imply identical causes.
    values=[(e["type"], e["code"], e["frames"][:2]) for e in doc["errors"]]
    key=hashlib.sha256(json.dumps(values).encode()).hexdigest()[:20] if frame else None
    return {"signature":key,"exception":cause["type"],"fault":where(frame) if frame else "코드 위치 미확인",
            "message":MESSAGES[cause["code"]]}

def context(state):
    if state is None:
        return "직전 상태 미수집"
    def age(v):
        if v is None:return "관측 없음"
        return "직전" if v<100 else f"{v/1000:.1f}초 전"
    shader={None:"미확인",0:"꺼짐",1:"켜짐"}[state[3]]
    if state[4] is not None:shader+=" (전환 "+age(state[4])+")"
    return " · ".join(["물 접촉 "+age(state[0]),"용암 접촉 "+age(state[1]),"겉날개 비행 "+age(state[2]),"셰이더 "+shader])

def interpretation(doc):
    state=doc["state"]
    vertex=any(e["code"]=="entity_vertex" for e in doc["errors"])
    cuboid=any(f[0].endswith(".EntityRenderer.renderCuboid") for e in doc["errors"] for f in e["frames"])
    if vertex and cuboid and state and any(v is not None and v<=1500 for v in state[:2]):
        return "액체 접촉 직후 모델을 그리는 중 발생했습니다. 추가 튀김 연출과의 충돌 가능성이 있습니다. 원인 모드는 미확정입니다."
    if vertex:
        return "정점 형식 오류입니다. 이 기록만으로 특정 효과나 모드를 원인으로 단정할 수 없습니다."
    return "오류 경로에 나타난 모드는 조사 단서입니다. 발생 원인은 미확정입니다."

def make_file(report):
    doc=report["diagnostic"]
    d=report["details"]
    instant=datetime.fromtimestamp(report["at"]/1000,KST)
    pos=d["position"]
    place=(DIMENSIONS[pos[0]]+" ("+", ".join(map(str,pos[1:]))+")") if pos else "미수집"
    info=overview(doc)
    pathmods=", ".join(m["id"]+" "+m["version"] for m in report["related"]) or "미확인"
    lines=["Create Launcher "+report["version"]+" · Minecraft 26.4 크래시 진단본",
           "발생 시각  "+instant.strftime("%Y-%m-%d %H:%M:%S KST"),
           "오류  "+report["summary"]+" · "+report["phase"],
           "발생 위치  "+place+" · "+SCREENS[d["screen"]],
           "그래픽  "+" · ".join(x or "미확인" for x in [d["gpu"],d["backend"],d["driver"]]),
           "메모리 상한  "+(str(report["memory"])+" MiB" if report["memory"] else "미확인"),
           "오류 경로의 모드  "+pathmods,
           "직전 5초  "+context(doc["state"]),"",
           "[확인된 오류]  "+info["exception"],info["message"],info["fault"],"",
           "[추정]  "+interpretation(doc),"","[예외와 호출 경로]"]
    for i,e in enumerate(doc["errors"]):
        lines.append(("Caused by: " if i else "")+e["type"]+": "+MESSAGES[e["code"]])
        for method,line in e["frames"]:
            lines.append("    at "+method+(" (line "+str(line)+")" if line else ""))
    if doc["truncated"]:lines.append("일부 호출은 진단 범위와 길이 제한에 따라 생략했습니다.")
    lines.extend(["","이 파일은 개인정보를 제외한 진단본입니다. 원본 파일과 로그는 포함하지 않습니다."])
    return {"name":instant.strftime("crash-%Y-%m-%d_%H.%M.%S-client.txt"),
            "text":"\n".join(lines)+"\n","state":context(doc["state"]),"hint":interpretation(doc)}
