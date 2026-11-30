import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export class Sacred3DViewer {
  constructor(canvas) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 16 / 10, 0.1, 200);
    this.camera.position.set(14, 10.5, 16);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 1.1;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 38;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.03;
    this.controls.target.set(0, 3.2, 0);

    this.mode = 'historical';
    this.isNight = false;
    this.currentGroup = null;
    this.currentObj = null;
    this.animId = null;

    this._setupLights();
    this._setupBase();
    this._setupResize();
    this._animate();
  }

  _setupLights() {
    this.ambient = new THREE.AmbientLight(0xdce8f5, 0.9);
    this.scene.add(this.ambient);

    this.hemi = new THREE.HemisphereLight(0xeef6ff, 0x3b4d3b, 0.65);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff4df, 1.55);
    this.sun.position.set(16, 22, 14);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.camera.near = 2;
    this.sun.shadow.camera.far = 60;
    const d = 14;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.scene.add(this.sun);

    this.fill = new THREE.DirectionalLight(0x9bc5f2, 0.45);
    this.fill.position.set(-14, 8, -12);
    this.scene.add(this.fill);

    this._applyAtmosphere();
  }

  _setupBase() {
    const baseGeo = new THREE.CylinderGeometry(11.5, 12.2, 0.7, 48);
    this.baseMat = new THREE.MeshStandardMaterial({ color: 0x3a4a3f, roughness: 0.92 });
    const base = new THREE.Mesh(baseGeo, this.baseMat);
    base.position.y = -0.35;
    base.receiveShadow = true;
    this.scene.add(base);

    const grid = new THREE.GridHelper(22, 22, 0x4b637a, 0x2c3c4c);
    grid.position.y = 0.01;
    grid.material.opacity = 0.25;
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
    this.animId = requestAnimationFrame(() => this._animate());
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  setAutoRotate(val) {
    this.controls.autoRotate = val;
  }

  setNight(val) {
    this.isNight = val;
    this._applyAtmosphere();
  }

  setMode(mode) {
    this.mode = mode;
    if (this.currentObj) {
      this.loadObject(this.currentObj, false);
    }
  }

  resetCamera() {
    this.camera.position.set(14, 10.5, 16);
    this.controls.target.set(0, 3.2, 0);
    this.controls.update();
  }

  _applyAtmosphere() {
    if (this.isNight) {
      this.scene.background = new THREE.Color(0x0a1420);
      this.ambient.intensity = 0.45;
      this.hemi.color.setHex(0x34d399);
      this.hemi.groundColor.setHex(0x0f172a);
      this.hemi.intensity = 0.55;
      this.sun.color.setHex(0x93c5fd);
      this.sun.intensity = 0.85;
      if (this.baseMat) this.baseMat.color.setHex(0x23303d);
    } else {
      this.scene.background = new THREE.Color(0x1f3042);
      this.ambient.intensity = 0.9;
      this.hemi.color.setHex(0xeef6ff);
      this.hemi.groundColor.setHex(0x3b4d3b);
      this.hemi.intensity = 0.65;
      this.sun.color.setHex(0xfff4df);
      this.sun.intensity = 1.55;
      if (this.baseMat) this.baseMat.color.setHex(0x3a4a3f);
    }
  }

  _makeMat(hex, opts = {}) {
    if (this.mode === 'blueprint') {
      return new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0369a1,
        emissiveIntensity: 0.45,
        wireframe: true,
        transparent: true,
        opacity: 0.88
      });
    }
    if (this.mode === 'ghost') {
      return new THREE.MeshStandardMaterial({
        color: 0xfca5a5,
        emissive: 0x991b1b,
        emissiveIntensity: 0.25,
        transparent: true,
        opacity: 0.44,
        roughness: 0.4
      });
    }
    return new THREE.MeshStandardMaterial({
      color: hex,
      roughness: opts.roughness ?? 0.78,
      metalness: opts.metalness ?? 0.08
    });
  }

  _addBox(group, w, h, d, x, y, z, mat) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  }

  _addCyl(group, rt, rb, h, seg, x, y, z, mat) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  }

  _addOnionDome(group, x, y, z, scale, domeMat, crossMat, kind = 'orthodox') {
    const pts = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(0.42 * scale, 0.12 * scale),
      new THREE.Vector2(0.56 * scale, 0.42 * scale),
      new THREE.Vector2(0.45 * scale, 0.78 * scale),
      new THREE.Vector2(0.18 * scale, 1.15 * scale),
      new THREE.Vector2(0.03 * scale, 1.48 * scale),
      new THREE.Vector2(0.0, 1.58 * scale)
    ];
    const dome = new THREE.Mesh(new THREE.LatheGeometry(pts, 18), domeMat);
    dome.position.set(x, y, z);
    dome.castShadow = true;
    group.add(dome);

    if (kind === 'orthodox') {
      const ch = 0.85 * scale;
      this._addBox(group, 0.05 * scale, ch, 0.05 * scale, x, y + 1.55 * scale + ch / 2, z, crossMat);
      this._addBox(group, 0.36 * scale, 0.045 * scale, 0.045 * scale, x, y + 1.55 * scale + ch * 0.65, z, crossMat);
      this._addBox(group, 0.20 * scale, 0.04 * scale, 0.04 * scale, x, y + 1.55 * scale + ch * 0.85, z, crossMat);
    } else if (kind === 'crescent') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22 * scale, 0.035 * scale, 8, 18, Math.PI * 1.45), crossMat);
      ring.position.set(x, y + 1.75 * scale, z);
      ring.rotation.z = 0.6;
      group.add(ring);
    }
  }

  _addCross(group, x, y, z, s, mat) {
    this._addBox(group, 0.06 * s, 0.9 * s, 0.06 * s, x, y + 0.45 * s, z, mat);
    this._addBox(group, 0.42 * s, 0.06 * s, 0.06 * s, x, y + 0.62 * s, z, mat);
  }

  _addNorthernPines(group) {
    const trunkMat = this._makeMat(0x5c4033, { roughness: 0.95 });
    const leafMat = this._makeMat(0x2d5a3c, { roughness: 0.9 });
    const spots = [[-8.2, -6.5], [-7.5, 5.8], [8.5, -5.5], [7.8, 6.4], [-5.2, -8.3]];
    spots.forEach(([px, pz], idx) => {
      const h = 1.6 + (idx % 3) * 0.45;
      this._addCyl(group, 0.1, 0.14, h * 0.5, 6, px, h * 0.25, pz, trunkMat);
      this._addCyl(group, 0.02, 0.85, h, 7, px, h * 0.8, pz, leafMat);
      this._addCyl(group, 0.02, 0.65, h * 0.75, 7, px, h * 1.25, pz, leafMat);
    });
  }

  _palette(obj) {
    const isWood = obj.material === 'wood';
    const isLost = obj.status === 'lost';
    return {
      wall: isWood ? (isLost ? 0x8d6e53 : 0xa47c54) : (obj.style?.includes('Барокко') ? 0xf3e5c8 : 0xf4f1ea),
      trim: isWood ? 0x5c4028 : 0xd6cfc2,
      roof: isWood ? 0x6b675e : 0x2f5d4b,
      dome: isWood ? 0x7c7b75 : (obj.type === 'cathedral' ? 0xd9a441 : 0x2a6f97),
      gold: 0xeab308,
      stoneBase: 0x64748b
    };
  }

  loadObject(obj, resetCam = true) {
    this.currentObj = obj;
    if (this.currentGroup) {
      this.scene.remove(this.currentGroup);
    }

    const g = new THREE.Group();
    const p = this._palette(obj);
    const wallMat = this._makeMat(p.wall);
    const trimMat = this._makeMat(p.trim);
    const roofMat = this._makeMat(p.roof);
    const domeMat = this._makeMat(p.dome, { roughness: 0.35, metalness: 0.55 });
    const goldMat = this._makeMat(p.gold, { roughness: 0.25, metalness: 0.75 });
    const baseMat = this._makeMat(p.stoneBase, { roughness: 0.9 });

    const preset = obj.model3d || 'wooden_tent';

    if (preset === 'wooden_tent') {
      // Stone foundation + chetverik + vosmerik + tent roof + refectory + porch
      this._addBox(g, 5.2, 0.6, 5.2, 0, 0.3, 0, baseMat);
      this._addBox(g, 4.6, 3.2, 4.6, 0, 2.2, 0, wallMat);
      this._addCyl(g, 2.1, 2.25, 2.6, 8, 0, 5.0, 0, wallMat);
      this._addCyl(g, 2.35, 2.35, 0.25, 8, 0, 3.85, 0, trimMat);
      this._addCyl(g, 0.35, 2.25, 4.4, 8, 0, 8.4, 0, roofMat);
      this._addCyl(g, 0.28, 0.28, 0.7, 8, 0, 10.75, 0, wallMat);
      this._addOnionDome(g, 0, 11.0, 0, 0.75, domeMat, goldMat);
      // Apse (east)
      this._addCyl(g, 1.35, 1.35, 2.6, 6, 2.9, 1.6, 0, wallMat);
      this._addCyl(g, 0.1, 1.5, 1.5, 6, 2.9, 3.6, 0, roofMat);
      // Refectory + Porch (west)
      this._addBox(g, 3.4, 2.4, 3.8, -3.6, 1.5, 0, wallMat);
      this._addCyl(g, 0.2, 2.6, 1.3, 4, -3.6, 3.35, 0, roofMat);
      this._addBox(g, 1.4, 1.6, 1.6, -5.8, 1.0, 0, trimMat);
    } else if (preset === 'wooden_cube') {
      // Iconic Onega/Dvina kubovaty temple with 5 domes
      this._addBox(g, 5.0, 0.6, 5.0, 0, 0.3, 0, baseMat);
      this._addBox(g, 4.5, 3.8, 4.5, 0, 2.5, 0, wallMat);
      // Curved cube roof approximation
      this._addCyl(g, 2.7, 2.4, 1.1, 4, 0, 4.95, 0, roofMat);
      this._addCyl(g, 1.2, 2.7, 1.6, 4, 0, 6.3, 0, roofMat);
      this._addCyl(g, 0.35, 0.35, 0.8, 8, 0, 7.3, 0, wallMat);
      this._addOnionDome(g, 0, 7.6, 0, 0.85, domeMat, goldMat);
      [[1.5, 1.5], [1.5, -1.5], [-1.5, 1.5], [-1.5, -1.5]].forEach(([dx, dz]) => {
        this._addCyl(g, 0.22, 0.22, 0.7, 8, dx, 6.2, dz, wallMat);
        this._addOnionDome(g, dx, 6.5, dz, 0.45, domeMat, goldMat);
      });
      this._addBox(g, 3.2, 2.2, 3.4, -3.5, 1.4, 0, wallMat);
      this._addCyl(g, 0.15, 2.3, 1.2, 4, -3.5, 3.1, 0, roofMat);
    } else if (preset === 'wooden_kletsky') {
      // Northern chapel / kletsky church with pitched roof & small belfry
      this._addBox(g, 4.4, 0.4, 3.8, 0, 0.2, 0, baseMat);
      this._addBox(g, 4.0, 2.6, 3.4, 0, 1.7, 0, wallMat);
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 2.5, 4.4, 4), roofMat);
      roof.rotation.z = Math.PI / 2;
      roof.rotation.x = Math.PI / 4;
      roof.scale.set(0.85, 1, 1.15);
      roof.position.set(0, 3.7, 0);
      roof.castShadow = true;
      g.add(roof);
      this._addCyl(g, 0.24, 0.24, 0.7, 8, 0.4, 4.5, 0, wallMat);
      this._addOnionDome(g, 0.4, 4.8, 0, 0.55, domeMat, goldMat);
      // Small belfry at west end
      this._addBox(g, 1.5, 3.8, 1.5, -2.5, 2.1, 0, wallMat);
      this._addCyl(g, 0.1, 1.2, 1.6, 4, -2.5, 4.8, 0, roofMat);
      this._addOnionDome(g, -2.5, 5.55, 0, 0.35, domeMat, goldMat);
    } else if (preset === 'wooden_multi_tier') {
      this._addBox(g, 5.2, 0.5, 5.2, 0, 0.25, 0, baseMat);
      this._addBox(g, 4.6, 2.8, 4.6, 0, 1.9, 0, wallMat);
      this._addCyl(g, 2.3, 2.6, 1.8, 8, 0, 4.2, 0, wallMat);
      this._addCyl(g, 2.75, 2.75, 0.22, 8, 0, 3.4, 0, roofMat);
      this._addCyl(g, 1.6, 1.9, 1.7, 8, 0, 5.95, 0, wallMat);
      this._addCyl(g, 2.1, 2.1, 0.22, 8, 0, 5.2, 0, roofMat);
      this._addCyl(g, 0.2, 1.7, 2.8, 8, 0, 8.2, 0, roofMat);
      this._addOnionDome(g, 0, 9.6, 0, 0.65, domeMat, goldMat);
      this._addBox(g, 3.0, 2.2, 3.2, -3.6, 1.35, 0, wallMat);
    } else if (preset === 'stone_cathedral_5dome') {
      // Monumental 5-domed stone cathedral
      this._addBox(g, 7.4, 0.7, 7.0, 0, 0.35, 0, baseMat);
      this._addBox(g, 6.6, 4.8, 6.2, 0, 3.1, 0, wallMat);
      // Apse trio
      [-1.7, 0, 1.7].forEach(z => {
        this._addCyl(g, 0.9, 0.9, 3.6, 12, 3.5, 2.5, z, wallMat);
        this._addCyl(g, 0.1, 0.95, 0.8, 12, 3.5, 4.7, z, roofMat);
      });
      // Central drum & dome
      this._addCyl(g, 1.05, 1.1, 2.2, 16, 0, 6.6, 0, wallMat);
      this._addOnionDome(g, 0, 7.65, 0, 1.35, goldMat, goldMat);
      // 4 corner drums
      [[2.0, 1.9], [2.0, -1.9], [-2.0, 1.9], [-2.0, -1.9]].forEach(([dx, dz]) => {
        this._addCyl(g, 0.55, 0.58, 1.6, 12, dx, 6.2, dz, wallMat);
        this._addOnionDome(g, dx, 6.95, dz, 0.72, goldMat, goldMat);
      });
      // West entrance portico
      this._addBox(g, 1.2, 3.4, 3.2, -3.8, 2.4, 0, trimMat);
    } else if (preset === 'stone_baroque') {
      // Classical / Baroque church with tall tiered bell tower + spire
      this._addBox(g, 4.6, 0.5, 4.6, 1.4, 0.25, 0, baseMat);
      this._addBox(g, 4.2, 4.0, 4.2, 1.4, 2.5, 0, wallMat);
      this._addCyl(g, 0.9, 1.0, 1.5, 8, 1.4, 5.2, 0, wallMat);
      this._addOnionDome(g, 1.4, 5.9, 0, 0.95, domeMat, goldMat);
      // Refectory
      this._addBox(g, 3.0, 2.7, 3.2, -2.1, 1.85, 0, wallMat);
      // Tall Bell Tower
      this._addBox(g, 2.6, 4.4, 2.6, -4.8, 2.4, 0, wallMat);
      this._addBox(g, 2.0, 2.6, 2.0, -4.8, 5.9, 0, wallMat);
      this._addCyl(g, 0.65, 0.8, 1.6, 8, -4.8, 8.0, 0, wallMat);
      this._addCyl(g, 0.04, 0.75, 3.2, 8, -4.8, 10.4, 0, goldMat);
      this._addCross(g, -4.8, 11.9, 0, 0.75, goldMat);
    } else if (preset === 'stone_tent_church') {
      this._addBox(g, 4.6, 0.6, 4.6, 0, 0.3, 0, baseMat);
      this._addBox(g, 3.8, 3.4, 3.8, 0, 2.3, 0, wallMat);
      this._addCyl(g, 1.4, 1.6, 2.4, 8, 0, 5.2, 0, wallMat);
      this._addCyl(g, 0.15, 1.55, 3.8, 8, 0, 8.3, 0, roofMat);
      this._addOnionDome(g, 0, 10.1, 0, 0.6, goldMat, goldMat);
    } else if (preset === 'monastery_ensemble') {
      // Kremlin walls + 4 corner towers + central cathedral + belltower
      const w = 11.5, d = 9.5;
      this._addBox(g, w, 1.9, 0.55, 0, 0.95, d / 2, wallMat);
      this._addBox(g, w, 1.9, 0.55, 0, 0.95, -d / 2, wallMat);
      this._addBox(g, 0.55, 1.9, d, w / 2, 0.95, 0, wallMat);
      this._addBox(g, 0.55, 1.9, d, -w / 2, 0.95, 0, wallMat);
      [[w / 2, d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [-w / 2, -d / 2]].forEach(([tx, tz]) => {
        this._addCyl(g, 0.72, 0.85, 3.2, 10, tx, 1.6, tz, wallMat);
        this._addCyl(g, 0.06, 0.95, 1.7, 10, tx, 4.05, tz, roofMat);
      });
      // Central cathedral
      this._addBox(g, 4.2, 3.8, 4.0, 0.6, 1.9, 0, wallMat);
      this._addCyl(g, 0.65, 0.7, 1.6, 12, 0.6, 4.6, 0, wallMat);
      this._addOnionDome(g, 0.6, 5.35, 0, 0.9, domeMat, goldMat);
      [[1.8, 1.1], [1.8, -1.1], [-0.6, 1.1], [-0.6, -1.1]].forEach(([dx, dz]) => {
        this._addCyl(g, 0.35, 0.35, 1.1, 10, dx, 4.3, dz, wallMat);
        this._addOnionDome(g, dx, 4.8, dz, 0.45, domeMat, goldMat);
      });
      // Monastery belltower
      this._addBox(g, 1.8, 5.5, 1.8, -2.9, 2.75, 0, wallMat);
      this._addCyl(g, 0.06, 1.0, 2.4, 8, -2.9, 6.7, 0, roofMat);
      this._addCross(g, -2.9, 7.85, 0, 0.7, goldMat);
    } else if (preset === 'mosque') {
      const mRoof = this._makeMat(0x15803d, { roughness: 0.55 });
      this._addBox(g, 5.8, 0.5, 5.2, 0, 0.25, 0, baseMat);
      this._addBox(g, 5.2, 3.2, 4.6, 0, 2.1, 0, wallMat);
      this._addCyl(g, 1.8, 3.4, 1.1, 4, 0, 4.25, 0, mRoof);
      this._addCyl(g, 1.1, 1.1, 1.0, 12, 0, 5.1, 0, wallMat);
      this._addOnionDome(g, 0, 5.5, 0, 0.95, mRoof, goldMat, 'crescent');
      // Minaret
      this._addBox(g, 1.4, 3.8, 1.4, -2.8, 2.1, 1.8, wallMat);
      this._addCyl(g, 0.55, 0.65, 3.6, 8, -2.8, 5.8, 1.8, wallMat);
      this._addCyl(g, 0.8, 0.8, 0.25, 8, -2.8, 6.6, 1.8, trimMat);
      this._addCyl(g, 0.05, 0.65, 2.2, 8, -2.8, 8.7, 1.8, mRoof);
    } else if (preset === 'lutheran_kirk' || preset === 'catholic_church') {
      const kRoof = this._makeMat(0x7c2d12, { roughness: 0.7 });
      this._addBox(g, 7.4, 0.5, 4.4, 0.5, 0.25, 0, baseMat);
      this._addBox(g, 6.8, 3.8, 4.0, 0.6, 2.4, 0, wallMat);
      const naveRoof = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 2.8, 6.8, 4), kRoof);
      naveRoof.rotation.z = Math.PI / 2;
      naveRoof.rotation.x = Math.PI / 4;
      naveRoof.position.set(0.6, 5.2, 0);
      g.add(naveRoof);
      // Front Spire Tower
      this._addBox(g, 2.2, 6.2, 2.2, -3.2, 3.3, 0, wallMat);
      this._addCyl(g, 0.05, 1.25, 4.6, 8, -3.2, 8.7, 0, this._makeMat(0x1e293b));
      this._addCross(g, -3.2, 11.0, 0, 0.8, goldMat);
    } else if (preset === 'synagogue') {
      const sAccent = this._makeMat(0x1d4ed8, { roughness: 0.5 });
      this._addBox(g, 6.8, 0.5, 5.2, 0, 0.25, 0, baseMat);
      this._addBox(g, 6.2, 4.2, 4.6, 0, 2.6, 0, wallMat);
      this._addBox(g, 6.4, 0.35, 4.8, 0, 4.85, 0, trimMat);
      this._addCyl(g, 1.2, 1.35, 1.2, 12, 0, 5.5, 0, sAccent);
      // Star of David crest
      const t1 = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.06, 6, 3), goldMat);
      t1.position.set(0, 6.9, 0);
      const t2 = t1.clone();
      t2.rotation.z = Math.PI;
      g.add(t1, t2);
    }

    this._addNorthernPines(g);
    this.scene.add(g);
    this.currentGroup = g;

    if (resetCam) {
      this.resetCamera();
    }
  }

  dispose() {
    if (this.animId) cancelAnimationFrame(this.animId);
    if (this.resizeObserver) this.resizeObserver.disconnect();
    this.renderer.dispose();
  }
}
