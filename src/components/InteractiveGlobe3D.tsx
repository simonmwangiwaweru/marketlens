import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import {
  generateLandStipplePoints,
  haversineKm,
  latLonToSphereXYZ,
  resolveCountryCoords,
  WORLD_LAND_POLYGONS,
} from "../lib/worldGeo";
import { usePrefersReducedMotion } from "./MotionPrimitives";

export type GlobeSurfaceMode = "canvas" | "ink";

interface InteractiveGlobe3DProps {
  originCountry: string;
  targetMarket: string;
  isRunning?: boolean;
  surface?: GlobeSurfaceMode;
  className?: string;
  /** Shifts camera framing so the globe crops artistically toward the lower-right edge */
  cropOffsetX?: number;
  cropOffsetY?: number;
}

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement("canvas");
    const gl = probeCanvas.getContext("webgl2") || probeCanvas.getContext("webgl");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function resolveDocumentDarkMode(): boolean {
  if (typeof document === "undefined") return false;
  const theme = document.documentElement.getAttribute("data-theme");
  if (theme === "dark") return true;
  if (theme === "light") return false;
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
}

function buildGraticulePositions(radius: number): Float32Array {
  const pts: number[] = [];

  // Meridians every 15 deg
  for (let lon = -180; lon < 180; lon += 15) {
    const latSteps = 44;
    for (let i = 0; i < latSteps; i++) {
      const lat1 = -84 + (i / latSteps) * 168;
      const lat2 = -84 + ((i + 1) / latSteps) * 168;
      const [x1, y1, z1] = latLonToSphereXYZ(lat1, lon, radius);
      const [x2, y2, z2] = latLonToSphereXYZ(lat2, lon, radius);
      pts.push(x1, y1, z1, x2, y2, z2);
    }
  }

  // Parallels every 15 deg + crisp polar circles at +-82 deg
  const parallels = [-82, -75, -60, -45, -30, -15, 0, 15, 30, 45, 60, 75, 82];
  const lonSteps = 72;
  for (const lat of parallels) {
    for (let i = 0; i < lonSteps; i++) {
      const lon1 = -180 + (i / lonSteps) * 360;
      const lon2 = -180 + ((i + 1) / lonSteps) * 360;
      const [x1, y1, z1] = latLonToSphereXYZ(lat, lon1, radius);
      const [x2, y2, z2] = latLonToSphereXYZ(lat, lon2, radius);
      pts.push(x1, y1, z1, x2, y2, z2);
    }
  }

  return new Float32Array(pts);
}

function buildCoastlinePositions(radius: number): Float32Array {
  const pts: number[] = [];
  for (const ring of WORLD_LAND_POLYGONS) {
    for (let i = 0; i < ring.length - 1; i++) {
      const [lon1, lat1] = ring[i];
      const [lon2, lat2] = ring[i + 1];
      const [x1, y1, z1] = latLonToSphereXYZ(lat1, lon1, radius);
      const [x2, y2, z2] = latLonToSphereXYZ(lat2, lon2, radius);
      pts.push(x1, y1, z1, x2, y2, z2);
    }
  }
  return new Float32Array(pts);
}

