function installCrashPanel() {
  const name = el('crash-name'), type = el('crash-type');
  const refresh = el('crash-refresh'), prev = el('crash-prev'), next = el('crash-next');
  const clock = new Intl.DateTimeFormat('ko-KR', {
    timeZone:'Asia/Seoul', dateStyle:'short', timeStyle:'medium', hour12:false
  });
  let reports = [], page = 0;
  const size = 20;
  const screens = {unknown:'미확인',loading:'로딩',world:'게임 화면',chat:'채팅',inventory:'인벤토리',
    enchant:'마법 부여',xaero:'Xaero 월드맵',pause:'일시 정지',container:'보관함',craft:'제작',
    title:'타이틀',settings:'설정',guide:'가이드',disconnected:'접속 종료',other:'기타 화면'};
  const dimensions = {overworld:'오버월드',nether:'네더',end:'엔드',keep:'원정대 거점',raid_realm:'레이드 차원'};
  const events = {vk_wait:'Vulkan 제출 응답 지연',gpu_lost:'그래픽 장치 연결 손실',memory:'메모리 부족',
    map:'Xaero 지도',font:'글꼴·텍스트',vulkan:'Vulkan',gl:'OpenGL',texture:'텍스처',shader:'셰이더',
    mixin:'모드 코드 적용',network:'네트워크',resources:'리소스팩',exception:'예외 발생',other:'기타'};
  const logLabels = {missing:'파일을 찾지 못했거나 읽을 수 없습니다.',
    no_window:'직전 30초에 해당하는 로그가 없습니다.',limited:'최근 60개 항목만 표시합니다.',
    ok:'이 구간에 기록된 경고와 오류가 없습니다.'};
  function locationText(p) {
    return p ? dimensions[p[0]]+' ('+p.slice(1).join(', ')+')' : '좌표 미수집';
  }
  function nearby(p, rows) {
    if (!p) return 0;
    return rows.filter(r => {
      const q = r.details?.position;
      return q && p[0]===q[0] && Math.max(Math.abs(p[1]-q[1]),Math.abs(p[2]-q[2]),Math.abs(p[3]-q[3]))<=1;
    }).length;
  }
  function expandDiagnostics(body, row, record, hits) {
    const d=record.details;
    if (!d) { row.insertCell().textContent='이전 보고'; return; }
    const button=document.createElement('button');
    button.type='button';
    button.textContent=hits>1 ? '인근 '+hits+'건 · 상세' : '상세 보기';
    button.setAttribute('aria-expanded','false');
    row.insertCell().appendChild(button);
    const panel=body.insertRow();
    panel.hidden=true;
    const cell=panel.insertCell();
    cell.colSpan=7;
    cell.className='crash-more';
    let rendered=false;
    button.onclick=()=>{
      panel.hidden=!panel.hidden;
      button.setAttribute('aria-expanded', String(!panel.hidden));
      if(rendered) return;
      rendered=true;
      const field=(key,value)=>{
        const item=document.createElement('div');
        const label=document.createElement('strong');
        label.textContent=key;
        item.append(label,document.createTextNode(value));
        cell.appendChild(item);
      };
      field('발생 장소',locationText(d.position)+(hits ? ' · 주변 '+hits+'건 (현재 보고 포함)' : ''));
      field('열린 화면',screens[d.screen]);
      if (record.record && record.finding) {
        const finding=record.finding;
        field('확인된 예외',finding.exception);
        field('오류 내용',finding.message);
        field('오류 지점',finding.fault);
        const box=document.createElement('section');
        box.className='crash-file';
        cell.appendChild(box);
        const endpoint='api/crash-reports/'+record.record+'/diagnostic';
        const loadFile=async()=>{
          box.textContent='진단 파일을 불러오는 중입니다.';
          try {
            const file=await adminFetch(endpoint);
            const line=(label,value)=>{
              const div=document.createElement('div');
              const strong=document.createElement('strong');
              strong.textContent=label;
              div.append(strong,document.createTextNode(value));
              box.appendChild(div);
            };
            box.replaceChildren();
            line('직전 5초',file.state);
            line('원인 추정',file.hint);
            const details=document.createElement('details');
            const summary=document.createElement('summary');
            summary.textContent='예외와 호출 경로 보기';
            const preview=document.createElement('pre');
            preview.textContent=file.text;
            details.append(summary,preview);
            const download=document.createElement('button');
            download.type='button';
            download.textContent='크래시 진단 파일 저장 (.txt)';
            download.onclick=async()=>{
              download.disabled=true;
              try {
                const copy=await adminFetch(endpoint);
                const blob=new Blob(['\uFEFF',copy.text],{type:'text/plain;charset=utf-8'});
                const url=URL.createObjectURL(blob);
                const link=document.createElement('a');
                link.href=url;
                link.download=copy.name;
                document.body.appendChild(link);
                link.click();
                link.remove();
                setTimeout(()=>URL.revokeObjectURL(url),2000);
                download.textContent='진단 파일 다시 저장 (.txt)';
              } catch { download.textContent='저장 실패 · 다시 시도'; }
              finally { download.disabled=false; }
            };
            box.append(download,details);
          } catch {
            const retry=document.createElement('button');
            retry.type='button';
            retry.textContent='진단 파일을 읽지 못했습니다 · 다시 시도';
            retry.onclick=loadFile;
            box.replaceChildren(retry);
          }
        };
        loadFile();
      } else {
        field('진단 파일','요약만 접수된 기록입니다.');
      }
      field('그래픽',[d.gpu||'GPU 미확인',d.backend||'API 미확인','드라이버 '+(d.driver||'미확인')].join(' · '));
      const f=d.frames;
      field('직전 30초 렌더링', f ? '완료 프레임 최장 '+f[0]+'ms · 100ms 이상 '+f[1]+'회'+
        (f[2] ? ' · 진행 중인 프레임 '+f[2]+'ms 경과' : '') : '측정값 없음');
      const lines=d.events.map(([age,level,code,count]) =>
        (age ? age+'초 전' : '발생 시점')+'  ['+level+']  '+events[code]+'  × '+count);
      if (!lines.length || d.logState==='limited') lines.unshift(logLabels[d.logState]);
      const log=document.createElement('pre');
      log.textContent=lines.join('\n');
      field('latest.log','크래시 직전 30초 · 개인정보 제외');
      cell.appendChild(log);
      if (d.events.length) {
        const download=document.createElement('button');
        download.type='button';
        download.textContent='정제된 latest.log 저장';
        download.onclick=()=>{
          const text='발생 시각 (한국) '+clock.format(new Date(record.at))+'\n'+log.textContent+'\n';
          const url=URL.createObjectURL(new Blob(['\uFEFF',text],{type:'text/plain;charset=utf-8'}));
          const link=document.createElement('a');
          link.href=url;
          link.download='latest-sanitized-'+record.at+'.log';
          link.click();
          setTimeout(()=>URL.revokeObjectURL(url),1000);
        };
        cell.appendChild(download);
      }
    };
  }

  function draw() {
    const match = name.value.trim().toLowerCase();
    const rows = reports.filter(r => r.name.toLowerCase().includes(match) &&
      (!type.value || type.value === r.reason));
    const key = r => r.finding?.signature || (r.reason + '/' + r.stage);
    const counts = new Map();
    rows.forEach(r => counts.set(key(r), (counts.get(key(r)) || 0) + 1));
    const body = el('crash-rows');
    body.replaceChildren();
    for (const r of rows.slice(page * size, (page + 1) * size)) {
      const tr = body.insertRow();
      const cell = (value, detail) => {
        const td = tr.insertCell();
        td.textContent = value;
        if (detail) {
          const sub = document.createElement('small');
          sub.textContent = detail;
          td.appendChild(sub);
        }
      };
      cell(clock.format(new Date(r.at)));
      cell(r.name, r.details?.position ? locationText(r.details.position) : '');
      cell(r.summary, r.phase);
      cell(counts.get(key(r)) + '건',r.finding?.signature ? '호출 경로 일치' : '유형만 일치');
      cell(r.related.map(m => m.id + ' ' + m.version).join('\n') || '미확인');
      cell(r.version, r.memory ? r.memory + ' MiB' : '미확인');
      expandDiagnostics(body,tr,r,nearby(r.details?.position,rows));
    }
    const pages = Math.ceil(rows.length / size);
    el('crash-page').textContent = pages ? (page + 1) + ' / ' + pages : '';
    prev.disabled = page === 0;
    next.disabled = page + 1 >= pages;
    el('crash-count').textContent = !reports.length ? '접수된 크래시 보고가 없습니다.' :
      rows.length ? '보고 ' + rows.length + '건 · 플레이어 ' +
        new Set(rows.map(r => r.name)).size + '명' : '조건에 맞는 기록이 없습니다.';
  }
  function reset() { page = 0; draw(); }
  name.oninput = reset;
  type.onchange = reset;
  prev.onclick = () => { page--; draw(); };
  next.onclick = () => { page++; draw(); };
  async function load() {
    if (refresh.disabled) return;
    refresh.disabled = true;
    el('crash-count').textContent = '기록을 불러오는 중입니다.';
    try {
      const result = await adminFetch('api/crash-reports');
      reports = result.reports;
      const previous = type.value;
      type.replaceChildren(new Option('전체 오류',''));
      for (const [code, label] of new Map(reports.map(r => [r.reason, r.summary]))) {
        type.add(new Option(label, code));
      }
      type.value = previous;
      if (type.selectedIndex === -1) type.selectedIndex = 0;
      reset();
    } catch {
      reports = [];
      reset();
      el('crash-count').textContent = '기록을 불러오지 못했습니다. 다시 시도해 주세요.';
    } finally { refresh.disabled = false; }
  }
  refresh.onclick = load;
  return load;
}

