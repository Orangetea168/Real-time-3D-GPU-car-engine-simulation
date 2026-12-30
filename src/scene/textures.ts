import * as THREE from 'three';

export interface ProceduralTextureSet {
  brushedMetalMap: THREE.CanvasTexture;
  castMetalBumpMap: THREE.CanvasTexture;
  carbonMap: THREE.CanvasTexture;
  dynoFloorMap: THREE.CanvasTexture;
  jdmFloorMap: THREE.CanvasTexture;
  hazardStripeMap: THREE.CanvasTexture;
  controlWindowMap: THREE.CanvasTexture;
  asphaltMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  // 1. Brushed machined aluminum texture
  const metalCanvas = document.createElement('canvas');
  metalCanvas.width = 512;
  metalCanvas.height = 512;
  const mCtx = metalCanvas.getContext('2d')!;
  mCtx.fillStyle = '#c8ced6';
  mCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y++) {
    const shade = 185 + Math.floor((Math.random() - 0.5) * 34);
    mCtx.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
    mCtx.fillRect(0, y, 512, 1);
  }
  for (let i = 0; i < 650; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const len = 30 + Math.random() * 140;
    const alpha = 0.05 + Math.random() * 0.1;
    mCtx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(40,48,58,${alpha})`;
    mCtx.fillRect(x, y, len, 1);
  }
  const brushedMetalMap = new THREE.CanvasTexture(metalCanvas);
  brushedMetalMap.colorSpace = THREE.SRGBColorSpace;
  brushedMetalMap.wrapS = THREE.RepeatWrapping;
  brushedMetalMap.wrapT = THREE.RepeatWrapping;
  brushedMetalMap.repeat.set(2, 2);
  brushedMetalMap.anisotropy = aniso;

  // 1b. Sand-cast OEM aluminum & cast-iron micro-grain bump texture
  const castCanvas = document.createElement('canvas');
  castCanvas.width = 256;
  castCanvas.height = 256;
  const castCtx = castCanvas.getContext('2d')!;
  castCtx.fillStyle = '#808080';
  castCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 14000; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 1 + Math.random() * 1.6;
    const v = 90 + Math.floor(Math.random() * 76);
    castCtx.fillStyle = `rgb(${v},${v},${v})`;
    castCtx.fillRect(x, y, r, r);
  }
  const castMetalBumpMap = new THREE.CanvasTexture(castCanvas);
  castMetalBumpMap.wrapS = THREE.RepeatWrapping;
  castMetalBumpMap.wrapT = THREE.RepeatWrapping;
  castMetalBumpMap.repeat.set(4, 4);
  castMetalBumpMap.anisotropy = aniso;

  // 2. 2x2 Twill Carbon Fiber texture
  const carbonCanvas = document.createElement('canvas');
  carbonCanvas.width = 256;
  carbonCanvas.height = 256;
  const cCtx = carbonCanvas.getContext('2d')!;
  cCtx.fillStyle = '#15181f';
  cCtx.fillRect(0, 0, 256, 256);
  const cell = 16;
  for (let y = 0; y < 256; y += cell) {
    for (let x = 0; x < 256; x += cell) {
      const diag = ((x / cell + y / cell) % 2) === 0;
      const grad = cCtx.createLinearGradient(x, y, x + cell, y + cell);
      if (diag) {
        grad.addColorStop(0, '#1e222b');
        grad.addColorStop(0.5, '#343b49');
        grad.addColorStop(1, '#14171d');
      } else {
        grad.addColorStop(0, '#12151a');
        grad.addColorStop(0.5, '#252b36');
        grad.addColorStop(1, '#1a1e26');
      }
      cCtx.fillStyle = grad;
      cCtx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
    }
  }
  const carbonMap = new THREE.CanvasTexture(carbonCanvas);
  carbonMap.colorSpace = THREE.SRGBColorSpace;
  carbonMap.wrapS = THREE.RepeatWrapping;
  carbonMap.wrapT = THREE.RepeatWrapping;
  carbonMap.repeat.set(5, 5);
  carbonMap.anisotropy = aniso;

  // 3. Industrial Dyno Cell Concrete & Grid Floor
  const floorCanvas = document.createElement('canvas');
  floorCanvas.width = 512;
  floorCanvas.height = 512;
  const fCtx = floorCanvas.getContext('2d')!;
  fCtx.fillStyle = '#1c212b';
  fCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4800; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const s = 1 + Math.random() * 2;
    const v = 26 + Math.floor(Math.random() * 22);
    fCtx.fillStyle = `rgb(${v},${v + 3},${v + 7})`;
    fCtx.fillRect(x, y, s, s);
  }
  fCtx.strokeStyle = 'rgba(255, 255, 255, 0.065)';
  fCtx.lineWidth = 2;
  for (let p = 0; p <= 512; p += 128) {
    fCtx.beginPath();
    fCtx.moveTo(p, 0);
    fCtx.lineTo(p, 512);
    fCtx.stroke();
    fCtx.beginPath();
    fCtx.moveTo(0, p);
    fCtx.lineTo(512, p);
    fCtx.stroke();
  }
  const dynoFloorMap = new THREE.CanvasTexture(floorCanvas);
  dynoFloorMap.colorSpace = THREE.SRGBColorSpace;
  dynoFloorMap.wrapS = THREE.RepeatWrapping;
  dynoFloorMap.wrapT = THREE.RepeatWrapping;
  dynoFloorMap.repeat.set(8, 8);
  dynoFloorMap.anisotropy = aniso;

  // 3b. JDM Tokyo Tuning Bay Satin Dark Epoxy Floor Tiles
  const jdmFloorCanvas = document.createElement('canvas');
  jdmFloorCanvas.width = 512;
  jdmFloorCanvas.height = 512;
  const jCtx = jdmFloorCanvas.getContext('2d')!;
  jCtx.fillStyle = '#14171f';
  jCtx.fillRect(0, 0, 512, 512);
  for (let ty = 0; ty < 4; ty++) {
    for (let tx = 0; tx < 4; tx++) {
      const alt = (tx + ty) % 2 === 0;
      jCtx.fillStyle = alt ? '#171b24' : '#12151d';
      jCtx.fillRect(tx * 128 + 2, ty * 128 + 2, 124, 124);
    }
  }
  for (let i = 0; i < 3200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 30 + Math.floor(Math.random() * 24);
    jCtx.fillStyle = `rgba(${v},${v + 4},${v + 12},0.35)`;
    jCtx.fillRect(x, y, 2, 2);
  }
  jCtx.strokeStyle = 'rgba(248, 113, 113, 0.08)';
  jCtx.lineWidth = 2;
  jCtx.strokeRect(1, 1, 510, 510);
  const jdmFloorMap = new THREE.CanvasTexture(jdmFloorCanvas);
  jdmFloorMap.colorSpace = THREE.SRGBColorSpace;
  jdmFloorMap.wrapS = THREE.RepeatWrapping;
  jdmFloorMap.wrapT = THREE.RepeatWrapping;
  jdmFloorMap.repeat.set(9, 9);
  jdmFloorMap.anisotropy = aniso;

  // 3c. Industrial Safety Hazard Chevron Stripe (Dyno Bedplate Floor Perimeter)
  const hazardCanvas = document.createElement('canvas');
  hazardCanvas.width = 256;
  hazardCanvas.height = 64;
  const hCtx = hazardCanvas.getContext('2d')!;
  hCtx.fillStyle = '#181b20';
  hCtx.fillRect(0, 0, 256, 64);
  hCtx.fillStyle = '#d97706';
  for (let x = -64; x < 320; x += 48) {
    hCtx.beginPath();
    hCtx.moveTo(x, 64);
    hCtx.lineTo(x + 24, 64);
    hCtx.lineTo(x + 56, 0);
    hCtx.lineTo(x + 32, 0);
    hCtx.closePath();
    hCtx.fill();
  }
  const hazardStripeMap = new THREE.CanvasTexture(hazardCanvas);
  hazardStripeMap.colorSpace = THREE.SRGBColorSpace;
  hazardStripeMap.wrapS = THREE.RepeatWrapping;
  hazardStripeMap.wrapT = THREE.RepeatWrapping;
  hazardStripeMap.repeat.set(6, 1);
  hazardStripeMap.anisotropy = aniso;

  // 3d. Illuminated Test-Cell Control Room Observation Glass Window
  const winCanvas = document.createElement('canvas');
  winCanvas.width = 512;
  winCanvas.height = 256;
  const wCtx = winCanvas.getContext('2d')!;
  const bgGrad = wCtx.createLinearGradient(0, 0, 0, 256);
  bgGrad.addColorStop(0, '#0c1624');
  bgGrad.addColorStop(0.65, '#132236');
  bgGrad.addColorStop(1, '#0b121c');
  wCtx.fillStyle = bgGrad;
  wCtx.fillRect(0, 0, 512, 256);

  // Subtle recessed control desk silhouette
  wCtx.fillStyle = '#0a1019';
  wCtx.fillRect(0, 178, 512, 78);

  // Twin glowing dyno telemetry monitors inside the control booth
  const drawMonitor = (mx: number, my: number, mw: number, mh: number, accent: string) => {
    wCtx.fillStyle = '#070b12';
    wCtx.fillRect(mx - 3, my - 3, mw + 6, mh + 6);
    wCtx.fillStyle = '#0f1d30';
    wCtx.fillRect(mx, my, mw, mh);
    wCtx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    wCtx.lineWidth = 1;
    for (let gy = my + 12; gy < my + mh; gy += 12) {
      wCtx.beginPath();
      wCtx.moveTo(mx + 4, gy);
      wCtx.lineTo(mx + mw - 4, gy);
      wCtx.stroke();
    }
    // Simulated dyno power/torque curve trace
    wCtx.strokeStyle = accent;
    wCtx.lineWidth = 2.2;
    wCtx.beginPath();
    wCtx.moveTo(mx + 8, my + mh - 10);
    wCtx.bezierCurveTo(
      mx + mw * 0.35,
      my + mh * 0.45,
      mx + mw * 0.65,
      my + 10,
      mx + mw - 8,
      my + 18,
    );
    wCtx.stroke();
    // Secondary cyan trace
    wCtx.strokeStyle = '#38bdf8';
    wCtx.lineWidth = 1.6;
    wCtx.beginPath();
    wCtx.moveTo(mx + 8, my + mh - 18);
    wCtx.bezierCurveTo(
      mx + mw * 0.38,
      my + 18,
      mx + mw * 0.68,
      my + 26,
      mx + mw - 8,
      my + mh - 24,
    );
    wCtx.stroke();
  };
  drawMonitor(72, 102, 118, 66, '#f59e0b');
  drawMonitor(210, 96, 128, 72, '#22d3ee');
  drawMonitor(358, 108, 92, 60, '#f43f5e');

  // Subtle diagonal acoustic glass reflection streak
  const glossGrad = wCtx.createLinearGradient(0, 0, 512, 256);
  glossGrad.addColorStop(0, 'rgba(226, 232, 240, 0.08)');
  glossGrad.addColorStop(0.35, 'rgba(226, 232, 240, 0.02)');
  glossGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.09)');
  glossGrad.addColorStop(0.62, 'rgba(226, 232, 240, 0.01)');
  glossGrad.addColorStop(1, 'rgba(15, 23, 42, 0.12)');
  wCtx.fillStyle = glossGrad;
  wCtx.fillRect(0, 0, 512, 256);

  // Clean structural window vertical mullions
  wCtx.fillStyle = '#1e2530';
  wCtx.fillRect(168, 0, 6, 256);
  wCtx.fillRect(340, 0, 6, 256);

  const controlWindowMap = new THREE.CanvasTexture(winCanvas);
  controlWindowMap.colorSpace = THREE.SRGBColorSpace;
  controlWindowMap.anisotropy = aniso;

  // 4. Track Asphalt Texture
  const roadCanvas = document.createElement('canvas');
  roadCanvas.width = 512;
  roadCanvas.height = 512;
  const rCtx = roadCanvas.getContext('2d')!;
  rCtx.fillStyle = '#24272d';
  rCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 28 + Math.floor(Math.random() * 28);
    rCtx.fillStyle = `rgb(${v},${v},${v + 2})`;
    rCtx.fillRect(x, y, 2, 2);
  }
  rCtx.fillStyle = 'rgba(12, 14, 18, 0.35)';
  rCtx.fillRect(118, 0, 56, 512);
  rCtx.fillRect(338, 0, 56, 512);
  rCtx.fillStyle = 'rgba(241, 245, 249, 0.78)';
  rCtx.fillRect(18, 0, 10, 512);
  rCtx.fillRect(484, 0, 10, 512);
  rCtx.fillStyle = 'rgba(245, 158, 11, 0.65)';
  for (let y = 16; y < 512; y += 96) {
    rCtx.fillRect(252, y, 8, 48);
  }
  const asphaltMap = new THREE.CanvasTexture(roadCanvas);
  asphaltMap.colorSpace = THREE.SRGBColorSpace;
  asphaltMap.wrapS = THREE.RepeatWrapping;
  asphaltMap.wrapT = THREE.RepeatWrapping;
  asphaltMap.anisotropy = aniso;

  // 5. Soft Radial Contact Shadow Texture
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 256;
  shadowCanvas.height = 256;
  const sCtx = shadowCanvas.getContext('2d')!;
  const rad = sCtx.createRadialGradient(128, 128, 16, 128, 128, 124);
  rad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  rad.addColorStop(0.55, 'rgba(0, 0, 0, 0.36)');
  rad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  sCtx.fillStyle = rad;
  sCtx.fillRect(0, 0, 256, 256);
  const contactShadowMap = new THREE.CanvasTexture(shadowCanvas);

  return {
    brushedMetalMap,
    castMetalBumpMap,
    carbonMap,
    dynoFloorMap,
    jdmFloorMap,
    hazardStripeMap,
    controlWindowMap,
    asphaltMap,
    contactShadowMap,
    dispose: () => {
      brushedMetalMap.dispose();
      castMetalBumpMap.dispose();
      carbonMap.dispose();
      dynoFloorMap.dispose();
      jdmFloorMap.dispose();
      hazardStripeMap.dispose();
      controlWindowMap.dispose();
      asphaltMap.dispose();
      contactShadowMap.dispose();
    },
  };
}
