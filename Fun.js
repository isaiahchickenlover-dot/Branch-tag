  // Multiplayer tag, bananas, bounce mushrooms, sounds and rumble
import * as THREE from 'three';
import {Peer} from 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/+esm';

export function startFun({scene, camera, renderer, hands, head, vel, rig, say, blob, limb, stretch, myPaint, getWorld}){
  // ---------- Room ----------
  const url = new URL(location.href);
  let room = url.searchParams.get('room') ??
    prompt('Room name (friends type the same one). Leave blank to play alone.') ?? '';
  room = room.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20);
  if (room) { url.searchParams.set('room', room); history.replaceState(null, '', url); }

  const myHue = Math.random();
  let myId = 'me', isHost = !room, hostLink = null, it = null, cool = 0;
  let players = {}, score = 0, boost = 0, wasIt = false, sendTimer = 0;
  let status = room ? 'Connecting...' : 'Solo';
  const links = {};
  const retry = () => { status = 'Reconnecting...'; setTimeout(() => location.reload(), 2000 + Math.random()*3000); };

  if (room) {
    const hostId = 'branchtag-v1-' + room;
    const host = new Peer(hostId);           // the first player in a room runs it
    host.on('open', id => { myId = id; isHost = true; status = ''; });
    host.on('connection', link => {
      link.on('data', d => { links[link.peer] = link; players[link.peer] = d; });
      link.on('close', () => { delete links[link.peer]; delete players[link.peer]; });
    });
    host.on('error', e => {
      if (e.type !== 'unavailable-id') { status = 'Connection problem: ' + e.type; return; }
      const guest = new Peer();              // room already exists, so join it
      guest.on('open', id => {
        myId = id;
        hostLink = guest.connect(hostId);
        hostLink.on('open', () => status = '');
        hostLink.on('data', d => ({players, it, cool} = d));
        hostLink.on('close', retry);
      });
      guest.on('error', retry);
    });
  }

  // ---------- Sounds and rumble ----------
  const audio = new AudioContext();
  addEventListener('pointerdown', () => audio.resume());
  renderer.xr.addEventListener('sessionstart', () => audio.resume());
  function beep(freq, time = 0.15){
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = freq; o.type = 'square';
    g.gain.setValueAtTime(0.08, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + time);
    o.connect(g).connect(audio.destination);
    o.start(); o.stop(audio.currentTime + time);
  }
  function rumble(ms){
    for (const s of renderer.xr.getSession()?.inputSources ?? [])
      s.gamepad?.hapticActuators?.[0]?.pulse(0.8, ms);
  }

  // ---------- Bananas and bounce mushrooms ----------
  const lambert = color => new THREE.MeshLambertMaterial({color});
  function mesh(geo, color, x,y,z){
    const m = new THREE.Mesh(geo, lambert(color)); m.position.set(x,y,z); scene.add(m); return m;
  }
  const bananas = [[-4.5,2.8,-4],[4.5,3.8,-3.5],[-9,2.8,-8],[9,4.8,-7],[-8,4.3,9],
    [-3,-28.1,-4],[9,-26.6,8], [-7,-58,0],[5,-54.2,-5],[0,-55.4,4]].map(([x,y,z]) => {
      const m = mesh(new THREE.TorusGeometry(0.2,0.07,8,16,Math.PI), 0xffe135, x,y,z);
      return {m, wait:0};
    });
  const pads = [[-6,0,0,9],[6,0,-2,9],[0,0,9,9],[-8,-30,-2,7],[0,-60,-4,6]].map(([x,y,z,power]) => {
    mesh(new THREE.CylinderGeometry(0.3,0.4,0.4,12), 0xfff1d0, x,y+0.2,z);
    mesh(new THREE.SphereGeometry(1,20,10,0,Math.PI*2,0,Math.PI/2), 0xe63973, x,y+0.3,z).scale.y = 0.4;
    return {pos:new THREE.Vector3(x,y,z), power};
  });

  // ---------- Other players ----------
  const avatars = {};
  function makeAvatar(hue){
    const fur = lambert(new THREE.Color().setHSL(hue, 0.7, 0.55));
    const tan = lambert(0xf2c48d), dark = lambert(0x1c2230);
    const root = new THREE.Group(), body = new THREE.Group(), face = new THREE.Group();
    scene.add(root); root.add(body, face);
    blob(body, fur, 0,0,0, 0.25,0.24,0.18);
    blob(face, fur, 0,0,0, 0.2,0.2,0.19);
    blob(face, tan, 0,-0.06,-0.16, 0.13,0.09,0.08);
    for (const s of [-1,1]) {
      blob(face, tan, s*0.22,0.04,0, 0.08,0.09,0.035);
      blob(face, dark, s*0.07,0.04,-0.18, 0.03,0.035,0.02);
    }
    const arms = [limb(root, fur), limb(root, fur)];
    const paws = [blob(root, fur, 0,0,0, 0.13,0.13,0.13), blob(root, fur, 0,0,0, 0.13,0.13,0.13)];
    return {root, body, face, arms, paws, fur, hue};
  }
  function drawOthers(){
    for (const id in avatars)
      if (!players[id] || id === myId) { scene.remove(avatars[id].root); delete avatars[id]; }
    for (const [id, p] of Object.entries(players)) {
      if (id === myId) continue;
      const a = avatars[id] ??= makeAvatar(p.hue);
      a.face.position.fromArray(p.head); a.face.rotation.y = p.yaw;
      a.body.position.fromArray(p.head); a.body.position.y -= 0.45; a.body.rotation.y = p.yaw;
      p.hands.forEach((h,i) => {
        a.paws[i].position.fromArray(h);
        const shoulder = new THREE.Vector3(i ? 0.22 : -0.22, -0.35, 0)
          .applyAxisAngle(a.root.up, p.yaw).add(a.face.position);
        stretch(a.arms[i], shoulder, a.paws[i].position);
      });
      if (id === it) a.fur.color.set(0xff2211); else a.fur.color.setHSL(a.hue, 0.7, 0.55);
    }
  }

  // ---------- Tag rules (decided by the host) ----------
  const vec = a => new THREE.Vector3().fromArray(a);
  function referee(dt){
    const ids = Object.keys(players);
    if (ids.length < 2) { it = null; return; }
    if (!players[it]) { it = ids[Math.floor(Math.random()*ids.length)]; cool = 5; }
    cool = Math.max(0, cool - dt);
    if (cool > 0) return;
    const chaser = players[it];
    const reach = [chaser.head, ...chaser.hands].map(vec);
    const caught = ids.find(id => {
      if (id === it || players[id].world !== chaser.world) return false;
      const top = vec(players[id].head), low = top.clone(); low.y -= 0.45;
      return reach.some(r => r.distanceTo(top) < 0.5 || r.distanceTo(low) < 0.5);
    });
    if (caught) { it = caught; cool = 3; }
  }

  // ---------- Every frame ----------
  const clock = new THREE.Clock();
  scene.onBeforeRender = () => {
    const dt = Math.min(clock.getDelta(), 0.05);
    const yaw = new THREE.Euler().setFromQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()), 'YXZ').y;
    const me = {hue:myHue, world:getWorld(), yaw, head:head.toArray(),
      hands:hands.map(h => h.mesh.position.toArray())};

    sendTimer += dt;
    if (isHost) { players[myId] = me; referee(dt); }
    if (sendTimer > 0.05) {
      sendTimer = 0;
      if (isHost) for (const l of Object.values(links)) { if (l.open) l.send({players, it, cool}); }
      else if (hostLink?.open) hostLink.send(me);
    }
    drawOthers();

    const mine = [head, ...hands.map(h => h.mesh.position)];
    for (const b of bananas) {
      b.wait -= dt; b.m.visible = b.wait <= 0; b.m.rotation.y += dt*2;
      if (b.m.visible && mine.some(p => p.distanceTo(b.m.position) < 0.6)) {
        b.wait = 12; boost = 6; beep(880); rumble(80);
      }
    }
    for (const p of pads)
      if (Math.hypot(head.x-p.pos.x, head.z-p.pos.z) < 1.1 && head.y > p.pos.y &&
          head.y-p.pos.y < 1.3 && vel.y <= 0.5) { vel.y = p.power; beep(220, 0.3); rumble(120); }
    boost -= dt;
    if (boost > 0) { rig.position.x += vel.x*dt*0.4; rig.position.z += vel.z*dt*0.4; }

    const amIt = it === myId, total = Object.keys(players).length;
    if (amIt !== wasIt) { wasIt = amIt; beep(amIt ? 150 : 660, 0.4); rumble(300); }
    myPaint.color.setHSL(amIt ? 0 : myHue, amIt ? 1 : 0.7, 0.55);
    if (total > 1 && !amIt && cool <= 0) score += dt;

    const role = total < 2 ? 'Waiting for friends' : amIt ? "You're IT!" : 'RUN!';
    say(status || `${role}  ${Math.floor(score)}pts  ${total}P${boost > 0 ? '  BOOST' : ''}`);
  };
}
