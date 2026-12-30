import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getVehicleModel, type GlbArchetype } from './catalogs';
import { validateGlbBuffer } from './glbValidator';

/**
 * Normalizes a Three.js object so it faces +X (heading = east = 0 deg local),
 * sits cleanly around origin, and fits within unit radius ~1.0.
 */
function normalizeMeshGroup(group: THREE.Group): THREE.Group {
  const box = new THREE.Box3().setFromObject(group);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const scale = 1.72 / maxDim;
  group.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
  group.scale.setScalar(scale);

  const root = new THREE.Group();
  root.add(group);
  return root;
}

function makeMat(
  color: string | number,
  metalness = 0.28,
  roughness = 0.3,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    metalness,
    roughness,
  });
}

function buildAirlinerMesh(primary: string, accent: string, isPrivateJet = false): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = makeMat(primary, 0.26, 0.24);
  const trimMat = makeMat(accent, 0.38, 0.26);
  const glassMat = makeMat('#0B1526', 0.9, 0.08);
  const darkMetalMat = makeMat('#1E293B', 0.78, 0.24);
  const chromeMat = makeMat('#E2E8F0', 0.88, 0.16);
  const underbellyMat = makeMat('#CBD5E1', 0.35, 0.38);

  const rMax = isPrivateJet ? 0.135 : 0.185;
  const halfLen = isPrivateJet ? 0.85 : 1.12;

  // Sculpted aerodynamic lathe fuselage (LatheGeometry revolves around Y, then rotate -PI/2 -> nose at +X)
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -halfLen - 0.18),
    new THREE.Vector2(rMax * 0.26, -halfLen - 0.05),
    new THREE.Vector2(rMax * 0.62, -halfLen + 0.22),
    new THREE.Vector2(rMax * 0.96, -halfLen + 0.55),
    new THREE.Vector2(rMax, 0.0),
    new THREE.Vector2(rMax, halfLen * 0.55),
    new THREE.Vector2(rMax * 0.88, halfLen * 0.74),
    new THREE.Vector2(rMax * 0.62, halfLen * 0.88),
    new THREE.Vector2(rMax * 0.28, halfLen * 0.96),
    new THREE.Vector2(0.0, halfLen + 0.02),
  ];
  const fuselage = new THREE.Mesh(new THREE.LatheGeometry(pts, 28), bodyMat);
  fuselage.rotation.z = -Math.PI / 2;
  g.add(fuselage);

  // Subtle belly fairing / wing-root canoe
  const fairing = new THREE.Mesh(
    new THREE.CapsuleGeometry(rMax * 0.68, halfLen * 0.55, 8, 14),
    underbellyMat,
  );
  fairing.rotation.z = Math.PI / 2;
  fairing.position.set(-0.04, -rMax * 0.52, 0);
  fairing.scale.set(0.65, 1, 0.95);
  g.add(fairing);

  // Wrap-around dark tinted cockpit windshield panes
  for (const side of [-1, 1]) {
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.068, rMax * 0.62), glassMat);
    pane.position.set(halfLen * 0.76, rMax * 0.44, side * rMax * 0.34);
    pane.rotation.z = -0.38;
    pane.rotation.y = side * 0.42;
    g.add(pane);
  }

  // Cabin passenger window dark strip on both sides
  for (const side of [-1, 1]) {
    const winLine = new THREE.Mesh(
      new THREE.BoxGeometry(halfLen * 1.12, 0.032, 0.02),
      darkMetalMat,
    );
    winLine.position.set(0.04, rMax * 0.22, side * (rMax * 0.96));
    g.add(winLine);
  }

  // Swept tapered airfoil wings
  const span = isPrivateJet ? 0.92 : 1.28;
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0.32, 0);
  wingShape.lineTo(0.06, span * 0.36);
  wingShape.lineTo(-0.38, span);
  wingShape.lineTo(-0.58, span * 0.96);
  wingShape.lineTo(-0.24, 0.02);
  wingShape.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.044,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.014,
    bevelSegments: 3,
  });

  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(wingGeo, bodyMat);
    wing.rotation.x = Math.PI / 2;
    if (side === -1) wing.scale.y = -1;
    wing.position.set(0.08, -0.02, 0);
    // Slight upward dihedral angle
    wing.rotation.z = side * 0.04;
    g.add(wing);

    // Sculpted canted winglet + navigation light
    const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.024), trimMat);
    winglet.position.set(-0.46, 0.07, side * span);
    winglet.rotation.z = -0.25;
    winglet.rotation.x = side * 0.18;
    g.add(winglet);

    const navLight = new THREE.Mesh(
      new THREE.SphereGeometry(0.025, 8, 8),
      makeMat(side === -1 ? '#EF4444' : '#22C55E', 0.1, 0.2),
    );
    navLight.position.set(-0.37, 0.01, side * span);
    g.add(navLight);

    // Flap track fairings under wings (airliner)
    if (!isPrivateJet) {
      for (const zf of [0.34, 0.68]) {
        const pod = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.16, 4, 8), underbellyMat);
        pod.rotation.z = Math.PI / 2;
        pod.position.set(-0.18, -0.045, side * zf);
        g.add(pod);
      }
    }

    // Detailed dual-stage turbofan engine nacelles
    const engX = isPrivateJet ? -halfLen * 0.52 : 0.08;
    const engY = isPrivateJet ? 0.1 : -0.11;
    const engZ = side * (isPrivateJet ? 0.21 : 0.45);
    const engR = isPrivateJet ? 0.062 : 0.082;

    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.09, 0.03), underbellyMat);
    pylon.position.set(engX - 0.02, engY + 0.06, engZ);
    g.add(pylon);

    const cowling = new THREE.Mesh(
      new THREE.CylinderGeometry(engR, engR * 0.92, 0.36, 18),
      chromeMat,
    );
    cowling.rotation.z = Math.PI / 2;
    cowling.position.set(engX, engY, engZ);
    g.add(cowling);

    const fanCore = new THREE.Mesh(
      new THREE.CylinderGeometry(engR * 0.8, engR * 0.8, 0.04, 16),
      darkMetalMat,
    );
    fanCore.rotation.z = Math.PI / 2;
    fanCore.position.set(engX + 0.15, engY, engZ);
    g.add(fanCore);

    const intakeRing = new THREE.Mesh(
      new THREE.TorusGeometry(engR * 0.94, 0.015, 10, 20),
      trimMat,
    );
    intakeRing.rotation.y = Math.PI / 2;
    intakeRing.position.set(engX + 0.18, engY, engZ);
    g.add(intakeRing);
  }

  // Swept vertical tail stabilizer
  const tailShape = new THREE.Shape();
  tailShape.moveTo(0.22, 0);
  tailShape.lineTo(-0.16, 0.5);
  tailShape.lineTo(-0.42, 0.48);
  tailShape.lineTo(-0.22, 0);
  tailShape.closePath();
  const tailFin = new THREE.Mesh(
    new THREE.ExtrudeGeometry(tailShape, {
      depth: 0.032,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    }),
    trimMat,
  );
  tailFin.position.set(-halfLen * 0.66, rMax * 0.45, -0.016);
  g.add(tailFin);

  // Horizontal stabilizers
  const hStabShape = new THREE.Shape();
  hStabShape.moveTo(0.14, 0);
  hStabShape.lineTo(-0.16, 0.44);
  hStabShape.lineTo(-0.28, 0.41);
  hStabShape.lineTo(-0.12, 0);
  hStabShape.closePath();
  const hStabGeo = new THREE.ExtrudeGeometry(hStabShape, {
    depth: 0.026,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
  });
  for (const side of [-1, 1]) {
    const hStab = new THREE.Mesh(hStabGeo, bodyMat);
    hStab.rotation.x = Math.PI / 2;
    if (side === -1) hStab.scale.y = -1;
    hStab.position.set(-halfLen * 0.78, isPrivateJet ? 0.5 : 0.06, 0);
    g.add(hStab);
  }

  return normalizeMeshGroup(g);
}

