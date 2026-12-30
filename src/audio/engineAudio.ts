import { EngineConfig } from '../types/engine';

export interface EngineAcousticProfile {
  label: string;
  firingOrder: string;
  // Exact 0..720 deg crank angles when each cylinder fires (EVO blowdown pulse)
  firingAnglesDeg: number[];
  // Exhaust bank assignment per cylinder (0 = left/primary manifold, 1 = right/secondary manifold)
  bankAssign: number[];
  // Acoustic waveguide pipe delay lengths in milliseconds (L / R collector lengths)
  pipeDelayLMs: number;
  pipeDelayRMs: number;
  // Waveguide reflection feedback (0.20 cast iron damped -> 0.56 titanium equal-length ring)
  pipeReflection: number;
  // Individual cylinder combustion pulse width in milliseconds
  pulseWidthMs: number;
  // Crank-synchronous engine-order harmonic weights: [0.5x, 1x, 1.5x, 2x, 3x, 4x, 6x, 8x]
  orderWeights: [number, number, number, number, number, number, number, number];
  // Exhaust formant bandpass centers (Hz)
  formantLowHz: number;
  formantMidHz: number;
  formantHighHz: number;
  formantQ: number;
  // High-cam VTEC / variable lift acoustic crossover RPM
  vtecRpm: number | null;
  // Cycle-to-cycle combustion turbulence jitter (cam overlap / idle chop)
  turbulence: number;
  // Displacement low-end chest mass multiplier
  displacementBass: number;
  // Mechanical valvetrain / ITB / gear whir presence
  mechWhir: number;
  // Aggressive JDM rally / turbo overrun & wastegate screamer character
  aggressiveOverrun: boolean;
}

