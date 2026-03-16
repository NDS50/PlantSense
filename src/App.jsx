import { useEffect, useReducer, useMemo, useCallback, useRef, useState } from "react";
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line,
  XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine,
  Cell, CartesianGrid, RadarChart, Radar, PolarGrid,
  PolarAngleAxis, PolarRadiusAxis
} from "recharts";

// ─────────────────────────────────────────────
// CONSTANTS
// ─────────────────────────────────────────────
const SPECIES = {
  pothos:    { name:"Pothos",       threshold:30, vpdMax:1.4, icon:"🪴", ml:150, tempRange:[18,30], desc:"Tolerant, low-light" },
  cactus:    { name:"Cactus",       threshold:15, vpdMax:2.5, icon:"🌵", ml:50,  tempRange:[20,38], desc:"Drought-resistant" },
  peacelily: { name:"Peace Lily",   threshold:45, vpdMax:0.9, icon:"🌸", ml:200, tempRange:[18,27], desc:"High humidity lover" },
  spider:    { name:"Spider Plant", threshold:35, vpdMax:1.2, icon:"🕷️",  ml:120, tempRange:[15,30], desc:"Hardy, adaptable" },
  monstera:  { name:"Monstera",     threshold:40, vpdMax:1.1, icon:"🌿", ml:180, tempRange:[18,29], desc:"Tropical, indirect light" },
  rosemary:  { name:"Rosemary",     threshold:22, vpdMax:1.8, icon:"🌱", ml:80,  tempRange:[15,26], desc:"Herb, well-draining" },
};

const DARK  = { bg:"#0C0C0C",bgCard:"#131313",bgCard2:"#1A1A1A",bgCard3:"#0F0F0F",border:"#242424",borderA:"#2E1010",text:"#F0EAE0",textMid:"#888880",textDim:"#3A3A38",red:"#C0392B",redBg:"#110808",green:"#27AE60",greenBg:"#0D1F14",yellow:"#E67E22",yellowBg:"#1F1506",blue:"#2980B9",blueBg:"#0A1525",purple:"#8E44AD",purpleBg:"#150A1F" };
const LIGHT = { bg:"#F2EFE8",bgCard:"#FFFFFF",bgCard2:"#F5F2EC",bgCard3:"#FAFAF8",border:"#E0DBD0",borderA:"#F5D0CC",text:"#1A1A18",textMid:"#666660",textDim:"#BBBBAA",red:"#C0392B",redBg:"#FEF0EE",green:"#1E8449",greenBg:"#EAF5EE",yellow:"#BA6E0E",yellowBg:"#FEF7EE",blue:"#1A6FA3",blueBg:"#EAF3FB",purple:"#7D3C98",purpleBg:"#F5EEF8" };

const RAIN_DATA = [{l:"Now",r:4},{l:"+1h",r:11},{l:"+2h",r:44},{l:"+3h",r:76},{l:"+4h",r:81},{l:"+5h",r:58},{l:"+6h",r:22}];
const LOG_BASE = [
  {time:"14:32",act:"SKIP",  m:41,rain:68,ra:0.8,why:"Rain in 1.8h covers cycle"},
  {time:"12:15",act:"WATER", m:29,rain: 4,ra:1.4,why:"Below threshold — no rain"},
  {time:"10:00",act:"SKIP",  m:55,rain:71,ra:0.6,why:"Rain in 0.9h — moisture safe"},
  {time:"07:45",act:"WATER", m:28,rain: 2,ra:1.6,why:"Critical — dry all day"},
  {time:"05:30",act:"SKIP",  m:48,rain:55,ra:0.9,why:"Rain predicted — holding off"},
];
const MOOD24 = ["g","g","g","g","g","g","g","y","y","y","r","r","y","y","y","y","y","g","g","g","g","g","g","g"];
const AUTOCAL = [
  {date:"Mar 14",o:30,n:28,why:"Adapting to low-light corner"},
  {date:"Mar 12",o:28,n:30,why:"Temp spike — raised threshold"},
  {date:"Mar 10",o:32,n:28,why:"3-day dry run complete"},
  {date:"Mar 07",o:30,n:32,why:"Species baseline established"},
];
const CARE_TIPS = {
  pothos:    ["Thrives in indirect light","Wipe leaves monthly to remove dust","Yellow leaves = overwatering"],
  cactus:    ["Water only when bone dry","Full sun for 6+ hours ideal","Never let roots sit in water"],
  peacelily: ["Keep soil consistently moist","Mist leaves in dry weather","Brown tips = low humidity"],
  spider:    ["Very forgiving — great for beginners","Direct sun causes leaf burn","Produces offshoots when happy"],
  monstera:  ["Needs bright indirect light","Support with a moss pole","Aerial roots are healthy"],
  rosemary:  ["Excellent drainage is critical","Loves Mediterranean heat","Prune after flowering"],
};
const DAYS = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
const WEEKLY_RA = [1.1,0.9,1.4,1.2,0.8,1.3];

// ─────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────
const f1    = v => (+v).toFixed(1);
const f0    = v => Math.round(+v);
const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
const calcVPD = (t,rh) => +(0.6108*Math.exp(17.27*t/(t+237.3))*(1-rh/100)).toFixed(2);
const decide  = (m, rain, ra, thr) => {
  if (m < thr && rain < 35)  return {act:"WATER", reason:`Critical — ${rain}% rain insufficient`,      col:"green"  };
  if (rain > 55)             return {act:"SKIP",  reason:`${rain}% rain incoming — standby`,           col:"blue"   };
  if (m < thr)               return {act:"WATER", reason:`Low moisture — rain too weak to wait`,       col:"green"  };
  if (m > 70)                return {act:"SKIP",  reason:`Moisture ${m}% — conserving water`,         col:"mid"    };
  return                            {act:"HOLD",  reason:`Monitoring · retry in ${Math.round(30/ra)}m`,col:"yellow" };
};
const healthScore = (m, vpd, ra, thr, vpdMax) => {
  const mScore  = clamp((m - thr) / (100 - thr) * 40 + (m >= thr ? 40 : 0), 0, 40);
  const vpdScore= clamp((1 - vpd / vpdMax) * 30, 0, 30);
  const raScore = clamp((1 - ra / 2) * 30, 0, 30);
  return Math.round(clamp(mScore + vpdScore + raScore, 0, 100));
};
function initHistory() {
  let v = 70;
  return Array.from({length:48},(_,i)=>{
    v = clamp(v-(Math.random()*2.5-0.4),22,88);
    const h = String(23-Math.floor(i/2)).padStart(2,"0");
    const m = i%2===0?"00":"30";
    return {t:`${h}:${m}`,v:+v.toFixed(1)};
  }).reverse();
}
const plantDefaults = (key="pothos") => ({
  id:Date.now(), species:key, moisture:clamp(40+Math.random()*25,20,80),
  temp:clamp(24+Math.random()*5,18,36), humidity:clamp(50+Math.random()*20,28,88),
  name:SPECIES[key].name, skips:Math.floor(Math.random()*4),
  manualCount:0, history:initHistory(),
  log:[...LOG_BASE], ticker:[], alertOff:false,
});

// ─────────────────────────────────────────────
// REDUCER
// ─────────────────────────────────────────────
const INIT = {
  plants:    [plantDefaults("pothos"), {...plantDefaults("monstera"), id:2, name:"Monstera"}],
  active:    0,
  isDark:    true,
  toasts:    [],
  simOn:     false, simM:35, simR:65,
  showModal: false,
  present:   false,
  expanded:  null,
  soundOn:   false,
  connESP:   true, connFB:true, connAPI:true,
  connRetry: 0,
  showExport:false,
};

