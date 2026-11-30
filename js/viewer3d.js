import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export class Sacred3DViewer {
  constructor(canvas) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 16 / 10, 0.1, 200);
    this.camera.position.set(16, 11, 18);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.95;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 45;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.03;
    this.controls.target.set(0, 4.0, 0);

    this.mode = 'historical';
    this.isNight = false;
    this.currentGroup = null;
    this.currentObj = null;
    this.animId = null;
    this.isPaused = false;
    this._matCache = [];
    this.defaultCamPos = new THREE.Vector3(16, 11, 18);
    this.defaultTarget = new THREE.Vector3(0, 4.0, 0);

    // Pre-build shared unit dome geometries (scaled per dome — zero redundant LatheGeometry allocations!)
    const onionPts = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(0.42, 0.12),
      new THREE.Vector2(0.58, 0.42),
      new THREE.Vector2(0.46, 0.78),
      new THREE.Vector2(0.18, 1.15),
      new THREE.Vector2(0.03, 1.48),
      new THREE.Vector2(0.0, 1.58)
    ];
    this._onionGeo = new THREE.LatheGeometry(onionPts, 16);
    const helmetPts = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(0.58, 0.1),
      new THREE.Vector2(0.62, 0.38),
      new THREE.Vector2(0.44, 0.78),
      new THREE.Vector2(0.16, 1.15),
      new THREE.Vector2(0.0, 1.42)
    ];
    this._helmetGeo = new THREE.LatheGeometry(helmetPts, 18);

    this._setupLights();
    this._setupBase();
    this._setupResize();
    this._animate();
  }

  _setupLights() {
    this.ambient = new THREE.AmbientLight(0xdce8f5, 0.95);
    this.scene.add(this.ambient);

    this.hemi = new THREE.HemisphereLight(0xeef6ff, 0x3b4d3b, 0.65);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff4df, 1.55);
    this.sun.position.set(16, 24, 14);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(512, 512);
    this.sun.shadow.camera.near = 2;
    this.sun.shadow.camera.far = 65;
    const d = 16;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.scene.add(this.sun);

    this.fill = new THREE.DirectionalLight(0x9bc5f2, 0.45);
    this.fill.position.set(-14, 9, -12);
    this.scene.add(this.fill);

    this._applyAtmosphere();
  }

  _setupBase() {
    const baseGeo = new THREE.CylinderGeometry(12.2, 13.0, 0.6, 48);
    this.baseMat = new THREE.MeshStandardMaterial({ color: 0x3a4a3f, roughness: 0.92 });
    this.baseMesh = new THREE.Mesh(baseGeo, this.baseMat);
    this.baseMesh.position.y = -0.3;
    this.baseMesh.receiveShadow = true;
    this.scene.add(this.baseMesh);

    const grid = new THREE.GridHelper(22, 22, 0x4b637a, 0x2c3c4c);
    grid.position.y = 0.01;
    grid.material.opacity = 0.22;
    grid.material.transparent = true;
    this.scene.add(grid);
  }

  _setupResize() {
    this.resizeObserver = new ResizeObserver(() => this.resize());
    if (this.canvas.parentElement) {
      this.resizeObserver.observe(this.canvas.parentElement);
    }
    this.resize();
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    if (w > 10 && h > 10) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
    }
  }

  _animate() {
    if (this.isPaused) {
      this.animId = null;
      return;
    }
    this.animId = requestAnimationFrame(() => this._animate());
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  pause() {
    this.isPaused = true;
    if (this.animId) {
      cancelAnimationFrame(this.animId);
      this.animId = null;
    }
  }

  resume() {
    if (!this.isPaused && this.animId) return;
    this.isPaused = false;
    this.resize();
    this._animate();
  }

  _clearCurrentGroup() {
    if (!this.currentGroup) return;
    this.scene.remove(this.currentGroup);
    const sharedGeos = new Set([this._onionGeo, this._helmetGeo]);
    this.currentGroup.traverse(node => {
      if (node.isMesh && node.geometry && !sharedGeos.has(node.geometry)) {
        node.geometry.dispose();
      }
    });
    this._matCache.forEach(m => m.dispose());
    this._matCache = [];
    this.currentGroup = null;
  }

  setAutoRotate(val) { this.controls.autoRotate = val; }
  setNight(val) { this.isNight = val; this._applyAtmosphere(); }

  setMode(mode) {
    this.mode = mode;
    if (this.currentObj) this.loadObject(this.currentObj, false);
  }

  resetCamera() {
    this.camera.position.copy(this.defaultCamPos);
    this.controls.target.copy(this.defaultTarget);
    this.controls.update();
  }

  _fitCamera(group) {
    const box = new THREE.Box3().setFromObject(group);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.x, size.y * 1.15, size.z);
    const fov = this.camera.fov * (Math.PI / 180);
    const dist = Math.max(13.5, (maxDim / 2) / Math.tan(fov / 2) * 1.38);

    this.defaultTarget.set(center.x, Math.max(2.4, center.y * 0.9), center.z);
    this.defaultCamPos.set(center.x + dist * 0.72, center.y + dist * 0.34, center.z + dist * 0.78);
    this.resetCamera();
  }

  _applyAtmosphere() {
    if (this.isNight) {
      this.scene.background = new THREE.Color(0x0a1420);
      this.ambient.intensity = 0.48;
      this.hemi.color.setHex(0x34d399);
      this.hemi.groundColor.setHex(0x0f172a);
      this.hemi.intensity = 0.6;
      this.sun.color.setHex(0x93c5fd);
      this.sun.intensity = 0.9;
      if (this.baseMat) this.baseMat.color.setHex(0x23303d);
    } else {
      this.scene.background = new THREE.Color(0x1f3042);
      this.ambient.intensity = 0.95;
      this.hemi.color.setHex(0xeef6ff);
      this.hemi.groundColor.setHex(0x3b4d3b);
      this.hemi.intensity = 0.65;
      this.sun.color.setHex(0xfff4df);
      this.sun.intensity = 1.55;
      if (this.baseMat) this.baseMat.color.setHex(0x3a4a3f);
    }
  }

  _mat(hex, opts = {}) {
    let mat;
    if (this.mode === 'blueprint') {
      mat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0369a1,
        emissiveIntensity: 0.45,
        wireframe: true,
        transparent: true,
        opacity: 0.88
      });
    } else if (this.mode === 'ghost') {
      mat = new THREE.MeshStandardMaterial({
        color: 0xfca5a5,
        emissive: 0x991b1b,
        emissiveIntensity: 0.25,
        transparent: true,
        opacity: 0.44,
        roughness: 0.4
      });
    } else {
      mat = new THREE.MeshStandardMaterial({
        color: hex,
        roughness: opts.roughness ?? 0.78,
        metalness: opts.metalness ?? 0.08
      });
    }
    this._matCache.push(mat);
    return mat;
  }

  _box(g, w, h, d, x, y, z, mat) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  }

  _cyl(g, rt, rb, h, seg, x, y, z, mat) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  }

  _gableRoof(g, w, h, len, x, y, z, mat, rotY = 0) {
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2, -h / 2);
    shape.lineTo(w / 2, -h / 2);
    shape.lineTo(0, h / 2);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false });
    geo.center();
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = Math.PI / 2 + rotY;
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  }

  _windows(g, count, y, pos, span, winMat, axis = 'z', h = 0.75, w = 0.32) {
    for (let i = 0; i < count; i++) {
      const off = count === 1 ? 0 : (-span / 2 + (span / (count - 1)) * i);
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.08), winMat);
      if (axis === 'z') m.position.set(off, y, pos);
      else { m.position.set(pos, y, off); m.rotation.y = Math.PI / 2; }
      g.add(m);
    }
  }

  _onion(g, x, y, z, scale, domeMat, crossMat, kind = 'orthodox') {
    const dome = new THREE.Mesh(this._onionGeo, domeMat);
    dome.scale.setScalar(scale);
    dome.position.set(x, y, z);
    dome.castShadow = true;
    g.add(dome);
    if (kind === 'orthodox') this._cross(g, x, y + 1.55 * scale, z, scale * 0.9, crossMat);
    else if (kind === 'crescent') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22 * scale, 0.035 * scale, 8, 16, Math.PI * 1.45), crossMat);
      ring.position.set(x, y + 1.75 * scale, z);
      ring.rotation.z = 0.6;
      g.add(ring);
    }
  }

  _helmetDome(g, x, y, z, scale, domeMat, crossMat) {
    const dome = new THREE.Mesh(this._helmetGeo, domeMat);
    dome.scale.setScalar(scale);
    dome.position.set(x, y, z);
    dome.castShadow = true;
    g.add(dome);
    this._cross(g, x, y + 1.38 * scale, z, scale * 0.9, crossMat);
  }

  _cross(g, x, y, z, s, mat) {
    this._box(g, 0.05 * s, 0.9 * s, 0.05 * s, x, y + 0.45 * s, z, mat);
    this._box(g, 0.38 * s, 0.048 * s, 0.048 * s, x, y + 0.62 * s, z, mat);
    this._box(g, 0.22 * s, 0.04 * s, 0.04 * s, x, y + 0.80 * s, z, mat);
  }

  _porch(g, x, y, z, trimMat, roofMat) {
    this._box(g, 1.3, 0.35, 1.6, x, y + 0.18, z, trimMat);
    this._box(g, 0.9, 0.22, 1.4, x - 0.85, y + 0.11, z, trimMat);
    this._cyl(g, 0.08, 0.85, 0.95, 4, x, y + 1.5, z, roofMat);
    this._cyl(g, 0.06, 0.06, 1.1, 6, x - 0.45, y + 0.75, z + 0.6, trimMat);
    this._cyl(g, 0.06, 0.06, 1.1, 6, x - 0.45, y + 0.75, z - 0.6, trimMat);
  }

  _bell(g, x, y, z, mat) {
    this._cyl(g, 0.12, 0.26, 0.38, 10, x, y, z, mat);
  }

  _pines(g, spots = [[-9.0, -7.2], [-8.2, 6.5], [9.0, -6.0], [8.2, 7.0]]) {
    const trunk = this._mat(0x5c4033, { roughness: 0.95 });
    const leaf = this._mat(0x2d5a3c, { roughness: 0.9 });
    spots.forEach(([px, pz], idx) => {
      const h = 1.5 + (idx % 3) * 0.4;
      this._cyl(g, 0.09, 0.13, h * 0.45, 6, px, h * 0.22, pz, trunk);
      this._cyl(g, 0.02, 0.8, h, 7, px, h * 0.75, pz, leaf);
      this._cyl(g, 0.02, 0.6, h * 0.75, 7, px, h * 1.2, pz, leaf);
    });
  }

  loadObject(obj, resetCam = true) {
    this.currentObj = obj;
    this._clearCurrentGroup();

    const g = new THREE.Group();
    const key = obj.model3d;

    const gold = this._mat(0xeab308, { roughness: 0.24, metalness: 0.78 });
    const win = this._mat(0x1e293b, { roughness: 0.2, metalness: 0.3 });
    const white = this._mat(0xf4f2ec);
    const cream = this._mat(0xf2e7d0);
    const yellow = this._mat(0xe8c96b);
    const redBrick = this._mat(0xa64438);
    const greyStone = this._mat(0x64748b, { roughness: 0.9 });
    const boulder = this._mat(0x52525b, { roughness: 0.95 });
    const slateBlue = this._mat(0x3b5b76, { roughness: 0.55 });
    const greenRoof = this._mat(0x2d6a4f, { roughness: 0.55 });
    const redRoof = this._mat(0x8c332b, { roughness: 0.65 });
    const darkDome = this._mat(0x2b3640, { roughness: 0.4, metalness: 0.45 });
    const wood = this._mat(0x9a7148);
    const oldWood = this._mat(0x7c6a58);
    const silverLemeh = this._mat(0x8a8982, { roughness: 0.65 });
    const darkTrim = this._mat(0x573f29);
    const water = this._mat(0x1d4e78, { roughness: 0.2, metalness: 0.35 });

    if (key === 'ark_michael_cathedral') {
      // Кафедральный собор Михаила Архангела в Архангельске: бело-кремовый, высокая центральная глава, 4 угловых, голубая кровля, закомары
      this._box(g, 8.6, 0.8, 8.2, 0, 0.4, 0, greyStone);
      this._box(g, 7.2, 5.2, 6.8, 0, 3.4, 0, cream);
      this._windows(g, 3, 3.6, 3.41, 4.0, win, 'z', 2.2, 0.42);
      this._windows(g, 3, 3.6, -3.41, 4.0, win, 'z', 2.2, 0.42);
      this._windows(g, 3, 3.6, 3.61, 3.8, win, 'x', 2.2, 0.42);
      // Zakomara gables & blue hipped roof
      this._cyl(g, 2.2, 5.0, 1.4, 4, 0, 6.7, 0, slateBlue);
      [-2.0, 0, 2.0].forEach(p => {
        this._cyl(g, 0.9, 0.9, 0.3, 12, p, 6.0, 3.42, white);
        this._cyl(g, 0.9, 0.9, 0.3, 12, p, 6.0, -3.42, white);
      });
      // Monumental central drum + giant gold dome
      this._cyl(g, 1.35, 1.45, 3.1, 16, 0, 8.2, 0, cream);
      this._onion(g, 0, 9.7, 0, 1.55, gold, gold);
      // 4 side drums
      [[2.3, 2.1], [2.3, -2.1], [-2.3, 2.1], [-2.3, -2.1]].forEach(([dx, dz]) => {
        this._cyl(g, 0.58, 0.62, 1.9, 12, dx, 7.2, dz, cream);
        this._onion(g, dx, 8.1, dz, 0.72, gold, gold);
      });
      // Triple east apses + West grand porch
      [-1.7, 0, 1.7].forEach(z => {
        this._cyl(g, 0.95, 0.95, 3.8, 12, 3.8, 2.7, z, cream);
        this._cyl(g, 0.1, 1.0, 0.9, 12, 3.8, 5.05, z, slateBlue);
      });
      this._box(g, 1.6, 2.8, 3.2, -4.3, 2.0, 0, white);
      this._box(g, 1.0, 0.6, 3.4, -5.4, 0.5, 0, greyStone);
      this._pines(g);
    } else if (key === 'ark_trinity_cathedral') {
      // Утраченный Свято-Троицкий собор: 2-этажный барочный собор, 5 тёмно-зелёных глав с золотом, высокая шпилевая колокольня
      this._box(g, 12.2, 0.6, 6.2, -0.8, 0.3, 0, greyStone);
      this._box(g, 5.4, 4.6, 5.2, 1.6, 2.9, 0, cream);
      this._windows(g, 3, 2.1, 2.61, 3.4, win, 'z', 0.9, 0.38);
      this._windows(g, 3, 4.0, 2.61, 3.4, win, 'z', 1.1, 0.38);
      this._cyl(g, 0.9, 1.0, 1.6, 8, 1.6, 6.0, 0, cream);
      this._onion(g, 1.6, 6.75, 0, 1.05, greenRoof, gold);
      [[3.2, 1.5], [3.2, -1.5], [0.0, 1.5], [0.0, -1.5]].forEach(([dx, dz]) => {
        this._cyl(g, 0.42, 0.45, 1.2, 8, dx, 5.7, dz, cream);
        this._onion(g, dx, 6.25, dz, 0.52, greenRoof, gold);
      });
      this._box(g, 2.6, 3.0, 3.2, -2.3, 2.1, 0, cream);
      // Tall baroque belltower with tall spire
      this._box(g, 2.6, 4.6, 2.6, -4.8, 2.9, 0, cream);
      this._box(g, 2.0, 2.5, 2.0, -4.8, 6.45, 0, white);
      this._bell(g, -4.8, 6.6, 0, gold);
      this._cyl(g, 0.7, 0.85, 1.4, 8, -4.8, 8.4, 0, white);
      this._cyl(g, 0.04, 0.72, 3.6, 8, -4.8, 10.9, 0, gold);
      this._cross(g, -4.8, 12.6, 0, 0.7, gold);
      this._pines(g);
    } else if (key === 'ark_elijah_cathedral') {
      // Свято-Ильинский собор: классицизм (жёлтый с белым), ротонда, 4-колонные портики, 3-ярусная колокольня со шпилем
      this._box(g, 11.5, 0.5, 6.2, -0.8, 0.25, 0, greyStone);
      this._box(g, 5.2, 3.8, 5.0, 1.5, 2.4, 0, yellow);
      // Classical white column porticos (North & South)
      [-2.75, 2.75].forEach(zSide => {
        [-0.9, -0.3, 0.3, 0.9].forEach(cx => this._cyl(g, 0.12, 0.14, 3.2, 10, 1.5 + cx, 2.1, zSide, white));
        this._box(g, 2.4, 0.55, 0.5, 1.5, 3.9, zSide, white);
      });
      // Cylindrical rotunda & green dome
      this._cyl(g, 1.55, 1.6, 1.9, 20, 1.5, 5.25, 0, yellow);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(1.55, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), greenRoof);
      dome.position.set(1.5, 6.2, 0);
      g.add(dome);
      this._cyl(g, 0.22, 0.22, 0.7, 10, 1.5, 7.95, 0, white);
      this._cross(g, 1.5, 8.3, 0, 0.75, gold);
      // Refectory + 3-tier classical belltower
      this._box(g, 3.0, 2.8, 3.4, -2.5, 1.9, 0, yellow);
      this._box(g, 2.3, 3.8, 2.3, -5.0, 2.4, 0, yellow);
      this._box(g, 1.8, 2.2, 1.8, -5.0, 5.4, 0, white);
      this._bell(g, -5.0, 5.5, 0, gold);
      this._cyl(g, 0.65, 0.75, 1.3, 12, -5.0, 7.15, 0, white);
      this._cyl(g, 0.03, 0.68, 2.8, 10, -5.0, 9.2, 0, gold);
      this._cross(g, -5.0, 10.5, 0, 0.65, gold);
      this._pines(g);
    } else if (key === 'ark_assumption_church') {
      // Успенская церковь: белоснежная с красным восьмериковым куполом и высокой шпилевой колокольней
      this._box(g, 11.0, 0.6, 5.4, -0.8, 0.3, 0, greyStone);
      this._box(g, 4.2, 3.8, 4.2, 1.8, 2.5, 0, white);
      this._windows(g, 2, 2.6, 2.11, 1.8, win, 'z', 1.2, 0.36);
      this._cyl(g, 1.5, 1.65, 2.1, 8, 1.8, 5.45, 0, white);
      this._cyl(g, 0.3, 1.6, 1.4, 8, 1.8, 7.2, 0, redRoof);
      this._onion(g, 1.8, 7.85, 0, 0.68, redRoof, gold);
      this._cyl(g, 1.2, 1.2, 2.8, 10, 4.0, 2.0, 0, white);
      this._box(g, 3.0, 2.6, 3.2, -1.8, 1.9, 0, white);
      this._box(g, 2.3, 3.9, 2.3, -4.4, 2.55, 0, white);
      this._cyl(g, 0.9, 1.0, 2.0, 8, -4.4, 5.5, 0, white);
      this._bell(g, -4.4, 5.6, 0, gold);
      this._cyl(g, 0.04, 0.95, 3.2, 8, -4.4, 8.1, 0, redRoof);
      this._cross(g, -4.4, 9.6, 0, 0.65, gold);
      this._pines(g);
    } else if (key === 'ark_nikolo_korel') {
      // Никольская церковь подворья Николо-Корельского монастыря: красный кирпич с белыми наличниками, шатровая колокольня
      this._box(g, 10.0, 0.5, 5.6, -0.5, 0.25, 0, greyStone);
      this._box(g, 4.6, 3.8, 4.6, 1.2, 2.4, 0, redBrick);
      this._box(g, 4.75, 0.25, 4.75, 1.2, 4.3, 0, white);
      this._windows(g, 2, 2.5, 2.31, 2.0, win, 'z', 1.1, 0.35);
      this._cyl(g, 0.7, 0.75, 1.3, 8, 1.2, 5.0, 0, redBrick);
      this._onion(g, 1.2, 5.6, 0, 0.85, greenRoof, gold);
      [[2.4, 1.3], [2.4, -1.3], [0.0, 1.3], [0.0, -1.3]].forEach(([dx, dz]) => {
        this._cyl(g, 0.3, 0.3, 0.9, 8, dx, 4.8, dz, white);
        this._onion(g, dx, 5.2, dz, 0.42, greenRoof, gold);
      });
      this._box(g, 2.4, 2.6, 3.0, -2.3, 1.8, 0, redBrick);
      this._box(g, 2.0, 4.0, 2.0, -4.2, 2.5, 0, redBrick);
      this._cyl(g, 0.12, 1.2, 2.8, 8, -4.2, 5.9, 0, greenRoof);
      this._onion(g, -4.2, 7.25, 0, 0.42, gold, gold);
      this._pines(g);
    } else if (key === 'solombala_marine') {
      // Утраченный Преображенский морской собор в Соломбале: бело-голубой крестово-купольный с адмиралтейским шпилем
      this._box(g, 12.0, 0.6, 7.4, -0.6, 0.3, 0, greyStone);
      this._box(g, 5.8, 4.6, 5.8, 1.4, 2.9, 0, white);
      this._box(g, 7.2, 4.2, 3.0, 1.4, 2.7, 0, white);
      this._box(g, 3.0, 4.2, 7.2, 1.4, 2.7, 0, white);
      this._cyl(g, 1.25, 1.3, 2.2, 8, 1.4, 6.3, 0, white);
      this._onion(g, 1.4, 7.35, 0, 1.15, slateBlue, gold);
      [[2.8, 2.2], [2.8, -2.2], [0.0, 2.2], [0.0, -2.2]].forEach(([dx, dz]) => {
        this._cyl(g, 0.42, 0.42, 1.4, 8, dx, 5.8, dz, white);
        this._onion(g, dx, 6.45, dz, 0.5, slateBlue, gold);
      });
      this._box(g, 2.4, 4.8, 2.4, -4.6, 3.0, 0, white);
      this._box(g, 1.8, 2.6, 1.8, -4.6, 6.7, 0, white);
      this._cyl(g, 0.04, 0.85, 3.8, 8, -4.6, 9.9, 0, gold);
      this._cross(g, -4.6, 11.7, 0, 0.65, gold);
      this._pines(g);
    } else if (key === 'ark_mosque') {
      // Архангельская соборная мечеть: светло-голубой деревянный сруб, белая отделка, зелёная крыша и стройный минарет
      const skyBlue = this._mat(0x7cb9e8);
      const emerald = this._mat(0x15803d, { roughness: 0.5 });
      this._box(g, 6.4, 0.5, 5.6, 0, 0.25, 0, greyStone);
      this._box(g, 5.6, 3.4, 4.8, 0, 2.2, 0, skyBlue);
      this._box(g, 5.75, 0.22, 4.95, 0, 3.85, 0, white);
      this._windows(g, 3, 2.3, 2.41, 3.4, win, 'z', 1.1, 0.38);
      this._windows(g, 3, 2.3, -2.41, 3.4, win, 'z', 1.1, 0.38);
      this._cyl(g, 1.8, 3.6, 1.2, 4, 0, 4.5, 0, emerald);
      this._cyl(g, 1.15, 1.2, 1.1, 8, 0, 5.4, 0, white);
      this._onion(g, 0, 5.9, 0, 0.95, emerald, gold, 'crescent');
      // Slender minaret at corner
      this._box(g, 1.35, 3.9, 1.35, -2.7, 2.2, 1.9, white);
      this._cyl(g, 0.52, 0.62, 3.7, 8, -2.7, 5.9, 1.9, skyBlue);
      this._cyl(g, 0.82, 0.82, 0.24, 8, -2.7, 6.8, 1.9, white);
      this._cyl(g, 0.04, 0.6, 2.3, 8, -2.7, 8.9, 1.9, emerald);
      this._pines(g);
    } else if (key === 'ark_kirk') {
      // Лютеранская кирха Святой Екатерины (1768): жёлтый барочный зал с белыми пилястрами, вальмовая красная кровля, маленькая центральная сигнатурка (БЕЗ высокого шпиля!)
      this._box(g, 8.2, 0.5, 5.2, 0, 0.25, 0, greyStone);
      this._box(g, 7.2, 3.8, 4.6, -0.3, 2.4, 0, yellow);
      // White pilasters along facades
      [-3.1, -1.7, -0.3, 1.1, 2.5].forEach(px => {
        this._box(g, 0.24, 3.8, 4.72, px, 2.4, 0, white);
      });
      this._windows(g, 4, 2.5, 2.32, 4.6, win, 'z', 1.7, 0.45);
      this._windows(g, 4, 2.5, -2.32, 4.6, win, 'z', 1.7, 0.45);
      // Semicircular east apse
      this._cyl(g, 1.7, 1.7, 3.6, 14, 3.3, 2.3, 0, yellow);
      this._cyl(g, 0.2, 1.8, 1.2, 14, 3.3, 4.7, 0, redRoof);
      // Steep baroque hipped roof + small central lantern flèche
      this._cyl(g, 2.2, 4.5, 2.1, 4, -0.3, 5.35, 0, redRoof);
      this._cyl(g, 0.55, 0.6, 1.5, 8, -0.3, 7.1, 0, white);
      this._cyl(g, 0.04, 0.62, 1.6, 8, -0.3, 8.6, 0, darkDome);
      this._box(g, 0.05, 0.7, 0.05, -0.3, 9.7, 0, gold);
      this._box(g, 0.34, 0.05, 0.05, -0.3, 9.85, 0, gold);
      this._pines(g);
    } else if (key === 'ark_synagogue') {
      // Синагога «Звезда Севера» (2018): 3-этажное современное белое и терракотовое здание с арочными окнами и звездой Давида
      const blue = this._mat(0x1d4ed8, { roughness: 0.45 });
      this._box(g, 8.0, 0.4, 5.8, 0, 0.2, 0, greyStone);
      this._box(g, 7.4, 4.5, 5.2, 0, 2.65, 0, white);
      this._box(g, 3.4, 4.9, 5.4, 0, 2.85, 0, redBrick);
      this._windows(g, 4, 1.8, 2.62, 5.4, win, 'z', 1.0, 0.42);
      this._windows(g, 4, 3.5, 2.62, 5.4, win, 'z', 1.0, 0.42);
      this._cyl(g, 1.1, 1.25, 1.0, 12, 0, 5.8, 0, blue);
      const t1 = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.06, 6, 3), gold);
      t1.position.set(0, 7.05, 0);
      const t2 = t1.clone();
      t2.rotation.z = Math.PI;
      g.add(t1, t2);
      this._pines(g);
    } else if (key === 'solovki_kremlin') {
      // Соловецкий кремль: мощные валунные стены, 4 угловые круглые башни с конусами, Преображенский собор с одним мощным центральным куполом и 4 угловыми главками, Белое море сбоку
      this._box(g, 13.5, 0.35, 11.5, 0, 0.18, 0, greyStone);
      this._box(g, 14.5, 0.12, 3.2, 0, 0.06, 7.2, water);
      // Boulder walls
      this._box(g, 11.4, 2.3, 0.75, 0, 1.15, 4.6, boulder);
      this._box(g, 11.4, 2.3, 0.75, 0, 1.15, -4.6, boulder);
      this._box(g, 0.75, 2.3, 9.2, 5.7, 1.15, 0, boulder);
      this._box(g, 0.75, 2.3, 9.2, -5.7, 1.15, 0, boulder);
      // Iconic round/polygonal boulder corner towers
      [[5.7, 4.6], [5.7, -4.6], [-5.7, 4.6], [-5.7, -4.6]].forEach(([tx, tz]) => {
        this._cyl(g, 0.9, 1.15, 3.7, 14, tx, 1.85, tz, boulder);
        this._cyl(g, 0.06, 1.1, 2.2, 14, tx, 4.8, tz, oldWood);
      });
      // White Preobrazhensky Cathedral with signature broad central helmet dome
      this._box(g, 4.4, 4.2, 4.2, 0.8, 2.2, 0, white);
      this._cyl(g, 1.05, 1.1, 1.6, 14, 0.8, 5.1, 0, white);
      this._helmetDome(g, 0.8, 5.85, 0, 1.25, greenRoof, gold);
      [[2.2, 1.4], [2.2, -1.4], [-0.6, 1.4], [-0.6, -1.4]].forEach(([dx, dz]) => {
        this._cyl(g, 0.36, 0.38, 1.1, 10, dx, 4.6, dz, white);
        this._helmetDome(g, dx, 5.15, dz, 0.45, greenRoof, gold);
      });
      // Belltower & Uspensky refectory
      this._box(g, 3.2, 2.4, 2.6, -2.5, 1.3, -1.4, white);
      this._box(g, 1.6, 5.2, 1.6, -2.8, 2.6, 1.8, white);
      this._cyl(g, 0.05, 0.9, 2.5, 8, -2.8, 6.45, 1.8, greenRoof);
      this._cross(g, -2.8, 7.65, 1.8, 0.65, gold);
    } else if (key === 'nenoksa_5tent' || key === 'nenoksa_5tent_single') {
      // Троицкая церковь в Нёноксе — УНИКАЛЬНЫЙ 5-шатёрный деревянный храм России!
      const build5Tent = (xOff, zOff, sc) => {
        const sub = new THREE.Group();
        sub.position.set(xOff, 0, zOff);
        sub.scale.setScalar(sc);
        this._box(sub, 5.2, 0.5, 5.2, 0, 0.25, 0, greyStone);
        this._box(sub, 4.4, 3.4, 4.4, 0, 2.2, 0, wood);
        this._cyl(sub, 1.65, 1.8, 2.4, 8, 0, 5.0, 0, wood);
        this._cyl(sub, 0.22, 1.75, 4.4, 8, 0, 8.4, 0, silverLemeh);
        this._onion(sub, 0, 10.6, 0, 0.65, silverLemeh, gold);
        // 4 surrounding side tents on cardinal arms!
        [[3.0, 0], [-3.0, 0], [0, 3.0], [0, -3.0]].forEach(([ax, az]) => {
          this._box(sub, 2.2, 2.9, 2.2, ax, 1.7, az, wood);
          this._cyl(sub, 0.85, 0.95, 1.5, 8, ax, 3.9, az, wood);
          this._cyl(sub, 0.14, 0.98, 2.7, 8, ax, 6.0, az, silverLemeh);
          this._onion(sub, ax, 7.35, az, 0.4, silverLemeh, gold);
        });
        g.add(sub);
      };
      if (key === 'nenoksa_5tent_single') {
        build5Tent(0, 0, 1.0);
      } else {
        build5Tent(1.2, -1.6, 0.72);
        // Nikolskaya winter church & wooden belltower
        this._box(g, 3.2, 2.2, 2.8, -3.2, 1.1, 2.4, wood);
        this._gableRoof(g, 3.0, 1.2, 3.4, -3.2, 2.8, 2.4, silverLemeh);
        this._onion(g, -3.2, 3.35, 2.4, 0.45, silverLemeh, gold);
        this._box(g, 2.0, 3.2, 2.0, 4.2, 1.6, 3.0, wood);
        this._cyl(g, 0.15, 1.2, 2.8, 8, 4.2, 4.6, 3.0, silverLemeh);
        this._onion(g, 4.2, 6.0, 3.0, 0.4, silverLemeh, gold);
      }
      this._pines(g);
    } else if (key === 'lyadiny_pokrov') {
      // Покровская церковь в Лядинах (утрачена в 2013): знаменитый 12-главый деревянный храм с шатром и ступенчатыми бочками
      this._box(g, 5.4, 0.5, 5.4, 0, 0.25, 0, greyStone);
      this._box(g, 4.6, 3.2, 4.6, 0, 2.1, 0, oldWood);
      this._cyl(g, 1.9, 2.1, 2.6, 8, 0, 5.0, 0, oldWood);
      this._cyl(g, 0.25, 2.0, 4.5, 8, 0, 8.5, 0, silverLemeh);
      this._onion(g, 0, 10.75, 0, 0.72, silverLemeh, gold);
      // 4 cardinal prirubs with double-tiered gables & multiple onion domes (12 domes silhouette)
      [[3.1, 0], [-3.1, 0], [0, 3.1], [0, -3.1]].forEach(([ax, az]) => {
        this._box(g, 2.0, 2.6, 2.0, ax, 1.6, az, oldWood);
        this._cyl(g, 0.15, 1.2, 1.4, 4, ax, 3.5, az, silverLemeh);
        this._onion(g, ax, 4.2, az, 0.44, silverLemeh, gold);
        this._onion(g, ax * 0.7, 5.2, az * 0.7, 0.36, silverLemeh, gold);
      });
      [[2.2, 2.2], [2.2, -2.2], [-2.2, 2.2], [-2.2, -2.2]].forEach(([dx, dz]) => {
        this._onion(g, dx, 3.9, dz, 0.3, silverLemeh, gold);
      });
      this._porch(g, -4.6, 0.2, 0, darkTrim, silverLemeh);
      this._pines(g);
    } else if (key === 'saunino_complex') {
      // Саунинский погост (1665): шатровая церковь Иоанна Златоуста + прирубленная трапезная + отдельно стоящая 6-гранная колокольня
      this._box(g, 5.0, 0.5, 5.0, -1.2, 0.25, 0, greyStone);
      this._box(g, 4.2, 3.2, 4.2, -1.2, 2.1, 0, oldWood);
      this._cyl(g, 1.9, 2.05, 2.4, 8, -1.2, 4.9, 0, oldWood);
      this._cyl(g, 0.26, 2.05, 4.3, 8, -1.2, 8.2, 0, silverLemeh);
      this._onion(g, -1.2, 10.35, 0, 0.68, silverLemeh, gold);
      this._box(g, 3.2, 2.2, 3.4, -4.4, 1.3, 0, oldWood);
      this._gableRoof(g, 3.4, 1.1, 3.3, -4.4, 2.9, 0, silverLemeh);
      // Iconic detached 6-sided belltower
      this._cyl(g, 1.45, 1.65, 4.8, 6, 4.0, 2.4, 1.2, oldWood);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        this._cyl(g, 0.09, 0.09, 1.5, 6, 4.0 + Math.cos(a) * 1.2, 5.5, 1.2 + Math.sin(a) * 1.2, darkTrim);
      }
      this._bell(g, 4.0, 5.5, 1.2, gold);
      this._cyl(g, 0.18, 1.65, 3.2, 6, 4.0, 7.8, 1.2, silverLemeh);
      this._onion(g, 4.0, 9.4, 1.2, 0.45, silverLemeh, gold);
      this._pines(g);
    } else if (key === 'berezhnaya_kub') {
      // Бережная Дуброва (1678): кубоватый 5-главый храм Поонежья
      this._box(g, 5.2, 0.5, 5.2, 0, 0.25, 0, greyStone);
      this._box(g, 4.5, 4.0, 4.5, 0, 2.5, 0, oldWood);
      this._cyl(g, 2.9, 2.45, 1.2, 4, 0, 5.1, 0, silverLemeh);
      this._cyl(g, 1.1, 2.9, 1.8, 4, 0, 6.6, 0, silverLemeh);
      this._cyl(g, 0.35, 0.35, 0.8, 8, 0, 7.7, 0, oldWood);
      this._onion(g, 0, 8.05, 0, 0.88, silverLemeh, gold);
      [[1.55, 1.55], [1.55, -1.55], [-1.55, 1.55], [-1.55, -1.55]].forEach(([dx, dz]) => {
        this._cyl(g, 0.24, 0.24, 0.7, 8, dx, 6.3, dz, oldWood);
        this._onion(g, dx, 6.6, dz, 0.46, silverLemeh, gold);
      });
      this._box(g, 3.0, 2.2, 3.4, -3.5, 1.3, 0, oldWood);
      this._gableRoof(g, 3.4, 1.1, 3.2, -3.5, 2.9, 0, silverLemeh);
      this._porch(g, -5.4, 0.2, 0, darkTrim, silverLemeh);
      this._pines(g);
    } else if (key === 'lyavlya_tent') {
      // Никольская церковь в Лявле (1584): древнейший ВОСЬМЕРИК ОТ ЗЕМЛИ (без четверика!) с мощным шатром
      this._cyl(g, 2.75, 2.85, 0.5, 8, 0, 0.25, 0, greyStone);
      this._cyl(g, 2.45, 2.6, 5.6, 8, 0, 3.3, 0, oldWood);
      this._cyl(g, 2.78, 2.5, 0.45, 8, 0, 6.2, 0, darkTrim);
      this._cyl(g, 0.32, 2.65, 5.2, 8, 0, 9.0, 0, silverLemeh);
      this._onion(g, 0, 11.6, 0, 0.72, silverLemeh, gold);
      // Small eastern apse + western covered porch
      this._box(g, 1.9, 2.2, 2.2, 2.8, 1.3, 0, oldWood);
      this._gableRoof(g, 2.2, 1.0, 2.0, 2.8, 2.8, 0, silverLemeh);
      this._porch(g, -3.0, 0.2, 0, darkTrim, silverLemeh);
      this._pines(g);
    } else if (key === 'piyala_ascension') {
      // Вознесенская церковь в Пияле (45 м, утрачена) + кубоватый Климентовский храм
      this._box(g, 5.0, 0.5, 5.0, 1.2, 0.25, -1.2, greyStone);
      this._box(g, 4.2, 4.2, 4.2, 1.2, 2.6, -1.2, oldWood);
      this._cyl(g, 1.95, 2.1, 3.4, 8, 1.2, 6.4, -1.2, oldWood);
      this._cyl(g, 0.25, 2.1, 5.4, 8, 1.2, 10.8, -1.2, silverLemeh);
      this._onion(g, 1.2, 13.5, -1.2, 0.72, silverLemeh, gold);
      // Companion kubovaty church
      this._box(g, 3.2, 2.8, 3.2, -3.4, 1.4, 2.0, oldWood);
      this._cyl(g, 1.9, 1.6, 0.9, 4, -3.4, 3.25, 2.0, silverLemeh);
      this._cyl(g, 0.7, 1.9, 1.2, 4, -3.4, 4.3, 2.0, silverLemeh);
      this._onion(g, -3.4, 5.0, 2.0, 0.5, silverLemeh, gold);
      this._pines(g);
    } else if (key === 'solvychegodsk_blagov') {
      // Благовещенский собор в Сольвычегодске (1560–1584): белый камень, высокий подклет, открытое гульбище, кокошники, 5 глав, пристроенная шатровая колокольня
      this._box(g, 8.2, 1.2, 7.6, 0, 0.6, 0, greyStone);
      this._box(g, 6.4, 4.4, 6.0, 0.4, 3.4, 0, white);
      this._windows(g, 3, 3.4, 3.01, 3.6, win, 'z', 1.2, 0.35);
      // Tiered kokoshniki
      this._box(g, 6.6, 0.5, 6.2, 0.4, 5.7, 0, white);
      this._cyl(g, 0.95, 1.0, 1.8, 14, 0.4, 6.8, 0, white);
      this._onion(g, 0.4, 7.7, 0, 1.05, greenRoof, gold);
      [[2.1, 1.8], [2.1, -1.8], [-1.3, 1.8], [-1.3, -1.8]].forEach(([dx, dz]) => {
        this._cyl(g, 0.45, 0.48, 1.4, 12, dx, 6.4, dz, white);
        this._onion(g, dx, 7.05, dz, 0.52, greenRoof, gold);
      });
      // Corner tent belltower
      this._box(g, 2.2, 5.0, 2.2, -3.5, 3.1, 2.4, white);
      this._cyl(g, 0.95, 1.05, 1.6, 8, -3.5, 6.4, 2.4, white);
      this._bell(g, -3.5, 6.4, 2.4, gold);
      this._cyl(g, 0.14, 1.15, 3.1, 8, -3.5, 8.75, 2.4, greenRoof);
      this._onion(g, -3.5, 10.3, 2.4, 0.4, gold, gold);
      this._pines(g);
    } else if (key === 'solvychegodsk_vveden') {
      // Введенский собор в Сольвычегодске (1688–1712): красное строгановское барокко с резными белыми наличниками и 5 золотыми главами
      this._box(g, 8.4, 0.9, 7.2, 0, 0.45, 0, white);
      this._box(g, 6.4, 4.4, 5.8, 0, 3.1, 0, redBrick);
      this._box(g, 6.6, 0.25, 6.0, 0, 5.3, 0, white);
      this._windows(g, 3, 3.2, 2.91, 3.6, white, 'z', 1.4, 0.55);
      this._windows(g, 3, 3.2, 2.93, 3.6, win, 'z', 1.1, 0.32);
      this._cyl(g, 1.6, 1.8, 1.6, 8, 0, 6.1, 0, redBrick);
      this._cyl(g, 0.85, 0.9, 1.5, 8, 0, 7.6, 0, redBrick);
      this._onion(g, 0, 8.3, 0, 1.05, gold, gold);
      [[1.9, 1.7], [1.9, -1.7], [-1.9, 1.7], [-1.9, -1.7]].forEach(([dx, dz]) => {
        this._cyl(g, 0.42, 0.44, 1.3, 8, dx, 6.1, dz, redBrick);
        this._onion(g, dx, 6.7, dz, 0.52, gold, gold);
      });
      this._pines(g);
    } else if (key === 'kargopol_christmas') {
      // Христорождественский собор в Каргополе (1562): суровый белый куб с мощными наклонными КОНТРФОРСАМИ и классической колокольней
      this._box(g, 11.4, 0.6, 7.2, -0.5, 0.3, 0, greyStone);
      this._box(g, 6.2, 4.8, 6.0, 1.4, 3.0, 0, white);
      // Iconic heavy sloping buttresses!
      [-1.4, 1.4, 4.2].forEach(bx => {
        const b1 = this._cyl(g, 0.28, 0.65, 3.8, 4, bx, 2.1, 3.35, white);
        b1.rotation.y = Math.PI / 4;
        const b2 = this._cyl(g, 0.28, 0.65, 3.8, 4, bx, 2.1, -3.35, white);
        b2.rotation.y = Math.PI / 4;
      });
      this._cyl(g, 0.95, 1.0, 1.6, 14, 1.4, 6.2, 0, white);
      this._onion(g, 1.4, 6.95, 0, 1.1, darkDome, gold);
      [[3.1, 1.8], [3.1, -1.8], [-0.3, 1.8], [-0.3, -1.8]].forEach(([dx, dz]) => {
        this._cyl(g, 0.45, 0.48, 1.2, 12, dx, 6.0, dz, white);
        this._onion(g, dx, 6.55, dz, 0.52, darkDome, gold);
      });
      // Attached 18th-century white classical belltower
      this._box(g, 2.5, 4.2, 2.5, -4.6, 2.7, 0, white);
      this._box(g, 2.0, 2.4, 2.0, -4.6, 6.0, 0, white);
      this._bell(g, -4.6, 6.1, 0, gold);
      this._cyl(g, 0.65, 0.75, 1.4, 12, -4.6, 7.9, 0, white);
      this._onion(g, -4.6, 8.6, 0, 0.65, darkDome, gold);
      this._pines(g);
    } else if (key === 'kiy_island') {
      // Кийский Крестный монастырь (1656): гранитная скала посреди Белого моря, каменный Крестовоздвиженский собор
      this._cyl(g, 10.5, 11.5, 0.2, 32, 0, 0.1, 0, water);
      this._cyl(g, 6.2, 7.8, 1.4, 12, 0, 0.8, 0, boulder);
      this._box(g, 5.0, 3.8, 4.6, 0.6, 3.2, 0, white);
      this._cyl(g, 0.85, 0.9, 1.5, 12, 0.6, 5.8, 0, white);
      this._onion(g, 0.6, 6.5, 0, 0.95, darkDome, gold);
      [[1.9, 1.4], [1.9, -1.4], [-0.7, 1.4], [-0.7, -1.4]].forEach(([dx, dz]) => {
        this._cyl(g, 0.36, 0.38, 1.0, 10, dx, 5.5, dz, white);
        this._onion(g, dx, 5.95, dz, 0.44, darkDome, gold);
      });
      this._box(g, 3.2, 2.4, 2.8, -3.2, 2.5, 0, white);
      this._box(g, 1.4, 3.8, 1.4, -4.2, 3.2, 1.6, white);
      this._cyl(g, 0.08, 0.8, 1.8, 8, -4.2, 6.0, 1.6, darkDome);
    } else if (key === 'antoniev_siysky' || key === 'verkola_monastery') {
      // Приозёрные / приречные каменные монастыри Архангельской области
      this._box(g, 13.0, 0.15, 2.6, 0, 0.08, 6.6, water);
      this._box(g, 10.6, 1.6, 0.45, 0, 0.8, 4.2, white);
      this._box(g, 10.6, 1.6, 0.45, 0, 0.8, -4.2, white);
      this._box(g, 0.45, 1.6, 8.4, 5.3, 0.8, 0, white);
      this._box(g, 0.45, 1.6, 8.4, -5.3, 0.8, 0, white);
      [[5.3, 4.2], [5.3, -4.2], [-5.3, 4.2], [-5.3, -4.2]].forEach(([tx, tz]) => {
        this._cyl(g, 0.62, 0.72, 2.6, 10, tx, 1.3, tz, white);
        this._cyl(g, 0.06, 0.82, 1.5, 10, tx, 3.35, tz, greenRoof);
      });
      this._box(g, 4.2, 3.8, 4.0, 0.8, 1.9, 0, white);
      this._cyl(g, 0.7, 0.75, 1.5, 12, 0.8, 4.5, 0, white);
      this._onion(g, 0.8, 5.2, 0, 0.9, key === 'verkola_monastery' ? gold : greenRoof, gold);
      [[2.0, 1.2], [2.0, -1.2], [-0.4, 1.2], [-0.4, -1.2]].forEach(([dx, dz]) => {
        this._cyl(g, 0.34, 0.34, 1.1, 10, dx, 4.3, dz, white);
        this._onion(g, dx, 4.8, dz, 0.44, key === 'verkola_monastery' ? gold : greenRoof, gold);
      });
      this._box(g, 1.8, 5.2, 1.8, -2.9, 2.6, 0, white);
      this._cyl(g, 0.06, 0.95, 2.4, 8, -2.9, 6.4, 0, greenRoof);
      this._cross(g, -2.9, 7.6, 0, 0.65, gold);
      this._pines(g);
    } else if (key === 'vorzogory_troinik') {
      // Ворзогорский тройник: кубоватый Никольский храм (5 глав) + зимняя Введенская + отдельно стоящая колокольня в деревянной ограде
      // Wooden fence
      this._box(g, 10.6, 0.8, 0.25, 0, 0.4, 4.6, darkTrim);
      this._box(g, 10.6, 0.8, 0.25, 0, 0.4, -4.6, darkTrim);
      this._box(g, 0.25, 0.8, 9.2, 5.3, 0.4, 0, darkTrim);
      this._box(g, 0.25, 0.8, 9.2, -5.3, 0.4, 0, darkTrim);
      // 5-domed kubovaty Nikoslkaya
      this._box(g, 3.6, 3.1, 3.6, 1.6, 1.55, -1.5, oldWood);
      this._cyl(g, 2.2, 1.9, 0.9, 4, 1.6, 3.55, -1.5, silverLemeh);
      this._cyl(g, 0.9, 2.2, 1.3, 4, 1.6, 4.65, -1.5, silverLemeh);
      this._onion(g, 1.6, 5.4, -1.5, 0.65, silverLemeh, gold);
      [[2.7, -0.4], [2.7, -2.6], [0.5, -0.4], [0.5, -2.6]].forEach(([dx, dz]) => {
        this._onion(g, dx, 4.5, dz, 0.35, silverLemeh, gold);
      });
      // Warm Vvedenskaya church
      this._box(g, 3.2, 2.2, 2.6, -2.6, 1.1, 1.8, oldWood);
      this._gableRoof(g, 2.8, 1.1, 3.3, -2.6, 2.7, 1.8, silverLemeh);
      this._onion(g, -2.6, 3.2, 1.8, 0.42, silverLemeh, gold);
      // Freestanding 8-sided belltower
      this._box(g, 2.2, 2.8, 2.2, 2.6, 1.4, 2.4, oldWood);
      this._cyl(g, 1.0, 1.1, 2.0, 8, 2.6, 3.8, 2.4, oldWood);
      this._bell(g, 2.6, 5.2, 2.4, gold);
      this._cyl(g, 0.14, 1.2, 2.6, 8, 2.6, 6.3, 2.4, silverLemeh);
      this._onion(g, 2.6, 7.6, 2.4, 0.4, silverLemeh, gold);
      this._pines(g);
    } else if (key === 'kizhi_transfiguration') {
      // Кижи, Преображенская церковь (1714, 22-главая!): 3-ярусный восьмерик с бочками и 22 серебристыми главками
      this._cyl(g, 3.0, 3.1, 0.45, 8, 0, 0.22, 0, greyStone);
      this._cyl(g, 2.4, 2.5, 2.8, 8, 0, 1.85, 0, oldWood);
      this._cyl(g, 1.75, 1.85, 2.2, 8, 0, 4.35, 0, oldWood);
      this._cyl(g, 1.15, 1.25, 1.8, 8, 0, 6.35, 0, oldWood);
      this._cyl(g, 0.55, 0.6, 1.2, 8, 0, 7.85, 0, oldWood);
      this._onion(g, 0, 8.4, 0, 0.85, silverLemeh, gold);
      // 4 cardinal arms with 3-tier bochkas & onion domes (creates unmistakable 22-dome silhouette)
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dz]) => {
        this._box(g, 1.7, 2.5, 1.7, dx * 2.5, 1.5, dz * 2.5, oldWood);
        this._onion(g, dx * 2.7, 2.9, dz * 2.7, 0.36, silverLemeh, gold);
        this._onion(g, dx * 2.2, 4.0, dz * 2.2, 0.38, silverLemeh, gold);
        this._onion(g, dx * 1.65, 5.4, dz * 1.65, 0.34, silverLemeh, gold);
        this._onion(g, dx * 1.1, 6.9, dz * 1.1, 0.3, silverLemeh, gold);
      });
      [[1.7, 1.7], [1.7, -1.7], [-1.7, 1.7], [-1.7, -1.7]].forEach(([dx, dz]) => {
        this._onion(g, dx, 3.3, dz, 0.3, silverLemeh, gold);
      });
      this._porch(g, -4.1, 0.2, 0, darkTrim, silverLemeh);
      this._pines(g);
    } else if (key === 'spb_isaac') {
      // Исаакиевский собор (Санкт-Петербург): 4 коринфских портика, колоннадный барабан и золотой купол
      const marble = this._mat(0xdfd8cc);
      this._box(g, 10.6, 0.7, 9.4, 0, 0.35, 0, greyStone);
      this._box(g, 8.2, 4.2, 7.4, 0, 2.8, 0, marble);
      // 4 column porticos
      [-4.1, 4.1].forEach(zSide => {
        [-1.8, -0.9, 0, 0.9, 1.8].forEach(cx => this._cyl(g, 0.16, 0.18, 3.6, 10, cx, 2.5, zSide, redBrick));
        this._gableRoof(g, 4.4, 0.95, 1.2, 0, 4.75, zSide, marble, Math.PI / 2);
      });
      [-4.5, 4.5].forEach(xSide => {
        [-1.5, -0.5, 0.5, 1.5].forEach(cz => this._cyl(g, 0.16, 0.18, 3.6, 10, xSide, 2.5, cz, redBrick));
        this._gableRoof(g, 4.0, 0.95, 1.2, xSide, 4.75, 0, marble, 0);
      });
      // Main colonnaded drum + massive golden hemisphere dome
      this._cyl(g, 2.15, 2.25, 2.4, 24, 0, 6.1, 0, marble);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        this._cyl(g, 0.11, 0.12, 2.2, 8, Math.cos(a) * 2.45, 6.0, Math.sin(a) * 2.45, redBrick);
      }
      const bigDome = new THREE.Mesh(new THREE.SphereGeometry(2.25, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), gold);
      bigDome.position.set(0, 7.3, 0);
      g.add(bigDome);
      this._cyl(g, 0.38, 0.42, 1.1, 12, 0, 9.9, 0, gold);
      this._cross(g, 0, 10.45, 0, 0.85, gold);
      // 4 corner belfries
      [[3.1, 2.7], [3.1, -2.7], [-3.1, 2.7], [-3.1, -2.7]].forEach(([dx, dz]) => {
        this._cyl(g, 0.52, 0.55, 1.5, 10, dx, 5.65, dz, marble);
        this._helmetDome(g, dx, 6.4, dz, 0.55, gold, gold);
      });
    } else if (key === 'spb_spas_krovi') {
      // Спас на Крови: красный кирпич, высокий центральный шатёр, многоцветные луковичные главы и западная колокольня
      const multiBlue = this._mat(0x2563eb, { roughness: 0.35, metalness: 0.45 });
      const multiGreen = this._mat(0x16a34a, { roughness: 0.35, metalness: 0.45 });
      this._box(g, 9.2, 0.5, 7.0, 0, 0.25, 0, greyStone);
      this._box(g, 5.4, 4.0, 5.4, 0.6, 2.5, 0, redBrick);
      this._cyl(g, 1.35, 1.55, 2.2, 8, 0.6, 5.6, 0, redBrick);
      this._cyl(g, 0.28, 1.55, 3.8, 8, 0.6, 8.6, 0, multiBlue);
      this._onion(g, 0.6, 10.5, 0, 0.78, gold, gold);
      [[2.4, 1.8], [2.4, -1.8], [-1.2, 1.8], [-1.2, -1.8]].forEach(([dx, dz], idx) => {
        this._cyl(g, 0.46, 0.5, 1.5, 8, dx, 5.2, dz, redBrick);
        this._onion(g, dx, 5.9, dz, 0.58, idx % 2 === 0 ? multiGreen : multiBlue, gold);
      });
      // Western tall belltower
      this._box(g, 2.3, 5.2, 2.3, -3.3, 3.1, 0, redBrick);
      this._cyl(g, 0.14, 1.25, 2.8, 8, -3.3, 7.1, 0, greenRoof);
      this._onion(g, -3.3, 8.5, 0, 0.55, gold, gold);
      this._pines(g);
    } else if (key === 'spb_mosque') {
      // Санкт-Петербургская соборная мечеть: серая гранитная кладка, бирюзовый ребристый купол, портал и 2 стройных минарета
      const turq = this._mat(0x0ea5e9, { roughness: 0.35, metalness: 0.25 });
      this._box(g, 9.2, 0.5, 7.6, 0, 0.25, 0, greyStone);
      this._box(g, 7.2, 3.8, 6.4, 0, 2.4, 0, boulder);
      this._box(g, 2.6, 4.9, 1.2, 0, 2.7, 3.4, turq);
      this._cyl(g, 2.1, 2.2, 1.6, 16, 0, 5.1, 0, boulder);
      this._onion(g, 0, 5.85, 0, 1.65, turq, gold, 'crescent');
      // 2 tall minarets
      [-3.4, 3.4].forEach(mx => {
        this._cyl(g, 0.42, 0.55, 7.6, 12, mx, 4.3, 2.6, boulder);
        this._cyl(g, 0.65, 0.65, 0.24, 12, mx, 7.3, 2.6, turq);
        this._cyl(g, 0.05, 0.5, 1.6, 12, mx, 8.9, 2.6, turq);
      });
    } else if (key === 'spb_datsan') {
      // Дацан Гунзэчойнэй (Санкт-Петербург): тибетские трапециевидные тёмно-красные стены, портик и золотой ганджир
      const darkRed = this._mat(0x6b2121, { roughness: 0.82 });
      this._box(g, 8.2, 0.6, 7.2, 0, 0.3, 0, greyStone);
      this._cyl(g, 3.6, 4.1, 4.2, 4, 0, 2.7, 0, darkRed).rotation.y = Math.PI / 4;
      this._box(g, 5.4, 0.35, 5.4, 0, 4.95, 0, gold);
      this._box(g, 3.6, 1.3, 3.6, 0, 5.75, 0, darkRed);
      this._cyl(g, 0.8, 2.6, 1.1, 4, 0, 6.95, 0, gold).rotation.y = Math.PI / 4;
      this._cyl(g, 0.12, 0.3, 1.2, 8, 0, 8.1, 0, gold);
      // Front 4-column portico
      [-1.1, -0.4, 0.4, 1.1].forEach(cx => this._cyl(g, 0.12, 0.14, 3.0, 10, cx, 1.8, 3.2, redBrick));
      this._pines(g);
    } else if (key === 'kaliningrad_cathedral') {
      // Кафедральный собор на острове Канта (Калининград): остров, высокий готический краснокирпичный неф и 2 несимметричные западные башни
      this._cyl(g, 11.2, 12.0, 0.2, 32, 0, 0.1, 0, water);
      this._cyl(g, 7.8, 8.4, 0.55, 16, 0, 0.45, 0, greyStone);
      this._box(g, 7.2, 4.2, 4.2, 0.8, 2.8, 0, redBrick);
      this._windows(g, 5, 2.9, 2.11, 5.6, win, 'z', 2.0, 0.34);
      this._windows(g, 5, 2.9, -2.11, 5.6, win, 'z', 2.0, 0.34);
      this._gableRoof(g, 4.4, 2.2, 7.3, 0.8, 6.0, 0, redRoof);
      // Twin asymmetric western towers
      this._box(g, 2.0, 6.8, 1.8, -3.5, 4.1, -1.2, redBrick);
      this._cyl(g, 0.05, 1.0, 3.4, 8, -3.5, 9.2, -1.2, darkDome);
      this._box(g, 2.0, 5.8, 1.8, -3.5, 3.6, 1.2, redBrick);
      this._gableRoof(g, 1.8, 1.2, 2.0, -3.5, 7.1, 1.2, redRoof);
    } else if (key === 'novgorod_sofia') {
      // Софийский собор в Великом Новгороде (1045): суровый древний белый собор с золотым центральным и 4 серебряными шлемовидными куполами
      this._box(g, 8.6, 0.5, 8.0, 0, 0.25, 0, greyStone);
      this._box(g, 7.2, 4.6, 6.8, 0, 2.8, 0, white);
      [-1.7, 0, 1.7].forEach(z => {
        this._cyl(g, 0.95, 0.95, 3.6, 12, 3.7, 2.3, z, white);
        this._cyl(g, 0.1, 1.0, 0.8, 12, 3.7, 4.5, z, silverLemeh);
      });
      this._cyl(g, 1.1, 1.15, 1.9, 14, 0, 6.0, 0, white);
      this._helmetDome(g, 0, 6.95, 0, 1.3, gold, gold);
      [[2.1, 1.9], [2.1, -1.9], [-2.1, 1.9], [-2.1, -1.9]].forEach(([dx, dz]) => {
        this._cyl(g, 0.55, 0.58, 1.4, 12, dx, 5.8, dz, white);
        this._helmetDome(g, dx, 6.5, dz, 0.65, silverLemeh, gold);
      });
      this._pines(g);
    } else if (key === 'kronstadt_naval') {
      // Морской Никольский собор в Кронштадте: неовизантийский кремовый собор с гигантским низким золотым куполом
      this._box(g, 9.8, 0.6, 9.2, 0, 0.3, 0, greyStone);
      this._box(g, 7.8, 4.0, 7.4, 0, 2.6, 0, cream);
      this._box(g, 8.8, 3.8, 4.2, 0, 2.5, 0, cream);
      this._box(g, 4.2, 3.8, 8.8, 0, 2.5, 0, cream);
      this._cyl(g, 2.45, 2.55, 1.6, 24, 0, 5.4, 0, cream);
      const byzDome = new THREE.Mesh(new THREE.SphereGeometry(2.55, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.45), gold);
      byzDome.position.set(0, 6.1, 0);
      g.add(byzDome);
      this._cross(g, 0, 8.65, 0, 0.8, gold);
      [-2.4, 2.4].forEach(bz => {
        this._box(g, 1.4, 5.2, 1.4, -4.1, 3.2, bz, cream);
        this._helmetDome(g, -4.1, 5.8, bz, 0.65, gold, gold);
      });
    }

    this.scene.add(g);
    this.currentGroup = g;
    if (resetCam) this._fitCamera(g);
  }

  dispose() {
    this.pause();
    this._clearCurrentGroup();
    this._onionGeo?.dispose();
    this._helmetGeo?.dispose();
    if (this.resizeObserver) this.resizeObserver.disconnect();
    this.renderer.dispose();
  }
}
