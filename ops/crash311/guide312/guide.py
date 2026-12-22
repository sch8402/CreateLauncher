from pathlib import Path as P
import zipfile,json,hashlib
root=P('C:/Minecraft-Mods/CreateLauncher')
m=root/'app/assets/managed-mods'
src=m/'create-server-guide-26.4-1.1.11.jar'
if not src.exists():src=root/'backups/guide312'/src.name
assert hashlib.sha256(src.read_bytes()).hexdigest()=='50487aa143dd6c37e34251c7900db0674356fb6472a0feeacbd680dddab7b36d'
z=zipfile.ZipFile(src)
path='assets/create_server_guide/guides/articles.json'
a=json.loads(z.read(path))
d={r['title']:r for r in a}
def edit(title,old,new):
 r=d[title]
 assert old in r['body'],title
 r['body']=r['body'].replace(old,new)
edit('서버 이용 안내','사망하면 무덤에서 아이템을 회수할 수 있습니다.','야생에서 사망하면 무덤에서 아이템을 회수할 수 있습니다.')
edit('무덤 및 부활','[사망했을 때]','[원정대에서 사망했다면]\n레이드 경기장에서는 야생 무덤이 생기지 않습니다. 귀환 후 가방과 장비를 확인하세요.\n\n[야생에서 사망했을 때]')
edit('화면 및 HUD','[Chat Heads]\n채팅 메시지 옆에 플레이어의 얼굴을 표시합니다.\n여러 사람이 대화할 때 메시지를 구분하기 쉽습니다.','[채팅 얼굴 · Create Skin]\n플레이어 채팅에는 발신자의 스킨 얼굴과 모자 레이어가 표시됩니다. 한글 닉네임을 써도 계정에 연결된 얼굴이 보입니다. 서버 공지에는 표시되지 않습니다.')
d['스킨 관리']['body']+='\n\n[채팅 얼굴]\n채팅창에도 등록한 스킨이 반영됩니다. 스킨을 불러오는 동안에는 기본 얼굴이 보일 수 있습니다.'
d['단축키 모음']['body']+='\n\n[페가수스 · 기본 조작]\n피리 우클릭으로 소환하고 말 우클릭으로 탑승합니다.\n점프 두 번으로 이륙하고 점프로 상승합니다. 웅크리면 하강하고 착륙 후 다시 웅크리면 내립니다.\n탑승 중 E로 장비창을 엽니다. 하차 후에는 피리를 내려놓고 Shift + 우클릭하세요. 피리를 들고 같은 조작을 하면 소환이 해제됩니다.'
pages=[]
def add(title,icon,body):
 pages.append(dict(title=title,icon='minecraft:'+icon,body=body))