let _toastId = 0;
function addToast(state, msg, type="info") {
  const id = ++_toastId;
  return { ...state, toasts:[...state.toasts.slice(-4), {id,msg,type}] };
}

function reducer(s,a) {
  switch(a.t) {
    case "TICK": {
      const idx  = s.active;
      const p    = s.plants[idx];
      const sp   = SPECIES[p.species];
      const nm   = +clamp(p.moisture-(Math.random()*.35-.06),20,88).toFixed(1);
      const nt   = +clamp(p.temp+(Math.random()*.3-.15),18,36).toFixed(1);
      const nh   = +clamp(p.humidity+(Math.random()*.8-.4),28,88).toFixed(1);
      const now  = new Date();
      const ts   = `${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}:${String(now.getSeconds()).padStart(2,"0")}`;
      const wasOk= p.moisture >= sp.threshold;
      const isOk = nm >= sp.threshold;
      const plants = s.plants.map((pl,i) => i!==idx ? pl : {
        ...pl, moisture:nm, temp:nt, humidity:nh,
        history:[...pl.history.slice(-47),{t:ts.slice(0,5),v:nm}],
        ticker: [...pl.ticker.slice(-29),{ts,m:nm,tp:nt,h:nh}],
        alertOff: isOk ? false : pl.alertOff,
      });
      let ns = {...s, plants};
      if (wasOk && !isOk) ns = addToast(ns, `${p.name} dropped below threshold!`, "warn");
      return ns;
    }
    case "POFF":      return s;
    case "DARK":      return {...s, isDark:!s.isDark};
    case "SIM":       return {...s, simOn:!s.simOn};
    case "SIMM":      return {...s, simM:a.v};
    case "SIMR":      return {...s, simR:a.v};
    case "MODAL":     return {...s, showModal:a.v};
    case "PRESENT":   return {...s, present:!s.present};
    case "EXPAND":    return {...s, expanded:s.expanded===a.v?null:a.v};
    case "SOUND":     return {...s, soundOn:!s.soundOn};
    case "EXPORT":    return {...s, showExport:!s.showExport};
    case "ACTIVE":    return {...s, active:a.v};
    case "ALERT":     return {...s, plants:s.plants.map((p,i)=>i===s.active?{...p,alertOff:true}:p)};
    case "WATER": {
      const p = s.plants[s.active];
      const now = new Date();
      const ts = `${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}`;
      const newLog = [{time:ts,act:"MANUAL",m:f1(p.moisture),rain:"—",ra:"—",why:"Manual override triggered"},...p.log.slice(0,7)];
      const plants = s.plants.map((pl,i)=>i!==s.active?pl:{...pl,manualCount:pl.manualCount+1,log:newLog});
      let ns = {...s, plants, showModal:false};
      ns = addToast(ns, `${p.name}: pump triggered — ~${Math.round(SPECIES[p.species].ml*(1-p.moisture/100)*2)}ml delivered`, "success");
      return ns;
    }
    case "SPECIES": {
      const plants = s.plants.map((p,i)=>i!==s.active?p:{...p,species:a.v,name:SPECIES[a.v].name,alertOff:false});
      return addToast({...s,plants},`Species changed to ${SPECIES[a.v].name}`,"info");
    }
    case "ADDPLANT": {
      if (s.plants.length >= 4) return addToast(s,"Max 4 plants supported","warn");
      const np = plantDefaults(a.v||"pothos");
      return addToast({...s,plants:[...s.plants,np],active:s.plants.length},`${np.name} added`,"success");
    }
    case "REMOVEPLANT": {
      if (s.plants.length<=1) return addToast(s,"Need at least one plant","warn");
      const plants = s.plants.filter((_,i)=>i!==s.active);
      return addToast({...s,plants,active:Math.max(0,s.active-1)},`Plant removed`,"info");
    }
    case "TOAST_RM": return {...s, toasts:s.toasts.filter(t=>t.id!==a.id)};
    case "CONN": {
      const any = !a.esp||!a.fb;
      let ns = {...s, connESP:a.esp, connFB:a.fb, connAPI:a.api, connRetry:any?s.connRetry+1:0};
      if (any && s.connFB && !a.fb) ns = addToast(ns,"Firebase disconnected — Edge-Only mode active","warn");
      return ns;
    }
    default: return s;
  }
}

// ─────────────────────────────────────────────
// SVG CIRCULAR GAUGE (enhanced with ticks)
// ─────────────────────────────────────────────
function CircularGauge({value, color, threshold, T}) {
  const r=44, CX=60, CY=60, circ=+(2*Math.PI*r).toFixed(2);
  const pct = clamp(value,0,100)/100;
  const ticks = Array.from({length:11},(_,i)=>i*10);
  return (
    <svg width={120} height={120} viewBox="0 0 120 120" style={{display:"block",margin:"0 auto"}}>
      {/* Track ticks */}
      {ticks.map(tick=>{
        const a = (tick/100)*2*Math.PI - Math.PI/2;
        const x1=CX+(r+2)*Math.cos(a), y1=CY+(r+2)*Math.sin(a);
        const x2=CX+(r+6)*Math.cos(a), y2=CY+(r+6)*Math.sin(a);
        return <line key={tick} x1={x1} y1={y1} x2={x2} y2={y2} stroke={T.textDim} strokeWidth={tick%50===0?1.5:0.8}/>;
      })}
      {/* Threshold marker */}
      {(() => {
        const a = (threshold/100)*2*Math.PI - Math.PI/2;
        const x=CX+(r+9)*Math.cos(a), y=CY+(r+9)*Math.sin(a);
        return <circle cx={x} cy={y} r={2.5} fill={T.red}/>;
      })()}
      {/* Background arc */}
      <circle cx={CX} cy={CY} r={r} fill="none" stroke={T.bgCard2} strokeWidth={9} strokeLinecap="round"/>
      {/* Danger zone arc (0→threshold) */}
      <circle cx={CX} cy={CY} r={r} fill="none" stroke={`${T.red}33`} strokeWidth={9}
        strokeDasharray={`${(threshold/100)*circ} ${circ}`}
        style={{transform:"rotate(-90deg)",transformOrigin:`${CX}px ${CY}px`}}/>
      {/* Value arc */}
      <circle cx={CX} cy={CY} r={r} fill="none" stroke={color} strokeWidth={9} strokeLinecap="round"
        strokeDasharray={`${pct*circ} ${(1-pct)*circ}`}
        style={{transform:"rotate(-90deg)",transformOrigin:`${CX}px ${CY}px`,transition:"stroke-dasharray .7s ease,stroke .4s ease"}}/>
      {/* Center text */}
      <text x={CX} y={CY-6} textAnchor="middle" fill={color}
        style={{fontSize:22,fontWeight:700,fontFamily:"sans-serif",transition:"fill .4s"}}>{f1(value)}</text>
      <text x={CX} y={CY+8} textAnchor="middle" fill={T.textDim}
        style={{fontSize:10,fontFamily:"monospace"}}>% soil</text>
      <text x={CX} y={CY+20} textAnchor="middle" fill={T.textDim}
        style={{fontSize:8,letterSpacing:"0.05em",fontFamily:"monospace"}}>thr {threshold}%</text>
    </svg>
  );
}

