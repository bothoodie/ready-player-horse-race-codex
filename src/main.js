import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const HORSE_URL = './assets/Horse.glb';
const canvas = document.querySelector('#race-canvas');
const loadingEl = document.querySelector('#loading');
const phaseEl = document.querySelector('#race-phase');
const timeEl = document.querySelector('#race-time');
const leaderboardEl = document.querySelector('#leaderboard');
const restartButton = document.querySelector('#restart-button');
const cameraButtons = document.querySelector('#camera-buttons');

const track = {
  radiusX: 96,
  radiusZ: 56,
  laneSpacing: 6.2,
  lanes: 6,
};

const racers = [
  { name: 'Arc Flash', color: 0x58f5ff, lane: 0 },
  { name: 'Redline Halo', color: 0xff516d, lane: 1 },
  { name: 'Volt Mirage', color: 0xffce5c, lane: 2 },
  { name: 'Ghost Circuit', color: 0xa879ff, lane: 3 },
  { name: 'Chrome Comet', color: 0x9dff84, lane: 4 },
  { name: 'Bitstream', color: 0xffffff, lane: 5 },
];

const race = {
  lapDistance: Math.PI * (3 * (track.radiusX + track.radiusZ) - Math.sqrt((3 * track.radiusX + track.radiusZ) * (track.radiusX + 3 * track.radiusZ))),
  laps: 3,
  elapsed: 0,
  countdown: 2.4,
  running: false,
  finished: false,
  winner: null,
  selectedCamera: 'auto',
  activeCamera: 'drone',
  cameraCutTimer: 0,
  cameraTarget: new THREE.Vector3(),
};

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x050814, 0.007);

const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.1, 1600);
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0x03060d, 1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const clock = new THREE.Clock();
const mixers = [];
const animatedMaterials = [];
const cameraPosition = new THREE.Vector3(0, 120, 150);
const cameraLookAt = new THREE.Vector3();
const tempVecA = new THREE.Vector3();
const tempVecB = new THREE.Vector3();
const tempVecC = new THREE.Vector3();

initScene();
loadHorse();
bindUi();
renderer.setAnimationLoop(animate);

function initScene() {
  scene.add(new THREE.HemisphereLight(0x4bdcff, 0x120613, 2.1));

  const key = new THREE.DirectionalLight(0xffffff, 2.8);
  key.position.set(-58, 100, 48);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -180;
  key.shadow.camera.right = 180;
  key.shadow.camera.top = 180;
  key.shadow.camera.bottom = -180;
  scene.add(key);

  const magenta = new THREE.PointLight(0xff3f72, 80, 120);
  magenta.position.set(120, 42, -72);
  scene.add(magenta);

  const cyan = new THREE.PointLight(0x58f5ff, 120, 150);
  cyan.position.set(-105, 46, 84);
  scene.add(cyan);

  createSkyDome();
  createTrack();
  createArena();
  createLightRibbon();
}

function createSkyDome() {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(420, 48, 24),
    new THREE.MeshBasicMaterial({
      color: 0x071022,
      side: THREE.BackSide,
      transparent: true,
      opacity: 1,
    }),
  );
  scene.add(sky);

  const starGeometry = new THREE.BufferGeometry();
  const starCount = 800;
  const positions = new Float32Array(starCount * 3);

  for (let i = 0; i < starCount; i += 1) {
    const radius = 150 + Math.random() * 250;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(THREE.MathUtils.randFloatSpread(1));
    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = 24 + Math.abs(radius * Math.cos(phi));
    positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
  }

  starGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const stars = new THREE.Points(
    starGeometry,
    new THREE.PointsMaterial({
      color: 0xa9f7ff,
      size: 0.9,
      transparent: true,
      opacity: 0.72,
    }),
  );
  scene.add(stars);
}

