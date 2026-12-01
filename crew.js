const {initial,step}=require('./physics'),{practiceState,pilotControl,setEngineering,commitPlan,evaluatePlan,capability,say,recommended}=require('./encounter');const roles=['pilot','navigator','engineer'];const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const inEncounter=s=>s.departure.enteredAt!==null||['briefing','orbit','departure','complete'].includes(s.phase);
function pilotAI(s){return inEncounter(s)?pilotControl(s):{yaw:clamp((-s.yaw*2-s.yawRate*2)/16,-1,1),pitch:clamp((-s.pitch*2-s.pitchRate*2)/14,-1,1),throttle:.86};}
function makeRoom(id,host,practice=false){return {id,host,practice,s:practice?practiceState(initial):initial(),crew:Object.fromEntries(roles.map(role=>[role,{token:null,last:0}])),pilotInput:{yaw:0,pitch:0,throttle:practice?0:.86},clients:new Set(),created:Date.now(),trace:[],ascentForecast:null,sample:0,lastAIRequest:0};}
function active(r,role,now=Date.now()){const c=r.crew[role];return !!c.token&&now-c.last<1600;}
function ascentEngineering(s){return {cap:s.q>35?.82:.95,cooling:s.engineTemp>65?.95:.65,reserve:10};}
function applyAI(r,now){const s=r.s,e=s.departure,x=s.systems;if(!inEncounter(s)){
  if(!active(r,'engineer',now))s.engineering=ascentEngineering(s);
  const forecast=r.ascentForecast;
  if(forecast?.recommendation!=null && s.time>=forecast.window+10 &&
      !active(r,'navigator',now) && active(r,'pilot',now)) {
    setAscentCourse(s,{window:forecast.window,pitch:forecast.recommendation});
  }
  return;
}
if(!active(r,'engineer',now)&&x.fault){if(!x.isolatedA&&e.time>=10)setEngineering(s,'isolateA');if(!x.backupB&&e.time>=12)setEngineering(s,'activateB');}
if(!active(r,'navigator',now)&&e.enteredAt!==null&&e.time>=12&&capability(s)>=.5&&!e.plan){const steady=evaluatePlan(s,'steady',Math.max(0,20-e.time));const mode=steady.feasible?'steady':'pulsed';commitPlan(s,mode,Math.max(0,20-e.time));}
}
const orbitTargets = [200,220,240];
const correctionWindows = [25,90,155];
const correctionAngles = [-3,0,3];
const forecastSeconds = 25;
const referenceFlights = new Map();
const onAscent = s => ['ascent','insertion'].includes(s.phase);

function referenceFlight(altitude) {
  if (referenceFlights.has(altitude)) return referenceFlights.get(altitude);
  const s = initial();
  s.navigation.altitude = altitude;
  s.phase = 'ascent';
  const samples = [];
  for (let i=0; i<=8800 && onAscent(s); i++) {
    if (i%20===0) samples.push({altitude:s.altitude,speed:s.speed});
    s.engineering = ascentEngineering(s);
    step(s,pilotAI(s),.05);
  }
  referenceFlights.set(altitude,samples);
  return samples;
}

function projectAscent(state, pitch) {
  const s = structuredClone(state);
  if (pitch !== undefined) s.navigation.correction = {pitch,start:s.time};
  const throttle = s.throttle;
  for (let i=0; i<forecastSeconds*10 && onAscent(s); i++) {
    step(s,{...pilotAI(s),throttle},.1);
  }
  return {altitude:s.altitude,speed:s.speed,phase:s.phase};
}

function currentWindow(s) {
  return correctionWindows.find(start => s.time>=start && s.time<start+20);
}

function setAscentCourse(s, body) {
  if (s.phase==='pad' && orbitTargets.includes(body.altitude)) {
    s.navigation.altitude=body.altitude;
    return true;
  }
  const window=currentWindow(s);
  if (!onAscent(s) || window===undefined || s.navigation.correction?.window===window ||
      !correctionAngles.includes(body.pitch) || body.window!==window) return false;
  s.navigation.correction={window,pitch:body.pitch,start:s.time};
  return true;
}

function ascentBrief(r) {
  const s=r.s;
  const window=currentWindow(s);
  const next=correctionWindows.find(start=>start>s.time);
  return {window,next,forecast:onAscent(s)?r.ascentForecast:null};
}

function updateAscentForecast(r) {
  const s=r.s;
  if (!onAscent(s)) {
    r.ascentForecast=null;
    return;
  }
  const time=Math.round(s.time+forecastSeconds);
  const reference=referenceFlight(s.navigation.altitude)[time];
  const predicted=projectAscent(s);
  const window=currentWindow(s);
  let recommendation=null;
  if (reference && window!==undefined && s.navigation.correction?.window!==window) {
    const cost = p => p.phase==='aborted' ? Infinity :
      Math.hypot((p.altitude-reference.altitude)/2,(p.speed-reference.speed)/.06);
    const currentCost=cost(predicted);
    const candidates=correctionAngles.filter(pitch=>pitch!==0)
      .map(pitch=>({pitch,cost:cost(projectAscent(s,pitch))}));
    candidates.sort((a,b)=>a.cost-b.cost);
    recommendation=currentCost>1 && candidates[0].cost<currentCost-.15 ? candidates[0].pitch : 0;
  }
  r.ascentForecast={time,reference,predicted,recommendation,window};
}

function tick(r,dt,now=Date.now()){applyAI(r,now);const ai=!active(r,'pilot',now),input=ai?pilotAI(r.s):r.pilotInput;if(ai&&inEncounter(r.s)&&Math.abs(input.throttle-r.lastAIRequest)>.1){say(r.s,'PILOT AI',input.throttle>.05?'Executing committed burn.':'Engine cutoff / cooling coast.');r.lastAIRequest=input.throttle;}step(r.s,input,dt);r.s.linkLost=false;r.sample+=dt;if(r.sample>=1){r.sample=0;if(!['pad','countdown'].includes(r.s.phase)){r.trace.push([r.s.downrange,r.s.altitude]);if(r.trace.length>600)r.trace.shift();}if(inEncounter(r.s)){r.s.departure.history.push([r.s.departure.time,r.s.departure.dv*1000]);r.s.departure.history=r.s.departure.history.slice(-160);}updateAscentForecast(r);}}
function view(r){return {id:r.id,practice:r.practice,...r.s,recommendedThrust:recommended(r.s),crew:Object.fromEntries(roles.map(role=>[role,{mode:active(r,role)?'human':'ai'}])),trace:r.trace,ascent:ascentBrief(r),input:active(r,'pilot')?r.pilotInput:pilotAI(r.s)};}
module.exports={roles,pilotAI,makeRoom,active,tick,view,inEncounter,setAscentCourse};