// ─────────────────────────────────────────────
// HEALTH SCORE RING
// ─────────────────────────────────────────────
function HealthRing({score, T}) {
  const r=28, C=36, circ=+(2*Math.PI*r).toFixed(2);
  const pct=score/100;
  const col = score>70?T.green:score>40?T.yellow:T.red;
  return (
    <svg width={72} height={72} viewBox="0 0 72 72" style={{display:"block"}}>
      <circle cx={C} cy={C} r={r} fill="none" stroke={T.bgCard2} strokeWidth={7}/>
      <circle cx={C} cy={C} r={r} fill="none" stroke={col} strokeWidth={7} strokeLinecap="round"
        strokeDasharray={`${pct*circ} ${circ}`}
        style={{transform:"rotate(-90deg)",transformOrigin:`${C}px ${C}px`,transition:"stroke-dasharray .8s ease"}}/>
      <text x={C} y={C+3} textAnchor="middle" fill={col}
        style={{fontSize:14,fontWeight:700,fontFamily:"sans-serif"}}>{score}</text>
      <text x={C} y={C+15} textAnchor="middle" fill={T.textDim}
        style={{fontSize:7,fontFamily:"monospace"}}>HEALTH</text>
    </svg>
  );
}

// ─────────────────────────────────────────────
// TOAST SYSTEM
// ─────────────────────────────────────────────
function Toasts({toasts, D, T}) {
  useEffect(()=>{
    toasts.forEach(t=>{
      const id = setTimeout(()=>D({t:"TOAST_RM",id:t.id}),4200);
      return()=>clearTimeout(id);
    });
  },[toasts]);
  const cols = {success:T.green, warn:T.yellow, info:T.blue, error:T.red};
  return (
    <div style={{position:"sticky",top:0,zIndex:99,pointerEvents:"none",display:"flex",flexDirection:"column",gap:6,padding:"8px 24px 0"}}>
      {toasts.map(t=>(
        <div key={t.id} style={{display:"flex",alignItems:"center",gap:10,background:T.bgCard,
          border:`1px solid ${cols[t.type]||T.border}`,borderLeft:`3px solid ${cols[t.type]||T.border}`,
          borderRadius:8,padding:"8px 14px",fontSize:12,color:T.text,pointerEvents:"all",
          animation:"toastIn .3s ease",maxWidth:480}}>
          <div style={{width:6,height:6,borderRadius:"50%",background:cols[t.type],flexShrink:0}}/>
          <span style={{flex:1,color:T.textMid}}>{t.msg}</span>
          <button onClick={()=>D({t:"TOAST_RM",id:t.id})} style={{background:"none",border:"none",
            color:T.textDim,cursor:"pointer",fontSize:14,lineHeight:1}}>✕</button>
        </div>
      ))}
    </div>
  );
}

// ─────────────────────────────────────────────
// WATERING SCHEDULE PREDICTOR
// ─────────────────────────────────────────────
function nextWateringEvents(moisture, ra, threshold, rainForecast) {
  const events = [];
  let m = moisture;
  let t = 0;
  const rainHours = [3,4]; // hours when rain is predicted
  while (events.length < 3 && t < 96) {
    t += 0.5;
    m = clamp(m - ra * 0.5, 0, 100);
    const hasRain = rainHours.some(rh => Math.abs(t - rh) < 0.5);
    if (m <= threshold) {
      if (hasRain && rainForecast[3]?.r > 55) {
        m = clamp(m + 18, 0, 100);
        events.push({h:t, type:"SKIP", reason:"Rain covers this cycle", rain:true});
      } else {
        m = clamp(m + 35, 0, 100);
        events.push({h:t, type:"WATER", reason:"Threshold reached", rain:false});
      }
    }
  }
  return events;
}

// ─────────────────────────────────────────────
// SPARKLINE
// ─────────────────────────────────────────────
function Sparkline({data, color, width=80, height=28}) {
  if (!data?.length) return null;
  const min = Math.min(...data), max = Math.max(...data);
  const range = max - min || 1;
  const pts = data.map((v,i)=>`${(i/(data.length-1))*width},${height-((v-min)/range)*height}`).join(" ");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{display:"block"}}>
      <polyline points={pts} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round"/>
    </svg>
  );
}

