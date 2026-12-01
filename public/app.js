import {FlightAudio} from './audio.js';
import {qrcode} from './vendor/qrcode-generator.js';
const $=id=>document.getElementById(id),q=new URLSearchParams(location.search),controller=q.has('controller'),roles=['pilot','navigator','engineer'],audio=new FlightAudio();let role=roles.includes(q.get('role'))?q.get('role'):'pilot',room=q.get('room')?.toUpperCase(),token=null,host=null,state=null,channel=null,lastUpdate=0,busy=false,scene=null,throttle=.86,pointer=null,draftMode='steady',preview=null,previewBusy=false,previewAt=0,draftReady=false;const stick={yaw:0,pitch:0};
if(controller){document.body.classList.add('controller');$('introLabel').textContent='CREW STATION';$('introTitle').textContent='Take your station.';$('introText').textContent='Enter the flight code shown on the central window. Every empty seat is run by the game AI.';$('create').hidden=true;$('practice').hidden=true;$('joinLabel').textContent='JOIN CREW';$('joinRoleLabel').hidden=false;$('joinRole').value=role;$('roleSelect').value=role;$('pilotEntry').hidden=true;$('sound').hidden=true;$('volumeLabel').hidden=true;$('full').hidden=true;$('pilotPanel').hidden=false;}
const toast=t=>{$('toast').textContent=t;$('toast').style.display='block';setTimeout(()=>$('toast').style.display='none',4000);};
async function softwareView(){try{const m=await import('./fallback.js');scene=m.createFallback($('space'));}catch(e){$('graphicsError').hidden=false;console.error(e);}}if(!controller)import('./scene.js').then(m=>{try{scene=m.createScene($('space'));}catch(e){softwareView();}}).catch(softwareView);
async function api(path,b){const r=await fetch('/api/'+path+'?v='+Date.now(),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});const x=await r.json();if(!r.ok)throw Error(x.error||'Request failed');return x;}
function roleView(){if(!controller)return;$('stationLabel').textContent='PHONE '+role.toUpperCase()+' / CREW FLIGHT';$('roleSelect').value=role;for(const id of ['pilotInstruments','flightDeck','pilotHint','accessible'])$(id).hidden=role!=='pilot';$('navigatorPanel').hidden=role!=='navigator';$('engineerPanel').hidden=role!=='engineer';document.body.dataset.role=role;}
async function connect(){try{const r=await fetch('/api/room?room='+encodeURIComponent(room)+'&v='+Date.now());const x=await r.json();if(!r.ok)throw Error(x.error);state=x;host=sessionStorage.getItem('host-'+room);if(channel)channel.close();$('intro').hidden=true;$('flight').hidden=false;history.replaceState(null,'','?room='+room+(controller?'&controller=1&role='+role:''));$('missionCode').textContent='FLIGHT / '+room;channel=new EventSource('/api/events?room='+room);channel.onmessage=e=>{state=JSON.parse(e.data);lastUpdate=performance.now();$('connection').textContent='LIVE / '+room;update();if(!controller)audio.update(state);};channel.onerror=()=>{$('connection').textContent='RECONNECTING / '+room;};if(controller){roleView();await claim();}else if(!Object.values(state.crew).some(c=>c.mode==='human'))pair();}catch(e){toast(e.message);}}
async function create(practice=false){try{const x=await api('create',{practice});room=x.id;host=x.host;sessionStorage.setItem('host-'+room,host);await connect();}catch(e){toast(e.message);}};$('create').onclick=()=>create();$('practice').onclick=()=>create(true);$('join').onsubmit=e=>{e.preventDefault();room=$('room').value.trim().toUpperCase();if(!/^[A-F0-9]{6}$/.test(room))return toast('Enter the six-character flight code.');role=$('joinRole').value;connect();};
async function claim(){if(!controller)return;try{const saved=sessionStorage.getItem('crew-'+room+'-'+role);token=(await api('claim',{id:room,token:token||saved,role})).token;sessionStorage.setItem('crew-'+room+'-'+role,token);$('pilotState').textContent='HUMAN '+role.toUpperCase();$('claim').hidden=true;draftReady=false;roleView();if(state)update();send();}catch(e){toast(e.message);$('claim').hidden=false;}}$('claim').onclick=claim;
async function release(){if(!token)return;const old=token;token=null;sessionStorage.removeItem('crew-'+room+'-'+role);clearStick();$('pilotState').textContent='GAME AI ACTIVE';$('claim').hidden=false;try{await api('release',{id:room,token:old});}catch(e){toast(e.message);}}$('release').onclick=release;
$('roleSelect').onchange=async e=>{const next=e.target.value;if(next===role)return;const saved=sessionStorage.getItem('crew-'+room+'-'+next);if(state?.crew[next].mode==='human'&&!saved){toast('That station already has a human crew member.');e.target.value=role;return;}await release();role=next;draftReady=false;roleView();history.replaceState(null,'','?room='+room+'&controller=1&role='+role);await claim();};
async function action(path){if(!token&&!host)return toast('Use a connected crew station or the mission host.');try{await api(path,{id:room,token,host,practice:path==='reset'&&state?.practice===true});}catch(e){toast(e.message);}}$('launch').onclick=() =>action('launch');$('hostLaunch').onclick=()=>action('launch');function reset(){throttle=.86;$('lever').value=86;draftReady=false;clearStick();action('reset');}$('reset').onclick=reset;$('hostReset').onclick=reset;
function pair(selectedRole) {
  const url = new URL('/', location.origin);
  url.searchParams.set('room', room);
  url.searchParams.set('controller', '1');
  if (selectedRole) url.searchParams.set('role', selectedRole);

  const code = qrcode(0, 'M');
  code.addData(url.href);
  code.make();
  $('crewQr').src = code.createDataURL(6, 24);
  $('phoneUrl').value = url.href;
  $('pairCode').textContent = room;
  $('pairing').hidden = false;
}
$('phone').onclick=()=>pair();document.querySelectorAll('[data-crew]').forEach(b=>b.onclick=()=>pair(b.dataset.crew));$('closePair').onclick=()=>$('pairing').hidden=true;$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('phoneUrl').value);toast('Crew station link copied.');}catch{toast('Select and copy the station address.');}};
$('sound').onclick=async()=>{try{await audio.enable();$('sound').textContent='SOUND ENABLED';$('sound').disabled=true;if(state)audio.update(state);}catch(e){toast(e.message);}};$('volume').oninput=()=>audio.setVolume(Number($('volume').value)/100);$('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{toast('Use your browser fullscreen command.');}};
function drawStick(x=0,y=0){$('knob').style.transform=`translate(calc(-50% + ${x}px),calc(-50% + ${y}px))`;}
function clearStick(){pointer=null;stick.yaw=stick.pitch=0;drawStick();$('yawAccessible').value=$('pitchAccessible').value=0;}
function moveStick(e){if(e.pointerId!==pointer)return;const rect=$('joystick').getBoundingClientRect(),radius=rect.width*.32;let x=e.clientX-rect.left-rect.width/2,y=e.clientY-rect.top-rect.height/2;const length=Math.hypot(x,y);if(length>radius){x=x/length*radius;y=y/length*radius;}const nx=x/radius,ny=y/radius,mag=Math.hypot(nx,ny),gain=mag<.08?0:(mag-.08)/(.92*(mag||1));stick.yaw=Math.max(-1,Math.min(1,nx*gain));stick.pitch=Math.max(-1,Math.min(1,-ny*gain));drawStick(x,y);}
$('joystick').onpointerdown=e=>{if(!controller||role!=='pilot'||!token)return toast('Take the pilot station first.');if(pointer!==null)return;e.preventDefault();pointer=e.pointerId;$('joystick').setPointerCapture(pointer);moveStick(e);};$('joystick').onpointermove=moveStick;for(const ev of ['pointerup','pointercancel','lostpointercapture'])$('joystick').addEventListener(ev,e=>{if(e.pointerId===pointer)clearStick();});
$('lever').oninput=()=>{throttle=Number($('lever').value)/100;$('leverValue').textContent=Math.round(throttle*100)+'%';};$('yawAccessible').oninput=e=>stick.yaw=Number(e.target.value)/100;$('pitchAccessible').oninput=e=>stick.pitch=Number(e.target.value)/100;$('neutral').onclick=clearStick;onblur=clearStick;document.addEventListener('visibilitychange',()=>{if(document.hidden)clearStick();else if(token)send();});
let lastHeartbeat=0;async function send(){if(!controller||!token||busy||document.hidden)return;if(role!=='pilot'&&performance.now()-lastHeartbeat<350)return;busy=true;lastHeartbeat=performance.now();const currentToken=token;try{if(role==='pilot')await api('input',{id:room,token:currentToken,yaw:stick.yaw,pitch:stick.pitch,throttle});else await api('heartbeat',{id:room,token:currentToken});}catch(e){if(token!==currentToken)return;token=null;clearStick();$('pilotState').textContent='GAME AI ACTIVE · RECONNECT';$('claim').hidden=false;toast(e.message);}finally{busy=false;}}setInterval(send,70);
function planBody(){return {id:room,token,mode:draftMode,delay:Number($('burnDelay').value)};}
async function previewPlan(){if(role!=='navigator'||!token||previewBusy)return;previewBusy=true;previewAt=performance.now();try{preview=await api('preview',planBody());$('previewResult').textContent=(preview.feasible?'VIABLE':'NOT VIABLE')+' · finish T+'+preview.finish.toFixed(0)+'s · '+preview.deltaV.toFixed(0)+' m/s · fuel '+preview.fuel.toFixed(1)+'% · peak '+preview.peakTemp.toFixed(0)+'°C. '+preview.reason;}catch(e){$('previewResult').textContent=e.message;}finally{previewBusy=false;}}
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{draftMode=b.dataset.mode;document.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('selected',x===b));previewPlan();});$('burnDelay').oninput=()=>{$('delayValue').textContent=$('burnDelay').value+' seconds';previewAt=0;};
$('commitCourse').onclick=async()=>{try{await api('navigation',planBody());toast('Maneuver committed. Coordinate engine configuration and cutoff.');}catch(e){toast(e.message);}};
document.querySelectorAll('[data-system]').forEach(b=>b.onclick=async()=>{try{await api('engineering',{id:room,token,action:b.dataset.system});toast('System command applied.');}catch(e){toast(e.message);}});
async function setAscentCourse(choice) {
  try {
    await api('ascent-course',{id:room,token,...choice});
    toast(choice.altitude ? 'Parking orbit shared with the crew.' : 'Course decision shared with the crew.');
  } catch (e) {
    toast(e.message);
  }
}

