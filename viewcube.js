// The viewcube: a small cube in the lower left that turns with the orbit
// camera. Clicking a face looks at the scene from that side; dragging the cube
// orbits.
(() => {
  const SIZE = 120; // CSS pixels, matching #viewcube
  const HALF = 27; // half the cube's edge; leaves room for the axis letters

  // Degrees of orbit per pixel dragged: 1.5x the main canvas's 0.5
  const DRAG_SPEED = 0.75;
  const DRAG_THRESHOLD = 6; // pixels of movement before a click becomes a drag

  const TURN_MS = 400; // transition to a clicked face

  // In user coordinates (-X front, -Y right, Z up). `right` and `up` orient each
  // face's label as seen from outside; `view` is the camera that faces it.
  const FACES = [
    { label: "FRONT", normal: [-1, 0, 0], right: [0, -1, 0], up: [0, 0, 1], view: [0, 180] },
    { label: "BACK", normal: [1, 0, 0], right: [0, 1, 0], up: [0, 0, 1], view: [0, 0] },
    { label: "RIGHT", normal: [0, -1, 0], right: [1, 0, 0], up: [0, 0, 1], view: [0, -90] },
    { label: "LEFT", normal: [0, 1, 0], right: [-1, 0, 0], up: [0, 0, 1], view: [0, 90] },
    { label: "TOP", normal: [0, 0, 1], right: [0, -1, 0], up: [1, 0, 0], view: [-90, 180] },
    { label: "BOTTOM", normal: [0, 0, -1], right: [0, -1, 0], up: [-1, 0, 0], view: [90, 180] },
  ];

  const canvas = document.getElementById("viewcube");
  const ctx = canvas.getContext("2d");
  let worldMatrix = null;
  let visibleFaces = []; // { face, path } as last drawn
  let hovered = null;
  let press = null; // { x, y, dragging } while the pointer is down
  let pointer = null; // { offsetX, offsetY } while the pointer is over the canvas
  let turnFrame = null;

  // `M` is the camera's world matrix: internal coordinates to view space
  // (right, down, depth toward viewer). Internal X and Y are swapped from
  // the user's.
  function drawViewCube(M) {
    worldMatrix = M;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== SIZE * dpr) {
      canvas.width = canvas.height = SIZE * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, SIZE, SIZE);

    const toView = ([x, y, z]) => M.map((row) => row[0] * y + row[1] * x + row[2] * z);

    // Painter's order: what's behind the cube, the cube, what's in front
    drawAxes(toView, false);

    visibleFaces = [];
    for (const face of FACES) {
      const n = toView(face.normal);
      if (n[2] <= 0.001) continue; // facing away
      const r = toView(face.right);
      const u = toView(face.up);

      ctx.save();
      // Face coordinates: origin at its center, x right, y down, in CSS pixels
      // of an unturned face
      ctx.transform(
        r[0], r[1],
        -u[0], -u[1],
        SIZE / 2 + n[0] * HALF, SIZE / 2 + n[1] * HALF,
      );
      const path = new Path2D();
      path.rect(-HALF, -HALF, HALF * 2, HALF * 2);
      ctx.fillStyle = face === hovered ? "#cfe0fc" : "#ffffff";
      ctx.fill(path);
      ctx.strokeStyle = "#999";
      ctx.lineWidth = 1;
      ctx.stroke(path);
      ctx.fillStyle = "#555";
      ctx.font = "bold 11px Quicksand, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(face.label, 0, 0);
      visibleFaces.push({ face, path, transform: ctx.getTransform() });
      ctx.restore();
    }

    drawAxes(toView, true);
  }

  // The world axes along three edges, from the same corner as the scene's
  // (-X, -Y, bottom). Draws the lines and letters that are in front of the
  // cube (`front`) or behind it, so the faces cover the latter.
  function drawAxes(toView, front) {
    const screen = (p) => {
      const v = toView(p);
      return { x: SIZE / 2 + v[0] * HALF, y: SIZE / 2 + v[1] * HALF };
    };
    const corner = [-1, -1, -1];
    const start = screen(corner);
    // How much each axis points toward the viewer
    const depth = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((axis) => toView(axis)[2]);

    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.font = "bold 11px Quicksand, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ["x", "y", "z"].forEach((name, i) => {
      const along = (length) => corner.map((c, k) => (k === i ? c + length : c));
      ctx.strokeStyle = ctx.fillStyle = axisColors[name];

      // An edge is in front if either face beside it faces the viewer
      const edgeInFront = depth.some((d, j) => j !== i && d < -0.001);
      if (edgeInFront === front) {
        const end = screen(along(2));
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
        ctx.stroke();
      }
      // The letter is past the end of the edge, so it's also in front when
      // its axis points toward the viewer
      if ((edgeInFront || depth[i] > 0.001) === front) {
        const label = screen(along(2.45));
        ctx.fillText(name.toUpperCase(), label.x, label.y);
      }
    });
  }

  // The visible face under the pointer, or null
  function faceAt(e) {
    const dpr = window.devicePixelRatio || 1;
    const x = e.offsetX * dpr;
    const y = e.offsetY * dpr;
    const hit = visibleFaces.find(({ path, transform }) => {
      ctx.setTransform(transform);
      return ctx.isPointInPath(path, x, y);
    });
    return hit ? hit.face : null;
  }

  function setHovered(face) {
    canvas.style.cursor = face ? "pointer" : "default";
    if (face === hovered) return;
    hovered = face;
    drawViewCube(worldMatrix);
  }

  function stopTurn() {
    cancelAnimationFrame(turnFrame);
    turnFrame = null;
  }

  // Ease the orbit camera to a face, turning the short way around. Gives up if
  // anything else moves the camera meanwhile (canvas drag, view hotkeys).
  function turnTo([targetX, targetY]) {
    stopTurn();
    const startX = view3D.rotationX;
    const startY = view3D.rotationY;
    const deltaX = targetX - startX;
    const deltaY = ((((targetY - startY) % 360) + 540) % 360) - 180;
    let lastX = startX;
    let lastY = startY;
    const startTime = performance.now();
    const step = (now) => {
      if (view3D.rotationX !== lastX || view3D.rotationY !== lastY) {
        turnFrame = null;
        return;
      }
      const t = Math.min(1, Math.max(0, (now - startTime) / TURN_MS));
      const k = easeInOutCubic(t);
      view3D.rotationX = lastX = t < 1 ? startX + deltaX * k : targetX;
      view3D.rotationY = lastY = t < 1 ? startY + deltaY * k : targetY;
      redraw3D();
      turnFrame = t < 1 ? requestAnimationFrame(step) : null;
      // The cube turned under a resting pointer
      if (pointer && !press) setHovered(faceAt(pointer));
    };
    turnFrame = requestAnimationFrame(step);
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault(); // no text selection or native drag from the cube
    // Keep receiving the drag after it leaves the cube
    canvas.setPointerCapture(e.pointerId);
    stopTurn();
    press = { x: e.clientX, y: e.clientY, dragging: false };
  });

  canvas.addEventListener("pointermove", (e) => {
    pointer = { offsetX: e.offsetX, offsetY: e.offsetY };
    // The release can get lost (context menu, window switch): no button held
    // means the drag is over
    if (press && !(e.buttons & 1)) endPress();
    if (!press) {
      setHovered(faceAt(e));
      return;
    }
    const dx = e.clientX - press.x;
    const dy = e.clientY - press.y;
    if (!press.dragging) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      press.dragging = true;
      hovered = null;
      canvas.style.cursor = "grabbing";
    }
    press.x = e.clientX;
    press.y = e.clientY;
    view3D.rotationY -= dx * DRAG_SPEED;
    view3D.rotationX = Math.max(-90, Math.min(90, view3D.rotationX - dy * DRAG_SPEED));
    redraw3D();
  });

  canvas.addEventListener("pointerup", (e) => {
    if (!press) return;
    const { dragging } = press;
    press = null;
    const face = faceAt(e);
    if (!dragging && face) turnTo(face.view);
    setHovered(face);
    if (dragging) canvas.style.cursor = hovered ? "pointer" : "default";
  });

  // Drop a press without acting on it. After a normal pointerup there is
  // nothing left to drop.
  function endPress() {
    if (!press) return;
    press = null;
    canvas.style.cursor = "default";
    setHovered(null);
  }

  canvas.addEventListener("pointercancel", endPress);
  canvas.addEventListener("lostpointercapture", endPress);
  window.addEventListener("blur", endPress);
  canvas.addEventListener("pointerleave", () => {
    pointer = null;
    if (!press) setHovered(null);
  });

  window.drawViewCube = drawViewCube;
})();