export function getEngineAcousticProfile(config: EngineConfig): EngineAcousticProfile {
  const code = config.engineCode ?? '';
  const isFlatPlaneV8 =
    config.layout === 'V8' &&
    (code === 'F136 F' || (config.internals === 'Titanium' && config.aspiration === 'NA'));

  const exhaustPipeFactor =
    config.exhaust === 'TitaniumEqual'
      ? 0.85
      : config.exhaust === 'Tubular421'
        ? 0.96
        : 1.14;

  const exhaustReflection =
    config.exhaust === 'TitaniumEqual'
      ? 0.52
      : config.exhaust === 'Tubular421'
        ? 0.42
        : 0.24;

  const exhaustBright =
    config.exhaust === 'TitaniumEqual'
      ? 1.2
      : config.exhaust === 'Tubular421'
        ? 1.06
        : 0.84;

  const camChop =
    config.camProfile === 'Race' ? 1.42 : config.camProfile === 'Sport' ? 1.12 : 0.82;

  const dispRatio = Math.max(
    0.7,
    Math.min(1.65, (config.boreMm * config.boreMm * config.strokeMm) / 720000),
  );

  // 1. Ferrari F136 F — 180° Flat-Plane Naturally Aspirated V8 (9,000 RPM screamer)
  if (isFlatPlaneV8) {
    return {
      label: 'Flat-Plane 180° V8',
      firingOrder: '1-5-3-7-4-8-2-6',
      firingAnglesDeg: [0, 90, 180, 270, 360, 450, 540, 630],
      bankAssign: [0, 1, 0, 1, 0, 1, 0, 1],
      pipeDelayLMs: 2.35 * exhaustPipeFactor,
      pipeDelayRMs: 2.39 * exhaustPipeFactor,
      pipeReflection: Math.min(0.58, exhaustReflection + 0.06),
      pulseWidthMs: 2.25,
      // Strong 4th & 8th order F1 harmonic scream with crisp 2nd body
      orderWeights: [0.05, 0.14, 0.06, 0.42, 0.12, 0.88, 0.22, 0.58],
      formantLowHz: 185 * exhaustBright,
      formantMidHz: 710 * exhaustBright,
      formantHighHz: 1780 * exhaustBright,
      formantQ: 2.4,
      vtecRpm: null,
      turbulence: 0.13 * camChop,
      displacementBass: 0.86,
      mechWhir: 0.24,
      aggressiveOverrun: true,
    };
  }

  // 2. Cross-Plane 90° V8 (LT4 SC, Coyote Gen 3, AMG M177 Biturbo)
  if (config.layout === 'V8') {
    const isAmg = code === 'M177 DE40';
    const isCoyote = code === 'Coyote Gen 3';
    return {
      label:
        config.aspiration === 'Supercharger'
          ? 'Cross-Plane 90° V8 SC'
          : isAmg
            ? 'Hot-V Biturbo V8'
            : 'Cross-Plane 90° V8',
      firingOrder: isCoyote ? '1-5-4-8-6-3-7-2' : '1-8-7-2-6-5-4-3',
      firingAnglesDeg: [0, 90, 180, 270, 360, 450, 540, 630],
      // Authentic uneven left/right bank firing intervals (180-90-180-270) = classic V8 chop!
      bankAssign: [0, 1, 0, 0, 1, 0, 1, 1],
      pipeDelayLMs: (isAmg ? 3.55 : 4.25) * exhaustPipeFactor,
      pipeDelayRMs: (isAmg ? 4.05 : 4.95) * exhaustPipeFactor,
      pipeReflection: exhaustReflection,
      pulseWidthMs: isCoyote ? 2.95 : 3.55,
      // Heavy 1.5x, 2x, 3x, 4x cross-plane V8 rumble orders
      orderWeights: [0.22, 0.36, 0.44, 0.72, 0.34, 0.78, 0.22, 0.18],
      formantLowHz: (isAmg ? 92 : 76) * exhaustBright,
      formantMidHz: (isAmg ? 315 : 255) * exhaustBright,
      formantHighHz: (isCoyote ? 980 : 810) * exhaustBright,
      formantQ: 1.85,
      vtecRpm: null,
      turbulence: (isAmg ? 0.25 : 0.32) * camChop,
      displacementBass: 1.38 * dispRatio,
      mechWhir: config.aspiration === 'Supercharger' ? 0.26 : 0.14,
      aggressiveOverrun: isAmg || isCoyote,
    };
  }

  // 3. Inline-6 Legends (Toyota 2JZ-GTE, Nissan RB26DETT, BMW S58)
  if (config.layout === 'I6') {
    const isRb = code === 'RB26DETT';
    const is2Jz = code === '2JZ-GTE';
    return {
      label: isRb
        ? 'JDM ITB Twin-Turbo I6'
        : is2Jz
          ? 'JDM Sequential Turbo I6'
          : 'Balanced 120° Inline-6',
      firingOrder: '1-5-3-6-2-4',
      firingAnglesDeg: [0, 120, 240, 360, 480, 600],
      bankAssign: [0, 0, 0, 0, 0, 0],
      pipeDelayLMs: (isRb ? 2.75 : is2Jz ? 3.28 : 3.12) * exhaustPipeFactor,
      pipeDelayRMs: (isRb ? 2.75 : is2Jz ? 3.28 : 3.12) * exhaustPipeFactor,
      pipeReflection: Math.min(0.56, exhaustReflection + 0.06),
      pulseWidthMs: isRb ? 2.5 : 2.85,
      // Silky 3rd & 6th order inline-6 song with rich 1.5x sub-body
      orderWeights: [0.06, 0.16, 0.38, 0.18, 0.94, 0.16, 0.62, 0.14],
      formantLowHz: (isRb ? 148 : is2Jz ? 118 : 132) * exhaustBright,
      formantMidHz: (isRb ? 595 : is2Jz ? 470 : 515) * exhaustBright,
      formantHighHz: (isRb ? 1480 : is2Jz ? 1180 : 1280) * exhaustBright,
      formantQ: isRb ? 2.55 : 2.35,
      vtecRpm: null,
      turbulence: (is2Jz ? 0.14 : 0.1) * camChop,
      displacementBass: is2Jz ? 1.15 : 0.98,
      mechWhir: isRb ? 0.25 : 0.18,
      aggressiveOverrun: isRb || is2Jz,
    };
  }

  // 4. V6 Powerplants (Honda NSX-R C32B NA VTEC V6, Nissan GT-R VR38DETT Twin-Turbo V6)
  if (config.layout === 'V6') {
    const isNsx = code === 'C32B';
    return {
      label: isNsx ? 'JDM 90° VTEC NA V6' : '60° Twin-Turbo V6',
      firingOrder: isNsx ? '1-4-2-5-3-6' : '1-2-3-4-5-6',
      firingAnglesDeg: [0, 120, 240, 360, 480, 600],
      bankAssign: [0, 1, 0, 1, 0, 1],
      pipeDelayLMs: (isNsx ? 2.65 : 3.35) * exhaustPipeFactor,
      pipeDelayRMs: (isNsx ? 2.74 : 3.68) * exhaustPipeFactor,
      pipeReflection: isNsx ? Math.min(0.58, exhaustReflection + 0.06) : exhaustReflection,
      pulseWidthMs: isNsx ? 2.4 : 2.95,
      orderWeights: isNsx
        ? [0.06, 0.18, 0.3, 0.22, 0.88, 0.2, 0.68, 0.26]
        : [0.12, 0.22, 0.42, 0.26, 0.82, 0.2, 0.46, 0.12],
      formantLowHz: (isNsx ? 158 : 114) * exhaustBright,
      formantMidHz: (isNsx ? 610 : 445) * exhaustBright,
      formantHighHz: (isNsx ? 1620 : 1120) * exhaustBright,
      formantQ: isNsx ? 2.5 : 2.1,
      vtecRpm: isNsx ? 5800 : null,
      turbulence: (isNsx ? 0.12 : 0.17) * camChop,
      displacementBass: isNsx ? 0.94 : 1.12,
      mechWhir: isNsx ? 0.26 : 0.18,
      aggressiveOverrun: true,
    };
  }

  // 5. Subaru WRX STI EJ207 — Unequal-Length (UEL) Boxer Rumble!
  if (code === 'EJ207') {
    return {
      label: 'JDM Boxer UEL Turbo',
      firingOrder: '1-3-2-4 (UEL)',
      firingAnglesDeg: [0, 180, 360, 540],
      // Left bank (cyl 1 & 3) short runner vs Right bank (cyl 2 & 4) long crossover runner -> signature Subie rumble!
      bankAssign: [0, 1, 0, 1],
      pipeDelayLMs: 2.35 * exhaustPipeFactor,
      pipeDelayRMs: 5.45 * exhaustPipeFactor,
      pipeReflection: Math.max(0.32, exhaustReflection * 0.88),
      pulseWidthMs: 3.3,
      // Strong 0.5x, 1x, 1.5x, 2x uneven boxer pulse beat
      orderWeights: [0.32, 0.56, 0.48, 0.84, 0.28, 0.36, 0.16, 0.08],
      formantLowHz: 88 * exhaustBright,
      formantMidHz: 325 * exhaustBright,
      formantHighHz: 940 * exhaustBright,
      formantQ: 1.9,
      vtecRpm: null,
      turbulence: 0.28 * camChop,
      displacementBass: 1.24,
      mechWhir: 0.18,
      aggressiveOverrun: true,
    };
  }

  // 6. Honda S2000 AP1 F20C — 9,000 RPM Naturally Aspirated VTEC Screamer
  if (code === 'F20C') {
    return {
      label: 'JDM 9K VTEC NA I4',
      firingOrder: '1-3-4-2',
      firingAnglesDeg: [0, 180, 360, 540],
      bankAssign: [0, 0, 0, 0],
      pipeDelayLMs: 2.72 * exhaustPipeFactor,
      pipeDelayRMs: 2.72 * exhaustPipeFactor,
      pipeReflection: Math.min(0.56, exhaustReflection + 0.05),
      pulseWidthMs: 2.45,
      // Crisp 2nd, 4th, 6th orders that scream above 5,850 RPM VTEC engagement
      orderWeights: [0.06, 0.2, 0.1, 0.86, 0.14, 0.68, 0.42, 0.24],
      formantLowHz: 152 * exhaustBright,
      formantMidHz: 565 * exhaustBright,
      formantHighHz: 1540 * exhaustBright,
      formantQ: 2.4,
      vtecRpm: 5850,
      turbulence: 0.14 * camChop,
      displacementBass: 0.84,
      mechWhir: 0.28,
      aggressiveOverrun: true,
    };
  }

  // 7. Mitsubishi Lancer Evo IX 4G63T — High-Boost Rally Turbo I4
  if (code === '4G63T') {
    return {
      label: 'JDM Rally Turbo I4',
      firingOrder: '1-3-4-2',
      firingAnglesDeg: [0, 180, 360, 540],
      bankAssign: [0, 0, 0, 0],
      pipeDelayLMs: 3.35 * exhaustPipeFactor,
      pipeDelayRMs: 3.35 * exhaustPipeFactor,
      pipeReflection: exhaustReflection,
      pulseWidthMs: 3.05,
      orderWeights: [0.14, 0.34, 0.18, 0.88, 0.2, 0.52, 0.24, 0.12],
      formantLowHz: 112 * exhaustBright,
      formantMidHz: 425 * exhaustBright,
      formantHighHz: 1160 * exhaustBright,
      formantQ: 2.05,
      vtecRpm: null,
      turbulence: 0.24 * camChop,
      displacementBass: 1.08,
      mechWhir: 0.2,
      aggressiveOverrun: true,
    };
  }

  // 8. Honda K20C1 / Standard Inline-4
  return {
    label: code === 'K20C1' ? 'JDM VTEC Turbo I4' : 'Inline-4',
    firingOrder: '1-3-4-2',
    firingAnglesDeg: [0, 180, 360, 540],
    bankAssign: [0, 0, 0, 0],
    pipeDelayLMs: 3.38 * exhaustPipeFactor,
    pipeDelayRMs: 3.38 * exhaustPipeFactor,
    pipeReflection: exhaustReflection,
    pulseWidthMs: 2.95,
    orderWeights: [0.1, 0.26, 0.12, 0.86, 0.16, 0.56, 0.28, 0.14],
    formantLowHz: 126 * exhaustBright,
    formantMidHz: 465 * exhaustBright,
    formantHighHz: 1240 * exhaustBright,
    formantQ: 2.2,
    vtecRpm: code === 'K20C1' || config.camProfile === 'Race' ? 5400 : null,
    turbulence: 0.18 * camChop,
    displacementBass: 0.96,
    mechWhir: 0.18,
    aggressiveOverrun: code === 'K20C1',
  };
}