function buildOrbitalStarData(count: number, minR: number, maxR: number) {
  const pts = new Float32Array(count * 3);
  const scales = new Float32Array(count);
  let s = 91373;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    const theta = rnd() * Math.PI * 2;
    const phi = Math.acos(2 * rnd() - 1);
    const r = minR + rnd() * (maxR - minR);
    pts[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    pts[i * 3 + 1] = r * Math.cos(phi);
    pts[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    const tier = rnd();
    scales[i] = tier > 0.85 ? 2.2 : tier > 0.45 ? 1.4 : 0.9;
  }
  return { pts, scales };
}

function disposeObjectTree(root: THREE.Object3D) {
  root.traverse((obj) => {
    const meshLike = obj as THREE.Mesh & THREE.Points & THREE.Line;
    if (meshLike.geometry) {
      meshLike.geometry.dispose();
    }
    if (meshLike.material) {
      if (Array.isArray(meshLike.material)) {
        meshLike.material.forEach((m) => m.dispose());
      } else {
        meshLike.material.dispose();
      }
    }
  });
}

export function InteractiveGlobe3D({
  originCountry,
  targetMarket,
  isRunning = false,
  surface = "canvas",
  className = "",
  cropOffsetX = -0.35,
  cropOffsetY = 0.25,
}: InteractiveGlobe3DProps) {
  const prefersReduced = usePrefersReducedMotion();
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [isDarkDoc, setIsDarkDoc] = useState<boolean>(() =>
    resolveDocumentDarkMode()
  );
  const [webglReady, setWebglReady] = useState(true);

  const isDarkTheme = surface === "ink" ? true : isDarkDoc;

  useEffect(() => {
    if (surface === "ink") return;
    const update = () => setIsDarkDoc(resolveDocumentDarkMode());
    update();

    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", update);
    return () => {
      observer.disconnect();
      mq.removeEventListener("change", update);
    };
  }, [surface]);

  const origin = useMemo(
    () => resolveCountryCoords(originCountry, 0),
    [originCountry]
  );
  const target = useMemo(
    () => resolveCountryCoords(targetMarket, 48),
    [targetMarket]
  );
  const distanceKm = useMemo(
    () => haversineKm(origin, target),
    [origin, target]
  );

  // Refs synced into the live Three.js loop without tearing down WebGL
  const stateRef = useRef({
    isRunning,
    prefersReduced,
    isDarkTheme,
    origin,
    target,
    dragging: false,
    lastPointerX: 0,
    lastPointerY: 0,
    velY: 0,
    velX: 0,
    targetYaw: 0,
    currentYaw: 0,
    tiltX: 0.34,
    pulseT: 0.2,
    rebuildCorridor: null as (() => void) | null,
    applyPalette: null as ((dark: boolean) => void) | null,
    wakeLoop: null as (() => void) | null,
  });

  useEffect(() => {
    stateRef.current.isRunning = isRunning;
  }, [isRunning]);

  useEffect(() => {
    stateRef.current.prefersReduced = prefersReduced;
    if (!prefersReduced) {
      stateRef.current.wakeLoop?.();
    }
  }, [prefersReduced]);

  useEffect(() => {
    stateRef.current.isDarkTheme = isDarkTheme;
    stateRef.current.applyPalette?.(isDarkTheme);
  }, [isDarkTheme]);

  useEffect(() => {
    stateRef.current.origin = origin;
    stateRef.current.target = target;

    // Orient globe gently toward corridor midpoint longitude
    const [ox, , oz] = latLonToSphereXYZ(origin.lat, origin.lon, 1);
    const [tx, , tz] = latLonToSphereXYZ(target.lat, target.lon, 1);
    const mx = ox + tx;
    const mz = oz + tz;
    if (Math.hypot(mx, mz) > 0.001) {
      stateRef.current.targetYaw = -Math.atan2(mx, mz);
    }

    stateRef.current.rebuildCorridor?.();
  }, [origin, target]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglReady(false);
      return;
    }

    const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(dpr);
    renderer.setClearColor(0x000000, 0);

    const canvas = renderer.domElement;
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    canvas.style.touchAction = "pan-y";
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(cropOffsetX, cropOffsetY, 5.15);

    const GLOBE_RADIUS = 1.85;

    const tiltGroup = new THREE.Group();
    tiltGroup.rotation.x = stateRef.current.tiltX;
    tiltGroup.rotation.z = -0.14;
    scene.add(tiltGroup);

    const spinGroup = new THREE.Group();
    tiltGroup.add(spinGroup);

    // 1. Inner Sphere + Atmospheric Fresnel Rim Shader
    const rimUniforms = {
      uCoreColor: { value: new THREE.Color(0x121218) },
      uRimColor: { value: new THREE.Color(0xffffff) },
      uCoreAlpha: { value: 0.72 },
      uRimStrength: { value: 0.65 },
    };

    const rimMat = new THREE.ShaderMaterial({
      uniforms: rimUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      vertexShader: `
        varying vec3 vViewNormal;
        varying vec3 vViewDir;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uCoreColor;
        uniform vec3 uRimColor;
        uniform float uCoreAlpha;
        uniform float uRimStrength;
        varying vec3 vViewNormal;
        varying vec3 vViewDir;
        void main() {
          float ndotv = clamp(dot(normalize(vViewNormal), normalize(vViewDir)), 0.0, 1.0);
          float fresnel = pow(1.0 - ndotv, 3.0);
          vec3 col = mix(uCoreColor, uRimColor, fresnel * uRimStrength);
          float alpha = mix(uCoreAlpha, min(0.95, uCoreAlpha + fresnel * 0.45), fresnel);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    const sphereGeo = new THREE.SphereGeometry(GLOBE_RADIUS * 0.992, 48, 36);
    const sphereMesh = new THREE.Mesh(sphereGeo, rimMat);
    spinGroup.add(sphereMesh);

    // 2. Wireframe Graticule Lines (front bright, back softly faded)
    const graticuleUniforms = {
      uColor: { value: new THREE.Color(0xffffff) },
      uFrontAlpha: { value: 0.24 },
      uBackAlpha: { value: 0.06 },
    };

    const graticuleMat = new THREE.ShaderMaterial({
      uniforms: graticuleUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying float vFacing;
        void main() {
          vec3 n = normalize(position);
          vFacing = normalize(normalMatrix * n).z;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uFrontAlpha;
        uniform float uBackAlpha;
        varying float vFacing;
        void main() {
          float t = smoothstep(-0.35, 0.45, vFacing);
          float alpha = mix(uBackAlpha, uFrontAlpha, t);
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    });

    const graticuleGeo = new THREE.BufferGeometry();
    graticuleGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(buildGraticulePositions(GLOBE_RADIUS), 3)
    );
    const graticuleLines = new THREE.LineSegments(graticuleGeo, graticuleMat);
    spinGroup.add(graticuleLines);

    // 3. Crisp Coastline Outlines
    const coastUniforms = {
      uColor: { value: new THREE.Color(0xffffff) },
      uFrontAlpha: { value: 0.72 },
      uBackAlpha: { value: 0.1 },
    };

    const coastMat = new THREE.ShaderMaterial({
      uniforms: coastUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying float vFacing;
        void main() {
          vec3 n = normalize(position);
          vFacing = normalize(normalMatrix * n).z;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uFrontAlpha;
        uniform float uBackAlpha;
        varying float vFacing;
        void main() {
          float t = smoothstep(-0.3, 0.42, vFacing);
          float alpha = mix(uBackAlpha, uFrontAlpha, t);
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    });

    const coastGeo = new THREE.BufferGeometry();
    coastGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(buildCoastlinePositions(GLOBE_RADIUS * 1.003), 3)
    );
    const coastLines = new THREE.LineSegments(coastGeo, coastMat);
    spinGroup.add(coastLines);

    // 4. Dense Continent Stipple Dots (regular parallel dot matrix)
    const dotUniforms = {
      uColor: { value: new THREE.Color(0xffffff) },
      uFrontAlpha: { value: 0.85 },
      uBackAlpha: { value: 0.1 },
      uPointSize: {
        value: dpr * 2.5,
      },
    };

    const dotMat = new THREE.ShaderMaterial({
      uniforms: dotUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        uniform float uPointSize;
        varying float vFacing;
        void main() {
          vec3 n = normalize(position);
          vFacing = normalize(normalMatrix * n).z;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = uPointSize * (4.6 / -mvPos.z);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uFrontAlpha;
        uniform float uBackAlpha;
        varying float vFacing;
        void main() {
          vec2 c = gl_PointCoord - vec2(0.5);
          float dist = length(c);
          if (dist > 0.5) discard;
          float edge = smoothstep(0.5, 0.22, dist);
          float depthFade = smoothstep(-0.3, 0.45, vFacing);
          float alpha = mix(uBackAlpha, uFrontAlpha, depthFade) * edge;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    });

    const dotGeo = new THREE.BufferGeometry();
    dotGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(
        generateLandStipplePoints(GLOBE_RADIUS * 1.002, 2.2),
        3
      )
    );
    const continentPoints = new THREE.Points(dotGeo, dotMat);
    spinGroup.add(continentPoints);

    // 4b. Ambient Orbital Stars around & behind the Globe
    const starUniforms = {
      uColor: { value: new THREE.Color(0xf0f5ff) },
      uOpacity: { value: 0.9 },
      uSize: { value: dpr * 3.1 },
    };
    const starMat = new THREE.ShaderMaterial({
      uniforms: starUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute float aScale;
        uniform float uSize;
        varying float vScale;
        void main() {
          vScale = aScale;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = uSize * aScale * (5.2 / max(1.6, -mvPos.z));
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vScale;
        void main() {
          vec2 uv = gl_PointCoord - vec2(0.5);
          float dist = length(uv);
          if (dist > 0.5) discard;
          float core = smoothstep(0.46, 0.08, dist);
          float crossGlow = max(
            smoothstep(0.5, 0.0, abs(uv.x)) * smoothstep(0.14, 0.0, abs(uv.y)),
            smoothstep(0.5, 0.0, abs(uv.y)) * smoothstep(0.14, 0.0, abs(uv.x))
          );
          float shape = vScale > 1.8 ? max(core, crossGlow * 0.85) : core;
          gl_FragColor = vec4(uColor, shape * uOpacity);
        }
      `,
    });
    const { pts: starPts, scales: starScales } = buildOrbitalStarData(
      135,
      GLOBE_RADIUS * 1.12,
      GLOBE_RADIUS * 2.25
    );
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPts, 3));
    starGeo.setAttribute("aScale", new THREE.BufferAttribute(starScales, 1));
    const orbitalStars = new THREE.Points(starGeo, starMat);
    orbitalStars.renderOrder = -1;
    spinGroup.add(orbitalStars);

    // 5. MarketLens Active Trade Corridor Group
    const corridorGroup = new THREE.Group();
    spinGroup.add(corridorGroup);

    let arcCurvePoints: THREE.Vector3[] = [];
    let pulsePoint: THREE.Points | null = null;
    let arcLineMat: THREE.LineBasicMaterial | null = null;
    let originMat: THREE.MeshBasicMaterial | null = null;
    let targetMat: THREE.MeshBasicMaterial | null = null;
    let pulseMat: THREE.PointsMaterial | null = null;

    const rebuildCorridor = () => {
      disposeObjectTree(corridorGroup);
      corridorGroup.clear();
      arcCurvePoints = [];
      pulsePoint = null;

      const { origin: oCoord, target: tCoord, isDarkTheme: dark } =
        stateRef.current;

      const [ox, oy, oz] = latLonToSphereXYZ(
        oCoord.lat,
        oCoord.lon,
        GLOBE_RADIUS * 1.008
      );
      const [tx, ty, tz] = latLonToSphereXYZ(
        tCoord.lat,
        tCoord.lon,
        GLOBE_RADIUS * 1.008
      );

      _vec3A.set(ox, oy, oz).normalize();
      _vec3B.set(tx, ty, tz).normalize();

      const dotVal = Math.max(-1, Math.min(1, _vec3A.dot(_vec3B)));
      const angle = Math.acos(dotVal);
      const arcSegments = 48;
      const peakLift = Math.min(0.32, Math.max(0.08, angle * 0.18));

      for (let i = 0; i <= arcSegments; i++) {
        const t = i / arcSegments;
        const p = new THREE.Vector3();
        if (angle < 0.001) {
          p.copy(_vec3A);
        } else {
          const sinA = Math.sin(angle);
          const wa = Math.sin((1 - t) * angle) / sinA;
          const wb = Math.sin(t * angle) / sinA;
          p.set(
            wa * _vec3A.x + wb * _vec3B.x,
            wa * _vec3A.y + wb * _vec3B.y,
            wa * _vec3A.z + wb * _vec3B.z
          ).normalize();
        }
        const r = GLOBE_RADIUS * (1.008 + Math.sin(Math.PI * t) * peakLift);
        p.multiplyScalar(r);
        arcCurvePoints.push(p);
      }

      const arcGeo = new THREE.BufferGeometry().setFromPoints(arcCurvePoints);
      arcLineMat = new THREE.LineBasicMaterial({
        color: 0xe5432a,
        transparent: true,
        opacity: dark ? 0.92 : 0.95,
      });
      corridorGroup.add(new THREE.Line(arcGeo, arcLineMat));

      // Origin & Target surface nodes
      const nodeGeo = new THREE.SphereGeometry(0.026, 16, 16);
      originMat = new THREE.MeshBasicMaterial({
        color: dark ? 0xffffff : 0x121218,
      });
      const originNode = new THREE.Mesh(nodeGeo, originMat);
      originNode.position.set(ox, oy, oz);
      corridorGroup.add(originNode);

      const targetGeo = new THREE.SphereGeometry(0.032, 16, 16);
      targetMat = new THREE.MeshBasicMaterial({
        color: dark ? 0xc8f23a : 0xe5432a,
      });
      const targetNode = new THREE.Mesh(targetGeo, targetMat);
      targetNode.position.set(tx, ty, tz);
      corridorGroup.add(targetNode);

      // Traveling verification pulse particle along corridor
      const pulseGeo = new THREE.BufferGeometry();
      pulseGeo.setAttribute(
        "position",
        new THREE.BufferAttribute(new Float32Array([ox, oy, oz]), 3)
      );
      pulseMat = new THREE.PointsMaterial({
        color: dark ? 0xc8f23a : 0xe5432a,
        size: 0.085,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.95,
      });
      pulsePoint = new THREE.Points(pulseGeo, pulseMat);
      corridorGroup.add(pulsePoint);
    };

    const applyPalette = (dark: boolean) => {
      if (dark) {
        rimUniforms.uCoreColor.value.setHex(0x121218);
        rimUniforms.uRimColor.value.setHex(0xe4e4f0);
        rimUniforms.uCoreAlpha.value = 0.72;
        rimUniforms.uRimStrength.value = 0.72;

        graticuleUniforms.uColor.value.setHex(0xffffff);
        graticuleUniforms.uFrontAlpha.value = 0.24;
        graticuleUniforms.uBackAlpha.value = 0.06;

        coastUniforms.uColor.value.setHex(0xffffff);
        coastUniforms.uFrontAlpha.value = 0.75;
        coastUniforms.uBackAlpha.value = 0.1;

        dotUniforms.uColor.value.setHex(0xffffff);
        dotUniforms.uFrontAlpha.value = 0.86;
        dotUniforms.uBackAlpha.value = 0.09;

        starUniforms.uColor.value.setHex(0xf0f5ff);
        starUniforms.uOpacity.value = 0.9;
      } else {
        rimUniforms.uCoreColor.value.setHex(0xf6f5f3);
        rimUniforms.uRimColor.value.setHex(0x9898aa);
        rimUniforms.uCoreAlpha.value = 0.65;
        rimUniforms.uRimStrength.value = 0.35;

        graticuleUniforms.uColor.value.setHex(0x121218);
        graticuleUniforms.uFrontAlpha.value = 0.18;
        graticuleUniforms.uBackAlpha.value = 0.04;

        coastUniforms.uColor.value.setHex(0x121218);
        coastUniforms.uFrontAlpha.value = 0.56;
        coastUniforms.uBackAlpha.value = 0.08;

        dotUniforms.uColor.value.setHex(0x252532);
        dotUniforms.uFrontAlpha.value = 0.66;
        dotUniforms.uBackAlpha.value = 0.08;

        starUniforms.uColor.value.setHex(0x1e2338);
        starUniforms.uOpacity.value = 0.56;
      }

      if (originMat) originMat.color.setHex(dark ? 0xffffff : 0x121218);
      if (targetMat) targetMat.color.setHex(dark ? 0xc8f23a : 0xe5432a);
      if (pulseMat) pulseMat.color.setHex(dark ? 0xc8f23a : 0xe5432a);
    };

    stateRef.current.rebuildCorridor = rebuildCorridor;
    stateRef.current.applyPalette = applyPalette;

    // Initial corridor orientation & setup
    const [ox0, , oz0] = latLonToSphereXYZ(
      stateRef.current.origin.lat,
      stateRef.current.origin.lon,
      1
    );
    const [tx0, , tz0] = latLonToSphereXYZ(
      stateRef.current.target.lat,
      stateRef.current.target.lon,
      1
    );
    const initialYaw = -Math.atan2(ox0 + tx0, oz0 + tz0);
    stateRef.current.targetYaw = initialYaw;
    stateRef.current.currentYaw = initialYaw;
    spinGroup.rotation.y = initialYaw;

    rebuildCorridor();
    applyPalette(stateRef.current.isDarkTheme);

    // Resize observer
    const handleResize = () => {
      const w = container.clientWidth || 1;
      const h = container.clientHeight || 1;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    handleResize();
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    // Pointer drag interaction
    const onPointerDown = (e: PointerEvent) => {
      stateRef.current.dragging = true;
      stateRef.current.lastPointerX = e.clientX;
      stateRef.current.lastPointerY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!stateRef.current.dragging) return;
      const dx = e.clientX - stateRef.current.lastPointerX;
      const dy = e.clientY - stateRef.current.lastPointerY;
      stateRef.current.lastPointerX = e.clientX;
      stateRef.current.lastPointerY = e.clientY;

      stateRef.current.velY = dx * 0.0065;
      stateRef.current.velX = dy * 0.004;
      stateRef.current.currentYaw += stateRef.current.velY;
      stateRef.current.targetYaw = stateRef.current.currentYaw;
      stateRef.current.tiltX = THREE.MathUtils.clamp(
        stateRef.current.tiltX + stateRef.current.velX,
        -0.45,
        0.75
      );
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!stateRef.current.dragging) return;
      stateRef.current.dragging = false;
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    };

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);

    // Animation loop following Three.js Software-WebGL afterDraw discipline
    let frameId = 0;
    let loopRunning = false;
    let isVisible = true;
    let disposed = false;
    let lastNow = performance.now();

    function stopLoop() {
      loopRunning = false;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
    }

    function wakeLoop() {
      if (disposed || !isVisible || document.hidden) return;
      if (!loopRunning) {
        lastNow = performance.now();
        loopRunning = true;
        frameId = window.requestAnimationFrame(tick);
      }
    }

    stateRef.current.rebuildCorridor = () => {
      rebuildCorridor();
      renderer.render(scene, camera);
    };
    stateRef.current.applyPalette = (dark: boolean) => {
      applyPalette(dark);
      renderer.render(scene, camera);
    };
    stateRef.current.wakeLoop = wakeLoop;

    // Initial render
    renderer.render(scene, camera);

    const io = new IntersectionObserver(
      (entries) => {
        isVisible = Boolean(entries[0]?.isIntersecting);
        if (isVisible) {
          wakeLoop();
        } else {
          stopLoop();
        }
      },
      { threshold: 0.01 }
    );
    io.observe(container);

    const onVisibilityChange = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        wakeLoop();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    // Override pointer down/move to wake loop when dragging under reduced motion
    const onPointerDownWake = () => wakeLoop();
    const onPointerMoveWake = () => wakeLoop();
    canvas.addEventListener("pointerdown", onPointerDownWake);
    canvas.addEventListener("pointermove", onPointerMoveWake);

    function afterDraw(cb: () => void) {
      try {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (typeof gl.fenceSync === "function") {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (disposed || !loopRunning) {
              if (sync) gl.deleteSync(sync);
              return;
            }
            const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (state === gl.UNSIGNALED) {
              frameId = window.setTimeout(poll, 5);
            } else {
              if (sync) gl.deleteSync(sync);
              frameId = window.setTimeout(cb, 80);
            }
          };
          frameId = window.setTimeout(poll, 5);
          return;
        }
      } catch {
        // fallback timeout pacing
      }
      frameId = window.setTimeout(cb, 80);
    }

    function tick() {
      if (disposed || !isVisible || document.hidden) {
        loopRunning = false;
        return;
      }

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      const s = stateRef.current;

      if (!s.dragging) {
        if (!s.prefersReduced) {
          const spinRate = s.isRunning ? 0.22 : 0.075;
          s.targetYaw += spinRate * dt;
        }
        s.currentYaw += s.velY;
        s.targetYaw += s.velY;
        s.velY *= Math.exp(-5.5 * dt);
        s.velX *= Math.exp(-5.5 * dt);
        s.currentYaw = THREE.MathUtils.damp(s.currentYaw, s.targetYaw, 4.5, dt);
      }

      spinGroup.rotation.y = s.currentYaw;
      tiltGroup.rotation.x = s.tiltX;

      if (pulsePoint && arcCurvePoints.length > 1) {
        if (!s.prefersReduced) {
          const pulseRate = s.isRunning ? 0.52 : 0.24;
          s.pulseT = (s.pulseT + pulseRate * dt) % 1;
        } else {
          s.pulseT = 0.5;
        }
        const idxFloat = s.pulseT * (arcCurvePoints.length - 1);
        const i0 = Math.floor(idxFloat);
        const i1 = Math.min(arcCurvePoints.length - 1, i0 + 1);
        const frac = idxFloat - i0;
        const p0 = arcCurvePoints[i0];
        const p1 = arcCurvePoints[i1];
        const posAttr = pulsePoint.geometry.attributes
          .position as THREE.BufferAttribute;
        posAttr.setXYZ(
          0,
          p0.x + (p1.x - p0.x) * frac,
          p0.y + (p1.y - p0.y) * frac,
          p0.z + (p1.z - p0.z) * frac
        );
        posAttr.needsUpdate = true;
      }

      renderer.render(scene, camera);

      const stillSettling =
        s.dragging ||
        Math.abs(s.velY) > 0.0003 ||
        Math.abs(s.currentYaw - s.targetYaw) > 0.001;

      if (s.prefersReduced && !stillSettling) {
        loopRunning = false;
        return;
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    }

    wakeLoop();

    return () => {
      disposed = true;
      stopLoop();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerdown", onPointerDownWake);
      canvas.removeEventListener("pointermove", onPointerMoveWake);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      stateRef.current.rebuildCorridor = null;
      stateRef.current.applyPalette = null;
      stateRef.current.wakeLoop = null;
      disposeObjectTree(scene);
      renderer.dispose();
      if (canvas.parentNode === container) {
        container.removeChild(canvas);
      }
    };
  }, [cropOffsetX, cropOffsetY]);

  if (!webglReady) {
    return null;
  }

  return (
    <div
      className={`relative select-none ${className}`}
      aria-label={`Interactive 3D trade globe showing corridor from ${originCountry} to ${targetMarket}, ${distanceKm.toLocaleString()} kilometers`}
    >
      <div
        ref={mountRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
      />
    </div>
  );
}