function createTrack() {
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(210, 160),
    new THREE.MeshStandardMaterial({
      color: 0x061019,
      roughness: 0.72,
      metalness: 0.18,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const trackBuffer = track.laneSpacing * (track.lanes / 2 + 0.85);
  const trackShape = new THREE.Shape();
  addEllipsePath(trackShape, 0, 0, track.radiusX + trackBuffer, track.radiusZ + trackBuffer * 0.62, false);
  const hole = new THREE.Path();
  addEllipsePath(hole, 0, 0, track.radiusX - trackBuffer, track.radiusZ - trackBuffer * 0.62, true);
  trackShape.holes.push(hole);

  const trackMesh = new THREE.Mesh(
    new THREE.ShapeGeometry(trackShape, 96),
    new THREE.MeshStandardMaterial({
      color: 0x141924,
      roughness: 0.42,
      metalness: 0.58,
      emissive: 0x07111a,
      emissiveIntensity: 0.25,
    }),
  );
  trackMesh.rotation.x = -Math.PI / 2;
  trackMesh.position.y = 0.04;
  trackMesh.receiveShadow = true;
  scene.add(trackMesh);

  for (let lane = 0; lane <= track.lanes; lane += 1) {
    const laneRadiusX = laneRadius(lane - 0.5).x;
    const laneRadiusZ = laneRadius(lane - 0.5).z;
    const color = lane % 2 === 0 ? 0x58f5ff : 0xff516d;
    const line = createEllipseTube(laneRadiusX, laneRadiusZ, color, lane === 0 || lane === track.lanes ? 0.9 : 0.5);
    line.position.y = 0.18 + lane * 0.006;
    scene.add(line);
  }

  const finish = new THREE.Group();
  const finishMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffce5c,
    emissiveIntensity: 1.1,
    roughness: 0.25,
  });
  const postGeo = new THREE.BoxGeometry(0.38, 9, 0.38);
  const leftPost = new THREE.Mesh(postGeo, finishMat);
  const rightPost = leftPost.clone();
  leftPost.position.set(track.radiusX + 16, 4.5, -20);
  rightPost.position.set(track.radiusX + 16, 4.5, 20);
  const beam = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, 41), finishMat);
  beam.position.set(track.radiusX + 16, 8.8, 0);
  finish.add(leftPost, rightPost, beam);
  scene.add(finish);
}

function createArena() {
  const panelGeo = new THREE.BoxGeometry(9, 16, 0.42);
  const colors = [0x58f5ff, 0xff516d, 0xffce5c, 0xa879ff, 0x9dff84];

  for (let i = 0; i < 34; i += 1) {
    const angle = (i / 34) * Math.PI * 2;
    const radius = 195 + (i % 3) * 12;
    const height = 7 + (i % 5) * 2.6;
    const material = new THREE.MeshBasicMaterial({
      color: colors[i % colors.length],
      transparent: true,
      opacity: 0.32,
      wireframe: true,
      depthWrite: false,
    });
    const panel = new THREE.Mesh(panelGeo, material);
    panel.scale.y = height / 16;
    panel.position.set(Math.cos(angle) * radius, height / 2, Math.sin(angle) * radius);
    panel.lookAt(0, height / 2, 0);
    panel.castShadow = true;
    scene.add(panel);
    animatedMaterials.push(material);
  }

  for (let ring = 0; ring < 3; ring += 1) {
    const points = [];
    const y = 20 + ring * 9;
    const rx = 182 + ring * 18;
    const rz = 112 + ring * 14;
    for (let i = 0; i <= 180; i += 1) {
      const t = (i / 180) * Math.PI * 2;
      points.push(new THREE.Vector3(Math.cos(t) * rx, y + Math.sin(t * 6 + ring) * 0.7, Math.sin(t) * rz));
    }
    const ringLine = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineBasicMaterial({
        color: colors[ring],
        transparent: true,
        opacity: 0.48,
      }),
    );
    scene.add(ringLine);
  }

  const grid = new THREE.GridHelper(420, 70, 0x21485a, 0x112734);
  grid.position.y = 0.025;
  scene.add(grid);
}