export function getEngineAcousticLabel(config: EngineConfig): string {
  return getEngineAcousticProfile(config).label;
}

/**
 * Self-contained AudioWorklet DSP source compiled from an in-memory Blob URL (zero 404 files).
 * Combines:
 * 1. Smooth raised-cosine + exponential exhaust-valve blowdown pressure pulses per cylinder
 * 2. Crank-synchronous multi-order harmonic synthesizer (0.5x..8x orders) weighted per OEM architecture
 * 3. Dual exhaust collector waveguides with asymmetric bank lengths (Cross-Plane V8 & Subaru UEL Boxer!)
 * 4. Cylinder-stroke-modulated intake induction suction pulse + mechanical valvetrain whir
 * 5. Authentic starter cranking compression chug, misfire dead cylinder, rod knock, & ignition rev-limiter cuts
 */
const ENGINE_WORKLET_CODE = `
class CombustionWaveguideProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.thetaDeg = 0;
    this.rpm = 900;
    this.smoothRpm = 900;
    this.throttle = 0;
    this.smoothThrottle = 0;
    this.running = 1;
    this.misfire = 0;
    this.revLimiter = 0;
    this.rodKnock = 0;
    this.vtecActive = 0;
    this.vtecBlend = 0;
    this.cylCount = 8;
    this.firingAngles = [0, 90, 180, 270, 360, 450, 540, 630];
    this.bankAssign = [0, 1, 0, 1, 0, 1, 0, 1];
    this.orderWeights = [0.05, 0.14, 0.06, 0.42, 0.12, 0.88, 0.22, 0.58];
    this.pulseWidthSec = 0.0024;
    this.pipeDelayLSamples = 120;
    this.pipeDelayRSamples = 124;
    this.pipeReflection = 0.42;
    this.turbulence = 0.16;
    this.dispBass = 1.0;
    this.mechWhir = 0.18;

    // Active cylinder blowdown pulse state (up to 8 cylinders)
    this.cylAge = new Float32Array(8).fill(1.0);
    this.cylAmp = new Float32Array(8).fill(0.0);
    this.cylWidth = new Float32Array(8).fill(0.0025);
    this.cylBank = new Uint8Array(8);

    // Dual Exhaust Collector Waveguide Delay Lines
    this.bufLen = 2048;
    this.delayL = new Float32Array(this.bufLen);
    this.delayR = new Float32Array(this.bufLen);
    this.writeIdx = 0;

    // Waveguide thermal damping & harmonic body smoothing
    this.lpL = 0;
    this.lpR = 0;
    this.intakeLp = 0;
    this.bodyLp = 0;
    this.dcPrevIn = 0;
    this.dcPrevOut = 0;

    // Pink turbulence noise generator state
    this.p0 = 0; this.p1 = 0; this.p2 = 0;
    this.starterPhase = 0;
    this.knockEnv = 0;
    this.knockPhase1 = 0;
    this.knockPhase2 = 0;
    this.revCutTimer = 0;
    this.revCutMuted = 0;

    this.port.onmessage = (e) => {
      const d = e.data;
      if (!d) return;
      if (d.type === 'profile') {
        this.cylCount = d.firingAngles.length;
        this.firingAngles = d.firingAngles;
        this.bankAssign = d.bankAssign;
        this.orderWeights = d.orderWeights || this.orderWeights;
        this.pulseWidthSec = Math.max(0.0014, d.pulseWidthMs / 1000);
        this.pipeDelayLSamples = Math.max(16, Math.min(this.bufLen - 4, Math.round((d.pipeDelayLMs / 1000) * sampleRate)));
        this.pipeDelayRSamples = Math.max(16, Math.min(this.bufLen - 4, Math.round((d.pipeDelayRMs / 1000) * sampleRate)));
        this.pipeReflection = d.pipeReflection;
        this.turbulence = d.turbulence;
        this.dispBass = d.dispBass;
        this.mechWhir = d.mechWhir ?? 0.18;
      } else if (d.type === 'state') {
        this.rpm = d.rpm;
        this.throttle = d.throttle;
        this.running = d.running ? 1 : 0;
        this.misfire = d.misfire ? 1 : 0;
        this.revLimiter = d.revLimiter ? 1 : 0;
        this.rodKnock = d.rodKnock ? 1 : 0;
        this.vtecActive = d.vtecActive ? 1 : 0;
      }
    };
  }

  process(_inputs, outputs) {
    const out = outputs[0][0];
    if (!out) return true;

    const dt = 1 / sampleRate;
    const TWO_PI = 6.28318530718;
    const DEG_TO_RAD = 0.01745329252;
    const ow = this.orderWeights;

    for (let s = 0; s < out.length; s++) {
      // Smooth RPM & throttle sample-by-sample so rapid rev sweeps never zipper or step
      this.smoothRpm += (this.rpm - this.smoothRpm) * 0.004;
      this.smoothThrottle += (this.throttle - this.smoothThrottle) * 0.003;
      this.vtecBlend += (this.vtecActive - this.vtecBlend) * 0.0025;

      if (this.smoothRpm < 22) {
        out[s] = 0;
        continue;
      }

      const rpmNow = this.smoothRpm;
      const thrNow = this.smoothThrottle;
      const rpmNorm = Math.min(1, rpmNow / 9000);
      const degPerSample = (rpmNow / 60) * 360 * dt;
      const loadScale = 0.45 + thrNow * 0.72 + rpmNorm * 0.24;
      const dynPulseW = this.pulseWidthSec * (1.22 - rpmNorm * 0.44) * (1.0 - this.vtecBlend * 0.16);
      const dampAlpha = 0.14 + thrNow * 0.30 + rpmNorm * 0.24;

      const prevT = this.thetaDeg;
      let nextT = prevT + degPerSample;
      const wrapped = nextT >= 720;
      if (wrapped) nextT -= 720;
      this.thetaDeg = nextT;

      // Pink combustion gas flow turbulence noise
      const white = Math.random() * 2 - 1;
      this.p0 = 0.993 * this.p0 + white * 0.036;
      this.p1 = 0.962 * this.p1 + white * 0.068;
      this.p2 = 0.85 * this.p2 + white * 0.115;
      const gasNoise = (this.p0 + this.p1 + this.p2) * 0.72;

      // 1. Starter Motor Cranking Mode (Geared Pinion Whine + Individual Cylinder Compression Chugs)
      if (!this.running) {
        let compResistance = 0;
        for (let c = 0; c < this.cylCount; c++) {
          const relDeg = ((nextT - this.firingAngles[c]) + 720) % 720;
          const peak = Math.exp(-Math.pow((relDeg - 690) / 36, 2)) + Math.exp(-Math.pow((relDeg - 14) / 26, 2));
          compResistance += peak;
        }
        const chug = Math.min(1.5, compResistance);
        const starterHz = 175 + (rpmNow / 280) * 85 - chug * 32;
        this.starterPhase += (starterHz * TWO_PI) * dt;
        if (this.starterPhase > TWO_PI) this.starterPhase -= TWO_PI;
        const pinionWhine = Math.sin(this.starterPhase) * 0.58 + Math.sin(this.starterPhase * 2.0) * 0.32 + Math.sin(this.starterPhase * 3.0) * 0.12;
        const compThump = Math.sin(nextT * DEG_TO_RAD * (this.cylCount * 0.5)) * 0.28 * (0.45 + chug * 0.55);
        out[s] = Math.tanh((pinionWhine * (0.14 + chug * 0.11) + compThump + gasNoise * 0.04) * 1.45) * 0.58;
        continue;
      }

      // Motorsport hard-cut rev-limiter cadence (~14-18 Hz bounce)
      if (this.revLimiter) {
        this.revCutTimer += dt;
        if (this.revCutTimer > 0.056) {
          this.revCutTimer = 0;
          this.revCutMuted = this.revCutMuted ? 0 : 1;
        }
      } else {
        this.revCutMuted = 0;
      }

      // 2. Trigger Smooth Cylinder Blowdown Events at Exact OEM Firing Angles
      for (let c = 0; c < this.cylCount; c++) {
        const ang = this.firingAngles[c];
        const crossed = wrapped
          ? (ang >= prevT || ang < nextT)
          : (ang >= prevT && ang < nextT);

        if (crossed) {
          const isDead = this.misfire && c === 0;
          const sparkCut = this.revLimiter && (this.revCutMuted || Math.random() < 0.42);

          if (isDead) {
            this.cylAge[c] = 0;
            this.cylAmp[c] = 0.10 * loadScale;
            this.cylWidth[c] = dynPulseW * 1.6;
            this.cylBank[c] = this.bankAssign[c];
          } else if (sparkCut) {
            this.cylAge[c] = 0;
            // Unburned fuel afterfire bang in hot exhaust manifold
            this.cylAmp[c] = Math.random() < 0.38 ? 1.95 : 0.05;
            this.cylWidth[c] = dynPulseW * 0.78;
            this.cylBank[c] = this.bankAssign[c];
          } else {
            const jitter = 1.0 + (Math.random() - 0.5) * this.turbulence * 1.2;
            this.cylAge[c] = 0;
            this.cylAmp[c] = loadScale * jitter * (1.0 + this.vtecBlend * 0.24);
            this.cylWidth[c] = dynPulseW * (0.95 + Math.random() * 0.1);
            this.cylBank[c] = this.bankAssign[c];
          }

          if (this.rodKnock && (c === 1 || c === 4)) {
            this.knockEnv = 0.92;
          }
        }
      }

      // 3. Evaluate Smooth Raised-Cosine + Exponential Exhaust Valve Blowdown Pulses
      let bankL = 0;
      let bankR = 0;
      for (let c = 0; c < this.cylCount; c++) {
        const age = this.cylAge[c];
        const w = this.cylWidth[c];
        if (age < w * 8.5) {
          const u = age / w;
          // Smooth pressure opening (no harsh aliasing click) + damped scavenging trough
          const rise = u < 0.5 ? (0.5 - 0.5 * Math.cos(u * 2.0 * Math.PI)) : 1.0;
          const decay = Math.exp(-Math.max(0, u - 0.35) * 0.85);
          const scavenge = -0.26 * Math.exp(-Math.pow((u - 2.45) / 1.18, 2));
          const pulse = (rise * decay + scavenge) * this.cylAmp[c];
          if (this.cylBank[c] === 0) bankL += pulse;
          else bankR += pulse;
          this.cylAge[c] = age + dt;
        }
      }

      // 4. Crank-Synchronous Coherent Harmonic Engine-Order Bank (Authentic Warmth & Engine Note!)
      // thetaRad spans 0..4*PI over 720 deg (2 full crank revolutions)
      const crankRad = nextT * DEG_TO_RAD;
      const cutAtten = this.revCutMuted ? 0.18 : 1.0;
      const vtecHarmBoost = 1.0 + this.vtecBlend * 0.55;
      const orderSignal =
        (ow[0] * Math.sin(crankRad * 0.5) +
         ow[1] * Math.sin(crankRad * 1.0 + 0.3) +
         ow[2] * Math.sin(crankRad * 1.5 + 0.6) +
         ow[3] * Math.sin(crankRad * 2.0 + 0.2) +
         ow[4] * Math.sin(crankRad * 3.0 + 0.5) +
         ow[5] * Math.sin(crankRad * 4.0 + 0.1) * vtecHarmBoost +
         ow[6] * Math.sin(crankRad * 6.0 + 0.4) * (0.55 + rpmNorm * 0.75) * vtecHarmBoost +
         ow[7] * Math.sin(crankRad * 8.0 + 0.7) * (0.35 + rpmNorm * 0.95) * vtecHarmBoost) *
        (0.28 + thrNow * 0.38 + rpmNorm * 0.22) *
        cutAtten;

      // Feed coherent orders gently into both banks (respecting UEL / cross-plane bank split)
      const gasExcite = (Math.abs(bankL) + Math.abs(bankR)) * (0.11 + thrNow * 0.22);
      bankL += orderSignal * 0.42 + gasNoise * gasExcite;
      bankR += orderSignal * 0.42 + gasNoise * gasExcite * 0.94;

      // 5. Dual Exhaust Collector Waveguide Delay Lines (Manifold Length & UEL / Cross-Plane Phase)
      const rIdxL = (this.writeIdx - this.pipeDelayLSamples + this.bufLen) & (this.bufLen - 1);
      const rIdxR = (this.writeIdx - this.pipeDelayRSamples + this.bufLen) & (this.bufLen - 1);
      const reflL = this.delayL[rIdxL];
      const reflR = this.delayR[rIdxR];

      this.lpL += dampAlpha * (reflL - this.lpL);
      this.lpR += dampAlpha * (reflR - this.lpR);

      const waveL = bankL - this.lpL * this.pipeReflection;
      const waveR = bankR - this.lpR * this.pipeReflection;

      this.delayL[this.writeIdx] = Math.tanh(waveL * 1.02);
      this.delayR[this.writeIdx] = Math.tanh(waveR * 1.02);
      this.writeIdx = (this.writeIdx + 1) & (this.bufLen - 1);

      // 6. Cylinder-Synchronized Intake Induction Pulse + Mechanical Valvetrain Whir
      const intakeStrokePulse = 0.55 + 0.45 * Math.sin(crankRad * (this.cylCount * 0.5) + 1.1);
      this.intakeLp += (0.08 + thrNow * 0.28 + this.vtecBlend * 0.16) * (gasNoise - this.intakeLp);
      const intakeBark = this.intakeLp * intakeStrokePulse * (0.08 + thrNow * 0.42) * (1.0 + this.vtecBlend * 0.48);

      // Subtle mechanical cam/timing/chain/ITB harmonic sheen at high RPM
      const mechOrder = Math.sin(crankRad * (this.cylCount * 1.5)) * 0.55 + Math.sin(crankRad * (this.cylCount * 2.5)) * 0.45;
      const mechSignal = mechOrder * this.mechWhir * (0.05 + rpmNorm * 0.16);

      // Warm low-end exhaust cabin body (Helmholtz lowpass)
      const rawMix = (waveL + waveR) * 0.52 + orderSignal * 0.34;
      this.bodyLp += 0.032 * (rawMix - this.bodyLp);
      let combined = rawMix * 0.78 + this.bodyLp * (0.58 * this.dispBass) + intakeBark + mechSignal;

      // 7. Dual-Mode Metallic Rod-Bearing Knock Clatter
      if (this.knockEnv > 0.002) {
        this.knockPhase1 += 1540 * TWO_PI * dt;
        this.knockPhase2 += 2890 * TWO_PI * dt;
        if (this.knockPhase1 > TWO_PI) this.knockPhase1 -= TWO_PI;
        if (this.knockPhase2 > TWO_PI) this.knockPhase2 -= TWO_PI;
        combined += (Math.sin(this.knockPhase1) * 0.6 + Math.sin(this.knockPhase2) * 0.4) * this.knockEnv * 0.46;
        this.knockEnv *= Math.exp(-dt * 115);
      }

      // Warm asymmetric exhaust-gas wave steepening (analog warmth without harsh clipping)
      const drive = 1.25 + thrNow * 0.58 + this.vtecBlend * 0.22;
      const shaped = Math.tanh(combined * drive + 0.06 * combined * combined);

      // DC-blocking high-pass filter (~18 Hz)
      const dcOut = shaped - this.dcPrevIn + 0.9965 * this.dcPrevOut;
      this.dcPrevIn = shaped;
      this.dcPrevOut = dcOut;

      out[s] = dcOut;
    }
    return true;
  }
}
registerProcessor('combustion-waveguide-processor', CombustionWaveguideProcessor);
`;

