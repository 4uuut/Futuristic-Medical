import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RotateCcw, ZoomIn, ZoomOut, Hand, ScanLine } from 'lucide-react';
import type { OrganSystemId, VitalSigns } from '../types/medical';
import { HapticButton } from './HapticButton';
import { triggerHaptic } from '../utils/haptics';

interface HologramScanner3DProps {
  selectedOrgan: OrganSystemId;
  onSelectOrgan: (organ: OrganSystemId) => void;
  onSwipeOrgan: (direction: 'prev' | 'next') => void;
  onTriggerScan: () => void;
  vitals: VitalSigns;
  isScanning: boolean;
  organLabels: Record<OrganSystemId, { name: string; code: string; focusDesc: string }>;
  labels: {
    resetView: string;
    autoRotate: string;
    scanLayer: string;
    gestureGuideTitle: string;
    gestureGuideText: string;
  };
}

interface OrganMeta {
  id: OrganSystemId;
  position: [number, number, number];
  color: number;
  radius: number;
}

const ORGAN_NODES: OrganMeta[] = [
  { id: 'brain', position: [0, 1.62, 0.04], color: 0x38bdf8, radius: 0.13 },
  { id: 'sensory', position: [0, 1.26, 0.14], color: 0xa78bfa, radius: 0.11 },
  { id: 'heart', position: [0.1, 0.64, 0.16], color: 0xf43f5e, radius: 0.12 },
  { id: 'lungs', position: [-0.22, 0.68, 0.08], color: 0x22d3ee, radius: 0.12 },
  { id: 'liver', position: [-0.14, 0.2, 0.14], color: 0xf59e0b, radius: 0.12 },
  { id: 'spine', position: [0, 0.44, -0.18], color: 0x60a5fa, radius: 0.11 },
  { id: 'pelvis', position: [0, -0.14, 0.12], color: 0x34d399, radius: 0.12 },
  { id: 'arms', position: [0.56, 0.22, 0.06], color: 0xfb923c, radius: 0.11 },
  { id: 'legs', position: [-0.21, -0.78, 0.1], color: 0x2dd4bf, radius: 0.12 },
  { id: 'feet', position: [0.21, -1.58, 0.14], color: 0xfbbf24, radius: 0.12 },
];