function createLightRibbon() {
  const ribbonGeo = new THREE.TorusGeometry(126, 0.12, 8, 220);
  const ribbonMat = new THREE.MeshBasicMaterial({
    color: 0xffce5c,
    transparent: true,
    opacity: 0.36,
  });
  const ribbon = new THREE.Mesh(ribbonGeo, ribbonMat);
  ribbon.scale.z = 0.56;
  ribbon.position.y = 1.1;
  ribbon.rotation.x = Math.PI / 2;
  ribbon.name = 'lightRibbon';
  scene.add(ribbon);
  animatedMaterials.push(ribbonMat);
}

function addEllipsePath(path, x, y, radiusX, radiusY, clockwise) {
  path.absellipse(x, y, radiusX, radiusY, 0, Math.PI * 2, clockwise, 0);
}

function createEllipseLine(radiusX, radiusZ, color, opacity) {
  const points = [];
  for (let i = 0; i <= 240; i += 1) {
    const t = (i / 240) * Math.PI * 2;
    points.push(new THREE.Vector3(Math.cos(t) * radiusX, 0, Math.sin(t) * radiusZ));
  }

  return new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity,
    }),
  );
}

function createEllipseTube(radiusX, radiusZ, color, opacity) {
  const points = [];
  for (let i = 0; i < 180; i += 1) {
    const t = (i / 180) * Math.PI * 2;
    points.push(new THREE.Vector3(Math.cos(t) * radiusX, 0, Math.sin(t) * radiusZ));
  }

  const curve = new THREE.CatmullRomCurve3(points, true);
  const geometry = new THREE.TubeGeometry(curve, 220, 0.11, 8, true);
  return new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
    }),
  );
}

function loadHorse() {
  new GLTFLoader().load(
    HORSE_URL,
    (gltf) => {
      buildRacers(gltf);
      resetRace();
      loadingEl.classList.add('is-hidden');
    },
    undefined,
    () => {
      phaseEl.textContent = 'Asset error';
      loadingEl.querySelector('p').textContent = 'Could not load Horse.glb';
    },
  );
}

function buildRacers(gltf) {
  const base = gltf.scene;
  base.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });

  racers.forEach((racer, index) => {
    const group = new THREE.Group();
    const model = base.clone(true);
    const scale = 0.08;
    model.scale.setScalar(scale);
    model.rotation.y = Math.PI / 2;

    model.traverse((child) => {
      if (child.isMesh) {
        child.material = child.material.clone();
        child.material.color.lerp(new THREE.Color(racer.color), 0.42);
        child.material.emissive = new THREE.Color(racer.color);
        child.material.emissiveIntensity = index === 5 ? 0.08 : 0.13;
        child.material.metalness = 0.18;
        child.material.roughness = 0.52;
      }
    });

    const underglow = new THREE.PointLight(racer.color, 7, 14);
    underglow.position.set(0, 1.2, 0);

    const laneMark = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 1.8, 16),
      new THREE.MeshBasicMaterial({ color: racer.color }),
    );
    laneMark.rotation.z = Math.PI / 2;
    laneMark.position.set(0, 1.5, -1.5);
    const beacon = new THREE.Group();
    const beaconCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.44, 18, 12),
      new THREE.MeshBasicMaterial({
        color: racer.color,
        transparent: true,
        opacity: 0.85,
      }),
    );
    const beaconHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.96, 0.052, 8, 32),
      new THREE.MeshBasicMaterial({
        color: racer.color,
        transparent: true,
        opacity: 0.68,
      }),
    );
    beaconHalo.rotation.x = Math.PI / 2;
    beacon.position.set(0, 3.6, 0);
    beacon.add(beaconCore, beaconHalo);

    group.add(model, underglow, laneMark, beacon);
    scene.add(group);

    const mixer = new THREE.AnimationMixer(model);
    const action = mixer.clipAction(gltf.animations[0]);
    action.setDuration(0.68 + index * 0.025).play();
    mixers.push(mixer);

    Object.assign(racer, {
      group,
      mixer,
      progress: 0,
      finishTime: null,
      baseSpeed: 0,
      burstSeed: Math.random() * 100,
      surge: 0,
    });
  });
}

