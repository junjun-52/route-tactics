(function initPwaAssets(){
const svgIcon=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#0f172a"/><path d="M120 370 L210 150 L295 290 L392 135" fill="none" stroke="#f97316" stroke-width="38" stroke-linecap="round" stroke-linejoin="round"/><circle cx="120" cy="370" r="24" fill="#38bdf8"/><circle cx="392" cy="135" r="26" fill="#22c55e"/></svg>`;
const iconUrl="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svgIcon);
const touchEl=document.getElementById("appleTouchIcon");if(touchEl)touchEl.href=iconUrl;
const manifest={name:"ROUTE TACTICS V4.29",short_name:"ROUTE TACTICS",start_url:"./",display:"standalone",background_color:"#0f172a",theme_color:"#0f172a",icons:[{src:iconUrl,sizes:"512x512",type:"image/svg+xml"}]};
const manifestEl=document.getElementById("pwaManifest");if(manifestEl)manifestEl.href="data:application/manifest+json;charset=utf-8,"+encodeURIComponent(JSON.stringify(manifest));
})();
const STORAGE_KEY="route_tactics_v413";
const DEFAULT_SETTINGS={profileName:"JUN",fuelEfficiency:14.0,gasPrice:160,splitCount:1,homeAddress:"愛知県稲沢市",savedPlaces:["岩成台2-1-13","名古屋駅","mozoワンダーシティ","",""],savedIcs:["一宮IC","一宮西IC","小牧IC","土岐IC","春日井IC"],googleApiKey:"",tomtomApiKey:""};
const BASE_IC_OPTIONS=["一宮IC","一宮西IC","一宮木曽川IC","一宮JCT","小牧IC","小牧東IC","春日井IC","土岐IC","多治見IC","中津川IC","駒ヶ根IC","尾張一宮PA"];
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
const sel=document.getElementById(`macroSelect_${field}_${legIdx}`);
if(sel){const hasOpt=Array.from(sel.options).some((o)=>o.value===val);sel.value=hasOpt?val:"";}
if(macroConfigs[legIdx])macroConfigs[legIdx][field]=val;
}
function onMacroIcSelect(legIdx,field){
const sel=document.getElementById(`macroSelect_${field}_${legIdx}`);if(!sel)return;
setMacroIc(legIdx,field,sel.value);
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
function getIcCandidateList(){
const merged=[...(appSettings.savedIcs||[]).filter(Boolean),...BASE_IC_OPTIONS];
return Array.from(new Set(merged));
}
function buildIcSelectorHtml(legIdx,field,curVal,placeholderText){
const candidates=getIcCandidateList();
const optsHtml=candidates.map((ic)=>`<option value="${escapeHtml(ic)}" ${curVal===ic?"selected":""}>${escapeHtml(ic)}</option>`).join("");
return`<select id="macroSelect_${field}_${legIdx}" onchange="onMacroIcSelect(${legIdx},'${field}')" style="margin-bottom:6px;font-size:13px;padding:7px 10px;"><option value="">-- IC候補から選択（空欄=最寄り） --</option>${optsHtml}</select><input type="text" id="macro_${field}_${legIdx}" value="${escapeHtml(curVal)}" oninput="setMacroIc(${legIdx},'${field}',this.value)" placeholder="${placeholderText}" />`;
}
function renderMacroLegs(){
const totalMacro=stops.length+1;
while(macroConfigs.length<totalMacro)macroConfigs.push({useHwy:true,entryIc:"",exitIc:""});
const oEl=document.getElementById("originInput"),dEl=document.getElementById("destInput");
const nodeNames=[(oEl&&oEl.value.trim())||"出発地",...stops.map((s,i)=>s.location.trim()||`立ち寄り#${i+1}`),(dEl&&dEl.value.trim())||"目的地"];
let html="";
for(let i=0;i<totalMacro;i++){
const cfg=macroConfigs[i],useHwy=cfg.useHwy!==false;
let icPanelHtml="";
if(useHwy){
icPanelHtml=`<div class="grid-2" style="margin-top:8px;">
<div style="padding:8px 10px;background:#fff;border:1.5px dashed #fb923c;border-radius:9px;">
<div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-bottom:4px;"><span style="font-size:11px;font-weight:800;color:#c2410c;">① 乗るIC（選択または手入力）</span><div><button type="button" class="btn-mini ic-fix" onclick="applyMacroIcExitFix(${i},'entryIc')">✨補正</button> <button type="button" class="btn-mini" onclick="clearMacroIc(${i},'entryIc')">クリア</button></div></div>
${buildIcSelectorHtml(i,"entryIc",cfg.entryIc,"例: 一宮IC（空欄なら最寄りIC）")}
</div>
<div style="padding:8px 10px;background:#fff;border:1.5px dashed #fb923c;border-radius:9px;">
<div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-bottom:4px;"><span style="font-size:11px;font-weight:800;color:#c2410c;">② 降りるIC（選択または手入力）</span><div><button type="button" class="btn-mini ic-fix" onclick="applyMacroIcExitFix(${i},'exitIc')">✨補正</button> <button type="button" class="btn-mini" onclick="clearMacroIc(${i},'exitIc')">クリア</button></div></div>
${buildIcSelectorHtml(i,"exitIc",cfg.exitIc,"例: 土岐IC（空欄なら最寄りIC）")}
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
const urbanPatterns=[{name:"首都高速