function buildHelicopterMesh(primary: string, accent: string): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = makeMat(primary, 0.36, 0.28);
  const glassMat = makeMat('#0F172A', 0.9, 0.08);
  const darkMat = makeMat('#1E293B', 0.72, 0.28);
  const trimMat = makeMat(accent, 0.4, 0.25);

  const fusePts = [
    new THREE.Vector2(0, -0.52),
    new THREE.Vector2(0.18, -0.34),
    new THREE.Vector2(0.28, 0.0),
    new THREE.Vector2(0.26, 0.32),
    new THREE.Vector2(0.15, 0.52),
    new THREE.Vector2(0, 0.58),
  ];
  const pod = new THREE.Mesh(new THREE.LatheGeometry(fusePts, 20), bodyMat);
  pod.rotation.z = -Math.PI / 2;
  pod.scale.set(0.92, 1, 0.85);
  g.add(pod);

  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
    glassMat,
  );
  canopy.rotation.z = -Math.PI / 2.6;
  canopy.position.set(0.22, 0.06, 0);
  canopy.scale.set(0.95, 1.15, 0.86);
  g.add(canopy);

  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.032, 0.98, 12), trimMat);
  boom.rotation.z = Math.PI / 2;
  boom.position.set(-0.74, 0.07, 0);
  g.add(boom);

  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 0.03), trimMat);
  tailFin.position.set(-1.18, 0.18, 0);
  tailFin.rotation.z = -0.24;
  g.add(tailFin);

  const rotorShroud = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 8, 18), darkMat);
  rotorShroud.position.set(-1.2, 0.1, 0.04);
  g.add(rotorShroud);

  const rotorHub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.2, 12), darkMat);
  rotorHub.position.set(0.02, 0.3, 0);
  g.add(rotorHub);

  for (let i = 0; i < 4; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.016, 0.075), darkMat);
    const ang = (i * Math.PI) / 2 + 0.35;
    blade.position.set(Math.cos(ang) * 0.45, 0.39, Math.sin(ang) * 0.45);
    blade.rotation.y = -ang;
    g.add(blade);
  }

  for (const side of [-1, 1]) {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.92, 8), darkMat);
    skid.rotation.z = Math.PI / 2;
    skid.position.set(0.05, -0.33, side * 0.24);
    g.add(skid);
    for (const sx of [-0.18, 0.24]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.22, 8), darkMat);
      strut.position.set(sx, -0.22, side * 0.2);
      strut.rotation.x = side * 0.35;
      g.add(strut);
    }
  }
  return normalizeMeshGroup(g);
}

