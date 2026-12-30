// Antenna Creator Application

// Create a new antenna element (one full pattern set) with default state.
// A radio can hold multiple elements (e.g. radio chains / radiating elements),
// each with its own three plane arrays. Gain range and plane visibility are
// shared at the radio level, so they do not live here.
// Per plane data key, tracer.js keeps two independent records:
// `images` (image file, placement, reference circles/gains) and `traces`
// (resolution, interpolation, points), e.g. images.azimuth, traces.azimuth.
// Only planes where they were applied have entries; they are saved in
// .antstudio projects, not CSV.
function createElement(name) {
  return {
    name: name,
    azimuth: [],
    elevationXZ: [],
    elevationYZ: [],
    images: {},
    traces: {},
  };
}

// Create a new radio with default state
function createRadio(name) {
  return {
    name: name,
    minGain: -50,
    maxGain: 10,
    planeVisibility: {
      azimuth: true,
      elevationXZ: true,
      elevationYZ: false,
    },
    elements: [createElement("Element 1")],
    activeElementIndex: 0,
  };
}

// Main application state — multiple radios
const radios = [
  createRadio("2.4 GHz"),
  createRadio("5 GHz"),
  createRadio("6 GHz"),
];
let activeRadioIndex = 0;

// Convenience accessors for the active radio / element
function getActiveRadio() {
  return radios[activeRadioIndex];
}
function getAntennaData() {
  const radio = getActiveRadio();
  return radio.elements[radio.activeElementIndex];
}
function getPlaneVisibility() {
  return getActiveRadio().planeVisibility;
}

// AP Model state
const apModel = {
  type: "disc", // Current selected model type
  show: true,
  logoPosition: "center", // none | center | top | bottom | lowerLeft | lowerRight | upperLeft | upperRight
};

// Formfactors that can display a face logo (flat/disc-like forms)
const logoCapableModels = new Set([
  "disc",
  "squircle",
  "hospitality",
  "can",
  "patch",
  "flat",
]);

// Logo color — medium grey, matches model outline
const logoColor = "oklch(60% 0 0)";

// Stroke-font glyphs for the "ACME" logo. Each glyph is an array of polylines
// (a polyline is a list of [x, y] points) on a normalized 0..1 grid where
// x is the reading direction (left to right) and y is letter height
// (0 = baseline, 1 = top). Straight segments only.
const logoGlyphs = {
  A: [
    [[0, 0], [0.5, 1], [1, 0]],
    [[0.2, 0.4], [0.8, 0.4]],
  ],
  C: [
    [[1, 1], [0, 1], [0, 0], [1, 0]],
  ],
  M: [
    [[0, 0], [0, 1], [0.5, 0.4], [1, 1], [1, 0]],
  ],
  E: [
    [[1, 1], [0, 1], [0, 0], [1, 0]],
    [[0, 0.5], [0.7, 0.5]],
  ],
};
const logoText = "ACME";

// AP Model colors using oklch
const apColors = {
  top: "oklch(97% 0 0)", // Brightest face
  side: "oklch(85% 0 0)", // Medium shade for sides
  bottom: "oklch(75% 0 0)", // Darkest face
  outline: "oklch(60% 0 0)", // Outline color
};

// Axis and pattern colors - consistent everywhere
// Each axis color matches the pattern that rotates around that axis
// Using hex format to support transparency (append "33" for 20% opacity)
const axisColors = {
  x: "#e04040", // Red - YZ pattern rotates around X
  y: "#40b040", // Green - XZ pattern rotates around Y
  z: "#4080e0", // Blue - XY/Azimuth pattern rotates around Z
};

// AP Model definitions - vertices and faces for each type
// All models are defined in antenna-local coordinates
// Z is "out" from mounting surface, X is beam direction
const apModelDefinitions = {
  none: {
    name: "None",
    vertices: [],
    faces: [],
  },
  disc: {
    name: "Disc",
    // Flat cylinder, typical ceiling AP like a smoke detector
    // Radius ~0.15, height ~0.04
    generate: function () {
      const radius = 0.15;
      const height = 0.04;
      const segments = 16;
      const vertices = [];
      const faces = [];

      // Generate circle vertices for top and bottom
      for (let i = 0; i < segments; i++) {
        const angle = (i / segments) * Math.PI * 2;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        vertices.push({ x, y, z: 0 }); // Bottom circle
        vertices.push({ x, y, z: height }); // Top circle
      }

      // Top face (single polygon)
      const topFace = [];
      for (let i = 0; i < segments; i++) {
        topFace.push(i * 2 + 1);
      }
      faces.push({ indices: topFace, color: apColors.top, type: "top" });

      // Side faces (quads as two triangles each)
      for (let i = 0; i < segments; i++) {
        const next = (i + 1) % segments;
        faces.push({
          indices: [i * 2, next * 2, next * 2 + 1, i * 2 + 1],
          color: apColors.side,
          type: "side",
        });
      }

      // Bottom face
      const bottomFace = [];
      for (let i = segments - 1; i >= 0; i--) {
        bottomFace.push(i * 2);
      }
      faces.push({
        indices: bottomFace,
        color: apColors.bottom,
        type: "bottom",
      });

      return { vertices, faces, convex: true };
    },
  },
  squircle: {
    name: "Squircle",
    // Rounded square, typical modern ceiling AP
    generate: function () {
      const size = 0.14;
      const height = 0.035;
      const cornerRadius = 0.04;
      const vertices = [];
      const faces = [];

      // Generate squircle outline
      const points = [];
      const cornerSegments = 4;

      // Four corners with rounded edges
      const corners = [
        { cx: size - cornerRadius, cy: size - cornerRadius },
        { cx: -size + cornerRadius, cy: size - cornerRadius },
        { cx: -size + cornerRadius, cy: -size + cornerRadius },
        { cx: size - cornerRadius, cy: -size + cornerRadius },
      ];

      corners.forEach((corner, cornerIdx) => {
        for (let i = 0; i <= cornerSegments; i++) {
          const angle =
            (cornerIdx * Math.PI) / 2 + (i / cornerSegments) * (Math.PI / 2);
          const x = corner.cx + Math.cos(angle) * cornerRadius;
          const y = corner.cy + Math.sin(angle) * cornerRadius;
          points.push({ x, y });
        }
      });

      // Create vertices for top and bottom
      points.forEach((p) => {
        vertices.push({ x: p.x, y: p.y, z: 0 });
        vertices.push({ x: p.x, y: p.y, z: height });
      });

      const numPoints = points.length;

      // Top face
      const topFace = [];
      for (let i = 0; i < numPoints; i++) {
        topFace.push(i * 2 + 1);
      }
      faces.push({ indices: topFace, color: apColors.top, type: "top" });

      // Side faces
      for (let i = 0; i < numPoints; i++) {
        const next = (i + 1) % numPoints;
        faces.push({
          indices: [i * 2, next * 2, next * 2 + 1, i * 2 + 1],
          color: apColors.side,
          type: "side",
        });
      }

      // Bottom face
      const bottomFace = [];
      for (let i = numPoints - 1; i >= 0; i--) {
        bottomFace.push(i * 2);
      }
      faces.push({
        indices: bottomFace,
        color: apColors.bottom,
        type: "bottom",
      });

      return { vertices, faces, convex: true };
    },
  },
  hospitality: {
    name: "Hospitality",
    // Wall-mounted rectangular box with ports on bottom
    generate: function () {
      const width = 0.12;
      const height = 0.18;
      const depth = 0.035;
      const vertices = [
        // Front face (Z+)
        { x: -width, y: -height, z: depth },
        { x: width, y: -height, z: depth },
        { x: width, y: height, z: depth },
        { x: -width, y: height, z: depth },
        // Back face (Z-)
        { x: -width, y: -height, z: 0 },
        { x: width, y: -height, z: 0 },
        { x: width, y: height, z: 0 },
        { x: -width, y: height, z: 0 },
      ];
      const faces = [
        { indices: [0, 1, 2, 3], color: apColors.top, type: "front" },
        { indices: [5, 4, 7, 6], color: apColors.bottom, type: "back" },
        { indices: [4, 0, 3, 7], color: apColors.side, type: "left" },
        { indices: [1, 5, 6, 2], color: apColors.side, type: "right" },
        { indices: [3, 2, 6, 7], color: apColors.side, type: "top" },
        { indices: [4, 5, 1, 0], color: apColors.bottom, type: "bottom" },
      ];
      return { vertices, faces };
    },
  },
  can: {
    name: "Can",
    // Outdoor AP, wide short cylinder
    generate: function () {
      const radius = 0.16;
      const height = 0.18;
      const segments = 12;
      const vertices = [];
      const faces = [];

      const halfHeight = height / 2;
      for (let i = 0; i < segments; i++) {
        const angle = (i / segments) * Math.PI * 2;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        vertices.push({ x, y, z: -halfHeight });
        vertices.push({ x, y, z: halfHeight });
      }

      // Top face
      const topFace = [];
      for (let i = 0; i < segments; i++) {
        topFace.push(i * 2 + 1);
      }
      faces.push({ indices: topFace, color: apColors.top, type: "top" });

      // Side faces
      for (let i = 0; i < segments; i++) {
        const next = (i + 1) % segments;
        faces.push({
          indices: [i * 2, next * 2, next * 2 + 1, i * 2 + 1],
          color: apColors.side,
          type: "side",
        });
      }

      // Bottom face
      const bottomFace = [];
      for (let i = segments - 1; i >= 0; i--) {
        bottomFace.push(i * 2);
      }
      faces.push({
        indices: bottomFace,
        color: apColors.bottom,
        type: "bottom",
      });

      return { vertices, faces };
    },
  },
  patch: {
    name: "Patch Panel",
    // Flat rectangular panel, wall-mounted
    generate: function () {
      const width = 0.2;
      const height = 0.2;
      const depth = 0.025;
      const vertices = [
        { x: -width, y: -height, z: depth },
        { x: width, y: -height, z: depth },
        { x: width, y: height, z: depth },
        { x: -width, y: height, z: depth },
        { x: -width, y: -height, z: 0 },
        { x: width, y: -height, z: 0 },
        { x: width, y: height, z: 0 },
        { x: -width, y: height, z: 0 },
      ];
      const faces = [
        { indices: [0, 1, 2, 3], color: apColors.top, type: "front" },
        { indices: [5, 4, 7, 6], color: apColors.bottom, type: "back" },
        { indices: [4, 0, 3, 7], color: apColors.side, type: "left" },
        { indices: [1, 5, 6, 2], color: apColors.side, type: "right" },
        { indices: [3, 2, 6, 7], color: apColors.side, type: "top" },
        { indices: [4, 5, 1, 0], color: apColors.bottom, type: "bottom" },
      ];
      return { vertices, faces };
    },
  },
  dipole: {
    name: "Dipole",
    // Vertical dipole antenna - thin cylinder
    generate: function () {
      const radius = 0.015;
      const height = 0.4;
      const segments = 8;
      const vertices = [];
      const faces = [];

      for (let i = 0; i < segments; i++) {
        const angle = (i / segments) * Math.PI * 2;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        vertices.push({ x, y, z: -height / 2 });
        vertices.push({ x, y, z: height / 2 });
      }

      // Top cap
      const topFace = [];
      for (let i = 0; i < segments; i++) {
        topFace.push(i * 2 + 1);
      }
      faces.push({ indices: topFace, color: apColors.top, type: "top" });

      // Side faces
      for (let i = 0; i < segments; i++) {
        const next = (i + 1) % segments;
        faces.push({
          indices: [i * 2, next * 2, next * 2 + 1, i * 2 + 1],
          color: apColors.side,
          type: "side",
        });
      }

      // Bottom cap
      const bottomFace = [];
      for (let i = segments - 1; i >= 0; i--) {
        bottomFace.push(i * 2);
      }
      faces.push({
        indices: bottomFace,
        color: apColors.bottom,
        type: "bottom",
      });

      return { vertices, faces };
    },
  },
  tube: {
    name: "Tube",
    // Tubular radome antenna - longer thin cylinder
    generate: function () {
      const radius = 0.03;
      const height = 0.5;
      const segments = 10;
      const vertices = [];
      const faces = [];

      for (let i = 0; i < segments; i++) {
        const angle = (i / segments) * Math.PI * 2;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        vertices.push({ x, y, z: 0 });
        vertices.push({ x, y, z: height });
      }

      // Top dome (simplified as flat)
      const topFace = [];
      for (let i = 0; i < segments; i++) {
        topFace.push(i * 2 + 1);
      }
      faces.push({ indices: topFace, color: apColors.top, type: "top" });

      // Side faces
      for (let i = 0; i < segments; i++) {
        const next = (i + 1) % segments;
        faces.push({
          indices: [i * 2, next * 2, next * 2 + 1, i * 2 + 1],
          color: apColors.side,
          type: "side",
        });
      }

      // Bottom
      const bottomFace = [];
      for (let i = segments - 1; i >= 0; i--) {
        bottomFace.push(i * 2);
      }
      faces.push({
        indices: bottomFace,
        color: apColors.bottom,
        type: "bottom",
      });

      return { vertices, faces };
    },
  },
  flat: {
    name: "Flat",
    // Table-top router like WRT54G
    generate: function () {
      const width = 0.15;
      const depth = 0.12;
      const height = 0.035;
      const vertices = [
        { x: -width, y: -depth, z: 0 },
        { x: width, y: -depth, z: 0 },
        { x: width, y: depth, z: 0 },
        { x: -width, y: depth, z: 0 },
        { x: -width, y: -depth, z: height },
        { x: width, y: -depth, z: height },
        { x: width, y: depth, z: height },
        { x: -width, y: depth, z: height },
      ];
      const faces = [
        { indices: [4, 5, 6, 7], color: apColors.top, type: "top" },
        { indices: [0, 3, 2, 1], color: apColors.bottom, type: "bottom" },
        { indices: [0, 1, 5, 4], color: apColors.side, type: "front" },
        { indices: [2, 3, 7, 6], color: apColors.side, type: "back" },
        { indices: [3, 0, 4, 7], color: apColors.side, type: "left" },
        { indices: [1, 2, 6, 5], color: apColors.side, type: "right" },
      ];
      return { vertices, faces };
    },
  },
  standing: {
    name: "Standing",
    // Upright device like a PlayStation 5 or tower router
    generate: function () {
      const width = 0.06;
      const depth = 0.15;
      const height = 0.3;
      const vertices = [
        { x: -width, y: -depth, z: 0 },
        { x: width, y: -depth, z: 0 },
        { x: width, y: depth, z: 0 },
        { x: -width, y: depth, z: 0 },
        { x: -width, y: -depth, z: height },
        { x: width, y: -depth, z: height },
        { x: width, y: depth, z: height },
        { x: -width, y: depth, z: height },
      ];
      const faces = [
        { indices: [4, 5, 6, 7], color: apColors.top, type: "top" },
        { indices: [0, 3, 2, 1], color: apColors.bottom, type: "bottom" },
        { indices: [0, 1, 5, 4], color: apColors.side, type: "front" },
        { indices: [2, 3, 7, 6], color: apColors.side, type: "back" },
        { indices: [3, 0, 4, 7], color: apColors.side, type: "left" },
        { indices: [1, 2, 6, 5], color: apColors.side, type: "right" },
      ];
      return { vertices, faces };
    },
  },
  standingRotated: {
    name: "Standing (Rotated)",
    // Upright device rotated 90° around Z axis
    generate: function () {
      const width = 0.15;
      const depth = 0.06;
      const height = 0.3;
      const vertices = [
        { x: -width, y: -depth, z: 0 },
        { x: width, y: -depth, z: 0 },
        { x: width, y: depth, z: 0 },
        { x: -width, y: depth, z: 0 },
        { x: -width, y: -depth, z: height },
        { x: width, y: -depth, z: height },
        { x: width, y: depth, z: height },
        { x: -width, y: depth, z: height },
      ];
      const faces = [
        { indices: [4, 5, 6, 7], color: apColors.top, type: "top" },
        { indices: [0, 3, 2, 1], color: apColors.bottom, type: "bottom" },
        { indices: [0, 1, 5, 4], color: apColors.side, type: "front" },
        { indices: [2, 3, 7, 6], color: apColors.side, type: "back" },
        { indices: [3, 0, 4, 7], color: apColors.side, type: "left" },
        { indices: [1, 2, 6, 5], color: apColors.side, type: "right" },
      ];
      return { vertices, faces };
    },
  },
  box: {
    name: "Box",
    // Generic rectangular box AP
    generate: function () {
      const width = 0.1;
      const depth = 0.1;
      const height = 0.05;
      const vertices = [
        { x: -width, y: -depth, z: 0 },
        { x: width, y: -depth, z: 0 },
        { x: width, y: depth, z: 0 },
        { x: -width, y: depth, z: 0 },
        { x: -width, y: -depth, z: height },
        { x: width, y: -depth, z: height },
        { x: width, y: depth, z: height },
        { x: -width, y: depth, z: height },
      ];
      const faces = [
        { indices: [4, 5, 6, 7], color: apColors.top, type: "top" },
        { indices: [0, 3, 2, 1], color: apColors.bottom, type: "bottom" },
        { indices: [0, 1, 5, 4], color: apColors.side, type: "front" },
        { indices: [2, 3, 7, 6], color: apColors.side, type: "back" },
        { indices: [3, 0, 4, 7], color: apColors.side, type: "left" },
        { indices: [1, 2, 6, 5], color: apColors.side, type: "right" },
      ];
      return { vertices, faces };
    },
  },
};

