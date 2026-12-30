import * as THREE from 'three';
import {
  BlockFinish,
  EngineConfig,
  EngineLayout,
  EnginePartId,
  RenderShadingMode,
} from '../types/engine';
import { ProceduralTextureSet } from './textures';

interface CylinderRig {
  bankIndex: number;
  bankAngleRad: number;
  zPos: number;
  phaseOffsetRad: number; // 0 .. 4*PI (720 deg 4-stroke cycle)
  pistonGroup: THREE.Group;
  rodGroup: THREE.Group;
  flameMesh: THREE.Mesh;
  flameMaterial: THREE.MeshBasicMaterial;
  intakeValveGroup: THREE.Group;
  exhaustValveGroup: THREE.Group;
  crankRadius: number;
  rodLength: number;
  deckHeight: number;
}

interface ExplodablePart {
  object: THREE.Object3D;
  basePos: THREE.Vector3;
  explodeOffset: THREE.Vector3;
  partId?: EnginePartId;
  disassembleOffset?: THREE.Vector3;
  currentRemove?: number;
}

export interface DiagnosticVisualState {
  removedParts: Set<EnginePartId>;
  selectedPart: EnginePartId | null;
  hoveredPart: EnginePartId | null;
  faultedParts: Set<EnginePartId>;
  engineRunning: boolean;
  misfireCylinder: number | null;
  rodKnockActive: boolean;
}

export interface EngineAssembly {
  root: THREE.Group;
  updateKinematics: (
    crankAngleRad: number,
    egtC: number,
    boostPsi: number,
    turboRpm: number,
    targetExplode: number,
    targetCutawayOpacity: number,
    dt: number,
    diag?: DiagnosticVisualState,
    torqueNm?: number,
    renderShading?: RenderShadingMode,
  ) => void;
  updateFinish: (finish: BlockFinish) => void;
  getPartWorldCenters: (out: Map<EnginePartId, THREE.Vector3>) => void;
  dispose: () => void;
}

function getFinishPalette(finish: BlockFinish): {
  blockColor: number;
  coverColor: number;
  coverMetalness: number;
  coverRoughness: number;
  useCarbon: boolean;
} {
  switch (finish) {
    case 'Crimson':
      return {
        blockColor: 0x8b939e,
        coverColor: 0xb91c1c,
        coverMetalness: 0.45,
        coverRoughness: 0.28,
        useCarbon: false,
      };
    case 'Gunmetal':
      return {
        blockColor: 0x3b424f,
        coverColor: 0x262c36,
        coverMetalness: 0.88,
        coverRoughness: 0.24,
        useCarbon: false,
      };
    case 'Gold':
      return {
        blockColor: 0x767e8a,
        coverColor: 0xc5922e,
        coverMetalness: 0.92,
        coverRoughness: 0.2,
        useCarbon: false,
      };
    case 'Carbon':
      return {
        blockColor: 0x4b525f,
        coverColor: 0xffffff,
        coverMetalness: 0.25,
        coverRoughness: 0.34,
        useCarbon: true,
      };
    case 'Aluminum':
    default:
      return {
        blockColor: 0xaab2bd,
        coverColor: 0xcbd2db,
        coverMetalness: 0.86,
        coverRoughness: 0.22,
        useCarbon: false,
      };
  }
}

function getLayoutArchitecture(layout: EngineLayout): {
  cylindersPerBank: number;
  bankAngles: number[];
  firingPhasesRad: number[];
} {
  const D = Math.PI / 180;
  switch (layout) {
    case 'I4':
      return {
        cylindersPerBank: 4,
        bankAngles: [0],
        // Firing order 1-3-4-2 over 720 deg
        firingPhasesRad: [0, 180 * D, 540 * D, 360 * D],
      };
    case 'I6':
      return {
        cylindersPerBank: 6,
        bankAngles: [0],
        // Firing order 1-5-3-6-2-4 (120 deg intervals)
        firingPhasesRad: [0, 480 * D, 240 * D, 600 * D, 120 * D, 360 * D],
      };
    case 'V6':
      return {
        cylindersPerBank: 3,
        bankAngles: [-30 * D, 30 * D],
        // Alternating L/R banks at 120 deg intervals
        firingPhasesRad: [0, 240 * D, 480 * D, 120 * D, 360 * D, 600 * D],
      };
    case 'V8':
      return {
        cylindersPerBank: 4,
        bankAngles: [-45 * D, 45 * D],
        // Cross-plane 90 deg intervals across banks
        firingPhasesRad: [0, 180 * D, 270 * D, 450 * D, 630 * D, 90 * D, 540 * D, 360 * D],
      };
  }
}

/**
 * Builds a complete, anatomically detailed, animating 3D procedural engine assembly.
 */