export const HologramScanner3D: React.FC<HologramScanner3DProps> = ({
  selectedOrgan,
  onSelectOrgan,
  onSwipeOrgan,
  onTriggerScan,
  vitals,
  isScanning,
  organLabels,
  labels,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const [scanElevation, setScanElevation] = useState(0.5);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [webglLost, setWebglLost] = useState(false);
  const [projectedCoords, setProjectedCoords] = useState<
    Record<OrganSystemId, { x: number; y: number; visible: boolean }>
  >({
    brain: { x: 50, y: 14, visible: true },
    sensory: { x: 50, y: 23, visible: true },
    heart: { x: 53, y: 37, visible: true },
    lungs: { x: 43, y: 36, visible: true },
    liver: { x: 45, y: 47, visible: true },
    spine: { x: 50, y: 41, visible: true },
    pelvis: { x: 50, y: 55, visible: true },
    arms: { x: 64, y: 46, visible: true },
    legs: { x: 44, y: 69, visible: true },
    feet: { x: 56, y: 86, visible: true },
  });

  // Mutable refs for animation loop without rebuilding WebGL scene
  const selectedOrganRef = useRef<OrganSystemId>(selectedOrgan);
  const autoRotateRef = useRef(autoRotate);
  const scanElevationRef = useRef(scanElevation);
  const zoomRef = useRef(zoomLevel);
  const vitalsRef = useRef(vitals);
  const isScanningRef = useRef(isScanning);
  const targetRotationYRef = useRef(0.2);
  const targetRotationXRef = useRef(0.08);
  const currentRotationYRef = useRef(0.2);
  const currentRotationXRef = useRef(0.08);

  useEffect(() => {
    selectedOrganRef.current = selectedOrgan;
  }, [selectedOrgan]);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    scanElevationRef.current = scanElevation;
  }, [scanElevation]);

  useEffect(() => {
    zoomRef.current = zoomLevel;
  }, [zoomLevel]);

  useEffect(() => {
    vitalsRef.current = vitals;
  }, [vitals]);

  useEffect(() => {
    isScanningRef.current = isScanning;
  }, [isScanning]);

  // Pointer & Touch gesture tracking
  const gestureRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    startTime: number;
    pinchDist: number | null;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    startTime: 0,
    pinchDist: null,
  });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglLost(true);
      return;
    }

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 520;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglLost(true);
    };
    const handleContextRestored = () => {
      setWebglLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 0.0, 6.45);
    camera.lookAt(0, -0.02, 0);

    // Three-point studio + hologram lighting
    const ambientLight = new THREE.AmbientLight(0x93c5fd, 0.8);
    scene.add(ambientLight);
    const keyLight = new THREE.DirectionalLight(0x38bdf8, 1.4);
    keyLight.position.set(3, 5, 4);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x0ea5e9, 1.1);
    rimLight.position.set(-4, 2, -4);
    scene.add(rimLight);

    const holoGroup = new THREE.Group();
    scene.add(holoGroup);

    const disposableGeometries: THREE.BufferGeometry[] = [];
    const disposableMaterials: THREE.Material[] = [];

    // Build stylized futuristic full-body human anatomical point-cloud (head to feet)
    const pointsPositions: number[] = [];
    const pointsColors: number[] = [];
    const c1 = new THREE.Color(0x0ea5e9);
    const c2 = new THREE.Color(0x67e8f9);

    const addEllipsoidPoints = (
      cx: number,
      cy: number,
      cz: number,
      rx: number,
      ry: number,
      rz: number,
      count: number
    ) => {
      for (let i = 0; i < count; i++) {
        const u = Math.random();
        const v = Math.random();
        const theta = u * 2.0 * Math.PI;
        const phi = Math.acos(2.0 * v - 1.0);
        const r = 0.92 + Math.random() * 0.1;
        const x = cx + r * rx * Math.sin(phi) * Math.cos(theta);
        const y = cy + r * ry * Math.cos(phi);
        const z = cz + r * rz * Math.sin(phi) * Math.sin(theta);
        pointsPositions.push(x, y, z);
        const mixed = c1.clone().lerp(c2, Math.random());
        pointsColors.push(mixed.r, mixed.g, mixed.b);
      }
    };

    // Head (cranium + face/jaw) & neck
    addEllipsoidPoints(0, 1.58, 0, 0.24, 0.28, 0.26, 380);
    addEllipsoidPoints(0, 1.38, 0.06, 0.17, 0.14, 0.18, 140);
    addEllipsoidPoints(0, 1.16, 0, 0.11, 0.14, 0.11, 110);
    // Thorax, abdomen & pelvis
    addEllipsoidPoints(0, 0.66, 0, 0.43, 0.42, 0.26, 760);
    addEllipsoidPoints(0, 0.18, 0, 0.34, 0.28, 0.23, 420);
    addEllipsoidPoints(0, -0.14, 0, 0.36, 0.22, 0.24, 340);
    // Upper arms, forearms & hands (left & right)
    addEllipsoidPoints(-0.54, 0.72, 0, 0.11, 0.28, 0.11, 150);
    addEllipsoidPoints(0.54, 0.72, 0, 0.11, 0.28, 0.11, 150);
    addEllipsoidPoints(-0.57, 0.24, 0.04, 0.09, 0.26, 0.09, 130);
    addEllipsoidPoints(0.57, 0.24, 0.04, 0.09, 0.26, 0.09, 130);
    addEllipsoidPoints(-0.58, -0.12, 0.07, 0.07, 0.12, 0.06, 70);
    addEllipsoidPoints(0.58, -0.12, 0.07, 0.07, 0.12, 0.06, 70);
    // Thighs, knees, calves/shins, ankles & feet (left & right)
    addEllipsoidPoints(-0.2, -0.58, 0, 0.15, 0.38, 0.15, 240);
    addEllipsoidPoints(0.2, -0.58, 0, 0.15, 0.38, 0.15, 240);
    addEllipsoidPoints(-0.2, -0.98, 0.03, 0.11, 0.11, 0.11, 80);
    addEllipsoidPoints(0.2, -0.98, 0.03, 0.11, 0.11, 0.11, 80);
    addEllipsoidPoints(-0.21, -1.36, -0.01, 0.11, 0.32, 0.11, 200);
    addEllipsoidPoints(0.21, -1.36, -0.01, 0.11, 0.32, 0.11, 200);
    addEllipsoidPoints(-0.21, -1.68, 0.02, 0.08, 0.08, 0.09, 60);
    addEllipsoidPoints(0.21, -1.68, 0.02, 0.08, 0.08, 0.09, 60);
    addEllipsoidPoints(-0.21, -1.76, 0.13, 0.09, 0.06, 0.21, 110);
    addEllipsoidPoints(0.21, -1.76, 0.13, 0.09, 0.06, 0.21, 110);

    // Spine column vertical chain
    for (let i = 0; i < 20; i++) {
      const y = -0.2 + i * 0.07;
      addEllipsoidPoints(0, y, -0.17, 0.055, 0.03, 0.055, 22);
    }

    const bodyGeo = new THREE.BufferGeometry();
    bodyGeo.setAttribute('position', new THREE.Float32BufferAttribute(pointsPositions, 3));
    bodyGeo.setAttribute('color', new THREE.Float32BufferAttribute(pointsColors, 3));
    const bodyMat = new THREE.PointsMaterial({
      size: 0.024,
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    disposableGeometries.push(bodyGeo);
    disposableMaterials.push(bodyMat);
    const bodyPoints = new THREE.Points(bodyGeo, bodyMat);
    holoGroup.add(bodyPoints);

    // Wireframe cranial, thoracic, pelvic & lower-limb anatomical cage rings
    const cageMaterial = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.22,
    });
    disposableMaterials.push(cageMaterial);
    const ringHeights = [-1.68, -0.98, -0.14, 0.22, 0.62, 0.94, 1.56];
    const ringRadii = [0.34, 0.34, 0.36, 0.35, 0.43, 0.38, 0.25];
    ringHeights.forEach((y, idx) => {
      const r = ringRadii[idx];
      const curve = new THREE.EllipseCurve(0, 0, r, r * 0.68, 0, 2 * Math.PI, false, 0);
      const pts = curve.getPoints(48).map((p) => new THREE.Vector3(p.x, y, p.y));
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      disposableGeometries.push(geo);
      holoGroup.add(new THREE.LineLoop(geo, cageMaterial));
    });

    // Base holographic emitter pedestal rings beneath feet
    const baseGroup = new THREE.Group();
    baseGroup.position.y = -1.88;
    holoGroup.add(baseGroup);
    [0.85, 1.12, 1.38].forEach((radius, idx) => {
      const ringGeo = new THREE.RingGeometry(radius - 0.012, radius, 64);
      const ringMat = new THREE.MeshBasicMaterial({
        color: idx === 1 ? 0x22d3ee : 0x0284c7,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: idx === 1 ? 0.55 : 0.28,
      });
      disposableGeometries.push(ringGeo);
      disposableMaterials.push(ringMat);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI / 2;
      baseGroup.add(ring);
    });

    // Interactive Laser Scan Plane
    const scanPlaneGeo = new THREE.RingGeometry(0.05, 0.92, 48);
    const scanPlaneMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
    });
    const scanPlane = new THREE.Mesh(scanPlaneGeo, scanPlaneMat);
    scanPlane.rotation.x = Math.PI / 2;
    holoGroup.add(scanPlane);

    disposableGeometries.push(scanPlaneGeo);
    disposableMaterials.push(scanPlaneMat);

    // Interactive 3D Organ Nodes
    const organMeshes = new Map<
      OrganSystemId,
      { core: THREE.Mesh; halo: THREE.Mesh; basePos: THREE.Vector3 }
    >();

    ORGAN_NODES.forEach((node) => {
      const coreGeo = new THREE.IcosahedronGeometry(node.radius, 1);
      const coreMat = new THREE.MeshStandardMaterial({
        color: node.color,
        emissive: node.color,
        emissiveIntensity: 0.75,
        roughness: 0.2,
        metalness: 0.4,
        wireframe: true,
      });
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.position.set(...node.position);
      core.userData = { organId: node.id };

      const haloGeo = new THREE.RingGeometry(node.radius * 1.25, node.radius * 1.52, 32);
      const haloMat = new THREE.MeshBasicMaterial({
        color: node.color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.65,
      });
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.position.copy(core.position);

      disposableGeometries.push(coreGeo, haloGeo);
      disposableMaterials.push(coreMat, haloMat);

      holoGroup.add(core);
      holoGroup.add(halo);
      organMeshes.set(node.id, {
        core,
        halo,
        basePos: new THREE.Vector3(...node.position),
      });
    });

    // Raycaster for 3D organ selection
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    const handleCanvasClick = (event: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);

      const cores = Array.from(organMeshes.values()).map((o) => o.core);
      const hits = raycaster.intersectObjects(cores, false);
      if (hits.length > 0) {
        const hitOrgan = hits[0].object.userData.organId as OrganSystemId | undefined;
        if (hitOrgan) {
          triggerHaptic('confirm');
          onSelectOrgan(hitOrgan);
        }
      }
    };
    renderer.domElement.addEventListener('click', handleCanvasClick);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 520;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    let frameId = 0;
    const clock = new THREE.Clock();
    const tempVec = new THREE.Vector3();

    const animate = () => {
      frameId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();

      if (autoRotateRef.current && !gestureRef.current.active) {
        targetRotationYRef.current += 0.0045;
      }

      currentRotationYRef.current += (targetRotationYRef.current - currentRotationYRef.current) * 0.1;
      currentRotationXRef.current += (targetRotationXRef.current - currentRotationXRef.current) * 0.1;

      holoGroup.rotation.y = currentRotationYRef.current;
      holoGroup.rotation.x = Math.max(-0.45, Math.min(0.45, currentRotationXRef.current));

      // Smooth camera zoom
      const targetZ = 6.45 / zoomRef.current;
      camera.position.z += (targetZ - camera.position.z) * 0.1;

      // Full-body scan plane sweep from feet (-1.78) to head (+1.82)
      const scanY = isScanningRef.current
        ? Math.sin(elapsed * 3.0) * 1.75 + 0.02
        : -1.78 + scanElevationRef.current * 3.6;
      scanPlane.position.y = scanY;
      (scanPlane.material as THREE.MeshBasicMaterial).opacity = isScanningRef.current ? 0.48 : 0.18;

      // Pulse organs synchronized to patient heart rate
      const bpm = vitalsRef.current.heartRateBpm || 75;
      const beatFreq = (bpm / 60) * Math.PI * 2;
      const pulse = 1 + Math.sin(elapsed * beatFreq) * 0.09;

      const nextProjected: Record<string, { x: number; y: number; visible: boolean }> = {};
      organMeshes.forEach(({ core, halo }, id) => {
        const isSelected = id === selectedOrganRef.current;
        const scale = isSelected ? 1.32 * pulse : 0.92;
        core.scale.setScalar(scale);
        core.rotation.y = elapsed * (isSelected ? 1.4 : 0.5);
        halo.lookAt(camera.position);
        halo.scale.setScalar(isSelected ? 1.38 + Math.sin(elapsed * 4) * 0.08 : 0.9);
        (halo.material as THREE.MeshBasicMaterial).opacity = isSelected ? 0.95 : 0.35;

        // Project 3D coordinates to DOM overlay percentages
        core.getWorldPosition(tempVec);
        tempVec.project(camera);
        nextProjected[id] = {
          x: Math.max(8, Math.min(92, (tempVec.x * 0.5 + 0.5) * 100)),
          y: Math.max(8, Math.min(92, (-tempVec.y * 0.5 + 0.5) * 100)),
          visible: tempVec.z < 1,
        };
      });

      // Update projected label positions at ~20fps for crisp DOM performance
      if (Math.floor(elapsed * 20) !== Math.floor((elapsed - 0.016) * 20)) {
        setProjectedCoords(
          nextProjected as Record<OrganSystemId, { x: number; y: number; visible: boolean }>
        );
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('click', handleCanvasClick);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      disposableGeometries.forEach((g) => g.dispose());
      disposableMaterials.forEach((m) => m.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [onSelectOrgan]);

  // Pointer/Touch spatial gesture handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input')) return;
    gestureRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      startTime: Date.now(),
      pinchDist: null,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!gestureRef.current.active) return;
    const dx = e.clientX - gestureRef.current.lastX;
    const dy = e.clientY - gestureRef.current.lastY;
    targetRotationYRef.current += dx * 0.01;
    targetRotationXRef.current += dy * 0.006;
    gestureRef.current.lastX = e.clientX;
    gestureRef.current.lastY = e.clientY;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!gestureRef.current.active) return;
    const totalDx = e.clientX - gestureRef.current.startX;
    const totalDy = e.clientY - gestureRef.current.startY;
    const elapsed = Date.now() - gestureRef.current.startTime;
    gestureRef.current.active = false;

    // Fast horizontal swipe gesture switches organs
    if (elapsed < 340 && Math.abs(totalDx) > 75 && Math.abs(totalDy) < 50) {
      triggerHaptic('gesture');
      onSwipeOrgan(totalDx > 0 ? 'prev' : 'next');
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    setZoomLevel((prev) => Number(Math.max(0.75, Math.min(1.65, prev - e.deltaY * 0.001)).toFixed(2)));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      triggerHaptic('gesture');
      onSwipeOrgan('prev');
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      triggerHaptic('gesture');
      onSwipeOrgan('next');
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setScanElevation((v) => Math.min(1, Number((v + 0.08).toFixed(2))));
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setScanElevation((v) => Math.max(0, Number((v - 0.08).toFixed(2))));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onTriggerScan();
    }
  };

  return (
    <div
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onWheel={handleWheel}
      aria-label="Interactive 3D Hologram Patient Scanner"
      className="relative h-[540px] lg:h-[620px] w-full overflow-hidden rounded-xl border border-slate-800 bg-[radial-gradient(ellipse_at_center,_#0f294a_0%,_#060d1a_75%,_#030712_100%)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 select-none cursor-crosshair"
    >
      {/* Subtle coordinate calibration grid backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(56,189,248,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.16) 1px, transparent 1px)',
          backgroundSize: '40px 40px',
        }}
      />

      {/* Three.js Canvas Mount or Graceful Fallback */}
      {!webglLost ? (
        <div ref={mountRef} className="absolute inset-0 w-full h-full" />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-cyan-200">
          <ScanLine className="w-12 h-12 mb-3 text-cyan-400" />
          <p className="text-sm font-medium">{organLabels[selectedOrgan].name}</p>
          <p className="text-xs text-slate-400 mt-1">{organLabels[selectedOrgan].focusDesc}</p>
        </div>
      )}

      {/* Semantic DOM Hotspots Projected Over 3D Organ Nodes */}
      <div className="pointer-events-none absolute inset-0 z-10">
        {ORGAN_NODES.map((node) => {
          const coord = projectedCoords[node.id];
          if (!coord?.visible) return null;
          const active = selectedOrgan === node.id;
          return (
            <button
              key={node.id}
              type="button"
              onClick={() => {
                triggerHaptic('confirm');
                onSelectOrgan(node.id);
              }}
              style={{ left: `${coord.x}%`, top: `${coord.y}%` }}
              className={`pointer-events-auto -translate-x-1/2 -translate-y-1/2 absolute px-2.5 py-1 rounded text-[11px] font-mono tabular-nums tracking-wide transition-all duration-150 whitespace-nowrap border ${
                active
                  ? 'bg-cyan-500/25 border-cyan-300 text-white shadow-lg shadow-cyan-500/20 scale-105'
                  : 'bg-slate-950/65 border-slate-700/80 text-slate-300 hover:border-cyan-400/70 hover:text-white'
              }`}
            >
              {organLabels[node.id].code}
            </button>
          );
        })}
      </div>

      {/* Top HUD Bar: Organ Code & Calibration Controls */}
      <div className="absolute top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto rounded-lg bg-slate-950/75 backdrop-blur-sm border border-slate-800 px-3 py-2 text-xs text-slate-200">
          <div className="font-mono text-cyan-300 font-semibold">
            {organLabels[selectedOrgan].code} · {organLabels[selectedOrgan].name}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 max-w-xs truncate">
            {organLabels[selectedOrgan].focusDesc}
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <HapticButton
            haptic="tap"
            onClick={() => setAutoRotate((r) => !r)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border whitespace-nowrap ${
              autoRotate
                ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-100'
                : 'bg-slate-950/75 border-slate-700 text-slate-300 hover:text-white'
            }`}
          >
            {labels.autoRotate}
          </HapticButton>
          <HapticButton
            haptic="tap"
            aria-label="Zoom out"
            onClick={() => setZoomLevel((z) => Math.max(0.75, Number((z - 0.15).toFixed(2))))}
            className="p-2 rounded-lg bg-slate-950/75 border border-slate-700 text-slate-200 hover:border-cyan-400"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </HapticButton>
          <HapticButton
            haptic="tap"
            aria-label="Zoom in"
            onClick={() => setZoomLevel((z) => Math.min(1.65, Number((z + 0.15).toFixed(2))))}
            className="p-2 rounded-lg bg-slate-950/75 border border-slate-700 text-slate-200 hover:border-cyan-400"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </HapticButton>
          <HapticButton
            haptic="confirm"
            onClick={() => {
              targetRotationYRef.current = 0.2;
              targetRotationXRef.current = 0.08;
              setZoomLevel(1);
              setScanElevation(0.5);
            }}
            className="px-3 py-1.5 rounded-lg bg-slate-950/75 border border-slate-700 text-slate-200 hover:border-cyan-400 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{labels.resetView}</span>
          </HapticButton>
        </div>
      </div>

      {/* Bottom HUD Bar: Scan Depth Scrubber & Spatial Gesture Hint */}
      <div className="absolute bottom-3 left-3 right-3 z-20 flex flex-col sm:flex-row sm:items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-2 rounded-lg bg-slate-950/75 backdrop-blur-sm border border-slate-800 px-3 py-1.5 text-[11px] text-slate-300">
          <Hand className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span className="truncate max-w-md">{labels.gestureGuideText}</span>
        </div>

        <label className="pointer-events-auto flex items-center gap-2 rounded-lg bg-slate-950/75 backdrop-blur-sm border border-slate-800 px-3 py-1.5 text-[11px] font-mono text-slate-300">
          <span className="whitespace-nowrap">{labels.scanLayer}</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={scanElevation}
            onChange={(e) => setScanElevation(Number(e.target.value))}
            className="w-24 accent-cyan-400 cursor-pointer"
          />
          <span className="tabular-nums text-cyan-300 w-9 text-right">
            {Math.round(scanElevation * 100)}%
          </span>
        </label>
      </div>
    </div>
  );
};