/**
 * Genuine per-cylinder physical + harmonic engine-order Web Audio synthesizer.
 * Features:
 * - Sample-accurate 44.1/48 kHz AudioWorklet with OEM firing orders, smooth blowdown curves,
 *   crank-synchronous harmonic orders (0.5x..8x), and dual-bank waveguides (Cross-Plane V8 & Subaru UEL Boxer)
 * - Warm low-shelf exhaust body cabinet + 3-band dynamic exhaust muffler/tailpipe formant resonators
 * - Dynamic intake induction bark + VTEC cam-lobe crossover surge
 * - Turbo spool whistle + high-boost external wastegate screamer + multi-pulse BOV compressor flutter ("stututu")
 * - Twin-screw positive-displacement supercharger whine
 * - Aggressive JDM decel overrun burbles/pops & hard-cut rev-limiter bangs
 */
export class ProceduralEngineAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private workletReady = false;
  private workletLoading = false;

  // Brief fallback while worklet loads
  private fallbackOsc: OscillatorNode | null = null;
  private fallbackGain: GainNode | null = null;

  // Exhaust Tone Shaping: Low-Shelf Warmth + 3-Band Resonant Formants + Main Dynamic LP
  private exhaustInputGain: GainNode | null = null;
  private exhaustLowShelf: BiquadFilterNode | null = null;
  private exhaustMainLp: BiquadFilterNode | null = null;
  private formantLow: BiquadFilterNode | null = null;
  private formantMid: BiquadFilterNode | null = null;
  private formantHigh: BiquadFilterNode | null = null;

  // Intake Induction Air Roar, Wastegate Screamer, & Overrun/BOV Flutter Bus
  private intakeFilter: BiquadFilterNode | null = null;
  private intakeGain: GainNode | null = null;
  private crackleFilter: BiquadFilterNode | null = null;
  private crackleGain: GainNode | null = null;
  private wastegateFilter: BiquadFilterNode | null = null;
  private wastegateGain: GainNode | null = null;

  // Forced Induction: Turbo Spool + Supercharger Dual-Rotor Whine
  private oscWhine1: OscillatorNode | null = null;
  private oscWhine2: OscillatorNode | null = null;
  private whineFilter: BiquadFilterNode | null = null;
  private whineGain: GainNode | null = null;

  private enabled = false;
  private volume = 0.82;
  private lastProfileKey = '';
  private prevBoostPsi = 0;
  private prevThrottle = 0;
  private lastBackfireTrigger = 0;
  private lastBovTrigger = 0;
  private bovFlutterActiveUntil = 0;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0.1, Math.min(1.0, v));
  }

  public toggle(): boolean {
    if (this.enabled) {
      this.disable();
      return false;
    }
    this.enable();
    return true;
  }

  public enable(): void {
    if (this.enabled) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();

      // Mastering dynamics limiter so rev-limiter bangs & WOT swells stay rich & full-bodied
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -11;
      compressor.knee.value = 18;
      compressor.ratio.value = 4.0;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.095;
      compressor.connect(this.ctx.destination);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.0001;
      this.masterGain.connect(compressor);

      // Warm exhaust chest low-shelf (+6 dB @ 105 Hz) so laptop/desktop speakers feel real engine depth
      this.exhaustLowShelf = this.ctx.createBiquadFilter();
      this.exhaustLowShelf.type = 'lowshelf';
      this.exhaustLowShelf.frequency.value = 108;
      this.exhaustLowShelf.gain.value = 6.2;
      this.exhaustLowShelf.connect(this.masterGain);

      // Master dynamic exhaust lowpass
      this.exhaustMainLp = this.ctx.createBiquadFilter();
      this.exhaustMainLp.type = 'lowpass';
      this.exhaustMainLp.frequency.value = 1400;
      this.exhaustMainLp.Q.value = 0.78;
      this.exhaustMainLp.connect(this.exhaustLowShelf);

      // Input bus feeding 3 parallel exhaust cavity formants + strong direct body
      this.exhaustInputGain = this.ctx.createGain();
      this.exhaustInputGain.gain.value = 1.05;

      this.formantLow = this.ctx.createBiquadFilter();
      this.formantLow.type = 'bandpass';
      this.formantLow.frequency.value = 115;
      this.formantLow.Q.value = 1.45;
      const gLow = this.ctx.createGain();
      gLow.gain.value = 0.92;
      this.exhaustInputGain.connect(this.formantLow);
      this.formantLow.connect(gLow);
      gLow.connect(this.exhaustMainLp);

      this.formantMid = this.ctx.createBiquadFilter();
      this.formantMid.type = 'bandpass';
      this.formantMid.frequency.value = 480;
      this.formantMid.Q.value = 1.9;
      const gMid = this.ctx.createGain();
      gMid.gain.value = 0.68;
      this.exhaustInputGain.connect(this.formantMid);
      this.formantMid.connect(gMid);
      gMid.connect(this.exhaustMainLp);

      this.formantHigh = this.ctx.createBiquadFilter();
      this.formantHigh.type = 'bandpass';
      this.formantHigh.frequency.value = 1280;
      this.formantHigh.Q.value = 2.0;
      const gHigh = this.ctx.createGain();
      gHigh.gain.value = 0.36;
      this.exhaustInputGain.connect(this.formantHigh);
      this.formantHigh.connect(gHigh);
      gHigh.connect(this.exhaustMainLp);

      const directBody = this.ctx.createGain();
      directBody.gain.value = 0.72;
      this.exhaustInputGain.connect(directBody);
      directBody.connect(this.exhaustMainLp);

      // Temporary fallback oscillator until AudioWorklet finishes compiling (~15ms)
      this.fallbackGain = this.ctx.createGain();
      this.fallbackGain.gain.value = 0.0001;
      this.fallbackGain.connect(this.exhaustInputGain);
      this.fallbackOsc = this.ctx.createOscillator();
      this.fallbackOsc.type = 'sawtooth';
      this.fallbackOsc.frequency.value = 60;
      this.fallbackOsc.connect(this.fallbackGain);
      this.fallbackOsc.start();

      // Load native AudioWorklet physical + harmonic engine processor
      this.initWorklet(this.ctx);

      // Pink noise buffer for intake induction, wastegate screamer, BOV flutter, and exhaust overrun pops
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const out = noiseBuffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        out[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.14) * 1.45));
      }

      const intakeNoise = this.ctx.createBufferSource();
      intakeNoise.buffer = noiseBuffer;
      intakeNoise.loop = true;
      this.intakeFilter = this.ctx.createBiquadFilter();
      this.intakeFilter.type = 'bandpass';
      this.intakeFilter.frequency.value = 440;
      this.intakeFilter.Q.value = 1.15;
      this.intakeGain = this.ctx.createGain();
      this.intakeGain.gain.value = 0.0001;
      intakeNoise.connect(this.intakeFilter);
      this.intakeFilter.connect(this.intakeGain);
      this.intakeGain.connect(this.masterGain);
      intakeNoise.start();

      // External Turbo Wastegate Screamer / High-Boost Air Rush Channel
      const wgNoise = this.ctx.createBufferSource();
      wgNoise.buffer = noiseBuffer;
      wgNoise.loop = true;
      this.wastegateFilter = this.ctx.createBiquadFilter();
      this.wastegateFilter.type = 'bandpass';
      this.wastegateFilter.frequency.value = 1450;
      this.wastegateFilter.Q.value = 2.6;
      this.wastegateGain = this.ctx.createGain();
      this.wastegateGain.gain.value = 0.0001;
      wgNoise.connect(this.wastegateFilter);
      this.wastegateFilter.connect(this.wastegateGain);
      this.wastegateGain.connect(this.masterGain);
      wgNoise.start();

      // Overrun Exhaust Pops & BOV Compressor Surge ("stu-tu-tu-tu") Channel
      const crackleNoise = this.ctx.createBufferSource();
      crackleNoise.buffer = noiseBuffer;
      crackleNoise.loop = true;
      this.crackleFilter = this.ctx.createBiquadFilter();
      this.crackleFilter.type = 'bandpass';
      this.crackleFilter.frequency.value = 340;
      this.crackleFilter.Q.value = 2.0;
      this.crackleGain = this.ctx.createGain();
      this.crackleGain.gain.value = 0.0001;
      crackleNoise.connect(this.crackleFilter);
      this.crackleFilter.connect(this.crackleGain);
      this.crackleGain.connect(this.masterGain);
      crackleNoise.start();

      // Forced Induction Dual-Oscillator Channel (Turbo Compressor Whistle / Twin-Screw Blower Whine)
      this.whineFilter = this.ctx.createBiquadFilter();
      this.whineFilter.type = 'bandpass';
      this.whineFilter.frequency.value = 2400;
      this.whineFilter.Q.value = 3.4;
      this.whineGain = this.ctx.createGain();
      this.whineGain.gain.value = 0.0001;
      this.whineFilter.connect(this.whineGain);
      this.whineGain.connect(this.masterGain);

      this.oscWhine1 = this.ctx.createOscillator();
      this.oscWhine1.type = 'sine';
      this.oscWhine1.frequency.value = 1600;
      this.oscWhine1.connect(this.whineFilter);
      this.oscWhine1.start();

      const whine2Gain = this.ctx.createGain();
      whine2Gain.gain.value = 0.38;
      whine2Gain.connect(this.whineFilter);
      this.oscWhine2 = this.ctx.createOscillator();
      this.oscWhine2.type = 'triangle';
      this.oscWhine2.frequency.value = 3200;
      this.oscWhine2.connect(whine2Gain);
      this.oscWhine2.start();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.enabled = true;
  }

  private initWorklet(ctx: AudioContext): void {
    if (this.workletLoading || this.workletReady || !ctx.audioWorklet) return;
    this.workletLoading = true;
    try {
      const blob = new Blob([ENGINE_WORKLET_CODE], { type: 'application/javascript' });
      const blobUrl = URL.createObjectURL(blob);
      ctx.audioWorklet
        .addModule(blobUrl)
        .then(() => {
          URL.revokeObjectURL(blobUrl);
          if (!this.ctx || !this.exhaustInputGain) return;
          const node = new AudioWorkletNode(this.ctx, 'combustion-waveguide-processor', {
            numberOfInputs: 0,
            numberOfOutputs: 1,
            outputChannelCount: [1],
          });
          node.connect(this.exhaustInputGain);
          this.workletNode = node;
          this.workletReady = true;
          this.lastProfileKey = '';
          if (this.fallbackGain) {
            this.fallbackGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.02);
          }
        })
        .catch(() => {
          URL.revokeObjectURL(blobUrl);
          this.workletLoading = false;
        });
    } catch {
      this.workletLoading = false;
    }
  }

  public disable(): void {
    this.enabled = false;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05);
    }
  }

  public update(
    rpm: number,
    throttle: number,
    config: EngineConfig,
    boostPsi: number,
    backfireIntensity: number,
    engineRunning = true,
    hasMisfire = false,
    rodKnockActive = false,
    revLimiterActive = false,
  ): void {
    if (!this.enabled || !this.ctx || !this.masterGain || !this.exhaustMainLp) return;
    if (
      !this.formantLow ||
      !this.formantMid ||
      !this.formantHigh ||
      !this.intakeFilter ||
      !this.intakeGain ||
      !this.crackleFilter ||
      !this.crackleGain ||
      !this.wastegateFilter ||
      !this.wastegateGain ||
      !this.oscWhine1 ||
      !this.oscWhine2 ||
      !this.whineFilter ||
      !this.whineGain ||
      !this.exhaustLowShelf
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const profile = getEngineAcousticProfile(config);
    const rpmNorm = Math.min(1, rpm / 9000);
    const vtecActive = Boolean(profile.vtecRpm && rpm >= profile.vtecRpm);

    if (rpm < 22) {
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.05);
      if (this.workletReady && this.workletNode) {
        this.workletNode.port.postMessage({
          type: 'state',
          rpm: 0,
          throttle: 0,
          running: false,
          misfire: false,
          revLimiter: false,
          rodKnock: false,
          vtecActive: false,
        });
      }
      return;
    }

    // 1. Upload engine acoustic geometry & harmonic order table to AudioWorklet on any change
    const profileKey = `${config.engineCode ?? ''}|${config.layout}|${config.exhaust}|${config.camProfile}|${config.internals}|${config.aspiration}|${config.boreMm}|${config.strokeMm}`;
    if (this.workletReady && this.workletNode) {
      if (profileKey !== this.lastProfileKey) {
        this.lastProfileKey = profileKey;
        this.workletNode.port.postMessage({
          type: 'profile',
          firingAngles: profile.firingAnglesDeg,
          bankAssign: profile.bankAssign,
          orderWeights: profile.orderWeights,
          pulseWidthMs: profile.pulseWidthMs,
          pipeDelayLMs: profile.pipeDelayLMs,
          pipeDelayRMs: profile.pipeDelayRMs,
          pipeReflection: profile.pipeReflection,
          turbulence: profile.turbulence,
          dispBass: profile.displacementBass,
          mechWhir: profile.mechWhir,
        });
      }

      this.workletNode.port.postMessage({
        type: 'state',
        rpm,
        throttle,
        running: engineRunning,
        misfire: hasMisfire,
        revLimiter: revLimiterActive,
        rodKnock: rodKnockActive,
        vtecActive,
      });
    } else if (this.fallbackOsc && this.fallbackGain) {
      const firingHz = Math.max(20, (rpm / 60) * (profile.firingAnglesDeg.length / 2));
      this.fallbackOsc.frequency.setTargetAtTime(firingHz, now, 0.02);
      this.fallbackGain.gain.setTargetAtTime(engineRunning ? 0.35 : 0.12, now, 0.03);
    }

    // 2. Tune Low-Shelf Exhaust Body & 3-Band Resonator Formants dynamically with RPM, Throttle & VTEC
    const loadOpen = 0.76 + throttle * 0.54 + rpmNorm * 0.58;
    const vtecBoost = vtecActive ? 1.28 : 1.0;

    if (!engineRunning) {
      this.formantLow.frequency.setTargetAtTime(140, now, 0.03);
      this.formantMid.frequency.setTargetAtTime(340, now, 0.03);
      this.formantHigh.frequency.setTargetAtTime(780, now, 0.03);
      this.exhaustMainLp.frequency.setTargetAtTime(1600, now, 0.03);
      this.exhaustLowShelf.gain.setTargetAtTime(2.5, now, 0.04);
      this.intakeGain.gain.setTargetAtTime(0.01, now, 0.03);
      this.wastegateGain.gain.setTargetAtTime(0.0001, now, 0.03);
      this.whineGain.gain.setTargetAtTime(0.0001, now, 0.03);
      this.crackleGain.gain.setTargetAtTime(0.0001, now, 0.03);
      this.masterGain.gain.setTargetAtTime(0.28 * this.volume, now, 0.04);
      return;
    }

    // Deeper chest shelf on big V8s & UEL Subaru boxer, tighter scream on F136 & F20C
    const bassShelfDb = Math.min(9.5, 4.2 + profile.displacementBass * 2.8 - rpmNorm * 1.4);
    this.exhaustLowShelf.gain.setTargetAtTime(bassShelfDb, now, 0.05);

    this.formantLow.frequency.setTargetAtTime(profile.formantLowHz * (0.88 + rpmNorm * 0.38), now, 0.03);
    this.formantMid.frequency.setTargetAtTime(profile.formantMidHz * loadOpen, now, 0.03);
    this.formantHigh.frequency.setTargetAtTime(
      Math.min(5400, profile.formantHighHz * loadOpen * vtecBoost),
      now,
      0.03,
    );
    this.formantMid.Q.setTargetAtTime(profile.formantQ, now, 0.04);
    this.formantHigh.Q.setTargetAtTime(profile.formantQ * 1.05, now, 0.04);

    const lpCutoff =
      580 +
      throttle * 1950 +
      rpmNorm * (config.exhaust === 'TitaniumEqual' ? 3400 : 2550) * vtecBoost;
    this.exhaustMainLp.frequency.setTargetAtTime(Math.min(7600, lpCutoff), now, 0.025);

    // 3. Throttle-Plate Intake Induction Roar (pronounces VTEC crossover & ITB bark)
    const intakeFreq = 320 + throttle * 1120 + rpmNorm * 980 + (vtecActive ? 380 : 0);
    const intakeVol = (0.015 + Math.pow(throttle, 1.25) * 0.16 + rpmNorm * 0.055) * vtecBoost;
    this.intakeFilter.frequency.setTargetAtTime(intakeFreq, now, 0.024);
    this.intakeGain.gain.setTargetAtTime(intakeVol, now, 0.024);

    // 4. Turbo Compressor Surge / BOV Flutter ("stu-tu-tu-tu") + External Wastegate + Overrun Pops
    const isTurbo = config.aspiration === 'Turbo' || config.aspiration === 'TwinTurbo';
    const liftedOffThrottle = this.prevThrottle > 0.42 && throttle < 0.2;
    if (isTurbo && liftedOffThrottle && this.prevBoostPsi > 5.0 && now - this.lastBovTrigger > 0.4) {
      this.lastBovTrigger = now;
      this.bovFlutterActiveUntil = now + 0.56;
    }

    // External wastegate screamer rush at high boost under WOT (classic 2JZ / RB26 / 4G63T sound!)
    if (isTurbo && boostPsi > 12 && throttle > 0.65) {
      const wgIntensity = Math.min(1, (boostPsi - 12) / 14) * (profile.aggressiveOverrun ? 0.14 : 0.075);
      this.wastegateFilter.frequency.setTargetAtTime(1150 + rpmNorm * 1450, now, 0.03);
      this.wastegateGain.gain.setTargetAtTime(wgIntensity, now, 0.04);
    } else {
      this.wastegateGain.gain.setTargetAtTime(0.0001, now, 0.04);
    }

    if (now < this.bovFlutterActiveUntil) {
      // Realistic 5-pulse decaying compressor-surge "stu-tu-tu-tu-tu" cadence
      const elapsed = now - this.lastBovTrigger;
      const decay = Math.max(0, 1 - elapsed / 0.56);
      const pulsePeriod = 0.082 + elapsed * 0.04; // Flutter slows slightly as wheel decelerates!
      const pulsePhase = (elapsed / pulsePeriod) % 1;
      const flutterEnv = Math.pow(Math.sin(pulsePhase * Math.PI), 1.4) * decay;
      this.crackleFilter.frequency.setTargetAtTime(1650 + flutterEnv * 1180, now, 0.008);
      this.crackleFilter.Q.setTargetAtTime(6.2, now, 0.01);
      this.crackleGain.gain.setTargetAtTime(0.30 * flutterEnv, now, 0.007);
    } else if (
      (backfireIntensity > (profile.aggressiveOverrun ? 0.24 : 0.34)) &&
      now - this.lastBackfireTrigger > (profile.aggressiveOverrun ? 0.055 : 0.075)
    ) {
      this.lastBackfireTrigger = now;
      this.crackleFilter.frequency.setValueAtTime(165 + Math.random() * 280, now);
      this.crackleFilter.Q.setValueAtTime(1.4, now);
      this.crackleGain.gain.cancelScheduledValues(now);
      this.crackleGain.gain.setValueAtTime(profile.aggressiveOverrun ? 0.44 : 0.34, now);
      this.crackleGain.gain.exponentialRampToValueAtTime(0.001, now + 0.062);
    } else {
      this.crackleGain.gain.setTargetAtTime(0.0001, now, 0.025);
    }

    // 5. Forced Induction Spool Whistle (Turbo) or Twin-Screw Blower Whine (Supercharger)
    if (isTurbo) {
      const turboFreq = 1580 + Math.max(0, boostPsi) * 165 + rpmNorm * 880;
      const turboVol = Math.min(0.15, Math.max(0, (boostPsi - 0.8) / 20) * 0.15);
      this.oscWhine1.frequency.setTargetAtTime(turboFreq, now, 0.03);
      this.oscWhine2.frequency.setTargetAtTime(turboFreq * 1.98, now, 0.03);
      this.whineFilter.frequency.setTargetAtTime(turboFreq * 1.12, now, 0.032);
      this.whineFilter.Q.setTargetAtTime(4.0, now, 0.04);
      this.whineGain.gain.setTargetAtTime(turboVol, now, 0.034);
    } else if (config.aspiration === 'Supercharger') {
      const blowerFreq = 510 + rpm * 0.46;
      const blowerVol = 0.03 + Math.pow(throttle, 0.82) * 0.13 + rpmNorm * 0.038;
      this.oscWhine1.frequency.setTargetAtTime(blowerFreq, now, 0.018);
      this.oscWhine2.frequency.setTargetAtTime(blowerFreq * 2.0, now, 0.018);
      this.whineFilter.frequency.setTargetAtTime(blowerFreq * 1.22, now, 0.024);
      this.whineFilter.Q.setTargetAtTime(2.9, now, 0.03);
      this.whineGain.gain.setTargetAtTime(blowerVol, now, 0.028);
    } else {
      this.whineGain.gain.setTargetAtTime(0.0001, now, 0.05);
    }

    // 6. Master Gain Envelope (rich, immediately audible & responsive)
    const targetMaster = (0.30 + throttle * 0.28 + rpmNorm * 0.16) * this.volume;
    this.masterGain.gain.setTargetAtTime(targetMaster, now, 0.03);

    this.prevBoostPsi = boostPsi;
    this.prevThrottle = throttle;
  }

  public dispose(): void {
    this.disable();
    if (this.workletNode) {
      this.workletNode.disconnect();
      this.workletNode = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
