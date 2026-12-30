import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { ProceduralEngineAudio } from '../audio/engineAudio';
import { EngineSimulator } from '../simulation/enginePhysics';
import {
  CameraPreset,
  DynoDataPoint,
  EngineConfig,
  EngineFaultId,
  EnginePartId,
  LiveTelemetryFrame,
  MaintenanceState,
  PartCalloutScreenPos,
  TrackId,
  ViewportOptions,
} from '../types/engine';
import { getFaultDefinition } from '../simulation/oemEngines';
import { buildEngineAssembly, DiagnosticVisualState, EngineAssembly } from './engineBuilder';
import { buildDynoCell, buildTrackWorlds, DynoCellRig, TrackWorldRig } from './environments';
import { createProceduralTextures, ProceduralTextureSet } from './textures';

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export interface ViewportCallbacks {
  onTelemetry: (frame: LiveTelemetryFrame, liveDynoPoints: DynoDataPoint[], isPulling: boolean) => void;
  onDynoComplete: (points: DynoDataPoint[]) => void;
  onPartSelect?: (partId: EnginePartId | null) => void;
  onPartHover?: (partId: EnginePartId | null) => void;
  onCalloutsUpdate?: (callouts: PartCalloutScreenPos[]) => void;
  onContextLost?: (lost: boolean) => void;
}

export class ViewportManager {
  private container: HTMLElement;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private textures: ProceduralTextureSet;
  private envTexture: THREE.Texture;

  private engineAssembly: EngineAssembly;
  private dynoCell: DynoCellRig;
  private trackWorld: TrackWorldRig;
  private simulator: EngineSimulator;
  private audio: ProceduralEngineAudio;
  private callbacks: ViewportCallbacks;

  private options: ViewportOptions;
  private lastGeometryKey = '';
  private frameId = 0;
  private disposed = false;
  private lastTimestamp = 0;
  private lastHudEmit = 0;

  // Smooth camera transition targets (cleared on arrival or user drag)
  private camTransitionActive = false;
  private targetCamPos = new THREE.Vector3(4.3, 2.6, 4.4);
  private targetLookAt = new THREE.Vector3(0, 1.35, 0);

  // Pre-allocated vectors for zero-GC render loop
  private readonly _carPos = new THREE.Vector3();
  private readonly _carFwd = new THREE.Vector3();
  private readonly _desiredCam = new THREE.Vector3();
  private readonly _desiredLook = new THREE.Vector3();
  private readonly _projVec = new THREE.Vector3();
  private readonly _partCenters = new Map<EnginePartId, THREE.Vector3>();

  // Keyboard driving state
  private keys = new Set<string>();
  private manualThrottleSlider = 0;
  private holdRevButton = false;