add('3.1.12 업데이트','writable_book','''[원정대]
폭풍의 비룡과 황혼의 검성이 합류했습니다. 보스 4종 모두 일반 토벌에 기여해 승리하면 해당 보스의 하드 난이도가 열립니다.

[무엇을 찾으세요?]
처음 출발한다면 ‘원정대 시작’을, 받지 못한 아이템이 있다면 ‘토벌 보상’을 확인하세요.
‘제단’을 검색하면 네 보스의 사진 조합법을 볼 수 있습니다. 피리 교환과 비행은 ‘페가수스’, 외형 변경은 ‘마의’를 검색하세요.

[채팅 얼굴]
Create Skin이 채팅 얼굴을 표시합니다. 별도의 얼굴 표시 모드를 설치할 필요가 없습니다.''')
add('원정대 시작','ominous_bottle','''[레이드 준비]
1. F9에서 작전대와 원하는 보스의 제단 조합법을 확인하세요.
2. 개설자는 주 손에 불길한 병 한 개를 들고 제단을 우클릭해 난이도를 선택합니다.
3. 동료는 제단에서 참가하거나 /raid join을 입력합니다. 최대 5명까지 참여할 수 있습니다.
4. 각자 준비를 누르고 개설자가 시작합니다. 출발할 때까지 개설자는 불길한 병을 보관하세요.

[채팅 명령어]
/raid status  진행 상태 확인
/raid ready  준비
/raid unready  준비 해제
/raid start  개설자가 출발
/raid leave  모집에서 나가기
/raid cancel  개설자가 모집 취소

[토벌 후]
귀환 후 소지품을 확인하세요. 인벤토리가 가득 찼다면 자리를 비우고 /raid claim을 입력하세요.''')
add('하드와 궁극기','shield','''[하드가 잠겨 있나요?]
해당 보스의 일반 토벌에서 보상 대상이 되어 승리하세요. 개설자와 참가자 모두 각자 해금해야 합니다. 과거 승리가 자동으로 반영되지 않았다면 일반 토벌을 다시 완료하세요.

[보스별 궁극기]
약탈자 대장군 · 왕좌의 붕괴
종탑의 거미 여왕 · 영원의 장송곡
폭풍의 비룡 · 천공의 심판
황혼의 검성 · 무상일섬

[전투 중 화면 안내]
상단의 기술명과 남은 시간을 확인하세요. 위험 범위에서 벗어나고, 민트색 원으로 이동하라는 안내가 나오면 원 안으로 들어가세요.
‘충격파 준비’는 예고입니다. ‘지금 점프!’에 맞춰 뛰세요. 검성을 바라보라는 안내가 나오면 방향을 맞추고 ‘지금 방패!’에 맞춰 방어하세요.''')
add('토벌 보상','diamond','''[보상은 개인별로 계산됩니다]
전투에 일정 시간 참여하고 피해를 5 이상 주거나, 부하 1마리 처치, 방어 2회, 거미줄 절단 1회, 날개 파괴 1회 중 하나를 달성하세요. 참여 시간은 전투 시간의 4분의 1과 20초 중 짧은 쪽입니다.

[일반 토벌]
다이아몬드 2~4개, 에메랄드 4~8개, 경험치 병 4~6개. 보스 전리품은 개인별 5%입니다. 이전에 확정된 미수령 금괴는 금괴 그대로 받습니다.

[하드 토벌]
다이아몬드 5~8개, 에메랄드 10~16개, 경험치 병 12~20개. 보스별 하드 첫 승리 보상으로 트로피를 받습니다.
네더라이트 파편 15%
보스 전리품 10%
보스별 장식 도안 5%
보스별 페가수스 마의 3%

[미수령 보상]
인벤토리를 비우고 /raid claim을 입력하세요.''')
add('페가수스와 피리','saddle','''[피리 교환]
네 전리품을 하나씩 모아 인벤토리에 넣고 작전대 도감에서 피리 교환을 선택하세요.
약탈자 대장군 · 대장군의 구리 문장
종탑의 거미 여왕 · 여왕의 은빛 거미실
폭풍의 비룡 · 비룡의 폭풍 비늘
황혼의 검성 · 검성의 붉은 매듭

[소환과 비행]
넓은 곳에서 피리를 우클릭한 뒤 페가수스를 우클릭해 타세요.
점프 두 번으로 이륙하고 점프로 상승합니다. 웅크리면 하강합니다. 착륙 후 웅크리기를 다시 눌러 내리세요.
하차 후 피리를 들고 Shift + 우클릭하면 소환이 해제됩니다.

[피리를 잃어버렸다면]
피리는 주인에게 귀속됩니다. 인벤토리 한 칸을 비우고 작전대에서 무료 재발급을 받으세요. 이전 피리는 무효가 됩니다.''')
add('페가수스 마의','leather_horse_armor','''[장비창 열기]
주인이 탑승 중이라면 E를 누르세요.
내린 상태라면 피리를 내려놓고 페가수스를 Shift + 우클릭하세요. 피리를 든 상태에서는 소환이 해제됩니다.

[외형 바꾸기]
장비창에 보유한 마의를 넣으세요. 벗기 전에는 인벤토리 한 칸을 비워 두세요.
이전에 선택했던 외형은 기본으로 돌아갑니다. 보유한 마의를 다시 장착하세요. 외형을 선택했던 기록만으로 마의가 추가 지급되지는 않습니다.

[하드 토벌 · 개인별 3%]
약탈자 대장군 · 균열의 전쟁망치 마의
종탑의 거미 여왕 · 은사 거미 마의
폭풍의 비룡 · 폭풍의 날개 마의
황혼의 검성 · 황혼의 단풍 마의''')
a[1:1]=pages
assert len(set(x['title'] for x in a))==len(a)==28
meta=json.loads(z.read('fabric.mod.json'))
meta['version']='1.1.12'
P('articles.json').write_text(json.dumps(a,ensure_ascii=False,indent=2),'utf8')
with zipfile.ZipFile('create-server-guide-26.4-1.1.12.jar','w') as out:
 for f in z.infolist():
  data=z.read(f)
  if f.filename==path:data=P('articles.json').read_bytes()
  if f.filename=='fabric.mod.json':data=json.dumps(meta,ensure_ascii=False).encode()
  out.writestr(f,data)