function buildRoadVehicleMesh(
  archetype: 'car' | 'suv' | 'bus' | 'motorcycle',
  primary: string,
  accent: string,
): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = makeMat(primary, 0.44, 0.22);
  const glassMat = makeMat('#0F172A', 0.88, 0.08);
  const tireMat = makeMat('#111827', 0.12, 0.85);
  const rimMat = makeMat('#E2E8F0', 0.85, 0.2);
  const headLightMat = makeMat('#FEF08A', 0.1, 0.15);
  const tailLightMat = makeMat('#EF4444', 0.2, 0.2);

  if (archetype === 'motorcycle') {
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.2, 0.16), bodyMat);
    chassis.position.set(-0.02, 0.2, 0);
    g.add(chassis);
    const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.24, 6, 12), bodyMat);
    tank.rotation.z = Math.PI / 2;
    tank.position.set(0.1, 0.32, 0);
    g.add(tank);
    const fairing = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.2), glassMat);
    fairing.position.set(0.32, 0.34, 0);
    fairing.rotation.z = -0.45;
    g.add(fairing);
    for (const wx of [-0.42, 0.42]) {
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.058, 10, 20), tireMat);
      wheel.position.set(wx, 0.06, 0);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.04, 12), rimMat);
      hub.rotation.x = Math.PI / 2;
      hub.position.set(wx, 0.06, 0);
      g.add(wheel, hub);
    }
    return normalizeMeshGroup(g);
  }

  const isBus = archetype === 'bus';
  const isSuv = archetype === 'suv';
  const len = isBus ? 1.85 : isSuv ? 1.38 : 1.32;
  const h = isBus ? 0.56 : isSuv ? 0.3 : 0.24;
  const w = isBus ? 0.6 : 0.58;

  // Lower sculpted body profile
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-len * 0.5, 0.08);
  bodyShape.lineTo(len * 0.48, 0.08);
  bodyShape.quadraticCurveTo(len * 0.52, h + 0.08, len * 0.42, h + 0.12);
  bodyShape.lineTo(-len * 0.46, h + 0.12);
  bodyShape.quadraticCurveTo(-len * 0.52, h + 0.06, -len * 0.5, 0.08);
  const chassis = new THREE.Mesh(
    new THREE.ExtrudeGeometry(bodyShape, {
      depth: w,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.025,
      bevelSegments: 2,
    }),
    bodyMat,
  );
  chassis.position.set(0, 0, -w * 0.5);
  g.add(chassis);

  if (!isBus) {
    // Tapered aerodynamic greenhouse cabin
    const cabShape = new THREE.Shape();
    cabShape.moveTo(-len * 0.32, h + 0.11);
    cabShape.lineTo(len * 0.22, h + 0.11);
    cabShape.lineTo(len * 0.06, h + (isSuv ? 0.36 : 0.31));
    cabShape.lineTo(isSuv ? -len * 0.34 : -len * 0.22, h + (isSuv ? 0.36 : 0.31));
    cabShape.closePath();
    const cabin = new THREE.Mesh(
      new THREE.ExtrudeGeometry(cabShape, {
        depth: w * 0.84,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.02,
      }),
      glassMat,
    );
    cabin.position.set(0, 0, -w * 0.42);
    const roofCap = new THREE.Mesh(
      new THREE.BoxGeometry(len * (isSuv ? 0.4 : 0.3), 0.04, w * 0.82),
      bodyMat,
    );
    roofCap.position.set(isSuv ? -0.18 : -0.1, h + (isSuv ? 0.37 : 0.32), 0);
    g.add(cabin, roofCap);
  } else {
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.28, w * 0.88), glassMat);
    windshield.position.set(len * 0.49, h * 0.72, 0);
    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(len * 0.82, 0.22, w * 1.04), glassMat);
    sideGlass.position.set(0, h * 0.76, 0);
    const acPod = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.07, w * 0.56), makeMat(accent, 0.3, 0.4));
    acPod.position.set(-0.1, h + 0.18, 0);
    g.add(windshield, sideGlass, acPod);
  }

  // Headlights & Taillights
  for (const lz of [-w * 0.32, w * 0.32]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 0.1), headLightMat);
    hl.position.set(len * 0.5, 0.2, lz);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 0.11), tailLightMat);
    tl.position.set(-len * 0.5, 0.22, lz);
    g.add(hl, tl);
  }

  // Wheels + Alloy Rims
  const wheelX = isBus ? [-0.58, 0.58] : [-0.4, 0.4];
  for (const wx of wheelX) {
    for (const wz of [-w * 0.52, w * 0.52]) {
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.09, 18), tireMat);
      tire.rotation.x = Math.PI / 2;
      tire.position.set(wx, 0.08, wz);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.095, 14), rimMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(wx, 0.08, wz);
      g.add(tire, rim);
    }
  }
  return normalizeMeshGroup(g);
}

