(function initPwaAssets(){
const svgIcon=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#0f172a"/><path d="M120 370 L210 150 L295 290 L392 135" fill="none" stroke="#f97316" stroke-width="38" stroke-linecap="round" stroke-linejoin="round"/><circle cx="120" cy="370" r="24" fill="#38bdf8"/><circle cx="392" cy="135" r="26" fill="#22c55e"/></svg>`;
const iconUrl="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svgIcon);
const touchEl=document.getElementById("appleTouchIcon");if(touchEl)touchEl.href=iconUrl;
const manifest={name:"ROUTE TACTICS V4.28",short_name:"ROUTE TACTICS",start_url:"./",display:"standalone",background_color:"#0f172a",theme_color:"#0f172a",icons:[{src:iconUrl,sizes:"512x512",type:"image/svg+xml"}]};
const manifestEl=document.getElementById("pwaManifest");if(manifestEl)manifestEl.href="data:application/manifest+json;charset=utf-8,"+encodeURIComponent(JSON.stringify(manifest));
})();
const STORAGE_KEY="route_tactics_v413";
const DEFAULT_SETTINGS={profileName:"JUN",fuelEfficiency:14.0,gasPrice:160,splitCount:1,homeAddress:"愛知県稲沢市",savedPlaces:["岩成台2-1-13","名古屋駅","mozoワンダーシティ","",""],savedIcs:["一宮IC","一宮西IC","小牧IC","土岐IC","春日井IC"],googleApiKey:"",tomtomApiKey:""};
let appSettings={...DEFAULT_SETTINGS},stops=[],macroConfigs=[{useHwy:true,entryIc:"",exitIc:""}],lastResult=null,currentDetailTab="mix",currentMapMode="mix";
let gMap=null,trafficLayer=null,isTrafficOn=true,mapPolylines=[],mapMarkers=[],mapsScriptLoaded=false;
function showToast(msg){const el=document.getElementById("toast");el.textContent=msg;el.classList.add("show");clearTimeout(el._timer);el._timer=setTimeout(()=>el.classList.remove("show"),2600);}
function toggleDrawer(id){document.getElementById(id).classList.toggle("open");}
function loadSettings(){
try{const raw=localStorage.getItem(STORAGE_KEY);if(raw)appSettings={...DEFAULT_SETTINGS,...JSON.parse(raw)};}catch(e){}
document.getElementById("profileNameDisplay").textContent=appSettings.profileName||"JUN";
document.getElementById("fuelEfficiency").value=appSettings.fuelEfficiency;
document.getElementById("gasPrice").value=appSettings.gasPrice;
document.getElementById("splitCount").value=appSettings.splitCount;
document.getElementById("homeAddress").value=appSettings.homeAddress||"";
document.getElementById("googleApiKey").value=appSettings.googleApiKey||"";
document.getElementById("tomtomApiKey").value=appSettings.tomtomApiKey||"";
const placesWrap=document.getElementById("savedPlacesInputs");placesWrap.innerHTML="";
for(let i=0;i<5;i++)placesWrap.innerHTML+=`<div class="field"><label>登録地 ${i+1}</label><input type="text" id="savedPlace_${i}" value="${escapeHtml((appSettings.savedPlaces&&appSettings.savedPlaces[i])||"")}" placeholder="例: よく行く店舗・職場など" /></div>`;
const icsWrap=document.getElementById("savedIcsInputs");icsWrap.innerHTML="";
for(let i=0;i<5;i++)icsWrap.innerHTML+=`<div class="field"><label>よく使うIC ${i+1}</label><input type="text" id="savedIc_${i}" value="${escapeHtml((appSettings.savedIcs&&appSettings.savedIcs[i])||"")}" placeholder="例: 一宮IC" /></div>`;
renderEndpointChips();renderAllRouteUi();
}
function saveSettings(){
appSettings.fuelEfficiency=parseFloat(document.getElementById("fuelEfficiency").value)||14.0;
appSettings.gasPrice=parseInt(document.getElementById("gasPrice").value,10)||160;
appSettings.splitCount=Math.max(1,parseInt(document.getElementById("splitCount").value,10)||1);
appSettings.homeAddress=document.getElementById("homeAddress").value.trim();
appSettings.googleApiKey=document.getElementById("googleApiKey").value.trim();
appSettings.tomtomApiKey=document.getElementById("tomtomApiKey").value.trim();
appSettings.savedPlaces=Array.from({length:5},(_,i)=>document.getElementById(`savedPlace_${i}`).value.trim());
appSettings.savedIcs=Array.from({length:5},(_,i)=>document.getElementById(`savedIc_${i}`).value.trim());
localStorage.setItem(STORAGE_KEY,JSON.stringify(appSettings));
renderEndpointChips();syncUiToState();renderAllRouteUi();
showToast("✅ スマホ内に設定を保存しました");
}
function switchProfile(){
const next=prompt("表示するドライバー名を入力してください:",appSettings.profileName||"JUN");
if(next!==null&&next.trim()!==""){appSettings.profileName=next.trim();document.getElementById("profileNameDisplay").textContent=appSettings.profileName;localStorage.setItem(STORAGE_KEY,JSON.stringify(appSettings));showToast(`👤 表示名を「${appSettings.profileName}」に変更しました`);}
}
function setNowDateTime(){
const now=new Date();
document.getElementById("travelDate").value=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`;
document.getElementById("travelTime").value=`${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}`;
onDateChanged();
}
function onDateChanged(){
const dateStr=document.getElementById("travelDate").value;if(!dateStr)return;
const[y,m,d]=dateStr.split("-").map(Number),dt=new Date(y,m-1,d),dow=dt.getDay();
let isHoliday=false,holidayName="";
if(window.holiday_jp&&typeof window.holiday_jp.isHoliday==="function"){isHoliday=window.holiday_jp.isHoliday(dt);if(isHoliday){const hols=window.holiday_jp.between(dt,dt);if(hols&&hols.length>0)holidayName=hols[0].name;}}
const isWeekendOrHol=dow===0||dow===6||isHoliday;
const badge=document.getElementById("dayTypeBadge"),chkHol=document.getElementById("chkHolidayDisc");
badge.className=isWeekendOrHol?"holiday-badge":"holiday-badge weekday";
badge.textContent=isWeekendOrHol?(isHoliday?`祝日: ${holidayName}（休日割引対象）`:"土日（休日割引対象）"):"平日（通常料金）";
chkHol.checked=isWeekendOrHol;
const isPeak=(m===4&&d>=29)||(m===5&&d<=5)||(m===8&&d>=10&&d<=16)||(m===12&&d>=28)||(m===1&&d<=4);
document.getElementById("peakSeasonAlert").classList.toggle("show",isPeak&&isWeekendOrHol);
}
function renderEndpointChips(){
let oHtml=`<button type="button" class="chip" onclick="fillCurrentLocation('originInput')">📍 現在地</button>`,dHtml="";
if(appSettings.homeAddress){oHtml+=`<button type="button" class="chip" onclick="setInputValue('originInput', '${escapeJs(appSettings.homeAddress)}')">🏠 自宅</button>`;dHtml+=`<button type="button" class="chip" onclick="setInputValue('destInput', '${escapeJs(appSettings.homeAddress)}')">🏠 自宅</button>`;}
(appSettings.savedPlaces||[]).forEach((p)=>{if(p){oHtml+=`<button type="button" class="chip" onclick="setInputValue('originInput', '${escapeJs(p)}')">${escapeHtml(p)}</button>`;dHtml+=`<button type="button" class="chip" onclick="setInputValue('destInput', '${escapeJs(p)}')">${escapeHtml(p)}</button>`;}});
document.getElementById("originChips").innerHTML=oHtml;document.getElementById("destChips").innerHTML=dHtml;
}
function setInputValue(id,val){const el=document.getElementById(id);if(el)el.value=val;renderMacroLegs();}
function fillCurrentLocation(targetId){
if(!navigator.geolocation){showToast("⚠️ お使いのブラウザは位置情報に対応していません");return;}
showToast("📡 現在地を取得中...");
navigator.geolocation.getCurrentPosition((pos)=>{setInputValue(targetId,`${pos.coords.latitude.toFixed(6)},${pos.coords.longitude.toFixed(6)}`);showToast("📍 現在地をセットしました");},()=>showToast("⚠️ 位置情報の取得が許可されませんでした"),{enableHighAccuracy:true,timeout:8000});
}
function addStop(){if(stops.length>=4)return;syncUiToState();stops.push({location:"",stayMin:0});macroConfigs.push({useHwy:true,entryIc:"",exitIc:""});renderAllRouteUi();}
function removeStop(idx){syncUiToState();stops.splice(idx,1);macroConfigs.splice(idx+1,1);if(macroConfigs.length===0)macroConfigs=[{useHwy:true,entryIc:"",exitIc:""}];renderAllRouteUi();}
function moveStop(idx,dir){
const target=idx+dir;if(target<0||target>=stops.length)return;
syncUiToState();const tmp=stops[idx];stops[idx]=stops[target];stops[target]=tmp;renderAllRouteUi();
}
function setStopLocation(idx,val){const el=document.getElementById(`stopLoc_${idx}`);if(el)el.value=val;if(stops[idx])stops[idx].location=val;renderMacroLegs();}
function setStopStay(idx,minVal){
const num=Math.max(0,parseInt(minVal,10)||0),el=document.getElementById(`stopStay_${idx}`);
if(el&&String(el.value)!==String(num))el.value=num;
if(stops[idx])stops[idx].stayMin=num;
[0,15,30,60,90].forEach((m)=>{const c=document.getElementById(`stopStayChip_${idx}_${m}`);if(c)c.classList.toggle("active",num===m);});
}
function onMacroModeChange(legIdx){
const sel=document.getElementById(`macroMode_${legIdx}`);if(!sel)return;
syncUiToState();macroConfigs[legIdx].useHwy=sel.value==="hwy";renderMacroLegs();
}
function setMacroIc(legIdx,field,val){
const el=document.getElementById(`macro_${field}_${legIdx}`);if(el)el.value=val;
if(macroConfigs[legIdx])macroConfigs[legIdx][field]=val;
}
function clearMacroIc(legIdx,field){setMacroIc(legIdx,field,"");}
function applyMacroIcExitFix(legIdx,field){
const el=document.getElementById(`macro_${field}_${legIdx}`);if(!el||!el.value.trim()){showToast("先にIC名を入力してください");return;}
let v=el.value.trim();
if(!v.includes("出口")&&!v.includes("入口")&&!v.includes("周辺")){
const suffix=field==="entryIc"?"IC 入口周辺":"IC 出口周辺";
v=v.replace(/IC$/i,suffix);if(!v.includes("周辺"))v+=" 周辺";
el.value=v;macroConfigs[legIdx][field]=v;showToast("✨ ICゲート手前の一般道座標へ補正しました");
}
}
function syncUiToState(){
for(let i=0;i<stops.length;i++){
const locEl=document.getElementById(`stopLoc_${i}`),stayEl=document.getElementById(`stopStay_${i}`);
if(locEl)stops[i].location=locEl.value;
if(stayEl)stops[i].stayMin=Math.max(0,parseInt(stayEl.value,10)||0);
}
for(let i=0;i<stops.length+1;i++){
if(!macroConfigs[i])macroConfigs[i]={useHwy:true,entryIc:"",exitIc:""};
const mEl=document.getElementById(`macroMode_${i}`),enEl=document.getElementById(`macro_entryIc_${i}`),exEl=document.getElementById(`macro_exitIc_${i}`);
if(mEl)macroConfigs[i].useHwy=mEl.value==="hwy";
if(enEl)macroConfigs[i].entryIc=enEl.value;
if(exEl)macroConfigs[i].exitIc=exEl.value;
}
}
function renderAllRouteUi(){renderStopsList();renderMacroLegs();}
function renderStopsList(){
document.getElementById("stopCountBadge").textContent=`立ち寄り ${stops.length} / 4 ヶ所`;
document.getElementById("btnAddStop").disabled=stops.length>=4;
let placeChips="";
if(appSettings.homeAddress)placeChips+=`<button type="button" class="chip" onclick="setStopLocation(__IDX__, '${escapeJs(appSettings.homeAddress)}')">🏠 自宅</button>`;
(appSettings.savedPlaces||[]).forEach((p)=>{if(p)placeChips+=`<button type="button" class="chip" onclick="setStopLocation(__IDX__, '${escapeJs(p)}')">${escapeHtml(p)}</button>`;});
document.getElementById("stopsListContainer").innerHTML=stops.map((st,i)=>{
const curStay=Math.max(0,Number(st.stayMin)||0),chips=placeChips.replace(/__IDX__/g,String(i));
const upBtn=`<button type="button" class="btn-mini" ${i===0?"disabled style='opacity:0.35;'":""} onclick="moveStop(${i},-1)">▲</button>`;
const downBtn=`<button type="button" class="btn-mini" ${i===stops.length-1?"disabled style='opacity:0.35;'":""} onclick="moveStop(${i},1)">▼</button>`;
return`<div class="wp-card" style="border-left:5px solid #2563eb;border-color:#93c5fd;margin:8px 0;"><div class="wp-header"><span class="wp-title" style="color:#1e3a8a;">📍 立ち寄り #${i+1}（全ルート共通）</span><div class="wp-actions">${upBtn}${downBtn}<button type="button" class="btn-mini danger" onclick="removeStop(${i})">削除</button></div></div><div class="chip-row">${chips}</div><input type="text" id="stopLoc_${i}" value="${escapeHtml(st.location)}" oninput="setStopLocation(${i}, this.value)" placeholder="例: 柴田豆腐 / 駒ヶ根 明治亭 / 立ち寄り店舗" style="margin-bottom:8px;" /><div class="field"><label>⏱ 滞在予定時間（全ルート共通加算・分）</label><div class="chip-row">${[0,15,30,60,90].map((m)=>`<button type="button" id="stopStayChip_${i}_${m}" class="chip stay ${curStay===m?"active":""}" onclick="setStopStay(${i}, ${m})">${m}分</button>`).join("")}</div><input type="number" id="stopStay_${i}" min="0" max="1440" step="5" value="${curStay}" oninput="setStopStay(${i}, this.value)" /></div></div>`;
}).join("");
}
function renderMacroLegs(){
const totalMacro=stops.length+1;
while(macroConfigs.length<totalMacro)macroConfigs.push({useHwy:true,entryIc:"",exitIc:""});
const oEl=document.getElementById("originInput"),dEl=document.getElementById("destInput");
const nodeNames=[(oEl&&oEl.value.trim())||"出発地",...stops.map((s,i)=>s.location.trim()||`立ち寄り#${i+1}`),(dEl&&dEl.value.trim())||"目的地"];
const buildIcChips=(legIdx,field)=>(appSettings.savedIcs||[]).filter(Boolean).map((ic)=>`<button type="button" class="chip ic" onclick="setMacroIc(${legIdx},'${field}','${escapeJs(ic)}')">🛣️ ${escapeHtml(ic)}</button>`).join("");
let html="";
for(let i=0;i<totalMacro;i++){
const cfg=macroConfigs[i],useHwy=cfg.useHwy!==false;
let icPanelHtml="";
if(useHwy){
icPanelHtml=`<div class="grid-2" style="margin-top:8px;">
<div style="padding:8px 10px;background:#fff;border:1.5px dashed #fb923c;border-radius:9px;">
<div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-bottom:4px;"><span style="font-size:11px;font-weight:800;color:#c2410c;">① 乗るIC（任意・空欄=最寄り）</span><div><button type="button" class="btn-mini ic-fix" onclick="applyMacroIcExitFix(${i},'entryIc')">✨補正</button> <button type="button" class="btn-mini" onclick="clearMacroIc(${i},'entryIc')">クリア</button></div></div>
<div class="chip-row">${buildIcChips(i,"entryIc")}</div>
<input type="text" id="macro_entryIc_${i}" value="${escapeHtml(cfg.entryIc)}" oninput="setMacroIc(${i},'entryIc',this.value)" placeholder="例: 一宮IC（空欄なら最寄りIC）" />
</div>
<div style="padding:8px 10px;background:#fff;border:1.5px dashed #fb923c;border-radius:9px;">
<div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-bottom:4px;"><span style="font-size:11px;font-weight:800;color:#c2410c;">② 降りるIC（任意・空欄=最寄り）</span><div><button type="button" class="btn-mini ic-fix" onclick="applyMacroIcExitFix(${i},'exitIc')">✨補正</button> <button type="button" class="btn-mini" onclick="clearMacroIc(${i},'exitIc')">クリア</button></div></div>
<div class="chip-row">${buildIcChips(i,"exitIc")}</div>
<input type="text" id="macro_exitIc_${i}" value="${escapeHtml(cfg.exitIc)}" oninput="setMacroIc(${i},'exitIc',this.value)" placeholder="例: 土岐IC（空欄なら最寄りIC）" />
</div>
</div>`;
}
html+=`<div class="leg-mode-box ${useHwy?"":"local-mode"}" style="margin:8px 0;"><div class="leg-mode-label"><span>区間${i+1}：<strong>${escapeHtml(nodeNames[i])}</strong> ➔ <strong>${escapeHtml(nodeNames[i+1])}</strong></span></div><select id="macroMode_${i}" onchange="onMacroModeChange(${i})"><option value="hwy" ${useHwy?"selected":""}>【高速】を利用（乗るIC・降りるICの2枠指定可）</option><option value="local" ${!useHwy?"selected":""}>【下道】のみで走行</option></select>${icPanelHtml}</div>`;
}
document.getElementById("macroLegsContainer").innerHTML=html;
}
function formatIcForApi(icText,role){
const t=(icText||"").trim();
if(!t||/^\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*$/.test(t))return t;
if(/(入口|出口|周辺|料金所)/.test(t))return t;
return role==="entry"?`${t} 入口`:`${t} 出口`;
}
function expandMixPlan(origin,dest,stopsArr,configsArr){
const nodes=[{name:origin,type:"start",stay:0},...stopsArr.map((s)=>({name:s.location.trim(),type:"stop",stay:Math.max(0,Number(s.stayMin)||0)})),{name:dest,type:"end",stay:0}];
const points=[origin],apiPoints=[origin],pointTypes=["start"],stayMins=[],subModes=[],forcedIcs=[null];
for(let i=0;i<nodes.length-1;i++){
const cfg=configsArr[i]||{useHwy:true,entryIc:"",exitIc:""},nextNode=nodes[i+1];
if(!cfg.useHwy){
subModes.push("local");points.push(nextNode.name);apiPoints.push(nextNode.name);pointTypes.push(nextNode.type);stayMins.push(nextNode.stay);forcedIcs.push(null);
}else{
const en=(cfg.entryIc||"").trim(),ex=(cfg.exitIc||"").trim();
const apiEn=formatIcForApi(en,"entry"),apiEx=formatIcForApi(ex,"exit");
if(en&&ex){
subModes.push("local");points.push(en);apiPoints.push(apiEn);pointTypes.push("via");stayMins.push(0);forcedIcs.push(null);
subModes.push("hwy");points.push(ex);apiPoints.push(apiEx);pointTypes.push("via");stayMins.push(0);forcedIcs.push({entry:en,exit:ex,bothForced:true});
subModes.push("local");points.push(nextNode.name);apiPoints.push(nextNode.name);pointTypes.push(nextNode.type);stayMins.push(nextNode.stay);forcedIcs.push(null);
}else if(en&&!ex){
subModes.push("local");points.push(en);apiPoints.push(apiEn);pointTypes.push("via");stayMins.push(0);forcedIcs.push(null);
subModes.push("hwy");points.push(nextNode.name);apiPoints.push(nextNode.name);pointTypes.push(nextNode.type);stayMins.push(nextNode.stay);forcedIcs.push({entry:en,exit:null,bothForced:false});
}else if(!en&&ex){
subModes.push("hwy");points.push(ex);apiPoints.push(apiEx);pointTypes.push("via");stayMins.push(0);forcedIcs.push({entry:null,exit:ex,bothForced:false});
subModes.push("local");points.push(nextNode.name);apiPoints.push(nextNode.name);pointTypes.push(nextNode.type);stayMins.push(nextNode.stay);forcedIcs.push(null);
}else{
subModes.push("hwy");points.push(nextNode.name);apiPoints.push(nextNode.name);pointTypes.push(nextNode.type);stayMins.push(nextNode.stay);forcedIcs.push(null);
}
}
}
stayMins.pop();
return{points,apiPoints,pointTypes,stayMins,subModes,forcedIcs:forcedIcs.slice(1)};
}
function callRoutesApiCached(origin,destination,isHighway,apiKey,cacheMap){
const key=`${origin}__${destination}__${isHighway?"hwy":"local"}`;if(cacheMap.has(key))return cacheMap.get(key);
const p=callRoutesApi(origin,destination,isHighway,apiKey);cacheMap.set(key,p);return p;
}
async function callRoutesApi(origin,destination,isHighway,apiKey){
const res=await fetch("https://routes.googleapis.com/directions/v2:computeRoutes",{
method:"POST",
headers:{"Content-Type":"application/json","X-Goog-Api-Key":apiKey,"X-Goog-FieldMask":"routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,routes.legs.startLocation,routes.legs.endLocation,routes.legs.steps.distanceMeters,routes.legs.steps.navigationInstruction,routes.travelAdvisory.tollInfo"},
body:JSON.stringify({origin:buildWaypointPayload(origin),destination:buildWaypointPayload(destination),travelMode:"DRIVE",routingPreference:"TRAFFIC_AWARE",routeModifiers:{avoidTolls:!isHighway,avoidHighways:!isHighway},extraComputations:["TOLLS"],languageCode:"ja",units:"METRIC"})
});
if(!res.ok)throw new Error(`Routes API Error (${res.status}): ${await res.text()}`);
const data=await res.json();if(!data.routes||data.routes.length===0)throw new Error(`ルートが見つかりませんでした: ${origin} → ${destination}`);
const route=data.routes[0],distMeters=route.distanceMeters||0,durationSec=parseInt((route.duration||"0s").replace("s",""),10)||0;
const leg=route.legs&&route.legs[0]?route.legs[0]:{};
let googleToll=0;
if(route.travelAdvisory&&route.travelAdvisory.tollInfo&&Array.isArray(route.travelAdvisory.tollInfo.estimatedPrice)){
const jpy=route.travelAdvisory.tollInfo.estimatedPrice.find((p)=>p.currencyCode==="JPY");
if(jpy)googleToll=Number(jpy.units||0)+Math.round((jpy.nanos||0)/1e9);
}
const stepInfo=isHighway?analyzeNationwideSteps(leg.steps||[],distMeters/1000,googleToll):{hasTollRoad:false,urbanType:null,urbanMeters:0,nexcoMeters:0,estHwyKm:0,roadTags:[],detectedEntryIc:null,detectedExitIc:null};
return{distanceKm:distMeters/1000,highwayKm:stepInfo.estHwyKm,hasTollRoad:stepInfo.hasTollRoad,urbanType:stepInfo.urbanType,urbanMeters:stepInfo.urbanMeters,nexcoMeters:stepInfo.nexcoMeters,roadTags:stepInfo.roadTags,detectedEntryIc:stepInfo.detectedEntryIc,detectedExitIc:stepInfo.detectedExitIc,durationMin:Math.max(1,Math.round(durationSec/60)),encodedPolyline:route.polyline?route.polyline.encodedPolyline:"",startLatLng:leg.startLocation&&leg.startLocation.latLng?leg.startLocation.latLng:null,endLatLng:leg.endLocation&&leg.endLocation.latLng?leg.endLocation.latLng:null,googleToll};
}
function analyzeNationwideSteps(steps,totalKm,googleToll){
const urbanPatterns=[{name:"首都高速",re:/首都高速/},{name:"阪神高速",re:/阪神高速/},{name:"名古屋高速",re:/名古屋高速/},{name:"福岡高速",re:/福岡高速/},{name:"北九州高速",re:/北九州高速/},{name:"広島高速",re:/広島高速/},{name:"名二環",re:/(名二環|名古屋第二環状)/},{name:"東京外環道",re:/(外環|東京外かく環状)/},{name:"京葉/第三京浜/横浜新道",re:/(京葉道路|第三京浜|横浜新道|横浜横須賀道路)/}];
const nexcoRegex=/(道央道|札樽道|道東道|東北道|秋田道|山形道|磐越道|常磐道|関越道|上信越道|北陸道|中央道|中央自動車道|長野道|東名高速|新東名|名神高速|新名神|東海北陸|伊勢湾岸|東名阪|伊勢道|紀勢道|中国道|山陽道|播磨道|岡山道|米子道|松江道|広島道|浜田道|山陰道|瀬戸中央道|神戸淡路鳴門|しまなみ|徳島道|松山道|高松道|高知道|九州道|長崎道|大分道|宮崎道|東九州道|沖縄道|高速|自動車道|有料道路)/;
let urbanMeters=0,nexcoMeters=0,detectedUrban=null;
const roadTagSet=new Set(),icCandidates=[];
for(const s of steps){
const inst=(s.navigationInstruction&&s.navigationInstruction.instructions)||"",m=s.distanceMeters||0;
const icMatches=inst.match(/([一-龠ぁ-んァ-ヶーA-Za-z0-9]+?(?:スマートIC|IC|出入口|出口|入口))/g);
if(icMatches){for(const rawIc of icMatches){if(!/(JCT|PA|SA|料金所|方面)/.test(rawIc)&&rawIc.length>=3&&rawIc.length<=16)icCandidates.push(rawIc);}}
const isAccessSign=/(入口|ランプ)/.test(inst);
let matchedUrban=null;
for(const u of urbanPatterns){if(u.re.test(inst)){matchedUrban=u.name;break;}}
if(matchedUrban){if(!isAccessSign&&!/方面/.test(inst)){urbanMeters+=m;detectedUrban=detectedUrban||matchedUrban;roadTagSet.add(matchedUrban);}}
else if(nexcoRegex.test(inst)&&!isAccessSign){
nexcoMeters+=m;
const rm=inst.match(/(東名高速|新東名|名神高速|新名神|中央道|中央自動車道|東海北陸|伊勢湾岸|北陸道|関越道|東北道|常磐道|山陽道|中国道|九州道|沖縄道)/);
if(rm)roadTagSet.add(rm[1].replace("中央自動車道","中央道"));
}
}
const totalHwyMeters=urbanMeters+nexcoMeters,hasTollRoad=googleToll>0||totalHwyMeters>=1500;
const estHwyKm=hasTollRoad?Math.max(Math.round((totalHwyMeters/1000)*10)/10,Math.round(totalKm*0.65*10)/10):0;
if(roadTagSet.size===0&&hasTollRoad)roadTagSet.add("NEXCO/有料道路");
const detectedEntryIc=icCandidates.length>0?icCandidates[0]:null;
const detectedExitIc=icCandidates.length>1?icCandidates[icCandidates.length-1]:(icCandidates.length===1&&/出口/.test(icCandidates[0])?icCandidates[0]:null);
return{hasTollRoad,urbanType:detectedUrban,urbanMeters,nexcoMeters,estHwyKm:Math.min(totalKm,estHwyKm),roadTags:Array.from(roadTagSet).slice(0,3),detectedEntryIc,detectedExitIc};
}
function buildWaypointPayload(text){const m=text.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);return m?{location:{latLng:{latitude:parseFloat(m[1]),longitude:parseFloat(m[2])}}}:{address:text};}
function estimateNexcoStandardToll(km){
const rate=km<=100?28.8:km<=200?24.6:21.5;
const raw=(150+km*rate)*1.1;
return Math.max(300,Math.round(raw/10)*10);
}
function calculateLegToll(legData,isHighway,depDateObj,arrDateObj,opts,forcedInfo){
if(!isHighway||(!legData.hasTollRoad&&legData.googleToll<=0))return{normalToll:0,finalToll:0,discountLabel:"",actuallyHwy:false,roadTags:[],icSpanText:"",isEstimated:false};
let baseNormal=legData.googleToll,isEstimated=false;
const km=forcedInfo&&forcedInfo.bothForced?legData.distanceKm:(legData.highwayKm>0?legData.highwayKm:legData.distanceKm*0.75);
const nexcoEst=estimateNexcoStandardToll(km);
if(opts.useNexcoFallback){
if(baseNormal<=0){baseNormal=nexcoEst;isEstimated=true;}
else if(!legData.urbanType&&forcedInfo&&forcedInfo.bothForced&&baseNormal<nexcoEst*0.82){baseNormal=nexcoEst;isEstimated=true;}
else if(!legData.urbanType&&km>=12&&baseNormal<nexcoEst*0.75){baseNormal=nexcoEst;isEstimated=true;}
}
if(baseNormal<=0)return{normalToll:0,finalToll:0,discountLabel:"",actuallyHwy:false,roadTags:[],icSpanText:"",isEstimated:false};
const isMidnight=opts.useMidnight?checkMidnightOverlap(depDateObj,arrDateObj):false,isHoliday=opts.useHoliday;
let discountLabel="",finalToll=baseNormal;
if(isHoliday||isMidnight){
let urbanNonDisc=0;
if(opts.excludeUrban&&legData.urbanType){
const urbanStandardFee=legData.urbanType==="名古屋高速"?780:legData.urbanType==="阪神高速"?900:legData.urbanType==="首都高速"?850:650;
urbanNonDisc=legData.nexcoMeters>1000?Math.min(Math.round(baseNormal*0.6),urbanStandardFee):baseNormal;
}
const nexcoDiscTarget=Math.max(0,baseNormal-urbanNonDisc);
finalToll=Math.round((nexcoDiscTarget*0.7+urbanNonDisc)/10)*10;
if(nexcoDiscTarget>0)discountLabel=isHoliday&&isMidnight?"休日・深夜割引適用":isHoliday?"休日割引適用":"深夜割引適用";
}
const enIc=legData.detectedEntryIc,exIc=legData.detectedExitIc;
let icSpanText="";
if(enIc&&exIc&&enIc!==exIc)icSpanText=`${enIc} ➔ ${exIc}`;
else if(enIc)icSpanText=`${enIc}〜`;
else if(exIc)icSpanText=`〜${exIc}`;
return{normalToll:baseNormal,finalToll,discountLabel,actuallyHwy:true,roadTags:legData.roadTags||[],icSpanText,isEstimated};
}
function checkMidnightOverlap(startDt,endDt){for(let t=startDt.getTime();t<=endDt.getTime();t+=600000){const h=new Date(t).getHours();if(h>=0&&h<4)return true;}return false;}
function buildScheduleForStrategy(points,pointTypes,rawLegs,modes,stayMins,baseDateObj,timeMode,opts,forcedIcsArr){
const n=rawLegs.length,totalMoveMin=rawLegs.reduce((a,l)=>a+l.durationMin,0),totalStayMin=stayMins.reduce((a,s)=>a+s,0);
let cursorMs=baseDateObj.getTime()-(timeMode==="arrive"?(totalMoveMin+totalStayMin)*60000:0);
const startTime=new Date(cursorMs),scheduledLegs=[];let totalDistKm=0,totalNormalToll=0,totalFinalToll=0;
for(let i=0;i<n;i++){
const leg=rawLegs[i],isHwy=modes[i]==="hwy",dep=new Date(cursorMs),arr=new Date(cursorMs+leg.durationMin*60000);
const isLastLeg=i===n-1,stay=!isLastLeg&&i<stayMins.length?Math.max(0,Number(stayMins[i])||0):0,nextDep=new Date(arr.getTime()+stay*60000);
const forced=forcedIcsArr&&forcedIcsArr[i]?forcedIcsArr[i]:null;
const tollInfo=calculateLegToll(leg,isHwy,dep,arr,opts,forced);
let finalIcSpan=tollInfo.icSpanText;
if(forced){
const fEn=forced.entry||leg.detectedEntryIc||"最寄りIC";
const fEx=forced.exit||leg.detectedExitIc||"最寄りIC";
finalIcSpan=`${fEn} ➔ ${fEx}`;
}
totalDistKm+=leg.distanceKm;totalNormalToll+=tollInfo.normalToll;totalFinalToll+=tollInfo.finalToll;
const destType=!isLastLeg&&pointTypes[i+1]?pointTypes[i+1]:"end";
scheduledLegs.push({index:i+1,from:points[i],to:points[i+1],destType,isHwy:tollInfo.actuallyHwy,roadTags:tollInfo.roadTags,icSpanText:finalIcSpan,isEstimated:tollInfo.isEstimated,distanceKm:leg.distanceKm,durationMin:leg.durationMin,depTime:dep,arrTime:arr,stayMin:stay,nextDepTime:nextDep,normalToll:tollInfo.normalToll,finalToll:tollInfo.finalToll,discountLabel:tollInfo.discountLabel,encodedPolyline:leg.encodedPolyline,startLatLng:leg.startLatLng,endLatLng:leg.endLatLng,weather:null});
cursorMs=nextDep.getTime();
}
const endTime=new Date(cursorMs),fuelCost=Math.round((totalDistKm/opts.fuelEfficiency)*opts.gasPrice);
return{points,startTime,endTime,totalDistKm,totalMoveMin,totalStayMin,fuelCost,totalNormalToll,totalFinalToll,totalCost:fuelCost+totalFinalToll,legs:scheduledLegs};
}
async function executeRouteCalculation(){
syncUiToState();
const apiKey=document.getElementById("googleApiKey").value.trim()||appSettings.googleApiKey;
if(!apiKey){alert("「01 / VEHICLE & PLACES」の「APIキー設定」から Google Maps API Key を入力・保存してください。");document.getElementById("drawerApi").classList.add("open");return;}
const origin=document.getElementById("originInput").value.trim(),dest=document.getElementById("destInput").value.trim();
if(!origin||!dest){alert("出発地と目的地を入力してください。");return;}
for(let i=0;i<stops.length;i++)if(!stops[i].location.trim()){alert(`立ち寄り #${i+1} の場所が未入力です。入力するか「削除」してください。`);return;}
const dateStr=document.getElementById("travelDate").value,timeStr=document.getElementById("travelTime").value;
if(!dateStr||!timeStr){alert("走行日と時刻を指定してください。");return;}
const mixPlan=expandMixPlan(origin,dest,stops,macroConfigs);
const[yy,mm,dd]=dateStr.split("-").map(Number),[hh,min]=timeStr.split(":").map(Number);
const baseDateObj=new Date(yy,mm-1,dd,hh,min,0),timeMode=document.getElementById("timeMode").value;
const opts={fuelEfficiency:parseFloat(document.getElementById("fuelEfficiency").value)||14.0,gasPrice:parseInt(document.getElementById("gasPrice").value,10)||160,splitCount:Math.max(1,parseInt(document.getElementById("splitCount").value,10)||1),useHoliday:document.getElementById("chkHolidayDisc").checked,useMidnight:document.getElementById("chkMidnightDisc").checked,excludeUrban:document.getElementById("chkUrbanExclude").checked,useNexcoFallback:document.getElementById("chkNexcoFallback").checked};
const commonPoints=[origin,...stops.map((s)=>s.location.trim()),dest],commonPointTypes=["start",...stops.map(()=>"stop"),"end"],commonStayMins=stops.map((s)=>Math.max(0,Number(s.stayMin)||0));
const hwyModes=new Array(commonPoints.length-1).fill("hwy"),localModes=new Array(commonPoints.length-1).fill("local");
const btn=document.getElementById("btnExecute");btn.disabled=true;btn.textContent="⏳ ルート・NEXCO実態料金・天気を計算中...";
try{
const routeCache=new Map();
const[mixRawLegs,hwyRawLegs,localRawLegs]=await Promise.all([
Promise.all(mixPlan.subModes.map((m,i)=>callRoutesApiCached(mixPlan.apiPoints[i],mixPlan.apiPoints[i+1],m==="hwy",apiKey,routeCache))),
Promise.all(hwyModes.map((_,i)=>callRoutesApiCached(commonPoints[i],commonPoints[i+1],true,apiKey,routeCache))),
Promise.all(localModes.map((_,i)=>callRoutesApiCached(commonPoints[i],commonPoints[i+1],false,apiKey,routeCache)))
]);
const mixStrat=buildScheduleForStrategy(mixPlan.points,mixPlan.pointTypes,mixRawLegs,mixPlan.subModes,mixPlan.stayMins,baseDateObj,timeMode,opts,mixPlan.forcedIcs);
const hwyStrat=buildScheduleForStrategy(commonPoints,commonPointTypes,hwyRawLegs,hwyModes,commonStayMins,baseDateObj,timeMode,opts,null);
const localStrat=buildScheduleForStrategy(commonPoints,commonPointTypes,localRawLegs,localModes,commonStayMins,baseDateObj,timeMode,opts,null);
const viaCount=mixPlan.pointTypes.filter((t)=>t==="via").length;
lastResult={stopCount:stops.length,viaCount,opts,hwy:hwyStrat,mix:mixStrat,local:localStrat};
await fetchAllLegWeathers(lastResult,apiKey);
document.getElementById("resultsWrapper").style.display="flex";
renderStrategyComparison(lastResult);renderDetailSection(lastResult,currentDetailTab);
const lastLeg=mixStrat.legs[mixStrat.legs.length-1];updateDestinationWeatherBanner(dest,mixStrat.endTime,lastLeg?lastLeg.weather:null);
await ensureGoogleMapsLoaded(apiKey);renderMapRoutes(lastResult,currentMapMode);
document.getElementById("resultsWrapper").scrollIntoView({behavior:"smooth",block:"start"});
}catch(err){console.error(err);alert("ルート計算中にエラーが発生しました:\n"+err.message);}
finally{btn.disabled=false;btn.textContent="🚀 ルート・滞在時間・天気・コスト比較を実行";}
}
const weatherCache=new Map();
async function resolveLatLngForPlace(placeName,fallbackLatLng,apiKey){
if(fallbackLatLng&&typeof fallbackLatLng.latitude==="number")return{lat:fallbackLatLng.latitude,lng:fallbackLatLng.longitude};
const m=placeName.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);if(m)return{lat:parseFloat(m[1]),lng:parseFloat(m[2])};
const res=await fetch(`https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(placeName)}&language=ja&key=${encodeURIComponent(apiKey)}`);
if(!res.ok)return null;const data=await res.json();
return data.results&&data.results[0]?{lat:data.results[0].geometry.location.lat,lng:data.results[0].geometry.location.lng}:null;
}
async function fetchHourlyWeatherAt(lat,lng,targetDateObj){
const dateKey=`${targetDateObj.getFullYear()}-${String(targetDateObj.getMonth()+1).padStart(2,"0")}-${String(targetDateObj.getDate()).padStart(2,"0")}`,cacheKey=`${lat.toFixed(3)},${lng.toFixed(3)}_${dateKey}`;
let hourlyData=weatherCache.get(cacheKey);
if(!hourlyData){
const res=await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&hourly=temperature_2m,precipitation_probability,weather_code&timezone=Asia%2FTokyo&start_date=${dateKey}&end_date=${dateKey}`);
if(!res.ok)return null;const json=await res.json();if(!json.hourly||!Array.isArray(json.hourly.time))return null;
hourlyData=json.hourly;weatherCache.set(cacheKey,hourlyData);
}
let targetHour=targetDateObj.getHours();if(targetDateObj.getMinutes()>=30&&targetHour<23)targetHour+=1;
const idx=hourlyData.time.indexOf(`${dateKey}T${String(targetHour).padStart(2,"0")}:00`);if(idx===-1)return null;
const decoded=decodeWmoWeather(hourlyData.weather_code[idx]),temp=hourlyData.temperature_2m[idx],pop=hourlyData.precipitation_probability?hourlyData.precipitation_probability[idx]:null;
return{icon:decoded.icon,text:decoded.text,temp:typeof temp==="number"?temp.toFixed(1):"--",pop:typeof pop==="number"?pop:"--"};
}
async function fetchAllLegWeathers(result,apiKey){
const tasks=[];
for(const stratKey of["mix","hwy"])for(const leg of result[stratKey].legs)tasks.push((async()=>{try{const coords=await resolveLatLngForPlace(leg.to,leg.endLatLng,apiKey);if(coords)leg.weather=await fetchHourlyWeatherAt(coords.lat,coords.lng,leg.arrTime);}catch(e){}})());
await Promise.all(tasks);
}
function updateDestinationWeatherBanner(destName,arrTimeObj,weatherObj){
const banner=document.getElementById("weatherBanner");
document.getElementById("weatherTitle").textContent=`${destName} 最終到着予定（${arrTimeObj.getMonth()+1}/${arrTimeObj.getDate()} ${formatTime(arrTimeObj)}頃）の天気予報`;
if(weatherObj){document.getElementById("weatherIcon").textContent=weatherObj.icon;document.getElementById("weatherDesc").textContent=`${weatherObj.text}（現地ピンポイント予報）`;document.getElementById("weatherTemp").textContent=`気温 ${weatherObj.temp}℃`;document.getElementById("weatherPop").textContent=`降水確率 ${weatherObj.pop}%`;}
else{document.getElementById("weatherIcon").textContent="📅";document.getElementById("weatherDesc").textContent="予報対象期間外（過去日時または16日以上先）";document.getElementById("weatherTemp").textContent="気温 --℃";document.getElementById("weatherPop").textContent="降水確率 --%";}
banner.classList.add("show");
}
function decodeWmoWeather(code){
if(code===0)return{icon:"☀️",text:"快晴"};if(code===1)return{icon:"🌤️",text:"晴れ"};if(code===2)return{icon:"⛅",text:"晴れ時々曇り"};if(code===3)return{icon:"☁️",text:"曇り"};
if(code===45||code===48)return{icon:"🌫️",text:"霧"};if(code>=51&&code<=57)return{icon:"🌦️",text:"霧雨"};if(code>=61&&code<=67)return{icon:"☔",text:"雨"};if(code>=71&&code<=77)return{icon:"❄️",text:"雪"};
if(code>=80&&code<=82)return{icon:"🌧️",text:"にわか雨"};if(code>=85&&code<=86)return{icon:"🌨️",text:"にわか雪"};if(code>=95)return{icon:"⛈️",text:"雷雨"};
return{icon:"⛅",text:"晴れ時々曇り"};
}
function formatSignedDiff(val,unit){return val===0?`±0${unit}`:`${val>0?"+":"-"}${Math.abs(val).toLocaleString()}${unit}`;}
function renderStrategyComparison(res){
document.getElementById("compareHeaderTitle").textContent=`3ルート戦略比較（立ち寄り${res.stopCount}ヶ所・ミックス経由IC ${res.viaCount}ヶ所 / 滞在計${formatDuration(res.mix.totalStayMin)}）`;
const localBase=res.local,hwyBase=res.hwy,mixBase=res.mix,mixActualLabels=mixBase.legs.map((l)=>(l.isHwy?"高速":"下道")).join("➔");
const candidates=[{key:"hwy",title:`全高速（立ち寄り${res.stopCount}ヶ所）`,data:res.hwy},{key:"mix",title:`ミックス (${mixActualLabels})`,data:res.mix},{key:"local",title:`全下道（立ち寄り${res.stopCount}ヶ所）`,data:res.local}];
candidates.forEach((c)=>{if(c.key==="local"){c.savedMin=0;c.extraCost=0;c.cospaPerHour=Infinity;}else{c.savedMin=localBase.totalMoveMin-c.data.totalMoveMin;c.extraCost=c.data.totalCost-localBase.totalCost;c.cospaPerHour=c.savedMin>0?Math.round(c.extraCost/(c.savedMin/60)):Infinity;}});
let bestKey=null,bestScore=Infinity;
candidates.forEach((c)=>{if(c.key!=="local"&&c.savedMin>=15&&c.cospaPerHour<bestScore){bestScore=c.cospaPerHour;bestKey=c.key;}});
const split=res.opts.splitCount;
document.getElementById("strategyCards").innerHTML=candidates.map((c)=>{
const d=c.data,isBest=c.key===bestKey,hasDisc=d.totalNormalToll>d.totalFinalToll;
const tagText=c.key==="local"?"一般道優先（経由IC除外）":c.key==="hwy"?(hasDisc?"ETC割引 (-30%反映)・経由IC除外":"ETC通常料金・経由IC除外"):(hasDisc?"ETC割引 (-30%反映)・経由IC反映":"ETC通常料金・経由IC反映");
const localDiffText=c.key==="local"?"基準ルート":`${c.savedMin>=0?"-"+c.savedMin:"+"+Math.abs(c.savedMin)}分 (${c.extraCost>=0?"+":""}${c.extraCost.toLocaleString()}円)`;
let crossCompareRow="";
if(c.key==="mix"){const diffEtc=mixBase.totalFinalToll-hwyBase.totalFinalToll;crossCompareRow=`<tr><td>全高速比</td><td style="color:${diffEtc<=0?"var(--success)":"var(--danger)"};">${formatSignedDiff(mixBase.totalMoveMin-hwyBase.totalMoveMin,"分")} / ETC ${formatSignedDiff(diffEtc,"円")}（総額 ${formatSignedDiff(mixBase.totalCost-hwyBase.totalCost,"円")}）</td></tr>`;}
else if(c.key==="hwy"){crossCompareRow=`<tr><td>ミックス比</td><td>${formatSignedDiff(hwyBase.totalMoveMin-mixBase.totalMoveMin,"分")} / ETC ${formatSignedDiff(hwyBase.totalFinalToll-mixBase.totalFinalToll,"円")}（総額 ${formatSignedDiff(hwyBase.totalCost-mixBase.totalCost,"円")}）</td></tr>`;}
const cospaText=c.key==="local"?"コスト最安":c.savedMin>0?`${c.cospaPerHour.toLocaleString()}円 / 1h短縮`:"時間短縮なし";
const perPersonHtml=split>1?`<div style="font-size:12px; font-weight:800; color:#fde047;">1人あたり ${Math.round(d.totalCost/split).toLocaleString()}円（${split}人割）</div>`:"";
return`<div class="strat-card ${isBest?"best":""}">${isBest?`<div class="best-badge">🏆 時間コスパ最良</div>`:""}<div><div class="strat-name">${escapeHtml(c.title)}</div><div class="strat-time-range">${formatTime(d.startTime)}発 ➔ ${formatTime(d.endTime)}最終着</div><div class="strat-tag">${tagText}</div><table class="strat-table"><tr><td>距離</td><td>${d.totalDistKm.toFixed(1)} km</td></tr><tr><td>所要時間</td><td>走行${formatDuration(d.totalMoveMin)}＋滞在${formatDuration(d.totalStayMin)}</td></tr><tr><td>燃料費</td><td>約${d.fuelCost.toLocaleString()}円</td></tr><tr><td>高速代</td><td>${d.totalFinalToll.toLocaleString()}円</td></tr><tr><td>下道比</td><td>${localDiffText}</td></tr>${crossCompareRow}<tr><td>時間コスパ</td><td>${cospaText}</td></tr></table></div><div class="strat-total-box"><div><div class="strat-total-price">計 ${d.totalCost.toLocaleString()}円</div>${perPersonHtml}</div><div class="strat-total-sub">燃料費 ＋ ETC料金</div></div></div>`;
}).join("");
}
function switchDetailTab(tab){currentDetailTab=tab;document.getElementById("tabMixDetail").classList.toggle("active",tab==="mix");document.getElementById("tabHwyDetail").classList.toggle("active",tab==="hwy");if(lastResult)renderDetailSection(lastResult,tab);}
function renderDetailSection(res,tab){
const hwy=res.hwy,mix=res.mix,target=tab==="mix"?mix:hwy,labelName=tab==="mix"?"ミックスルート":"全高速ルート";
const diffBadgeHtml=`<span class="etc-disc">（全高速比：時間 ${formatSignedDiff(mix.totalMoveMin-hwy.totalMoveMin,"分")} / ETC ${formatSignedDiff(mix.totalFinalToll-hwy.totalFinalToll,"円")}）</span>`;
document.getElementById("tollSummaryBox").innerHTML=`<div>【全高速（立ち寄り${res.stopCount}ヶ所）】 走行${formatDuration(hwy.totalMoveMin)}＋滞在${formatDuration(hwy.totalStayMin)} / 通常ETC: ${hwy.totalNormalToll.toLocaleString()}円 ➔ <span class="etc-disc">適用後: ${hwy.totalFinalToll.toLocaleString()}円</span></div><div>【ミックス（立ち寄り${res.stopCount}＋経由IC ${res.viaCount}ヶ所 / 走行${formatDuration(mix.totalMoveMin)}＋滞在${formatDuration(mix.totalStayMin)}）】 通常ETC: ${mix.totalNormalToll.toLocaleString()}円 ➔ <span class="etc-disc">適用後: ${mix.totalFinalToll.toLocaleString()}円</span> ${diffBadgeHtml}</div>`;
document.getElementById("legDetailTitle").textContent=`▼ ${labelName} 区間別タイムテーブル＆適用ETC明細（実利用IC・到着時刻の現地天気付）`;
document.getElementById("legTimelineList").innerHTML=target.legs.map((leg)=>{
let etcHtml="ETC 0円",roadTagHtml="",icBadgeHtml="";
if(leg.isHwy){
if(leg.roadTags&&leg.roadTags.length>0)roadTagHtml=` [${escapeHtml(leg.roadTags.join("/"))}]`;
if(leg.icSpanText)icBadgeHtml=` <span style="font-size:11px;background:#eef2ff;color:#3730a3;border:1px solid #c7d2fe;padding:1px 7px;border-radius:5px;font-weight:800;">🛣️ ${escapeHtml(leg.icSpanText)}</span>`;
const estTag=leg.isEstimated?"・実態単価補正":"";
etcHtml=leg.normalToll>leg.finalToll?`<span class="etc-disc">${leg.discountLabel}${estTag} ETC ${leg.finalToll.toLocaleString()}円</span> <span class="etc-orig">(通常${leg.normalToll.toLocaleString()}円)</span>`:`ETC ${leg.finalToll.toLocaleString()}円${estTag?` (${estTag})`:""}`;
}
const roleBadge=leg.destType==="via"?` <span style="font-size:11px;background:#ffedd5;color:#9a3412;padding:1px 6px;border-radius:5px;font-weight:800;">ミックス経由IC</span>`:leg.destType==="stop"?` <span style="font-size:11px;background:#dbeafe;color:#1e40af;padding:1px 6px;border-radius:5px;font-weight:800;">立ち寄り地</span>`:"";
const stayHtml=leg.stayMin>0?`<span class="stay-pill">⏱ ${escapeHtml(leg.to)} 滞在${leg.stayMin}分 ➔ ${formatTime(leg.nextDepTime)}発</span>`:"";
const weatherHtml=leg.weather?`<span class="leg-weather-pill">${leg.weather.icon} ${escapeHtml(leg.to)}到着時: ${leg.weather.text} ${leg.weather.temp}℃ / 降水${leg.weather.pop}%</span>`:"";
const badgesRow=stayHtml||weatherHtml?`<div class="leg-badges-row">${stayHtml}${weatherHtml}</div>`:"";
return`<li class="leg-item"><div class="leg-top"><span class="time-pill">${formatTime(leg.depTime)}発 ➔ ${formatTime(leg.arrTime)}着</span><span class="mode-pill ${leg.isHwy?"":"local"}">区間${leg.index}（${leg.isHwy?"高速":"下道"}${roadTagHtml}）</span><strong>${escapeHtml(leg.from)} ➔ ${escapeHtml(leg.to)}</strong>${roleBadge}${icBadgeHtml}</div><div style="color:var(--text-muted); font-size:12px; font-weight:700;">（${leg.distanceKm.toFixed(1)}km / 移動${formatDuration(leg.durationMin)} / ${etcHtml}）</div>${badgesRow}</li>`;
}).join("");
document.getElementById("naviSectionTitle").textContent=`▼ ${labelName} 区間別ナビ開始（全${target.legs.length}区間）`;
let naviHtml=target.legs.map((leg)=>`<a class="btn-navi" href="${buildGoogleMapsDirUrl(leg.from,leg.to,[],!leg.isHwy)}" target="_blank" rel="noopener">区間${leg.index} を開始（${escapeHtml(leg.from)} ➔ ${escapeHtml(leg.to)}）</a>`).join("");
const targetWaypoints=target.points.slice(1,-1);
naviHtml+=`<a class="btn-navi full" href="${buildGoogleMapsDirUrl(target.points[0],target.points[target.points.length-1],targetWaypoints,false)}" target="_blank" rel="noopener">${labelName}の全地点をまとめてGoogleマップで開く</a>`;
document.getElementById("legNaviGrid").innerHTML=naviHtml;
const commonWaypoints=hwy.points.slice(1,-1);
document.getElementById("bulkNaviGrid").innerHTML=`<a class="btn-navi dark" href="${buildGoogleMapsDirUrl(hwy.points[0],hwy.points[hwy.points.length-1],commonWaypoints,false)}" target="_blank" rel="noopener">全高速（立ち寄り地のみ）でナビ開始</a><a class="btn-navi dark" href="${buildGoogleMapsDirUrl(hwy.points[0],hwy.points[hwy.points.length-1],commonWaypoints,true)}" target="_blank" rel="noopener">全下道（立ち寄り地のみ）でナビ開始</a>`;
}
function buildGoogleMapsDirUrl(origin,destination,waypointsArr,avoidHighways){const params=new URLSearchParams({api:"1",origin,destination,travelmode:"driving"});if(waypointsArr&&waypointsArr.length>0)params.set("waypoints",waypointsArr.join("|"));if(avoidHighways)params.set("avoid","highways,tolls");return`https://www.google.com/maps/dir/?${params.toString()}`;}
function ensureGoogleMapsLoaded(apiKey){
if(window.google&&window.google.maps&&window.google.maps.geometry)return Promise.resolve();
if(mapsScriptLoaded)return new Promise((resolve)=>{const t=setInterval(()=>{if(window.google&&window.google.maps&&window.google.maps.geometry){clearInterval(t);resolve();}},100);});
mapsScriptLoaded=true;
return new Promise((resolve,reject)=>{const s=document.createElement("script");s.src=`https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=geometry&language=ja`;s.async=true;s.onload=()=>resolve();s.onerror=()=>reject(new Error("Google Maps JavaScript API の読み込みに失敗しました"));document.head.appendChild(s);});
}
function toggleTrafficLayer(){isTrafficOn=!isTrafficOn;const btn=document.getElementById("btnTrafficToggle");btn.textContent=`🚦 渋滞線：${isTrafficOn?"ON":"OFF"}`;btn.classList.toggle("active",isTrafficOn);if(trafficLayer&&gMap)trafficLayer.setMap(isTrafficOn?gMap:null);}
function switchMapRoute(mode){currentMapMode=mode;document.getElementById("btnMapMix").classList.toggle("active",mode==="mix");document.getElementById("btnMapHwy").classList.toggle("active",mode==="hwy");document.getElementById("btnMapLocal").classList.toggle("active",mode==="local");if(lastResult)renderMapRoutes(lastResult,mode);}
function renderMapRoutes(res,mode){
if(!gMap){gMap=new google.maps.Map(document.getElementById("map"),{center:{lat:35.248,lng:136.78},zoom:10,mapTypeControl:false,streetViewControl:false,fullscreenControl:true});trafficLayer=new google.maps.TrafficLayer();}
trafficLayer.setMap(isTrafficOn?gMap:null);mapPolylines.forEach((p)=>p.setMap(null));mapPolylines=[];mapMarkers.forEach((m)=>m.setMap(null));mapMarkers=[];
const strat=res[mode],bounds=new google.maps.LatLngBounds();
strat.legs.forEach((leg,idx)=>{
if(leg.encodedPolyline&&google.maps.geometry&&google.maps.geometry.encoding){
const path=google.maps.geometry.encoding.decodePath(leg.encodedPolyline);path.forEach((pt)=>bounds.extend(pt));
mapPolylines.push(new google.maps.Polyline({path,geodesic:true,strokeColor:leg.isHwy?"#2563eb":"#f97316",strokeOpacity:0.9,strokeWeight:6,map:gMap}));
if(idx===0&&path.length>0)addPinMarker(path[0],"S","#16a34a",`出発: ${leg.from}`);
if(path.length>0){const isLast=idx===strat.legs.length-1,pinColor=isLast?"#dc2626":leg.destType==="via"?"#ea580c":"#1d4ed8",pinTitle=isLast?`目的地: ${leg.to}`:leg.destType==="via"?`ミックス経由IC: ${leg.to}`:`立ち寄り: ${leg.to}`;addPinMarker(path[path.length-1],isLast?"G":String(idx+1),pinColor,pinTitle);}
}
});
if(!bounds.isEmpty())gMap.fitBounds(bounds);
}
function addPinMarker(position,labelText,bgColor,titleText){
const svgPin=`<svg xmlns="http://www.w3.org/2000/svg" width="34" height="42" viewBox="0 0 34 42"><path d="M17 0C7.6 0 0 7.6 0 17c0 12.7 17 25 17 25s17-12.3 17-25C34 7.6 26.4 0 17 0z" fill="${bgColor}"/><circle cx="17" cy="16" r="11" fill="#ffffff"/><text x="17" y="21" text-anchor="middle" font-size="13" font-weight="bold" font-family="sans-serif" fill="${bgColor}">${labelText}</text></svg>`;
mapMarkers.push(new google.maps.Marker({position,map:gMap,title:titleText,icon:{url:"data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svgPin),scaledSize:new google.maps.Size(34,42),anchor:new google.maps.Point(17,42)}}));
}
function formatTime(dt){return`${String(dt.getHours()).padStart(2,"0")}:${String(dt.getMinutes()).padStart(2,"0")}`;}
function formatDuration(totalMin){const m=Math.max(0,Math.round(totalMin)),h=Math.floor(m/60),rem=m%60;return h>0&&rem>0?`${h}時間${rem}分`:h>0?`${h}時間`:`${rem}分`;}
function escapeHtml(str){return String(str||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
function escapeJs(str){return String(str||"").replace(/\\/g,"\\\\").replace(/'/g,"\\'");}
window.addEventListener("DOMContentLoaded",()=>{loadSettings();setNowDateTime();});