// World orientation - FIXED, never changes
// Z is "up", ground plane is below the antenna
const worldOrientation = {
  groundPlaneZ: -1.5, // Ground plane Z position (below antenna at z=0)
};

// Antenna orientation - local coordinate system that can be rotated
// X is the beam direction, Z points "out" from mounting surface
const antennaOrientation = {
  rotationX: 180, // Ceiling mount default: Z points down toward floor
  rotationY: 0, // Yaw rotation around world Z axis
  rotationZ: 0, // Roll rotation
  mountType: "ceiling", // 'ceiling' | 'wall' | 'table'
};

// 3D view state
const view3D = {
  // Starts at the home view (the viewcube's H): isometric from -X, -Y, +Z
  rotationX: (-Math.atan(Math.SQRT1_2) * 180) / Math.PI,
  rotationY: -135,
  screenRoll: 0, // Camera turn about the view axis (degrees clockwise)
  zoom: 1.0,
  minZoom: 0.25,
  maxZoom: 4.0,
  isDragging: false,
  isZooming: false,
  lastMouseX: 0,
  lastMouseY: 0,
  showWorldAxes: true,
  showAntennaAxes: true,
  showPhiLabels: false,
  showThetaLabels: false,
  showZenithLabels: false,
  showTraceImages: false,
  showAPModel: true,
  downtilt: 0, // Display-only Y-axis rotation (degrees)
  azimuthDirection: 0, // Display-only world Z-axis rotation (degrees)
  roll: 0, // Display-only local Z-axis rotation (degrees)
};

// Currently active pane
let activePane = null;

// Currently open dropdown menu
let activeDropdown = null;

// Beamwidth (full width at -3 dB from peak) of a pattern, in degrees.
// Returns null for empty patterns, 360 if the pattern never falls 3 dB below peak.
function calculateBeamwidth(points) {
  if (!points || points.length < 2) return null;
  const pts = points
    .map((p) => ({ angle: ((p.angle % 360) + 360) % 360, gain: p.gain }))
    .sort((a, b) => a.angle - b.angle);
  const n = pts.length;
  let peakIdx = 0;
  for (let i = 1; i < n; i++) if (pts[i].gain > pts[peakIdx].gain) peakIdx = i;
  const peak = pts[peakIdx];
  const level = peak.gain - 3;

  // Walk away from the peak in one direction (+1 or -1) to the -3 dB crossing
  function walk(dir) {
    let prev = peak;
    let travelled = 0;
    for (let step = 1; step <= n; step++) {
      const cur = pts[(((peakIdx + dir * step) % n) + n) % n];
      let delta = dir * (cur.angle - prev.angle);
      delta = ((delta % 360) + 360) % 360;
      if (cur.gain <= level) {
        const t = prev.gain === cur.gain ? 0 : (prev.gain - level) / (prev.gain - cur.gain);
        return travelled + t * delta;
      }
      travelled += delta;
      prev = cur;
    }
    return null;
  }

  const right = walk(1);
  const left = walk(-1);
  if (right === null || left === null) return 360;
  return Math.min(360, right + left);
}

// Radio tab management
function switchToRadio(index) {
  if (index < 0 || index >= radios.length) return;
  activeRadioIndex = index;
  renderRadioTabs();
  renderElementTabs();
  syncUIToActiveRadio();
  redrawAll();
}

function syncUIToActiveRadio() {
  const radio = getActiveRadio();
  const pv = getPlaneVisibility();

  // Sync gain sliders (gain range is shared per radio)
  const minSlider = document.getElementById("min-gain");
  const maxSlider = document.getElementById("max-gain");
  if (minSlider) {
    minSlider.value = radio.minGain;
    document.getElementById("min-gain-value").textContent =
      radio.minGain + " dB";
  }
  if (maxSlider) {
    maxSlider.value = radio.maxGain;
    document.getElementById("max-gain-value").textContent =
      radio.maxGain + " dB";
  }

  // Sync plane visibility checkboxes
  const azCheck = document.getElementById("show-azimuth");
  const xzCheck = document.getElementById("show-elevation-xz");
  const yzCheck = document.getElementById("show-elevation-yz");
  if (azCheck) azCheck.checked = pv.azimuth;
  if (xzCheck) xzCheck.checked = pv.elevationXZ;
  if (yzCheck) yzCheck.checked = pv.elevationYZ;

  resetReorientControls();
}

function addRadio(name) {
  radios.push(createRadio(name || `Radio ${radios.length + 1}`));
  switchToRadio(radios.length - 1);
}

function removeRadio(index) {
  if (radios.length <= 1) return; // Must keep at least one
  if (!confirm(`Delete radio "${radios[index].name}"?`)) return;
  radios.splice(index, 1);
  if (activeRadioIndex >= radios.length) {
    activeRadioIndex = radios.length - 1;
  }
  renderRadioTabs();
  syncUIToActiveRadio();
  redrawAll();
}

function renameRadio(index, newName) {
  if (index >= 0 && index < radios.length) {
    radios[index].name = newName;
    renderRadioTabs();
  }
}

function renderRadioTabs() {
  const container = document.getElementById("radio-tabs");
  if (!container) return;

  container.innerHTML = "";

  radios.forEach((radio, i) => {
    const tab = document.createElement("button");
    tab.className = "radio-tab" + (i === activeRadioIndex ? " active" : "");
    tab.textContent = radio.name;
    tab.addEventListener("click", () => switchToRadio(i));

    // Double-click to rename
    tab.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      const input = document.createElement("input");
      input.type = "text";
      input.className = "radio-tab-input";
      input.value = radio.name;
      tab.textContent = "";
      tab.appendChild(input);
      input.focus();
      input.select();

      function finishRename() {
        const val = input.value.trim();
        if (val) renameRadio(i, val);
        else renderRadioTabs();
      }
      input.addEventListener("blur", finishRename);
      input.addEventListener("keydown", (ke) => {
        if (ke.key === "Enter") input.blur();
        if (ke.key === "Escape") {
          input.value = radio.name;
          input.blur();
        }
      });
    });

    // Right-click to remove
    tab.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      if (radios.length > 1) {
        removeRadio(i);
      }
    });

    container.appendChild(tab);
  });

  // Add button
  const addBtn = document.createElement("button");
  addBtn.className = "radio-tab radio-tab-add";
  addBtn.textContent = "+";
  addBtn.title = "Add a radio band";
  addBtn.addEventListener("click", () => {
    showAddRadioPrompt();
  });
  container.appendChild(addBtn);
}

function showAddRadioPrompt() {
  const name = prompt("Enter radio band name:", "Bluetooth");
  if (name && name.trim()) {
    addRadio(name.trim());
  }
}

// --- Antenna elements (per radio) ---

function switchToElement(index) {
  const radio = getActiveRadio();
  if (index < 0 || index >= radio.elements.length) return;
  radio.activeElementIndex = index;
  renderElementTabs();
  resetReorientControls();
  redrawAll();
}

function addElement(name) {
  const radio = getActiveRadio();
  radio.elements.push(createElement(name || `Element ${radio.elements.length + 1}`));
  switchToElement(radio.elements.length - 1);
}

function removeElement(index) {
  const radio = getActiveRadio();
  if (radio.elements.length <= 1) return; // Must keep at least one
  if (!confirm(`Delete element "${radio.elements[index].name}"?`)) return;
  radio.elements.splice(index, 1);
  if (radio.activeElementIndex >= radio.elements.length) {
    radio.activeElementIndex = radio.elements.length - 1;
  }
  renderElementTabs();
  redrawAll();
}

function renameElement(index, newName) {
  const radio = getActiveRadio();
  if (index >= 0 && index < radio.elements.length) {
    radio.elements[index].name = newName;
    renderElementTabs();
  }
}

// Rebuild the element tab strip (under the Edit Antenna label). Reflects the
// active radio's element list; switching an element updates all plane charts.
// Uses querySelectorAll so it stays correct regardless of how many bars exist.
function renderElementTabs() {
  const bars = document.querySelectorAll(".element-tab-bar");
  if (!bars.length) return;

  const radio = getActiveRadio();

  bars.forEach((container) => {
    container.innerHTML = "";

    radio.elements.forEach((element, i) => {
      const tab = document.createElement("button");
      tab.className =
        "element-tab" + (i === radio.activeElementIndex ? " active" : "");
      tab.textContent = element.name;
      tab.addEventListener("click", () => switchToElement(i));

      // Double-click to rename
      tab.addEventListener("dblclick", (e) => {
        e.stopPropagation();
        const input = document.createElement("input");
        input.type = "text";
        input.className = "element-tab-input";
        input.value = element.name;
        tab.textContent = "";
        tab.appendChild(input);
        input.focus();
        input.select();

        function finishRename() {
          const val = input.value.trim();
          if (val) renameElement(i, val);
          else renderElementTabs();
        }
        input.addEventListener("blur", finishRename);
        input.addEventListener("keydown", (ke) => {
          if (ke.key === "Enter") input.blur();
          if (ke.key === "Escape") {
            input.value = element.name;
            input.blur();
          }
        });
      });

      // Right-click to remove
      tab.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        if (radio.elements.length > 1) {
          removeElement(i);
        }
      });

      container.appendChild(tab);
    });

    // Add button
    const addBtn = document.createElement("button");
    addBtn.className = "element-tab element-tab-add";
    addBtn.textContent = "+";
    addBtn.title = "Add an antenna element";
    addBtn.addEventListener("click", () => showAddElementPrompt());
    container.appendChild(addBtn);
  });
}

function showAddElementPrompt() {
  const radio = getActiveRadio();
  const name = prompt(
    "Enter element name:",
    `Element ${radio.elements.length + 1}`,
  );
  if (name && name.trim()) {
    addElement(name.trim());
  }
}

// Initialize the application
document.addEventListener("DOMContentLoaded", () => {
  initializeEventListeners();
  renderRadioTabs();
  renderElementTabs();
  loadDefaultAntennaData();
  resizeCanvas3D();
});