function buildTrainMesh(primary: string, accent: string): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = makeMat(primary, 0.35, 0.22);
  const trimMat = makeMat(accent, 0.48, 0.22);
  const glassMat = makeMat('#0F172A', 0.9, 0.08);
  const lampMat = makeMat('#FEF08A', 0.1, 0.15);

  const lead = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.34, 0.4), bodyMat);
  lead.position.set(0.24, 0.2, 0);
  g.add(lead);

  const nosePts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.11, 0.15),
    new THREE.Vector2(0.19, 0.34),
    new THREE.Vector2(0.22, 0.52),
  ];
  const nose = new THREE.Mesh(new THREE.LatheGeometry(nosePts, 20), bodyMat);
  nose.rotation.z = Math.PI / 2;
  nose.position.set(1.22, 0.18, 0);
  nose.scale.set(0.85, 1, 0.92);
  g.add(nose);

  const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.32), glassMat);
  cabGlass.position.set(0.82, 0.28, 0);
  cabGlass.rotation.z = -0.45;
  g.add(cabGlass);

  const coach = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.34, 0.4), bodyMat);
  coach.position.set(-0.78, 0.2, 0);
  g.add(coach);

  const windowStrip = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.09, 0.41), glassMat);
  windowStrip.position.set(-0.14, 0.24, 0);
  const liveryStripe = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.055, 0.41), trimMat);
  liveryStripe.position.set(-0.12, 0.12, 0);
  const headlamp = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), lampMat);
  headlamp.position.set(1.16, 0.16, 0);
  g.add(windowStrip, liveryStripe, headlamp);
  return normalizeMeshGroup(g);
}

