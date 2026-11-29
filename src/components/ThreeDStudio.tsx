import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Camera, ChevronDown, ChevronUp, Film, Layers, RotateCcw } from 'lucide-react';
import { AspectRatio } from '../types/clip';

export type SceneModelId = 'drone' | 'monolith' | 'observatory';
export type LightingMoodId = 'cobalt' | 'dusk' | 'emerald';
export type CameraPresetId = 'hero' | 'closeup' | 'low' | 'overhead';

interface ThreeDStudioProps {
  aspectRatio: AspectRatio;
  onAspectRatioChange: (ratio: AspectRatio) => void;
  onSendBackdropToClip: (dataUrl: string, titleHint: string, ratio: AspectRatio) => void;
  onSendBackdropToAnimate: (dataUrl: string, titleHint: string, ratio: AspectRatio) => void;
}

const MODEL_META: Record<SceneModelId, { label: string; caption: string }> = {
  drone: { label: 'Orbital Drone', caption: 'Composite gimbal rig & thruster array' },
  monolith: { label: 'Prism Monolith', caption: 'Refractive glass core & brass gyros' },
  observatory: { label: 'Observatory Beacon', caption: 'Parabolic dish & geodesic dome' },
};

const LIGHTING_MOODS: Record<
  LightingMoodId,
  { label: string; bg: number; key: number; accent: number; rim: number; hemiSky: number }
> = {
  cobalt: {
    label: 'Studio Cobalt',
    bg: 0x0b0f17,
    key: 0xfff3de,
    accent: 0x3b82f6,
    rim: 0x38bdf8,
    hemiSky: 0x4f74b8,
  },
  dusk: {
    label: 'Golden Dusk',
    bg: 0x130e14,
    key: 0xffd7a8,
    accent: 0xf59e0b,
    rim: 0xf43f5e,
    hemiSky: 0x7c5a78,
  },
  emerald: {
    label: 'Biolume Reef',
    bg: 0x071314,
    key: 0xe6fff8,
    accent: 0x10b981,
    rim: 0x22d3ee,
    hemiSky: 0x2c6e72,
  },
};

const CAMERA_PRESETS: Record<
  CameraPresetId,
  { label: string; pos: [number, number, number]; target: [number, number, number] }
> = {
  hero: { label: 'Hero', pos: [3.8, 2.1, 4.4], target: [0, 1.05, 0] },
  closeup: { label: 'Close-Up', pos: [1.9, 1.45, 2.3], target: [0, 1.1, 0] },
  low: { label: 'Low Angle', pos: [3.3, 0.65, 3.6], target: [0, 1.2, 0] },
  overhead: { label: 'Top Orbit', pos: [0.4, 5.2, 2.8], target: [0, 0.85, 0] },
};

function createProceduralStageTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#141923';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle architectural panel grid
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Fine surface grain
  for (let i = 0; i < 1800; i++) {
    const x = (i * 73) % 512;
    const y = (i * 197) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.25)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCompositeModel(
  modelId: SceneModelId,
  accentHex: number
): { group: THREE.Group; animTargets: THREE.Object3D[]; emissiveMats: THREE.MeshStandardMaterial[] } {
  const root = new THREE.Group();
  const animTargets: THREE.Object3D[] = [];
  const emissiveMats: THREE.MeshStandardMaterial[] = [];

  const darkAlloy = new THREE.MeshStandardMaterial({
    color: 0x222834,
    metalness: 0.78,
    roughness: 0.28,
  });
  const brushedSilver = new THREE.MeshStandardMaterial({
    color: 0xb9c2d1,
    metalness: 0.88,
    roughness: 0.22,
  });
  const matteCeramic = new THREE.MeshStandardMaterial({
    color: 0x2c3240,
    metalness: 0.15,
    roughness: 0.72,
  });
  const warmBrass = new THREE.MeshStandardMaterial({
    color: 0xd4a459,
    metalness: 0.9,
    roughness: 0.24,
  });
  const glassCore = new THREE.MeshPhysicalMaterial({
    color: 0xdbeafe,
    metalness: 0.05,
    roughness: 0.08,
    transmission: 0.72,
    ior: 1.5,
    thickness: 0.6,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 2.1,
    roughness: 0.2,
    metalness: 0.1,
  });
  emissiveMats.push(glowMat);

  if (modelId === 'drone') {
    const hoverRig = new THREE.Group();
    hoverRig.position.y = 1.15;

    // Grounded launch pad plinth
    const basePlinth = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.22, 0.16, 48), matteCeramic);
    basePlinth.position.y = 0.08;
    basePlinth.castShadow = true;
    basePlinth.receiveShadow = true;
    root.add(basePlinth);

    const padGlow = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.025, 16, 64), glowMat);
    padGlow.rotation.x = Math.PI / 2;
    padGlow.position.y = 0.17;
    root.add(padGlow);

    // Core spherical hull
    const hull = new THREE.Mesh(new THREE.SphereGeometry(0.55, 36, 36), darkAlloy);
    hull.castShadow = true;
    hoverRig.add(hull);

    // Recessed lens barrel + optical sapphire lens
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.24, 32), brushedSilver);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.z = 0.46;
    barrel.castShadow = true;
    hoverRig.add(barrel);

    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.18, 24, 24), glassCore);
    lens.position.z = 0.54;
    hoverRig.add(lens);

    const eyeRing = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.02, 16, 48), glowMat);
    eyeRing.position.z = 0.58;
    hoverRig.add(eyeRing);

    // Gimbal stabilizer ring
    const gimbal = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.038, 18, 64), brushedSilver);
    gimbal.rotation.x = Math.PI * 0.38;
    gimbal.castShadow = true;
    hoverRig.add(gimbal);
    animTargets.push(gimbal);

    // 4 articulated rotor arms + glowing thrusters
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const armGroup = new THREE.Group();
      armGroup.rotation.y = angle;

      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.1), darkAlloy);
      strut.position.x = 0.68;
      strut.castShadow = true;
      armGroup.add(strut);

      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.18, 24), matteCeramic);
      pod.position.x = 1.15;
      pod.castShadow = true;
      armGroup.add(pod);

      const thrusterRing = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.022, 12, 32), glowMat);
      thrusterRing.rotation.x = Math.PI / 2;
      thrusterRing.position.set(1.15, -0.09, 0);
      armGroup.add(thrusterRing);

      hoverRig.add(armGroup);
    }

    // Telemetry mast
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.42, 16), brushedSilver);
    mast.position.set(-0.18, 0.65, -0.1);
    hoverRig.add(mast);

    const beaconTip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 16), glowMat);
    beaconTip.position.set(-0.18, 0.87, -0.1);
    hoverRig.add(beaconTip);

    root.add(hoverRig);
    animTargets.push(hoverRig);
  } else if (modelId === 'monolith') {
    // Stepped obsidian plinth
    const step1 = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.16, 2.1), matteCeramic);
    step1.position.y = 0.08;
    step1.receiveShadow = true;
    step1.castShadow = true;
    root.add(step1);

    const step2 = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.14, 1.5), darkAlloy);
    step2.position.y = 0.23;
    step2.receiveShadow = true;
    step2.castShadow = true;
    root.add(step2);

    const baseGlow = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.024, 16, 64), glowMat);
    baseGlow.rotation.x = Math.PI / 2;
    baseGlow.position.y = 0.31;
    root.add(baseGlow);

    // Twin vertical frame pillars
    for (const side of [-0.66, 0.66]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.85, 0.22), darkAlloy);
      pillar.position.set(side, 1.22, 0);
      pillar.castShadow = true;
      root.add(pillar);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.65, 0.24), brushedSilver);
      trim.position.set(side * 0.9, 1.22, 0);
      root.add(trim);
    }

    const crown = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.14, 0.26), darkAlloy);
    crown.position.y = 2.18;
    crown.castShadow = true;
    root.add(crown);

    // Suspended rotating prism core
    const prism = new THREE.Mesh(new THREE.OctahedronGeometry(0.44, 0), glassCore);
    prism.position.y = 1.22;
    prism.scale.set(0.88, 1.4, 0.88);
    prism.castShadow = true;
    root.add(prism);
    animTargets.push(prism);

    const innerCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), glowMat);
    innerCore.position.y = 1.22;
    root.add(innerCore);
    animTargets.push(innerCore);

    // 2 concentric brass orbital rings
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.026, 16, 64), warmBrass);
    ringA.position.y = 1.22;
    ringA.rotation.x = Math.PI * 0.3;
    root.add(ringA);
    animTargets.push(ringA);

    const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.02, 16, 64), brushedSilver);
    ringB.position.y = 1.22;
    ringB.rotation.y = Math.PI * 0.25;
    root.add(ringB);
    animTargets.push(ringB);
  } else {
    // Observatory Beacon
    const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.32, 0.2, 48), matteCeramic);
    baseRing.position.y = 0.1;
    baseRing.castShadow = true;
    baseRing.receiveShadow = true;
    root.add(baseRing);

    const lowerDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.92, 0.72, 32), darkAlloy);
    lowerDrum.position.y = 0.56;
    lowerDrum.castShadow = true;
    root.add(lowerDrum);

    // Copper collar
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.045, 16, 48), warmBrass);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.92;
    root.add(collar);

    // Geodesic dome cage ribs
    const domeGroup = new THREE.Group();
    domeGroup.position.y = 0.94;
    const glassDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.74, 32, 20, 0, Math.PI * 2, 0, Math.PI / 2),
      glassCore
    );
    domeGroup.add(glassDome);

    for (let i = 0; i < 6; i++) {
      const rib = new THREE.Mesh(
        new THREE.TorusGeometry(0.75, 0.022, 10, 32, Math.PI),
        brushedSilver
      );
      rib.rotation.y = (i / 6) * Math.PI;
      domeGroup.add(rib);
    }
    root.add(domeGroup);

    // Rotating upper beacon array
    const turret = new THREE.Group();
    turret.position.y = 1.62;

    const dishBack = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.55),
      darkAlloy
    );
    dishBack.rotation.x = -Math.PI * 0.65;
    dishBack.castShadow = true;
    turret.add(dishBack);

    const dishRim = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.026, 14, 48), warmBrass);
    dishRim.rotation.x = Math.PI * 0.35;
    dishRim.position.set(0, 0.05, 0.08);
    turret.add(dishRim);

    const emitter = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.48, 16), glowMat);
    emitter.rotation.x = Math.PI * 0.35;
    emitter.position.set(0, 0.18, 0.24);
    turret.add(emitter);

    root.add(turret);
    animTargets.push(turret);
  }

  return { group: root, animTargets, emissiveMats };
}

