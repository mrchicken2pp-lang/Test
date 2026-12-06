'use strict';
(() => {
  const canvas = document.getElementById('game');
  const scoreEl = document.getElementById('score');
  const sizeEl = document.getElementById('size');
  const timerEl = document.getElementById('timer');
  const overlay = document.getElementById('overlay');
  const titleEl = document.getElementById('overlayTitle');
  const textEl = document.getElementById('overlayText');
  const startButton = document.getElementById('startButton');
  const tip = document.getElementById('tip');
  const feed = document.getElementById('feed');
  const soundButton = document.getElementById('soundButton');

  if (!window.THREE) {
    textEl.textContent = '3D 引擎加载失败，请检查网络连接后刷新页面。';
    startButton.disabled = true;
    return;
  }
  const THREE = window.THREE;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace || THREE.SRGBColorSpace;
  renderer.setClearColor(0x9fc3c5);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fc3c5);
  scene.fog = new THREE.Fog(0x9fc3c5, 800, 2300);
  const camera = new THREE.PerspectiveCamera(48, 1, 1, 4000);
  camera.position.set(0, 620, 380);
  const hemi = new THREE.HemisphereLight(0xe4f6ff, 0x566044, 2.0); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffedcf, 3.2); sun.position.set(-450, 900, -250); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.left = -1100; sun.shadow.camera.right = 1100; sun.shadow.camera.top = 1100; sun.shadow.camera.bottom = -1100; sun.shadow.bias = -0.0004; scene.add(sun);
  const WORLD = { w: 2400, h: 1800 };
  const ROUND_SECONDS = 120;
  const COLORS = ['#e9ad67','#d8725c','#81b7a5','#8499c9','#e7d17c','#c68ab2','#e1e6e3'];
  let width = 0, height = 0, last = 0, running = false;
  let timeLeft = ROUND_SECONDS, score = 0, objects = [], bots = [], player;
  let pointer = { x: 0, y: 0, active: false };
  let keys = new Set(), feedTimeout, audioEnabled = false, audio;
  const rand = (min, max) => Math.random() * (max - min) + min;
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
  const mat = (color, roughness = .82) => new THREE.MeshStandardMaterial({ color, roughness });
  const groundMat = mat('#789477');

  function resize() {
    const rect = canvas.getBoundingClientRect(); width = rect.width; height = rect.height;
    renderer.setSize(width, height, false); camera.aspect = width / Math.max(height, 1); camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize); resize();

  function box(parent, x, y, z, sx, sy, sz, color, cast = true) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat(color));
    m.position.set(x, y + sy / 2, z); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m;
  }
  function buildCity() {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(WORLD.w, WORLD.h), groundMat);
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; ground.position.set(WORLD.w/2, -.8, WORLD.h/2); scene.add(ground);
    const roadMat = mat('#c8c3ae'), lineMat = mat('#efe5c3');
    for (let x = 0; x <= WORLD.w; x += 400) {
      const road = new THREE.Mesh(new THREE.BoxGeometry(68, .5, WORLD.h), roadMat); road.position.set(x, -.35, WORLD.h/2); road.receiveShadow = true; scene.add(road);
      for (let z = 25; z < WORLD.h; z += 45) box(scene, x, -.05, z, 2, .08, 18, '#f3e7c4', false);
    }
    for (let z = 0; z <= WORLD.h; z += 360) {
      const road = new THREE.Mesh(new THREE.BoxGeometry(WORLD.w, .5, 56), roadMat); road.position.set(WORLD.w/2, -.35, z); road.receiveShadow = true; scene.add(road);
      for (let x = 25; x < WORLD.w; x += 45) box(scene, x, -.05, z, 18, .08, 2, '#f3e7c4', false);
    }
    // Low buildings and planted courtyards create a recognizable 3D city grid.
    for (let bx = 90; bx < WORLD.w; bx += 400) for (let bz = 80; bz < WORLD.h; bz += 360) {
      const x = bx + 105, z = bz + 95;
      if (x > WORLD.w - 100 || z > WORLD.h - 90) continue;
      const colors = ['#d3b99a','#c8d0c3','#d8c8a9','#bfc9c7'];
      const w = rand(90, 142), d = rand(82, 130), h = rand(18, 54);
      const building = box(scene, x, 0, z, w, h, d, colors[Math.floor(rand(0, colors.length))]);
      building.position.x = x + rand(-30, 30); building.position.z = z + rand(-25, 25);
      box(scene, building.position.x, h, building.position.z, w * .72, 3, d * .72, '#778b87');
    }
    const border = new THREE.Mesh(new THREE.BoxGeometry(WORLD.w, 6, WORLD.h), new THREE.EdgesGeometry(new THREE.BoxGeometry(WORLD.w, 6, WORLD.h)), new THREE.LineBasicMaterial({ color: 0x38554d }));
    border.position.set(WORLD.w/2, 1, WORLD.h/2); scene.add(border);
  }
  buildCity();

  function makeObjectMesh(obj) {
    const group = new THREE.Group(); group.position.set(obj.x, 0, obj.y); scene.add(group);
    const c = obj.color;
    if (obj.shape === 'tree') {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(obj.r*.16, obj.r*.22, obj.r*1.1, 7), mat('#74543a)); trunk.position.y = obj.r*.55; trunk.castShadow = true; group.add(trunk);
      const crown = new THREE.Mesh(new THREE.SphereGeometry(obj.r, 9, 7), mat('#39754c)); crown.scale.y = .8; crown.position.y = obj.r*1.5; crown.castShadow = true; group.add(crown);
      const top = new THREE.Mesh(new THREE.SphereGeometry(obj.r*.68, 8, 6), mat('#599260)); top.position.set(-obj.r*.25, obj.r*1.85, 0); top.castShadow = true; group.add(top);
    } else if (obj.shape === 'car') {
      box(group, 0, 0, 0, obj.r*2.2, obj.r*.7, obj.r*1.2, c);
      box(group, 0, obj.r*.7, 0, obj.r*1.05, obj.r*.65, obj.r*.9, '#9cc9ce');
      for (const sx of [-1,1]) for (const sz of [-1,1]) { const wheel = new THREE.Mesh(new THREE.CylinderGeometry(obj.r*.22,obj.r*.22,obj.r*.16,10),mat('#252a2d')); wheel.rotation.z=Math.PI/2; wheel.position.set(sx*obj.r*.65,obj.r*.22,sz*obj.r*.54); group.add(wheel); }
      group.rotation.y = Math.round(obj.phase) % 2 ? Math.PI/2 : 0;
    } else if (obj.shape === 'house') {
      box(group,0,0,0,obj.r*1.45,obj.r*1.2,obj.r*1.4,'#dfc99e');
      const roof = new THREE.Mesh(new THREE.ConeGeometry(obj.r*1.25,obj.r*.85,4),mat(c)); roof.position.y=obj.r*1.55; roof.rotation.y=Math.PI/4; roof.castShadow=true; group.add(roof);
      box(group,0,0,obj.r*.45,obj.r*.36,obj.r*.72,obj.r*.12,'#805c47');
    } else if (obj.shape === 'person') {
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(obj.r*.23,obj.r*.5,3,7),mat(['#4c6781','#ce7655','#725486','#cfb77c'][Math.floor(obj.phase)%4])); body.position.y=obj.r*.5; body.castShadow=true; group.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(obj.r*.2,8,7),mat('#e2b891)); head.position.y=obj.r*1.05; group.add(head);
    } else if (obj.shape === 'lamp') {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(obj.r*.08,obj.r*.1,obj.r*1.6,8),mat('#51575a')); pole.position.y=obj.r*.8; pole.castShadow=true; group.add(pole);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(obj.r*.32,8,7),new THREE.MeshStandardMaterial({color:'#f1df9b',emissive:'#8b7134',emissiveIntensity:.6})); bulb.position.y=obj.r*1.7; group.add(bulb);
    } else {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(obj.r*.8,0),mat('#8d8e86')); rock.position.y=obj.r*.55; rock.scale.y=.7; rock.castShadow=true; group.add(rock);
    }
    obj.mesh = group;
  }

  function makeHole(color, initialRadius, isPlayer) {
    const group = new THREE.Group();
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(initialRadius*1.55,32),new THREE.MeshBasicMaterial({color:0x10131a,transparent:true,opacity:.35}));
    shadow.rotation.x=-Math.PI/2; shadow.position.y=.03; group.add(shadow);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(initialRadius*1.2,initialRadius*1.32,initialRadius*.3,40),mat(isPlayer?'#3c2532':color)); base.position.y=initialRadius*.12; base.receiveShadow=true; group.add(base);
    const cavity = new THREE.Mesh(new THREE.CylinderGeometry(initialRadius*.98,initialRadius*.82,initialRadius*.34,48),new THREE.MeshStandardMaterial({color:0x03040a,roughness:.22,metalness:.25})); cavity.position.y=initialRadius*.29; group.add(cavity);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(initialRadius,initialRadius*.18,12,48),new THREE.MeshStandardMaterial({color:isPlayer?0xffa64d:color,roughness:.3,metalness:.18,emissive:isPlayer?0x9a3e17:0x000000,emissiveIntensity:isPlayer?.32:0}));
    rim.rotation.x=Math.PI/2; rim.position.y=initialRadius*.43; rim.castShadow=true; group.add(rim);
    const inner = new THREE.Mesh(new THREE.TorusGeometry(initialRadius*.72,initialRadius*.055,8,40),mat(isPlayer?'#ffe5ae':'#ffffff'));
    inner.rotation.x=Math.PI/2; inner.position.y=initialRadius*.48; group.add(inner);
    if (isPlayer) {
      // Floating arrow and label make the player's own hole unmistakable.
      const marker = new THREE.Mesh(new THREE.ConeGeometry(initialRadius*.23,initialRadius*.42,3),new THREE.MeshBasicMaterial({color:0xffe6a3}));
      marker.position.set(0,initialRadius*1.25,-initialRadius*1.35); marker.rotation.x=.25; group.add(marker);
      const canvasLabel=document.createElement('canvas'); canvasLabel.width=256; canvasLabel.height=64;
      const c=canvasLabel.getContext('2d'); c.font='bold 34px sans-serif'; c.textAlign='center'; c.fillStyle='#fff4d8'; c.shadowColor='#50220c'; c.shadowBlur=8; c.fillText('你',128,44);
      const texture=new THREE.CanvasTexture(canvasLabel); const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthTest:false})); sprite.scale.set(initialRadius*1.5,initialRadius*.38,1); sprite.position.y=initialRadius*1.65; group.add(sprite);
    }
    group.userData.baseRadius=initialRadius; group.userData.isPlayer=isPlayer; scene.add(group); return group;
  }

  function makeWorld() {
    objects = [];
    const kinds=[{name:'小石块',min:4,max:7,points:2,shape:'rock'},{name:'行人',min:7,max:10,points:5,shape:'person'},{name:'路灯',min:9,max:13,points:8,shape:'lamp'},{name:'树木',min:12,max:17,points:12,shape:'tree'},{name:'汽车',min:16,max:22,points:20,shape:'car'},{name:'小屋',min:23,max:29,points:30,shape:'house'}];
    for(let i=0;i<390;i++){
      const x=rand(48,WORLD.w-48),y=rand(48,WORLD.h-48); if(x%400<64||y%360<55){i--;continue;}
      const n=Math.random(),kind=n<.34?kinds[0]:n<.53?kinds[1]:n<.69?kinds[2]:n<.84?kinds[3]:n<.96?kinds[4]:kinds[5];
      const obj={x,y,r:rand(kind.min,kind.max),points:kind.points,name:kind.name,shape:kind.shape,color:COLORS[Math.floor(rand(0,COLORS.length))],alive:true,phase:rand(0,Math.PI*2)};
      makeObjectMesh(obj); objects.push(obj);
    }
    if(player?.mesh) scene.remove(player.mesh); bots.forEach(b=>{if(b.mesh)scene.remove(b.mesh);});
    player={x:WORLD.w/2,y:WORLD.h/2,r:28,vx:0,vy:0,score:0,alive:true}; player.mesh=makeHole('#22202a',player.r,true);
    const names=['橘子汽水','小蓝洞','咕噜咕噜','黑洞同学'];
    bots=names.map((name,i)=>{const b={x:rand(140,WORLD.w-140),y:rand(130,WORLD.h-130),r:rand(22,27),vx:0,vy:0,targetX:0,targetY:0,color:['#ff8b58','#78b8ee','#bb92f2','#f2ca65'][i],name,score:0,think:0,alive:true}; b.targetX=b.x;b.targetY=b.y;b.mesh=makeHole(b.color,b.r,false);return b;});
  }
  function startGame(){ makeWorld();score=0;timeLeft=ROUND_SECONDS;running=true;scoreEl.textContent='0';sizeEl.textContent=Math.round(player.r);overlay.classList.add('hidden');tip.style.opacity='1';feed.innerHTML='';last=performance.now();requestAnimationFrame(loop); }
  startButton.addEventListener('click',startGame);
  function pointerPosition(e){const rect=canvas.getBoundingClientRect();pointer.x=e.clientX-rect.left;pointer.y=e.clientY-rect.top;pointer.active=true;}
  canvas.addEventListener('pointerdown',e=>{pointerPosition(e);canvas.setPointerCapture?.(e.pointerId);}); canvas.addEventListener('pointermove',pointerPosition); canvas.addEventListener('pointerleave',()=>{pointer.active=false;});
  window.addEventListener('keydown',e=>{const key=e.key.toLowerCase();if(['w','a','s','d','arrowup','arrowleft','arrowdown','arrowright'].includes(key)){keys.add(key);e.preventDefault();}}); window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
  function updatePlayer(dt){let dx=0,dy=0;if(keys.has('a')||keys.has('arrowleft'))dx--;if(keys.has('d')||keys.has('arrowright'))dx++;if(keys.has('w')||keys.has('arrowup'))dy--;if(keys.has('s')||keys.has('arrowdown'))dy++;if(dx||dy){const l=Math.hypot(dx,dy);dx/=l;dy/=l;}else if(pointer.active){const viewH=2*camera.position.y*Math.tan(THREE.MathUtils.degToRad(camera.fov/2));const tx=player.x+(pointer.x-width/2)*viewH/Math.max(height,1);const ty=player.y+(pointer.y-height/2)*viewH/Math.max(height,1);dx=tx-player.x;dy=ty-player.y;const l=Math.hypot(dx,dy);if(l>9){dx/=l;dy/=l;}else{dx=0;dy=0;}}const speed=250*Math.pow(28/player.r,.22);player.vx+=(dx*speed-player.vx)*Math.min(1,dt*5);player.vy+=(dy*speed-player.vy)*Math.min(1,dt*5);player.x=clamp(player.x+player.vx*dt,player.r,WORLD.w-player.r);player.y=clamp(player.y+player.vy*dt,player.r,WORLD.h-player.r);}
  function updateBots(dt){bots.forEach(bot=>{if(!bot.alive)return;bot.think-=dt;if(bot.think<=0){bot.think=rand(.7,1.8);let target=null,best=Infinity;for(const obj of objects){if(!obj.alive||obj.r>bot.r*.72)continue;const d=dist2(bot,obj);if(d<best&&d<380**2){best=d;target=obj;}}if(target){bot.targetX=target.x;bot.targetY=target.y;}else{bot.targetX=clamp(bot.x+rand(-300,300),50,WORLD.w-50);bot.targetY=clamp(bot.y+rand(-260,260),50,WORLD.h-50);}}const dx=bot.targetX-bot.x,dy=bot.targetY-bot.y,l=Math.hypot(dx,dy)||1,s=145*Math.pow(24/bot.r,.15);bot.vx+=(dx/l*s-bot.vx)*Math.min(1,dt*2.4);bot.vy+=(dy/l*s-bot.vy)*Math.min(1,dt*2.4);bot.x=clamp(bot.x+bot.vx*dt,bot.r,WORLD.w-bot.r);bot.y=clamp(bot.y+bot.vy*dt,bot.r,WORLD.h-bot.r);for(const obj of objects){if(!obj.alive||obj.r>bot.r*.69)continue;if(dist2(bot,obj)<(bot.r*.82)**2){obj.alive=false;obj.mesh.visible=false;bot.score+=obj.points;bot.r=Math.min(70,bot.r+Math.max(.22,obj.r*.035));}}});}
  function consume(){for(const obj of objects){if(!obj.alive||obj.r>player.r*.72)continue;if(dist2(player,obj)<(player.r*.79)**2){obj.alive=false;obj.mesh.visible=false;score+=obj.points;player.r=Math.min(96,player.r+Math.max(.35,obj.r*.055));showFeed(obj.name,obj.points);playPop();scoreEl.textContent=score.toLocaleString('zh-CN');sizeEl.textContent=Math.round(player.r);}}bots.forEach(bot=>{if(bot.alive&&player.r>bot.r*1.18&&dist2(player,bot)<(player.r*.76)**2){bot.alive=false;bot.mesh.visible=false;score+=100;player.r=Math.min(96,player.r+5);scoreEl.textContent=score.toLocaleString('zh-CN');sizeEl.textContent=Math.round(player.r);showFeed(`击败了 ${bot.name}`,100);playPop();}});}
  function showFeed(name,points){const item=document.createElement('div');item.className='feed-item';item.innerHTML=`吞掉了 <b>${name}</b>　+${points}`;feed.prepend(item);while(feed.children.length>3)feed.lastElementChild.remove();clearTimeout(feedTimeout);feedTimeout=setTimeout(()=>{if(feed.firstElementChild)feed.firstElementChild.remove();},2300);}
  function syncMeshes(){for(const obj of objects){if(obj.mesh)obj.mesh.visible=obj.alive;}for(const b of bots){b.mesh.visible=b.alive;b.mesh.position.set(b.x,0,b.y);const s=b.r/b.mesh.userData.baseRadius;b.mesh.scale.setScalar(s);}player.mesh.position.set(player.x,0,player.y);const ps=player.r/player.mesh.userData.baseRadius;player.mesh.scale.setScalar(ps);}
  function render(){syncMeshes();const target=new THREE.Vector3(player.x,0,player.y);camera.position.set(player.x,Math.max(420,player.r*15),player.y+Math.max(250,player.r*8));camera.lookAt(target);camera.updateMatrixWorld();renderer.render(scene,camera);}
  function loop(now){if(!running)return;const dt=Math.min((now-last)/1000,.04);last=now;timeLeft=Math.max(0,timeLeft-dt);updatePlayer(dt);updateBots(dt);consume();render();updateTimer();if(timeLeft<=0){endGame();return;}requestAnimationFrame(loop);}
  function updateTimer(){const t=Math.ceil(timeLeft),mm=String(Math.floor(t/60)).padStart(2,'0'),ss=String(t%60).padStart(2,'0');timerEl.textContent=`${mm}:${ss}`;timerEl.style.color=t<=15?'#ff7777':'';}
  function endGame(){running=false;const rank=1+bots.filter(b=>b.alive&&b.score>score).length;titleEl.innerHTML=rank===1?'你是<span>吞噬之王！</span>':'挑战<span>结束</span>';textEl.textContent=`本局得分 ${score.toLocaleString('zh-CN')}，黑洞尺寸 ${Math.round(player.r)}。${rank===1?'太棒了，整座城市都被你征服！':`你获得了第 ${rank} 名，再来一局冲击榜首吧！`}`;startButton.innerHTML='再玩一局 <span>↻</span>';overlay.classList.remove('hidden');}
  function playPop(){if(!audioEnabled)return;try{audio=audio||new(window.AudioContext||window.webkitAudioContext)();const osc=audio.createOscillator(),gain=audio.createGain();osc.type='sine';osc.frequency.setValueAtTime(420,audio.currentTime);osc.frequency.exponentialRampToValueAtTime(160,audio.currentTime+.09);gain.gain.setValueAtTime(.08,audio.currentTime);gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.1);osc.connect(gain);gain.connect(audio.destination);osc.start();osc.stop(audio.currentTime+.11);}catch(_){}}
  soundButton.addEventListener('click',()=>{audioEnabled=!audioEnabled;soundButton.classList.toggle('muted',!audioEnabled);soundButton.textContent=audioEnabled?'♫':'♪';});
  makeWorld();render();function idleRender(){if(!running){render();requestAnimationFrame(idleRender);}}requestAnimationFrame(idleRender);
})();