function buildShipMesh(isCruise: boolean, primary: string, accent: string): THREE.Group {
  const g = new THREE.Group();
  const hullMat = makeMat(isCruise ? accent : primary, 0.32, 0.3);
  const deckMat = makeMat(primary, 0.22, 0.35);
  const trimMat = makeMat(accent, 0.45, 0.24);
  const glassMat = makeMat('#0F172A', 0.85, 0.1);

  // Sculpted flared boat/ship hull shape
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-0.85, -0.2);
  hullShape.lineTo(0.35, -0.26);
  hullShape.quadraticCurveTo(0.88, -0.14, 1.04, 0);
  hullShape.quadraticCurveTo(0.88, 0.14, 0.35, 0.26);
  hullShape.lineTo(-0.85, 0.2);
  hullShape.closePath();

  const hull = new THREE.Mesh(
    new THREE.ExtrudeGeometry(hullShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.025,
    }),
    hullMat,
  );
  hull.rotation.x = Math.PI / 2;
  hull.position.set(0, 0.18, 0);
  g.add(hull);

  if (isCruise) {
    const deck1 = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.16, 0.4), deckMat);
    deck1.position.set(-0.08, 0.26, 0);
    const deck2 = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.14, 0.34), deckMat);
    deck2.position.set(-0.12, 0.41, 0);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.48), glassMat);
    bridge.position.set(0.42, 0.44, 0);
    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.1, 0.22, 14), trimMat);
    funnel.position.set(-0.36, 0.56, 0);
    g.add(deck1, deck2, bridge, funnel);
  } else {
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.14, 0.28), glassMat);
    cabin.position.set(-0.18, 0.24, 0);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.85, 8), trimMat);
    mast.position.set(0.06, 0.58, 0);
    const sailShape = new THREE.Shape();
    sailShape.moveTo(0, 0);
    sailShape.lineTo(0, 0.68);
    sailShape.quadraticCurveTo(-0.22, 0.34, -0.44, 0.05);
    sailShape.closePath();
    const mainSail = new THREE.Mesh(
      new THREE.ExtrudeGeometry(sailShape, { depth: 0.015, bevelEnabled: false }),
      deckMat,
    );
    mainSail.position.set(0.04, 0.26, 0);
    g.add(cabin, mast, mainSail);
  }
  return normalizeMeshGroup(g);
}

function buildActiveMobileMesh(
  archetype: 'bicycle' | 'walker' | 'dot',
  primary: string,
  accent: string,
): THREE.Group {
  const g = new THREE.Group();
  const mainMat = makeMat(primary, 0.32, 0.32);
  const subMat = makeMat(accent, 0.34, 0.32);
  if (archetype === 'dot') {
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.54, 24, 18), mainMat);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.09, 12, 28), subMat);
    ring.rotation.x = Math.PI / 2;
    g.add(orb, ring);
    return normalizeMeshGroup(g);
  }
  if (archetype === 'bicycle') {
    for (const wx of [-0.38, 0.38]) {
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.042, 10, 22), subMat);
      wheel.position.set(wx, 0, 0);
      g.add(wheel);
    }
    const bar1 = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.72, 8), mainMat);
    bar1.rotation.z = Math.PI / 2;
    bar1.position.set(0, 0.14, 0);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.36, 8), mainMat);
    stem.position.set(0.24, 0.2, 0);
    stem.rotation.z = 0.25;
    g.add(bar1, stem);
    return normalizeMeshGroup(g);
  }
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 14), subMat);
  head.position.set(0.06, 0.54, 0);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.28, 8, 14), mainMat);
  torso.position.set(0, 0.18, 0);
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, 0.2), subMat);
  pack.position.set(-0.15, 0.22, 0);
  g.add(head, torso, pack);
  return normalizeMeshGroup(g);
}

export function buildVehicleObject3D(
  archetype: GlbArchetype,
  primaryColor: string,
  accentColor: string,
): THREE.Group {
  switch (archetype) {
    case 'airliner':
      return buildAirlinerMesh(primaryColor, accentColor, false);
    case 'private-jet':
      return buildAirlinerMesh(primaryColor, accentColor, true);
    case 'helicopter':
      return buildHelicopterMesh(primaryColor, accentColor);
    case 'car':
    case 'suv':
    case 'bus':
    case 'motorcycle':
      return buildRoadVehicleMesh(archetype, primaryColor, accentColor);
    case 'train':
      return buildTrainMesh(primaryColor, accentColor);
    case 'cruise-ship':
      return buildShipMesh(true, primaryColor, accentColor);
    case 'boat':
      return buildShipMesh(false, primaryColor, accentColor);
    case 'bicycle':
    case 'walker':
    case 'dot':
      return buildActiveMobileMesh(archetype, primaryColor, accentColor);
    case 'blank':
    default:
      return new THREE.Group();
  }
}

