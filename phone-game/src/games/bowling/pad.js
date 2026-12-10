import './style.css';
import { addSample, angle, clamp, readSwing } from './swing.js';
import { swing } from './tuning.js';
import { avatarIcon } from '../../platform/player-avatar.js';
import { BALLS, touchSpeed } from './skill.js';
import { reactions, vibration } from './round.js';

const powerAt = ms => 1 - Math.abs((ms % 2100) / 1050 - 1);
const labels = { strike: '스트라이크!', turkey: '터키!', spare: '스페어!', gutter: '공이 지름길로 갔어요!', miss: '아슬아슬했어요!' };
export function createPad(ctx) {
  const panel=document.createElement('section');
  panel.className='bw-remote';
  panel.style.setProperty('--own',ctx.player.color);
  panel.innerHTML=`
    <header class="bw-remote-head"><strong data-bw="name">레인에 연결해요…</strong><span data-bw="frame"></span></header>
    <div class="bw-hero-control" data-bw="control" hidden>
      <svg class="bw-swing-arc" viewBox="0 0 300 235" aria-hidden="true">
        <path d="M39 183 Q138 8 265 100" pathLength="100"/>
        <circle cx="39" cy="183" r="5"/><circle cx="265" cy="100" r="5"/><circle class="bw-arc-dot" r="8"><animateMotion dur="2s" repeatCount="indefinite" path="M39 183 Q138 8 265 100 L265 100" keyPoints="0;0.08;1;1" keyTimes="0;.25;.73;1" calcMode="linear"/></circle>
        <polyline data-bw="trace" fill="none" stroke-width="5" stroke-linecap="round"/>
      </svg>
      <span class="bw-lift" data-bw="lift">엄지를 떼요!</span>
      <button class="bw-orb" data-bw="grip" aria-label="엄지로 공 잡기"><span class="bw-orb-holes" aria-hidden="true"></span><span data-bw="gripLabel">공 잡기</span></button>
      <div class="bw-power-track" data-bw="power" role="meter" aria-label="속도" aria-valuemin="0" aria-valuemax="100"><i></i><b></b></div>
      <p class="bw-remote-hint" data-bw="guide"></p>
      <div class="bw-pad-actions"><button type="button" data-bw="practice" hidden>연습 공</button><button type="button" data-bw="mode">터치로 굴리기</button><button type="button" data-bw="settings" aria-expanded="false">조정</button></div>
      <section class="bw-pad-settings" data-bw="adjust" hidden>
        <label>공 선택 <select data-bw="ball"><option value="classic">밸런스</option><option value="glide">훅</option><option value="power">파워</option></select></label>
        <div>시작 위치 <button data-axis="x" data-step="-1" aria-label="왼쪽으로 이동">◀</button><output data-bw="x"></output><button data-axis="x" data-step="1" aria-label="오른쪽으로 이동">▶</button></div>
        <div>조준 방향 <button data-axis="aim" data-step="-1" aria-label="왼쪽 조준">◀</button><output data-bw="aim"></output><button data-axis="aim" data-step="1" aria-label="오른쪽 조준">▶</button></div>
        <input data-bw="aimSlider" type="range" min="-0.07216" max="0.07216" step="0.00328" value="0" aria-label="조준 방향 슬라이더">
      </section>
    </div>
    <div class="bw-reaction-card" data-bw="reaction" hidden><strong data-bw="cue"></strong><span data-bw="cueDetail"></span><button data-bw="skip" hidden>리플레이 넘기기</button></div>
    <aside class="bw-room-board" data-bw="room" hidden>
      <div class="bw-room-turn"><span data-bw="queue"></span><strong data-bw="wait"></strong></div>
      <div class="bw-own"><span>내 총점</span><strong data-bw="own"></strong><small data-bw="tokens"></small></div>
      <ul data-bw="scores" class="bw-standings"></ul>
      <div data-bw="social" hidden>
        <div class="bw-stickers">${reactions.map((r,i)=>`<button data-sticker="${i}" aria-label="${['박수','불꽃','보석','장난'][i]} 보내기">${r}</button>`).join('')}</div>
        <div class="bw-predict" data-bw="predict"><span>스트라이크 갈까요?</span><button data-guess="yes">예</button><button data-guess="no">아니오</button></div>
      </div>
    </aside>
  `;
  ctx.root.append(panel);
  const els=Object.fromEntries([...panel.querySelectorAll('[data-bw]')].map(e=>[e.dataset.bw,e]));
  const head=els.name.closest('header');
  const notice=document.querySelector('#pad-link-notice');
  if (notice) notice.before(head);
  head.style.setProperty('--own',ctx.player.color);
  const roomKey='bw-personal-' + (new URLSearchParams(location.search).get('r') ?? '') + '-' + ctx.player.id + '-' + ctx.options?.frames + '-' + ctx.options?.bumpers;
  let personalBest=0;
  try { personalBest=Number(localStorage.getItem(roomKey)) || 0; } catch {}
  const meters=[...els.power.children];

  const simulated=document.body.hasAttribute('data-sim') || new URLSearchParams(location.search).has('sim');
  const skipped=ctx.player.calibration?.some(step=>step.skipped);
  let touch=Boolean(skipped), modeChosen=Boolean(skipped), automatic=touch;
  let placement;
  let state, holding, reference, raf, lastSample=0, nextPreview=0, trace=[], pulseTimers=[];
  let lastPaused=false;
  let lock=false, error='', adjust=false, guess, mounted=performance.now(), vibrationPriority=0;
  try {
    const saved=JSON.parse(sessionStorage.getItem('bw-practice') ?? 'null');
    if (saved?.player===ctx.player.id && Date.now()-saved.at<30*60_000) {
      touch=saved.touch; reference=saved.reference; modeChosen=saved.chosen;
    }
  } catch { /* 저장이 막혀도 플레이할 수 있어요. */ }
  const send=event=>ctx.send({...event,turn:state?.turn});
  const ready=()=>state?.active && state.phase==='ready' && !ctx.paused;
  const speed=power=>touchSpeed(power,(state?.round ?? 1)-1,state?.streak ?? 0);
  function buzz(kind) {
    const pattern=vibration[kind];
    if (!pattern) return;
    const now=performance.now();
    if (kind==='impact' && now<vibrationPriority) return;
    pulseTimers.forEach(clearTimeout);
    pulseTimers=[];
    if (typeof pattern==='number') { ctx.vibrate(pattern); return; }
    let offset=0;
    vibrationPriority=now+pattern.reduce((a,b)=>a+b,0);
    pattern.forEach((ms,i)=>{ if(i%2===0) pulseTimers.push(setTimeout(()=>ctx.vibrate(ms),offset)); offset+=ms; });
  }
  function save() {
    try { sessionStorage.setItem('bw-practice',JSON.stringify({player:ctx.player.id,at:Date.now(),touch,reference,chosen:modeChosen})); } catch {}
  }
  function preview(now, force=false) {
    if (!ready() || !touch || (!force && now<nextPreview)) return;
    nextPreview=now+135;
    const strength=holding ? powerAt(now-holding.time) : state.band.center;
    send({type:'preview',touch:true,speed:speed(strength),hook:holding?.hook ?? 0});
  }
  function update() {
    const active=ready();
    const browsing=state && !state.active && state.phase!=='finale';
    const replay=state?.phase==='replay';
    panel.dataset.kind=state?.kind ?? '';
    const cheer=['strike','turkey','spare'].includes(state?.kind);
    panel.classList.toggle('bw-full-cheer',cheer);
    els.skip.hidden=!replay;
    els.practice.hidden=!state?.practiceAvailable;
    if(state?.ball) els.ball.value=state.ball;
    if(state?.band) { meters[1].style.left=(state.band.center*100)+'%'; meters[1].style.width=(state.band.width*100)+'%'; }
    panel.dataset.mode=touch ? 'touch' : 'motion';
    panel.dataset.holding=holding ? 'yes' : 'no';
    panel.classList.toggle('bw-spectating',Boolean(browsing));
    els.name.textContent=active?'내 차례예요':state?.phase==='finale'?'경기가 끝났어요':state?.active?'내가 굴렸어요':state?`${state.name} 차례예요`:'레인에 연결해요…';
    if (state?.avatar) els.name.prepend(avatarIcon(state.avatar),document.createTextNode(' '));
    els.frame.textContent=state ? state.practice ? '연습 공' : `${state.round}/${state.frames} · ${state.delivery}구` : '';
    els.control.hidden=!active;
    els.grip.disabled=!active || lock;
    els.gripLabel.textContent=lock?'놓았어요':holding?'지금 떼요':touch?'눌러서 충전':'공 잡기';
    els.power.hidden=!touch;
    els.lift.hidden=touch;
    els.guide.textContent=error || (touch ? (automatic?'터치로 굴려요 · 금색에서 떼고 좌우로 밀어 훅을 넣어요.':'금색에서 떼요 · 좌우로 밀어 훅을 넣어요.')
      :'폰을 꼭 잡고 스윙한 뒤 엄지만 떼요.');
    els.mode.textContent=touch?'스윙 모드':'터치 모드';
    els.settings.setAttribute('aria-expanded',String(adjust));
    els.adjust.hidden=!adjust;
    els.x.textContent=(state?.x ?? 0).toFixed(1)+' m';
    if(!els.aimSlider.matches(':active')) els.aimSlider.value=state?.aim ?? 0;
    els.aim.textContent=((state?.aim ?? 0)*180/Math.PI).toFixed(1)+'°';
    els.reaction.hidden=active || !state;
    if (els.reaction.showPopover && cheer !== els.reaction.hasAttribute('popover')) {
      if (cheer) {
        els.reaction.setAttribute('popover','manual');
        els.reaction.showPopover();
      } else {
        els.reaction.hidePopover();
        els.reaction.removeAttribute('popover');
      }
    }
    els.cue.textContent=state?.cue || (state?.phase==='roll'?'공이 굴러가요':state?.phase==='finale'?'최종 점수를 확인해요':state?.phase==='ready'?'곧 굴려요':'핀 카메라');
    els.cueDetail.textContent=active && touch ? state?.oil ?? '' : state?.active && state?.phase==='roll' && state.nudge && !touch?'폰을 살짝 기울여 공을 보정해요.':state?.practice?'점수에 들어가지 않아요.':'';
    els.room.hidden=!state;
    els.social.hidden=!browsing;
    els.predict.hidden=!browsing || replay || state?.practiceBall || state?.phase==='finale';
    if (!state) return;
    els.queue.textContent=state.queue.length>1 ? `지금 ${state.queue[0]} → 다음 ${state.queue[1]}${state.queue.length>2?' → '+state.queue[2]:''}` : state.queue[0];
    els.wait.textContent=browsing?`내 차례까지 ${state.ahead}명`:active?`${state.seconds}초 안에 굴려요`:'';
    els.own.textContent=state.own+(state.trick?'별':'점');
    if (state.phase==='finale' && state.recorded && state.own>personalBest) {
      personalBest=state.own;
      try { localStorage.setItem(roomKey,String(personalBest)); } catch {}
    }
    els.tokens.textContent=state.phase==='finale' && personalBest ? '내 최고 '+personalBest+'점' : state.spareStreak>1?`연속 스페어 ${state.spareStreak}`:`예측 배지 ${state.guesses}개`;
    const max=Math.max(10,...state.scores.map(row=>row.score));
    els.scores.replaceChildren(...state.scores.slice().sort((a,b)=>b.score-a.score).map(row=>{
      const li=document.createElement('li');
      li.style.setProperty('--team',row.color);
      li.style.setProperty('--share',`${Math.max(4,row.score/max*100)}%`);
      li.append(avatarIcon(row.avatar),document.createTextNode(' '+row.name+' · '+row.score+(state.trick?'별':'점')));
      return li;
    }));
    for (const button of panel.querySelectorAll('[data-guess]')) button.setAttribute('aria-pressed',String(button.dataset.guess===guess));
  }
  function cancel() {
    if(!holding) return;
    holding=null; trace=[];
    send({type:'hold',down:false});
    els.trace.setAttribute('points','');
  }
  function launch(shot) {
    lock=send({type:'throw',...shot,touch});
    if (lock) buzz('release');
    else error='연결을 확인하고 다시 굴려요.';
  }
  els.grip.onpointerdown=e=>{
    if(!ready() || holding || lock) return;
    e.preventDefault();
    els.grip.setPointerCapture(e.pointerId);
    holding={id:e.pointerId,x:e.clientX,time:performance.now(),hook:0};
    trace=[];
    if(!touch) addSample(trace,holding.time,ctx.sensors.orientation);
    send({type:'hold',down:true}); buzz('grab'); preview(holding.time,true); update();
  };
  els.grip.onpointermove=e=>{
    if(holding?.id===e.pointerId) holding.hook=clamp((e.clientX-holding.x)/122,-1,1);
  };
  els.grip.onpointerup=e=>{
    if(holding?.id!==e.pointerId) return;
    if (ctx.paused) { cancel(); update(); return; }
    const now=performance.now(), strength=powerAt(now-holding.time);
    const shot=touch ? {speed:speed(strength),hook:clamp((e.clientX-holding.x)/122,-1,1),heading:0}
      : readSwing(trace,now,state.practice ? undefined : reference);
    if (shot) {
      if (state.practice && !touch) reference={sign:shot.sign,rate:shot.rate,heading:shot.zero,arc:shot.arc,roll:shot.roll};
      error=''; launch(shot); save();
    } else { error='앞으로 움직일 때 엄지만 떼요.'; buzz('miss'); }
    cancel(); update();
  };
  els.grip.onpointercancel=els.grip.onlostpointercapture=()=>{cancel();update();};
  els.grip.onkeydown=e=>{
    if(!touch || !ready() || lock || e.repeat || !['Space','Enter'].includes(e.code))return;
    e.preventDefault(); launch({speed:speed(state.band.center),hook:0,heading:0}); update();
  };
  els.mode.onclick=()=>{
    if(!ready())return;
    cancel(); touch=!touch; modeChosen=true; automatic=false; error='';
    if(!touch)send({type:'preview',touch:false}); else preview(performance.now(),true);
    save(); update();
  };
  els.practice.onclick=()=>{ if (ready()) send({type:'practice'}); };
  els.skip.onclick=()=>{ if (state?.phase==='replay') send({type:'skip'}); };
  els.aimSlider.oninput=()=>{ if(ready()) send({type:'aim',aimTo:Number(els.aimSlider.value)}); nextPreview=0; };
  els.ball.onchange=()=>{ if (ready() && Object.hasOwn(BALLS,els.ball.value)) send({type:'ball',ball:els.ball.value}); };
  els.settings.onclick=()=>{adjust=!adjust;update();};
  for(const b of panel.querySelectorAll('[data-axis]')) b.onclick=()=>{
    if(send({type:'aim',[b.dataset.axis]:Number(b.dataset.step)}))ctx.vibrate(14);
    nextPreview=0;
  };
  for(const b of panel.querySelectorAll('[data-sticker]')) b.onclick=()=>{
    if(send({type:'cheer',sticker:Number(b.dataset.sticker)}))ctx.vibrate(21);
  };
  for(const b of panel.querySelectorAll('[data-guess]'))b.onclick=()=>{
    guess=b.dataset.guess;
    if(send({type:'predict',strike:guess==='yes'}))ctx.vibrate(18);
    update();
  };
  function animate(now) {
    if(Boolean(ctx.paused)!==lastPaused) { lastPaused=Boolean(ctx.paused); cancel(); update(); }
    if(ctx.paused) { raf=requestAnimationFrame(animate); return; }
    if(!modeChosen && !touch && now-mounted>3000 && (simulated || !ctx.sensors.orientation)) {
      touch=true; automatic=true; update(); preview(now,true);
    }
    if(holding && now-holding.time>=swing.maxHoldMs) {cancel();error='공을 다시 잡고 굴려요.';update();}
    if(holding && !touch && now-lastSample>=swing.sampleMs) {
      addSample(trace,now,ctx.sensors.orientation);lastSample=now;
      const start=trace[0];
      els.trace.setAttribute('points',trace.filter((_,i)=>i%3===0).map((s,i)=>
        [clamp(42+i*7-angle(s[1],start[1])*.8,12,285),clamp(184-Math.abs(angle(s[2],start[2]))*2.3,12,217)].join(',')).join(' '));
    }
    if(touch && holding) {
      const amount=powerAt(now-holding.time);
      meters[0].style.width=`${amount*100}%`;
      els.power.setAttribute('aria-valuenow',String(Math.round(amount*100)));
      preview(now);
    } else meters[0].style.width='0%';
    raf=requestAnimationFrame(animate);
  }
  const off=ctx.onMessage(next=>{
    if(next.type==='placement'){ placement=next; return; }
    if(next.type==='pulse'){buzz(next.kind);return;}
    if(next.type!=='state')return;
    const changed=next.turn!==state?.turn || next.phase!==state?.phase;
    if(changed){cancel();lock=false;error='';guess=undefined;adjust=false;}
    state=next;update();
    if(changed && ready())preview(performance.now(),true);
  });
  document.addEventListener('visibilitychange',cancel);
  send({type:'hello'});
  update();raf=requestAnimationFrame(animate);
  function showPlacement() {
    if (!placement?.place) return;
    const content=document.querySelector('#pad-content');
    if (!content) return;
    const repair=()=>{
      if(content.dataset.scene!=='results')return;
      const card=content.querySelector('.pad-score');
      if(!card || card.dataset.bowlingPlace)return;
      card.dataset.bowlingPlace='true';
      const rank=card.querySelector('.pad-score-rank');
      if(rank)rank.textContent=(placement.tied?'공동 ':'')+placement.place+'위';
      const banner=content.querySelector('.game-banner');
      const title=banner?.querySelector('h1');
      if(title) title.textContent=placement.place===1 ? (placement.tied?'공동 1위예요!':'이겼어요!') : '다음 판도 함께해요';
      banner?.toggleAttribute('data-winner',placement.place===1);
    };
    const observe=new MutationObserver(()=>{
      if(content.dataset.scene!=='results') {observe.disconnect();return;}
      repair();
    });
    observe.observe(content,{childList:true,attributes:true,attributeFilter:['data-scene']});
    repair();
  }
  return {dispose(){cancel();cancelAnimationFrame(raf);pulseTimers.forEach(clearTimeout);off();head.remove();document.removeEventListener('visibilitychange',cancel);panel.remove();showPlacement();}};
}