const orbitButtons=document.querySelectorAll('[data-orbit]');
const correctionButtons=document.querySelectorAll('[data-pitch]');
orbitButtons.forEach(button=>button.onclick=()=>setAscentCourse({altitude:Number(button.dataset.orbit)}));
correctionButtons.forEach(button=>button.onclick=()=>setAscentCourse({
  pitch:Number(button.dataset.pitch),window:state.ascent.window
}));

function flightTime(seconds) {
  return 'T+'+Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');
}

function correctionCall(s) {
  const correction=s.navigation.correction;
  if (!correction || correction.pitch===0 || s.time>=correction.start+12) return '';
  const direction=correction.pitch<0?'DOWN':'UP';
  return 'NAVIGATOR: PITCH '+direction+' 3° · '+Math.ceil(correction.start+12-s.time)+'s';
}

function updateAscentNavigation(s) {
  const {window,next,forecast}=s.ascent;
  const committed=window!==undefined && s.navigation.correction?.window===window;
  const canCorrect=window!==undefined && !committed && ['ascent','insertion'].includes(s.phase);
  $('orbitOptions').hidden=s.phase!=='pad';
  $('ascentTarget').textContent='Parking orbit target: '+s.navigation.altitude+' km';
  orbitButtons.forEach(button=>{
    button.disabled=!token;
    button.classList.toggle('selected',Number(button.dataset.orbit)===s.navigation.altitude);
  });
  $('courseForecast').hidden=!forecast;
  if (forecast) {
    const {predicted,reference,time}=forecast;
    $('ascentProjection').textContent=flightTime(time)+' · '+predicted.altitude.toFixed(1)+' km altitude · '+(predicted.speed*1000).toFixed(0)+' m/s sideways';
    let deviation='';
    if (reference) {
      const altitude=predicted.altitude-reference.altitude;
      const speed=(predicted.speed-reference.speed)*1000;
      const trend=(value,threshold,label,unit,digits)=>Math.abs(value)<threshold ?
        label+' on plan' : Math.abs(value).toFixed(digits)+' '+unit+' '+(value<0?'below':'above')+' planned '+label;
      deviation=trend(altitude,2,'altitude','km',1)+' · '+trend(speed,60,'sideways speed','m/s',0);
    }
    $('ascentDeviation').textContent=predicted.phase==='aborted'?'Current forecast loses the trajectory. '+deviation:deviation;
  }
  $('courseCorrections').hidden=!canCorrect;
  correctionButtons.forEach(button=>{
    button.disabled=!token;
    button.classList.toggle('selected',canCorrect && forecast?.window===window &&
      forecast.recommendation===Number(button.dataset.pitch));
  });
  const call=correctionCall(s);
  $('courseStatus').textContent=s.phase==='aborted' ? 'Flight aborted. Reset to plan another ascent.' :
    call || (committed ? 'Course decision logged.' : canCorrect ?
      'Correction window open · '+Math.ceil(window+20-s.time)+'s left. Highlighted option best matches the plan.' :
      next===undefined?'Final correction window closed.':'Next correction window opens at '+flightTime(next)+'.');
}