// ─────────────────────────────────────────────
// MAIN DASHBOARD
// ─────────────────────────────────────────────
export default function PlantSense() {
  const [s, D]  = useReducer(reducer, INIT);
  const T       = s.isDark ? DARK : LIGHT;
  const p       = s.plants[s.active];
  const sp      = SPECIES[p.species];

  // Derived values (memoized)
  const vpd     = useMemo(()=>calcVPD(p.temp, p.humidity),[p.temp,p.humidity]);
  const ra      = useMemo(()=>+clamp(1.1-p.moisture*.008+(p.temp-20)*.05,0.2,3.0).toFixed(2),[p.moisture,p.temp]);
  const eta     = useMemo(()=>+Math.max(0,(p.moisture-sp.threshold)/ra).toFixed(1),[p.moisture,sp.threshold,ra]);
  const vpdZ    = useMemo(()=>vpd<.8?"safe":vpd<sp.vpdMax?"stress":"critical",[vpd,sp.vpdMax]);
  const status  = useMemo(()=>p.moisture<sp.threshold?"red":p.moisture<sp.threshold+16?"yellow":"green",[p.moisture,sp.threshold]);
  const health  = useMemo(()=>healthScore(p.moisture,vpd,ra,sp.threshold,sp.vpdMax),[p.moisture,vpd,ra,sp.threshold,sp.vpdMax]);
  const mlNeed  = useMemo(()=>Math.round(sp.ml*(1-p.moisture/100)*2),[sp.ml,p.moisture]);
  const wkData  = useMemo(()=>DAYS.map((day,i)=>({day,ra:i<6?WEEKLY_RA[i]:ra})),[ra]);
  const simDec  = useMemo(()=>decide(s.simM,s.simR,ra,sp.threshold),[s.simM,s.simR,ra,sp.threshold]);
  const schedule= useMemo(()=>nextWateringEvents(p.moisture,ra,sp.threshold,RAIN_DATA),[p.moisture,ra,sp.threshold]);
  const isCrit  = status==="red" && !p.alertOff;
  const tips    = CARE_TIPS[p.species] || [];

  // Yesterday deltas (simulated)
  const deltas = useMemo(()=>({
    moisture: +(p.moisture-(p.moisture+Math.random()*10-5)).toFixed(1),
    vpd:      +(vpd-(vpd+Math.random()*.3-.15)).toFixed(2),
    ra:       +(ra-(ra+Math.random()*.2-.1)).toFixed(2),
    health:   Math.round(health-(health+Math.random()*8-4)),
  }),[s.active]);

  const SC = {
    green:  {c:T.green,  bg:T.greenBg,  label:"All Good",               icon:"●"},
    yellow: {c:T.yellow, bg:T.yellowBg, label:"Thirsty — Awaiting Rain", icon:"◑"},
    red:    {c:T.red,    bg:T.redBg,    label:"Needs Water Now",          icon:"○"},
  };
  const VC = {safe:{c:T.green,l:"Safe"},stress:{c:T.yellow,l:"Stress"},critical:{c:T.red,l:"Critical"}};
  const sc = SC[status], vc = VC[vpdZ];
  const simC = simDec.col==="green"?T.green:simDec.col==="blue"?T.blue:simDec.col==="yellow"?T.yellow:T.textMid;

  // Memoized tooltip
  const TT = useCallback(({active,payload,label})=>{
    if(!active||!payload?.length) return null;
    return (
      <div style={{background:T.bgCard,border:`1px solid ${T.border}`,borderRadius:8,padding:"8px 12px",fontSize:11,color:T.textMid}}>
        <div style={{color:T.text,marginBottom:3,fontWeight:600}}>{label}</div>
        {payload.map((p,i)=><div key={i} style={{color:p.fill||p.stroke||T.text}}>{p.name}: <b>{f1(p.value)}</b></div>)}
      </div>
    );
  },[T]);

  // Timers
  useEffect(()=>{
    const id = setInterval(()=>D({t:"TICK"}),2500);
    return()=>clearInterval(id);
  },[]);
  useEffect(()=>{
    const id = setInterval(()=>D({t:"CONN",esp:Math.random()>.05,fb:Math.random()>.08,api:Math.random()>.06}),7000);
    return()=>clearInterval(id);
  },[]);

  // CSV export
  const exportCSV = useCallback(()=>{
    const rows = [["Time","Moisture %","Temp °C","Humidity %"],...p.history.map(h=>[h.t,h.v,p.temp,p.humidity])];
    const csv  = rows.map(r=>r.join(",")).join("\n");
    const url  = URL.createObjectURL(new Blob([csv],{type:"text/csv"}));
    const a    = document.createElement("a"); a.href=url; a.download="plantsense_data.csv"; a.click();
    D({t:"TOAST_RM",id:-1});
    setTimeout(()=>D({t:"EXPORT"}),100);
  },[p.history,p.temp,p.humidity]);

  // Style shortcuts
  const card  = (ch,sx={},red=false)=>(
    <div style={{background:red?T.redBg:T.bgCard,border:`1px solid ${red?T.borderA:T.border}`,borderRadius:12,padding:16,...sx}}>
      {ch}
    </div>
  );
  const lbl   = (tx,sx={})=>(
    <div style={{fontSize:9,letterSpacing:"0.22em",textTransform:"uppercase",color:T.textDim,marginBottom:5,fontFamily:"monospace",...sx}}>{tx}</div>
  );
  const bigN  = (v,u,col=T.text,sz=32)=>(
    <div style={{fontFamily:"sans-serif",fontWeight:700,fontSize:sz,lineHeight:1,color:col,transition:"color .4s"}}>
      {v}<span style={{fontSize:sz*.4,color:T.textDim,marginLeft:2}}>{u}</span>
    </div>
  );
  const pill  = (tx,c,bg,sx={})=>(
    <span style={{display:"inline-flex",alignItems:"center",gap:4,padding:"3px 9px",borderRadius:20,fontSize:11,fontWeight:600,letterSpacing:"0.06em",background:bg,color:c,border:`1px solid ${c}44`,transition:"all .2s",...sx}}>{tx}</span>
  );
  const hbtn  = (ch,onClick,sx={})=>(
    <button onClick={onClick} style={{background:"transparent",border:`1px solid ${T.border}`,borderRadius:8,cursor:"pointer",fontFamily:"monospace",color:T.textMid,transition:"all .2s",display:"flex",alignItems:"center",justifyContent:"center",...sx}}
      onMouseEnter={e=>{e.currentTarget.style.borderColor=T.red;e.currentTarget.style.color=T.red;}}
      onMouseLeave={e=>{e.currentTarget.style.borderColor=T.border;e.currentTarget.style.color=T.textMid;}}>
      {ch}
    </button>
  );
  const delta = (v,unit="") => {
    const pos = v > 0;
    return <span style={{fontSize:10,color:pos?T.green:T.red,marginLeft:6}}>{pos?"+":""}{f1(v)}{unit}</span>;
  };
  const sep = <div style={{height:1,background:T.border,margin:"9px 0"}}/>;

  const weatherIcon = RAIN_DATA[3].r > 70 ? "⛈" : RAIN_DATA[3].r > 40 ? "🌦" : RAIN_DATA[0].r > 20 ? "⛅" : "☀";
  const tempOk = p.temp >= sp.tempRange[0] && p.temp <= sp.tempRange[1];

  return (
    <div style={{fontFamily:"'DM Mono','Courier New',monospace",background:T.bg,color:T.text,minHeight:"100vh",transition:"background .3s,color .3s"}}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@300;400;500&display=swap');
        *{box-sizing:border-box;margin:0;padding:0}
        input[type=range]{accent-color:${T.red};cursor:pointer;width:100%}
        ::-webkit-scrollbar{width:3px;height:3px}::-webkit-scrollbar-thumb{background:${T.red};border-radius:2px}
        @keyframes blink{0%,100%{opacity:1}50%{opacity:.2}}
        @keyframes sDown{from{opacity:0;transform:translateY(-14px)}to{opacity:1;transform:none}}
        @keyframes fIn{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
        @keyframes toastIn{from{opacity:0;transform:translateX(16px)}to{opacity:1;transform:none}}
        @keyframes spin{to{transform:rotate(360deg)}}
        .fade{animation:fIn .3s ease forwards}
        .lr{display:flex;gap:10px;padding:8px 4px;border-bottom:1px solid ${T.border};font-size:11px;align-items:flex-start;border-radius:5px;transition:background .15s}
        .lr:hover{background:${T.bgCard2}}
        .lr:last-child{border-bottom:none}
        .mb{transition:opacity .2s,transform .15s;cursor:default}
        .mb:hover{opacity:1!important;transform:scaleY(1.1)!important}
        select{background:${T.bgCard};color:${T.text};border:1px solid ${T.border};border-radius:8px;padding:5px 9px;font-size:11px;font-family:monospace;outline:none;cursor:pointer;width:100%;transition:border-color .2s}
        select:hover,select:focus{border-color:${T.red}}
        .ptab{padding:7px 14px;border-radius:8px;font-size:11px;font-family:monospace;cursor:pointer;border:1px solid transparent;transition:all .2s;white-space:nowrap}
        .ptab:hover{border-color:${T.red}!important;color:${T.red}!important}
      `}</style>

      {/* ── CRITICAL ALERT ─────────────────────────────── */}
      {isCrit&&(
        <div style={{background:T.red,color:"#fff",padding:"9px 24px",fontSize:12,fontWeight:600,display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,animation:"sDown .3s ease"}}>
          <span style={{animation:"blink 1s infinite",flexShrink:0}}>⚠ CRITICAL</span>
          <span style={{flex:1}}>{p.name}: moisture {f1(p.moisture)}% — below {sp.threshold}% threshold</span>
          <button onClick={()=>D({t:"MODAL",v:true})} style={{background:"rgba(255,255,255,.2)",border:"1px solid rgba(255,255,255,.5)",color:"#fff",padding:"3px 12px",borderRadius:6,cursor:"pointer",fontSize:11}}>Water Now</button>
          <button onClick={()=>D({t:"ALERT"})} style={{background:"none",border:"none",color:"rgba(255,255,255,.6)",fontSize:18,cursor:"pointer",flexShrink:0}}>✕</button>
        </div>
      )}

      {/* ── WATER MODAL ────────────────────────────────── */}
      {s.showModal&&(
        <div style={{background:"rgba(0,0,0,.85)",display:"flex",alignItems:"center",justifyContent:"center",padding:"80px 24px"}}>
          <div style={{background:T.bgCard,border:`2px solid ${T.red}`,borderRadius:16,padding:28,maxWidth:340,width:"100%",textAlign:"center",animation:"fIn .25s ease"}}>
            <div style={{fontSize:38,marginBottom:10}}>💧</div>
            <div style={{fontSize:16,fontWeight:700,marginBottom:8}}>Manual Override</div>
            <div style={{fontSize:12,color:T.textMid,marginBottom:18,lineHeight:1.8}}>
              <b style={{color:T.text}}>{p.name}</b> · moisture {f1(p.moisture)}%<br/>
              Estimated volume: <b style={{color:T.blue}}>{mlNeed}ml</b><br/>
              <span style={{fontSize:11,color:T.textDim}}>This bypasses the decision engine and will be logged.</span>
            </div>
            <div style={{display:"flex",gap:10}}>
              <button onClick={()=>D({t:"MODAL",v:false})} style={{flex:1,padding:10,background:"transparent",border:`1px solid ${T.border}`,borderRadius:8,color:T.textMid,fontSize:12,cursor:"pointer"}}>Cancel</button>
              <button onClick={()=>D({t:"WATER"})} style={{flex:1,padding:10,background:T.green,border:"none",borderRadius:8,color:"#fff",fontSize:12,fontWeight:700,cursor:"pointer"}}>Confirm 💧</button>
            </div>
          </div>
        </div>
      )}

      {/* ── EXPORT MODAL ───────────────────────────────── */}
      {s.showExport&&(
        <div style={{background:"rgba(0,0,0,.8)",display:"flex",alignItems:"center",justifyContent:"center",padding:"80px 24px"}}>
          <div style={{background:T.bgCard,border:`1px solid ${T.border}`,borderRadius:16,padding:24,maxWidth:320,width:"100%",animation:"fIn .25s ease"}}>
            {lbl("Export Data")}
            <div style={{fontSize:12,color:T.textMid,marginBottom:18,lineHeight:1.8}}>
              {p.history.length} readings · {p.name}<br/>
              Includes: timestamp, moisture, temp, humidity
            </div>
            <div style={{display:"flex",gap:10}}>
              <button onClick={()=>D({t:"EXPORT"})} style={{flex:1,padding:9,background:"transparent",border:`1px solid ${T.border}`,borderRadius:8,color:T.textMid,fontSize:11,cursor:"pointer"}}>Cancel</button>
              <button onClick={exportCSV} style={{flex:1,padding:9,background:T.blue,border:"none",borderRadius:8,color:"#fff",fontSize:11,fontWeight:600,cursor:"pointer"}}>Download CSV</button>
            </div>
          </div>
        </div>
      )}

      {/* ── TOASTS ─────────────────────────────────────── */}
      <Toasts toasts={s.toasts} D={D} T={T}/>

      {/* ── HEADER ─────────────────────────────────────── */}
      <div style={{background:s.isDark?"#0A0404":"#FFFFFF",borderBottom:`1px solid ${s.isDark?T.borderA:T.border}`,padding:"12px 24px",display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
        <div style={{display:"flex",alignItems:"center",gap:12}}>
          <div style={{width:36,height:36,background:T.red,borderRadius:9,display:"flex",alignItems:"center",justifyContent:"center",fontSize:18,flexShrink:0}}>🌿</div>
          <div>
            <div style={{fontSize:17,fontWeight:700,letterSpacing:"0.06em",fontFamily:"sans-serif"}}>Plant<span style={{color:T.red}}>Sense</span></div>
            <div style={{fontSize:9,color:T.textDim,letterSpacing:"0.22em"}}>LIVE MONITOR · {sp.name.toUpperCase()} · CODE APEX 2.0</div>
          </div>
        </div>

        <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
          <div style={{display:"flex",alignItems:"center",gap:7,fontSize:11}}>
            <div style={{width:8,height:8,borderRadius:"50%",background:T.green,animation:"blink 2s infinite"}}/>
            <span style={{color:T.green}}>LIVE</span>
            <span style={{color:T.textDim}}>· {p.ticker.length} reads</span>
          </div>
          {pill(<><span style={{animation:status==="red"?"blink 1s infinite":"none"}}>{sc.icon}</span> {sc.label}</>,sc.c,sc.bg)}
          {/* weather */}
          <span style={{fontSize:18}} title={`Rain forecast: ${RAIN_DATA[3].r}%`}>{weatherIcon}</span>
          {/* buttons row */}
          {[
            [s.isDark?"☀":"🌙","DARK","Theme",{width:32,height:32}],
            [s.present?"⊟":"⊞","PRESENT","Presentation",{width:32,height:32}],
            [s.soundOn?"🔊":"🔇","SOUND","Sound alerts",{width:32,height:32}],
          ].map(([ic,type,title,sx])=>(
            hbtn(<span style={{fontSize:14}}>{ic}</span>,()=>D({t:type}),{...sx,title})
          ))}
          {hbtn(<span style={{fontSize:11,padding:"0 8px"}}>⬇ CSV</span>,()=>D({t:"EXPORT"}),{height:32})}
          {hbtn(<span style={{fontSize:11,padding:"0 10px"}}>💧 Water Now</span>,()=>D({t:"MODAL",v:true}),{height:32,borderColor:T.green,color:T.green})}
        </div>
      </div>

      {/* ── PLANT TABS ─────────────────────────────────── */}
      <div style={{background:T.bgCard3,borderBottom:`1px solid ${T.border}`,padding:"0 24px",display:"flex",alignItems:"center",gap:8,overflowX:"auto"}}>
        {s.plants.map((pl,i)=>{
          const pSp = SPECIES[pl.species];
          const pSt = pl.moisture<pSp.threshold?"red":pl.moisture<pSp.threshold+16?"yellow":"green";
          const isA = i===s.active;
          return (
            <button key={pl.id} onClick={()=>D({t:"ACTIVE",v:i})} className="ptab"
              style={{background:isA?T.bgCard:"transparent",borderColor:isA?T.red:"transparent",
                color:isA?T.text:T.textMid,position:"relative"}}>
              <span style={{marginRight:5}}>{pSp.icon}</span>{pl.name}
              <span style={{display:"inline-block",width:6,height:6,borderRadius:"50%",
                background:pSt==="green"?T.green:pSt==="yellow"?T.yellow:T.red,
                marginLeft:6,verticalAlign:"middle"}}/>
              {isA&&s.plants.length>1&&(
                <span onClick={e=>{e.stopPropagation();D({t:"REMOVEPLANT"});}} style={{marginLeft:8,color:T.textDim,fontSize:13,lineHeight:1,cursor:"pointer"}}
                  onMouseEnter={e=>e.target.style.color=T.red}
                  onMouseLeave={e=>e.target.style.color=T.textDim}>✕</span>
              )}
            </button>
          );
        })}
        {s.plants.length<4&&(
          <button className="ptab" style={{color:T.textDim,borderColor:T.border}}
            onClick={()=>{const keys=Object.keys(SPECIES);D({t:"ADDPLANT",v:keys[Math.floor(Math.random()*keys.length)]});}}>
            + Add Plant
          </button>
        )}
      </div>

      {/* ── MAIN GRID ──────────────────────────────────── */}
      <div style={{padding:"16px 24px",display:"flex",flexDirection:"column",gap:14}}>

        {/* ROW 1 — Metric cards (5 across) */}
        <div style={{display:"grid",gridTemplateColumns:"repeat(5,minmax(0,1fr))",gap:12}}>

          {/* Moisture gauge */}
          {card(<>
            {lbl("Soil Moisture")}
            <CircularGauge value={p.moisture} color={sc.c} threshold={sp.threshold} T={T}/>
            <div style={{textAlign:"center",marginTop:5,fontSize:10,color:T.textDim}}>
              dry in <span style={{color:eta<2?T.red:T.green,fontWeight:600}}>{eta}h</span>
              {delta(deltas.moisture,"%")}
            </div>
          </>,{display:"flex",flexDirection:"column",alignItems:"center",padding:"12px 8px"},true)}

          {/* Health + Environment */}
          {card(<>
            {lbl("Plant Health")}
            <div style={{display:"flex",alignItems:"center",gap:12}}>
              <HealthRing score={health} T={T}/>
              <div>
                <div style={{fontSize:10,color:health>70?T.green:health>40?T.yellow:T.red,fontWeight:600,letterSpacing:"0.1em"}}>
                  {health>70?"HEALTHY":health>40?"FAIR":"POOR"}
                </div>
                <div style={{fontSize:9,color:T.textDim,marginTop:3,lineHeight:1.7}}>
                  Moisture: {f1(p.moisture)}%<br/>
                  VPD: {f1(vpd)} kPa<br/>
                  Rₐ: {f1(ra)}%/hr
                </div>
              </div>
            </div>
            {delta(deltas.health," pts")}
          </>)}

          {/* Temp + Humidity */}
          {card(<>
            {lbl("Environment")}
            <div style={{display:"flex",alignItems:"baseline",gap:8}}>
              {bigN(f1(p.temp),"°C",tempOk?T.text:T.yellow,28)}
              <span style={{fontSize:9,color:tempOk?T.green:T.yellow}}>{tempOk?"✓ ideal":"⚠ range"}</span>
            </div>
            <div style={{fontSize:9,color:T.textDim,marginBottom:5}}>Optimal: {sp.tempRange[0]}–{sp.tempRange[1]}°C</div>
            {bigN(f1(p.humidity),"%",T.blue,26)}
            <div style={{height:3,background:T.bgCard2,borderRadius:2,marginTop:6}}>
              <div style={{width:`${p.humidity}%`,height:"100%",background:T.blue,borderRadius:2,transition:"width .5s"}}/>
            </div>
          </>)}

          {/* VPD */}
          {card(<>
            {lbl("VPD Stress Meter")}
            {bigN(f1(vpd),"kPa",vc.c,28)}
            <div style={{display:"flex",gap:3,margin:"7px 0"}}>
              {["safe","stress","critical"].map(z=>(
                <div key={z} style={{flex:1,height:4,borderRadius:3,transition:"opacity .4s",
                  background:z==="safe"?T.green:z==="stress"?T.yellow:T.red,opacity:vpdZ===z?1:.15}}/>
              ))}
            </div>
            <div style={{fontSize:9,color:vc.c,letterSpacing:"0.1em",textTransform:"uppercase"}}>{vc.l} zone</div>
            <div style={{fontSize:9,color:T.textDim,marginTop:5}}>
              leaf loss: <span style={{color:vc.c}}>{f1(vpd*1.9)}×</span> soil rate
            </div>
            {delta(deltas.vpd," kPa")}
          </>)}

          {/* Connectivity */}
          {card(<>
            {lbl("System Status")}
            {[
              [s.connESP,"ESP32 DevKit V1","Hardware"],
              [s.connFB, "Firebase RT DB", "Cloud"],
              [s.connAPI,"OpenWeatherMap", "API"],
            ].map(([ok,label,tag])=>(
              <div key={label} style={{display:"flex",alignItems:"center",gap:7,padding:"5px 0",borderBottom:`1px solid ${T.border}`}}>
                <div style={{width:7,height:7,borderRadius:"50%",flexShrink:0,background:ok?T.green:T.red,
                  boxShadow:ok?`0 0 4px ${T.green}88`:`0 0 4px ${T.red}88`}}/>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:10,color:T.text}}>{label}</div>
                  <div style={{fontSize:9,color:T.textDim}}>{tag}</div>
                </div>
                <span style={{fontSize:9,color:ok?T.green:T.red,letterSpacing:"0.1em"}}>{ok?"OK":"ERR"}</span>
              </div>
            ))}
            <div style={{marginTop:8,padding:"5px 9px",borderRadius:6,fontSize:9,
              background:(!s.connFB)?T.yellowBg:T.greenBg,
              border:`1px solid ${(!s.connFB)?T.yellow:T.green}33`,
              color:(!s.connFB)?T.yellow:T.green}}>
              {!s.connFB?"⚠ Edge-Only Mode active":"● Full cloud sync · all systems nominal"}
            </div>
            {s.connRetry>0&&<div style={{fontSize:9,color:T.textDim,marginTop:4}}>Reconnect attempts: {s.connRetry}</div>}
          </>)}
        </div>

        {/* ROW 2 — Charts */}
        <div style={{display:"grid",gridTemplateColumns:"3fr 2fr",gap:12}}>

          {/* Thirst slope */}
          {card(<>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:10}}>
              <div>
                {lbl("Thirst Slope — 24h Moisture Trend",{marginBottom:2})}
                <div style={{fontSize:10,color:T.textMid}}>
                  Rₐ <span style={{color:T.red}}>{f1(ra)}%/hr</span>
                  <span style={{color:T.textDim,margin:"0 5px"}}>·</span>
                  threshold <span style={{color:T.textMid}}>{sp.threshold}%</span>
                  <span style={{color:T.textDim,margin:"0 5px"}}>·</span>
                  dry in <span style={{color:eta<2?T.red:T.green}}>{eta}h</span>
                  {delta(deltas.ra,"%/hr")}
                </div>
              </div>
              {pill("Live",T.red,T.redBg)}
            </div>
            <ResponsiveContainer width="100%" height={160}>
              <AreaChart data={p.history} margin={{top:4,right:4,left:-28,bottom:0}}>
                <defs>
                  <linearGradient id="ag" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%"   stopColor={T.green}  stopOpacity={.3}/>
                    <stop offset="70%"  stopColor={T.yellow} stopOpacity={.1}/>
                    <stop offset="100%" stopColor={T.red}    stopOpacity={0}/>
                  </linearGradient>
                  <linearGradient id="lg" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%"   stopColor={T.green}/>
                    <stop offset="60%"  stopColor={T.yellow}/>
                    <stop offset="100%" stopColor={T.red}/>
                  </linearGradient>
                </defs>
                <XAxis dataKey="t" tick={{fill:T.textDim,fontSize:9}} interval={5} axisLine={false} tickLine={false}/>
                <YAxis tick={{fill:T.textDim,fontSize:9}} domain={[0,100]} axisLine={false} tickLine={false}/>
                <Tooltip content={TT}/>
                <ReferenceLine y={sp.threshold} stroke={T.red} strokeDasharray="4 4" strokeWidth={1}/>
                <Area dataKey="v" name="Moisture %" stroke="url(#lg)" strokeWidth={2} fill="url(#ag)" dot={false}/>
              </AreaChart>
            </ResponsiveContainer>
          </>)}

          {/* Rain intelligence */}
          {card(<>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:8}}>
              {lbl("Rain Intelligence — 6h",{marginBottom:0})}
              <span style={{fontSize:24}}>{weatherIcon}</span>
            </div>
            <div style={{fontSize:11,color:RAIN_DATA[3].r>50?T.blue:T.yellow,marginBottom:10,lineHeight:1.5}}>
              {RAIN_DATA[3].r>50?`☔ ${RAIN_DATA[3].r}% rain at +3h — pump on standby`:"⚠ No significant rain — monitoring"}
            </div>
            <ResponsiveContainer width="100%" height={130}>
              <BarChart data={RAIN_DATA} margin={{top:0,right:4,left:-28,bottom:0}}>
                <XAxis dataKey="l" tick={{fill:T.textDim,fontSize:9}} axisLine={false} tickLine={false}/>
                <YAxis tick={{fill:T.textDim,fontSize:9}} domain={[0,100]} axisLine={false} tickLine={false}/>
                <Tooltip content={TT}/>
                <Bar dataKey="r" name="Rain %" radius={[3,3,0,0]}>
                  {RAIN_DATA.map((d,i)=><Cell key={i} fill={d.r>50?T.blue:d.r>25?`${T.blue}66`:"#1C2E3A"}/>)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <div style={{marginTop:8,padding:"5px 9px",background:T.blueBg,border:`1px solid ${T.blue}33`,borderRadius:6,fontSize:9,color:T.textMid}}>
              Rain arrives <b style={{color:T.blue}}>before</b> threshold — skip confirmed for +3h window
            </div>
          </>)}
        </div>

        {/* ROW 3 — Watering Schedule + Decision Log + Simulation */}
        <div style={{display:"grid",gridTemplateColumns:"1fr 2fr 1fr",gap:12}}>

          {/* Watering Schedule Predictor */}
          {card(<>
            {lbl("Next Watering Events")}
            <div style={{fontSize:10,color:T.textMid,marginBottom:10}}>Predicted schedule based on current Rₐ</div>
            {schedule.map((ev,i)=>(
              <div key={i} style={{padding:"8px 0",borderBottom:`1px solid ${T.border}`,display:"flex",gap:10,alignItems:"flex-start"}}>
                <div style={{minWidth:32,textAlign:"right"}}>
                  <div style={{fontSize:14,fontFamily:"sans-serif",fontWeight:700,color:ev.type==="WATER"?T.green:T.blue}}>{Math.floor(ev.h)}</div>
                  <div style={{fontSize:8,color:T.textDim}}>hr</div>
                </div>
                <div>
                  {pill(ev.type==="WATER"?"💧 WATER":"⏸ SKIP",ev.type==="WATER"?T.green:T.blue,ev.type==="WATER"?T.greenBg:T.blueBg,{fontSize:10})}
                  <div style={{fontSize:9,color:T.textDim,marginTop:4}}>{ev.reason}</div>
                </div>
              </div>
            ))}
            {schedule.length===0&&<div style={{fontSize:11,color:T.textDim}}>No watering needed in 48h window</div>}
          </>)}

          {/* Decision Log */}
          {card(<>
            {lbl("Water vs. Wait — Decision Engine Log")}
            {p.log.slice(0,5).map((d,i)=>(
              <div key={i} className="lr">
                <span style={{color:T.textDim,minWidth:36,fontSize:9,paddingTop:1,flexShrink:0}}>{d.time}</span>
                <div style={{flex:1}}>
                  <div style={{display:"flex",alignItems:"center",gap:7,marginBottom:3}}>
                    {pill(d.act==="WATER"?"💧 WATER":d.act==="MANUAL"?"⚡ MANUAL":"⏸ SKIP",
                      d.act==="WATER"?T.green:d.act==="MANUAL"?T.yellow:T.blue,
                      d.act==="WATER"?T.greenBg:d.act==="MANUAL"?T.yellowBg:T.blueBg,{fontSize:10})}
                    <span style={{color:T.text,fontSize:11}}>{d.why}</span>
                  </div>
                  <div style={{fontSize:9,color:T.textDim}}>Soil {d.m}% · Rain {d.rain}% · Rₐ {d.ra}%/hr</div>
                </div>
              </div>
            ))}
          </>)}

          {/* Simulation */}
          {card(<>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
              {lbl("⚡ Prove It",{margin:0})}
              <button onClick={()=>D({t:"SIM"})} style={{background:s.simOn?T.red:"transparent",border:`1px solid ${T.red}`,color:s.simOn?"#fff":T.red,borderRadius:6,padding:"2px 9px",fontSize:10,cursor:"pointer",letterSpacing:"0.08em",transition:"all .2s"}}>{s.simOn?"ON":"OFF"}</button>
            </div>
            {s.simOn?(
              <div className="fade">
                {[["Soil %",s.simM,"SIMM",10,90],["Rain %",s.simR,"SIMR",0,100]].map(([l,v,t,lo,hi])=>(
                  <div key={l} style={{marginBottom:10}}>
                    <div style={{display:"flex",justifyContent:"space-between",fontSize:10,color:T.textMid,marginBottom:3}}>
                      <span>{l}</span><span style={{color:T.text,fontWeight:600}}>{v}%</span>
                    </div>
                    <input type="range" min={lo} max={hi} value={v} step="1" onChange={e=>D({t,v:+e.target.value})}/>
                  </div>
                ))}
                <div style={{background:T.bg,border:`1px solid ${T.border}`,borderRadius:8,padding:"9px 11px"}}>
                  <div style={{fontSize:8,color:T.textDim,letterSpacing:"0.18em",marginBottom:4}}>DECISION OUTPUT</div>
                  <div style={{fontSize:14,fontWeight:700,color:simC}}>{simDec.act}</div>
                  <div style={{fontSize:10,color:T.textMid,marginTop:3,lineHeight:1.5}}>{simDec.reason}</div>
                </div>
                {sep}
                <div style={{fontSize:9,color:T.textDim}}>
                  Health at these values: <span style={{color:simDec.col==="green"?T.green:simDec.col==="yellow"?T.yellow:T.red,fontWeight:600}}>{healthScore(s.simM,calcVPD(p.temp,p.humidity),ra,sp.threshold,sp.vpdMax)}</span>
                </div>
              </div>
            ):(
              <div style={{fontSize:11,color:T.textDim,lineHeight:1.8}}>
                Toggle to test scenarios.<br/>
                Drag moisture + rain,<br/>see decision live.
              </div>
            )}
          </>,{},true)}
        </div>

        {/* ROW 4 — Species + Weekly + Estimator + Mood + AutoCal */}
        <div style={{display:"grid",gridTemplateColumns:"repeat(5,minmax(0,1fr))",gap:12}}>

          {/* Species selector */}
          {card(<>
            {lbl("Plant Profile")}
            <div style={{fontSize:30,textAlign:"center",margin:"6px 0"}}>{sp.icon}</div>
            <select value={p.species} onChange={e=>D({t:"SPECIES",v:e.target.value})} style={{marginBottom:8}}>
              {Object.entries(SPECIES).map(([k,v])=><option key={k} value={k}>{v.icon} {v.name}</option>)}
            </select>
            <div style={{fontSize:10,color:T.textDim,marginBottom:6,lineHeight:1.5}}>{sp.desc}</div>
            {sep}
            {[["Moisture thr",`${sp.threshold}%`,T.red],["VPD max",`${sp.vpdMax} kPa`,vc.c],["Volume",`${sp.ml}ml`,T.blue],["Temp",`${sp.tempRange[0]}–${sp.tempRange[1]}°C`,tempOk?T.green:T.yellow]].map(([l,v,c])=>(
              <div key={l} style={{display:"flex",justifyContent:"space-between",fontSize:9,padding:"4px 0",borderBottom:`1px solid ${T.border}`}}>
                <span style={{color:T.textMid}}>{l}</span>
                <span style={{color:c,fontWeight:600}}>{v}</span>
              </div>
            ))}
          </>)}

          {/* Weekly Rₐ */}
          {card(<>
            {lbl("Weekly Drying Rate Rₐ")}
            <div style={{fontSize:10,color:T.textMid,marginBottom:7}}>avg/day — pattern detection</div>
            <ResponsiveContainer width="100%" height={120}>
              <BarChart data={wkData} margin={{top:4,right:4,left:-28,bottom:0}}>
                <XAxis dataKey="day" tick={{fill:T.textDim,fontSize:9}} axisLine={false} tickLine={false}/>
                <YAxis tick={{fill:T.textDim,fontSize:9}} domain={[0,2.5]} axisLine={false} tickLine={false}/>
                <Tooltip content={TT}/>
                <Bar dataKey="ra" name="Rₐ %/hr" radius={[3,3,0,0]}>
                  {wkData.map((d,i)=><Cell key={i} fill={d.ra>1.3?T.red:d.ra>.9?T.yellow:T.green}/>)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <div style={{fontSize:9,color:T.textDim,marginTop:5}}>
              Peak: <span style={{color:T.red}}>{Math.max(...wkData.map(d=>d.ra)).toFixed(1)}%/hr</span> ·
              Avg: <span style={{color:T.yellow}}>{(wkData.reduce((a,d)=>a+d.ra,0)/wkData.length).toFixed(1)}%/hr</span>
            </div>
          </>)}

          {/* Volume estimator */}
          {card(<>
            {lbl("Water Volume Estimate")}
            <div style={{textAlign:"center",margin:"8px 0"}}>
              <div style={{fontFamily:"sans-serif",fontWeight:700,fontSize:34,color:T.blue,lineHeight:1}}>{mlNeed}<span style={{fontSize:13,color:T.textDim}}> ml</span></div>
              <div style={{fontSize:10,color:T.textMid,marginTop:4}}>to reach optimal level</div>
            </div>
            <div style={{height:4,background:T.bgCard2,borderRadius:3,margin:"6px 0"}}>
              <div style={{width:`${100-p.moisture}%`,height:"100%",background:T.blue,borderRadius:3,transition:"width .5s"}}/>
            </div>
            <div style={{display:"flex",justifyContent:"space-between",fontSize:9,color:T.textDim}}>
              <span>Current: {f1(p.moisture)}%</span>
              <span>Target: {Math.min(88,sp.threshold+42)}%</span>
            </div>
            {sep}
            <div style={{fontSize:9,color:T.textDim,lineHeight:1.8}}>
              {sp.name} · {sp.ml}ml base<br/>
              Pot deficit factor: {(1-p.moisture/100).toFixed(2)}<br/>
              <span style={{color:T.blue}}>~{mlNeed}ml estimated</span>
            </div>
          </>)}

          {/* Mood timeline */}
          {card(<>
            {lbl("NeoPixel Mood — 24h")}
            <div style={{display:"flex",gap:2.5,marginTop:6}}>
              {MOOD24.map((m,i)=>(
                <div key={i} className="mb" title={m==="g"?"Good":m==="y"?"Thirsty":"Alert"}
                  style={{flex:1,height:22,borderRadius:3,opacity:.8,
                    background:m==="g"?T.green:m==="y"?T.yellow:T.red}}/>
              ))}
            </div>
            <div style={{display:"flex",justifyContent:"space-between",fontSize:8,color:T.textDim,marginTop:4}}>
              <span>24h ago</span><span>now</span>
            </div>
            {sep}
            {[["g",T.green,"Good"],["y",T.yellow,"Thirsty"],["r",T.red,"Alert"]].map(([k,c,l])=>(
              <div key={k} style={{display:"flex",alignItems:"center",gap:6,marginBottom:4}}>
                <div style={{width:7,height:7,borderRadius:2,background:c,flexShrink:0}}/>
                <div style={{flex:1,height:3,background:T.bgCard2,borderRadius:2}}>
                  <div style={{width:`${(MOOD24.filter(x=>x===k).length/24)*100}%`,height:"100%",background:c,borderRadius:2}}/>
                </div>
                <span style={{fontSize:9,color:T.textMid,minWidth:24}}>{MOOD24.filter(x=>x===k).length}h</span>
              </div>
            ))}
          </>)}

          {/* Auto-calibration */}
          {card(<>
            {lbl("Auto-Calibration Log")}
            <div style={{fontSize:10,color:T.textMid,marginBottom:8}}>Self-learning threshold for {sp.name}</div>
            {AUTOCAL.map((e,i)=>(
              <div key={i} style={{padding:"6px 0",borderBottom:`1px solid ${T.border}`,fontSize:9,display:"flex",gap:7,alignItems:"flex-start"}}>
                <span style={{color:T.textDim,minWidth:36,flexShrink:0}}>{e.date}</span>
                <div>
                  <span style={{color:T.red}}>{e.o}%</span>
                  <span style={{color:T.textDim,margin:"0 4px"}}>→</span>
                  <span style={{color:T.green}}>{e.n}%</span>
                  <div style={{color:T.textDim,fontSize:8,marginTop:2}}>{e.why}</div>
                </div>
              </div>
            ))}
            <div style={{marginTop:8,padding:"5px 9px",background:T.greenBg,border:`1px solid ${T.green}33`,borderRadius:6,fontSize:9,color:T.textMid}}>
              Next auto-check in <span style={{color:T.green}}>~12h</span>
            </div>
          </>)}
        </div>

        {/* ROW 5 — Care tips + Live feed + Stats */}
        <div style={{display:"grid",gridTemplateColumns:"1fr 2fr 1fr",gap:12}}>

          {/* Care tips */}
          {card(<>
            {lbl(`${sp.icon} Care Tips — ${sp.name}`)}
            {tips.map((tip,i)=>(
              <div key={i} style={{display:"flex",gap:8,padding:"7px 0",borderBottom:`1px solid ${T.border}`,alignItems:"flex-start"}}>
                <div style={{width:5,height:5,borderRadius:"50%",background:T.red,marginTop:4,flexShrink:0}}/>
                <div style={{fontSize:11,color:T.textMid,lineHeight:1.5}}>{tip}</div>
              </div>
            ))}
            {sep}
            <div style={{fontSize:9,color:T.textDim}}>
              <Sparkline data={p.history.slice(-20).map(h=>h.v)} color={T.green} width={140} height={30}/>
              <div style={{marginTop:3}}>20-reading trend</div>
            </div>
          </>)}

          {/* Live sensor feed */}
          {card(<>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
              {lbl("Live Sensor Feed",{marginBottom:0})}
              <div style={{display:"flex",alignItems:"center",gap:6,fontSize:9,color:T.textMid}}>
                <div style={{width:6,height:6,borderRadius:"50%",background:T.green,animation:"blink 1.5s infinite"}}/>
                streaming at 2.5s intervals
              </div>
            </div>
            <div style={{height:120,overflowY:"auto",fontFamily:"'DM Mono',monospace",fontSize:10,lineHeight:2}}>
              {[...p.ticker].reverse().map((r,i)=>(
                <div key={i} style={{color:i===0?T.green:T.textMid,transition:"color .3s",whiteSpace:"nowrap"}}>
                  <span style={{color:T.textDim,marginRight:6}}>[{r.ts}]</span>
                  <span>soil=</span><span style={{color:r.m<sp.threshold?T.red:r.m<sp.threshold+16?T.yellow:T.green}}>{r.m}%</span>
                  <span style={{margin:"0 5px",color:T.textDim}}>·</span>
                  <span>temp=</span><span style={{color:T.text}}>{r.tp}°C</span>
                  <span style={{margin:"0 5px",color:T.textDim}}>·</span>
                  <span>hum=</span><span style={{color:T.blue}}>{r.h}%</span>
                </div>
              ))}
              {p.ticker.length===0&&<span style={{color:T.textDim,fontSize:10}}>Awaiting first read...</span>}
            </div>
          </>)}

          {/* Session stats */}
          {card(<>
            {lbl("Session Stats")}
            {[
              ["Skips (rain)",      p.skips,              T.blue  ],
              ["Manual overrides",  p.manualCount,        T.yellow],
              ["Reads this session",p.ticker.length,      T.green ],
              ["Est. water saved",  `${(p.skips*.2).toFixed(1)}L`, T.blue],
              ["Avg moisture 24h",  `${(p.history.reduce((a,h)=>a+h.v,0)/Math.max(p.history.length,1)).toFixed(1)}%`, T.text],
              ["Current health",    `${health}/100`,      health>70?T.green:health>40?T.yellow:T.red],
            ].map(([l,v,c])=>(
              <div key={l} style={{display:"flex",justifyContent:"space-between",padding:"5px 0",borderBottom:`1px solid ${T.border}`,fontSize:10}}>
                <span style={{color:T.textMid}}>{l}</span>
                <span style={{color:c,fontWeight:600}}>{v}</span>
              </div>
            ))}
          </>)}
        </div>

      </div>
    </div>
  );
}