const glbBytesCache = new Map<string, Uint8Array>();
const customGlbGroupCache = new Map<string, THREE.Group>();

export async function exportVehicleGlbBytes(
  modelId: string,
  colorOverride?: string,
): Promise<Uint8Array> {
  const meta = getVehicleModel(modelId);
  const primary = colorOverride || meta.primaryColor;
  const key = `${meta.archetype}:${primary}:${meta.accentColor}`;
  const cached = glbBytesCache.get(key);
  if (cached) return cached;

  const group = buildVehicleObject3D(meta.archetype, primary, meta.accentColor);
  const exporter = new GLTFExporter();
  const arrayBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      group,
      (res) => {
        if (res instanceof ArrayBuffer) resolve(res);
        else reject(new Error('GLTFExporter returned non-binary output'));
      },
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
      { binary: true },
    );
  });
  const bytes = new Uint8Array(arrayBuffer);
  const check = validateGlbBuffer(bytes);
  if (!check.valid) {
    throw new Error(`Generated GLB failed validation: ${check.error}`);
  }
  glbBytesCache.set(key, bytes);
  return bytes;
}

export async function registerCustomGlbBytes(
  assetId: string,
  bytes: Uint8Array,
): Promise<void> {
  if (customGlbGroupCache.has(assetId)) return;
  const loader = new GLTFLoader();
  const ab = new Uint8Array(bytes).buffer;
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.parse(ab, '', resolve, reject);
  });
  const cloned = gltf.scene.clone(true);
  customGlbGroupCache.set(assetId, normalizeMeshGroup(cloned));
}

interface SharedWebGlVehicleContext {
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  keyLight: THREE.DirectionalLight;
  modelCache: Map<string, THREE.Group>;
}

let sharedCtx: SharedWebGlVehicleContext | null = null;
let webglUnavailable = false;

function getSharedWebGlVehicleContext(): SharedWebGlVehicleContext | null {
  if (webglUnavailable || typeof document === 'undefined') return null;
  if (sharedCtx) return sharedCtx;

  try {
    const canvas = document.createElement('canvas');
    canvas.width = 384;
    canvas.height = 384;
    const renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(1);
    renderer.setSize(384, 384, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.22;

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1.4, 1.4, 1.4, -1.4, 0.1, 20);
    camera.position.set(0, 3.6, 2.2);
    camera.lookAt(0, 0, 0);

    const hemi = new THREE.HemisphereLight('#F8FAFC', '#0F172A', 1.25);
    const key = new THREE.DirectionalLight('#FFFBEB', 2.4);
    key.position.set(3.4, 5.4, 3.0);
    const rim = new THREE.DirectionalLight('#93C5FD', 1.0);
    rim.position.set(-3.8, 2.2, -3.2);
    scene.add(hemi, key, rim);

    sharedCtx = {
      canvas,
      renderer,
      scene,
      camera,
      keyLight: key,
      modelCache: new Map(),
    };
    return sharedCtx;
  } catch {
    webglUnavailable = true;
    return null;
  }
}

export function disposeSharedVehicleRenderer(): void {
  if (!sharedCtx) return;
  for (const grp of sharedCtx.modelCache.values()) {
    grp.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) {
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mt) => mt.dispose());
      }
    });
  }
  sharedCtx.modelCache.clear();
  sharedCtx.renderer.dispose();
  sharedCtx = null;
}

