/*
  The 3D map behind the page: Illinois farm fields, the route from Wheeling to
  Urbana-Champaign, a small town at each end, and a pin for every project.
  A project with a screenshot gets a roadside billboard showing it instead of a pin.
  The camera follows whatever section you're reading. If WebGL isn't available,
  this file does nothing and the page stays 2D.
*/
import * as THREE from "./vendor/three.module.js";

const root = document.documentElement;
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const wideQuery = window.matchMedia("(min-width: 64rem)");

const PALETTES = {
  light: {
    paper: "#f3f5ef",
    ground: "#e3e7dc",
    // corn, corn, soybeans, soybeans, harvested, harvested
    fields: ["#e8d68a", "#eee1a8", "#cbdab0", "#bccf9f", "#e2dcc9", "#d6cfb7"],
    tree: "#9db98a",
    building: "#fbfcf8",
    litEmissive: 0,
    route: "#2448d8",
    routeGlow: 0,
    ink: "#18223a",
    pinFace: "#f7f8f4",
    screen: 1,
    corn: "#edb92b",
    hemiSky: "#ffffff",
    hemiGround: "#c4ccb6",
    hemi: 1.2,
    sun: "#fff3d6",
    sunIntensity: 1.6,
  },
  dark: {
    paper: "#0f1726",
    ground: "#152033",
    fields: ["#3a3f3c", "#42463f", "#26393d", "#2b4040", "#2d3548", "#283043"],
    tree: "#1f3a37",
    building: "#1f2a42",
    litEmissive: 0.3,
    route: "#7d96ff",
    routeGlow: 0.55,
    ink: "#c9d2e6",
    pinFace: "#1d2840",
    screen: 0.86,
    corn: "#f2c744",
    hemiSky: "#5d72aa",
    hemiGround: "#0a111d",
    hemi: 1.1,
    sun: "#a9bbff",
    sunIntensity: 0.8,
  },
};