function initializeEventListeners() {
  // Toolbar buttons - Edit and View toggle panes
  document.getElementById("edit-btn").addEventListener("click", () => {
    closeAllDropdowns();
    togglePane("edit-pane", "edit-btn");
  });

  document.getElementById("info-btn").addEventListener("click", () => {
    closeAllDropdowns();
    togglePane("info-pane", "info-btn");
  });

  // The copy buttons are re-rendered with the pane, so listen on the container
  document.getElementById("info-content").addEventListener("click", (e) => {
    const btn = e.target.closest(".info-copy");
    if (btn) copyAntennaInfo(btn);
  });

  document.getElementById("view-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    toggleDropdown("view-menu", "view-btn");
  });

  // Dropdown menu buttons
  document.getElementById("mount-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    toggleDropdown("mount-menu", "mount-btn");
  });

  document.getElementById("model-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    toggleDropdown("model-menu", "model-btn");
  });

  document.getElementById("orientation-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    toggleDropdown("orientation-menu", "orientation-btn");
  });

  document.getElementById("save-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    toggleDropdown("save-menu", "save-btn");
  });

  // Picking a save or export option closes its menu
  document
    .getElementById("save-menu")
    .addEventListener("click", (e) => {
      if (e.target.closest(".menu-item")) closeAllDropdowns();
    });

  // Close dropdowns when clicking outside
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".dropdown-button")) {
      closeAllDropdowns();
    }
  });

  // Open button — opens file dialog. Accepts .antstudio projects and CSV
  // pattern files; openFile() (project.js) tells them apart.
  document.getElementById("import-btn").addEventListener("click", () => {
    document.getElementById("import-file-input").click();
  });

  document
    .getElementById("import-file-input")
    .addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      openFile(file);
      e.target.value = ""; // reset so same file can be re-imported
    });

  // Save project button
  document
    .getElementById("save-project-btn")
    .addEventListener("click", saveProject);

  // Drag-and-drop import onto the whole window
  const dropOverlay = document.getElementById("drop-overlay");

  document.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropOverlay.classList.add("visible");
  });

  document.addEventListener("dragleave", (e) => {
    if (!e.relatedTarget) {
      dropOverlay.classList.remove("visible");
    }
  });

  document.addEventListener("drop", (e) => {
    e.preventDefault();
    dropOverlay.classList.remove("visible");
    const file = e.dataTransfer.files[0];
    if (!file) return;
    openFile(file);
  });

  // Export button
  document.getElementById("export-btn").addEventListener("click", exportData);

  // Zoom buttons
  document.getElementById("zoom-in-btn").addEventListener("click", () => {
    setZoom(view3D.zoom * 1.25);
  });

  document.getElementById("zoom-out-btn").addEventListener("click", () => {
    setZoom(view3D.zoom / 1.25);
  });

  // Mount type radio buttons
  document.querySelectorAll('input[name="mount-type"]').forEach((radio) => {
    radio.addEventListener("change", (e) => {
      setMountType(e.target.value);
    });
  });

  // AP model radio buttons
  document.querySelectorAll('input[name="ap-model"]').forEach((radio) => {
    radio.addEventListener("change", (e) => {
      apModel.type = e.target.value;
      redrawAll(); // the polar charts draw the model too
    });
  });

  // AP logo position radio buttons
  document
    .querySelectorAll('input[name="ap-logo-position"]')
    .forEach((radio) => {
      radio.addEventListener("change", (e) => {
        apModel.logoPosition = e.target.value;
        redrawAll();
      });
    });

  // Keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    // Don't trigger hotkeys when typing in inputs
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") {
      return;
    }

    if (e.key === "Escape") {
      // Close dropdowns first, then panes
      if (activeDropdown) {
        closeAllDropdowns();
      } else if (activePane) {
        closeAllPanes();
      }
    }
  });

  // Paste CSV buttons - read directly from clipboard
  document.querySelectorAll(".paste-btn").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      const plane = e.currentTarget.dataset.plane;
      try {
        const text = await navigator.clipboard.readText();
        if (text.trim()) {
          pastePatternFromClipboard(plane, text);
        }
      } catch (err) {
        console.error("Failed to read clipboard:", err);
      }
    });
  });

  // Paste gain-only buttons - single column, angles auto-distributed 0°-359°
  document.querySelectorAll(".paste-gain-btn").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      const plane = e.currentTarget.dataset.plane;
      try {
        const text = await navigator.clipboard.readText();
        if (text.trim()) {
          pastePatternFromClipboard(plane, text, true);
        }
      } catch (err) {
        console.error("Failed to read clipboard:", err);
      }
    });
  });

  // Trace buttons - put the canvas in trace mode (tracer.js) for this plane
  document.querySelectorAll(".trace-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      openTracer(e.currentTarget.dataset.plane);
    });
  });

  // Rotate buttons
  document.querySelectorAll(".rotate-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const plane = e.currentTarget.dataset.plane;
      const direction = e.currentTarget.dataset.direction;
      rotatePattern(plane, direction);
    });
  });

  // Flip buttons
  document.querySelectorAll(".flip-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const plane = e.currentTarget.dataset.plane;
      const axis = e.currentTarget.dataset.axis;
      flipPattern(plane, axis);
    });
  });

  // Swap buttons
  document.querySelectorAll(".swap-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const plane = e.currentTarget.dataset.plane;
      const target = e.currentTarget.dataset.target;
      swapPatterns(plane, target);
    });
  });

  // Delete buttons
  document.querySelectorAll(".delete-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const plane = e.currentTarget.dataset.plane;
      deletePattern(plane);
    });
  });

  // Reorient controls (act on the active element of the active radio)
  const reorientFrom = document.getElementById("reorient-from");
  const reorientTo = document.getElementById("reorient-to");
  const reorientApply = document.getElementById("reorient-apply");
  if (reorientFrom && reorientTo && reorientApply) {
    reorientFrom.addEventListener("change", (e) => {
      rebuildReorientToOptions(e.target.value);
      updateReorientApplyState();
    });

    reorientTo.addEventListener("change", updateReorientApplyState);

    reorientApply.addEventListener("click", () => {
      const from = reorientFrom.value;
      const to = reorientTo.value;
      if (!from || !to) return;
      const allRadios = document.getElementById("reorient-all-radios");
      reorientPatterns(from, to, allRadios && allRadios.checked);
      // Clear the selection so a second reorientation is a deliberate act
      // rather than a stale From axis.
      resetReorientControls();
    });
  }

  const autoAlignBtn = document.getElementById("auto-align-planes");
  if (autoAlignBtn) autoAlignBtn.addEventListener("click", autoAlignPlanes);

  // 3D controls
  document
    .getElementById("show-ground-plane")
    .addEventListener("change", redraw3D);

  // World/Antenna axes toggles
  document.getElementById("show-world-axes").addEventListener("change", (e) => {
    view3D.showWorldAxes = e.target.checked;
    redraw3D();
  });

  document
    .getElementById("show-antenna-axes")
    .addEventListener("change", (e) => {
      view3D.showAntennaAxes = e.target.checked;
      redraw3D();
    });

  document
    .getElementById("show-trace-images")
    .addEventListener("change", (e) => {
      view3D.showTraceImages = e.target.checked;
      redraw3D();
    });

  document
    .getElementById("show-ap-model")
    .addEventListener("change", (e) => {
      view3D.showAPModel = e.target.checked;
      redraw3D();
    });

  document
    .getElementById("show-phi-labels")
    .addEventListener("change", (e) => {
      view3D.showPhiLabels = e.target.checked;
      redrawAll();
    });

  document
    .getElementById("show-theta-labels")
    .addEventListener("change", (e) => {
      view3D.showThetaLabels = e.target.checked;
      redrawAll();
    });

  document
    .getElementById("show-zenith-labels")
    .addEventListener("change", (e) => {
      view3D.showZenithLabels = e.target.checked;
      redrawAll();
    });

  // Ground plane height slider
  document.getElementById("ground-height").addEventListener("input", (e) => {
    worldOrientation.groundPlaneZ = parseFloat(e.target.value);
    document.getElementById("ground-height-value").textContent = e.target.value;
    redraw3D();
  });

  // Downtilt slider (display-only Y-axis rotation)
  document.getElementById("view-downtilt").addEventListener("input", (e) => {
    view3D.downtilt = parseFloat(e.target.value);
    document.getElementById("view-downtilt-value").textContent = e.target.value + "°";
    redraw3D();
  });

  // Azimuth / Direction slider (display-only world Z-axis rotation)
  document.getElementById("view-azimuth-direction").addEventListener("input", (e) => {
    view3D.azimuthDirection = parseFloat(e.target.value);
    document.getElementById("view-azimuth-direction-value").textContent = e.target.value + "°";
    redraw3D();
  });

  // Roll slider (display-only local Z-axis rotation)
  document.getElementById("view-roll").addEventListener("input", (e) => {
    view3D.roll = -parseFloat(e.target.value);
    document.getElementById("view-roll-value").textContent = e.target.value + "°";
    redraw3D();
  });

  // Min gain slider
  document.getElementById("min-gain").addEventListener("input", (e) => {
    const newMin = parseInt(e.target.value);
    // Ensure min doesn't exceed max
    if (newMin >= getActiveRadio().maxGain) {
      e.target.value = getActiveRadio().maxGain - 5;
      return;
    }
    getActiveRadio().minGain = newMin;
    document.getElementById("min-gain-value").textContent = newMin + " dB";
    redrawAll();
  });

  // Max gain slider
  document.getElementById("max-gain").addEventListener("input", (e) => {
    const newMax = parseInt(e.target.value);
    // Ensure max doesn't go below min
    if (newMax <= getActiveRadio().minGain) {
      e.target.value = getActiveRadio().minGain + 5;
      return;
    }
    getActiveRadio().maxGain = newMax;
    document.getElementById("max-gain-value").textContent = newMax + " dB";
    redrawAll();
  });

  // Plane visibility checkboxes
  document.getElementById("show-azimuth").addEventListener("change", (e) => {
    getPlaneVisibility().azimuth = e.target.checked;
    redraw3D();
  });
  document
    .getElementById("show-elevation-xz")
    .addEventListener("change", (e) => {
      getPlaneVisibility().elevationXZ = e.target.checked;
      redraw3D();
    });
  document
    .getElementById("show-elevation-yz")
    .addEventListener("change", (e) => {
      getPlaneVisibility().elevationYZ = e.target.checked;
      redraw3D();
    });

  // 3D canvas mouse interaction
  const canvas3d = document.getElementById("canvas-3d");
  canvas3d.addEventListener("mousedown", start3DDrag);
  canvas3d.addEventListener("mousemove", drag3D);
  canvas3d.addEventListener("mouseup", end3DDrag);
  canvas3d.addEventListener("mouseleave", end3DDrag);
  canvas3d.addEventListener(
    "wheel",
    (e) => {
      if (traceMode.dataKey) return; // tracer.js handles it
      e.preventDefault();
      // Normalize across deltaMode: pixel (0), line (1), page (2)
      const raw =
        e.deltaMode === 1
          ? e.deltaY * 20
          : e.deltaMode === 2
            ? e.deltaY * 300
            : e.deltaY;
      const sensitivity = e.ctrlKey ? 0.015 : 0.005;
      setZoom(view3D.zoom * (1 - raw * sensitivity));
    },
    { passive: false },
  );

  // Resize handler for 3D canvas
  window.addEventListener("resize", resizeCanvas3D);
}

// Pane toggle functions
function togglePane(paneId, btnId) {
  const rightPane = document.getElementById("right-pane");
  const paneContent = document.getElementById(paneId);
  const btn = document.getElementById(btnId);

  if (paneContent.classList.contains("visible")) {
    // Close this pane
    paneContent.classList.remove("visible");
    btn.classList.remove("active");
    rightPane.classList.remove("visible");
    activePane = null;
    resizeCanvas3D();
  } else {
    // Hide any other pane content (but keep container open if switching)
    document.querySelectorAll(".pane-content.visible").forEach((pane) => {
      pane.classList.remove("visible");
    });
    document.querySelectorAll(".tool-menu .button.active").forEach((b) => {
      b.classList.remove("active");
    });

    // Open this pane
    rightPane.classList.add("visible");
    paneContent.classList.add("visible");
    btn.classList.add("active");
    activePane = paneId;

    resizeCanvas3D();

    if (paneId === "info-pane") updateInfoPane();

    // If opening edit pane, redraw polar charts
    if (paneId === "edit-pane") {
      redrawPolarCharts();
    }
  }
}

function closeAllPanes() {
  const rightPane = document.getElementById("right-pane");
  document.querySelectorAll(".pane-content.visible").forEach((pane) => {
    pane.classList.remove("visible");
  });
  document.querySelectorAll(".tool-menu .button.active").forEach((btn) => {
    btn.classList.remove("active");
  });
  rightPane.classList.remove("visible");
  activePane = null;
  resizeCanvas3D();
}

// Dropdown toggle functions
function toggleDropdown(menuId, btnId) {
  const menu = document.getElementById(menuId);
  const btn = document.getElementById(btnId);

  if (menu.classList.contains("visible")) {
    closeAllDropdowns();
  } else {
    closeAllDropdowns();
    menu.classList.add("visible");
    btn.classList.add("active");
    activeDropdown = menuId;
  }
}

function closeAllDropdowns() {
  document.querySelectorAll(".dropdown-menu.visible").forEach((menu) => {
    menu.classList.remove("visible");
  });
  document
    .querySelectorAll(".dropdown-button .button.active")
    .forEach((btn) => {
      btn.classList.remove("active");
    });
  activeDropdown = null;
}

function planeToDataKey(plane) {
  switch (plane) {
    case "azimuth":
      return "azimuth";
    case "elevation-xz":
      return "elevationXZ";
    case "elevation-yz":
      return "elevationYZ";
    default:
      return plane;
  }
}

// Inverse of planeToDataKey: data key -> the DOM string used in element ids
// (e.g. #show-elevation-xz) and data-plane attributes.
function dataKeyToPlane(dataKey) {
  switch (dataKey) {
    case "azimuth":
      return "azimuth";
    case "elevationXZ":
      return "elevation-xz";
    case "elevationYZ":
      return "elevation-yz";
    default:
      return dataKey;
  }
}

// Resize 3D canvas to fill its container
function resizeCanvas3D() {
  const canvas = document.getElementById("canvas-3d");
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width;
  canvas.height = rect.height;
  if (traceMode.dataKey) layoutTracer();
  redraw3D();
}

// CSV Parsing
function parseCSV(csvText) {
  const lines = csvText.trim().split("\n");
  const data = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Support comma, semicolon, or tab separation
    const parts = trimmed.split(/[,;\t]+/);
    if (parts.length >= 2) {
      const angle = parseFloat(parts[0]);
      const gain = parseFloat(parts[1]);
      if (!isNaN(angle) && !isNaN(gain)) {
        data.push({ angle, gain });
      }
    }
  }

  // Sort by angle
  data.sort((a, b) => a.angle - b.angle);
  return data;
}

// Parse a single column of gain values and distribute them evenly from 0° to 359°.
// The angular step is inferred from the count of values (e.g. 360 values -> 1°,
// 72 values -> 5°, 24 values -> 15°).
function parseGainColumn(csvText) {
  const lines = csvText.trim().split("\n");
  const gains = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Take the first token in case of stray trailing separators
    const first = trimmed.split(/[,;\t]+/)[0];
    const gain = parseFloat(first);
    if (!isNaN(gain)) {
      gains.push(gain);
    }
  }

  if (gains.length === 0) return [];

  const step = 360 / gains.length;
  return gains.map((gain, i) => ({ angle: i * step, gain }));
}

function pastePatternFromClipboard(plane, csvText, gainOnly = false) {
  const data = gainOnly ? parseGainColumn(csvText) : parseCSV(csvText);
  setPattern(plane, data);
}

// Replace a plane's pattern on the active element. Shared by clipboard paste
// and the tracer (tracer.js).
function setPattern(plane, data) {
  if (data.length === 0) return;

  const dataKey = planeToDataKey(plane);
  getAntennaData()[dataKey] = data;
  // Make sure plane is visible when loading new data
  getPlaneVisibility()[dataKey] = true;
  // Update checkbox to reflect visibility
  const checkboxId = `show-${plane}`;
  const checkbox = document.getElementById(checkboxId);
  if (checkbox) {
    checkbox.checked = true;
  }
  redrawAll();
}

// Apply an affine angle map to a pattern: newAngle = norm(scale * angle + offset).
// Every pattern transform funnels through here so the 0-360 / sorted-by-angle
// invariants live in exactly one place. Gains are carried across untouched, so
// the original (possibly non-uniform) sample spacing survives.
function remapAngles(data, scale, offset) {
  if (!data || data.length === 0) return [];

  const remapped = data.map((point) => {
    const newAngle = (((scale * point.angle + offset) % 360) + 360) % 360;
    return { angle: newAngle, gain: point.gain };
  });

  remapped.sort((a, b) => a.angle - b.angle);
  return remapped;
}

// Linearly interpolated gain at `angle`, wrapping around 360. Data is sorted
// by angle (remapAngles keeps that invariant).
function gainAtAngle(data, angle) {
  if (!data || data.length === 0) return null;
  if (data.length === 1) return data[0].gain;
  const a = ((angle % 360) + 360) % 360;
  for (let i = 0; i < data.length; i++) {
    const p0 = data[i];
    const p1 = data[(i + 1) % data.length];
    const a0 = p0.angle;
    let a1 = p1.angle;
    if (i === data.length - 1) a1 += 360;
    let t = a;
    if (t < a0) t += 360;
    if (t >= a0 && t <= a1) {
      return a1 === a0 ? p0.gain : p0.gain + ((t - a0) / (a1 - a0)) * (p1.gain - p0.gain);
    }
  }
  return data[0].gain;
}

// Where the principal planes cross, they sample the same direction and should
// agree. Each entry: [label, planeA, angleA, planeB, angleB] (angles per
// PLANE_BASES parameterization).
const PLANE_INTERSECTIONS = [
  ["X+", "azimuth", 0, "elevationXZ", 90],
  ["X-", "azimuth", 180, "elevationXZ", 270],
  ["Y+", "azimuth", 90, "elevationYZ", 90],
  ["Y-", "azimuth", 270, "elevationYZ", 270],
  ["Z+", "elevationXZ", 0, "elevationYZ", 0],
  ["Z-", "elevationXZ", 180, "elevationYZ", 180],
];

const PLANE_SHORT_NAMES = { azimuth: "XY", elevationXZ: "XZ", elevationYZ: "YZ" };

// Intersection mismatches for any object holding the three plane arrays.
// `count` is how many intersections had data on both sides.
function computePlaneDeltas(planes) {
  const rows = [];
  let total = 0;
  for (const [label, keyA, angA, keyB, angB] of PLANE_INTERSECTIONS) {
    const gA = gainAtAngle(planes[keyA], angA);
    const gB = gainAtAngle(planes[keyB], angB);
    if (gA === null || gB === null) continue;
    const delta = gA - gB;
    total += Math.abs(delta);
    rows.push({ label, keyA, angA, gainA: gA, keyB, angB, gainB: gB, delta });
  }
  return { rows, total, count: rows.length };
}

// The 8 angle maps a plane's own controls can reach (4 rotations, each with or
// without a mirror), as remapAngles(scale, offset) pairs. Identity first.
const PLANE_TRANSFORMS = [];
for (const scale of [1, -1]) {
  for (const offset of [0, 90, 180, 270]) PLANE_TRANSFORMS.push({ scale, offset });
}

function describeTransform({ scale, offset }) {
  const parts = [];
  if (scale === -1) parts.push("mirror (angle → −angle)");
  if (offset !== 0) parts.push(`rotate +${offset}°`);
  return parts.length ? parts.join(", then ") : "unchanged";
}

// All orderings of the three plane keys, identity first.
function planePermutations() {
  const keys = Object.keys(PLANE_BASES);
  const out = [];
  const permute = (rest, acc) => {
    if (rest.length === 0) return out.push(acc);
    rest.forEach((k, i) => permute([...rest.slice(0, i), ...rest.slice(i + 1)], [...acc, k]));
  };
  permute(keys, []);
  return out;
}

