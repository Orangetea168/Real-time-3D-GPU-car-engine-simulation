import * as THREE from 'three';
import { BlockFinish, DynoBackdropStyle, LabTheme, TrackId } from '../types/engine';
import { ProceduralTextureSet } from './textures';

export interface DynoCellRig {
  group: THREE.Group;
  setBackdrop: (style: DynoBackdropStyle, theme: LabTheme) => void;
  update: (crankAngleRad: number, rpm: number) => void;
  dispose: () => void;
}

export interface TrackWorldRig {
  group: THREE.Group;
  carGroup: THREE.Group;
  circuitLengthM: number;
  setActiveTrack: (trackId: TrackId) => void;
  setCarColor: (finish: BlockFinish) => void;
  sampleCircuitCurvature: (distM: number) => number;
  updateCar: (
    trackId: TrackId,
    distanceM: number,
    lateralOffset: number,
    speedMs: number,
    rpm: number,
    backfireIntensity: number,
    dt: number,
    outCarPos: THREE.Vector3,
    outCarForward: THREE.Vector3,
  ) => void;
  dispose: () => void;
}

/**
 * Builds the Architectural Dyno Test Cell & Selectable JDM Tuning Bay with heavy engine stand,
 * eddy-current dynamometer brake, illuminated control room window, tool cabinet, gas cylinders,
 * overhead light truss, floor hazard perimeter, and studio cyclorama mode.
 */