// A tiny seeded random generator, so the towns and fields look the same on every visit.
function seeded(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (u) => u * u * (3 - 2 * u);

function start() {
  const canvas = document.createElement("canvas");
  canvas.className = "world";
  canvas.setAttribute("aria-hidden", "true");

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  } catch (e) {
    return; // No WebGL: keep the 2D page.
  }
  renderer.setClearColor(0x000000, 0);

  const labels = document.createElement("div");
  labels.className = "world-labels";
  labels.setAttribute("aria-hidden", "true");
  const scrim = document.createElement("div");
  scrim.className = "world-scrim";
  document.body.prepend(canvas, labels, scrim);

  // If an older, cached copy of styles.css is in use, the map has no place to sit. Stay 2D.
  if (getComputedStyle(canvas).position !== "fixed") {
    canvas.remove();
    labels.remove();
    scrim.remove();
    renderer.dispose();
    return;
  }

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xffffff, 100, 400);
  const camera = new THREE.PerspectiveCamera(38, 1, 1, 4000);

  /* ---------- Lights ---------- */

  const hemi = new THREE.HemisphereLight(0xffffff, 0xcccccc, 1);
  scene.add(hemi);
  const SUN_OFFSET = new THREE.Vector3(-70, 170, 110);
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.position.copy(SUN_OFFSET);
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -150, right: 150, top: 110, bottom: -110, near: 10, far: 500 });
  sun.shadow.bias = -0.0006;
  scene.add(sun, sun.target);

  /* ---------- The route ---------- */

  const routePoints = [
    [-106, -4], [-90, 6], [-72, -3], [-54, 8], [-32, 2], [-8, -9],
    [16, -2], [38, 10], [60, 3], [78, -8], [94, 0], [108, 6],
  ].map(([x, z]) => new THREE.Vector3(x, 0.9, z));
  const curve = new THREE.CatmullRomCurve3(routePoints, false, "centripetal");
  const samples = curve.getSpacedPoints(300);
  const distToRoute = (x, z) => {
    let best = Infinity;
    for (const p of samples) best = Math.min(best, (p.x - x) ** 2 + (p.z - z) ** 2);
    return Math.sqrt(best);
  };

  const ROUTE_SEGMENTS = 480;
  const ROUTE_RADIAL = 8;
  const routeGeometry = new THREE.TubeGeometry(curve, ROUTE_SEGMENTS, 1.9, ROUTE_RADIAL, false);
  routeGeometry.scale(1, 0.5, 1);
  routeGeometry.translate(0, 0.7, 0);
  const casingGeometry = new THREE.TubeGeometry(curve, ROUTE_SEGMENTS, 3, ROUTE_RADIAL, false);
  casingGeometry.scale(1, 0.25, 1);
  casingGeometry.translate(0, 0.2, 0);
  const casingMaterial = new THREE.MeshLambertMaterial();
  const casing = new THREE.Mesh(casingGeometry, casingMaterial);
  casing.receiveShadow = true;
  scene.add(casing);
  const routeMaterial = new THREE.MeshLambertMaterial();
  const routeMesh = new THREE.Mesh(routeGeometry, routeMaterial);
  routeMesh.receiveShadow = true;
  scene.add(routeMesh);
  const routeIndexCount = routeGeometry.index.count;

  /* ---------- Where each project goes ---------- */

  // A spot on the route for each project, in page order: 0 is Wheeling and 1 is Urbana-Champaign.
  const stopEls = [...document.querySelectorAll(".route .stop")];
  const stopTs = [0.055, 0.095, 0.135, 0.23, 0.865, 0.92, 0.975];
  const BOARD = { width: 16, height: 10, legs: 5.5, setback: 13 };
  const stops = stopEls.map((el, i) => {
    const t = stopTs[i] ?? 0.5;
    const tangent = curve.getTangentAt(t);
    const across = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
    const shot = el.querySelector(".shot img");
    const stop = { el, t, shot };
    if (shot) {
      // Set back on the far side of the road, angled toward drivers coming from Wheeling.
      stop.boardCenter = curve.getPointAt(t).addScaledVector(across, -BOARD.setback).setY(0);
      stop.facing = across.clone().addScaledVector(tangent, -0.35).normalize();
    }
    return stop;
  });
  const boardSpots = stops.filter((stop) => stop.shot).map((stop) => stop.boardCenter);
  const nearBoard = (x, z, pad) => boardSpots.some((c) => Math.hypot(c.x - x, c.z - z) < BOARD.width / 2 + pad);
  // Nothing tall between a billboard and the camera that looks at it.
  const blocksBoard = (x, z) =>
    stops.some(({ boardCenter: c, facing: f }) => {
      if (!c) return false;
      const dx = x - c.x;
      const dz = z - c.z;
      const ahead = dx * f.x + dz * f.z;
      const aside = Math.abs(dx * f.z - dz * f.x);
      return ahead > -2 && ahead < 45 && aside < BOARD.width / 2 + 4;
    });

  /* ---------- Ground and fields ---------- */

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1200), new THREE.MeshLambertMaterial());
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const towns = [
    { name: "Wheeling", center: curve.getPointAt(0.1), radius: 21, tall: 0.04, seed: 7 },
    { name: "Urbana-Champaign", center: curve.getPointAt(0.91), radius: 25, tall: 0.18, seed: 11 },
  ];
  const inTown = (x, z, pad) => towns.some((t) => Math.hypot(t.center.x - x, t.center.z - z) < t.radius + pad);

  const rand = seeded(2030);
  const fieldSpots = [];
  for (let gx = -34; gx <= 34; gx++) {
    for (let gz = -24; gz <= 24; gz++) {
      const x = gx * 10;
      const z = gz * 10;
      if (distToRoute(x, z) < 6.5 || inTown(x, z, 3) || nearBoard(x, z, 4)) continue;
      const kind = Math.floor(rand() * 6);
      const height = kind < 2 ? 1.1 + rand() * 0.6 : kind < 4 ? 0.55 + rand() * 0.3 : 0.15 + rand() * 0.15;
      fieldSpots.push({ x, z, kind, height });
    }
  }
  const fields = new THREE.InstancedMesh(new THREE.BoxGeometry(8.6, 1, 8.6), new THREE.MeshLambertMaterial(), fieldSpots.length);
  const m = new THREE.Matrix4();
  fieldSpots.forEach((f, i) => {
    m.makeScale(1, f.height, 1).setPosition(f.x, f.height / 2, f.z);
    fields.setMatrixAt(i, m);
  });
  fields.receiveShadow = true;
  scene.add(fields);

  /* ---------- Trees ---------- */

  const treeSpots = [];
  for (let i = 0; i < 480; i++) {
    const onRoadX = rand() < 0.5;
    const x = onRoadX ? Math.round(rand() * 68 - 34) * 10 + 5 : rand() * 680 - 340;
    const z = onRoadX ? rand() * 480 - 240 : Math.round(rand() * 48 - 24) * 10 + 5;
    if (distToRoute(x, z) < 4 || inTown(x, z, -6) || nearBoard(x, z, 1) || blocksBoard(x, z)) continue;
    treeSpots.push({ x, z, s: 0.8 + rand() * 0.7 });
  }
  const treeGeometry = new THREE.ConeGeometry(1.3, 3.8, 6);
  treeGeometry.translate(0, 1.9, 0);
  const trees = new THREE.InstancedMesh(treeGeometry, new THREE.MeshLambertMaterial(), treeSpots.length);
  treeSpots.forEach((t, i) => {
    m.makeScale(t.s, t.s, t.s).setPosition(t.x, 0, t.z);
    trees.setMatrixAt(i, m);
  });
  trees.castShadow = true;
  scene.add(trees);

  /* ---------- Towns ---------- */

  const buildingSpots = { lit: [], dark: [] };
  for (const town of towns) {
    const r = seeded(town.seed);
    for (let gx = -town.radius; gx <= town.radius; gx += 5.5) {
      for (let gz = -town.radius; gz <= town.radius; gz += 5.5) {
        const x = town.center.x + gx + (r() - 0.5) * 1.5;
        const z = town.center.z + gz + (r() - 0.5) * 1.5;
        const d = Math.hypot(gx, gz) / town.radius;
        if (d > 1 || r() > 1 - d * d * 0.75 || distToRoute(x, z) < 4.5 || nearBoard(x, z, 2) || blocksBoard(x, z)) continue;
        const tall = r() < town.tall * (1.4 - d);
        const h = tall ? 7 + r() * 8 : 1.4 + r() * (town.tall > 0.1 ? 4 : 2.4);
        const spot = { x, z, w: 2.4 + r() * 2, d: 2.4 + r() * 2, h };
        (r() < 0.5 ? buildingSpots.lit : buildingSpots.dark).push(spot);
      }
    }
  }
  const buildingMaterials = { lit: new THREE.MeshLambertMaterial(), dark: new THREE.MeshLambertMaterial() };
  for (const key of ["lit", "dark"]) {
    const list = buildingSpots[key];
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), buildingMaterials[key], list.length);
    list.forEach((b, i) => {
      m.makeScale(b.w, b.h, b.d).setPosition(b.x, b.h / 2, b.z);
      mesh.setMatrixAt(i, m);
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  /* ---------- Pins for cities and projects ---------- */

  const poleMaterial = new THREE.MeshLambertMaterial();
  const poleGeometry = new THREE.CylinderGeometry(0.22, 0.22, 1, 8);
  poleGeometry.translate(0, 0.5, 0);

  function makePin({ t, side, height, headRadius, ringColorKey }) {
    const tangent = curve.getTangentAt(t);
    const across = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
    const base = curve.getPointAt(t).add(across.multiplyScalar(side));
    base.y = 0;
    const group = new THREE.Group();
    group.position.copy(base);
    const pole = new THREE.Mesh(poleGeometry, poleMaterial);
    const headMaterial = new THREE.MeshLambertMaterial({ transparent: true });
    const ringMaterial = new THREE.MeshLambertMaterial({ transparent: true });
    const head = new THREE.Mesh(new THREE.SphereGeometry(headRadius, 24, 16), headMaterial);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(headRadius * 1.08, headRadius * 0.3, 10, 36), ringMaterial);
    ring.rotation.x = Math.PI / 2;
    const top = new THREE.Group();
    top.add(head, ring);
    group.add(pole, top);
    for (const mesh of [pole, head, ring]) mesh.castShadow = true;
    scene.add(group);
    const pin = { t, group, pole, top, headMaterial, ringMaterial, ringColorKey, height, headRadius, curHeight: height, curScale: 1, curOpacity: 1 };
    setPinHeight(pin, height);
    return pin;
  }

  function setPinHeight(pin, h) {
    pin.pole.scale.y = h;
    pin.top.position.y = h + pin.headRadius * 0.6;
  }

  const cityPins = [
    makePin({ t: 0.02, side: -5, height: 11, headRadius: 2.1, ringColorKey: "ink" }),
    makePin({ t: 0.835, side: -5, height: 11, headRadius: 2.1, ringColorKey: "ink" }),
  ];

  /* ---------- Billboards for projects with a screenshot ---------- */

  const textureLoader = new THREE.TextureLoader();

  function makeBoard(stop) {
    const { width: W, height: H, legs: L } = BOARD;
    const group = new THREE.Group();
    group.position.copy(stop.boardCenter);
    group.rotation.y = Math.atan2(stop.facing.x, stop.facing.z); // the screen faces stop.facing
    const frameMaterial = new THREE.MeshLambertMaterial();
    // Unlit, so the screenshot shows its real colors (and glows a little at night).
    const screenMaterial = new THREE.MeshBasicMaterial({ fog: false });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(W + 1, H + 1, 0.7), frameMaterial);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(W, H), screenMaterial);
    screen.position.z = 0.36;
    const ledge = new THREE.Mesh(new THREE.BoxGeometry(W + 1, 0.3, 1.8), poleMaterial);
    ledge.position.set(0, -H / 2 - 0.65, 0.6);
    const panel = new THREE.Group();
    panel.add(frame, screen, ledge);
    panel.position.y = L + H / 2 + 0.5;
    group.add(panel);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(poleGeometry, poleMaterial);
      leg.scale.set(1.8, L + 1, 1.8);
      leg.position.x = side * (W / 2 - 2.5);
      group.add(leg);
    }
    group.traverse((o) => (o.castShadow = true));
    scene.add(group);
    const board = { board: true, t: stop.t, group, frameMaterial, screenMaterial, curScale: 1, curScreen: 1, pose: null, stop };
    textureLoader.load(stop.shot.src, (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
      screenMaterial.map = texture;
      screenMaterial.needsUpdate = true;
    });
    return board;
  }

  const projectPins = stops.map((stop, i) => {
    const pin = stop.shot
      ? makeBoard(stop)
      : makePin({ t: stop.t, side: i % 2 ? 4.5 : -4.5, height: 6, headRadius: 1.25, ringColorKey: "route" });
    pin.el = stop.el;
    pin.name = stop.el.querySelector("h4")?.textContent.trim() ?? "";
    return pin;
  });
  const boards = projectPins.filter((pin) => pin.board);
  const plainPins = projectPins.filter((pin) => !pin.board);

  /* ---------- "You are here" pulse and the car ---------- */

  const endPoint = curve.getPointAt(1);
  const pulseMaterial = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
  const pulse = new THREE.Mesh(new THREE.RingGeometry(2.4, 3.1, 48), pulseMaterial);
  pulse.rotation.x = -Math.PI / 2;
  pulse.position.set(endPoint.x, 1.2, endPoint.z);
  scene.add(pulse);

  const carBodyMaterial = new THREE.MeshLambertMaterial();
  const carTopMaterial = new THREE.MeshLambertMaterial();
  const car = new THREE.Group();
  const carBody = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.9, 3.6), carBodyMaterial);
  carBody.position.y = 0.75;
  const carTop = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.75, 1.9), carTopMaterial);
  carTop.position.set(0, 1.5, -0.2);
  car.add(carBody, carTop);
  car.traverse((o) => (o.castShadow = true));
  car.scale.setScalar(1.3);
  scene.add(car);

  /* ---------- Labels that float over the map ---------- */

  function makeLabel(text, className) {
    const el = document.createElement("div");
    el.className = className;
    el.textContent = text;
    labels.append(el);
    return el;
  }
  const cityLabels = towns.map((town, i) => ({ el: makeLabel(town.name, "world-sign world-sign-city"), pin: cityPins[i] }));
  const projectLabel = makeLabel("", "world-sign");

  /* ---------- Colors for light and dark ---------- */

  const color = new THREE.Color();
  function applyTheme() {
    const p = PALETTES[root.dataset.activeTheme === "dark" ? "dark" : "light"];
    scene.fog.color.set(p.paper);
    ground.material.color.set(p.ground);
    fieldSpots.forEach((f, i) => fields.setColorAt(i, color.set(p.fields[f.kind])));
    fields.instanceColor.needsUpdate = true;
    trees.material.color.set(p.tree);
    buildingMaterials.dark.color.set(p.building);
    buildingMaterials.lit.color.set(p.building);
    buildingMaterials.lit.emissive.set(p.corn);
    buildingMaterials.lit.emissiveIntensity = p.litEmissive;
    casingMaterial.color.set(p.pinFace);
    routeMaterial.color.set(p.route);
    routeMaterial.emissive.set(p.route);
    routeMaterial.emissiveIntensity = p.routeGlow;
    poleMaterial.color.set(p.ink);
    for (const pin of [...cityPins, ...plainPins]) pin.ringMaterial.color.set(p[pin.ringColorKey]);
    for (const pin of cityPins) pin.headMaterial.color.set(p.pinFace);
    pulseMaterial.color.set(p.corn);
    carBodyMaterial.color.set(p.corn);
    carBodyMaterial.emissive.set(p.corn);
    carBodyMaterial.emissiveIntensity = p.litEmissive * 0.5;
    carTopMaterial.color.set(p.ink);
    hemi.color.set(p.hemiSky);
    hemi.groundColor.set(p.hemiGround);
    hemi.intensity = p.hemi;
    sun.color.set(p.sun);
    sun.intensity = p.sunIntensity;
    palette = p;
  }
  let palette = PALETTES.light;
  applyTheme();
  new MutationObserver(applyTheme).observe(root, { attributes: true, attributeFilter: ["data-active-theme"] });

  /* ---------- Camera poses for each part of the page ---------- */

  const pose = (pos, target) => ({ pos, target });
  let overview = pose(new THREE.Vector3(), new THREE.Vector3());
  let oblique = pose(new THREE.Vector3(), new THREE.Vector3());
  let mapWidth = 1;
  let wide = wideQuery.matches;

  function drivePose(t, back = 36, up = 30, side = 32) {
    const p = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t);
    const across = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
    const pos = p.clone().addScaledVector(tangent, -back).addScaledVector(across, side);
    pos.y += up;
    const target = p.clone().addScaledVector(tangent, 6);
    target.y += 4;
    return pose(pos, target);
  }

  const wheelingPose = (() => {
    const c = towns[0].center;
    return pose(new THREE.Vector3(c.x - 22, 58, c.z + 74), new THREE.Vector3(c.x + 4, 0, c.z));
  })();
  const endPose = pose(new THREE.Vector3(endPoint.x + 30, 46, endPoint.z + 64), new THREE.Vector3(endPoint.x - 14, 0, endPoint.z));

  function fitDistance(span) {
    const h = window.innerHeight;
    return (span * h) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * mapWidth * 0.86);
  }

  function boardPose(board) {
    const { stop } = board;
    const target = stop.boardCenter.clone().lerp(curve.getPointAt(stop.t), 0.3);
    target.y = (BOARD.legs + BOARD.height / 2) * 0.85;
    const d = clamp(fitDistance(BOARD.width * 1.4), 44, 110);
    const pos = target.clone().addScaledVector(stop.facing, d);
    pos.y += d * 0.32;
    return pose(pos, target);
  }

  // Full quality to start; drops to lighter settings if frames come too slowly.
  let lowQuality = false;

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    wide = wideQuery.matches;
    const maxRatio = lowQuality ? 1 : wide ? 1.5 : 1.25;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxRatio));
    renderer.setSize(w, h, false);
    const shadows = wide && !lowQuality;
    if (renderer.shadowMap.enabled !== shadows) {
      renderer.shadowMap.enabled = shadows;
      scene.traverse((o) => o.material && (o.material.needsUpdate = true));
    }
    sun.castShadow = shadows;
    camera.aspect = w / h;
    if (wide) {
      // Center the map in the space to the right of the text column.
      const contentRight = document.querySelector("main .wrap").getBoundingClientRect().right;
      mapWidth = Math.max(320, w - contentRight);
      const dx = contentRight + mapWidth / 2 - w / 2;
      camera.setViewOffset(w + 2 * dx, h, 0, 0, w, h);
    } else {
      mapWidth = w;
      camera.clearViewOffset();
    }
    camera.updateProjectionMatrix();
    const d = fitDistance(wide ? 205 : 165);
    overview = pose(new THREE.Vector3(2, 0, 0).addScaledVector(new THREE.Vector3(0, 0.6, 1).normalize(), d), new THREE.Vector3(2, 0, 0));
    oblique = pose(new THREE.Vector3(8, 0, 0).addScaledVector(new THREE.Vector3(-0.6, 0.9, 0.85).normalize(), d * 1.02), new THREE.Vector3(8, 0, 0));
    for (const board of boards) board.pose = boardPose(board);
  }

  // Each anchor is a spot on the page with the view that goes with it.
  const anchors = [
    { el: document.querySelector(".hero"), pose: () => overview, car: null },
    { el: document.querySelector("#about-title"), pose: () => wheelingPose, car: null },
    { el: document.querySelector("#skills-title"), pose: () => oblique, car: null, skills: true },
  ];
  for (const li of document.querySelectorAll(".route > li")) {
    if (li.classList.contains("city")) {
      const first = !anchors.some((a) => a.car !== null);
      const t = first ? 0.0 : 0.83;
      const p = drivePose(t + 0.01);
      anchors.push({ el: li, pose: () => p, car: t });
    } else if (li.classList.contains("leg")) {
      const p = drivePose(0.5, 46, 48, 40);
      anchors.push({ el: li, pose: () => p, car: 0.5 });
    } else {
      const pin = projectPins[stopEls.indexOf(li)];
      const p = drivePose(pin.t);
      anchors.push({ el: li, pose: () => (pin.board ? pin.pose : p), car: pin.t, pin });
    }
  }
  anchors.push({ el: document.querySelector("#contact-title"), pose: () => endPose, car: 1 });

  /* ---------- Pointer and hover ---------- */

  const pointer = new THREE.Vector2();
  window.addEventListener("pointermove", (e) => {
    pointer.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
  }, { passive: true });

  let hoverPin = null;
  for (const pin of projectPins) {
    pin.el.addEventListener("pointerenter", () => (hoverPin = pin));
    pin.el.addEventListener("pointerleave", () => hoverPin === pin && (hoverPin = null));
    pin.el.addEventListener("focusin", () => (hoverPin = pin));
    pin.el.addEventListener("focusout", () => hoverPin === pin && (hoverPin = null));
  }

  /* ---------- Each frame ---------- */

  const camPos = new THREE.Vector3();
  const camTarget = new THREE.Vector3();
  const goalPos = new THREE.Vector3();
  const goalTarget = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const routeEl = document.querySelector(".route");
  let drawn = 0;
  const startTime = performance.now();
  let carT = 0;
  let carShown = 0;
  let carSize = 3;
  let last = performance.now();
  let started = false;

  function readScroll() {
    const line = window.innerHeight * 0.45;
    const tops = anchors.map((a) => a.el.getBoundingClientRect().top - line);
    let i = 0;
    for (let k = 0; k < anchors.length; k++) if (tops[k] <= 0) i = k;
    const next = Math.min(i + 1, anchors.length - 1);
    const u = next === i || tops[i] > 0 ? 0 : clamp(-tops[i] / (tops[next] - tops[i]), 0, 1);
    return { a: anchors[i], b: anchors[next], u, eased: smooth(clamp((u - 0.3) / 0.7, 0, 1)) };
  }

  function placeLabel(el, worldPos, show) {
    tmp.copy(worldPos).project(camera);
    const visible = show && tmp.z < 1 && Math.abs(tmp.x) < 1.1 && Math.abs(tmp.y) < 1.1;
    el.classList.toggle("is-visible", visible);
    if (!visible) return;
    const x = ((tmp.x + 1) / 2) * window.innerWidth;
    const y = ((1 - tmp.y) / 2) * window.innerHeight;
    el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, calc(-100% - 10px))`;
  }

  const slowFrames = [];

  function frame(now) {
    const rawDt = (now - last) / 1000;
    const dt = Math.min(0.1, rawDt);
    last = now;
    if (!lowQuality && document.hasFocus() && rawDt < 1) {
      slowFrames.push(rawDt);
      if (slowFrames.length === 90) {
        const avg = slowFrames.reduce((x, y) => x + y, 0) / slowFrames.length;
        if (avg > 1 / 28) {
          lowQuality = true;
          resize();
        }
        slowFrames.length = 0;
      }
    }
    const still = reduceMotion.matches;
    const { a, b, u, eased } = readScroll();

    // Camera: blend between the two nearest views, then ease toward it.
    const pa = a.pose();
    const pb = b.pose();
    const mix = still ? (u < 0.5 ? 0 : 1) : eased;
    goalPos.lerpVectors(pa.pos, pb.pos, mix);
    goalTarget.lerpVectors(pa.target, pb.target, mix);
    if (wide && !still) {
      goalPos.x += pointer.x * 7;
      goalPos.y -= pointer.y * 4;
    }
    if (!started) {
      started = true;
      camTarget.copy(goalTarget);
      camPos.copy(goalPos);
      if (!still) camPos.add(new THREE.Vector3(-40, 120, 60)); // Swoop down on load.
    }
    const k = still ? 1 : 1 - Math.exp(-dt * 3);
    camPos.lerp(goalPos, k);
    camTarget.lerp(goalTarget, k);
    camera.position.copy(camPos);
    camera.lookAt(camTarget);
    const dist = camPos.distanceTo(camTarget);
    scene.fog.near = dist * 0.8;
    scene.fog.far = dist * 1.55;

    // The route draws itself in when the page opens, in step with the odometer intro (script.js) if it plays.
    const intro = root.classList.contains("intro");
    const driving = intro && !root.classList.contains("intro-out") && !still;
    const drive = window.introDrive;
    if (still) drawn = 1;
    else if (driving) drawn = drive ? clamp((now - drive.start) / drive.duration, 0, 1) : 0;
    else if (intro || drive) drawn = 1;
    else drawn = clamp((now - startTime - 300) / 1800, 0, 1);
    const segments = Math.round(smooth(drawn) * ROUTE_SEGMENTS);
    routeGeometry.setDrawRange(0, segments * ROUTE_RADIAL * 6);

    // The car drives along the route while you read the projects, and leads the route in during the intro.
    const introCar = driving && drive ? smooth(drawn) : null;
    const carGoal = a.car ?? b.car;
    const carVisible = introCar !== null || (carGoal !== null && !still && (a.car !== null || mix > 0.5));
    carSize += ((introCar !== null ? 3 : 1.3) - carSize) * (1 - Math.exp(-dt * 4));
    if (introCar !== null) {
      carT = introCar;
    } else if (carGoal !== null) {
      const goal = a.car !== null && b.car !== null ? THREE.MathUtils.lerp(a.car, b.car, mix) : carGoal;
      carT += (goal - carT) * (1 - Math.exp(-dt * 3.5));
    }
    carShown += ((carVisible ? 1 : 0) - carShown) * (1 - Math.exp(-dt * 6));
    car.visible = carShown > 0.02;
    if (car.visible) {
      const t = clamp(carT, 0, 1);
      car.position.copy(curve.getPointAt(t));
      car.position.y = 0.55;
      tmp.copy(car.position).add(curve.getTangentAt(t));
      tmp.y = car.position.y;
      car.lookAt(tmp);
      car.scale.setScalar(carSize * carShown);
    }

    // Pins react to scrolling, hovering, and the skill filter.
    const filtering = routeEl.classList.contains("is-filtering");
    const active = hoverPin ?? (u < 0.65 ? a.pin : b.pin) ?? null;
    const bob = still ? 0 : Math.sin(now / 400) * 0.35;
    for (const pin of projectPins) {
      const match = pin.el.classList.contains("is-match");
      const isActive = pin === active;
      const ease = still ? 1 : 1 - Math.exp(-dt * 8);
      if (pin.board) {
        // Billboards grow a little when they're the one you're reading, and switch off when the filter skips them.
        const scale = filtering ? (match ? 1.1 : 0.9) : isActive ? 1.08 : 1;
        const screen = filtering && !match ? 0.4 : 1;
        pin.curScale += (scale - pin.curScale) * ease;
        pin.curScreen += (screen - pin.curScreen) * ease;
        pin.group.scale.setScalar(pin.curScale);
        pin.screenMaterial.color.setScalar(pin.curScreen * palette.screen);
        const lit = pin.el.classList.contains("is-passed") || (filtering && match) || isActive;
        pin.frameMaterial.color.set(lit ? palette.corn : palette.pinFace);
        continue;
      }
      let height = 6;
      let scale = 1;
      let opacity = 1;
      if (filtering) {
        height = match ? 11 : 3;
        scale = match ? 1.35 : 0.8;
        opacity = match ? 1 : 0.3;
      }
      if (isActive) {
        height = Math.max(height, 8.5);
        scale = Math.max(scale, 1.45);
      }
      pin.curHeight += (height - pin.curHeight) * ease;
      pin.curScale += (scale - pin.curScale) * ease;
      pin.curOpacity += (opacity - pin.curOpacity) * ease;
      setPinHeight(pin, pin.curHeight + (isActive ? bob : 0));
      pin.top.scale.setScalar(pin.curScale);
      const lit = pin.el.classList.contains("is-passed") || (filtering && match) || isActive;
      pin.headMaterial.color.set(lit ? palette.corn : palette.pinFace);
      pin.headMaterial.opacity = pin.ringMaterial.opacity = pin.curOpacity;
    }

    // "You are here" ripples out from the end of the route.
    const cycle = still ? 0.35 : (now / 2200) % 1;
    pulse.scale.setScalar(1 + cycle * 2.4);
    pulseMaterial.opacity = 1 - cycle;

    // Keep the sun (and its shadows) centered on what the camera is looking at.
    sun.position.copy(camTarget).add(SUN_OFFSET);
    sun.target.position.copy(camTarget);
    renderer.render(scene, camera);

    for (const { el, pin } of cityLabels) {
      placeLabel(el, tmp.copy(pin.group.position).setY(pin.height + 4.4), true);
    }
    if (active) {
      if (projectLabel.textContent !== active.name) projectLabel.textContent = active.name;
      const labelY = active.board ? (BOARD.legs + BOARD.height + 1.8) * active.curScale : active.curHeight + 3.4;
      placeLabel(projectLabel, tmp.copy(active.group.position).setY(labelY), true);
    } else {
      projectLabel.classList.remove("is-visible");
    }

    requestAnimationFrame(frame);
  }

  resize();
  window.addEventListener("resize", resize);
  wideQuery.addEventListener("change", resize);
  document.fonts?.ready.then(resize);
  root.classList.add("has-world");
  resize(); // The text column moves once has-world is on, so measure again.
  requestAnimationFrame((t) => {
    last = t;
    frame(t);
    document.dispatchEvent(new Event("world:ready")); // script.js starts the odometer on this
  });
}

start();