// Try every swap/rotate/mirror combination of the active element's planes
// (6 permutations x 8^3 transforms) and apply the one with the lowest total
// intersection delta. Ties go to the combo with the fewest changes. Images and
// traces follow their patterns across swaps, as with the Swap buttons.
function autoAlignPlanes() {
  const ad = getAntennaData();
  const keys = Object.keys(PLANE_BASES);
  const filled = keys.filter((k) => ad[k] && ad[k].length > 0);
  if (filled.length < 2) {
    alert("Auto-align needs patterns in at least two planes.");
    return;
  }

  const before = computePlaneDeltas(ad).total;
  let best = null;
  let tried = 0;

  for (const perm of planePermutations()) {
    // perm[i] is the source key that lands in target keys[i]
    const permChanges = perm.filter((src, i) => src !== keys[i]).length > 0 ? 1 : 0;
    for (const t0 of PLANE_TRANSFORMS) {
      for (const t1 of PLANE_TRANSFORMS) {
        for (const t2 of PLANE_TRANSFORMS) {
          const transforms = [t0, t1, t2];
          const candidate = {};
          keys.forEach((target, i) => {
            const t = transforms[i];
            candidate[target] = remapAngles(ad[perm[i]], t.scale, t.offset);
          });
          const { total, count } = computePlaneDeltas(candidate);
          tried++;
          const changes =
            permChanges +
            transforms.filter((t, i) => ad[perm[i]].length > 0 && (t.scale !== 1 || t.offset !== 0))
              .length;
          // Prefer more compared intersections, then lower total, then fewer changes
          if (
            !best ||
            count > best.count ||
            (count === best.count &&
              (total < best.total - 1e-9 ||
                (Math.abs(total - best.total) <= 1e-9 && changes < best.changes)))
          ) {
            best = { perm, transforms, candidate, total, count, changes };
          }
        }
      }
    }
  }

  // Apply: patterns, then images/traces follow the permutation
  const oldImages = { ...ad.images };
  const oldTraces = { ...ad.traces };
  const pv = getPlaneVisibility();
  keys.forEach((target, i) => {
    const src = best.perm[i];
    ad[target] = best.candidate[target];
    for (const [map, old] of [
      [ad.images, oldImages],
      [ad.traces, oldTraces],
    ]) {
      if (old[src]) map[target] = old[src];
      else delete map[target];
    }
    const t = best.transforms[i];
    transformTraceLayers(ad, target, t.scale, t.offset);
    if (ad[target].length > 0) pv[target] = true;
    const checkbox = document.getElementById(`show-${dataKeyToPlane(target)}`);
    if (checkbox) checkbox.checked = pv[target];
  });
  redrawAll();

  const steps = keys.map((target, i) => {
    const src = best.perm[i];
    const from = src === target ? "" : ` ← from ${PLANE_SHORT_NAMES[src]}`;
    return `${PLANE_SHORT_NAMES[target]}${from}: ${describeTransform(best.transforms[i])}`;
  });
  console.log(
    `[Auto-align] Tried ${tried} combos. Total |Δ| ${before.toFixed(2)} → ${best.total.toFixed(2)} dB\n  ` +
      steps.join("\n  ")
  );
}

// Rotate a pattern by 90 degrees
function rotatePattern(plane, direction, degrees = 90) {
  const dataKey = planeToDataKey(plane);
  const ad = getAntennaData();
  const data = ad[dataKey];
  if (!data || data.length === 0) return;

  const rotationAmount = direction === "cw" ? degrees : -degrees;
  ad[dataKey] = remapAngles(data, 1, rotationAmount);
  transformTraceLayers(ad, dataKey, 1, rotationAmount);

  redrawAll();
}

// Flip a pattern around an axis (mirror it)
// axis: "first" = flip around the first axis of the plane (e.g. X for XY)
//       "second" = flip around the second axis of the plane (e.g. Y for XY)
// Flipping around the first axis: angle -> (360 - angle) % 360
// Flipping around the second axis: angle -> (180 - angle + 360) % 360
function flipPattern(plane, axis) {
  const dataKey = planeToDataKey(plane);
  const ad = getAntennaData();
  const data = ad[dataKey];
  if (!data || data.length === 0) return;

  const offset = axis === "first" ? 0 : 180;
  ad[dataKey] = remapAngles(data, -1, offset);
  transformTraceLayers(ad, dataKey, -1, offset);
  redrawAll();
}

// Swap two patterns between planes
function swapPatterns(plane1, plane2) {
  const dataKey1 = planeToDataKey(plane1);
  const dataKey2 = planeToDataKey(plane2);

  // Swap the data arrays, and the images and traces that go with them
  const ad = getAntennaData();
  const tempData = ad[dataKey1];
  ad[dataKey1] = ad[dataKey2];
  ad[dataKey2] = tempData;

  for (const map of [ad.images, ad.traces]) {
    const temp = map[dataKey1];
    map[dataKey1] = map[dataKey2];
    map[dataKey2] = temp;
    if (!map[dataKey1]) delete map[dataKey1];
    if (!map[dataKey2]) delete map[dataKey2];
  }

  // Enable visibility for the target plane (plane2)
  getPlaneVisibility()[dataKey2] = true;

  // Update checkbox to reflect visibility
  const checkboxId = `show-${plane2}`;
  const checkbox = document.getElementById(checkboxId);
  if (checkbox) {
    checkbox.checked = true;
  }

  // Redraw
  redrawAll();
}

// Delete a pattern from a plane
function deletePattern(plane) {
  if (!confirm("Delete antenna pattern?")) return;
  const dataKey = planeToDataKey(plane);
  getAntennaData()[dataKey] = [];
  // The trace goes with the pattern; the image stays (remove it in the tracer)
  delete getAntennaData().traces[dataKey];
  getPlaneVisibility()[dataKey] = false;

  const checkboxId = `show-${plane}`;
  const checkbox = document.getElementById(checkboxId);
  if (checkbox) checkbox.checked = false;

  redrawAll();
}

// --- Reorient the whole antenna element ---
//
// A reorientation from one signed axis to another is a rigid rotation R of the
// antenna, so the new gain function is G'(d) = G(R-inverse d). For axis-to-axis
// moves R is a 90 degree rotation, which makes it a signed permutation matrix:
// it maps each coordinate plane onto another coordinate plane. Every new
// principal-plane cut is therefore just some old cut, re-indexed -- no
// interpolation and no resampling.

// Signed unit axes, keyed by the values used by the #reorient-from/-to options.
const AXIS_DIRECTIONS = {
  "x+": [1, 0, 0],
  "x-": [-1, 0, 0],
  "y+": [0, 1, 0],
  "y-": [0, -1, 0],
  "z+": [0, 0, 1],
  "z-": [0, 0, -1],
};

// Each stored plane is parameterized as dir(t) = cos(t)*e1 + sin(t)*e2. These
// must match the render math in redraw3D(): azimuth (t=0 -> +X, t=90 -> +Y),
// elevationXZ (t=0 -> +Z, t=90 -> +X), elevationYZ (t=0 -> +Z, t=90 -> +Y).
const PLANE_BASES = {
  azimuth: { e1: [1, 0, 0], e2: [0, 1, 0] }, // "Draw Azimuth pattern" in redraw3D()
  elevationXZ: { e1: [0, 0, 1], e2: [1, 0, 0] }, // "Draw Elevation XZ pattern"
  elevationYZ: { e1: [0, 0, 1], e2: [0, 1, 0] }, // "Draw Elevation YZ pattern"
};

function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

// 90 degree rotation about a signed unit axis, as an integer 3x3 matrix
// (row-major). Rodrigues at 90 degrees collapses to R = I + K + K*K, where K is
// the skew-symmetric matrix of the axis.
function rotation90(axis) {
  const [x, y, z] = axis;
  const K = [
    [0, -z, y],
    [z, 0, -x],
    [-y, x, 0],
  ];
  const R = [];
  for (let i = 0; i < 3; i++) {
    R.push([]);
    for (let j = 0; j < 3; j++) {
      let kk = 0;
      for (let k = 0; k < 3; k++) kk += K[i][k] * K[k][j];
      R[i].push((i === j ? 1 : 0) + K[i][j] + kk);
    }
  }
  return R;
}

// Multiply a row-major 3x3 by a column vector.
function applyMatrix3(M, v) {
  return [dot3(M[0], v), dot3(M[1], v), dot3(M[2], v)];
}

// Which coordinate plane do two signed unit axes span? Matches on axis indices
// as a set, so it always resolves to exactly one of the three stored planes.
function planeKeyForAxes(a1, a2) {
  const indices = new Set();
  for (const v of [a1, a2]) {
    for (let i = 0; i < 3; i++) if (v[i] !== 0) indices.add(i);
  }
  for (const key of Object.keys(PLANE_BASES)) {
    const basis = PLANE_BASES[key];
    const basisIndices = new Set();
    for (const v of [basis.e1, basis.e2]) {
      for (let i = 0; i < 3; i++) if (v[i] !== 0) basisIndices.add(i);
    }
    if (
      basisIndices.size === indices.size &&
      [...indices].every((i) => basisIndices.has(i))
    ) {
      return key;
    }
  }
  return null;
}

// Rewrite all three plane arrays so the pattern points from `fromKey` to
// `toKey` (both keys of AXIS_DIRECTIONS). With `allRadios`, every element of
// every radio is reoriented; otherwise only the active element.
function reorientPatterns(fromKey, toKey, allRadios) {
  const targets = allRadios
    ? radios.flatMap((radio) => radio.elements.map((element) => ({ radio, element })))
    : [{ radio: getActiveRadio(), element: getAntennaData() }];
  for (const { radio, element } of targets) {
    reorientElement(element, radio.planeVisibility, fromKey, toKey);
  }
  // Sync the View menu's plane checkboxes with the active radio.
  const pv = getPlaneVisibility();
  for (const key of Object.keys(PLANE_BASES)) {
    const checkbox = document.getElementById(`show-${dataKeyToPlane(key)}`);
    if (checkbox) checkbox.checked = pv[key];
  }
  redrawAll();
}

// Reorient one element in place. `pv` is its radio's planeVisibility.
function reorientElement(ad, pv, fromKey, toKey) {
  const from = AXIS_DIRECTIONS[fromKey];
  const to = AXIS_DIRECTIONS[toKey];
  if (!from || !to) return;

  // Same axis is a no-op; opposite axes leave the roll about the axis
  // underdetermined. The UI never offers either, this is the guard.
  if (dot3(from, to) !== 0) return;

  const axis = cross3(from, to);
  const R = rotation90(axis);
  // R is orthogonal, so R-inverse is its transpose.
  const Rinv = [
    [R[0][0], R[1][0], R[2][0]],
    [R[0][1], R[1][1], R[2][1]],
    [R[0][2], R[1][2], R[2][2]],
  ];

  // Read every source array before writing anything: the planes get shuffled,
  // so assigning in place would clobber a source another target still needs.
  const sources = {
    azimuth: ad.azimuth,
    elevationXZ: ad.elevationXZ,
    elevationYZ: ad.elevationYZ,
  };

  // Images and traces follow their patterns to the new planes, as with Swap.
  const oldImages = { ...ad.images };
  const oldTraces = { ...ad.traces };
  const layerMoves = {};

  const results = {};
  for (const targetKey of Object.keys(PLANE_BASES)) {
    const target = PLANE_BASES[targetKey];
    // Pull the target basis back through the rotation. Both results are signed
    // unit axes and orthogonal, so together they span one coordinate plane.
    const a1 = applyMatrix3(Rinv, target.e1);
    const a2 = applyMatrix3(Rinv, target.e2);

    const sourceKey = planeKeyForAxes(a1, a2);
    if (!sourceKey) continue;
    const source = PLANE_BASES[sourceKey];

    // Every dot product below is exactly 0 or +/-1.
    const c1 = dot3(a1, source.e1);
    const s1 = dot3(a1, source.e2);
    const c2 = dot3(a2, source.e1);
    const s2 = dot3(a2, source.e2);

    // The source parameter is t' = sign*t + offsetDeg, where offsetDeg is an
    // exact multiple of 90 and sign is the determinant (+1 rotation,
    // -1 reflection). Inverting that to push each stored sample forward, a
    // sample at old angle a lands at new angle sign*(a - offsetDeg).
    const offsetDeg = Math.round((Math.atan2(s1, c1) * 180) / Math.PI);
    const sign = c1 * s2 - c2 * s1;

    results[targetKey] = remapAngles(sources[sourceKey], sign, -sign * offsetDeg);
    layerMoves[targetKey] = { sourceKey, scale: sign, offset: -sign * offsetDeg };
  }

  for (const key of Object.keys(results)) {
    ad[key] = results[key];
  }

  for (const targetKey of Object.keys(PLANE_BASES)) {
    const move = layerMoves[targetKey];
    for (const [map, old] of [
      [ad.images, oldImages],
      [ad.traces, oldTraces],
    ]) {
      if (move && old[move.sourceKey]) map[targetKey] = old[move.sourceKey];
      else delete map[targetKey];
    }
    if (move) transformTraceLayers(ad, targetKey, move.scale, move.offset);
  }

  // Reveal any plane that now holds data, but never hide one: planeVisibility
  // is radio-level and shared by every element of the radio, so clearing a flag
  // would affect this element's siblings.
  for (const key of Object.keys(results)) {
    if (results[key].length > 0) pv[key] = true;
  }
}

// Human labels for the reorient dropdowns, in menu order.
const AXIS_LABELS = {
  "x+": "X+",
  "x-": "X\u2212",
  "y+": "Y+",
  "y-": "Y\u2212",
  "z+": "Z+",
  "z-": "Z\u2212",
};

// Rebuild the To menu for the given From axis, offering only the four
// perpendicular axes: the same axis is a no-op and the opposite one leaves the
// roll about the axis underdetermined.
function rebuildReorientToOptions(fromKey) {
  const toSelect = document.getElementById("reorient-to");
  if (!toSelect) return;

  toSelect.innerHTML = "";
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "To\u2026";
  toSelect.appendChild(placeholder);

  const from = AXIS_DIRECTIONS[fromKey];
  if (from) {
    for (const key of Object.keys(AXIS_DIRECTIONS)) {
      if (dot3(from, AXIS_DIRECTIONS[key]) !== 0) continue;
      const option = document.createElement("option");
      option.value = key;
      option.textContent = AXIS_LABELS[key];
      toSelect.appendChild(option);
    }
  }

  toSelect.value = "";
  toSelect.disabled = !from;
}

// Apply is live only once both axes are chosen.
function updateReorientApplyState() {
  const fromSelect = document.getElementById("reorient-from");
  const toSelect = document.getElementById("reorient-to");
  const applyBtn = document.getElementById("reorient-apply");
  if (!fromSelect || !toSelect || !applyBtn) return;
  applyBtn.disabled = !fromSelect.value || !toSelect.value;
}

// Return the control to its untouched state. Called after a successful apply
// and whenever the active element or radio changes, so the widget never shows a
// selection that belongs to something else.
function resetReorientControls() {
  const fromSelect = document.getElementById("reorient-from");
  if (fromSelect) fromSelect.value = "";
  const allRadios = document.getElementById("reorient-all-radios");
  if (allRadios) allRadios.checked = false;
  rebuildReorientToOptions("");
  updateReorientApplyState();
}

const DEFAULT_AP_CSV_PATH = "ACME_AP72I.csv";