export function buildDynoCell(
  textures: ProceduralTextureSet,
  castShadows: boolean,
): DynoCellRig {
  const group = new THREE.Group();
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

  // Industrial Concrete / Epoxy Floor
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.dynoFloorMap,
      color: 0xffffff,
      roughness: 0.62,
      metalness: 0.22,
    }),
  );
  const floor = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(30, 48)).rotateX(-Math.PI / 2), floorMat);
  floor.position.y = -0.02;
  floor.receiveShadow = true;
  group.add(floor);

  // Calibrated Engineering Studio Reference Grids
  const darkGrid = new THREE.GridHelper(22, 22, 0x334155, 0x1e293b);
  darkGrid.position.y = 0.002;
  (darkGrid.material as THREE.Material).transparent = true;
  (darkGrid.material as THREE.Material).opacity = 0.32;
  group.add(darkGrid);

  const lightGrid = new THREE.GridHelper(22, 22, 0x94a3b8, 0xcbd5e1);
  lightGrid.position.y = 0.002;
  (lightGrid.material as THREE.Material).transparent = true;
  (lightGrid.material as THREE.Material).opacity = 0.52;
  lightGrid.visible = false;
  group.add(lightGrid);

  // Soft Contact Shadow directly beneath engine & dyno rig
  const contactShadow = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(7.6, 10.2)).rotateX(-Math.PI / 2),
    trackMat(
      new THREE.MeshBasicMaterial({
        map: textures.contactShadowMap,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      }),
    ),
  );
  contactShadow.position.set(0, 0.005, -0.6);
  group.add(contactShadow);

  // Shared Dyno Hardware Materials
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262c36,
      metalness: 0.78,
      roughness: 0.34,
    }),
  );
  const safetyAmberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd97706,
      metalness: 0.45,
      roughness: 0.38,
    }),
  );
  const chromeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdbe3ed,
      metalness: 0.94,
      roughness: 0.16,
    }),
  );
  const hazardMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.hazardStripeMap,
      roughness: 0.68,
      metalness: 0.12,
    }),
  );

  // Floor Safety Hazard Perimeter Strips around Steel Bedplate
  const hazardGroup = new THREE.Group();
  const hFront = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(4.0, 0.24)).rotateX(-Math.PI / 2), hazardMat);
  hFront.position.set(0, 0.004, 2.75);
  const hBack = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(4.0, 0.24)).rotateX(-Math.PI / 2), hazardMat);
  hBack.position.set(0, 0.004, -4.05);
  const hLeft = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(6.8, 0.24)).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), hazardMat);
  hLeft.position.set(-1.92, 0.004, -0.65);
  const hRight = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(6.8, 0.24)).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), hazardMat);
  hRight.position.set(1.92, 0.004, -0.65);
  hazardGroup.add(hFront, hBack, hLeft, hRight);
  group.add(hazardGroup);

  // Steel Test Bed Baseplate
  const basePlate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 0.14, 6.2)), steelMat);
  basePlate.position.set(0, 0.07, -0.65);
  basePlate.receiveShadow = true;
  basePlate.castShadow = castShadows;
  group.add(basePlate);

  // Safety border rails
  for (const sx of [-1.56, 1.56]) {
    const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.16, 6.24)), safetyAmberMat);
    rail.position.set(sx, 0.08, -0.65);
    group.add(rail);
  }

  // Heavy Billet Engine Cradle Legs (4 pillars) + Elastomer Vibration Isolators
  const legGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.88, 0.16));
  const isolatorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x181b20,
      metalness: 0.12,
      roughness: 0.85,
    }),
  );
  const isolatorGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.15, 0.09, 14));
  const legCoords: [number, number][] = [
    [-0.92, 0.95],
    [0.92, 0.95],
    [-0.92, -0.95],
    [0.92, -0.95],
  ];
  for (const [lx, lz] of legCoords) {
    const leg = new THREE.Mesh(legGeo, steelMat);
    leg.position.set(lx, 0.56, lz);
    leg.castShadow = castShadows;
    const pad = new THREE.Mesh(isolatorGeo, isolatorMat);
    pad.position.set(lx, 0.17, lz);
    group.add(leg, pad);
  }

  // Bedplate Perimeter Anchor Bolts
  const anchorBoltGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 6));
  for (const bx of [-1.36, 1.36]) {
    for (let bz = -3.4; bz <= 2.1; bz += 1.1) {
      const bolt = new THREE.Mesh(anchorBoltGeo, chromeMat);
      bolt.position.set(bx, 0.16, bz);
      group.add(bolt);
    }
  }

  // Cross support rails
  for (const lz of [-0.95, 0.95]) {
    const cross = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.05, 0.12, 0.18)), steelMat);
    cross.position.set(0, 0.94, lz);
    group.add(cross);
  }

  // Eddy-Current Dynamometer Absorber Unit (behind flywheel at Z = -2.75)
  const absorberDrum = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.88, 0.88, 1.15, 32)).rotateX(Math.PI / 2),
    steelMat,
  );
  absorberDrum.position.set(0, 1.05, -2.75);
  absorberDrum.castShadow = castShadows;
  group.add(absorberDrum);

  const finGeo = trackGeo(new THREE.TorusGeometry(0.89, 0.024, 8, 32));
  for (let fi = 0; fi < 5; fi++) {
    const fin = new THREE.Mesh(finGeo, chromeMat);
    fin.position.set(0, 1.05, -2.35 - fi * 0.2);
    group.add(fin);
  }

  const absorberRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.9, 0.045, 12, 32)),
    safetyAmberMat,
  );
  absorberRing.position.set(0, 1.05, -2.18);
  group.add(absorberRing);

  const dynoPedestal = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 0.92, 1.1)), steelMat);
  dynoPedestal.position.set(0, 0.52, -2.75);
  dynoPedestal.castShadow = castShadows;
  group.add(dynoPedestal);

  // Static Torque Transducer Telemetry Stator Arch
  const transducerArch = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.38, 0.042, 10, 24, Math.PI)),
    steelMat,
  );
  transducerArch.position.set(0, 1.05, -1.75);
  const transducerPod = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.14, 0.2)), safetyAmberMat);
  transducerPod.position.set(0, 1.46, -1.75);
  group.add(transducerArch, transducerPod);

  // Spinning Driveshaft Coupler linking flywheel to dyno brake
  const couplerGroup = new THREE.Group();
  couplerGroup.position.set(0, 1.05, -1.75);
  const couplerShaft = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 1.1, 20)).rotateX(Math.PI / 2),
    chromeMat,
  );
  const couplerFlange = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.12, 8)).rotateX(Math.PI / 2),
    safetyAmberMat,
  );
  const strainRing = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.28, 20)).rotateX(Math.PI / 2),
    steelMat,
  );
  couplerGroup.add(couplerShaft, couplerFlange, strainRing);
  group.add(couplerGroup);

  // =========================================================================
  // ARCHITECTURAL TEST-CELL ENCLOSURE & WORKSHOP PROPS (Hidden in Clean Studio)
  // =========================================================================
  const bayArchitectureGroup = new THREE.Group();
  group.add(bayArchitectureGroup);

  const wallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x151a24,
      metalness: 0.18,
      roughness: 0.78,
    }),
  );
  const baffleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x202736,
      metalness: 0.28,
      roughness: 0.66,
    }),
  );
  const beamMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2a3241,
      metalness: 0.74,
      roughness: 0.36,
    }),
  );
  const dadoStripeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.35,
      roughness: 0.3,
    }),
  );
  const gantryMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf1f5f9,
    }),
  );
  const ductMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x64748b,
      map: textures.brushedMetalMap,
      metalness: 0.72,
      roughness: 0.34,
    }),
  );

  // Back Wall + Left & Right Side Enclosure Walls (zero empty void when orbiting)
  const backWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(17.6, 8.2, 0.28)), wallMat);
  backWall.position.set(0, 4.1, -6.4);
  backWall.receiveShadow = true;
  bayArchitectureGroup.add(backWall);

  for (const sx of [-8.6, 8.6]) {
    const sideWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 8.2, 16.5)), wallMat);
    sideWall.position.set(sx, 4.1, 1.6);
    sideWall.receiveShadow = true;
    bayArchitectureGroup.add(sideWall);

    // Side acoustic wall panels
    for (let sz = -4.2; sz <= 6.2; sz += 2.6) {
      const panel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 3.6, 1.85)), baffleMat);
      panel.position.set(sx > 0 ? sx - 0.16 : sx + 0.16, 2.8, sz);
      bayArchitectureGroup.add(panel);
    }

    // Horizontal architectural dado accent rail on side walls
    const sideRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.08, 15.8)), dadoStripeMat);
    sideRail.position.set(sx > 0 ? sx - 0.18 : sx + 0.18, 1.25, 1.6);
    bayArchitectureGroup.add(sideRail);
  }

  // Structural Vertical Steel H-Beam Columns framing corners & back wall
  const columnGeo = trackGeo(new THREE.BoxGeometry(0.34, 8.0, 0.34));
  const columnPositions: [number, number][] = [
    [-8.2, -6.1],
    [-4.1, -6.1],
    [4.1, -6.1],
    [8.2, -6.1],
    [-8.2, 0.5],
    [8.2, 0.5],
    [-8.2, 6.8],
    [8.2, 6.8],
  ];
  for (const [cx, cz] of columnPositions) {
    const col = new THREE.Mesh(columnGeo, beamMat);
    col.position.set(cx, 4.0, cz);
    bayArchitectureGroup.add(col);
  }

  // Back wall acoustic vertical baffles (flanking the central control room observation window)
  const baffleGeo = trackGeo(new THREE.BoxGeometry(0.32, 6.6, 0.16));
  for (const bx of [-7.2, -6.2, -5.2, 5.2, 6.2, 7.2]) {
    const baffle = new THREE.Mesh(baffleGeo, baffleMat);
    baffle.position.set(bx, 3.6, -6.2);
    bayArchitectureGroup.add(baffle);
  }

  // Horizontal Dado Rail & Baseboard across Back Wall
  const backDado = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(16.8, 0.09, 0.12)), dadoStripeMat);
  backDado.position.set(0, 1.25, -6.22);
  bayArchitectureGroup.add(backDado);

  // Illuminated Control Room Observation Glass Window (center back wall)
  const winFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.2, 2.75, 0.2)), beamMat);
  winFrame.position.set(0, 3.15, -6.22);
  const winGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.controlWindowMap,
      emissiveMap: textures.controlWindowMap,
      emissive: 0xffffff,
      emissiveIntensity: 0.72,
      roughness: 0.14,
      metalness: 0.25,
    }),
  );
  const winGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(6.8, 2.4)), winGlassMat);
  winGlass.position.set(0, 3.15, -6.11);
  bayArchitectureGroup.add(winFrame, winGlass);

  // Overhead Aluminum Structural Truss & Glowing Studio Softbox Ceiling Bays
  for (const tz of [-4.2, -0.5, 3.2]) {
    const trussBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(16.6, 0.24, 0.24)), beamMat);
    trussBeam.position.set(0, 5.85, tz);
    bayArchitectureGroup.add(trussBeam);
  }
  for (const gx of [-3.4, 0, 3.4]) {
    const lightHousing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.65, 0.1, 7.6)), beamMat);
    lightHousing.position.set(gx, 5.65, -0.6);
    const lightBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.05, 7.3)), gantryMat);
    lightBar.position.set(gx, 5.58, -0.6);
    bayArchitectureGroup.add(lightHousing, lightBar);
  }

  // Overhead Brushed-Steel Exhaust Extraction Hood
  const exhaustHood = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 0.26, 1.15)), ductMat);
  exhaustHood.position.set(0, 4.78, -3.45);
  bayArchitectureGroup.add(exhaustHood);
  for (const dx of [-0.75, 0.75]) {
    const ductPipe = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 2.2, 16)), ductMat);
    ductPipe.position.set(dx, 5.95, -3.45);
    bayArchitectureGroup.add(ductPipe);
  }

  // Left Flank: Test-Cell DAQ & Fluid Conditioning Pedestal + Braided Umbilical Lines
  const daqBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 1.58, 0.56)), steelMat);
  daqBody.position.set(-2.95, 0.79, -1.65);
  daqBody.castShadow = castShadows;
  const daqTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.7, 0.06, 0.58)), safetyAmberMat);
  daqTrim.position.set(-2.95, 1.56, -1.65);
  const daqScreen = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.03, 0.36, 0.44)),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.controlWindowMap,
        emissiveMap: textures.controlWindowMap,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.55,
        roughness: 0.18,
      }),
    ),
  );
  daqScreen.position.set(-2.6, 1.24, -1.65);
  bayArchitectureGroup.add(daqBody, daqTrim, daqScreen);

  const hoseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.72,
      roughness: 0.38,
    }),
  );
  const umbilicalPaths: THREE.Vector3[][] = [
    [
      new THREE.Vector3(-2.62, 0.42, -1.48),
      new THREE.Vector3(-1.95, 0.14, -1.15),
      new THREE.Vector3(-1.12, 0.28, -0.78),
    ],
    [
      new THREE.Vector3(-2.62, 0.54, -1.78),
      new THREE.Vector3(-1.85, 0.16, -1.55),
      new THREE.Vector3(-0.98, 0.42, -1.45),
    ],
  ];
  for (const pts of umbilicalPaths) {
    const curve = new THREE.CatmullRomCurve3(pts);
    const hose = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(curve, 18, 0.032, 8, false)), hoseMat);
    bayArchitectureGroup.add(hose);
  }

  // Right Flank: Motorsport Rolling Tool Cabinet + Twin N2 Calibration Cylinders
  const toolChestMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      metalness: 0.48,
      roughness: 0.34,
    }),
  );
  const chestGroup = new THREE.Group();
  chestGroup.position.set(3.55, 0, -2.55);
  chestGroup.rotation.y = -0.32;

  const chestBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.18, 1.02, 0.58)), toolChestMat);
  chestBody.position.y = 0.62;
  chestBody.castShadow = castShadows;
  const chestTopMat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.2, 0.05, 0.6)), isolatorMat);
  chestTopMat.position.y = 1.15;
  chestGroup.add(chestBody, chestTopMat);

  // 5 brushed aluminum drawer handles
  for (let di = 0; di < 5; di++) {
    const handle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.02, 0.035, 0.04)), chromeMat);
    handle.position.set(0, 0.28 + di * 0.17, 0.3);
    chestGroup.add(handle);
  }
  // 4 caster wheels
  for (const [wx, wz] of [[-0.48, -0.2], [0.48, -0.2], [-0.48, 0.2], [0.48, 0.2]]) {
    const caster = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 10)).rotateZ(Math.PI / 2), isolatorMat);
    caster.position.set(wx, 0.06, wz);
    chestGroup.add(caster);
  }
  bayArchitectureGroup.add(chestGroup);

  // Twin High-Pressure Calibration / N2 Gas Cylinders
  const cylTankMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e3a5f,
      metalness: 0.62,
      roughness: 0.3,
    }),
  );
  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4a017,
      metalness: 0.85,
      roughness: 0.26,
    }),
  );
  for (const gx of [4.45, 4.92]) {
    const tank = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 1.38, 16)), cylTankMat);
    tank.position.set(gx, 0.69, -3.55);
    tank.castShadow = castShadows;
    const dome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.16, 14, 10)), cylTankMat);
    dome.position.set(gx, 1.38, -3.55);
    const valve = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 0.16, 10)), brassMat);
    valve.position.set(gx, 1.58, -3.55);
    bayArchitectureGroup.add(tank, dome, valve);
  }

  // JDM Tokyo Tuning Bay Architectural Accent Light Bars (shown only in jdm_garage backdrop)
  const jdmAccentGroup = new THREE.Group();
  const jdmRedStripMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
    }),
  );
  const jdmAmberStripMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
    }),
  );
  // Crisp architectural crimson light bars flanking back wall & overhead warm-amber work rails
  for (const jx of [-4.1, 4.1]) {
    const vertStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.07, 4.8, 0.06)), jdmRedStripMat);
    vertStrip.position.set(jx, 2.7, -5.9);
    jdmAccentGroup.add(vertStrip);
  }
  for (const jx of [-7.95, 7.95]) {
    const sideGlow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.09, 11.2)), jdmAmberStripMat);
    sideGlow.position.set(jx, 4.55, -0.5);
    jdmAccentGroup.add(sideGlow);
  }
  jdmAccentGroup.visible = false;
  bayArchitectureGroup.add(jdmAccentGroup);

  return {
    group,
    setBackdrop: (style: DynoBackdropStyle, theme: LabTheme) => {
      const isStudio = style === 'studio_clean';
      const isJdm = style === 'jdm_garage';
      bayArchitectureGroup.visible = !isStudio;
      hazardGroup.visible = !isStudio;
      jdmAccentGroup.visible = isJdm;

      if (theme === 'light' && !isJdm) {
        floorMat.map = null;
        floorMat.color.setHex(0xe2e8f0);
        floorMat.roughness = 0.84;
        floorMat.metalness = 0.05;
        floorMat.needsUpdate = true;
        steelMat.color.setHex(0x475569);
        gantryMat.color.setHex(0xf8fafc);
        wallMat.color.setHex(0xe5eaf2);
        baffleMat.color.setHex(0xd4dce8);
        beamMat.color.setHex(0x94a3b8);
        dadoStripeMat.color.setHex(0x2563eb);
        dadoStripeMat.emissive.setHex(0x2563eb);
        dadoStripeMat.emissiveIntensity = 0.25;
        winGlassMat.emissiveIntensity = 0.55;
        toolChestMat.color.setHex(0xb91c1c);
        (contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.3;
        darkGrid.visible = false;
        lightGrid.visible = true;
      } else if (isJdm) {
        // JDM Tokyo Midnight Tuning Bay: high-contrast satin dark epoxy, crimson chest, warm shop accents
        floorMat.map = textures.jdmFloorMap;
        floorMat.color.setHex(0xffffff);
        floorMat.roughness = 0.42;
        floorMat.metalness = 0.34;
        floorMat.needsUpdate = true;
        steelMat.color.setHex(0x1f242e);
        gantryMat.color.setHex(0xfde68a);
        wallMat.color.setHex(0x10131b);
        baffleMat.color.setHex(0x191e2b);
        beamMat.color.setHex(0x242a38);
        dadoStripeMat.color.setHex(0xf43f5e);
        dadoStripeMat.emissive.setHex(0xf43f5e);
        dadoStripeMat.emissiveIntensity = 0.72;
        winGlassMat.emissiveIntensity = 0.92;
        toolChestMat.color.setHex(0xdc2626);
        (contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.72;
        darkGrid.visible = false;
        lightGrid.visible = false;
      } else {
        // OEM Acoustic Dyno Test Cell (Dark) or Clean Studio (Dark)
        floorMat.map = isStudio ? null : textures.dynoFloorMap;
        floorMat.color.setHex(isStudio ? 0x161b24 : 0xffffff);
        floorMat.roughness = isStudio ? 0.76 : 0.62;
        floorMat.metalness = isStudio ? 0.14 : 0.22;
        floorMat.needsUpdate = true;
        steelMat.color.setHex(0x262c36);
        gantryMat.color.setHex(0xf1f5f9);
        wallMat.color.setHex(0x151a24);
        baffleMat.color.setHex(0x202736);
        beamMat.color.setHex(0x2a3241);
        dadoStripeMat.color.setHex(0x0ea5e9);
        dadoStripeMat.emissive.setHex(0x0ea5e9);
        dadoStripeMat.emissiveIntensity = 0.42;
        winGlassMat.emissiveIntensity = 0.76;
        toolChestMat.color.setHex(0x991b1b);
        (contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.64;
        darkGrid.visible = true;
        lightGrid.visible = false;
      }
    },
    update: (crankAngleRad: number) => {
      couplerGroup.rotation.z = -crankAngleRad;
    },
    dispose: () => {
      darkGrid.dispose();
      lightGrid.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}

function getCarPaintHex(finish: BlockFinish): number {
  switch (finish) {
    case 'Crimson':
      return 0xb91c1c;
    case 'Gold':
      return 0xd97706;
    case 'Carbon':
      return 0x1e232d;
    case 'Gunmetal':
      return 0x3f4756;
    case 'Aluminum':
    default:
      return 0xcbd5e1;
  }
}

/**
 * Builds the 3D Track Testing Worlds (Quarter-Mile Drag Strip, Apex Circuit, Salt Flats)
 * and the multi-part composite 3D Sports Coupe chassis.
 */
export function buildTrackWorlds(
  textures: ProceduralTextureSet,
  castShadows: boolean,
): TrackWorldRig {
  const group = new THREE.Group();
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

  // =========================================================================
  // 1. COMPOSITE 12-PART 3D SPORTS COUPE CHASSIS
  // =========================================================================
  const carGroup = new THREE.Group();
  group.add(carGroup);

  const carPaintMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xb91c1c,
      metalness: 0.72,
      roughness: 0.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    }),
  );
  const carbonTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.carbonMap,
      color: 0xffffff,
      metalness: 0.25,
      roughness: 0.36,
    }),
  );
  const glassCanopyMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0f172a,
      metalness: 0.15,
      roughness: 0.08,
      clearcoat: 1.0,
      opacity: 0.9,
      transparent: true,
    }),
  );
  const tireMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x16181d,
      roughness: 0.85,
      metalness: 0.08,
    }),
  );
  const rimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdbe3ee,
      metalness: 0.92,
      roughness: 0.2,
    }),
  );
  const caliperMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      metalness: 0.5,
      roughness: 0.32,
    }),
  );
  const headlightMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
  const taillightMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 }));

  // Sculpted lower body silhouette via ExtrudeGeometry
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-2.35, 0.26);
  bodyShape.lineTo(2.35, 0.26);
  bodyShape.lineTo(2.42, 0.56);
  bodyShape.lineTo(1.72, 0.82);
  bodyShape.lineTo(0.85, 0.92);
  bodyShape.lineTo(0.25, 1.24);
  bodyShape.lineTo(-0.85, 1.22);
  bodyShape.lineTo(-1.72, 0.94);
  bodyShape.lineTo(-2.32, 0.86);
  bodyShape.lineTo(-2.35, 0.26);

  const bodyGeo = trackGeo(
    new THREE.ExtrudeGeometry(bodyShape, {
      depth: 1.88,
      bevelEnabled: true,
      bevelThickness: 0.12,
      bevelSize: 0.08,
      bevelSegments: 3,
    }),
  );
  bodyGeo.center();
  // Orient so +Z is forward
  bodyGeo.rotateY(-Math.PI / 2);

  const chassisBody = new THREE.Mesh(bodyGeo, carPaintMat);
  chassisBody.position.y = 0.72;
  chassisBody.castShadow = castShadows;
  carGroup.add(chassisBody);

  // Tinted aerodynamic cabin glasshouse
  const canopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.48, 0.42, 1.88)), glassCanopyMat);
  canopy.position.set(0, 1.08, -0.18);
  carGroup.add(canopy);

  // Front carbon aero splitter
  const frontSplitter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.08, 0.08, 0.45)), carbonTrimMat);
  frontSplitter.position.set(0, 0.24, 2.34);
  carGroup.add(frontSplitter);

  // Rear carbon diffuser
  const diffuser = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.96, 0.24, 0.36)), carbonTrimMat);
  diffuser.position.set(0, 0.34, -2.28);
  carGroup.add(diffuser);

  // High-downforce GT Rear Wing + twin pylons
  const wingBlade = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.06, 0.06, 0.36)), carbonTrimMat);
  wingBlade.position.set(0, 1.28, -2.18);
  wingBlade.rotation.x = 0.08;
  wingBlade.castShadow = castShadows;
  carGroup.add(wingBlade);

  for (const wx of [-0.62, 0.62]) {
    const pylon = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.34, 0.22)), carbonTrimMat);
    pylon.position.set(wx, 1.1, -2.14);
    carGroup.add(pylon);
    const endplate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.22, 0.44)), carPaintMat);
    endplate.position.set(wx > 0 ? 1.03 : -1.03, 1.28, -2.18);
    carGroup.add(endplate);
  }

  // LED Headlights & Taillight bar
  for (const hx of [-0.68, 0.68]) {
    const hl = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.08, 0.12)), headlightMat);
    hl.position.set(hx, 0.66, 2.36);
    carGroup.add(hl);
  }
  const tailBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.86, 0.09, 0.08)), taillightMat);
  tailBar.position.set(0, 0.78, -2.38);
  carGroup.add(tailBar);

  // Dual Exhaust Tips + Dynamic Backfire Flame Cones
  const flameMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff8c1a,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const backfireCones: THREE.Mesh[] = [];
  for (const ex of [-0.46, 0.46]) {
    const tip = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.075, 0.075, 0.22, 16)).rotateX(Math.PI / 2),
      rimMat,
    );
    tip.position.set(ex, 0.34, -2.42);
    carGroup.add(tip);

    const flame = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.11, 0.85, 12)).rotateX(-Math.PI / 2),
      flameMat,
    );
    flame.position.set(ex, 0.34, -2.9);
    carGroup.add(flame);
    backfireCones.push(flame);
  }

  // 4 Multi-Spoke Wheels with Spinning Rotors & Calipers
  const wheels: THREE.Group[] = [];
  const wheelCoords: [number, number][] = [
    [-1.02, 1.44],
    [1.02, 1.44],
    [-1.04, -1.42],
    [1.04, -1.42],
  ];
  const tireGeo = trackGeo(new THREE.CylinderGeometry(0.36, 0.36, 0.32, 24)).rotateZ(Math.PI / 2);
  const rimGeo = trackGeo(new THREE.CylinderGeometry(0.25, 0.25, 0.33, 18)).rotateZ(Math.PI / 2);
  const spokeGeo = trackGeo(new THREE.BoxGeometry(0.34, 0.42, 0.055));

  for (const [wx, wz] of wheelCoords) {
    const wPivot = new THREE.Group();
    wPivot.position.set(wx, 0.36, wz);

    const spinGroup = new THREE.Group();
    spinGroup.add(new THREE.Mesh(tireGeo, tireMat));
    spinGroup.add(new THREE.Mesh(rimGeo, rimMat));
    for (let s = 0; s < 3; s++) {
      const sp = new THREE.Mesh(spokeGeo, rimMat);
      sp.rotation.x = (s / 3) * Math.PI;
      spinGroup.add(sp);
    }
    wPivot.add(spinGroup);

    const caliper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.16, 0.2)), caliperMat);
    caliper.position.set(wx > 0 ? -0.08 : 0.08, 0.04, -0.14);
    wPivot.add(caliper);

    carGroup.add(wPivot);
    wheels.push(spinGroup);
  }

  // Car grounded contact shadow
  const carShadow = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(3.2, 5.8)).rotateX(-Math.PI / 2),
    trackMat(
      new THREE.MeshBasicMaterial({
        map: textures.contactShadowMap,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    ),
  );
  carShadow.position.y = 0.03;
  carGroup.add(carShadow);

  // =========================================================================
  // 2. TRACK A: QUARTER-MILE DRAG STRIP (402m + shutdown area)
  // =========================================================================
  const dragGroup = new THREE.Group();
  group.add(dragGroup);

  const dragRoadMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.asphaltMap.clone(),
      roughness: 0.82,
      metalness: 0.06,
    }),
  );
  dragRoadMat.map!.wrapS = THREE.RepeatWrapping;
  dragRoadMat.map!.wrapT = THREE.RepeatWrapping;
  dragRoadMat.map!.repeat.set(1, 70);

  const dragAsphalt = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(18, 900)).rotateX(-Math.PI / 2),
    dragRoadMat,
  );
  dragAsphalt.position.set(0, 0.01, 410);
  dragAsphalt.receiveShadow = true;
  dragGroup.add(dragAsphalt);

  // Desert terrain expanse
  const desertMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b332b,
      roughness: 0.94,
      metalness: 0.02,
    }),
  );
  const desertGround = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1600, 1600)).rotateX(-Math.PI / 2),
    desertMat,
  );
  desertGround.position.set(0, -0.04, 400);
  dragGroup.add(desertGround);

  // Guardrails along drag strip
  const barrierMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6, roughness: 0.4 }));
  for (const bx of [-10.2, 10.2]) {
    const wall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.5, 1.05, 860)), barrierMat);
    wall.position.set(bx, 0.52, 405);
    dragGroup.add(wall);
  }

  // Christmas Tree Starting Gantry & 1/4 Mile Finish Arch
  const gantryMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e2430, metalness: 0.6, roughness: 0.4 }));
  const greenLightMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x22c55e }));
  const amberLightMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf59e0b }));

  const makeArch = (z: number, accentMat: THREE.Material) => {
    const arch = new THREE.Group();
    arch.position.set(0, 0, z);
    for (const px of [-10.5, 10.5]) {
      const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.7, 7.5, 0.7)), gantryMat);
      post.position.set(px, 3.75, 0);
      arch.add(post);
    }
    const beam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(22.2, 1.2, 0.9)), gantryMat);
    beam.position.set(0, 7.2, 0);
    arch.add(beam);
    const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(19, 0.28, 0.96)), accentMat);
    strip.position.set(0, 7.2, 0);
    arch.add(strip);
    return arch;
  };
  dragGroup.add(makeArch(8, amberLightMat));
  dragGroup.add(makeArch(201.17, amberLightMat)); // 1/8 mile
  dragGroup.add(makeArch(402.34, greenLightMat)); // 1/4 mile finish

  // Distance marker pylons every 50m (InstancedMesh)
  const markerGeo = trackGeo(new THREE.BoxGeometry(0.35, 1.8, 0.35));
  const markerInst = new THREE.InstancedMesh(markerGeo, amberLightMat, 32);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 16; i++) {
    const z = 50 * (i + 1);
    dummy.position.set(-11.4, 0.9, z);
    dummy.updateMatrix();
    markerInst.setMatrixAt(i * 2, dummy.matrix);
    dummy.position.set(11.4, 0.9, z);
    dummy.updateMatrix();
    markerInst.setMatrixAt(i * 2 + 1, dummy.matrix);
  }
  markerInst.instanceMatrix.needsUpdate = true;
  markerInst.computeBoundingSphere();
  dragGroup.add(markerInst);

  // =========================================================================
  // 3. TRACK B: APEX CIRCUIT (1,800m Closed Grand Prix Loop)
  // =========================================================================
  const circuitGroup = new THREE.Group();
  group.add(circuitGroup);

  const circuitWaypoints = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, 260),
    new THREE.Vector3(95, 0, 410),
    new THREE.Vector3(280, 0, 435),
    new THREE.Vector3(410, 0, 320),
    new THREE.Vector3(365, 0, 145),
    new THREE.Vector3(215, 0, 95),
    new THREE.Vector3(250, 0, -90),
    new THREE.Vector3(175, 0, -245),
    new THREE.Vector3(28, 0, -210),
  ];
  const circuitCurve = new THREE.CatmullRomCurve3(circuitWaypoints, true, 'catmullrom', 0.45);
  const circuitLengthM = circuitCurve.getLength();

  // Build smooth road ribbon mesh + red/white curbs along circuit
  const segCount = 260;
  const roadHalfW = 8.2;
  const curbW = 1.1;
  const roadVerts: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];
  const curbVerts: number[] = [];
  const curbColors: number[] = [];
  const curbIndices: number[] = [];

  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i <= segCount; i++) {
    const u = i / segCount;
    const pt = circuitCurve.getPointAt(u % 1);
    const tan = circuitCurve.getTangentAt(u % 1).normalize();
    const right = new THREE.Vector3().crossVectors(up, tan).normalize();

    const leftEdge = pt.clone().addScaledVector(right, -roadHalfW);
    const rightEdge = pt.clone().addScaledVector(right, roadHalfW);
    roadVerts.push(leftEdge.x, 0.02, leftEdge.z, rightEdge.x, 0.02, rightEdge.z);
    roadUvs.push(0, u * 110, 1, u * 110);

    // Outer curbs
    const cL0 = pt.clone().addScaledVector(right, -(roadHalfW + curbW));
    const cL1 = leftEdge;
    const cR0 = rightEdge;
    const cR1 = pt.clone().addScaledVector(right, roadHalfW + curbW);
    curbVerts.push(
      cL0.x, 0.04, cL0.z,
      cL1.x, 0.04, cL1.z,
      cR0.x, 0.04, cR0.z,
      cR1.x, 0.04, cR1.z,
    );
    const isRed = i % 2 === 0;
    const cr = isRed ? 0.85 : 0.92;
    const cg = isRed ? 0.16 : 0.93;
    const cb = isRed ? 0.16 : 0.94;
    for (let k = 0; k < 4; k++) curbColors.push(cr, cg, cb);

    if (i < segCount) {
      const base = i * 2;
      roadIndices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      const cbIdx = i * 4;
      curbIndices.push(
        cbIdx, cbIdx + 1, cbIdx + 4, cbIdx + 1, cbIdx + 5, cbIdx + 4,
        cbIdx + 2, cbIdx + 3, cbIdx + 6, cbIdx + 3, cbIdx + 7, cbIdx + 6,
      );
    }
  }

  const circuitRoadGeo = trackGeo(new THREE.BufferGeometry());
  circuitRoadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadVerts, 3));
  circuitRoadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  circuitRoadGeo.setIndex(roadIndices);
  circuitRoadGeo.computeVertexNormals();

  const circuitRoadMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.asphaltMap,
      roughness: 0.8,
      metalness: 0.08,
    }),
  );
  const circuitRoadMesh = new THREE.Mesh(circuitRoadGeo, circuitRoadMat);
  circuitRoadMesh.receiveShadow = true;
  circuitGroup.add(circuitRoadMesh);

  const curbGeo = trackGeo(new THREE.BufferGeometry());
  curbGeo.setAttribute('position', new THREE.Float32BufferAttribute(curbVerts, 3));
  curbGeo.setAttribute('color', new THREE.Float32BufferAttribute(curbColors, 3));
  curbGeo.setIndex(curbIndices);
  curbGeo.computeVertexNormals();
  circuitGroup.add(
    new THREE.Mesh(
      curbGeo,
      trackMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })),
    ),
  );

  // Expansive meadow terrain around Apex Circuit
  const grassGround = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2400, 2400)).rotateX(-Math.PI / 2),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x1d2b22, roughness: 0.95, metalness: 0.0 })),
  );
  grassGround.position.set(180, -0.05, 100);
  circuitGroup.add(grassGround);

  // Start / Finish Bridge Gantry
  circuitGroup.add(makeArch(0, amberLightMat));

  // Instanced Pine Groves lining outer circuit perimeter
  const treeCount = 110;
  const treeTrunkGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.45, 2.8, 7));
  const treeCrownGeo = trackGeo(new THREE.ConeGeometry(2.6, 8.2, 8));
  const treeTrunks = new THREE.InstancedMesh(
    treeTrunkGeo,
    trackMat(new THREE.MeshStandardMaterial({ color: 0x3b2d22, roughness: 0.9 })),
    treeCount,
  );
  const treeCrowns = new THREE.InstancedMesh(
    treeCrownGeo,
    trackMat(new THREE.MeshStandardMaterial({ color: 0x203b2a, roughness: 0.85 })),
    treeCount,
  );
  const tintColor = new THREE.Color();
  for (let i = 0; i < treeCount; i++) {
    const u = (i / treeCount) % 1;
    const pt = circuitCurve.getPointAt(u);
    const tan = circuitCurve.getTangentAt(u).normalize();
    const right = new THREE.Vector3().crossVectors(up, tan).normalize();
    const side = i % 2 === 0 ? 1 : -1;
    const offset = 22 + ((i * 19) % 34);
    const pos = pt.clone().addScaledVector(right, side * offset);
    const sc = 0.85 + ((i * 13) % 30) / 100;

    dummy.position.set(pos.x, 1.4 * sc, pos.z);
    dummy.rotation.set(0, i * 0.7, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    treeTrunks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(pos.x, (2.8 + 4.1) * sc, pos.z);
    dummy.updateMatrix();
    treeCrowns.setMatrixAt(i, dummy.matrix);
    tintColor.setHSL(0.38 + ((i % 7) - 3) * 0.01, 0.3, 0.16 + (i % 5) * 0.015);
    treeCrowns.setColorAt(i, tintColor);
  }
  treeTrunks.instanceMatrix.needsUpdate = true;
  treeCrowns.instanceMatrix.needsUpdate = true;
  if (treeCrowns.instanceColor) treeCrowns.instanceColor.needsUpdate = true;
  treeTrunks.computeBoundingSphere();
  treeCrowns.computeBoundingSphere();
  circuitGroup.add(treeTrunks, treeCrowns);

  // =========================================================================
  // 4. TRACK C: SALT FLATS VMAX RUNWAY (Endless scrolling markers)
  // =========================================================================
  const saltGroup = new THREE.Group();
  group.add(saltGroup);

  const saltFloor = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2400, 2400)).rotateX(-Math.PI / 2),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.62, metalness: 0.08 })),
  );
  saltFloor.position.y = -0.02;
  saltGroup.add(saltFloor);

  const saltLine = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.45, 2200)).rotateX(-Math.PI / 2),
    trackMat(new THREE.MeshBasicMaterial({ color: 0x0f172a })),
  );
  saltLine.position.y = 0.02;
  saltGroup.add(saltLine);

  const saltPylons = new THREE.Group();
  for (let i = -8; i <= 18; i++) {
    for (const sx of [-11, 11]) {
      const cone = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.55, 1.8, 8)), amberLightMat);
      cone.position.set(sx, 0.9, i * 80);
      saltPylons.add(cone);
    }
  }
  saltGroup.add(saltPylons);

  // Helpers for pre-allocated math
  const _p0 = new THREE.Vector3();
  const _p1 = new THREE.Vector3();
  const _t0 = new THREE.Vector3();
  const _t1 = new THREE.Vector3();
  const _right = new THREE.Vector3();

  const sampleCircuitCurvature = (distM: number): number => {
    const u0 = (((distM % circuitLengthM) + circuitLengthM) % circuitLengthM) / circuitLengthM;
    const u1 = ((((distM + 10) % circuitLengthM) + circuitLengthM) % circuitLengthM) / circuitLengthM;
    circuitCurve.getTangentAt(u0, _t0);
    circuitCurve.getTangentAt(u1, _t1);
    const crossY = _t0.x * _t1.z - _t0.z * _t1.x;
    const angle = Math.asin(THREE.MathUtils.clamp(crossY, -1, 1));
    return angle / 10; // rad per meter = curvature 1/R
  };

  const setActiveTrack = (trackId: TrackId) => {
    dragGroup.visible = trackId === 'drag_strip';
    circuitGroup.visible = trackId === 'apex_circuit';
    saltGroup.visible = trackId === 'salt_flats';
  };
  setActiveTrack('drag_strip');

  return {
    group,
    carGroup,
    circuitLengthM,
    setActiveTrack,
    setCarColor: (finish: BlockFinish) => {
      carPaintMat.color.setHex(getCarPaintHex(finish));
    },
    sampleCircuitCurvature,
    updateCar: (
      trackId: TrackId,
      distanceM: number,
      lateralOffset: number,
      speedMs: number,
      _rpm: number,
      backfireIntensity: number,
      dt: number,
      outCarPos: THREE.Vector3,
      outCarForward: THREE.Vector3,
    ) => {
      if (trackId === 'apex_circuit') {
        const u = (((distanceM % circuitLengthM) + circuitLengthM) % circuitLengthM) / circuitLengthM;
        circuitCurve.getPointAt(u, _p0);
        circuitCurve.getTangentAt(u, _t0).normalize();
        _right.crossVectors(up, _t0).normalize();
        outCarPos.copy(_p0).addScaledVector(_right, lateralOffset);
        outCarForward.copy(_t0);
        carGroup.position.copy(outCarPos);
        const yaw = Math.atan2(_t0.x, _t0.z);
        carGroup.rotation.set(0, yaw, 0);
      } else if (trackId === 'salt_flats') {
        const z = distanceM;
        outCarPos.set(lateralOffset, 0, z);
        outCarForward.set(0, 0, 1);
        carGroup.position.copy(outCarPos);
        carGroup.rotation.set(0, 0, 0);
        // Keep endless salt plane & pylons centered around car
        saltFloor.position.z = z;
        saltLine.position.z = z;
        saltPylons.position.z = Math.floor(z / 80) * 80;
      } else {
        // Drag strip
        const z = Math.min(780, distanceM);
        outCarPos.set(lateralOffset, 0, z);
        outCarForward.set(0, 0, 1);
        carGroup.position.copy(outCarPos);
        carGroup.rotation.set(0, 0, 0);
      }

      // Spin wheels accurately from speedMs & wheel radius 0.36m
      const wheelRotDelta = (speedMs / 0.36) * dt;
      for (let i = 0; i < wheels.length; i++) {
        wheels[i].rotation.x += wheelRotDelta;
      }

      // Exhaust backfire flames
      if (backfireIntensity > 0.05) {
        flameMat.opacity = Math.min(0.95, backfireIntensity);
        const flicker = 0.7 + Math.random() * 0.65;
        for (let i = 0; i < backfireCones.length; i++) {
          backfireCones[i].visible = true;
          backfireCones[i].scale.set(1, backfireIntensity * flicker, 1);
        }
      } else {
        flameMat.opacity = 0;
        for (let i = 0; i < backfireCones.length; i++) {
          backfireCones[i].visible = false;
        }
      }

      // Keep _p1 unused warning clean
      _p1.copy(outCarPos);
    },
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