  // 3D Raycasting & Diagnostic Visual State
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };
  private lastHoverRaycast = 0;
  private diagVisual: DiagnosticVisualState = {
    removedParts: new Set<EnginePartId>(),
    selectedPart: null,
    hoveredPart: null,
    faultedParts: new Set<EnginePartId>(),
    engineRunning: true,
    misfireCylinder: null,
    rodKnockActive: false,
  };

  // Scene atmosphere lights & resize observer
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.FogExp2;
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    initialConfig: EngineConfig,
    initialOptions: ViewportOptions,
    callbacks: ViewportCallbacks,
  ) {
    this.container = container;
    this.options = { ...initialOptions };
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.simulator = new EngineSimulator(initialConfig);
    this.audio = new ProceduralEngineAudio();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // WebGL Context Loss Safety
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    // Scene & Studio Environment Map (RoomEnvironment on all devices)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0d1016);
    this.fog = new THREE.FogExp2(0x0d1016, 0.022);
    this.scene.fog = this.fog;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmrem.dispose();

    // Camera & OrbitControls
    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 1400);
    this.camera.position.set(4.5, 2.75, 4.6);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.maxDistance = 32;
    this.controls.minDistance = 1.8;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.target.set(0, 1.32, 0);
    this.controls.addEventListener('start', () => {
      this.camTransitionActive = false;
    });

    // Balanced 3-Point Warm/Cool Studio Rig
    this.hemiLight = new THREE.HemisphereLight(0xb8d4f4, 0x1a1e26, 0.85);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff1dc, 2.2);
    this.keyLight.position.set(7, 11, 8);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.left = -8;
    this.keyLight.shadow.camera.right = 8;
    this.keyLight.shadow.camera.top = 8;
    this.keyLight.shadow.camera.bottom = -8;
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 36;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x7cc4ff, 1.05);
    this.rimLight.position.set(-7, 5, -8);
    this.scene.add(this.rimLight);

    if (!this.isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const softbox = new THREE.RectAreaLight(0xffffff, 2.4, 6, 2.2);
      softbox.position.set(0, 5.2, 2.4);
      softbox.lookAt(0, 1.2, 0);
      this.scene.add(softbox);
    }

    // Procedural Textures & 3D Assemblies
    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.dynoCell = buildDynoCell(this.textures, !this.isSoftwareGl);
    this.scene.add(this.dynoCell.group);

    this.trackWorld = buildTrackWorlds(this.textures, !this.isSoftwareGl);
    this.trackWorld.group.visible = false;
    this.trackWorld.setCarColor(initialConfig.blockFinish);
    this.scene.add(this.trackWorld.group);

    this.lastGeometryKey = this.computeGeometryKey(initialConfig);
    this.engineAssembly = buildEngineAssembly(initialConfig, this.textures, !this.isSoftwareGl);
    this.scene.add(this.engineAssembly.root);

    this.applyAtmosphereForMode();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.handleResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(container);
    }
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);

    this.lastTimestamp = performance.now();
    this.tick();
  }

  private computeGeometryKey(c: EngineConfig): string {
    return `${c.layout}|${c.boreMm}|${c.strokeMm}|${c.aspiration}|${c.exhaust}|${c.internals}`;
  }

  public updateConfig(config: EngineConfig): void {
    this.simulator.setConfig(config);
    this.trackWorld.setCarColor(config.blockFinish);

    const nextKey = this.computeGeometryKey(config);
    if (nextKey !== this.lastGeometryKey) {
      this.lastGeometryKey = nextKey;
      const wasVisible = this.engineAssembly.root.visible;
      this.scene.remove(this.engineAssembly.root);
      this.engineAssembly.dispose();
      this.engineAssembly = buildEngineAssembly(config, this.textures, !this.isSoftwareGl);
      this.engineAssembly.root.visible = wasVisible;
      this.scene.add(this.engineAssembly.root);
    } else {
      this.engineAssembly.updateFinish(config.blockFinish);
    }
  }

  public updateOptions(next: ViewportOptions): void {
    const modeChanged = next.workspaceMode !== this.options.workspaceMode;
    const trackChanged = next.trackId !== this.options.trackId;
    const camChanged = next.cameraPreset !== this.options.cameraPreset;
    const themeChanged = next.labTheme !== this.options.labTheme;
    const backdropChanged = next.backdropStyle !== this.options.backdropStyle;

    const wasTrack = this.options.workspaceMode === 'track';
    const isTrack = next.workspaceMode === 'track';
    this.options = { ...next };

    this.simulator.crankPaused = next.crankPaused;
    this.simulator.manualCrankDeg = next.manualCrankDeg;
    if (next.ignitionOn !== this.simulator.ignitionOn) {
      this.simulator.setIgnition(next.ignitionOn);
    }

    if (modeChanged || trackChanged || themeChanged || backdropChanged) {
      this.engineAssembly.root.visible = !isTrack;
      this.dynoCell.group.visible = !isTrack;
      this.trackWorld.group.visible = isTrack;
      this.trackWorld.setActiveTrack(next.trackId);
      this.applyAtmosphereForMode();

      if (isTrack && (!wasTrack || trackChanged)) {
        this.simulator.resetTrackRun();
        this.simulator.trackRunning = next.autoDriver;
      }
      if (!isTrack && wasTrack) {
        this.camera.fov = 44;
        this.camera.updateProjectionMatrix();
        this.setCameraPreset('threeQuarter');
      }
    }

    if (camChanged && !isTrack) {
      this.setCameraPreset(next.cameraPreset);
    }

    if (!next.showCallouts) {
      this.callbacks.onCalloutsUpdate?.([]);
    }
  }

  private applyAtmosphereForMode(): void {
    if (this.options.workspaceMode !== 'track') {
      const style = this.options.backdropStyle;
      this.dynoCell.setBackdrop(style, this.options.labTheme);

      if (style === 'jdm_garage') {
        // JDM Tokyo Midnight Tuning Bay: warm workshop key + crisp cool-crimson studio rim
        const bg = 0x090b12;
        this.scene.background = new THREE.Color(bg);
        this.fog.color.setHex(bg);
        this.fog.density = 0.018;
        this.keyLight.color.setHex(0xffdfba);
        this.keyLight.intensity = 2.45;
        this.rimLight.color.setHex(0x60a5fa);
        this.rimLight.intensity = 1.4;
        this.hemiLight.color.setHex(0xdbeafe);
        this.hemiLight.groundColor.setHex(0x28181c);
        this.renderer.toneMappingExposure = 1.18;
        return;
      }

      if (this.options.labTheme === 'light') {
        const bg = 0xeef2f7;
        this.scene.background = new THREE.Color(bg);
        this.fog.color.setHex(bg);
        this.fog.density = style === 'studio_clean' ? 0.012 : 0.014;
        this.keyLight.color.setHex(0xffffff);
        this.keyLight.intensity = 2.08;
        this.rimLight.color.setHex(0xcbd5e1);
        this.rimLight.intensity = 0.9;
        this.hemiLight.color.setHex(0xffffff);
        this.hemiLight.groundColor.setHex(0xcbd5e1);
        this.renderer.toneMappingExposure = 1.06;
      } else {
        const bg = style === 'studio_clean' ? 0x0d1017 : 0x0f131c;
        this.scene.background = new THREE.Color(bg);
        this.fog.color.setHex(bg);
        this.fog.density = style === 'studio_clean' ? 0.02 : 0.015;
        this.keyLight.color.setHex(0xfff1dc);
        this.keyLight.intensity = 2.28;
        this.rimLight.color.setHex(0x7cc4ff);
        this.rimLight.intensity = 1.15;
        this.hemiLight.color.setHex(0xc7dcf6);
        this.hemiLight.groundColor.setHex(0x1c212c);
        this.renderer.toneMappingExposure = 1.14;
      }
      return;
    }

    const trackId: TrackId = this.options.trackId;
    if (trackId === 'drag_strip') {
      const bg = 0x261d1c;
      this.scene.background = new THREE.Color(bg);
      this.fog.color.setHex(bg);
      this.fog.density = 0.0028;
      this.keyLight.color.setHex(0xffc999);
      this.keyLight.intensity = 2.4;
      this.hemiLight.color.setHex(0xffd7b5);
      this.hemiLight.groundColor.setHex(0x3a2a20);
    } else if (trackId === 'apex_circuit') {
      const bg = 0x1c2836;
      this.scene.background = new THREE.Color(bg);
      this.fog.color.setHex(bg);
      this.fog.density = 0.0022;
      this.keyLight.color.setHex(0xfff4e0);
      this.keyLight.intensity = 2.3;
      this.hemiLight.color.setHex(0x9fc5e8);
      this.hemiLight.groundColor.setHex(0x1d2b22);
    } else {
      const bg = 0x9cb3c9;
      this.scene.background = new THREE.Color(bg);
      this.fog.color.setHex(bg);
      this.fog.density = 0.0018;
      this.keyLight.color.setHex(0xffffff);
      this.keyLight.intensity = 2.5;
      this.hemiLight.color.setHex(0xe0f2fe);
      this.hemiLight.groundColor.setHex(0x94a3b8);
    }
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.options.cameraPreset = preset;
    if (this.options.workspaceMode === 'track') return;

    this.camTransitionActive = true;
    switch (preset) {
      case 'front':
        this.targetCamPos.set(0, 1.85, 5.4);
        this.targetLookAt.set(0, 1.25, 0);
        break;
      case 'top':
        this.targetCamPos.set(0.1, 6.2, 1.4);
        this.targetLookAt.set(0, 1.15, 0);
        break;
      case 'exhaust':
        this.targetCamPos.set(4.9, 1.85, -3.2);
        this.targetLookAt.set(0, 1.2, -0.3);
        break;
      case 'threeQuarter':
      default:
        this.targetCamPos.set(4.5, 2.75, 4.6);
        this.targetLookAt.set(0, 1.32, 0);
        break;
    }
  }

  public setManualThrottle(value: number): void {
    this.manualThrottleSlider = Math.max(0, Math.min(1, value));
  }

  public setHoldRev(holding: boolean): void {
    this.holdRevButton = holding;
  }

  public startDynoPull(): void {
    this.simulator.startDynoPull();
  }

  public startOrResetTrackRun(): void {
    this.simulator.resetTrackRun();
    this.simulator.trackRunning = true;
  }

  public shiftUp(): void {
    const mode = this.options.workspaceMode === 'track' ? 'track' : 'bench';
    this.simulator.shiftUp(mode);
  }

  public shiftDown(): void {
    const mode = this.options.workspaceMode === 'track' ? 'track' : 'bench';
    this.simulator.shiftDown(mode);
  }

  public setBenchGear(gear: number): void {
    this.simulator.setBenchGear(gear);
  }

  public setMaintenance(maintenance: MaintenanceState): void {
    this.simulator.setMaintenance(maintenance);
  }

  public toggleAudio(): boolean {
    return this.audio.toggle();
  }

  public setAudioVolume(volume: number): void {
    this.audio.setVolume(volume);
  }

  public setDiagnostics(
    removedParts: EnginePartId[],
    activeFaults: EngineFaultId[],
    selectedPart: EnginePartId | null,
    crankTestActive: boolean,
  ): void {
    this.simulator.setDiagnostics(removedParts, activeFaults, crankTestActive);
    this.diagVisual.removedParts = new Set(removedParts);
    this.diagVisual.selectedPart = selectedPart;
    const faulted = new Set<EnginePartId>();
    for (const fId of activeFaults) {
      faulted.add(getFaultDefinition(fId).affectedPart);
    }
    this.diagVisual.faultedParts = faulted;
  }

  private pickPartAtClient(clientX: number, clientY: number): EnginePartId | null {
    if (this.options.workspaceMode === 'track') return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.engineAssembly.root.children, true);
    for (let i = 0; i < hits.length; i++) {
      let obj: THREE.Object3D | null = hits[i].object;
      while (obj) {
        if (!obj.visible) {
          obj = null;
          break;
        }
        const pid = obj.userData?.partId as EnginePartId | undefined;
        if (pid && !this.diagVisual.removedParts.has(pid)) {
          return pid;
        }
        obj = obj.parent;
      }
    }
    return null;
  }

  private handlePointerMove = (e: PointerEvent) => {
    if (this.options.workspaceMode === 'track') return;
    const now = performance.now();
    if (now - this.lastHoverRaycast < 60) return;
    this.lastHoverRaycast = now;
    const hit = this.pickPartAtClient(e.clientX, e.clientY);
    if (hit !== this.diagVisual.hoveredPart) {
      this.diagVisual.hoveredPart = hit;
      this.renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
      this.callbacks.onPartHover?.(hit);
    }
  };

  private handlePointerDown = (e: PointerEvent) => {
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
  };

  private handlePointerUp = (e: PointerEvent) => {
    if (this.options.workspaceMode === 'track') return;
    const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (dist > 6) return; // Was an orbit drag, not a click
    const hit = this.pickPartAtClient(e.clientX, e.clientY);
    this.callbacks.onPartSelect?.(hit);
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost?.(true);
  };

  private handleContextRestored = () => {
    this.callbacks.onContextLost?.(false);
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
      return;
    }
    const code = e.code;
    this.keys.add(code);
    const mode = this.options.workspaceMode === 'track' ? 'track' : 'bench';
    if (code === 'KeyE' || (mode === 'track' && (code === 'ShiftLeft' || code === 'ShiftRight'))) {
      this.simulator.shiftUp(mode);
    } else if (code === 'KeyQ' || (mode === 'track' && code === 'ControlLeft')) {
      this.simulator.shiftDown(mode);
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private handleResize = () => {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTimestamp) / 1000));
    this.lastTimestamp = now;

    // 1. Gather user input (keyboard + sliders)
    const keyThrottle =
      this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.keys.has('Space') ? 1 : 0;
    const keyBrake = this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    const keyLeft = this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0;
    const keyRight = this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0;

    this.simulator.throttleInput = Math.max(
      this.manualThrottleSlider,
      this.holdRevButton ? 1 : 0,
      keyThrottle,
    );
    this.simulator.brakeInput = keyBrake;
    this.simulator.steerInput = keyLeft - keyRight;

    const isTrackMode = this.options.workspaceMode === 'track';

    // 2. Step Physics Engine
    const { dynoFinished } = this.simulator.step(
      dt,
      isTrackMode ? 'track' : 'bench',
      this.options.trackId,
      this.options.autoDriver,
      isTrackMode ? 1.0 : this.options.slowMotion,
      this.trackWorld.sampleCircuitCurvature,
      this.trackWorld.circuitLengthM,
    );

    const t = this.simulator.telemetry;

    // 3. Update Genuine Per-Engine Physical Waveguide Audio
    this.audio.update(
      t.rpm,
      t.throttle,
      this.simulator.config,
      t.boostPsi,
      t.backfireIntensity,
      t.engineRunning,
      t.misfireCylinder !== null,
      t.rodKnockActive,
      t.revLimiterActive,
    );

    // 4. Update 3D Scene Kinematics & Camera
    if (!isTrackMode) {
      this.diagVisual.engineRunning = t.engineRunning;
      this.diagVisual.misfireCylinder = t.misfireCylinder;
      this.diagVisual.rodKnockActive = t.rodKnockActive;

      this.engineAssembly.updateKinematics(
        this.simulator.crankAngleRad,
        t.egtC,
        t.boostPsi,
        t.turboRpm,
        this.options.explodedAmount,
        this.options.cutawayOpacity,
        dt,
        this.diagVisual,
        t.torqueNm,
        this.options.renderShading,
      );
      this.dynoCell.update(this.simulator.crankAngleRad, t.rpm);

      if (this.camTransitionActive) {
        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.targetCamPos.x, 6.5, dt);
        this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.targetCamPos.y, 6.5, dt);
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.targetCamPos.z, 6.5, dt);
        this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this.targetLookAt.x, 6.5, dt);
        this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this.targetLookAt.y, 6.5, dt);
        this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this.targetLookAt.z, 6.5, dt);
        if (this.camera.position.distanceTo(this.targetCamPos) < 0.04) {
          this.camTransitionActive = false;
        }
      }
      this.controls.update();
    } else {
      this.trackWorld.updateCar(
        this.options.trackId,
        this.simulator.trackDistanceM,
        this.simulator.trackLateralOffset,
        this.simulator.speedMs,
        t.rpm,
        t.backfireIntensity,
        dt,
        this._carPos,
        this._carFwd,
      );

      // Speed-responsive FOV widening
      const targetFov = 48 + Math.min(18, (t.speedKmh / 340) * 18);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
      this.camera.updateProjectionMatrix();

      if (this.options.cameraPreset === 'hood') {
        this._desiredCam
          .copy(this._carPos)
          .addScaledVector(this._carFwd, 0.55)
          .add(new THREE.Vector3(0, 1.38, 0));
        this._desiredLook
          .copy(this._carPos)
          .addScaledVector(this._carFwd, 24)
          .add(new THREE.Vector3(0, 0.9, 0));
        this.camera.position.copy(this._desiredCam);
        this.camera.lookAt(this._desiredLook);
      } else {
        // Smooth dynamic chase camera behind car
        this._desiredCam
          .copy(this._carPos)
          .addScaledVector(this._carFwd, -7.8)
          .add(new THREE.Vector3(0, 3.1, 0));
        this._desiredLook
          .copy(this._carPos)
          .addScaledVector(this._carFwd, 9.5)
          .add(new THREE.Vector3(0, 1.0, 0));

        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this._desiredCam.x, 7, dt);
        this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this._desiredCam.y, 7, dt);
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this._desiredCam.z, 7, dt);
        this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this._desiredLook.x, 9, dt);
        this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this._desiredLook.y, 9, dt);
        this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this._desiredLook.z, 9, dt);
        this.camera.lookAt(this.controls.target);
      }
    }

    // 5. Render Frame
    this.renderer.render(this.scene, this.camera);

    // 6. Emit throttled telemetry snapshots & 3D engineering callout coordinates (~20Hz)
    if (dynoFinished) {
      this.callbacks.onDynoComplete([...this.simulator.liveDynoPoints]);
    }
    if (now - this.lastHudEmit >= 50 || dynoFinished) {
      this.lastHudEmit = now;
      this.callbacks.onTelemetry(
        { ...this.simulator.telemetry },
        this.simulator.isDynoPullActive ? [...this.simulator.liveDynoPoints] : [],
        this.simulator.isDynoPullActive,
      );

      if (this.options.showCallouts && !isTrackMode && this.callbacks.onCalloutsUpdate) {
        const w = this.container.clientWidth;
        const h = this.container.clientHeight;
        this.engineAssembly.getPartWorldCenters(this._partCenters);
        const callouts: PartCalloutScreenPos[] = [];
        this._partCenters.forEach((worldPos, partId) => {
          this._projVec.copy(worldPos).project(this.camera);
          const inFront = this._projVec.z < 1 && this._projVec.z > -1;
          const sx = (this._projVec.x * 0.5 + 0.5) * w;
          const sy = (-this._projVec.y * 0.5 + 0.5) * h;
          const visible = inFront && sx > 48 && sx < w - 48 && sy > 76 && sy < h - 180;
          callouts.push({ partId, x: Math.round(sx), y: Math.round(sy), visible });
        });
        this.callbacks.onCalloutsUpdate(callouts);
      }
    }

    // 7. Software WebGL safe pacing vs GPU rAF
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.audio.dispose();
    this.controls.dispose();
    this.engineAssembly.dispose();
    this.dynoCell.dispose();
    this.trackWorld.dispose();
    this.textures.dispose();
    this.envTexture.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