async function loadDefaultAntennaData() {
  try {
    const response = await fetch(DEFAULT_AP_CSV_PATH, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();
    importAntennaFile(text);
    // The default AP is the starting point, not an unsaved change
    markProjectClean();
  } catch (err) {
    console.warn(`Could not load default AP data from ${DEFAULT_AP_CSV_PATH}:`, err);
  }
}

// What the Antenna Information pane shows for the active element
function getAntennaInfo() {
  const ad = getAntennaData();
  const beamwidths = [];
  for (const [key, label] of [
    ["azimuth", "Azimuth (XY)"],
    ["elevationXZ", "Elevation (XZ)"],
    ["elevationYZ", "Elevation (YZ)"],
  ]) {
    const bw = calculateBeamwidth(ad[key]);
    if (bw !== null) beamwidths.push({ key, label, value: `${bw.toFixed(1)}°` });
  }
  // Highest gain in any of the element's three planes
  const gains = [...ad.azimuth, ...ad.elevationXZ, ...ad.elevationYZ].map((p) => p.gain);
  const peakGain = gains.length ? `${Math.max(...gains).toFixed(2)} dBi` : null;
  return { peakGain, beamwidths, ...computePlaneDeltas(ad) };
}

function updateInfoPane() {
  const { peakGain, beamwidths, rows, total } = getAntennaInfo();
  const empty = '<p class="info-empty">No data</p>';
  const header = (title, section, hasData) =>
    `<div class="info-header"><h4>${title}</h4>` +
    (hasData
      ? `<button class="info-copy" data-section="${section}" title="Copy ${title.toLowerCase()} to clipboard">` +
        '<i class="bx bx-copy"></i></button><span class="info-copy-status">Copied to clipboard</span>'
      : "") +
    "</div>";

  const beamwidthRows = beamwidths.map(
    (b) =>
      `<tr><td><span class="color-indicator ${dataKeyToPlane(b.key)}"></span>${b.label}</td>` +
      `<td>${b.value}</td></tr>`
  );
  const deltaRows = rows.map(
    (r) =>
      `<tr><td class="info-axis ${r.label[0].toLowerCase()}">${r.label}</td>` +
      `<td>${PLANE_SHORT_NAMES[r.keyA]} ${r.gainA.toFixed(2)}</td>` +
      `<td>${PLANE_SHORT_NAMES[r.keyB]} ${r.gainB.toFixed(2)}</td>` +
      `<td>${r.delta.toFixed(2)} dB</td></tr>`
  );

  document.getElementById("info-content").innerHTML =
    header("Peak Gain", "peak", peakGain) +
    (peakGain ? `<table class="info-grid"><tr><td>${peakGain}</td></tr></table>` : empty) +
    header("Beamwidth (at -3 dB)", "beamwidth", beamwidthRows.length) +
    (beamwidthRows.length ? `<table class="info-grid">${beamwidthRows.join("")}</table>` : empty) +
    header("Intersection Deltas", "deltas", deltaRows.length) +
    (deltaRows.length
      ? "<table class='info-grid'><thead><tr><th>Axis</th><th>Gain A (dBi)</th><th>Gain B (dBi)</th><th>Delta</th></tr></thead>" +
        `<tbody>${deltaRows.join("")}</tbody>` +
        `<tfoot><tr><td colspan="3">Total Delta</td><td>${total.toFixed(2)} dB</td></tr></tfoot></table>`
      : empty);
}

// Copy one section, tab-separated so it pastes into a spreadsheet as columns
function copyAntennaInfo(btn) {
  const { peakGain, beamwidths, rows, total } = getAntennaInfo();
  let lines;
  if (btn.dataset.section === "peak") {
    lines = [peakGain];
  } else if (btn.dataset.section === "beamwidth") {
    lines = beamwidths.map((b) => `${b.label}\t${b.value}`);
  } else {
    lines = ["Axis\tPlane A\tGain A (dBi)\tPlane B\tGain B (dBi)\tDelta (dB)"];
    rows.forEach((r) =>
      lines.push(
        [
          r.label,
          PLANE_SHORT_NAMES[r.keyA],
          r.gainA.toFixed(2),
          PLANE_SHORT_NAMES[r.keyB],
          r.gainB.toFixed(2),
          r.delta.toFixed(2),
        ].join("\t")
      )
    );
    lines.push(`Total Delta (dB)\t${total.toFixed(2)}`);
  }

  navigator.clipboard.writeText(lines.join("\n")).then(
    () => {
      const status = btn.nextElementSibling;
      status.style.display = "inline";
      setTimeout(() => (status.style.display = "none"), 2000);
    },
    (err) => {
      console.error("Could not copy text:", err);
      alert("Failed to copy to clipboard.");
    }
  );
}

function redrawAll() {
  updateInfoPane();
  redrawPolarCharts();
  redraw3D();
}

// Resize polar chart canvases to match their display size
function resizePolarCharts() {
  const chartIds = [
    "azimuth-chart",
    "elevation-xz-chart",
    "elevation-yz-chart",
  ];
  const dpr = window.devicePixelRatio || 1;

  for (const id of chartIds) {
    const canvas = document.getElementById(id);
    if (!canvas) continue;

    const rect = canvas.getBoundingClientRect();
    const size = Math.floor(rect.width);

    if (size > 0) {
      canvas.width = size * dpr;
      canvas.height = size * dpr;
      canvas.style.width = size + "px";
      canvas.style.height = size + "px";

      const ctx = canvas.getContext("2d");
      ctx.scale(dpr, dpr);
    }
  }
}

function redrawPolarCharts() {
  resizePolarCharts();
  const ad = getAntennaData();
  // Azimuth (XY) rotates around Z axis - use Z color (blue).
  // Axis labels match the chart's drawing convention: angle=0 plots at top
  // (which is +X in physical space), angle=90 plots at left (+Y). Viewed
  // from +Z (top-down view), so the chart stays right-handed.
  drawPolarChart("azimuth-chart", ad.azimuth, axisColors.z, "Y", "X", "azimuth");
  // Elevation XZ rotates around Y axis - use Y color (green)
  drawPolarChart("elevation-xz-chart", ad.elevationXZ, axisColors.y, "X", "Z", "elevationXZ");
  // Elevation YZ rotates around X axis - use X color (red)
  drawPolarChart("elevation-yz-chart", ad.elevationYZ, axisColors.x, "Y", "Z", "elevationYZ");
}

// Projector for drawing the AP model (drawAPModel) onto a 2D polar chart.
// Model vertices use the 3D view's internal antenna-local axes, where internal
// X = physical Y and internal Y = physical X (see the pattern drawing in
// redraw3D). Each chart is an orthographic view in physical axes matching
// drawPolarChart's labels: azimuth seen from +Z (X up, Y left), XZ from +Y
// (Z up, X left), YZ from -X (Z up, Y left). Mount type and the display-only
// orientation sliders are ignored, as they are for the chart patterns.
// The returned z is depth toward the viewer, used for face sorting and logo
// culling.
function chartModelProjector(planeKind, centerX, centerY, scale) {
  return (localX, localY, localZ) => {
    const px = localY;
    const py = localX;
    const pz = localZ;
    switch (planeKind) {
      case "azimuth":
        return { x: centerX - py * scale, y: centerY - px * scale, z: pz };
      case "elevationXZ":
        return { x: centerX - px * scale, y: centerY - pz * scale, z: py };
      case "elevationYZ":
      default:
        return { x: centerX - py * scale, y: centerY - pz * scale, z: -px };
    }
  };
}

// 2D Polar Chart Drawing
function drawPolarChart(canvasId, data, color, axis1Label, axis2Label, planeKind) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;

  const ctx = canvas.getContext("2d");
  const rect = canvas.getBoundingClientRect();
  const width = rect.width;
  const height = rect.height;
  if (width === 0 || height === 0) return;

  const centerX = width / 2;
  const centerY = height / 2;
  const sphereLabelsOn =
    view3D.showPhiLabels || view3D.showThetaLabels || view3D.showZenithLabels;
  // Reserve more padding when spherical labels are visible so they don't clip.
  const chartPadding = planeKind && sphereLabelsOn ? 54 : 30;
  const maxRadius = Math.min(width, height) / 2 - chartPadding;

  // Clear canvas - light background
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);

  // Physical AP behind everything else, at the same size relative to the
  // pattern as in the 3D view (one model unit = the max gain ring)
  if (planeKind) {
    ctx.save();
    drawAPModel(
      ctx,
      chartModelProjector(planeKind, centerX, centerY, maxRadius),
    );
    ctx.restore();
  }

  const minGain = getActiveRadio().minGain;
  const maxGain = getActiveRadio().maxGain;
  const gainRange = maxGain - minGain;

  // Draw gain circles
  ctx.strokeStyle = "#ddd";
  ctx.lineWidth = 1;
  const gainSteps = 4;
  for (let i = 0; i <= gainSteps; i++) {
    const radius = (i / gainSteps) * maxRadius;
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
    ctx.stroke();

    // Label
    if (i > 0) {
      const gainValue = minGain + (i / gainSteps) * gainRange;
      ctx.fillStyle = "#999";
      ctx.font = "9px sans-serif";
      ctx.fillText(
        `${gainValue.toFixed(0)}`,
        centerX + 3,
        centerY - radius - 2,
      );
    }
  }

  // Draw angle lines every 45 degrees
  for (let angle = 0; angle < 360; angle += 45) {
    const rad = ((angle - 90) * Math.PI) / 180;
    const x = centerX + Math.cos(rad) * maxRadius;
    const y = centerY + Math.sin(rad) * maxRadius;

    ctx.strokeStyle = "#ddd";
    ctx.beginPath();
    ctx.moveTo(centerX, centerY);
    ctx.lineTo(x, y);
    ctx.stroke();
  }

  // Draw axis arrows and labels
  const axis1Color = axisColors[axis1Label.toLowerCase()];
  const axis2Color = axisColors[axis2Label.toLowerCase()];

  // Positive axis1 (left)
  ctx.strokeStyle = axis1Color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(centerX, centerY);
  ctx.lineTo(centerX - maxRadius - 3, centerY);
  ctx.stroke();
  ctx.fillStyle = axis1Color;
  ctx.font = "bold 10px sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(`+${axis1Label}`, centerX - maxRadius - 6, centerY + 4);

  // Positive axis2 (up)
  ctx.strokeStyle = axis2Color;
  ctx.beginPath();
  ctx.moveTo(centerX, centerY);
  ctx.lineTo(centerX, centerY - maxRadius - 3);
  ctx.stroke();
  ctx.fillStyle = axis2Color;
  ctx.textAlign = "center";
  ctx.fillText(`+${axis2Label}`, centerX, centerY - maxRadius - 8);

  // Draw spherical-coord labels at the four cardinal positions where data
  // angles 0/90/180/270 plot. Each plane shows only the labels relevant to it.
  if (planeKind && sphereLabelsOn) {
    const labelMaps = {
      azimuth: {
        top: { phi: "Phi 0", theta: "Theta 90" },
        left: { phi: "Phi 90", theta: "Theta 90" },
        bottom: { phi: "Phi 180", theta: "Theta 90" },
        right: { phi: "Phi 270", theta: "Theta 90" },
      },
      elevationXZ: {
        top: { theta: "Theta 0", zenith: "Zenith" },
        left: { phi: "Phi 0", theta: "Theta 90" },
        bottom: { theta: "Theta 180", zenith: "Nadir" },
        right: { phi: "Phi 180", theta: "Theta 90" },
      },
      elevationYZ: {
        top: { theta: "Theta 0", zenith: "Zenith" },
        left: { phi: "Phi 90", theta: "Theta 90" },
        bottom: { theta: "Theta 180", zenith: "Nadir" },
        right: { phi: "Phi 270", theta: "Theta 90" },
      },
    };
    const map = labelMaps[planeKind];
    if (map) {
      const lineHeight = 14;
      ctx.fillStyle = "#666";
      ctx.font = "bold 12px sans-serif";

      const positions = {
        top: { x: centerX, y: centerY - maxRadius - 22, dy: -lineHeight, align: "center" },
        right: { x: centerX + maxRadius + 6, y: centerY + 18, dy: lineHeight, align: "left" },
        bottom: { x: centerX, y: centerY + maxRadius + 22, dy: lineHeight, align: "center" },
        left: { x: centerX - maxRadius - 6, y: centerY + 18, dy: lineHeight, align: "right" },
      };

      for (const dir of ["top", "right", "bottom", "left"]) {
        const spec = map[dir];
        const lines = [];
        if (view3D.showPhiLabels && spec.phi) lines.push(spec.phi);
        if (view3D.showThetaLabels && spec.theta) lines.push(spec.theta);
        if (view3D.showZenithLabels && spec.zenith) lines.push(spec.zenith);
        if (lines.length === 0) continue;

        const p = positions[dir];
        ctx.textAlign = p.align;
        lines.forEach((line, i) => {
          ctx.fillText(line, p.x, p.y + i * p.dy);
        });
      }
    }
  }

  // Draw antenna pattern
  if (data.length > 0) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();

    for (let i = 0; i <= data.length; i++) {
      const point = data[i % data.length];
      const normalizedGain = (point.gain - minGain) / gainRange;
      const radius = Math.max(0, normalizedGain) * maxRadius;
      const rad = ((-point.angle - 90) * Math.PI) / 180;
      const x = centerX + Math.cos(rad) * radius;
      const y = centerY + Math.sin(rad) * radius;

      if (i === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }

    ctx.closePath();
    ctx.stroke();

    // Fill with transparency
    ctx.fillStyle = color + "33";
    ctx.fill();
  }
}

// 3D Coordinate Transformation Functions

// Transform a point from antenna-local coordinates to world coordinates
function antennaToWorld(localX, localY, localZ) {
  // Apply display-only roll in antenna-local frame (Z rotation) before downtilt
  const rl = (view3D.roll * Math.PI) / 180;
  let lx = localX * Math.cos(rl) - localY * Math.sin(rl);
  let ly = localX * Math.sin(rl) + localY * Math.cos(rl);
  let lz = localZ;

  // Apply display-only downtilt in antenna-local frame (X rotation) before mount rotation
  // Note: local X in code maps to visual Y on screen (axes are swapped in drawing)
  const dt = (view3D.downtilt * Math.PI) / 180;
  let dx = lx;
  let dy = ly * Math.cos(dt) - lz * Math.sin(dt);
  let dz = ly * Math.sin(dt) + lz * Math.cos(dt);
  lx = dx;
  ly = dy;
  lz = dz;

  const rx = (antennaOrientation.rotationX * Math.PI) / 180;
  const ry = (antennaOrientation.rotationY * Math.PI) / 180;
  const rz = (antennaOrientation.rotationZ * Math.PI) / 180;

  // Apply rotations: Z first, then X, then Y (Euler angles)
  // Rotation around Z axis
  let x1 = lx * Math.cos(rz) - ly * Math.sin(rz);
  let y1 = lx * Math.sin(rz) + ly * Math.cos(rz);
  let z1 = lz;

  // Rotation around X axis
  let x2 = x1;
  let y2 = y1 * Math.cos(rx) - z1 * Math.sin(rx);
  let z2 = y1 * Math.sin(rx) + z1 * Math.cos(rx);

  // Rotation around Y axis
  let x3 = x2 * Math.cos(ry) + z2 * Math.sin(ry);
  let y3 = y2;
  let z3 = -x2 * Math.sin(ry) + z2 * Math.cos(ry);

  // Apply display-only roll around world Z axis (after mount rotation)
  const roll = (view3D.azimuthDirection * Math.PI) / 180;
  let x4 = x3 * Math.cos(roll) - y3 * Math.sin(roll);
  let y4 = x3 * Math.sin(roll) + y3 * Math.cos(roll);
  let z4 = z3;

  return { x: x4, y: y4, z: z4 };
}

// Set antenna mount type preset
// Per Timo: Z-axis points "out" from mounting surface, X-axis is beam direction
function setMountType(type) {
  switch (type) {
    case "ceiling":
      // Z points down (toward floor), X is beam direction in horizontal plane
      antennaOrientation.rotationX = 180;
      antennaOrientation.rotationY = 0;
      antennaOrientation.rotationZ = 0;
      break;
    case "wall":
      // Z points horizontally out from wall, X is beam direction
      antennaOrientation.rotationX = 90;
      antennaOrientation.rotationY = 0;
      antennaOrientation.rotationZ = 0;
      break;
    case "table":
      // Z points up (toward ceiling), X is beam direction in horizontal plane
      antennaOrientation.rotationX = 0;
      antennaOrientation.rotationY = 0;
      antennaOrientation.rotationZ = 0;
      break;
    default:
      antennaOrientation.rotationX = 0;
      antennaOrientation.rotationY = 0;
      antennaOrientation.rotationZ = 0;
  }
  antennaOrientation.mountType = type;
  redraw3D();
}