function bindUi() {
  restartButton.addEventListener('click', resetRace);
  cameraButtons.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-camera]');
    if (!button) return;
    race.selectedCamera = button.dataset.camera;
    updateCameraButtons();
  });
  window.addEventListener('resize', resize);
}

function resetRace() {
  race.elapsed = 0;
  race.countdown = 2.4;
  race.running = false;
  race.finished = false;
  race.winner = null;
  race.activeCamera = 'drone';
  race.cameraCutTimer = 4.2;
  phaseEl.textContent = 'Stand by';
  timeEl.textContent = '00.0';
  cameraPosition.set(0, 128, 154);
  cameraLookAt.set(0, 0, 0);
  camera.position.copy(cameraPosition);
  camera.lookAt(cameraLookAt);

  racers.forEach((racer, index) => {
    racer.progress = -index * 0.006;
    racer.finishTime = null;
    racer.baseSpeed = THREE.MathUtils.randFloat(0.12, 0.145);
    racer.burstSeed = Math.random() * 100;
    racer.surge = 0;
    updateRacerTransform(racer, 0);
  });
  updateLeaderboard();
  updateCameraButtons();
}

function animate() {
  const delta = Math.min(clock.getDelta(), 0.033);
  const time = clock.elapsedTime;

  mixers.forEach((mixer) => mixer.update(delta));
  animatedMaterials.forEach((material, index) => {
    material.opacity = THREE.MathUtils.clamp(0.38 + Math.sin(time * 1.6 + index) * 0.15, 0.18, 0.86);
  });

  if (racers[0]?.group) updateRace(delta, time);
  updateCamera(delta, time);
  renderer.render(scene, camera);
  window.__raceDebug = {
    camera: camera.position.toArray(),
    lookAt: cameraLookAt.toArray(),
    phase: phaseEl.textContent,
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    racersReady: racers.filter((racer) => racer.group).length,
  };
}

function updateRace(delta, time) {
  if (race.finished) {
    phaseEl.textContent = `${race.winner.name} wins`;
    return;
  }

  if (!race.running) {
    race.countdown -= delta;
    phaseEl.textContent = race.countdown > 0 ? 'Staging' : 'Live';
    if (race.countdown <= 0) race.running = true;
  } else {
    race.elapsed += delta;
    timeEl.textContent = race.elapsed.toFixed(1).padStart(4, '0');
  }

  racers.forEach((racer, index) => {
    if (!race.running || racer.finishTime) {
      updateRacerTransform(racer, time);
      return;
    }

    const rhythm = Math.sin(time * (0.8 + index * 0.11) + racer.burstSeed) * 0.012;
    const lateKick = race.elapsed > 11 ? Math.sin(time * 2.4 + index) * 0.018 : 0;
    racer.surge = THREE.MathUtils.lerp(racer.surge, rhythm + lateKick, 0.025);
    racer.progress += (racer.baseSpeed + racer.surge) * delta;

    if (racer.progress >= race.laps) {
      racer.progress = race.laps;
      racer.finishTime = race.elapsed;
      if (!race.winner) {
        race.winner = racer;
        race.finished = true;
      }
    }

    updateRacerTransform(racer, time);
  });

  updateLeaderboard();
}

function updateRacerTransform(racer, time) {
  const lane = laneRadius(racer.lane);
  const lapProgress = THREE.MathUtils.euclideanModulo(racer.progress, 1);
  const theta = lapProgress * Math.PI * 2;
  const bob = Math.sin(time * 13 + racer.lane) * 0.07;
  const x = Math.cos(theta) * lane.x;
  const z = Math.sin(theta) * lane.z;

  racer.group.position.set(x, 0.38 + bob, z);

  const tangent = getTrackTangent(theta, lane.x, lane.z);
  racer.group.rotation.y = Math.atan2(tangent.x, tangent.z);
}

function laneRadius(lane) {
  const centeredLane = lane - (track.lanes - 1) / 2;
  return {
    x: track.radiusX + centeredLane * track.laneSpacing,
    z: track.radiusZ + centeredLane * track.laneSpacing * 0.62,
  };
}