function map(){if(!controller||role!=='navigator'||!state)return;const c=$('navMap'),ctx=c.getContext('2d'),w=c.clientWidth||500,h=250,dpr=Math.min(devicePixelRatio||1,2);c.width=w*dpr;c.height=h*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#07151f';ctx.fillRect(0,0,w,h);const x=v=>42+v/120*(w-55),y=v=>h-28-v/420*(h-50);ctx.fillStyle='#123e3c';ctx.fillRect(x(20),20,x(110)-x(20),h-48);ctx.font='10px monospace';ctx.fillStyle='#a4bec9';for(const v of [0,100,200,350]){ctx.fillText(v+'',3,y(v));ctx.strokeStyle=v===350?'#9fbc8a':'#28414f';ctx.beginPath();ctx.moveTo(40,y(v));ctx.lineTo(w-10,y(v));ctx.stroke();}for(const t of [0,20,60,110])ctx.fillText(t+'s',x(t),h-8);function line(ps,color){ctx.strokeStyle=color;ctx.lineWidth=2;ctx.beginPath();ps.forEach((p,i)=>i?ctx.lineTo(x(p[0]),y(p[1])):ctx.moveTo(x(p[0]),y(p[1])));ctx.stroke();}line(preview?.points||[],'#e3bc76');line(state.departure.history,'#72d0d4');ctx.fillStyle='#d6e4da';ctx.fillText('350 m/s / window 20–110s',48,15);}
function update(){const s=state,error=Math.hypot(s.pitch,s.yaw),human=Object.values(s.crew).filter(c=>c.mode==='human').length;$('status').textContent=({pad:'CREW READY / CHOOSE YOUR SEATS',countdown:'LAUNCH COUNTDOWN',ascent:'ASCENT / EARTH',insertion:'ORBIT INSERTION',briefing:'DEPARTURE PRACTICE / READY',departure:'DEPARTURE BURN',complete:'DEPARTURE CONFIRMED',orbit:'PARKING ORBIT / DEPARTURE',aborted:'TRAJECTORY LOST'})[s.phase];$('chapter').textContent=s.altitude>100?'02 / ORBIT INSERTION':'01 / EARTH LAUNCH';$('instruction').textContent=s.phase==='pad'?'Join any station, or start with the AI crew. All seats are optional.':'Navigator sets the course. Engineer supplies capability. Pilot flies the guidance.';$('message').textContent=s.message;$('countdown').textContent=s.phase==='countdown'?Math.ceil(s.countdown):'';$('altitude').textContent=s.altitude.toFixed(s.altitude<10?2:1)+' km';$('speed').textContent=Math.hypot(s.speed,s.radial).toFixed(2)+' km/s';$('throttle').textContent=Math.round(s.throttle*100)+'%';$('deviation').textContent=error.toFixed(1)+'°';$('time').textContent=s.phase==='pad'||s.phase==='countdown'?'T−'+Math.ceil(s.countdown).toString().padStart(2,'0'):'T+'+Math.floor(s.time/60).toString().padStart(2,'0')+':'+Math.floor(s.time%60).toString().padStart(2,'0');$('launch').textContent=s.phase==='briefing'?'START DEPARTURE ENCOUNTER':'INITIATE COUNTDOWN';$('launch').disabled=!['pad','briefing'].includes(s.phase)||!token;$('reset').disabled=!token;$('hostLaunch').disabled=!['pad','briefing'].includes(s.phase)||!host;$('hostReset').disabled=!host;$('progress').style.width=(s.phase==='orbit'?100:Math.min(95,s.altitude/s.navigation.altitude*55+s.speed/7.8*40))+'%';$('milestone').textContent='TARGET '+s.navigation.altitude+' KM / '+s.navigation.profile.toUpperCase();$('windowPilot').textContent=human+' HUMAN / '+(3-human)+' GAME AI';document.querySelectorAll('[data-crew]').forEach(b=>{const mode=s.crew[b.dataset.crew].mode;b.textContent=b.dataset.crew.toUpperCase()+' / '+(mode==='human'?'HUMAN':'GAME AI');b.classList.toggle('human',mode==='human');});$('pitchError').textContent=s.pitch.toFixed(1)+'°';$('yawError').textContent=s.yaw.toFixed(1)+'°';$('pilotStress').textContent=Math.round(s.stress||0)+'%';$('stressText').textContent='FLIGHT STRESS / '+Math.round(s.stress||0)+'%';$('stressBar').style.width=(s.stress||0)+'%';document.body.classList.toggle('danger',(s.stress||0)>35);$('flightMarker').style.left=Math.max(7,Math.min(93,50-s.yaw*1.15))+'%';$('flightMarker').style.top=Math.max(20,Math.min(75,48+s.pitch*1.15))+'%';$('fuelReading').textContent=s.fuel.toFixed(1)+'%';const fuel=Math.max(0,Math.min(100,s.fuel)),reserve=s.engineering.reserve;$('sharedFuelValue').textContent=fuel.toFixed(1)+'%';$('sharedFuelFill').style.width=fuel+'%';$('reserveMark').style.left=reserve+'%';$('reserveLabel').textContent=reserve+'% RESERVE'+(s.departure.enteredAt!==null?' · '+(s.departure.dv*1000).toFixed(0)+'/350 m/s · '+(s.phase==='complete'?'SUCCESS':s.phase==='aborted'?'FAILED':Math.max(0,110-s.departure.time).toFixed(0)+'s LEFT'):'');$('sharedFuelTrack').setAttribute('aria-valuenow',fuel.toFixed(1));$('sharedFuelTrack').setAttribute('aria-valuetext',fuel.toFixed(1)+' percent fuel remaining; '+reserve+' percent protected reserve');$('sharedFuel').classList.toggle('low',fuel<=reserve+10);$('tempReading').textContent=s.engineTemp.toFixed(1)+'°C';$('availableReading').textContent=Math.round((s.availableThrust??s.engineering.cap)*100)+'%';const e=s.departure,x=s.systems,inBurn=e.enteredAt!==null;$('navSummary').textContent=(e.plan?'Committed: '+e.plan.mode+' / start T+'+(e.plan.startAt-e.enteredAt).toFixed(0)+'s. ':'No maneuver committed. ')+(preview?.assumption||'Preview holds current equipment configuration constant.');$('loopA').textContent='Pressure '+x.pressureA+'% · coolant '+x.coolant.toFixed(0)+'% · '+(x.isolatedA?'ISOLATED':x.fault?'LEAK DETECTED':'NORMAL');$('loopB').textContent='Flow '+x.flowB.toFixed(0)+'% · '+(x.backupB?'ONLINE':'STANDBY');$('engSummary').textContent='Active configuration: '+x.power.toUpperCase()+'. Boost pulse '+x.burst.toFixed(0)+'/18s. Isolate a leaking loop to stop coolant loss, then activate backup cooling. Tell the navigator when capability changes.';document.querySelectorAll('[data-system]').forEach(b=>{b.disabled=!token||role!=='engineer'||!x.fault;b.classList.toggle('selected',b.dataset.system===(x.power==='eco'?'powerEco':'powerBoost'));});$('commitCourse').disabled=!token||!['briefing','orbit','departure'].includes(s.phase);if(inBurn){$('chapter').textContent='03 / DEPARTURE WINDOW';$('instruction').textContent=s.phase==='complete'?'Departure maneuver confirmed. Reserve intact.':s.phase==='aborted'?s.message:e.dv*1000>=348?'PILOT: CUT THRUST NOW':'350 m/s required · 25% fuel reserve · coordinate plan, cooling and thrust.';$('milestone').textContent=(e.dv*1000).toFixed(0)+' / 350 m/s · WINDOW '+Math.max(0,110-e.time).toFixed(0)+'s LEFT';$('progress').style.width=Math.min(100,e.dv/.35*100)+'%';$('message').textContent=s.comms.slice(0,3).map(c=>c.who+': '+c.text).join(' / ');$('pilotHint').textContent=e.plan?'PLAN '+e.plan.mode.toUpperCase()+' · start '+Math.max(0,e.plan.startAt-s.time).toFixed(0)+'s · recommended thrust '+Math.round((s.recommendedThrust??0)*100)+'%. Follow burn timing; cut at 350 m/s.':'Hold zero thrust. Await navigator plan and engineer capability.';}
if(controller&&!draftReady){draftReady=true;if(role==='pilot'){throttle=['briefing','orbit','departure','complete'].includes(s.phase)?0:(s.throttle??.86);$('lever').value=Math.round(throttle*100);$('leverValue').textContent=Math.round(throttle*100)+'%';}}
const ascentPhase=['pad','countdown','ascent','insertion'].includes(s.phase) || (s.phase==='aborted'&&!inBurn);
$('ascentNavigation').hidden=!ascentPhase;
$('departureNavigation').hidden=ascentPhase;
if (controller && role==='navigator') {
  if (ascentPhase) updateAscentNavigation(s);
  else {
    if (performance.now()-previewAt>2000) previewPlan();
    map();
  }
}
const navCall=ascentPhase && s.phase!=='aborted' ? correctionCall(s) : '';
if (ascentPhase) $('pilotHint').textContent=navCall || 'Center the guidance ring on the big screen. Correct gently: the ship keeps rotating after you release.';
if (navCall) $('message').textContent=navCall+' · Follow the updated guidance marker.';
let warning='';if(s.phase==='complete')warning='DEPARTURE SUCCESS / RESERVE INTACT';else if(s.phase==='aborted')warning='RESET TO TRY AGAIN';else if(s.departure.dv>=.348)warning='CUT THRUST NOW / TARGET REACHED';else if(s.systems.fault&&!s.systems.isolatedA)warning='COOLANT LEAK / ENGINEER ACTION REQUIRED';else if(s.phase==='aborted')warning='RESET TO TRY AGAIN';else if(['ascent','insertion'].includes(s.phase)){if(s.fuel<=s.engineering.reserve)warning='PROTECTED FUEL RESERVE / ENGINE CUTOFF';else if(s.engineTemp>95)warning='ENGINE OVERHEAT / THRUST LIMITED';else if(s.stress>65)warning='CRITICAL DEVIATION / RECOVER NOW';else if(error>8)warning='COUNTER THE DRIFT / RETURN TO GUIDANCE';else if(s.time>115&&s.time<122)warning='STAGE SEPARATION / CORRECT ATTITUDE';else if(s.q>25)warning='MAX-Q / HOLD STEADY';}$('callout').textContent=warning;}
function frame(now){requestAnimationFrame(frame);scene?.draw(state,now);if(state&&now-lastUpdate>2500){$('callout').textContent='WINDOW CONNECTION INTERRUPTED / CREW SIMULATION CONTINUES';if(!controller)audio.update({...state,linkLost:true});}}requestAnimationFrame(frame);roleView();
if (controller && room && !q.has('role')) {
  $('room').value = room;
  $('introText').textContent = 'Choose your crew station for this flight.';
} else if (room) {
  connect();
}