// Draw AP Model
function drawAPModel(ctx, projectAntennaToScreen) {
  if (apModel.type === "none") return;

  const modelDef = apModelDefinitions[apModel.type];
  if (!modelDef) return;

  // Get or generate model geometry
  let geometry;
  if (modelDef.generate) {
    geometry = modelDef.generate();
  } else {
    geometry = {
      vertices: modelDef.vertices || [],
      faces: modelDef.faces || [],
    };
  }

  if (geometry.vertices.length === 0) return;

  // Project all vertices to screen coordinates
  const projectedVertices = geometry.vertices.map((v) => {
    return projectAntennaToScreen(v.x, v.y, v.z);
  });

  // Calculate face depths for sorting (painter's algorithm)
  const facesWithDepth = geometry.faces.map((face, index) => {
    let avgDepth = 0;
    face.indices.forEach((i) => {
      avgDepth += projectedVertices[i].z;
    });
    avgDepth /= face.indices.length;
    return { face, index, avgDepth };
  });

  // Sort faces back-to-front (smaller depth = farther away = draw first)
  facesWithDepth.sort((a, b) => a.avgDepth - b.avgDepth);

  // For convex models, average-depth sorting is unreliable for large faces
  // (e.g. the top/bottom polygons vs. the many thin side quads), so skip
  // back-facing faces instead; visible faces of a convex solid never overlap.
  let centroid = null;
  if (geometry.convex) {
    centroid = { x: 0, y: 0, z: 0 };
    for (const v of geometry.vertices) {
      centroid.x += v.x;
      centroid.y += v.y;
      centroid.z += v.z;
    }
    centroid.x /= geometry.vertices.length;
    centroid.y /= geometry.vertices.length;
    centroid.z /= geometry.vertices.length;
  }
  const isBackFace = (face) => {
    const vs = face.indices.map((i) => geometry.vertices[i]);
    // Newell's method for the face normal (antenna space, handedness-safe)
    let nx = 0, ny = 0, nz = 0, fx = 0, fy = 0, fz = 0;
    for (let i = 0; i < vs.length; i++) {
      const a = vs[i], b = vs[(i + 1) % vs.length];
      nx += (a.y - b.y) * (a.z + b.z);
      ny += (a.z - b.z) * (a.x + b.x);
      nz += (a.x - b.x) * (a.y + b.y);
      fx += a.x; fy += a.y; fz += a.z;
    }
    fx /= vs.length; fy /= vs.length; fz /= vs.length;
    // Orient the normal away from the model's centroid
    if (nx * (fx - centroid.x) + ny * (fy - centroid.y) + nz * (fz - centroid.z) < 0) {
      nx = -nx; ny = -ny; nz = -nz;
    }
    const len = Math.hypot(nx, ny, nz) || 1;
    const k = 0.01 / len;
    const p0 = projectAntennaToScreen(fx, fy, fz);
    const p1 = projectAntennaToScreen(fx + nx * k, fy + ny * k, fz + nz * k);
    return p1.z < p0.z; // normal points away from viewer
  };

  // Draw faces
  for (const { face } of facesWithDepth) {
    if (face.indices.length < 3) continue;
    if (centroid && isBackFace(face)) continue;

    ctx.beginPath();
    const firstVertex = projectedVertices[face.indices[0]];
    ctx.moveTo(firstVertex.x, firstVertex.y);

    for (let i = 1; i < face.indices.length; i++) {
      const vertex = projectedVertices[face.indices[i]];
      ctx.lineTo(vertex.x, vertex.y);
    }
    ctx.closePath();

    // Fill with face color
    ctx.fillStyle = face.color;
    ctx.fill();

    // Draw outline
    ctx.strokeStyle = apColors.outline;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Draw the face logo on top of the model faces
  drawAPLogo(ctx, projectAntennaToScreen, geometry);
}

// Draw "ACME" logo on the top face of the AP model.
// The logo lies in the local XY plane at the model's top face, with the top
// of the letters pointing toward the visual X axis.
function drawAPLogo(ctx, projectAntennaToScreen, geometry) {
  if (apModel.logoPosition === "none") return;
  if (!logoCapableModels.has(apModel.type)) return;
  if (!geometry || geometry.vertices.length === 0) return;

  // Model extents: top-face height and XY footprint
  let topZ = -Infinity;
  let maxAbsX = 0;
  let maxAbsY = 0;
  for (const v of geometry.vertices) {
    if (v.z > topZ) topZ = v.z;
    maxAbsX = Math.max(maxAbsX, Math.abs(v.x));
    maxAbsY = Math.max(maxAbsY, Math.abs(v.y));
  }
  const footprint = Math.min(maxAbsX, maxAbsY) || 0.15;
  const logoZ = topZ + 0.001; // lift slightly above the face to avoid z-fighting

  // Back-face cull: skip the logo if the top face points away from the camera.
  // Compare projected depth of a point above the face vs. one below it.
  const above = projectAntennaToScreen(0, 0, topZ + 0.05);
  const below = projectAntennaToScreen(0, 0, topZ - 0.05);
  if (above.z < below.z) return; // top face faces away from viewer

  // Glyph layout in local XY. Note: the drawing swaps local X/Y on screen
  // (see antennaToWorld), so to put the text top on the visual X axis we map
  // glyph height to local Y and the reading direction to local X.
  const glyphH = footprint * 0.25; // letter height (maps to local Y)
  const glyphW = glyphH * 0.7; // letter width (maps to local X)
  const gap = glyphW * 0.4; // spacing between letters
  const totalW = logoText.length * glyphW + (logoText.length - 1) * gap;

  // Center offset of the whole word in the reading direction
  const startV = -totalW / 2;

  // Position offset of the logo block within the face.
  // "Top/Bottom" shift along the text-height axis (the visual X axis);
  // "Left/Right" shift along the reading axis.
  const off = footprint * 0.45;
  let offHeight = 0; // toward top of letters
  let offRead = 0; // along reading direction
  switch (apModel.logoPosition) {
    case "top":
      offHeight = off;
      break;
    case "bottom":
      offHeight = -off;
      break;
    case "upperLeft":
      offHeight = off;
      offRead = off;
      break;
    case "upperRight":
      offHeight = off;
      offRead = -off;
      break;
    case "lowerLeft":
      offHeight = -off;
      offRead = off;
      break;
    case "lowerRight":
      offHeight = -off;
      offRead = -off;
      break;
    case "center":
    default:
      break;
  }

  ctx.strokeStyle = logoColor;
  ctx.lineWidth = 1.5;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  for (let c = 0; c < logoText.length; c++) {
    const glyph = logoGlyphs[logoText[c]];
    if (!glyph) continue;
    // Reading position of this glyph's left edge
    const vBase = startV + c * (glyphW + gap);

    for (const polyline of glyph) {
      ctx.beginPath();
      for (let p = 0; p < polyline.length; p++) {
        const [gx, gy] = polyline[p];
        // gy (height) → local Y so the text top points along the visual X axis;
        // gx (reading) → local X (drawing swaps local X/Y on screen).
        const localY = (gy - 0.5) * glyphH + offHeight;
        const localX = -(vBase + gx * glyphW) + offRead;
        const pt = projectAntennaToScreen(localX, localY, logoZ);
        if (p === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();
    }
  }
}

// 3D Rendering
// Decoded trace images for the 3D view, keyed by Blob. Returns null until the
// image has loaded; the 3D view redraws once it has.
const traceImageCache = new WeakMap();
function getTraceImage(blob) {
  let img = traceImageCache.get(blob);
  if (!img) {
    img = new Image();
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      URL.revokeObjectURL(url);
      redraw3D();
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
    traceImageCache.set(blob, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

// --- Camera ---
//
// The 3D view is an orthographic projection. A camera is a rotation into view
// space — (right, down, depth), depth increasing toward the viewer — plus a
// screen center and a scale (pixels per unit). `local` maps antenna-local
// coordinates to view space, `world` maps world coordinates. Both are 3x3
// rotation matrices (arrays of rows).

// Matrix of a linear function f(x, y, z) -> [a, b, c], built from its
// images of the basis vectors.
function matrixFromLinear(f) {
  const cols = [f(1, 0, 0), f(0, 1, 0), f(0, 0, 1)];
  return [0, 1, 2].map((r) => [cols[0][r], cols[1][r], cols[2][r]]);
}

function mat3Mul(A, B) {
  return [0, 1, 2].map((r) =>
    [0, 1, 2].map(
      (c) => A[r][0] * B[0][c] + A[r][1] * B[1][c] + A[r][2] * B[2][c],
    ),
  );
}

function mat3Transpose(M) {
  return [0, 1, 2].map((r) => [M[0][r], M[1][r], M[2][r]]);
}

// Quaternion [w, x, y, z] of a rotation matrix (Shepperd's method)
function mat3ToQuat(M) {
  const tr = M[0][0] + M[1][1] + M[2][2];
  let q;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    q = [s / 4, (M[2][1] - M[1][2]) / s, (M[0][2] - M[2][0]) / s, (M[1][0] - M[0][1]) / s];
  } else if (M[0][0] > M[1][1] && M[0][0] > M[2][2]) {
    const s = Math.sqrt(1 + M[0][0] - M[1][1] - M[2][2]) * 2;
    q = [(M[2][1] - M[1][2]) / s, s / 4, (M[0][1] + M[1][0]) / s, (M[0][2] + M[2][0]) / s];
  } else if (M[1][1] > M[2][2]) {
    const s = Math.sqrt(1 + M[1][1] - M[0][0] - M[2][2]) * 2;
    q = [(M[0][2] - M[2][0]) / s, (M[0][1] + M[1][0]) / s, s / 4, (M[1][2] + M[2][1]) / s];
  } else {
    const s = Math.sqrt(1 + M[2][2] - M[0][0] - M[1][1]) * 2;
    q = [(M[1][0] - M[0][1]) / s, (M[0][2] + M[2][0]) / s, (M[1][2] + M[2][1]) / s, s / 4];
  }
  return q;
}

function quatToMat3([w, x, y, z]) {
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ];
}

function quatSlerp(a, b, t) {
  let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  if (dot < 0) {
    b = b.map((v) => -v);
    dot = -dot;
  }
  let wa, wb;
  if (dot > 0.9995) {
    wa = 1 - t;
    wb = t;
  } else {
    const theta = Math.acos(dot);
    const sin = Math.sin(theta);
    wa = Math.sin((1 - t) * theta) / sin;
    wb = Math.sin(t * theta) / sin;
  }
  const q = a.map((v, i) => wa * v + wb * b[i]);
  const len = Math.hypot(...q);
  return q.map((v) => v / len);
}

// The orbit camera (view3D rotation and zoom). World Z is up on screen at
// rotationX = 0; antenna-local coordinates go through antennaToWorld().
function getOrbitCamera(width, height) {
  const camRotX = (view3D.rotationX * Math.PI) / 180;
  const camRotY = (view3D.rotationY * Math.PI) / 180;
  const world = matrixFromLinear((x, y, z) => {
    // Rotate around world Z axis (horizontal pan)
    const x1 = x * Math.cos(camRotY) - y * Math.sin(camRotY);
    const y1 = x * Math.sin(camRotY) + y * Math.cos(camRotY);
    // Rotate around X axis (vertical tilt)
    const y2 = y1 * Math.cos(camRotX) - z * Math.sin(camRotX);
    const z2 = y1 * Math.sin(camRotX) + z * Math.cos(camRotX);
    // Z maps to screen up; y2 is depth. Then turn the picture by screenRoll.
    const roll = (view3D.screenRoll * Math.PI) / 180;
    return [
      x1 * Math.cos(roll) + z2 * Math.sin(roll),
      x1 * Math.sin(roll) - z2 * Math.cos(roll),
      y2,
    ];
  });
  const antenna = matrixFromLinear((x, y, z) => {
    const w = antennaToWorld(x, y, z);
    return [w.x, w.y, w.z];
  });
  return {
    world,
    local: mat3Mul(world, antenna),
    antenna,
    centerX: width / 2,
    centerY: height / 2,
    scale: (Math.min(width, height) / 5) * view3D.zoom,
  };
}

// The camera that shows a plane exactly as the tracer does: its rotation is
// the plane's chartModelProjector() turned to the tracer's AP orientation,
// and its center and scale are where the tracer currently draws one AP model
// unit.
function getTracerCamera(dataKey) {
  const project = chartModelProjector(dataKey, 0, 0, 1);
  const tracerView = getTracerView();
  return {
    local: matrixFromLinear((x, y, z) => {
      const p = tracerView.orient(project(x, y, z));
      return [p.x, p.y, p.z];
    }),
    centerX: tracerView.centerX,
    centerY: tracerView.centerY,
    scale: tracerView.scale,
  };
}

// Blend the orbit camera toward the tracer camera (t = 0..1). Rotation is
// slerped, scale interpolated geometrically, center linearly. World layers
// keep their relation to the antenna, so they turn with it.
function blendCameras(orbit, tracer, t) {
  if (t <= 0) return orbit;
  const local = quatToMat3(
    quatSlerp(mat3ToQuat(orbit.local), mat3ToQuat(tracer.local), t),
  );
  return {
    local,
    world: mat3Mul(local, mat3Transpose(orbit.antenna)),
    centerX: orbit.centerX + (tracer.centerX - orbit.centerX) * t,
    centerY: orbit.centerY + (tracer.centerY - orbit.centerY) * t,
    scale: orbit.scale * Math.pow(tracer.scale / orbit.scale, t),
  };
}

// --- Trace mode ---
//
// Tracing happens on the studio canvas. Entering trace mode turns the camera
// onto the plane until it matches the tracer's view, fading the 3D layers
// out, then fades the tracer's layers in (the AP model stays put throughout,
// drawn identically by both). Exiting runs the same timeline backward.
//
// `progress` runs 0 (studio) .. 1 (tracer). The camera moves over the first
// TRACE_CAMERA_END of it; the tracer's layers fade in over the rest.
const TRACE_TRANSITION_MS = 700;
const TRACE_CAMERA_END = 0.75;
const traceMode = {
  dataKey: null, // plane being traced, set from enter until exit finishes
  progress: 0,
  target: 0,
  frame: null,
  onDone: null,
};

// True once the tracer is fully shown and should take canvas input
function isTracerInteractive() {
  return traceMode.dataKey !== null && traceMode.progress === 1 && traceMode.target === 1;
}

// Called by tracer.js openTracer() after it has loaded the plane's trace
function enterTraceMode(dataKey) {
  traceMode.dataKey = dataKey;
  closeAllDropdowns();
  document.body.classList.add("tracing");
  document.getElementById("edit-pane").classList.remove("visible");
  document.getElementById("trace-pane").classList.add("visible");
  animateTraceMode(1, null);
}

// Called by tracer.js closeTracer(). `onDone` runs once the studio is back.
function exitTraceMode(onDone) {
  document.getElementById("trace-pane").classList.remove("visible");
  document.getElementById("edit-pane").classList.add("visible");
  animateTraceMode(0, () => {
    traceMode.dataKey = null;
    document.body.classList.remove("tracing");
    if (onDone) onDone();
    redrawAll();
  });
}

function animateTraceMode(target, onDone) {
  traceMode.target = target;
  traceMode.onDone = onDone;
  if (traceMode.frame) return; // the running animation picks up the new target
  let last = performance.now();
  const step = (now) => {
    const delta = (now - last) / TRACE_TRANSITION_MS;
    last = now;
    const dir = Math.sign(traceMode.target - traceMode.progress);
    traceMode.progress = Math.min(1, Math.max(0, traceMode.progress + dir * delta));
    if ((dir > 0 && traceMode.progress >= traceMode.target) ||
        (dir < 0 && traceMode.progress <= traceMode.target) || dir === 0) {
      traceMode.progress = traceMode.target;
      traceMode.frame = null;
      redraw3D();
      const done = traceMode.onDone;
      traceMode.onDone = null;
      if (done) done();
      return;
    }
    redraw3D();
    traceMode.frame = requestAnimationFrame(step);
  };
  traceMode.frame = requestAnimationFrame(step);
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

// Draw the studio canvas: the 3D scene, the tracer, or a transition frame.
// Everything that repaints the canvas goes through here (the tracer too), so
// a stray redraw can never paint the wrong mode.
function redraw3D() {
  const canvas = document.getElementById("canvas-3d");
  const p = traceMode.dataKey ? traceMode.progress : 0;
  if (p > TRACE_CAMERA_END) {
    renderTracer((p - TRACE_CAMERA_END) / (1 - TRACE_CAMERA_END));
    return;
  }
  let camera = getOrbitCamera(canvas.width, canvas.height);
  window.drawViewCube?.(camera.world); // viewcube.js loads after tracer.js
  if (p > 0) {
    camera = blendCameras(
      camera,
      getTracerCamera(traceMode.dataKey),
      easeInOutCubic(p / TRACE_CAMERA_END),
    );
  }
  // 3D layers are gone by the time the camera is halfway there
  const sceneAlpha = Math.max(0, 1 - p / (TRACE_CAMERA_END / 2));
  draw3DScene(canvas, camera, sceneAlpha);
}

// Draw the 3D scene through `camera`. Every layer except the AP model is
// drawn at `sceneAlpha`.
function draw3DScene(canvas, camera, sceneAlpha) {
  const ctx = canvas.getContext("2d");
  const width = canvas.width;
  const height = canvas.height;

  // Clear canvas - light background
  ctx.fillStyle = "#fafafa";
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.globalAlpha = sceneAlpha;

  const { centerX, centerY, scale } = camera;

  const showGroundPlane = document.getElementById("show-ground-plane").checked;

  function project(M, x, y, z) {
    return {
      x: centerX + (M[0][0] * x + M[0][1] * y + M[0][2] * z) * scale,
      y: centerY + (M[1][0] * x + M[1][1] * y + M[1][2] * z) * scale,
      z: M[2][0] * x + M[2][1] * y + M[2][2] * z, // depth, toward viewer
    };
  }

  // Project world coordinates to screen
  // Physics/ISO convention: Z up, X toward viewer (down-left), Y to the right (down-right)
  function projectWorldToScreen(worldX, worldY, worldZ) {
    return project(camera.world, worldX, worldY, worldZ);
  }

  // Project antenna-local coordinates to screen
  function projectAntennaToScreen(localX, localY, localZ) {
    return project(camera.local, localX, localY, localZ);
  }

  function drawGroundAndAxes() {
    // Draw ground plane (in world coordinates, at groundPlaneZ)
    if (showGroundPlane) {
      const groundZ = worldOrientation.groundPlaneZ;
      const gridSize = 2.0;
      const gridSteps = 8;

      // Base corners (shared by the top-face fill and the outline stroke)
      const corners = [
        projectWorldToScreen(-gridSize, -gridSize, groundZ),
        projectWorldToScreen(gridSize, -gridSize, groundZ),
        projectWorldToScreen(gridSize, gridSize, groundZ),
        projectWorldToScreen(-gridSize, gridSize, groundZ),
      ];

      // Fill a light grey top-facing surface only when the camera looks down
      // onto the plane's top face (world +Z has depth toward the viewer).
      // When looking up from below, leave it transparent to see through the grid.
      if (camera.world[2][2] > 0) {
        ctx.fillStyle = "rgba(210, 210, 210, 0.18)";
        ctx.beginPath();
        ctx.moveTo(corners[0].x, corners[0].y);
        for (let i = 1; i < 4; i++) {
          ctx.lineTo(corners[i].x, corners[i].y);
        }
        ctx.closePath();
        ctx.fill();
      }

      ctx.strokeStyle = "#ddd";
      ctx.lineWidth = 1;

      for (let i = -gridSteps; i <= gridSteps; i++) {
        const t = (i / gridSteps) * gridSize;

        // Lines parallel to X axis (along Y direction)
        const p1 = projectWorldToScreen(-gridSize, t, groundZ);
        const p2 = projectWorldToScreen(gridSize, t, groundZ);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();

        // Lines parallel to Y axis (along X direction)
        const p3 = projectWorldToScreen(t, -gridSize, groundZ);
        const p4 = projectWorldToScreen(t, gridSize, groundZ);
        ctx.beginPath();
        ctx.moveTo(p3.x, p3.y);
        ctx.lineTo(p4.x, p4.y);
        ctx.stroke();
      }

      // Draw ground plane outline (reuses the corners computed above)
      ctx.strokeStyle = "#bbb";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(corners[0].x, corners[0].y);
      for (let i = 1; i < 4; i++) {
        ctx.lineTo(corners[i].x, corners[i].y);
      }
      ctx.closePath();
      ctx.stroke();
    }

    // Draw world axes (solid lines, at back corner of ground plane)
    // Physics/ISO convention: X toward viewer (down-left), Y to the right (down-right), Z up
    if (view3D.showWorldAxes) {
      const groundZ = worldOrientation.groundPlaneZ;
      const gridSize = 2.0;
      const axisLength = 1.0;

      // Position axes at back corner (-gridSize, -gridSize, groundZ)
      const cornerX = -gridSize;
      const cornerY = -gridSize;
      const origin = projectWorldToScreen(cornerX, cornerY, groundZ);

      ctx.lineWidth = 3;

      // X axis (red) - toward viewer (down-left in isometric view)
      ctx.strokeStyle = axisColors.x;
      const xEnd = projectWorldToScreen(cornerX, cornerY + axisLength, groundZ);
      ctx.beginPath();
      ctx.moveTo(origin.x, origin.y);
      ctx.lineTo(xEnd.x, xEnd.y);
      ctx.stroke();
      ctx.fillStyle = axisColors.x;
      ctx.font = "bold 12px sans-serif";
      ctx.fillText("X", xEnd.x + 8, xEnd.y + 4);

      // Y axis (green) - to the right (down-right in isometric view)
      ctx.strokeStyle = axisColors.y;
      const yEnd = projectWorldToScreen(cornerX + axisLength, cornerY, groundZ);
      ctx.beginPath();
      ctx.moveTo(origin.x, origin.y);
      ctx.lineTo(yEnd.x, yEnd.y);
      ctx.stroke();
      ctx.fillStyle = axisColors.y;
      ctx.fillText("Y", yEnd.x + 8, yEnd.y + 4);

      // Z axis (blue) - up
      ctx.strokeStyle = axisColors.z;
      const zEnd = projectWorldToScreen(cornerX, cornerY, groundZ + axisLength);
      ctx.beginPath();
      ctx.moveTo(origin.x, origin.y);
      ctx.lineTo(zEnd.x, zEnd.y);
      ctx.stroke();
      ctx.fillStyle = axisColors.z;
      ctx.fillText("Z", zEnd.x + 8, zEnd.y + 4);
    }
  }

  // Arrow direction — hoisted so drawAzimuthArrow() can close over them.
  const az = (view3D.azimuthDirection * Math.PI) / 180;
  const fwdX = Math.sin(az);
  const fwdY = -Math.cos(az);
  const sideX = Math.cos(az);
  const sideY = Math.sin(az);
  const arrowMidDist = 0.8 + 0.2 + 0.08; // axisLength + 0.2 offset + half arrowLen

  const ad = getAntennaData();
  const pv = getPlaneVisibility();
  const radio = getActiveRadio();
  const minGain = radio.minGain;
  const maxGain = radio.maxGain;
  const gainRange = maxGain - minGain;

  // Helper to convert gain to radius (0 to 1)
  function gainToRadius(gain) {
    return Math.max(0, (gain - minGain) / gainRange);
  }

  // Draw each visible plane's trace image lying in its plane, oriented as the
  // trace is applied, to check a datasheet against the AP model. The outer
  // reference circle lands on its gain's ring; other rings only line up when
  // the image's center gain is Min Gain. Multiply blending drops the images'
  // white backgrounds.
  function drawTraceImages() {
    if (!view3D.showTraceImages) return;
    // Antenna-local direction of image right (+x) and image down (+y) per plane
    const planes = [
      { key: "azimuth", right: [-1, 0, 0], down: [0, -1, 0] },
      { key: "elevationXZ", right: [0, -1, 0], down: [0, 0, -1] },
      { key: "elevationYZ", right: [-1, 0, 0], down: [0, 0, -1] },
    ];
    const origin = projectAntennaToScreen(0, 0, 0);
    for (const { key, right, down } of planes) {
      const layer = ad.images[key];
      if (!pv[key] || !layer) continue;
      const image = getTraceImage(layer.imageBlob);
      if (!image) continue;
      // Trace units (tracer canvas pixels) to antenna-local units
      const k = gainToRadius(layer.outerGain) / layer.outerCircleRadius;
      if (!(k > 0)) continue;
      const r = projectAntennaToScreen(right[0] * k, right[1] * k, right[2] * k);
      const d = projectAntennaToScreen(down[0] * k, down[1] * k, down[2] * k);
      ctx.save();
      ctx.globalAlpha = 0.6 * sceneAlpha;
      ctx.globalCompositeOperation = "multiply";
      ctx.transform(
        r.x - origin.x, r.y - origin.y,
        d.x - origin.x, d.y - origin.y,
        origin.x, origin.y,
      );
      drawTraceImage(ctx, layer, image);
      ctx.restore();
    }
  }

  // Depth-sort ground plane, arrow, and AP model together (painter's algorithm).
  // drawAPModel sorts its own faces internally; use the world-origin depth (0) as its sort key.
  // Trace images pass through the model, so they go just behind it.
  const drawables = [
    { depth: projectWorldToScreen(0, 0, worldOrientation.groundPlaneZ).z, draw: drawGroundAndAxes },
    { depth: projectWorldToScreen(fwdX * arrowMidDist, fwdY * arrowMidDist, 0).z, draw: drawAzimuthArrow },
    {
      depth: 0,
      draw: () => {
        drawTraceImages();
        // The model stays solid through trace mode transitions. When hidden
        // in the 3D view it fades in instead, to meet the tracer's preview.
        ctx.save();
        ctx.globalAlpha = view3D.showAPModel ? 1 : 1 - sceneAlpha;
        drawAPModel(ctx, projectAntennaToScreen);
        ctx.restore();
      },
    },
  ];
  drawables.sort((a, b) => a.depth - b.depth);
  for (const { draw } of drawables) draw();

  // Draw Azimuth pattern (XY plane in physics coords, Z=0)
  // Rotates around Z axis - use Z color (blue)
  if (pv.azimuth && ad.azimuth.length > 0) {
    ctx.strokeStyle = axisColors.z;
    ctx.lineWidth = 2;
    ctx.beginPath();

    for (let i = 0; i <= ad.azimuth.length; i++) {
      const point = ad.azimuth[i % ad.azimuth.length];
      const r = gainToRadius(point.gain);
      const rad = (point.angle * Math.PI) / 180;

      // Physics X-Y plane: X toward viewer, Y to right
      // Internal: X (physics) = +Y (internal), Y (physics) = +X (internal)
      const physX = r * Math.cos(rad);
      const physY = r * Math.sin(rad);
      const localX = physY; // internal X = physics Y
      const localY = physX; // internal Y = physics X
      const localZ = 0;

      const p = projectAntennaToScreen(localX, localY, localZ);

      if (i === 0) {
        ctx.moveTo(p.x, p.y);
      } else {
        ctx.lineTo(p.x, p.y);
      }
    }

    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = axisColors.z + "33";
    ctx.fill();
  }

  // Draw Elevation XZ pattern (X-Z plane in physics coords, Y=0)
  // Rotates around Y axis - use Y color (green)
  if (pv.elevationXZ && ad.elevationXZ.length > 0) {
    ctx.strokeStyle = axisColors.y;
    ctx.lineWidth = 2;
    ctx.beginPath();

    for (let i = 0; i <= ad.elevationXZ.length; i++) {
      const point = ad.elevationXZ[i % ad.elevationXZ.length];
      const r = gainToRadius(point.gain);
      const rad = (point.angle * Math.PI) / 180;

      // Physics X-Z plane: X toward viewer, Z up
      // theta=0 along +Z, theta=90 along +X (standard spherical convention)
      const physX = r * Math.sin(rad);
      const physZ = r * Math.cos(rad);
      const localX = 0; // physics Y = 0, so internal X = 0
      const localY = physX; // internal Y = physics X
      const localZ = physZ;

      const p = projectAntennaToScreen(localX, localY, localZ);

      if (i === 0) {
        ctx.moveTo(p.x, p.y);
      } else {
        ctx.lineTo(p.x, p.y);
      }
    }

    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = axisColors.y + "33";
    ctx.fill();
  }

  // Draw Elevation YZ pattern (Y-Z plane in physics coords, X=0)
  // Rotates around X axis - use X color (red)
  if (pv.elevationYZ && ad.elevationYZ.length > 0) {
    ctx.strokeStyle = axisColors.x;
    ctx.lineWidth = 2;
    ctx.beginPath();

    for (let i = 0; i <= ad.elevationYZ.length; i++) {
      const point = ad.elevationYZ[i % ad.elevationYZ.length];
      const r = gainToRadius(point.gain);
      const rad = (point.angle * Math.PI) / 180;

      // Physics Y-Z plane: Y to right, Z up
      // theta=0 along +Z, theta=90 along +Y (standard spherical convention)
      const physY = r * Math.sin(rad);
      const physZ = r * Math.cos(rad);
      const localX = physY; // internal X = physics Y
      const localY = 0; // physics X = 0, so internal Y = 0
      const localZ = physZ;

      const p = projectAntennaToScreen(localX, localY, localZ);

      if (i === 0) {
        ctx.moveTo(p.x, p.y);
      } else {
        ctx.lineTo(p.x, p.y);
      }
    }

    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = axisColors.x + "33";
    ctx.fill();
  }

  // Draw antenna axes (dashed lines, showing antenna local orientation)
  // Physics/ISO convention: X is beam direction, Y is side, Z is "out" from mount
  if (view3D.showAntennaAxes) {
    const axisLength = 0.8;
    const origin = projectAntennaToScreen(0, 0, 0);

    ctx.setLineDash([5, 3]);
    ctx.lineWidth = 2;

    // X axis (red) - beam direction (toward viewer in default orientation)
    ctx.strokeStyle = axisColors.x;
    const xEnd = projectAntennaToScreen(0, axisLength, 0);
    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y);
    ctx.lineTo(xEnd.x, xEnd.y);
    ctx.stroke();
    ctx.fillStyle = axisColors.x;
    ctx.font = "bold 12px sans-serif";
    ctx.fillText("X", xEnd.x + 8, xEnd.y + 4);

    // Y axis (green) - side (to the right in default orientation)
    ctx.strokeStyle = axisColors.y;
    const yEnd = projectAntennaToScreen(axisLength, 0, 0);
    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y);
    ctx.lineTo(yEnd.x, yEnd.y);
    ctx.stroke();
    ctx.fillStyle = axisColors.y;
    ctx.fillText("Y", yEnd.x + 8, yEnd.y + 4);

    // Z axis (blue) - "out" from mounting surface
    ctx.strokeStyle = axisColors.z;
    const zEnd = projectAntennaToScreen(0, 0, axisLength);
    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y);
    ctx.lineTo(zEnd.x, zEnd.y);
    ctx.stroke();
    ctx.fillStyle = axisColors.z;
    ctx.fillText("Z", zEnd.x + 8, zEnd.y + 4);

    ctx.setLineDash([]); // Reset to solid lines
  }

  // Draw spherical-coord labels in antenna-local coords.
  // Theta is the polar angle from +Z; phi is the azimuthal angle in the XY plane from +X.
  // In local coords, internal X = physics Y and internal Y = physics X (see pattern rendering),
  // so phi=0 (+physX) is at +localY and phi=90 (+physY) is at +localX.
  if (view3D.showPhiLabels || view3D.showThetaLabels || view3D.showZenithLabels) {
    const r = 1.3;
    const lineHeight = 14;
    ctx.fillStyle = "#666";
    ctx.font = "bold 12px sans-serif";
    ctx.textAlign = "left";

    const anchors = [
      { local: [0, 0, r], phi: null, theta: "Theta 0", zenith: "Zenith" },
      { local: [0, 0, -r], phi: null, theta: "Theta 180", zenith: "Nadir" },
      { local: [0, r, 0], phi: "Phi 0", theta: "Theta 90", zenith: null },
      { local: [r, 0, 0], phi: "Phi 90", theta: "Theta 90", zenith: null },
      { local: [0, -r, 0], phi: "Phi 180", theta: "Theta 90", zenith: null },
      { local: [-r, 0, 0], phi: "Phi 270", theta: "Theta 90", zenith: null },
    ];

    for (const a of anchors) {
      const lines = [];
      if (view3D.showPhiLabels && a.phi) lines.push(a.phi);
      if (view3D.showThetaLabels && a.theta) lines.push(a.theta);
      if (view3D.showZenithLabels && a.zenith) lines.push(a.zenith);
      if (lines.length === 0) continue;

      const pos = projectAntennaToScreen(a.local[0], a.local[1], a.local[2]);
      lines.forEach((line, i) => {
        ctx.fillText(line, pos.x + 6, pos.y + 4 + i * lineHeight);
      });
    }
  }

  // Draw azimuth north arrow (always flat on the horizontal plane, unaffected by downtilt/roll).
  // az/fwdX/fwdY/sideX/sideY are hoisted above for depth sorting.
  function drawAzimuthArrow() {
    ctx.save();
    ctx.setLineDash([]);
    ctx.globalAlpha = sceneAlpha;

    const axisLength = 0.8;
    const arrowStart = axisLength + 0.2;
    const arrowLen = 0.16;
    const tipDist = arrowStart + arrowLen;
    const baseDist = arrowStart;
    const notchDist = arrowStart + arrowLen * 0.2;
    const hw = 0.09;

    const tip = projectWorldToScreen(fwdX * tipDist, fwdY * tipDist, 0);
    const baseL = projectWorldToScreen(
      fwdX * baseDist - sideX * hw, fwdY * baseDist - sideY * hw, 0);
    const baseR = projectWorldToScreen(
      fwdX * baseDist + sideX * hw, fwdY * baseDist + sideY * hw, 0);
    const notch = projectWorldToScreen(fwdX * notchDist, fwdY * notchDist, 0);

    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(baseR.x, baseR.y);
    ctx.lineTo(notch.x, notch.y);
    ctx.lineTo(baseL.x, baseL.y);
    ctx.closePath();
    ctx.fillStyle = "#3a7fd5";
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.restore();
  }

  ctx.restore(); // sceneAlpha
}

// 3D Mouse interaction (the tracer handles the canvas in trace mode)
function start3DDrag(e) {
  if (traceMode.dataKey) return;
  // Don't start dragging if clicking on UI elements
  if (e.target.closest(".tool-menu") || e.target.closest(".right-pane")) {
    return;
  }

  if (e.shiftKey) {
    view3D.isZooming = true;
  } else {
    view3D.isDragging = true;
  }
  view3D.lastMouseX = e.clientX;
  view3D.lastMouseY = e.clientY;
}

function drag3D(e) {
  if (!view3D.isDragging && !view3D.isZooming) return;

  const deltaX = e.clientX - view3D.lastMouseX;
  const deltaY = e.clientY - view3D.lastMouseY;

  if (view3D.isZooming) {
    // Shift+drag: zoom based on vertical movement
    const zoomFactor = 1 - deltaY * 0.005;
    setZoom(view3D.zoom * zoomFactor);
  } else {
    // Normal drag: rotate
    orbitBy(deltaX, deltaY, 0.5);
  }

  view3D.lastMouseX = e.clientX;
  view3D.lastMouseY = e.clientY;
}

// Orbit by a screen drag of (dx, dy) pixels, at `speed` degrees per pixel. The
// drag is unrolled first, so it feels the same however the view is turned.
function orbitBy(dx, dy, speed) {
  const roll = (view3D.screenRoll * Math.PI) / 180;
  view3D.rotationY -= (dx * Math.cos(roll) + dy * Math.sin(roll)) * speed;
  view3D.rotationX -= (dy * Math.cos(roll) - dx * Math.sin(roll)) * speed;
  // Clamp X rotation
  view3D.rotationX = Math.max(-90, Math.min(90, view3D.rotationX));
  redraw3D();
}

function end3DDrag() {
  view3D.isDragging = false;
  view3D.isZooming = false;
}

function setZoom(newZoom) {
  view3D.zoom = Math.max(view3D.minZoom, Math.min(view3D.maxZoom, newZoom));
  redraw3D();
}

// Export functionality
// Convert legacy elevation angles (0=horizon, 90=zenith) to theta convention
// (0=zenith, 90=horizon). theta = (90 - oldAngle + 360) % 360.
function convertLegacyElevationAngles(data) {
  return data.map((point) => ({
    angle: ((90 - point.angle) % 360 + 360) % 360,
    gain: point.gain,
  })).sort((a, b) => a.angle - b.angle);
}

function importAntennaFile(text) {
  const lines = text.split("\n");
  let section = null;
  let importedMountType = null;
  let importedFormfactor = null;
  let importedLogoPosition = null;
  let importedName = null;

  // Detect format version. Files without an explicit version are legacy (v1)
  // and need elevation-angle conversion. Look for "# Format Version,N" line.
  let formatVersion = 1;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    const m = line.match(/^#\s*Format\s+Version\s*,\s*(\d+)/i);
    if (m) {
      formatVersion = parseInt(m[1], 10);
      break;
    }
  }
  const needsLegacyConversion = formatVersion < 2;

  // Detect multi-radio format by looking for "## Radio:" headers
  const isMultiRadio = lines.some((l) => l.trim().startsWith("## Radio:"));

  if (isMultiRadio) {
    // Multi-radio format
    const importedRadios = [];
    let currentRadio = null;
    let currentElement = null;
    let currentPlane = null;
    let currentLines = [];

    function flushPlane() {
      if (currentRadio && currentPlane && currentLines.length > 0) {
        let data = parseCSV(currentLines.join("\n"));
        if (
          needsLegacyConversion &&
          (currentPlane === "elevationXZ" || currentPlane === "elevationYZ")
        ) {
          data = convertLegacyElevationAngles(data);
        }
        if (data.length > 0) {
          // Files without "### Element:" headers put plane blocks directly
          // under the radio — treat them as a single implicit element.
          if (!currentElement) {
            currentElement = createElement("Element 1");
            currentRadio.elements.push(currentElement);
          }
          currentElement[currentPlane] = data;
          // Visibility is shared per radio; enable if any element has data.
          currentRadio.planeVisibility[currentPlane] = true;
        }
      }
      currentPlane = null;
      currentLines = [];
    }

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      if (line.startsWith("## Antenna Properties")) {
        flushPlane();
        section = "properties";
        currentRadio = null;
        currentElement = null;
      } else if (line.startsWith("## Radio:")) {
        flushPlane();
        section = "radio";
        const radioName = line.slice("## Radio:".length).trim();
        currentRadio = createRadio(radioName);
        currentRadio.elements = []; // populated from headers / lazily
        currentElement = null;
        importedRadios.push(currentRadio);
      } else if (/^#{2,4}\s*Element:/.test(line)) {
        flushPlane();
        const elName = line.replace(/^#{2,4}\s*Element:\s*/, "").trim();
        currentElement = createElement(
          elName ||
            `Element ${currentRadio ? currentRadio.elements.length + 1 : 1}`,
        );
        if (currentRadio) currentRadio.elements.push(currentElement);
      } else if (/^#{2,4}\s*Azimuth/.test(line)) {
        flushPlane();
        currentPlane = "azimuth";
      } else if (/^#{2,4}\s*Elevation XZ/.test(line)) {
        flushPlane();
        currentPlane = "elevationXZ";
      } else if (/^#{2,4}\s*Elevation YZ/.test(line)) {
        flushPlane();
        currentPlane = "elevationYZ";
      } else if (line.startsWith("#")) {
        // Skip other comment lines
      } else if (line.startsWith("Angle,")) {
        // Skip column header rows
      } else if (section === "properties") {
        if (line.startsWith("Name,")) {
          importedName = line.slice(5).trim();
        } else if (line.startsWith("Mounting Type,")) {
          importedMountType = line.split(",")[1]?.trim();
        } else if (line.startsWith("Formfactor,")) {
          importedFormfactor = line.split(",")[1]?.trim();
        } else if (line.startsWith("Logo Position,")) {
          importedLogoPosition = line.split(",")[1]?.trim();
        }
      } else if (currentRadio && line.startsWith("Min Gain,")) {
        const val = parseFloat(line.split(",")[1]);
        if (!isNaN(val)) currentRadio.minGain = val;
      } else if (currentRadio && line.startsWith("Max Gain,")) {
        const val = parseFloat(line.split(",")[1]);
        if (!isNaN(val)) currentRadio.maxGain = val;
      } else if (currentPlane) {
        currentLines.push(line);
      }
    }
    flushPlane();

    // Every radio must have at least one element
    for (const r of importedRadios) {
      if (r.elements.length === 0) {
        r.elements.push(createElement("Element 1"));
      }
      r.activeElementIndex = 0;
    }

    // Replace radios array
    if (importedRadios.length > 0) {
      radios.length = 0;
      importedRadios.forEach((r) => radios.push(r));
      activeRadioIndex = 0;
      renderRadioTabs();
      renderElementTabs();
    }
  } else {
    // Legacy single-radio format — import into active radio
    const sectionLines = { azimuth: [], elevationXZ: [], elevationYZ: [] };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      if (line.startsWith("## Azimuth")) {
        section = "azimuth";
      } else if (line.startsWith("## Elevation XZ")) {
        section = "elevationXZ";
      } else if (line.startsWith("## Elevation YZ")) {
        section = "elevationYZ";
      } else if (line.startsWith("## Antenna Properties")) {
        section = "properties";
      } else if (line.startsWith("#")) {
        // Skip comment lines
      } else if (line.startsWith("Angle,")) {
        // Skip column header rows
      } else if (section === "properties") {
        if (line.startsWith("Name,")) {
          importedName = line.slice(5).trim();
        } else if (line.startsWith("Mounting Type,")) {
          importedMountType = line.split(",")[1]?.trim();
        } else if (line.startsWith("Formfactor,")) {
          importedFormfactor = line.split(",")[1]?.trim();
        } else if (line.startsWith("Logo Position,")) {
          importedLogoPosition = line.split(",")[1]?.trim();
        }
      } else if (section && section !== "properties") {
        sectionLines[section].push(line);
      }
    }

    // Parse and apply plane data to active radio
    for (const [key, csvLines] of Object.entries(sectionLines)) {
      if (csvLines.length > 0) {
        let data = parseCSV(csvLines.join("\n"));
        if (
          needsLegacyConversion &&
          (key === "elevationXZ" || key === "elevationYZ")
        ) {
          data = convertLegacyElevationAngles(data);
        }
        if (data.length > 0) {
          getAntennaData()[key] = data;
          getPlaneVisibility()[key] = true;
          const planeId =
            key === "azimuth"
              ? "azimuth"
              : key === "elevationXZ"
                ? "elevation-xz"
                : "elevation-yz";
          const checkbox = document.getElementById(`show-${planeId}`);
          if (checkbox) checkbox.checked = true;
        }
      }
    }
  }

  // Restore name
  if (importedName !== null) {
    document.getElementById("antenna-name").value = importedName;
  }

  // Apply mounting type
  if (importedMountType) {
    setMountType(importedMountType);
    const r = document.querySelector(
      `input[name="mount-type"][value="${importedMountType}"]`,
    );
    if (r) r.checked = true;
  }

  // Apply formfactor by reverse-looking up the name
  if (importedFormfactor) {
    const matchedKey = Object.entries(apModelDefinitions).find(
      ([, def]) => def.name === importedFormfactor,
    )?.[0];
    if (matchedKey) {
      apModel.type = matchedKey;
      const r = document.querySelector(
        `input[name="ap-model"][value="${matchedKey}"]`,
      );
      if (r) r.checked = true;
    }
  }

  // Apply logo position
  if (importedLogoPosition) {
    apModel.logoPosition = importedLogoPosition;
    const r = document.querySelector(
      `input[name="ap-logo-position"][value="${importedLogoPosition}"]`,
    );
    if (r) r.checked = true;
  }

  renderElementTabs();
  syncUIToActiveRadio();
  redrawAll();
}

const ANTENNA_FORMAT_VERSION = 2;

// Download the CSV export. The same text is also written into .antstudio
// projects as patterns.csv (project.js).
function exportData() {
  const blob = new Blob([buildCSVExport()], { type: "text/plain" });
  downloadBlob(blob, `${getExportBaseName()}.csv`);
}

// File name (without extension) for exports: the antenna name made
// filesystem-safe, or a generic fallback.
function getExportBaseName() {
  const antennaName = document.getElementById("antenna-name").value.trim();
  return antennaName
    ? antennaName.replace(/[^a-z0-9_\-]/gi, "_")
    : "antenna-pattern";
}

function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function buildCSVExport() {
  let output = "# Antenna Pattern Export\n";
  output += "# Generated by Antenna Studio\n";
  output += `# Format Version,${ANTENNA_FORMAT_VERSION}\n\n`;

  const antennaName = document.getElementById("antenna-name").value.trim();

  output += "## Antenna Properties\n";
  if (antennaName) output += `Name,${antennaName}\n`;
  output += `Mounting Type,${antennaOrientation.mountType}\n`;
  const modelName = apModelDefinitions[apModel.type]?.name ?? apModel.type;
  output += `Formfactor,${modelName}\n`;
  output += `Logo Position,${apModel.logoPosition}\n`;

  // Serialize one element's plane blocks. `prefix` is the header level
  // ("###" for single-element radios, "####" when nested under an element).
  function writeElementPlanes(el, prefix) {
    let out = "";
    if (el.azimuth.length > 0) {
      out += `\n${prefix} Azimuth (XY Plane)\n`;
      out += "Angle,Gain(dBi)\n";
      for (const point of el.azimuth) {
        out += `${point.angle},${point.gain.toFixed(2)}\n`;
      }
    }
    if (el.elevationXZ.length > 0) {
      out += `\n${prefix} Elevation XZ Plane\n`;
      out += "Angle,Gain(dBi)\n";
      for (const point of el.elevationXZ) {
        out += `${point.angle},${point.gain.toFixed(2)}\n`;
      }
    }
    if (el.elevationYZ.length > 0) {
      out += `\n${prefix} Elevation YZ Plane\n`;
      out += "Angle,Gain(dBi)\n";
      for (const point of el.elevationYZ) {
        out += `${point.angle},${point.gain.toFixed(2)}\n`;
      }
    }
    return out;
  }

  // Export each radio
  for (const radio of radios) {
    output += `\n## Radio: ${radio.name}\n`;
    output += `Min Gain,${radio.minGain}\n`;
    output += `Max Gain,${radio.maxGain}\n`;

    if (radio.elements.length <= 1) {
      // Single element: keep the original layout (plane blocks under the radio)
      output += writeElementPlanes(radio.elements[0], "###");
    } else {
      // Multiple elements: nest each under an "### Element:" header
      for (const el of radio.elements) {
        output += `\n### Element: ${el.name}\n`;
        output += writeElementPlanes(el, "####");
      }
    }
  }

  return output;
}