export function buildEngineAssembly(
  config: EngineConfig,
  textures: ProceduralTextureSet,
  castShadows: boolean,
): EngineAssembly {
  const root = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const arch = getLayoutArchitecture(config.layout);
  const isV = arch.bankAngles.length === 2;

  // Real physical proportions scaled into Three.js world meters (1 unit = ~120mm for hero visual scale)
  const scale = 1 / 120;
  const bore = config.boreMm * scale; // ~0.62 - 0.87
  const stroke = config.strokeMm * scale; // ~0.56 - 0.82
  const crankRadius = stroke * 0.5;
  const rodLength = stroke * 1.62;
  const pistonHeight = bore * 0.58;
  const deckHeight = crankRadius + rodLength + pistonHeight * 0.55;
  const cylPitch = bore * 1.24;
  const blockLength = cylPitch * arch.cylindersPerBank + 0.34;
  const halfLen = blockLength * 0.5;

  // Shared PBR Materials with distinct roughness & metalness deltas
  const palette = getFinishPalette(config.blockFinish);

  const blockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.blockColor,
      map: textures.brushedMetalMap,
      bumpMap: textures.castMetalBumpMap,
      bumpScale: 0.014,
      metalness: 0.78,
      roughness: 0.44,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
  );

  const valveCoverMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: palette.coverColor,
      map: palette.useCarbon ? textures.carbonMap : textures.brushedMetalMap,
      metalness: palette.coverMetalness,
      roughness: palette.coverRoughness,
      clearcoat: 0.72,
      clearcoatRoughness: 0.14,
      transparent: true,
      opacity: 0.85,
    }),
  );

  const headMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9aa3af,
      map: textures.brushedMetalMap,
      bumpMap: textures.castMetalBumpMap,
      bumpScale: 0.01,
      metalness: 0.82,
      roughness: 0.34,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    }),
  );

  const steelMachinedMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xd9e0e8,
      map: textures.brushedMetalMap,
      metalness: 0.94,
      roughness: 0.16,
      anisotropy: 0.7,
    }),
  );

  const forgedDarkSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4b5360,
      metalness: 0.88,
      roughness: 0.32,
    }),
  );

  const titaniumGoldMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: config.internals === 'Titanium' ? 0xd2c4a6 : 0xcbd5e1,
      metalness: 0.94,
      roughness: 0.18,
      anisotropy: 0.6,
    }),
  );

  const castIronMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262b33,
      bumpMap: textures.castMetalBumpMap,
      bumpScale: 0.016,
      metalness: 0.54,
      roughness: 0.66,
    }),
  );

  const ceramicInsulatorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      metalness: 0.05,
      roughness: 0.22,
    }),
  );

  const fuelRailMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.84,
      roughness: 0.24,
    }),
  );

  const exhaustBaseColor =
    config.exhaust === 'TitaniumEqual'
      ? 0x8b95a6
      : config.exhaust === 'Tubular421'
        ? 0x736c66
        : 0x3f434a;

  const exhaustMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: exhaustBaseColor,
      metalness: config.exhaust === 'CastManifold' ? 0.56 : 0.9,
      roughness: config.exhaust === 'CastManifold' ? 0.64 : 0.24,
      iridescence: config.exhaust === 'TitaniumEqual' ? 0.72 : 0.0,
      iridescenceIOR: 1.4,
      iridescenceThicknessRange: [180, 460],
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0,
    }),
  );

  const headGasketCopperMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc26d2d,
      metalness: 0.88,
      roughness: 0.26,
    }),
  );

  const intakeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xdce3ec,
      map: textures.brushedMetalMap,
      metalness: 0.9,
      roughness: 0.2,
      clearcoat: 0.35,
    }),
  );

  const turboColdMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      metalness: 0.93,
      roughness: 0.18,
      clearcoat: 0.4,
    }),
  );

  const accentAnodizedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd97706,
      metalness: 0.85,
      roughness: 0.24,
    }),
  );

  const rubberBeltMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x16181d,
      metalness: 0.05,
      roughness: 0.88,
    }),
  );

  const sleeveMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x94a3b8,
      metalness: 0.7,
      roughness: 0.22,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );

  // Explodable & individually disassemblable container groups
  const explodables: ExplodablePart[] = [];
  const partGroupMap = new Map<EnginePartId, THREE.Object3D[]>();

  const registerExplodable = (
    object: THREE.Object3D,
    explodeOffset: THREE.Vector3,
    partId?: EnginePartId,
    disassembleOffset?: THREE.Vector3,
  ) => {
    explodables.push({
      object,
      basePos: object.position.clone(),
      explodeOffset,
      partId,
      disassembleOffset: disassembleOffset ?? explodeOffset.clone().multiplyScalar(1.45),
      currentRemove: 0,
    });
    if (partId) {
      const list = partGroupMap.get(partId) ?? [];
      list.push(object);
      partGroupMap.set(partId, list);
    }
  };

  // Sub-groups anchored cleanly around crankshaft centerline at Y = 0
  const crankshaftGroup = new THREE.Group();
  const flywheelGroup = new THREE.Group();
  const oilPanGroup = new THREE.Group();
  const blockGroup = new THREE.Group();
  const headsGroup = new THREE.Group();
  const valveCoversGroup = new THREE.Group();
  const ignitionCoilsGroup = new THREE.Group();
  const alternatorGroup = new THREE.Group();
  const ecuSensorsGroup = new THREE.Group();
  const intakeGroup = new THREE.Group();
  const exhaustGroup = new THREE.Group();
  const reciprocatingGroup = new THREE.Group();
  const camshafts: { group: THREE.Group; bankIndex: number }[] = [];
  const spinningTurbines: THREE.Object3D[] = [];
  const spinningPulleys: THREE.Object3D[] = [];

  root.add(
    crankshaftGroup,
    flywheelGroup,
    oilPanGroup,
    blockGroup,
    reciprocatingGroup,
    headsGroup,
    valveCoversGroup,
    ignitionCoilsGroup,
    alternatorGroup,
    ecuSensorsGroup,
    intakeGroup,
    exhaustGroup,
  );

  // 1. CRANKSHAFT ASSEMBLY
  const mainJournalGeo = trackGeo(new THREE.CylinderGeometry(0.145, 0.145, blockLength + 0.42, 24));
  mainJournalGeo.rotateX(Math.PI / 2);
  const mainShaft = new THREE.Mesh(mainJournalGeo, forgedDarkSteelMat);
  mainShaft.castShadow = castShadows;
  crankshaftGroup.add(mainShaft);

  // Extruded counterweight web shape
  const webShape = new THREE.Shape();
  webShape.moveTo(-0.18, 0.08);
  webShape.lineTo(0.18, 0.08);
  webShape.lineTo(0.24, -0.14);
  webShape.absarc(0, -0.14, 0.24, 0, Math.PI, true);
  webShape.lineTo(-0.18, 0.08);
  const webGeo = trackGeo(
    new THREE.ExtrudeGeometry(webShape, {
      depth: 0.085,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    }),
  );
  webGeo.center();

  const crankPinGeo = trackGeo(new THREE.CylinderGeometry(0.105, 0.105, 0.24, 18));
  crankPinGeo.rotateX(Math.PI / 2);

  // Front harmonic damper pulley
  const pulleyGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.14, 32));
  pulleyGeo.rotateX(Math.PI / 2);
  const frontPulley = new THREE.Mesh(pulleyGeo, forgedDarkSteelMat);
  frontPulley.position.z = halfLen + 0.24;
  frontPulley.castShadow = castShadows;
  crankshaftGroup.add(frontPulley);

  const pulleyHub = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.13, 0.13, 0.18, 6)).rotateX(Math.PI / 2),
    accentAnodizedMat,
  );
  pulleyHub.position.z = halfLen + 0.26;
  crankshaftGroup.add(pulleyHub);

  // Rear Flywheel + Starter Ring Teeth
  const flywheelDisc = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.68, 0.68, 0.12, 42)).rotateX(Math.PI / 2),
    forgedDarkSteelMat,
  );
  flywheelDisc.position.z = -halfLen - 0.24;
  flywheelDisc.castShadow = castShadows;
  flywheelGroup.add(flywheelDisc);

  const flywheelClutchFace = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.52, 0.52, 0.14, 32)).rotateX(Math.PI / 2),
    steelMachinedMat,
  );
  flywheelClutchFace.position.z = -halfLen - 0.25;
  flywheelGroup.add(flywheelClutchFace);

  // Instanced ring gear teeth around flywheel
  const toothCount = 36;
  const toothGeo = trackGeo(new THREE.BoxGeometry(0.04, 0.06, 0.1));
  const teethInst = new THREE.InstancedMesh(toothGeo, steelMachinedMat, toothCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < toothCount; i++) {
    const a = (i / toothCount) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * 0.69, Math.sin(a) * 0.69, -halfLen - 0.24);
    dummy.rotation.set(0, 0, a);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    teethInst.setMatrixAt(i, dummy.matrix);
  }
  teethInst.instanceMatrix.needsUpdate = true;
  teethInst.computeBoundingSphere();
  flywheelGroup.add(teethInst);

  // Starter Motor + Solenoid mounted beside flywheel ring gear
  const starterGroup = new THREE.Group();
  starterGroup.position.set(-0.92, -0.18, -halfLen + 0.14);
  const starterBody = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.58, 18)).rotateX(Math.PI / 2),
    castIronMat,
  );
  const starterSolenoid = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.085, 0.085, 0.34, 14)).rotateX(Math.PI / 2),
    forgedDarkSteelMat,
  );
  starterSolenoid.position.set(0, 0.18, 0.04);
  const starterPost = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.09, 10)).rotateX(Math.PI / 2),
    accentAnodizedMat,
  );
  starterPost.position.set(0, 0.18, 0.24);
  starterGroup.add(starterBody, starterSolenoid, starterPost);
  flywheelGroup.add(starterGroup);

  registerExplodable(flywheelGroup, new THREE.Vector3(0, 0, -0.95), 'flywheel', new THREE.Vector3(0, 0, -1.65));

  // 2. OIL PAN SUMP (Multi-part finned cast pan)
  const sumpUpper = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(isV ? 1.32 : 0.92, 0.24, blockLength + 0.06)),
    castIronMat,
  );
  sumpUpper.position.y = -0.44;
  sumpUpper.castShadow = castShadows;
  sumpUpper.receiveShadow = true;
  oilPanGroup.add(sumpUpper);

  const sumpDeep = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(isV ? 1.08 : 0.78, 0.34, blockLength * 0.72)),
    castIronMat,
  );
  sumpDeep.position.set(0, -0.68, -blockLength * 0.08);
  sumpDeep.castShadow = castShadows;
  oilPanGroup.add(sumpDeep);

  // Cooling fins underneath oil pan
  const finGeo = trackGeo(new THREE.BoxGeometry(isV ? 1.04 : 0.74, 0.05, 0.04));
  for (let z = -blockLength * 0.38; z <= blockLength * 0.24; z += 0.14) {
    const fin = new THREE.Mesh(finGeo, forgedDarkSteelMat);
    fin.position.set(0, -0.87, z);
    oilPanGroup.add(fin);
  }
  registerExplodable(oilPanGroup, new THREE.Vector3(0, -0.85, 0), 'oilPan', new THREE.Vector3(0, -1.45, 0));

  // 3. CRANKCASE LOWER SKIRT
  const crankcase = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(isV ? 1.38 : 0.94, 0.62, blockLength)),
    blockMat,
  );
  crankcase.position.y = -0.02;
  blockGroup.add(crankcase);

  // 4. SHARED CYLINDER COMPONENT GEOMETRIES
  const pistonCrownGeo = trackGeo(new THREE.CylinderGeometry(bore * 0.47, bore * 0.47, pistonHeight, 26));
  const pistonRingGeo = trackGeo(new THREE.TorusGeometry(bore * 0.475, 0.014, 8, 26));
  pistonRingGeo.rotateX(Math.PI / 2);
  const wristPinGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.055, bore * 0.84, 14));
  wristPinGeo.rotateX(Math.PI / 2);
  const rodBeamGeo = trackGeo(new THREE.BoxGeometry(0.095, rodLength, 0.08));
  const rodBigEndGeo = trackGeo(new THREE.TorusGeometry(0.13, 0.036, 10, 22));
  const sleeveGeo = trackGeo(new THREE.CylinderGeometry(bore * 0.5, bore * 0.5, stroke + pistonHeight * 1.25, 24, 1, true));
  const flameGeo = trackGeo(new THREE.CylinderGeometry(bore * 0.43, bore * 0.46, 0.16, 20));
  const valveStemGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.42, 10));
  const valveHeadGeo = trackGeo(new THREE.CylinderGeometry(bore * 0.17, bore * 0.11, 0.04, 16));
  const valveSpringGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.22, 12, 1, true));
  const camLobeGeo = trackGeo(new THREE.CylinderGeometry(0.095, 0.095, 0.06, 14));
  camLobeGeo.rotateX(Math.PI / 2);
  camLobeGeo.scale(1.0, 1.45, 1.0);

  const cylinderRigs: CylinderRig[] = [];
  const exhaustPortPositions: { pos: THREE.Vector3; bankSign: number }[] = [];
  const intakePortPositions: { pos: THREE.Vector3; bankSign: number }[] = [];

  // Build each Bank (1 for Inline, 2 for V-Engine)
  const boltMatrices: THREE.Matrix4[] = [];
  let globalCylIndex = 0;

  for (let b = 0; b < arch.bankAngles.length; b++) {
    const bankAngle = arch.bankAngles[b];
    const bankSign = bankAngle === 0 ? 1 : Math.sign(bankAngle);
    const bankDir = new THREE.Vector3(Math.sin(bankAngle), Math.cos(bankAngle), 0);

    // Outer Cylinder Block Bank Casing + Structural Casting Ribs
    const bankBlockGroup = new THREE.Group();
    bankBlockGroup.rotation.z = -bankAngle;
    const bankHeight = deckHeight - 0.12;
    const bankShell = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(bore * 1.24, bankHeight, blockLength - 0.04)),
      blockMat,
    );
    bankShell.position.y = bankHeight * 0.5 + 0.14;
    bankBlockGroup.add(bankShell);

    // Foundry structural webbing ribs along the outer casting wall
    const blockRibGeo = trackGeo(new THREE.BoxGeometry(bore * 1.32, 0.055, 0.07));
    for (let ri = 0; ri < arch.cylindersPerBank + 1; ri++) {
      const rz = -halfLen + 0.16 + (ri / Math.max(1, arch.cylindersPerBank)) * (blockLength - 0.32);
      const ribMesh = new THREE.Mesh(blockRibGeo, blockMat);
      ribMesh.position.set(0, bankHeight * 0.42 + 0.14, rz);
      bankBlockGroup.add(ribMesh);
    }
    blockGroup.add(bankBlockGroup);

    // Cylinder Head Block + Multi-Layer Copper MLS Head Gasket + Billet Fuel Rail
    const headBankGroup = new THREE.Group();
    headBankGroup.rotation.z = -bankAngle;
    const headGasket = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(bore * 1.4, 0.028, blockLength + 0.02)),
      headGasketCopperMat,
    );
    headGasket.position.y = deckHeight + 0.014;
    headBankGroup.add(headGasket);
    const headMesh = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(bore * 1.38, 0.44, blockLength)),
      headMat,
    );
    headMesh.position.y = deckHeight + 0.24;
    headMesh.castShadow = castShadows;
    headBankGroup.add(headMesh);

    const railSideX = isV ? -bankSign * (bore * 0.62) : -bore * 0.66;
    const fuelRail = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.045, 0.045, blockLength - 0.16, 12)).rotateX(Math.PI / 2),
      fuelRailMat,
    );
    fuelRail.position.set(railSideX, deckHeight + 0.42, 0);
    headBankGroup.add(fuelRail);
    const fuelRegulator = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.072, 0.072, 0.12, 12)),
      accentAnodizedMat,
    );
    fuelRegulator.position.set(railSideX, deckHeight + 0.45, halfLen - 0.12);
    headBankGroup.add(fuelRegulator);

    const injectorGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.026, 0.19, 10));
    const bankStaggerHead = isV ? (b === 0 ? -0.07 : 0.07) : 0;
    for (let ii = 0; ii < arch.cylindersPerBank; ii++) {
      const iz = -((arch.cylindersPerBank - 1) * cylPitch) / 2 + ii * cylPitch + bankStaggerHead;
      const inj = new THREE.Mesh(injectorGeo, forgedDarkSteelMat);
      inj.position.set(railSideX * 0.92, deckHeight + 0.31, iz);
      inj.rotation.z = railSideX > 0 ? 0.34 : -0.34;
      headBankGroup.add(inj);
    }

    // Dual Overhead Camshafts inside head
    const camShaftGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.055, blockLength + 0.18, 16));
    camShaftGeo.rotateX(Math.PI / 2);
    const camOffsets = [-bore * 0.28, bore * 0.28];
    const bankCamGroups: THREE.Group[] = [];
    for (let c = 0; c < 2; c++) {
      const camGroup = new THREE.Group();
      camGroup.position.set(camOffsets[c], deckHeight + 0.42, 0);
      const camBar = new THREE.Mesh(camShaftGeo, steelMachinedMat);
      camGroup.add(camBar);

      // Front Cam Sprocket Gear
      const sprocket = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.07, 22)).rotateX(Math.PI / 2),
        accentAnodizedMat,
      );
      sprocket.position.z = halfLen + 0.12;
      camGroup.add(sprocket);

      headBankGroup.add(camGroup);
      bankCamGroups.push(camGroup);
      camshafts.push({ group: camGroup, bankIndex: b });
    }

    headsGroup.add(headBankGroup);
    registerExplodable(
      headBankGroup,
      bankDir.clone().multiplyScalar(0.85),
      'cylinderHeads',
      bankDir.clone().multiplyScalar(1.65),
    );

    // Sculpted Valve Cover atop head
    const coverBankGroup = new THREE.Group();
    coverBankGroup.rotation.z = -bankAngle;
    const coverMain = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(bore * 1.32, 0.28, blockLength - 0.04)),
      valveCoverMat,
    );
    coverMain.position.y = deckHeight + 0.62;
    coverMain.castShadow = castShadows;
    coverBankGroup.add(coverMain);

    // Machined decorative ribs on valve cover
    for (let r = -1; r <= 1; r++) {
      const rib = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.06, 0.05, blockLength - 0.22)),
        steelMachinedMat,
      );
      rib.position.set(r * bore * 0.34, deckHeight + 0.77, 0);
      coverBankGroup.add(rib);
    }

    // Oil filler cap on first bank
    if (b === 0) {
      const oilCap = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.11, 0.12, 0.09, 12)),
        accentAnodizedMat,
      );
      oilCap.position.set(0, deckHeight + 0.8, halfLen - 0.35);
      coverBankGroup.add(oilCap);
    }

    // Valve cover perimeter bolts (collected for InstancedMesh)
    const boltZCount = arch.cylindersPerBank + 1;
    for (let bi = 0; bi < boltZCount; bi++) {
      const bz = -halfLen + 0.16 + (bi / Math.max(1, boltZCount - 1)) * (blockLength - 0.32);
      for (const side of [-1, 1]) {
        const localPos = new THREE.Vector3(side * bore * 0.56, deckHeight + 0.77, bz);
        dummy.position.copy(localPos);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        boltMatrices.push(dummy.matrix.clone());
      }
    }

    valveCoversGroup.add(coverBankGroup);
    registerExplodable(
      coverBankGroup,
      bankDir.clone().multiplyScalar(1.55),
      'valveCovers',
      bankDir.clone().multiplyScalar(2.05),
    );

    // Ignition Coil-on-Plug Packs & High-Voltage Harness Rail per Bank
    const coilBankGroup = new THREE.Group();
    coilBankGroup.rotation.z = -bankAngle;
    const coilCapMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xdc2626,
        metalness: 0.25,
        roughness: 0.4,
      }),
    );
    const harnessRail = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.1, 0.06, blockLength - 0.2)),
      rubberBeltMat,
    );
    harnessRail.position.set(0.16, deckHeight + 0.84, 0);
    coilBankGroup.add(harnessRail);

    const coilPackGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.14, 0.18));
    const coilBootGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.05, 0.28, 12));
    const sparkCeramicGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.042, 0.14, 10));
    const bankStaggerPreview = isV ? (b === 0 ? -0.07 : 0.07) : 0;
    for (let ci = 0; ci < arch.cylindersPerBank; ci++) {
      const cz = -((arch.cylindersPerBank - 1) * cylPitch) / 2 + ci * cylPitch + bankStaggerPreview;
      const cap = new THREE.Mesh(coilPackGeo, coilCapMat);
      cap.position.set(0, deckHeight + 0.84, cz);
      const boot = new THREE.Mesh(coilBootGeo, rubberBeltMat);
      boot.position.set(0, deckHeight + 0.65, cz);
      const sparkCeramic = new THREE.Mesh(sparkCeramicGeo, ceramicInsulatorMat);
      sparkCeramic.position.set(0, deckHeight + 0.46, cz);
      coilBankGroup.add(cap, boot, sparkCeramic);
    }
    ignitionCoilsGroup.add(coilBankGroup);
    registerExplodable(
      coilBankGroup,
      bankDir.clone().multiplyScalar(2.05),
      'ignitionCoils',
      bankDir.clone().multiplyScalar(2.45),
    );

    // Per-cylinder moving mechanisms along this bank
    const bankStagger = isV ? (b === 0 ? -0.07 : 0.07) : 0;

    for (let i = 0; i < arch.cylindersPerBank; i++) {
      const zPos =
        -((arch.cylindersPerBank - 1) * cylPitch) / 2 + i * cylPitch + bankStagger;
      const phaseOffset = arch.firingPhasesRad[globalCylIndex % arch.firingPhasesRad.length];
      globalCylIndex++;

      // Crankpin + counterweights on crankshaft
      const pinAngle = phaseOffset % (Math.PI * 2);
      const pinX = Math.sin(pinAngle) * crankRadius;
      const pinY = Math.cos(pinAngle) * crankRadius;

      const crankPin = new THREE.Mesh(crankPinGeo, steelMachinedMat);
      crankPin.position.set(pinX, pinY, zPos);
      crankshaftGroup.add(crankPin);

      for (const wSide of [-0.14, 0.14]) {
        const web = new THREE.Mesh(webGeo, forgedDarkSteelMat);
        web.position.set(0, 0, zPos + wSide);
        web.rotation.z = -pinAngle;
        crankshaftGroup.add(web);
      }

      // Bank-local cylinder frame
      const cylFrame = new THREE.Group();
      cylFrame.rotation.z = -bankAngle;
      reciprocatingGroup.add(cylFrame);

      // Honed translucent cylinder sleeve
      const sleeve = new THREE.Mesh(sleeveGeo, sleeveMat);
      sleeve.position.set(0, deckHeight - (stroke + pistonHeight) * 0.52, zPos);
      cylFrame.add(sleeve);

      // Piston Group
      const pistonGroup = new THREE.Group();
      pistonGroup.position.set(0, deckHeight - pistonHeight * 0.5, zPos);
      const crown = new THREE.Mesh(pistonCrownGeo, titaniumGoldMat);
      crown.castShadow = castShadows;
      pistonGroup.add(crown);
      // 2 compression rings + 1 oil control scraper ring
      const ring1 = new THREE.Mesh(pistonRingGeo, forgedDarkSteelMat);
      ring1.position.y = pistonHeight * 0.27;
      const ring2 = new THREE.Mesh(pistonRingGeo, forgedDarkSteelMat);
      ring2.position.y = pistonHeight * 0.13;
      const ring3 = new THREE.Mesh(pistonRingGeo, accentAnodizedMat);
      ring3.position.y = -0.01;
      const pin = new THREE.Mesh(wristPinGeo, steelMachinedMat);
      pin.position.y = -pistonHeight * 0.17;
      pistonGroup.add(ring1, ring2, ring3, pin);
      cylFrame.add(pistonGroup);

      // Connecting Rod Group (pivots at wrist pin, points to crankpin)
      const rodGroup = new THREE.Group();
      rodGroup.position.set(0, deckHeight - pistonHeight * 0.65, zPos);
      const rodBeam = new THREE.Mesh(rodBeamGeo, forgedDarkSteelMat);
      rodBeam.position.y = -rodLength * 0.5;
      const rodBigEnd = new THREE.Mesh(rodBigEndGeo, steelMachinedMat);
      rodBigEnd.position.y = -rodLength;
      rodGroup.add(rodBeam, rodBigEnd);
      cylFrame.add(rodGroup);

      // Dynamic Combustion Chamber Plasma Glow Mesh
      const flameMaterial = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xff7a18,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      const flameMesh = new THREE.Mesh(flameGeo, flameMaterial);
      flameMesh.position.set(0, deckHeight - 0.08, zPos);
      cylFrame.add(flameMesh);

      // Cam Lobes on the two overhead camshafts
      const lobeIn = new THREE.Mesh(camLobeGeo, steelMachinedMat);
      lobeIn.position.set(0, 0.04, zPos);
      lobeIn.rotation.z = -phaseOffset * 0.5;
      bankCamGroups[0].add(lobeIn);

      const lobeEx = new THREE.Mesh(camLobeGeo, steelMachinedMat);
      lobeEx.position.set(0, 0.04, zPos);
      lobeEx.rotation.z = -(phaseOffset + Math.PI) * 0.5;
      bankCamGroups[1].add(lobeEx);

      // Intake & Exhaust Valves
      const makeValve = (xOff: number) => {
        const vg = new THREE.Group();
        vg.position.set(xOff, deckHeight + 0.18, zPos);
        const stem = new THREE.Mesh(valveStemGeo, steelMachinedMat);
        const head = new THREE.Mesh(valveHeadGeo, titaniumGoldMat);
        head.position.y = -0.21;
        const spring = new THREE.Mesh(valveSpringGeo, accentAnodizedMat);
        spring.position.y = 0.05;
        vg.add(stem, head, spring);
        headBankGroup.add(vg);
        return vg;
      };
      const intakeValveGroup = makeValve(-bore * 0.22);
      const exhaustValveGroup = makeValve(bore * 0.22);

      cylinderRigs.push({
        bankIndex: b,
        bankAngleRad: bankAngle,
        zPos,
        phaseOffsetRad: phaseOffset,
        pistonGroup,
        rodGroup,
        flameMesh,
        flameMaterial,
        intakeValveGroup,
        exhaustValveGroup,
        crankRadius,
        rodLength,
        deckHeight,
      });

      // Record world-space port anchor positions for Intake & Exhaust headers
      const exLocal = new THREE.Vector3(
        (isV ? bankSign : 1) * bore * 0.68,
        deckHeight + 0.22,
        zPos,
      );
      exLocal.applyAxisAngle(new THREE.Vector3(0, 0, 1), -bankAngle);
      exhaustPortPositions.push({ pos: exLocal, bankSign: isV ? bankSign : 1 });

      const inLocal = new THREE.Vector3(
        (isV ? -bankSign : -1) * bore * 0.62,
        deckHeight + 0.26,
        zPos,
      );
      inLocal.applyAxisAngle(new THREE.Vector3(0, 0, 1), -bankAngle);
      intakePortPositions.push({ pos: inLocal, bankSign: isV ? -bankSign : -1 });
    }
  }

  // Instanced bolts on valve covers (only on first cover bank transform for crisp detail)
  if (boltMatrices.length > 0 && valveCoversGroup.children.length > 0) {
    const boltGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.04, 6));
    const boltsPerBank = Math.floor(boltMatrices.length / arch.bankAngles.length);
    for (let b = 0; b < arch.bankAngles.length; b++) {
      const boltInst = new THREE.InstancedMesh(boltGeo, steelMachinedMat, boltsPerBank);
      for (let k = 0; k < boltsPerBank; k++) {
        boltInst.setMatrixAt(k, boltMatrices[b * boltsPerBank + k]);
      }
      boltInst.instanceMatrix.needsUpdate = true;
      boltInst.computeBoundingSphere();
      valveCoversGroup.children[b].add(boltInst);
    }
  }

  // 5. EXHAUST HEADERS (Sweeping TubeGeometry primary runners -> collector)
  const collectorSides = isV ? [-1, 1] : [1];
  const collectorTips: THREE.Vector3[] = [];
  for (const side of collectorSides) {
    const ports = exhaustPortPositions.filter((p) => p.bankSign === side);
    const collectorPos = new THREE.Vector3(
      side * (isV ? 1.72 : 1.38),
      0.32,
      -halfLen - 0.15,
    );
    collectorTips.push(collectorPos);

    for (const port of ports) {
      const p0 = port.pos.clone();
      const p1 = new THREE.Vector3(
        p0.x + side * 0.44,
        p0.y - 0.06,
        p0.z,
      );
      const p2 = new THREE.Vector3(
        collectorPos.x + side * 0.06,
        0.58,
        p0.z * 0.55 - 0.25,
      );
      const curve = new THREE.CatmullRomCurve3([p0, p1, p2, collectorPos]);
      const radius = config.exhaust === 'TitaniumEqual' ? 0.095 : 0.085;
      const tubeGeo = trackGeo(new THREE.TubeGeometry(curve, 20, radius, 12, false));
      const runnerMesh = new THREE.Mesh(tubeGeo, exhaustMat);
      runnerMesh.castShadow = castShadows;
      exhaustGroup.add(runnerMesh);
    }

    // Collector flange & merge cone
    const collectorCone = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.14, 0.2, 0.45, 18)).rotateX(Math.PI / 2),
      exhaustMat,
    );
    collectorCone.position.copy(collectorPos).add(new THREE.Vector3(0, 0, -0.22));
    exhaustGroup.add(collectorCone);
  }

  // 6. INTAKE & FORCED INDUCTION HARDWARE (Visually transforms per aspiration!)
  const valleyTopY = isV ? deckHeight * 0.96 + 0.55 : deckHeight + 0.62;

  if (config.aspiration === 'NA') {
    // High-flow individual velocity stacks + carbon/aluminum plenum rail
    const railX = isV ? 0 : -1.02;
    const plenum = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.24, 0.24, blockLength * 0.92, 22)).rotateX(Math.PI / 2),
      intakeMat,
    );
    plenum.position.set(railX, valleyTopY + 0.15, 0);
    plenum.castShadow = castShadows;
    intakeGroup.add(plenum);

    // Lathe velocity trumpet horns
    const trumpetPts = [
      new THREE.Vector2(0.08, 0),
      new THREE.Vector2(0.085, 0.22),
      new THREE.Vector2(0.11, 0.34),
      new THREE.Vector2(0.165, 0.42),
    ];
    const trumpetGeo = trackGeo(new THREE.LatheGeometry(trumpetPts, 20));
    for (const port of intakePortPositions) {
      const p0 = port.pos.clone();
      const p1 = new THREE.Vector3(
        isV ? p0.x * 0.45 : railX + 0.1,
        valleyTopY + 0.15,
        p0.z,
      );
      const curve = new THREE.CatmullRomCurve3([p0, p1]);
      const rMesh = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(curve, 12, 0.082, 12, false)), intakeMat);
      intakeGroup.add(rMesh);

      const trumpet = new THREE.Mesh(trumpetGeo, accentAnodizedMat);
      trumpet.position.set(isV ? p0.x * 0.36 : railX, valleyTopY + 0.22, p0.z);
      if (isV) trumpet.rotation.z = p0.x > 0 ? 0.22 : -0.22;
      intakeGroup.add(trumpet);
    }
  } else if (config.aspiration === 'Supercharger') {
    // Roots / Twin-Screw Blower perched on top with belt drive & chrome intake scoop
    const blowerBody = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.92, 0.56, blockLength * 0.88)),
      intakeMat,
    );
    blowerBody.position.set(0, valleyTopY + 0.26, 0);
    blowerBody.castShadow = castShadows;
    intakeGroup.add(blowerBody);

    // Cooling ribs on blower housing
    for (let z = -blockLength * 0.36; z <= blockLength * 0.36; z += 0.14) {
      const rib = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.98, 0.44, 0.04)),
        forgedDarkSteelMat,
      );
      rib.position.set(0, valleyTopY + 0.26, z);
      intakeGroup.add(rib);
    }

    // Blower snout + spinning pulley
    const snout = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.14, 0.17, 0.52, 20)).rotateX(Math.PI / 2),
      intakeMat,
    );
    snout.position.set(0, valleyTopY + 0.22, halfLen + 0.08);
    intakeGroup.add(snout);

    const blowerPulleyGroup = new THREE.Group();
    blowerPulleyGroup.position.set(0, valleyTopY + 0.22, halfLen + 0.28);
    const bPulley = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 24)).rotateX(Math.PI / 2),
      accentAnodizedMat,
    );
    const bSpoke = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.38, 0.05, 0.14)), forgedDarkSteelMat);
    blowerPulleyGroup.add(bPulley, bSpoke);
    intakeGroup.add(blowerPulleyGroup);
    spinningPulleys.push(blowerPulleyGroup);

    // Serpentine belt connecting crank pulley to supercharger pulley
    const beltHeight = valleyTopY + 0.22;
    for (const bx of [-0.24, 0.24]) {
      const beltStrand = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.045, beltHeight, 0.1)),
        rubberBeltMat,
      );
      beltStrand.position.set(bx, beltHeight * 0.5, halfLen + 0.26);
      intakeGroup.add(beltStrand);
    }

    // Chrome butterfly intake scoop
    const scoop = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.72, 0.34, 0.92)),
      turboColdMat,
    );
    scoop.position.set(0, valleyTopY + 0.68, 0.15);
    scoop.castShadow = castShadows;
    intakeGroup.add(scoop);

    for (const bx of [-0.18, 0.18]) {
      const butterfly = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 18)).rotateX(Math.PI / 2),
        accentAnodizedMat,
      );
      butterfly.position.set(bx, valleyTopY + 0.68, 0.62);
      intakeGroup.add(butterfly);
    }
  } else {
    // Turbo or TwinTurbo assembly with snail volutes, spinning billet impellers, charge pipes & intercooler
    const turboPositions =
      config.aspiration === 'TwinTurbo'
        ? [
            new THREE.Vector3(-1.45, 0.85, halfLen + 0.15),
            new THREE.Vector3(1.45, 0.85, halfLen + 0.15),
          ]
        : [new THREE.Vector3(isV ? 1.48 : 1.32, 0.92, halfLen + 0.12)];

    // Top intake plenum manifold
    const plenum = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.24, 0.24, blockLength * 0.9, 22)).rotateX(Math.PI / 2),
      intakeMat,
    );
    plenum.position.set(isV ? 0 : -0.95, valleyTopY + 0.12, 0);
    plenum.castShadow = castShadows;
    intakeGroup.add(plenum);

    for (const port of intakePortPositions) {
      const p0 = port.pos.clone();
      const p1 = new THREE.Vector3(isV ? 0 : -0.95, valleyTopY + 0.12, p0.z);
      const rMesh = new THREE.Mesh(
        trackGeo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([p0, p1]), 10, 0.078, 10, false)),
        intakeMat,
      );
      intakeGroup.add(rMesh);
    }

    // Front Finned Intercooler Core
    const intercooler = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.75, 0.62, 0.18)),
      steelMachinedMat,
    );
    intercooler.position.set(0, 0.12, halfLen + 0.96);
    intercooler.castShadow = castShadows;
    intakeGroup.add(intercooler);

    // Build each turbocharger snail unit
    for (const tPos of turboPositions) {
      const turboUnit = new THREE.Group();
      turboUnit.position.copy(tPos);

      // Cold-side compressor snail volute
      const coldVolute = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.26, 0.135, 16, 28)),
        turboColdMat,
      );
      coldVolute.position.z = 0.16;
      coldVolute.castShadow = castShadows;
      turboUnit.add(coldVolute);

      // Hot-side turbine volute (glows with exhaustMat!)
      const hotVolute = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.23, 0.12, 16, 28)),
        exhaustMat,
      );
      hotVolute.position.z = -0.16;
      hotVolute.castShadow = castShadows;
      turboUnit.add(hotVolute);

      // Center bearing cartridge
      const cartridge = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.34, 16)).rotateX(Math.PI / 2),
        forgedDarkSteelMat,
      );
      turboUnit.add(cartridge);

      // Spinning multi-blade billet compressor wheel inside cold inlet
      const impellerGroup = new THREE.Group();
      impellerGroup.position.z = 0.24;
      const nut = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(0.055, 0.12, 10)).rotateX(Math.PI / 2),
        accentAnodizedMat,
      );
      impellerGroup.add(nut);
      const bladeGeo = trackGeo(new THREE.BoxGeometry(0.2, 0.024, 0.08));
      for (let b = 0; b < 8; b++) {
        const blade = new THREE.Mesh(bladeGeo, steelMachinedMat);
        const angle = (b / 8) * Math.PI * 2;
        blade.rotation.z = angle;
        blade.rotation.y = 0.32;
        impellerGroup.add(blade);
      }
      turboUnit.add(impellerGroup);
      spinningTurbines.push(impellerGroup);

      intakeGroup.add(turboUnit);

      // Charge pipe from turbo compressor -> intercooler -> plenum
      const pipeToIc = new THREE.CatmullRomCurve3([
        tPos.clone().add(new THREE.Vector3(0, -0.26, 0.18)),
        new THREE.Vector3(tPos.x * 0.72, 0.28, halfLen + 0.72),
        new THREE.Vector3(Math.sign(tPos.x) * 0.88, 0.12, halfLen + 0.96),
      ]);
      intakeGroup.add(
        new THREE.Mesh(trackGeo(new THREE.TubeGeometry(pipeToIc, 18, 0.085, 12, false)), turboColdMat),
      );
    }

    // Intercooler outlet charge pipe up to intake plenum
    const icToPlenum = new THREE.CatmullRomCurve3([
      new THREE.Vector3(isV ? 0 : -0.82, 0.42, halfLen + 0.92),
      new THREE.Vector3(isV ? 0 : -0.95, valleyTopY + 0.12, halfLen + 0.56),
      new THREE.Vector3(isV ? 0 : -0.95, valleyTopY + 0.12, halfLen * 0.85),
    ]);
    intakeGroup.add(
      new THREE.Mesh(trackGeo(new THREE.TubeGeometry(icToPlenum, 18, 0.095, 12, false)), turboColdMat),
    );
  }
  registerExplodable(intakeGroup, new THREE.Vector3(0, 1.35, 0.35), 'intakeSystem', new THREE.Vector3(0, 2.25, 0.55));
  registerExplodable(
    exhaustGroup,
    new THREE.Vector3(isV ? 0 : 0.9, -0.2, -0.55),
    'exhaustHeaders',
    new THREE.Vector3(isV ? 0 : 1.75, -0.35, -1.25),
  );
  registerExplodable(
    reciprocatingGroup,
    new THREE.Vector3(0, 0.18, 0),
    'pistonsRods',
    new THREE.Vector3(0, 1.65, 0),
  );

  // 7. 12V ALTERNATOR & SERPENTINE ACCESSORY DRIVE (Electrical Assembly)
  const copperMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb45309,
      metalness: 0.85,
      roughness: 0.3,
    }),
  );
  const altX = -(isV ? 1.18 : 0.92);
  const altY = 0.25;
  const altZ = halfLen - 0.08;
  const altHousing = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.28, 0.28, 0.42, 22)).rotateX(Math.PI / 2),
    steelMachinedMat,
  );
  altHousing.position.set(altX, altY, altZ);
  altHousing.castShadow = castShadows;
  const altCore = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.25, 0.25, 0.14, 18)).rotateX(Math.PI / 2),
    copperMat,
  );
  altCore.position.set(altX, altY, altZ);
  const altPulleyGroup = new THREE.Group();
  altPulleyGroup.position.set(altX, altY, halfLen + 0.24);
  const altPulley = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 20)).rotateX(Math.PI / 2),
    forgedDarkSteelMat,
  );
  const altNut = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 0.13, 6)).rotateX(Math.PI / 2),
    accentAnodizedMat,
  );
  altPulleyGroup.add(altPulley, altNut);
  spinningPulleys.push(altPulleyGroup);

  // Accessory drive belt linking crank damper to alternator pulley
  const altDist = Math.hypot(altX, altY);
  const altAngle = Math.atan2(altY, altX);
  const altBelt = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(altDist, 0.055, 0.08)),
    rubberBeltMat,
  );
  altBelt.position.set(altX * 0.5, altY * 0.5 + 0.14, halfLen + 0.24);
  altBelt.rotation.z = altAngle;
  const altBeltLower = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(altDist, 0.055, 0.08)),
    rubberBeltMat,
  );
  altBeltLower.position.set(altX * 0.5, altY * 0.5 - 0.14, halfLen + 0.24);
  altBeltLower.rotation.z = altAngle;

  alternatorGroup.add(altHousing, altCore, altPulleyGroup, altBelt, altBeltLower);
  registerExplodable(
    alternatorGroup,
    new THREE.Vector3(-0.9, 0.15, 0.4),
    'alternator',
    new THREE.Vector3(-1.75, 0.25, 0.65),
  );

  // 8. ECU MODULE, WIRING HARNESS & CRANKSHAFT POSITION SENSOR (Electrical Assembly)
  const ecuX = isV ? 1.24 : 0.98;
  const ecuMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.72,
      roughness: 0.32,
    }),
  );
  const ecuBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.18, 0.52, 0.64)),
    ecuMat,
  );
  ecuBox.position.set(ecuX, 0.42, 0.22);
  ecuBox.castShadow = castShadows;
  const ecuConnector = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.12, 0.14, 0.34)),
    accentAnodizedMat,
  );
  ecuConnector.position.set(ecuX, 0.7, 0.22);

  // Crankshaft Position Sensor (CKP) mounted beside front crank trigger wheel
  const ckpSensor = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 0.22, 12)).rotateZ(Math.PI / 2),
    ecuMat,
  );
  ckpSensor.position.set(0.42, -0.05, halfLen + 0.2);

  const harnessCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(ecuX, 0.7, 0.35),
    new THREE.Vector3(ecuX * 0.85, 0.38, halfLen + 0.08),
    new THREE.Vector3(0.46, -0.05, halfLen + 0.2),
  ]);
  const harnessConduit = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(harnessCurve, 18, 0.036, 8, false)),
    rubberBeltMat,
  );
  ecuSensorsGroup.add(ecuBox, ecuConnector, ckpSensor, harnessConduit);
  registerExplodable(
    ecuSensorsGroup,
    new THREE.Vector3(0.95, 0.15, 0.35),
    'ecuSensors',
    new THREE.Vector3(1.85, 0.25, 0.55),
  );

  // Tag every child mesh in all 10 interactive assemblies for fast raycast part identification
  const tagPartMeshes = (obj: THREE.Object3D, partId: EnginePartId) => {
    obj.traverse((child) => {
      child.userData.partId = partId;
    });
  };
  tagPartMeshes(valveCoversGroup, 'valveCovers');
  tagPartMeshes(ignitionCoilsGroup, 'ignitionCoils');
  tagPartMeshes(intakeGroup, 'intakeSystem');
  tagPartMeshes(alternatorGroup, 'alternator');
  tagPartMeshes(ecuSensorsGroup, 'ecuSensors');
  tagPartMeshes(headsGroup, 'cylinderHeads');
  tagPartMeshes(exhaustGroup, 'exhaustHeaders');
  tagPartMeshes(oilPanGroup, 'oilPan');
  tagPartMeshes(flywheelGroup, 'flywheel');
  tagPartMeshes(reciprocatingGroup, 'pistonsRods');

  // Selection highlight wireframe cage (zero material cloning needed!)
  const highlightBox = new THREE.BoxHelper(new THREE.Object3D(), 0xf59e0b);
  highlightBox.visible = false;
  root.add(highlightBox);

  // Position entire engine bottom cleanly above cradle mount height
  root.position.y = 1.05;

  // Smooth runtime state for damping
  let currentExplode = 0;
  let currentCutaway = 0.42;
  let currentTorqueRoll = 0;
  const _tempEmissive = new THREE.Color();

  return {
    root,
    updateFinish: (finish: BlockFinish) => {
      const p = getFinishPalette(finish);
      blockMat.color.setHex(p.blockColor);
      valveCoverMat.color.setHex(p.coverColor);
      valveCoverMat.metalness = p.coverMetalness;
      valveCoverMat.roughness = p.coverRoughness;
      valveCoverMat.map = p.useCarbon ? textures.carbonMap : textures.brushedMetalMap;
      valveCoverMat.needsUpdate = true;
    },
    updateKinematics: (
      crankAngleRad: number,
      egtC: number,
      _boostPsi: number,
      turboRpm: number,
      targetExplode: number,
      targetCutawayOpacity: number,
      dt: number,
      diag?: DiagnosticVisualState,
      torqueNm = 0,
      renderShading: RenderShadingMode = 'cutaway',
    ) => {
      const engineRunning = diag ? diag.engineRunning : true;
      const misfireCyl = diag ? diag.misfireCylinder : null;
      const rodKnockActive = diag ? diag.rodKnockActive : false;

      // 0. Authentic Elastomer Dyno-Mount Torque Reaction Roll + Idle Harmonic Vibration
      const targetRoll = engineRunning
        ? THREE.MathUtils.clamp((torqueNm / 950) * 0.048, -0.02, 0.055)
        : 0;
      currentTorqueRoll = THREE.MathUtils.damp(currentTorqueRoll, targetRoll, 9.5, dt);
      const vibAmp = !engineRunning
        ? 0
        : misfireCyl !== null
          ? 0.0085
          : rodKnockActive
            ? 0.0055
            : 0.0014;
      const vibJitter = Math.sin(crankAngleRad * 2.0) * vibAmp;
      root.rotation.z = currentTorqueRoll + vibJitter;
      root.position.x = Math.cos(crankAngleRad * 2.5) * vibAmp * 1.4;

      // 1. Rotate Crankshaft, Flywheel, Camshafts, Pulleys, Turbo Impellers
      crankshaftGroup.rotation.z = -crankAngleRad;
      flywheelGroup.rotation.z = -crankAngleRad;

      for (let i = 0; i < camshafts.length; i++) {
        camshafts[i].group.rotation.z = -crankAngleRad * 0.5;
      }

      const turbineDelta = (turboRpm / 60) * 0.08 * dt * Math.PI * 2;
      for (let i = 0; i < spinningTurbines.length; i++) {
        spinningTurbines[i].rotation.z += turbineDelta;
      }
      for (let i = 0; i < spinningPulleys.length; i++) {
        spinningPulleys[i].rotation.z = -crankAngleRad * 1.45;
      }

      // 2. Exact Slider-Crank Kinematics + 4-Stroke Combustion + Valve Lift per Cylinder
      const fourPi = Math.PI * 4;
      for (let i = 0; i < cylinderRigs.length; i++) {
        const rig = cylinderRigs[i];
        const cycleAngle = (crankAngleRad + rig.phaseOffsetRad) % fourPi;
        const localCrank = cycleAngle - rig.bankAngleRad;

        const r = rig.crankRadius;
        const L = rig.rodLength;
        const sinT = Math.sin(localCrank);
        const cosT = Math.cos(localCrank);
        const pinX = r * sinT;
        const pinY = r * cosT;
        const underRoot = Math.max(0.001, L * L - pinX * pinX);
        const wristY = pinY + Math.sqrt(underRoot);

        // Rod knock mechanical jitter on cylinder #3 (index 2)
        const knockJitter =
          rodKnockActive && i === Math.min(2, cylinderRigs.length - 1)
            ? Math.sin(crankAngleRad * 14) * 0.032
            : 0;

        rig.pistonGroup.position.y = wristY + pistonHeight * 0.16 + knockJitter;
        rig.rodGroup.position.y = wristY + knockJitter;
        rig.rodGroup.rotation.z = Math.atan2(pinX, wristY - pinY);

        // 4-Stroke Otto Cycle Thermodynamic Visualization (all 4 strokes clearly color-coded for study!)
        const isDeadCylinder = !engineRunning || misfireCyl === i;
        if (!isDeadCylinder && cycleAngle < Math.PI * 0.88) {
          // 1. Ignition Spark Flash (0..22 deg CA) -> Combustion Power Expansion
          const powerT = 1 - cycleAngle / (Math.PI * 0.88);
          const intensity = Math.pow(powerT, 1.55);
          if (cycleAngle < 0.32) {
            // Bright white-blue spark arc ignition kernel at TDC
            rig.flameMaterial.opacity = 0.96;
            rig.flameMaterial.color.setRGB(0.85, 0.96, 1.0);
            rig.flameMesh.scale.set(0.65, 0.55, 0.65);
            rig.flameMesh.position.y = rig.deckHeight - 0.05;
          } else {
            rig.flameMaterial.opacity = intensity * 0.92;
            rig.flameMaterial.color.setRGB(1.0, 0.36 + intensity * 0.54, intensity * 0.14);
            rig.flameMesh.scale.set(1.0, 0.45 + (1 - powerT) * 2.4, 1.0);
            rig.flameMesh.position.y = rig.deckHeight - 0.08 - (1 - powerT) * 0.2;
          }
        } else if (engineRunning && cycleAngle >= Math.PI && cycleAngle < Math.PI * 2) {
          // 2. Exhaust Scavenging Stroke (Crimson-coral spent gas pushed out open exhaust valve)
          const exPhase = Math.sin(cycleAngle - Math.PI);
          rig.flameMaterial.opacity = exPhase * (isDeadCylinder ? 0.08 : 0.28);
          rig.flameMaterial.color.setRGB(0.92, 0.24, 0.22);
          rig.flameMesh.scale.set(0.88, 0.5 + (1 - (cycleAngle - Math.PI) / Math.PI) * 1.4, 0.88);
          rig.flameMesh.position.y = rig.deckHeight - 0.12;
        } else if (engineRunning && cycleAngle >= Math.PI * 2 && cycleAngle < Math.PI * 3) {
          // 3. Intake Stroke (Cerulean blue cool air-fuel charge drawn past open intake valve)
          const inPhase = Math.sin(cycleAngle - Math.PI * 2);
          rig.flameMaterial.opacity = inPhase * 0.36;
          rig.flameMaterial.color.setRGB(0.08, 0.68, 1.0);
          rig.flameMesh.scale.set(0.92, 0.65 + ((cycleAngle - Math.PI * 2) / Math.PI) * 1.5, 0.92);
          rig.flameMesh.position.y = rig.deckHeight - 0.15;
        } else if (engineRunning && cycleAngle >= Math.PI * 3) {
          // 4. Compression Stroke (Charge condenses tightly toward TDC and warms teal -> gold)
          const compProg = (cycleAngle - Math.PI * 3) / Math.PI; // 0 at BDC -> 1 at TDC
          rig.flameMaterial.opacity = 0.16 + compProg * 0.38;
          rig.flameMaterial.color.setRGB(0.18 + compProg * 0.78, 0.72 - compProg * 0.12, 0.96 - compProg * 0.76);
          rig.flameMesh.scale.set(0.94, Math.max(0.35, 1.75 - compProg * 1.35), 0.94);
          rig.flameMesh.position.y = rig.deckHeight - 0.06 - (1 - compProg) * 0.12;
        } else {
          rig.flameMaterial.opacity = 0;
        }

        // Individual Valve Lift
        const exLift =
          cycleAngle >= Math.PI && cycleAngle <= Math.PI * 2
            ? Math.sin(cycleAngle - Math.PI) * 0.11
            : 0;
        const inLift =
          cycleAngle >= Math.PI * 2 && cycleAngle <= Math.PI * 3
            ? Math.sin(cycleAngle - Math.PI * 2) * 0.11
            : 0;

        rig.exhaustValveGroup.position.y = rig.deckHeight + 0.18 - exLift;
        rig.intakeValveGroup.position.y = rig.deckHeight + 0.18 - inLift;
      }

      // 3. Exhaust Thermal Blackbody Glow from live EGT (°C)
      const heatNorm = THREE.MathUtils.clamp((egtC - 560) / 420, 0, 1);
      if (heatNorm > 0.01) {
        _tempEmissive.setRGB(
          0.95 * heatNorm,
          Math.pow(heatNorm, 1.8) * 0.42,
          Math.pow(heatNorm, 3.2) * 0.08,
        );
        exhaustMat.emissive.copy(_tempEmissive);
        exhaustMat.emissiveIntensity = heatNorm * 2.2;
      } else {
        exhaustMat.emissive.setHex(0x000000);
        exhaustMat.emissiveIntensity = 0;
      }

      // 4. Smoothly damp Exploded View AND Per-Part Disassembly Extraction
      currentExplode = THREE.MathUtils.damp(currentExplode, targetExplode, 7.5, dt);
      for (let i = 0; i < explodables.length; i++) {
        const ep = explodables[i];
        const isRemoved = Boolean(ep.partId && diag?.removedParts.has(ep.partId));
        const targetRemove = isRemoved ? 1 : 0;
        ep.currentRemove = THREE.MathUtils.damp(ep.currentRemove ?? 0, targetRemove, 7.0, dt);

        const rAmt = ep.currentRemove;
        const disOff = ep.disassembleOffset ?? ep.explodeOffset;
        ep.object.position.set(
          ep.basePos.x + ep.explodeOffset.x * currentExplode + disOff.x * rAmt,
          ep.basePos.y + ep.explodeOffset.y * currentExplode + disOff.y * rAmt,
          ep.basePos.z + ep.explodeOffset.z * currentExplode + disOff.z * rAmt,
        );
        // Hide cleanly once smoothly extracted off-bench so interior parts are unobstructed
        ep.object.visible = rAmt < 0.94;
        const sc = rAmt > 0.45 ? Math.max(0.01, 1 - (rAmt - 0.45) / 0.5) : 1;
        ep.object.scale.setScalar(sc);
      }

      // 5. Update Selection / Hover / Fault Bounding Box Highlight
      const activeHighlightId = diag?.hoveredPart ?? diag?.selectedPart ?? null;
      if (activeHighlightId && !diag?.removedParts.has(activeHighlightId)) {
        const targets = partGroupMap.get(activeHighlightId);
        if (targets && targets.length > 0 && targets[0].visible) {
          highlightBox.setFromObject(targets[0]);
          const isFaulted = diag?.faultedParts.has(activeHighlightId);
          (highlightBox.material as THREE.LineBasicMaterial).color.setHex(
            isFaulted ? 0xef4444 : diag?.hoveredPart ? 0x06b6d4 : 0xf59e0b,
          );
          highlightBox.visible = true;
        } else {
          highlightBox.visible = false;
        }
      } else {
        highlightBox.visible = false;
      }

      const isXray = renderShading === 'xray';
      const effectiveTargetCutaway =
        renderShading === 'solid' ? 1.0 : isXray ? 0.24 : targetCutawayOpacity;
      currentCutaway = THREE.MathUtils.damp(currentCutaway, effectiveTargetCutaway, 9, dt);
      const isOpaque = currentCutaway >= 0.96 && !isXray;

      blockMat.wireframe = isXray;
      headMat.wireframe = isXray;
      valveCoverMat.wireframe = isXray;

      blockMat.opacity = currentCutaway;
      blockMat.transparent = !isOpaque;
      blockMat.depthWrite = isOpaque;
      headMat.opacity = isXray ? 0.42 : Math.min(1, currentCutaway + 0.18);
      headMat.transparent = headMat.opacity < 0.98 || isXray;
      headMat.depthWrite = !headMat.transparent;
      valveCoverMat.opacity = isXray ? 0.36 : Math.min(1, currentCutaway + 0.35);
      valveCoverMat.transparent = valveCoverMat.opacity < 0.98 || isXray;
    },
    getPartWorldCenters: (out: Map<EnginePartId, THREE.Vector3>) => {
      const box = new THREE.Box3();
      out.clear();
      partGroupMap.forEach((objs, partId) => {
        if (objs.length === 0 || !objs[0].visible) return;
        box.setFromObject(objs[0]);
        if (box.isEmpty()) return;
        const center = new THREE.Vector3();
        box.getCenter(center);
        out.set(partId, center);
      });
    },
    dispose: () => {
      highlightBox.geometry.dispose();
      (highlightBox.material as THREE.Material).dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