function getTrackTangent(theta, radiusX, radiusZ) {
  return tempVecA.set(-Math.sin(theta) * radiusX, 0, Math.cos(theta) * radiusZ).normalize();
}

function updateLeaderboard() {
  const ordered = [...racers].sort((a, b) => b.progress - a.progress);
  const leader = ordered[0];
  leaderboardEl.innerHTML = ordered
    .map((racer, index) => {
      const distanceGap = Math.max(0, leader.progress - racer.progress) * race.lapDistance;
      const label = index === 0 ? 'Leader' : `${distanceGap.toFixed(0)}m`;
      return `
        <li>
          <span class="rank">${index + 1}</span>
          <span class="name" style="color: #${racer.color.toString(16).padStart(6, '0')}">${racer.name}</span>
          <span class="gap">${label}</span>
        </li>
      `;
    })
    .join('');
}

function updateCamera(delta, time) {
  const mode = resolveCameraMode(delta);
  const readyRacers = racers.filter((racer) => racer.group);
  const leader = readyRacers.sort((a, b) => b.progress - a.progress)[0];

  if (!leader) {
    tempVecC.set(0, 128, 154);
    race.cameraTarget.set(0, 0, 0);
    cameraPosition.lerp(tempVecC, 1 - Math.exp(-delta * 2.5));
    cameraLookAt.lerp(race.cameraTarget, 1 - Math.exp(-delta * 3.4));
    camera.position.copy(cameraPosition);
    camera.lookAt(cameraLookAt);
    return;
  }

  const leaderPosition = leader.group.position;
  const theta = THREE.MathUtils.euclideanModulo(leader.progress || 0, 1) * Math.PI * 2;
  const lane = laneRadius(leader.lane || 0);
  const tangent = getTrackTangent(theta, lane.x, lane.z).clone();
  const radial = tempVecB.set(leaderPosition.x, 0, leaderPosition.z).normalize();

  if (mode === 'chase') {
    tempVecC.copy(leaderPosition).addScaledVector(tangent, -44).addScaledVector(radial, 22);
    tempVecC.y = 15;
    race.cameraTarget.copy(leaderPosition).addScaledVector(tangent, 20).setY(4.4);
  } else if (mode === 'drone') {
    tempVecC.set(Math.sin(time * 0.18) * 18, 128, 154);
    race.cameraTarget.set(0, 0, 0);
  } else if (mode === 'rail') {
    tempVecC.copy(leaderPosition).addScaledVector(radial, 62);
    tempVecC.y = 16;
    race.cameraTarget.copy(leaderPosition).addScaledVector(tangent, 18).setY(4.2);
  } else if (mode === 'finish') {
    tempVecC.set(track.radiusX + 82, 24, -76);
    race.cameraTarget.set(track.radiusX + 12, 3.2, 0);
  } else {
    tempVecC.set(0, 96, 168);
    race.cameraTarget.set(0, 0, 0);
  }

  cameraPosition.lerp(tempVecC, 1 - Math.exp(-delta * 2.5));
  cameraLookAt.lerp(race.cameraTarget, 1 - Math.exp(-delta * 3.4));
  camera.position.copy(cameraPosition);
  camera.lookAt(cameraLookAt);
}

function resolveCameraMode(delta) {
  if (race.selectedCamera !== 'auto') return race.selectedCamera;

  race.cameraCutTimer -= delta;
  if (race.cameraCutTimer <= 0) {
    const cycle = ['drone', 'rail', 'chase', 'finish'];
    const currentIndex = cycle.indexOf(race.activeCamera);
    race.activeCamera = cycle[(currentIndex + 1 + cycle.length) % cycle.length];
    race.cameraCutTimer = race.activeCamera === 'finish' ? 3.2 : 4.8;
  }

  return race.activeCamera;
}

function updateCameraButtons() {
  cameraButtons.querySelectorAll('button').forEach((button) => {
    button.classList.toggle('active', button.dataset.camera === race.selectedCamera);
  });
}

function resize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
