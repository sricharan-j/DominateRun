(()=>{'use strict';
const canvas=document.getElementById('game'),ctx=canvas.getContext('2d'),W=1700,H=1120,CELL=10,cols=Math.ceil(W/CELL),rows=Math.ceil(H/CELL),N=cols*rows,ROUND_SECONDS=180;
// Palette indices travel with the roster and snapshots. Keep their order stable.
const colors = [
  ['Mint', '#46d79b', '#25a970', '#a2f3cf'],
  ['Coral', '#ff806d', '#db514a', '#ffb4a4'],
  ['Blue', '#6c9eff', '#4774d2', '#b3cbff'],
  ['Violet', '#ad82f1', '#805acb', '#d6bfff'],
  ['Gold', '#edbd4c', '#c68c28', '#ffe39a'],
  ['Berry', '#bd396d', '#902348', '#f48fad'],
  ['Lagoon', '#198d95', '#10666b', '#87d6d8'],
  ['Clementine', '#ed9138', '#bd6521', '#ffcf91'],
  ['Indigo', '#5153a9', '#38397a', '#acadf5'],
  ['Pear', '#a0bc44', '#748a29', '#d9e998'],
  ['Blush', '#f6a5ca', '#c0779c', '#ffdaeb'],
  ['Cocoa', '#995f45', '#77422c', '#dcb097'],
  ['Ice', '#75cfe7', '#4495ad', '#c6f4ff'],
  ['Plum', '#864078', '#682c5c', '#d598c7'],
  ['Pine', '#327758', '#20573e', '#9dd0b5'],
  ['Ruby', '#d74646', '#a42c34', '#ffa1a1'],
  ['Slate', '#67798c', '#465567', '#b9c8d5'],
  ['Sand', '#caa984', '#92744f', '#efdbc3']
].map(([name, main, dark, light]) => ({name, main, dark, light}));

function roomColor(preferred) {
  const taken = new Set(roomRoster.map(member => member.color));
  if (colors[preferred] && !taken.has(preferred)) return preferred;
  return colors.findIndex((_, index) => !taken.has(index));
}
const botNames=['Moss','Pixel','Sunny','Orbit','Pip','Mochi','Soda','Nova','Pebble','Sprout','Waffle','Comet','Noodle','Berry','Clover','Zippy','Luna','Dash'];let selected=3,actors=[],player=null,grid=new Int16Array(N),state='menu',last=0,elapsed=0,kills=0,mouse={x:innerWidth/2,y:innerHeight/2,active:false},cam={x:0,y:0,z:1},particles=[],popups=[],raf=0,roomRole='',roomPeer=null,roomConnections=new Map(),roomRoster=[],roomCode='',roomStarted=false,localRoomId=0,roomSendTimer=0,gridChanges=new Set();
const idx=(x,y)=>y*cols+x,inside=(x,y)=>x>=0&&y>=0&&x<cols&&y<rows,cellAt=(x,y)=>idx(Math.floor(x/CELL),Math.floor(y/CELL)),clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
function resize(){const d=Math.min(devicePixelRatio||1,2);canvas.width=innerWidth*d;canvas.height=innerHeight*d;canvas.style.width=innerWidth+'px';canvas.style.height=innerHeight+'px';ctx.setTransform(d,0,0,d,0,0)}addEventListener('resize',resize);resize();
const swatches = document.getElementById('swatches');
function showColor(index) {
  Array.from(swatches.children).forEach((button, i) => {
    button.classList.toggle('selected', i === index);
    button.setAttribute('aria-pressed', String(i === index));
    button.disabled = Boolean(roomRole);
  });
  document.getElementById('colorName').textContent = colors[index].name;
}
colors.forEach((color, index) => {
  const button = document.createElement('button');
  button.className = 'skin';
  button.title = color.name;
  button.style.background = color.main;
  button.setAttribute('aria-label', color.name);
  button.onclick = () => { selected = index; showColor(index); };
  swatches.append(button);
});
showColor(selected);
function owns(a,x,y){return inside(x,y)&&grid[idx(x,y)]===a.id}
const territoryLayer = document.createElement('canvas');
territoryLayer.width = W;
territoryLayer.height = H;
const tiles = territoryLayer.getContext('2d');
let territoryDirty = true;
function drawTerritory() {
  if (territoryDirty) {
    tiles.clearRect(0, 0, W, H);
    const owners = new Map(actors.map(actor => [actor.id, actor.color]));
    for (let cell = 0; cell < N; cell++) {
      const color = owners.get(grid[cell]);
      if (!color) continue;
      const x = (cell % cols) * CELL;
      const y = Math.floor(cell / cols) * CELL;
      tiles.fillStyle = color.main;
      tiles.fillRect(x, y, CELL, CELL);
      if (grid[cell + cols] !== grid[cell]) {
        tiles.fillStyle = color.dark;
        tiles.fillRect(x, y + CELL - 2, CELL, 2);
      }
    }
    territoryDirty = false;
  }
  ctx.drawImage(territoryLayer, 0, 0);
}
function setCell(k,value){if(grid[k]!==value){grid[k]=value;territoryDirty=true;if(roomRole==='host')gridChanges.add(k)}}
function stamp(a,x,y,r){const x0=Math.floor((x-r)/CELL),x1=Math.floor((x+r)/CELL),y0=Math.floor((y-r)/CELL),y1=Math.floor((y+r)/CELL);for(let gy=y0;gy<=y1;gy++)for(let gx=x0;gx<=x1;gx++){if(!inside(gx,gy))continue;const px=(gx+.5)*CELL,py=(gy+.5)*CELL;if((px-x)**2+(py-y)**2<=r*r)setCell(idx(gx,gy),a.id)}}
function spawn(id,x,y,color,name,isPlayer=false){const a={id,x,y,angle:Math.random()*Math.PI*2,color,name,isPlayer,remote:false,alive:true,trail:[],trailSet:new Set(),homeX:x,homeY:y,turn:0,aiAngle:Math.random()*Math.PI*2,aiTimer:0,aiMode:0,score:0,flash:0};actors.push(a);stamp(a,x,y,49);return a}
function setup(preview = false){actors=[];grid.fill(-1);particles=[];popups=[];kills=0;elapsed=0;mouse.active=false;const spots=[[850,560],[300,200],[1400,240],[250,560],[1400,560],[280,900],[840,910],[1430,890],[560,420],[1100,400],[550,740],[1120,730],[1180,520],[90,300],[1600,800],[850,90],[80,800],[1600,300]];const botColors=colors.filter((_,index)=>index!==selected);for(let i=0;i<spots.length;i++){const c=botColors[i-1],n=botNames[i%botNames.length];if(i===0)player=spawn(0,spots[i][0],spots[i][1],colors[selected],document.getElementById('nickname').value.trim()||'Rookie',true);else spawn(i,...spots[i],c,n)}player.angle=0;player.color=colors[selected];player.name=document.getElementById('nickname').value.trim()||'Rookie';cam.x=player.x;cam.y=player.y;cam.z=1;document.getElementById('hud').classList.add('show');document.getElementById('leaderboard').classList.add('show');document.getElementById('controls').classList.add('show');state='play';document.getElementById('pauseVeil').classList.add('hidden');document.getElementById('veil').classList.add('hide');if(!preview)prepareRound();}
function showPause(){const box=document.getElementById('pauseVeil'),local=!!roomRole&&state==='play'&&!!player?.paused;box.classList.toggle('local-pause',local);box.classList.toggle('hidden',!(state==='pause'||local));document.getElementById('pauseTitle').textContent=local?'TRAIL PAUSED':'PAUSED';document.getElementById('pauseCopy').textContent=local?'Your player is stopped. The room keeps running.':'The arena is paused. Resume or return to the menu.'}
const byId = id => document.getElementById(id);
const replayVotes = new Set();

function showScreen(id) {
  for (const panel of ['titlePanel', 'startPanel', 'overPanel']) {
    byId(panel).classList.toggle('hidden', panel !== id);
  }
  byId('veil').classList.remove('hide');
}

function returnToMenu() {
  const peer = roomPeer;
  roomPeer = null;
  roomRole = '';
  roomStarted = false;
  roomConnections.clear();
  roomRoster = [];
  replayVotes.clear();
  if (peer) peer.destroy();
  keys.clear();
  byId('joinCode').value = '';
  for (const id of ['play', 'createRoom', 'joinRoom']) byId(id).disabled = false;
  byId('play').querySelector('span').textContent = 'SOLO RUN';
  byId('copyInvite').disabled = true;
  byId('roomDisplay').classList.add('hidden');
  roomMessage('Rooms support up to 8 players.');
  setup(true);
  byId('roundCue').hidden = true;
  showColor(selected);
  state = 'menu';
  cam.x = W / 2;
  cam.y = H / 2;
  for (const id of ['hud', 'controls', 'leaderboard']) byId(id).classList.remove('show');
  showScreen('titlePanel');
  byId('enterGame').focus();
}

function startRoomRound() {
  replayVotes.clear();
  setupRoomMatch();
  for (const [id, connection] of roomConnections) {
    if (connection.open) connection.send({type:'start', players:roomRoster, localId:id});
  }
  broadcastSnapshot(true);
}

function replayStatus(message) {
  byId('replayStatus').hidden = false;
  byId('replayStatus').textContent = message;
}

function checkRematch() {
  if (state !== 'over' || roomRole !== 'host' || !replayVotes.has(localRoomId)) return;
  if (roomConnections.size === 0) {
    roomStarted = false;
    state = 'lobby';
    showScreen('startPanel');
    roomRosterView();
    roomMessage('Invite another runner with the same room code.');
    return;
  }
  if (roomRoster.every(member => replayVotes.has(member.id))) startRoomRound();
  else replayStatus('Waiting for the other runners to choose.');
}

function replay() {
  if (!roomRole) {
    byId('overPanel').classList.add('hidden');
    setup();
    return;
  }
  byId('again').disabled = true;
  if (roomRole === 'host') {
    replayVotes.add(localRoomId);
    checkRematch();
  } else {
    const host = roomConnections.get('host');
    if (host?.open) {
      host.send({type:'replay'});
      replayStatus('Ready for another run. Waiting for the room.');
    } else replayStatus('The room has closed.');
  }
}
function roomMessage(text){document.getElementById('roomNote').textContent=text}
function playerName(){return document.getElementById('nickname').value.trim().slice(0,14)||'Rookie'}
function roomColorIndex(a){return colors.indexOf(a.color)}
function roomRosterView(){const own=roomRoster.find(member=>member.id===localRoomId);if(own)showColor(own.color);const display=document.getElementById('roomDisplay');display.classList.remove('hidden');document.getElementById('roomCodeText').textContent=roomCode;document.getElementById('roomPlayersText').textContent=roomRoster.length+'/8 | '+roomRoster.map(p=>p.name).join(', ');const host=document.getElementById('createRoom'),join=document.getElementById('joinRoom'),copy=document.getElementById('copyInvite');if(roomRole==='host'&&!roomStarted){document.getElementById('play').querySelector('span').textContent='START ROOM';document.getElementById('play').disabled=roomRoster.length<2;copy.disabled=false;roomMessage('Room '+roomCode+' | '+roomRoster.length+'/8 players. Share the code, then start.')}else if(roomRole==='guest'&&!roomStarted){document.getElementById('play').querySelector('span').textContent='WAITING FOR HOST';document.getElementById('play').disabled=true;roomMessage('Connected to '+roomCode+' | waiting for the host.')}else{copy.disabled=true}host.disabled=!!roomRole;join.disabled=!!roomRole}
function broadcastRoom(message){for(const c of roomConnections.values())if(c&&c.open)c.send(message)}
function rosterPacket(){const players=roomRoster.map(p=>({id:p.id,name:p.name,color:p.color}));for(const [id,c] of roomConnections)if(c.open)c.send({type:'roster',code:roomCode,players,localId:id})}
function acceptRoomConnection(conn){if(roomStarted||roomConnections.size>=7){conn.close();return}let id=1;while(roomConnections.has(id))id++;roomConnections.set(id,conn);conn.on('data',data=>{if(!data||typeof data!=='object')return;if(roomConnections.get(id)!==conn)return;if(data.type==='replay'&&roomStarted){replayVotes.add(id);checkRematch();return}if(data.type==='hello'){const existing=roomRoster.find(p=>p.id===id);if(!existing){roomRoster.push({id,name:String(data.name||'Guest').slice(0,14),color:roomColor(data.color|0)});rosterPacket();roomRosterView()} }else if(data.type==='input'&&roomStarted){const a=actors.find(o=>o.id===id);if(!a?.remote)return;a.roomInput={angle:Number.isFinite(Number(data.angle))?Number(data.angle):a.angle,turn:clamp(Number(data.turn)||0,-1,1),paused:!!data.paused};a.paused=!!data.paused}});conn.on('close',()=>{if(roomConnections.get(id)!==conn)return;roomConnections.delete(id);roomRoster=roomRoster.filter(member=>member.id!==id);replayVotes.delete(id);if(roomStarted){const a=actors.find(o=>o.id===id);if(a&&(state==='ready'||state==='play'))eliminate(a,null);checkRematch()}else{rosterPacket();roomRosterView()}});conn.on('error',()=>{});if(roomStarted)conn.close()}
function encodeGrid(){const out=new Uint8Array(N);for(let i=0;i<N;i++)out[i]=grid[i]+1;let bin='';for(let i=0;i<out.length;i+=8192)bin+=String.fromCharCode(...out.subarray(i,Math.min(i+8192,out.length)));return btoa(bin)}
function encodeChanges(){const data=new Uint8Array(gridChanges.size*3);let i=0;for(const k of gridChanges){data[i++]=k&255;data[i++]=k>>8;data[i++]=grid[k]+1}let bin='';for(let j=0;j<data.length;j+=8192)bin+=String.fromCharCode(...data.subarray(j,Math.min(j+8192,data.length)));gridChanges.clear();return btoa(bin)}
function broadcastSnapshot(full=false){if(roomRole!=='host')return;const packet={type:'snapshot',elapsed,players:actors.map(a=>({id:a.id,x:a.x,y:a.y,angle:a.angle,alive:a.alive,name:a.name,color:roomColorIndex(a),trail:a.trail})),cells:full?null:encodeChanges(),grid:full?encodeGrid():null,kills};gridChanges.clear();broadcastRoom(packet)}
function setupRoomMatch(){actors=[];grid.fill(-1);gridChanges.clear();particles=[];popups=[];kills=0;elapsed=0;roomSendTimer=0;mouse.active=false;const spots=[[850,560],[300,200],[1400,240],[250,560],[1400,560],[280,900],[840,910],[1430,890]];for(const p of roomRoster){const pos=spots[p.id%spots.length],a=spawn(p.id,pos[0],pos[1],colors[p.color],p.name,p.id===localRoomId);a.remote=p.id!==localRoomId;a.angle=(Math.atan2(H/2-a.y,W/2-a.x)+Math.PI*2)%(Math.PI*2);if(a.remote)a.roomInput={};if(p.id===localRoomId)player=a}cam.x=player.x;cam.y=player.y;cam.z=1;roomStarted=true;state='play';document.getElementById('pauseVeil').classList.add('hidden');document.getElementById('hud').classList.add('show');document.getElementById('leaderboard').classList.add('show');document.getElementById('controls').classList.add('show');document.getElementById('veil').classList.add('hide');document.getElementById('startPanel').classList.add('hidden');prepareRound();}
function createRoom(){if(!window.Peer){roomMessage('Could not load room networking. Check your internet connection.');return}if(roomPeer)roomPeer.destroy();roomRole='host';roomStarted=false;roomConnections=new Map();roomRoster=[];const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';roomCode=Array.from({length:6},()=>alphabet[Math.floor(Math.random()*alphabet.length)]).join('');localRoomId=0;roomRoster.push({id:0,name:playerName(),color:selected});roomMessage('Creating room '+roomCode+'...');const peer=new Peer(roomCode);roomPeer=peer;peer.on('open',()=>{if(roomPeer!==peer)return;roomMessage('Room '+roomCode+' ready | 1/8 players. Share the code, then start.');roomRosterView()});peer.on('connection',acceptRoomConnection);peer.on('error',e=>{if(roomPeer!==peer)return;if(e.type==='unavailable-id'){roomRole='';roomMessage('That code is already in use. Create a room again.')}else{roomRole='';roomMessage('Room connection failed. Check your internet and try again.')}document.getElementById('play').disabled=false;document.getElementById('createRoom').disabled=false;document.getElementById('joinRoom').disabled=false;document.getElementById('play').querySelector('span').textContent='SOLO RUN'});document.getElementById('copyInvite').disabled=true;document.getElementById('play').querySelector('span').textContent='CONNECTING...';document.getElementById('play').disabled=true}
function joinRoom(){const code=document.getElementById('joinCode').value.trim().toUpperCase();if(!/^[A-Z0-9]{6}$/.test(code)){roomMessage('Enter the 6-character room code.');return}if(!window.Peer){roomMessage('Could not load room networking. Check your internet connection.');return}roomRole='guest';roomStarted=false;roomCode=code;localRoomId=-1;roomConnections=new Map();roomMessage('Connecting to '+code+'...');document.getElementById('joinRoom').disabled=true;const peer=new Peer();roomPeer=peer;let settled=false;const fail=msg=>{if(settled||roomPeer!==peer)return;settled=true;roomRole='';roomConnections.clear();roomMessage(msg);document.getElementById('joinRoom').disabled=false;try{peer.destroy()}catch{} };peer.on('open',()=>{if(roomPeer!==peer)return;const conn=peer.connect(code,{reliable:true});roomConnections.set('host',conn);const timer=setTimeout(()=>fail('No response from that room. Check the code and try again.'),10000);conn.on('open',()=>{clearTimeout(timer);settled=true;conn.send({type:'hello',name:playerName(),color:selected});roomMessage('Connected. Waiting for the host...')});conn.on('data',data=>{if(roomPeer!==peer)return;if(data?.type==='roster'){roomRoster=data.players||[];roomCode=data.code||code;localRoomId=data.localId;roomRosterView()}else if(data?.type==='start'){roomRoster=data.players||roomRoster;localRoomId=data.localId;setupRoomMatch()}else if(data?.type==='go'&&state==='ready'){releaseRound()}else if(data?.type==='snapshot'&&roomStarted){if(data.grid){territoryDirty=true;const raw=atob(data.grid),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);for(let i=0;i<N;i++)grid[i]=bytes[i]-1}else if(data.cells){territoryDirty=true;const raw=atob(data.cells);for(let i=0;i+2<raw.length;i+=3){const k=raw.charCodeAt(i)|(raw.charCodeAt(i+1)<<8);if(k<N)grid[k]=raw.charCodeAt(i+2)-1}}for(const p of data.players){let a=actors.find(o=>o.id===p.id);if(!a){a=spawn(p.id,p.x,p.y,colors[p.color],p.name,p.id===localRoomId);a.remote=true}a.targetX=p.x;a.targetY=p.y;a.targetAngle=p.angle;a.alive=p.alive;a.name=p.name;a.color=colors[p.color];a.trail=p.trail||[]}elapsed=data.elapsed||0;kills=data.kills||0}else if(data?.type==='over'){const outcome=data.winnerId===null?'tie':data.winnerId===localRoomId?'win':'loss';finishMatch(outcome,outcome==='win'?'You are the room champion!':data.reason,area(player)*100/N)}});conn.on('close',()=>{if(roomPeer!==peer)return;if(state==='over'){byId('again').disabled=true;replayStatus('The host has closed the room.');return}if(roomRole==='guest'&&(state==='play'||state==='ready'))finishMatch('loss','The host left the room.');else if(roomRole==='guest'&&!roomStarted){roomRole='';showColor(selected);roomMessage('The room closed before the match started.');document.getElementById('joinRoom').disabled=false;document.getElementById('createRoom').disabled=false;document.getElementById('play').disabled=false;document.getElementById('play').querySelector('span').textContent='SOLO RUN';document.getElementById('roomDisplay').classList.add('hidden')}});conn.on('error',()=>fail('Could not join that room. Check the code and try again.'))});peer.on('error',e=>fail(e.type==='peer-unavailable'?'Room not found. Check the code and try again.':'Could not connect. Check your internet and try again.'))}
function area(a){let c=0;for(let i=0;i<N;i++)if(grid[i]===a.id)c++;return c}
function startTrail(a){a.trail=[{x:a.x,y:a.y}];a.trailSet.clear();a.lastTrailCell=cellAt(a.x,a.y);a.trailSet.add(a.lastTrailCell)}function markTrail(a,x,y){const gx=Math.floor(x/CELL),gy=Math.floor(y/CELL);if(!inside(gx,gy))return false;const k=idx(gx,gy);if(grid[k]===a.id)return 'home';if(a.trailSet.has(k)){if(a.lastTrailCell===k)return false;eliminate(a,null);return 'self'}a.trailSet.add(k);a.lastTrailCell=k;a.trail.push({x,y});return false}
function complete(a){if(!a.trail.length)return;const poly=a.trail;if(poly.length<3){a.trail=[];a.trailSet.clear();a.lastTrailCell=-1;return}let minX=W,maxX=0,minY=H,maxY=0;for(const p of poly){minX=Math.min(minX,p.x);maxX=Math.max(maxX,p.x);minY=Math.min(minY,p.y);maxY=Math.max(maxY,p.y)}const x0=clamp(Math.floor(minX/CELL),0,cols-1),x1=clamp(Math.ceil(maxX/CELL),0,cols-1),y0=clamp(Math.floor(minY/CELL),0,rows-1),y1=clamp(Math.ceil(maxY/CELL),0,rows-1);let gained=0;for(let gy=y0;gy<=y1;gy++)for(let gx=x0;gx<=x1;gx++){const px=(gx+.5)*CELL,py=(gy+.5)*CELL;let hit=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const p=poly[i],q=poly[j];if(((p.y>py)!==(q.y>py))&&px<(q.x-p.x)*(py-p.y)/(q.y-p.y)+p.x)hit=!hit}const k=idx(gx,gy);if(hit&&grid[k]!==a.id){setCell(k,a.id);gained++}}for(const k of a.trailSet)setCell(k,a.id);if(gained>8){const pct=gained*100/N;popups.push({x:a.x,y:a.y,text:'+'+pct.toFixed(2)+'%',t:1});burst(a.x,a.y,a.color.main,12)}for(const rival of actors)if(rival.alive&&rival.id!==a.id&&area(rival)===0)eliminate(rival,a);a.trail=[];a.trailSet.clear();a.lastTrailCell=-1;}
function finishMatch(result,reason,playerPct=area(player)*100/N){if(state!=='play'&&state!=='ready')return;byId('roundCue').hidden=true;byId('again').disabled=false;byId('replayStatus').hidden=true;if(roomRole==='host')broadcastRoom({type:'over',result,reason,playerPct,winnerId:result==='tie'?null:(actors.filter(a=>a.alive).sort((a,b)=>area(b)-area(a))[0]?.id??-1)});state='over';document.getElementById('pauseVeil').classList.add('hidden');if(result==='win')confettiBurst();document.getElementById('resultEyebrow').textContent=result==='win'?'Arena champion':result==='tie'?'Dead even':'Round complete';document.getElementById('resultTitle').innerHTML=result==='win'?'YOU<br><span>WIN!</span>':result==='tie'?'IT’S A<br><span>TIE.</span>':'RUN<br><span>OVER.</span>';document.getElementById('resultDesc').textContent=reason;document.getElementById('finalScore').innerHTML=playerPct.toFixed(2)+'<small>% territory</small>';document.getElementById('finalKills').textContent=kills;document.getElementById('finalTime').textContent=timeText(elapsed);document.getElementById('veil').classList.remove('hide');document.getElementById('startPanel').classList.add('hidden');document.getElementById('overPanel').classList.remove('hidden');document.getElementById('hud').classList.remove('show');document.getElementById('leaderboard').classList.remove('show');document.getElementById('controls').classList.remove('show')}
function eliminate(a,killer){if(!a||!a.alive)return;const finalPct=area(a)*100/N;a.alive=false;burst(a.x,a.y,a.color.light,24);for(const pt of a.trail){if(Math.random()<.65)burst(pt.x,pt.y,a.color.main,1)}for(let i=0;i<N;i++)if(grid[i]===a.id)setCell(i,-1);if(killer&&killer.isPlayer){kills++;popups.push({x:killer.x,y:killer.y-18,text:'TAKEDOWN',t:1.2})}if(a.isPlayer&&roomRole!=='host')finishMatch('loss','Your trail was cut. Try another run.',finalPct)}
function burst(x,y,color,n){for(let i=0;i<n;i++){const an=Math.random()*Math.PI*2,sp=30+Math.random()*180;particles.push({x,y,vx:Math.cos(an)*sp,vy:Math.sin(an)*sp,life:.45+Math.random()*.55,color,size:2+Math.random()*4})}}
function confettiBurst(){if(reduceMotion.matches)return;const palette=['#46d79b','#ff806d','#6c9eff','#edbd4c','#ad82f1','#ffffff'];for(let i=0;i<120;i++){const el=document.createElement('i');el.className='confetti-piece';el.style.left=Math.random()*100+'vw';el.style.backgroundColor=palette[i%palette.length];el.style.width=6+Math.random()*6+'px';el.style.height=8+Math.random()*9+'px';el.style.setProperty('--dx',(Math.random()-.5)*260+'px');el.style.setProperty('--spin',360+Math.random()*1080+'deg');el.style.animationDuration=2.2+Math.random()*1.7+'s';el.style.animationDelay=Math.random()*.6+'s';el.addEventListener('animationend',()=>el.remove(),{once:true});document.body.appendChild(el)}}
function turnToward(a,target,max){let d=wrap(target-a.angle);a.angle+=clamp(d,-max,max)}
function aimAtCursor(a){const z=Math.min(innerWidth/W,innerHeight/H)*1.15*cam.z,wx=cam.x+(mouse.x-innerWidth/2)/z,wy=cam.y+(mouse.y-innerHeight/2)/z;return Math.atan2(wy-a.y,wx-a.x)}
function updateActor(a,dt){if(!a.alive||a.paused)return;const speed=(a.isPlayer||a.remote)?140:86;if(a.isPlayer){if(mouse.active)turnToward(a,aimAtCursor(a),4*dt);if(keys.has('a')||keys.has('arrowleft'))a.angle-=2.8*dt;if(keys.has('d')||keys.has('arrowright'))a.angle+=2.8*dt;}else if(a.remote){const input=a.roomInput||{};if(typeof input.angle==='number')turnToward(a,input.angle,2.8*dt);a.angle+=(input.turn||0)*2.8*dt}else{a.aiTimer-=dt;if(a.aiTimer<=0){a.aiTimer=1.3+Math.random()*2.5;a.aiAngle+=((Math.random()-.5)*1.8);if(a.trail.length&&Math.random()<.55){a.aiAngle=Math.atan2(a.homeY-a.y,a.homeX-a.x)}else if(Math.random()<.28){const p=actors.find(o=>o.isPlayer&&o.alive);if(p&&dist(p,a)<300)a.aiAngle=Math.atan2(p.y-a.y,p.x-a.x)}}turnToward(a,a.aiAngle,1.4*dt)}const ox=a.x,oy=a.y;a.x+=Math.cos(a.angle)*speed*dt;a.y+=Math.sin(a.angle)*speed*dt;if(a.x<12||a.y<12||a.x>W-12||a.y>H-12){eliminate(a,null);return}const steps=Math.max(1,Math.ceil(Math.hypot(a.x-ox,a.y-oy)/4));for(let i=1;i<=steps;i++){const x=ox+(a.x-ox)*i/steps,y=oy+(a.y-oy)*i/steps,k=cellAt(x,y);if(!inside(Math.floor(x/CELL),Math.floor(y/CELL))){eliminate(a,null);return}const rival=actors.find(o=>o.alive&&o.id!==a.id&&o.trailSet.has(k));if(rival){eliminate(rival,a);if(!a.alive)return}if(a.trail.length&&grid[k]===a.id){complete(a);break}if(grid[k]!==a.id){if(!a.trail.length)startTrail(a);const result=markTrail(a,x,y);if(result==='home'){complete(a);break}if(!a.alive)return}}if(a.trail.length){for(const other of actors){if(!other.alive||other.id===a.id)continue;if(other.trail.length&&dist(a,other)<10){if(a.isPlayer||other.isPlayer){const victim=other.trail.length>=a.trail.length?other:a;eliminate(victim,victim===a?other:a)}else if(Math.random()<.01)eliminate(other,a)}}}}
const keys=new Set;addEventListener('keydown',e=>{const k=e.key.toLowerCase();keys.add(k);if(k==='escape'){e.preventDefault();if(e.repeat)return;if(state==='play'){if(roomRole){player.paused=!player.paused;showPause()}else{state='pause';showPause()}}else if(state==='pause'){state='play';showPause()}return}if(state==='play'&&['arrowleft','arrowright'].includes(k))e.preventDefault()});addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));addEventListener('pointermove',e=>{mouse.x=e.clientX;mouse.y=e.clientY;mouse.active=true});addEventListener('blur',()=>keys.clear());
function timeText(s){s=Math.floor(s);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')}
function update(dt){if(state==='menu'){for(const a of actors)if(!a.isPlayer)updateActor(a,dt)}if(state==='play'){if(roomRole!=='guest')elapsed+=dt;if(roomRole!=='guest')for(const a of actors)updateActor(a,dt);else for(const a of actors)if(a.alive&&Number.isFinite(a.targetX)){const f=1-Math.exp(-14*dt);a.x+=(a.targetX-a.x)*f;a.y+=(a.targetY-a.y)*f;a.angle+=wrap(a.targetAngle-a.angle)*f}if(roomRole==='host'){roomSendTimer+=dt;if(roomSendTimer>=.05){roomSendTimer=0;broadcastSnapshot()}}if(roomRole==='guest'&&roomPeer&&roomPeer.open&&player){roomSendTimer+=dt;if(roomSendTimer>=.05){roomSendTimer=0;const aim=mouse.active?aimAtCursor(player):player.angle,turn=(keys.has('a')||keys.has('arrowleft')?-1:0)+(keys.has('d')||keys.has('arrowright')?1:0);const link=roomConnections.get('host');if(link&&link.open)link.send({type:'input',angle:aim,turn,paused:!!player.paused})}}const alive=actors.filter(a=>a.alive);if(state==='play'&&roomRole==='') {if(!alive.some(a=>a.isPlayer))finishMatch('loss','Your trail was cut. Try another run.');if(state==='play'&&alive.length===1&&alive[0]===player)finishMatch('win','You are the last player standing!')}if(state==='play'&&roomRole==='host'&&alive.length===0)finishMatch('loss','Everyone has been eliminated.');if(state==='play'&&roomRole==='host'&&alive.length===1)finishMatch(alive[0]===player?'win':'loss',alive[0]===player?'You are the last player standing!':'A rival is the last player standing.');if(state==='play'&&roomRole==='guest'&&!player.alive)finishMatch('loss','Your trail was cut. Try another run.');if(state==='play'&&elapsed>=ROUND_SECONDS){const scores=alive.map(a=>({a,s:area(a)})).sort((a,b)=>b.s-a.s),best=scores[0]?.s||0,tied=scores.filter(x=>x.s===best).length>1;const result=tied&&area(player)===best?'tie':area(player)===best?'win':'loss';finishMatch(result,result==='win'?'Time is up, and you claimed the most territory.':result==='tie'?'Time is up, and the lead is tied.':'Time is up, and a rival claimed more territory.')}cam.x+=(player.x-cam.x)*(1-Math.exp(-5*dt));cam.y+=(player.y-cam.y)*(1-Math.exp(-5*dt));const target=clamp(1-(area(player)*100/N)*.009,.76,1);cam.z+=(target-cam.z)*(1-Math.exp(-1.5*dt));updateTerritoryScore(area(player));document.getElementById('kills').textContent=kills;document.getElementById('timer').textContent=timeText(Math.max(0,ROUND_SECONDS-elapsed));document.getElementById('online').textContent=alive.length;const ranked=alive.map(a=>({a,s:area(a)})).sort((a,b)=>b.s-a.s);document.getElementById('rank').textContent='#'+(ranked.findIndex(x=>x.a===player)+1);document.getElementById('lbrows').innerHTML=ranked.slice(0,5).map(({a,s})=>`<div class="lb-row ${a.isPlayer?'me':''}"><i class="swatch" style="background:${a.color.main}"></i><span>${escapeHtml(a.name)}</span><strong>${(s*100/N).toFixed(1)}%</strong></div>`).join('')}
for(const p of particles){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=Math.pow(.04,dt);p.vy*=Math.pow(.04,dt);p.life-=dt}particles=particles.filter(p=>p.life>0);for(const p of popups)p.t-=dt;popups=popups.filter(p=>p.t>0)}function escapeHtml(s){return s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function render(t){const vw=innerWidth,vh=innerHeight;ctx.clearRect(0,0,vw,vh);ctx.fillStyle='#eeecf2';ctx.fillRect(0,0,vw,vh);const z=state==='menu'?Math.min(vw/W,vh/H)*.88:Math.min(vw/W,vh/H)*1.15*cam.z,ox=vw/2-cam.x*z,oy=vh/2-cam.y*z;ctx.save();ctx.translate(ox,oy);ctx.scale(z,z);
// soft dot-paper arena
ctx.fillStyle='#f3f0e8';ctx.fillRect(0,0,W,H);ctx.fillStyle='#ded9e6';for(let y=20;y<H;y+=32)for(let x=20;x<W;x+=32){ctx.beginPath();ctx.arc(x,y,.8,0,Math.PI*2);ctx.fill()}
// arena edge
ctx.save();ctx.shadowColor='#244b371c';ctx.shadowBlur=25;ctx.strokeStyle='#d3cedd';ctx.lineWidth=3;ctx.strokeRect(1.5,1.5,W-3,H-3);ctx.restore();
// territories as paper tiles with a soft lower edge
drawTerritory();
for(const a of actors){if(!a.alive||!a.trail.length)continue;ctx.beginPath();ctx.moveTo(a.trail[0].x,a.trail[0].y);for(let i=1;i<a.trail.length-1;i++){const p=a.trail[i],n=a.trail[i+1];ctx.quadraticCurveTo(p.x,p.y,(p.x+n.x)/2,(p.y+n.y)/2)}const end=a.trail[a.trail.length-1];ctx.lineTo(end.x,end.y);ctx.lineTo(a.x,a.y);ctx.lineCap='round';ctx.lineJoin='round';ctx.globalAlpha=1;ctx.shadowColor=a.color.main;ctx.shadowBlur=5;ctx.lineWidth=8;ctx.strokeStyle=a.color.dark;ctx.stroke();ctx.shadowBlur=0;ctx.lineWidth=5;ctx.strokeStyle=a.color.main;ctx.stroke();ctx.globalAlpha=1}
for(const a of actors){if(!a.alive)continue;const bob=Math.sin(t/180+a.id)*1.1;ctx.save();ctx.translate(a.x,a.y+bob);ctx.rotate(a.angle);ctx.shadowColor=a.color.dark+'66';ctx.shadowBlur=8;ctx.shadowOffsetY=3;ctx.fillStyle=a.color.dark;ctx.fillRect(-9,-8,18,18);ctx.shadowBlur=0;ctx.shadowOffsetY=0;ctx.fillStyle=a.color.main;ctx.fillRect(-9,-10,18,18);ctx.fillStyle=a.color.light;ctx.fillRect(-6,-7,5,4);ctx.fillStyle=a.color.dark;ctx.fillRect(2,-5,3,3);ctx.fillRect(2,1,3,3);ctx.restore();if(!a.isPlayer){ctx.font='10px "DM Mono",monospace';ctx.textAlign='center';ctx.fillStyle='#3d5146';ctx.fillText(a.name,a.x,a.y-17)}}
for(const p of particles){ctx.globalAlpha=clamp(p.life,0,1);ctx.fillStyle=p.color;ctx.fillRect(p.x,p.y,p.size,p.size)}ctx.globalAlpha=1;for(const p of popups){ctx.globalAlpha=clamp(p.t,0,1);ctx.textAlign='center';ctx.font='bold 15px "Space Grotesk",sans-serif';ctx.fillStyle='#fff';ctx.fillText(p.text,p.x,p.y-20+(1-p.t)*20);ctx.fillStyle='#1b4b35';ctx.fillText(p.text,p.x,p.y-22+(1-p.t)*20)}ctx.globalAlpha=1;
// outer map outline and unobtrusive center mark
ctx.strokeStyle='#ccc6d9';ctx.lineWidth=3;ctx.strokeRect(0,0,W,H);ctx.restore();}
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
let readyUntil = 0;

let displayedArea = 0;

function updateTerritoryScore(cells) {
  if (cells === displayedArea) return;
  if (cells > displayedArea && displayedArea > 0 && !reduceMotion.matches) {
    byId('score').animate(
      [{ transform: 'scale(1.08)', color: player.color.light }, { transform: 'scale(1)' }],
      { duration: 320, easing: 'ease-out' }
    );
  }
  displayedArea = cells;
  byId('score').innerHTML = (cells * 100 / N).toFixed(2) + '<small>%</small>';
}

function prepareRound() {
  state = 'ready';
  readyUntil = performance.now() + 950;
  const cue = byId('roundCue');
  cue.style.setProperty('--runner-color', player.color.main);
  cue.hidden = false;
  document.documentElement.style.setProperty('--runner-color', player.color.main);
  displayedArea = -1;
  updateTerritoryScore(area(player));
  byId('timer').textContent = timeText(ROUND_SECONDS);
  byId('online').textContent = actors.length;
  byId('rank').textContent = byId('lbrows').textContent = '';
  byId('kills').textContent = '0';
}

function releaseRound() {
  byId('roundCue').hidden = true;
  state = 'play';
  if (roomRole === 'host') broadcastRoom({type:'go'});
}

function frame(now){const dt=Math.min(.04,(now-last)/1000||0);last=now;
  if (state === 'ready' && roomRole !== 'guest' && now >= readyUntil) releaseRound();
  update(dt);render(now);raf=requestAnimationFrame(frame)}raf=requestAnimationFrame(frame);
document.getElementById('resumeButton').onclick=()=>{if(roomRole){player.paused=false}else if(state==='pause'){state='play'}showPause()};document.getElementById('menuButton').onclick=returnToMenu;
document.getElementById('play').onclick=()=>{if(roomRole==='host'&&!roomStarted){if(roomRoster.length<2)return;if(roomConnections.size!==roomRoster.length-1){roomMessage('Connecting players... try starting again in a moment.');return}startRoomRound();return}if(roomRole==='guest')return;roomRole='';roomStarted=false;document.getElementById('startPanel').classList.remove('hidden');document.getElementById('overPanel').classList.add('hidden');setup()};document.getElementById('createRoom').onclick=createRoom;document.getElementById('joinRoom').onclick=joinRoom;document.getElementById('copyInvite').onclick=async()=>{try{await navigator.clipboard.writeText(roomCode);roomMessage('Room code '+roomCode+' copied.')}catch{roomMessage('Share this room code: '+roomCode)}};document.getElementById('joinCode').addEventListener('input',e=>{e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'')});
byId('again').onclick = replay;
byId('resultHome').onclick = returnToMenu;
byId('setupBack').onclick = returnToMenu;
byId('enterGame').onclick = () => {
  showScreen('startPanel');
  byId('play').focus();
};
returnToMenu();
})();