export function renderVehicleSprite3D(params: {
  modelId: string;
  colorOverride?: string;
  headingDeg: number;
  rollDeg: number;
  pitchDeg: number;
  cameraPitchDeg: number;
}): HTMLCanvasElement | null {
  const ctx = getSharedWebGlVehicleContext();
  if (!ctx) return null;

  const meta = getVehicleModel(params.modelId);
  if (meta.isBlank) return null;

  const primary = params.colorOverride || meta.primaryColor;
  const key = `${meta.archetype}:${primary}:${meta.accentColor}`;
  let model = ctx.modelCache.get(key);
  if (!model) {
    model =
      customGlbGroupCache.get(params.modelId)?.clone(true) ??
      buildVehicleObject3D(meta.archetype, primary, meta.accentColor);
    ctx.modelCache.set(key, model);
  }

  for (const child of [...ctx.scene.children]) {
    if (child.userData.isVehicleRoot) ctx.scene.remove(child);
  }

  const root = new THREE.Group();
  root.userData.isVehicleRoot = true;
  root.add(model);

  const camPitchRad = ((90 - Math.max(8, Math.min(72, params.cameraPitchDeg))) * Math.PI) / 180;
  const dist = 4.2;
  ctx.camera.position.set(0, Math.sin(camPitchRad) * dist, Math.cos(camPitchRad) * dist);
  ctx.camera.lookAt(0, 0, 0);

  const yawRad = ((90 - params.headingDeg) * Math.PI) / 180;
  root.rotation.order = 'YXZ';
  root.rotation.y = yawRad;
  root.rotation.z = (params.pitchDeg * Math.PI) / 180;
  root.rotation.x = (params.rollDeg * Math.PI) / 180;

  ctx.scene.add(root);
  ctx.renderer.render(ctx.scene, ctx.camera);
  return ctx.canvas;
}

export interface InteractivePicker3DHandle {
  setModel: (modelId: string, colorOverride?: string, scale?: number) => void;
  setZoom: (zoom: number) => void;
  dispose: () => void;
}

export function mountVehiclePreview3D(
  container: HTMLElement,
  initialModelId: string,
  initialColor?: string,
): InteractivePicker3DHandle | null {
  try {
    const width = Math.max(220, container.clientWidth || 320);
    const height = Math.max(180, container.clientHeight || 220);
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 30);
    let zoom = 1;
    let rotY = 0.55;
    let rotX = 0.35;
    let autoSpin = true;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let modelScale = 1;

    const hemi = new THREE.HemisphereLight('#F8FAFC', '#0F172A', 1.25);
    const key = new THREE.DirectionalLight('#FFFBEB', 2.4);
    key.position.set(3, 5, 4);
    const rim = new THREE.DirectionalLight('#38BDF8', 1.0);
    rim.position.set(-4, 2, -3);
    scene.add(hemi, key, rim);

    const pivot = new THREE.Group();
    scene.add(pivot);

    const setModel = (modelId: string, colorOverride?: string, scale = 1) => {
      while (pivot.children.length > 0) {
        pivot.remove(pivot.children[0]!);
      }
      const meta = getVehicleModel(modelId);
      const grp = buildVehicleObject3D(
        meta.archetype,
        colorOverride || meta.primaryColor,
        meta.accentColor,
      );
      modelScale = scale;
      pivot.scale.setScalar(scale);
      pivot.add(grp);
    };

    setModel(initialModelId, initialColor, 1);

    const onDown = (e: PointerEvent) => {
      dragging = true;
      autoSpin = false;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      rotY += (e.clientX - lastX) * 0.012;
      rotX = Math.max(-0.6, Math.min(1.1, rotX + (e.clientY - lastY) * 0.01));
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoom = Math.max(0.6, Math.min(2.0, zoom - e.deltaY * 0.001));
    };

    const el = renderer.domElement;
    el.style.width = '100%';
    el.style.height = '100%';
    el.style.cursor = 'grab';
    el.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    el.addEventListener('wheel', onWheel, { passive: false });

    let raf = 0;
    const tick = () => {
      if (autoSpin) rotY += 0.008;
      const dist = 3.2 / zoom;
      camera.position.set(0, Math.sin(rotX) * dist, Math.cos(rotX) * dist);
      camera.lookAt(0, 0, 0);
      pivot.rotation.y = rotY;
      pivot.scale.setScalar(modelScale);
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return {
      setModel,
      setZoom: (z: number) => {
        zoom = Math.max(0.6, Math.min(2.0, z));
      },
      dispose: () => {
        cancelAnimationFrame(raf);
        el.removeEventListener('pointerdown', onDown);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        el.removeEventListener('wheel', onWheel);
        pivot.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (m.geometry) m.geometry.dispose();
          if (m.material) {
            const mats = Array.isArray(m.material) ? m.material : [m.material];
            mats.forEach((mt) => mt.dispose());
          }
        });
        renderer.dispose();
      },
    };
  } catch {
    return null;
  }
}