export const ThreeDStudio: React.FC<ThreeDStudioProps> = ({
  aspectRatio,
  onAspectRatioChange,
  onSendBackdropToClip,
  onSendBackdropToAnimate,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [sceneModel, setSceneModel] = useState<SceneModelId>('drone');
  const [lightingMood, setLightingMood] = useState<LightingMoodId>('cobalt');
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('hero');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [lastCaptureUrl, setLastCaptureUrl] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const sceneStateRef = useRef<{
    renderer: THREE.WebGLRenderer | null;
    scene: THREE.Scene | null;
    camera: THREE.PerspectiveCamera | null;
    controls: OrbitControls | null;
    modelGroup: THREE.Group | null;
    animTargets: THREE.Object3D[];
    emissiveMats: THREE.MeshStandardMaterial[];
    keyLight: THREE.DirectionalLight | null;
    hemiLight: THREE.HemisphereLight | null;
    rimLight: THREE.PointLight | null;
    desiredCamPos: THREE.Vector3;
    desiredTarget: THREE.Vector3;
    isGliding: boolean;
  }>({
    renderer: null,
    scene: null,
    camera: null,
    controls: null,
    modelGroup: null,
    animTargets: [],
    emissiveMats: [],
    keyLight: null,
    hemiLight: null,
    rimLight: null,
    desiredCamPos: new THREE.Vector3(...CAMERA_PRESETS.hero.pos),
    desiredTarget: new THREE.Vector3(...CAMERA_PRESETS.hero.target),
    isGliding: false,
  });

  // Initialize Three.js WebGL scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoftwareGl = /SWIFT|LLVM|SOFTPIPE|SOFTWARE/i.test(rendererName);

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 560);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    const handleLost = (ev: Event) => {
      ev.preventDefault();
      setContextLost(true);
    };
    const handleRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleRestored);

    const scene = new THREE.Scene();
    const initialMood = LIGHTING_MOODS[lightingMood];
    scene.background = new THREE.Color(initialMood.bg);
    scene.fog = new THREE.FogExp2(initialMood.bg, 0.052);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      42,
      (container.clientWidth || 800) / (container.clientHeight || 560),
      0.1,
      60
    );
    camera.position.set(...CAMERA_PRESETS.hero.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS.hero.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.4;
    controls.maxDistance = 10;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.addEventListener('start', () => {
      sceneStateRef.current.isGliding = false;
    });

    // Three-point studio lighting + hemisphere ambient
    const hemiLight = new THREE.HemisphereLight(initialMood.hemiSky, 0x0b0d11, 0.65);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(initialMood.key, 2.5);
    keyLight.position.set(4.5, 7.2, 4.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 20;
    keyLight.shadow.camera.left = -4;
    keyLight.shadow.camera.right = 4;
    keyLight.shadow.camera.top = 4;
    keyLight.shadow.camera.bottom = -4;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(initialMood.rim, 1.8, 16);
    rimLight.position.set(-3.8, 3.2, -3.5);
    scene.add(rimLight);

    // Studio stage floor with procedural texture + radial contact shadow
    const stageTex = createProceduralStageTexture();
    const floorMat = new THREE.MeshStandardMaterial({
      map: stageTex,
      roughness: 0.78,
      metalness: 0.18,
    });
    const floorMesh = new THREE.Mesh(new THREE.CircleGeometry(14, 64), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const contactTex = createContactShadowTexture();
    const contactPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 3.4),
      new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        depthWrite: false,
      })
    );
    contactPlane.rotation.x = -Math.PI / 2;
    contactPlane.position.y = 0.004;
    scene.add(contactPlane);

    const built = buildCompositeModel(sceneModel, initialMood.accent);
    scene.add(built.group);

    sceneStateRef.current.renderer = renderer;
    sceneStateRef.current.scene = scene;
    sceneStateRef.current.camera = camera;
    sceneStateRef.current.controls = controls;
    sceneStateRef.current.modelGroup = built.group;
    sceneStateRef.current.animTargets = built.animTargets;
    sceneStateRef.current.emissiveMats = built.emissiveMats;
    sceneStateRef.current.keyLight = keyLight;
    sceneStateRef.current.hemiLight = hemiLight;
    sceneStateRef.current.rimLight = rimLight;

    const resizeObs = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(100, entry.contentRect.width);
        const h = Math.max(100, entry.contentRect.height);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObs.observe(container);

    const clock = new THREE.Clock();
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;

      const state = sceneStateRef.current;

      // Smooth camera glide when preset selected
      if (state.isGliding) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, state.desiredCamPos.x, 4.5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, state.desiredCamPos.y, 4.5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, state.desiredCamPos.z, 4.5, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, state.desiredTarget.x, 4.5, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, state.desiredTarget.y, 4.5, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, state.desiredTarget.z, 4.5, dt);

        if (camera.position.distanceTo(state.desiredCamPos) < 0.015) {
          state.isGliding = false;
        }
      }

      // Subtle idle kinetic motion per sub-assembly
      state.animTargets.forEach((obj, idx) => {
        if (idx === 0) {
          obj.rotation.y += dt * 0.42;
        } else if (idx === 1) {
          obj.position.y = 1.15 + Math.sin(elapsed * 1.4) * 0.06;
          obj.rotation.y += dt * 0.16;
        } else {
          obj.rotation.z += dt * (idx % 2 === 0 ? 0.35 : -0.28);
          obj.rotation.x += dt * 0.22;
        }
      });

      controls.update();
      renderer.render(scene, camera);
      if (isSoftwareGl && typeof window !== 'undefined') {
        gl.finish();
      }
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleRestored);
      controls.dispose();
      envTarget.dispose();
      stageTex.dispose();
      contactTex.dispose();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
      renderer.dispose();
    };
  }, []);

  // Swap procedural hero model cleanly
  useEffect(() => {
    const state = sceneStateRef.current;
    if (!state.scene) return;
    if (state.modelGroup) {
      state.scene.remove(state.modelGroup);
      state.modelGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
    }
    const built = buildCompositeModel(sceneModel, LIGHTING_MOODS[lightingMood].accent);
    state.scene.add(built.group);
    state.modelGroup = built.group;
    state.animTargets = built.animTargets;
    state.emissiveMats = built.emissiveMats;
  }, [sceneModel]);

  // Update lighting mood & fog dynamically
  useEffect(() => {
    const state = sceneStateRef.current;
    const mood = LIGHTING_MOODS[lightingMood];
    if (!state.scene) return;
    state.scene.background = new THREE.Color(mood.bg);
    state.scene.fog = new THREE.FogExp2(mood.bg, 0.052);
    state.keyLight?.color.setHex(mood.key);
    state.hemiLight?.color.setHex(mood.hemiSky);
    state.rimLight?.color.setHex(mood.rim);
    state.emissiveMats.forEach((m) => {
      m.color.setHex(mood.accent);
      m.emissive.setHex(mood.accent);
    });
  }, [lightingMood]);

  const handleSelectCameraPreset = (presetId: CameraPresetId) => {
    setCameraPreset(presetId);
    const preset = CAMERA_PRESETS[presetId];
    sceneStateRef.current.desiredCamPos.set(...preset.pos);
    sceneStateRef.current.desiredTarget.set(...preset.target);
    sceneStateRef.current.isGliding = true;
  };

  const captureStageSnapshot = (): string | null => {
    const state = sceneStateRef.current;
    if (!state.renderer || !state.scene || !state.camera) return null;

    // Synchronously render latest frame into WebGL backbuffer, then crop cleanly to target aspect ratio
    state.renderer.render(state.scene, state.camera);
    const glCanvas = state.renderer.domElement;

    const targetW = aspectRatio === '16:9' ? 1280 : 720;
    const targetH = aspectRatio === '16:9' ? 720 : 1280;
    const outCanvas = document.createElement('canvas');
    outCanvas.width = targetW;
    outCanvas.height = targetH;
    const ctx = outCanvas.getContext('2d');
    if (!ctx) return null;

    const sw = glCanvas.width || 800;
    const sh = glCanvas.height || 560;
    const scale = Math.max(targetW / sw, targetH / sh);
    const drawW = sw * scale;
    const drawH = sh * scale;
    const dx = (targetW - drawW) / 2;
    const dy = (targetH - drawH) / 2;

    ctx.drawImage(glCanvas, dx, dy, drawW, drawH);
    const dataUrl = outCanvas.toDataURL('image/png');
    setLastCaptureUrl(dataUrl);
    return dataUrl;
  };

  return (
    <div className="relative flex-1 min-h-[540px] w-full bg-[#0B0F17] overflow-hidden select-none">
      {/* Full-bleed WebGL Stage */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing" />

      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0B0D11]/90 text-sm text-[#F4F5F7]">
          WebGL rendering context paused — restoring GPU stage...
        </div>
      )}

      {/* Subtle top-left stage title */}
      <div className="pointer-events-none absolute top-4 left-5 flex flex-col gap-0.5">
        <span className="font-display text-sm font-semibold text-[#F4F5F7]">
          {MODEL_META[sceneModel].label}
        </span>
        <span className="text-xs text-[#9BA3B8]">
          {MODEL_META[sceneModel].caption} · Drag to orbit, scroll to zoom
        </span>
      </div>

      {/* Top-right framing guide badge */}
      <div className="absolute top-4 right-5 flex items-center gap-2 bg-[#11141C]/90 border border-white/[0.1] rounded-lg px-2.5 py-1.5">
        <span className="text-[11px] font-mono text-[#9BA3B8]">Capture Frame</span>
        <div className="flex items-center gap-1">
          {(['9:16', '16:9'] as AspectRatio[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => onAspectRatioChange(r)}
              className={`px-2 py-0.5 text-[11px] font-mono rounded transition-colors cursor-pointer ${
                aspectRatio === r
                  ? 'bg-[#2563EB] text-white font-semibold'
                  : 'text-[#8B93A7] hover:text-white'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {/* Captured thumbnail preview toast if user snapped a frame */}
      {lastCaptureUrl && (
        <div className="absolute top-16 right-5 w-28 rounded-xl overflow-hidden border border-white/[0.15] bg-[#11141C] shadow-xl">
          <img src={lastCaptureUrl} alt="Captured 3D frame" className="w-full h-auto block" />
          <div className="px-2 py-1 text-[10px] font-mono text-[#9BA3B8] text-center">
            {aspectRatio} Snapshot Ready
          </div>
        </div>
      )}

      {/* Compact Collapsible Bottom Control Dock (no backdrop-filter over WebGL) */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-4xl bg-[#11141C]/92 border border-white/[0.12] rounded-xl shadow-2xl">
        <div className="px-3.5 py-2 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 overflow-x-auto">
            {(['drone', 'monolith', 'observatory'] as SceneModelId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setSceneModel(id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                  sceneModel === id
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-[#191E29] text-[#A3ACBE] hover:text-white'
                }`}
              >
                {MODEL_META[id].label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const url = captureStageSnapshot();
                if (url) onSendBackdropToClip(url, `${MODEL_META[sceneModel].label} 3D`, aspectRatio);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Use as Clip Backdrop</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const url = captureStageSnapshot();
                if (url) onSendBackdropToAnimate(url, MODEL_META[sceneModel].label, aspectRatio);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#191E29] hover:bg-[#232A38] border border-white/[0.1] text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Film className="w-3.5 h-3.5 text-[#60A5FA]" />
              <span>Animate in Omni</span>
            </button>
            <button
              type="button"
              onClick={() => setDockCollapsed((v) => !v)}
              aria-label={dockCollapsed ? 'Expand controls' : 'Collapse controls'}
              className="p-1.5 rounded-lg text-[#8B93A7] hover:text-white hover:bg-white/[0.06] cursor-pointer"
            >
              {dockCollapsed ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {!dockCollapsed && (
          <div className="px-3.5 py-2 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[#8B93A7]" />
              <span className="text-[#8B93A7]">Camera:</span>
              {(['hero', 'closeup', 'low', 'overhead'] as CameraPresetId[]).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleSelectCameraPreset(preset)}
                  className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                    cameraPreset === preset
                      ? 'bg-white/12 text-white font-medium'
                      : 'text-[#8B93A7] hover:text-white'
                  }`}
                >
                  {CAMERA_PRESETS[preset].label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => handleSelectCameraPreset('hero')}
                title="Reset camera"
                className="p-1 text-[#8B93A7] hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[#8B93A7]">Lighting:</span>
              {(['cobalt', 'dusk', 'emerald'] as LightingMoodId[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setLightingMood(m)}
                  className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                    lightingMood === m
                      ? 'bg-white/12 text-white font-medium'
                      : 'text-[#8B93A7] hover:text-white'
                  }`}
                >
                  {LIGHTING_MOODS[m].label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
