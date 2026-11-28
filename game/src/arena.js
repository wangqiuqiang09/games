// The battle plays on one lane. Depth, camera, shields and projectiles share
// world coordinates. The illustrated actors pivot at the soles of their feet.
import * as T from '../vendor/three-r180.js';
import { battleForm } from './battle.js';

const TAU = Math.PI * 2;
const clamp = (x) => Math.max(0, Math.min(1, x));
const sine = (x) => Math.sin(Math.PI * clamp(x));
const palettes = {
  tiga: ['#89edff', '#ba94ff'],
  zero: ['#51ffcf', '#92eaff'],
  trigger: ['#ffe082', '#c38bff'],
  geed: ['#ff6683', '#70ccff'],
  forest: ['#9dffc3', '#ffcb73'],
};

function paintedTexture(draw, size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

function deckTexture(accent) {
  return paintedTexture((ctx, size) => {
    const c = size / 2;
    ctx.translate(c, c);
    const surface = ctx.createRadialGradient(-70, -90, 10, 0, 0, c);
    surface.addColorStop(0, '#566477');
    surface.addColorStop(0.82, '#374457');
    surface.addColorStop(1, '#23324a');
    ctx.fillStyle = surface;
    ctx.fillRect(-c, -c, size, size);
    function circle(r, color, width) {
      ctx.beginPath();
      ctx.arc(0, 0, r * c, 0, TAU);
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
    circle(0.94, '#1a2b40', 12);
    circle(0.94, accent, 2);
    circle(0.87, '#8f9eac', 2);
    circle(0.62, '#213040', 2);
    ctx.strokeStyle = '#253348';
    ctx.lineWidth = 2;
    for (let i = 0; i < 32; i++) {
      ctx.rotate(TAU / 32);
      ctx.beginPath();
      ctx.moveTo(0, c * 0.64);
      ctx.lineTo(0, c * 0.86);
      ctx.stroke();
      ctx.fillStyle = i % 4 ? '#a0acb8' : accent;
      ctx.fillRect(-2, c * 0.9, 4, 8);
    }
  }, 512);
}

function crescent() {
  const shape = new T.Shape();
  shape.moveTo(-0.56, -0.21);
  shape.quadraticCurveTo(-0.05, 0.68, 0.58, 0.25);
  shape.quadraticCurveTo(0.05, 0.43, -0.56, -0.21);
  return new T.ExtrudeGeometry(shape, {
    depth: 0.07,
    bevelEnabled: true,
    bevelSize: 0.02,
    bevelThickness: 0.02,
    bevelSegments: 1,
  });
}

export function createArena(host, config) {
  const renderer = new T.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: 'low-power',
  });
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
  renderer.outputColorSpace = T.SRGBColorSpace;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(39, 1, 0.1, 100);
  const actor = config.hero,
    forest = !!config.emblem;
  const [color, trim] = palettes[forest ? 'forest' : actor];
  const simple = (color, props = {}) =>
    new T.MeshBasicMaterial({ color, ...props });
  const solid = (color) =>
    new T.MeshStandardMaterial({ color, metalness: 0.32, roughness: 0.55 });
  const glow = (color, opacity) =>
    simple(color, {
      transparent: true,
      opacity,
      depthWrite: false,
      blending: T.AdditiveBlending,
    });
  function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
    const o = new T.Mesh(geometry, material);
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  }
  function group(parent, x = 0, y = 0, z = 0) {
    const o = new T.Group();
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  }
  function horizontalRing(parent, radius, thickness, material, y) {
    const ring = mesh(
      parent,
      new T.TorusGeometry(radius, thickness, 6, 64),
      material,
      0,
      y,
    );
    ring.rotation.x = Math.PI / 2;
    return ring;
  }
  scene.add(new T.HemisphereLight('#e7f5ff', '#657184', 1.8));
  const key = new T.DirectionalLight('#fff1c8', 2);
  key.position.set(-4, 7, 4);
  scene.add(key);
  const textures = new Set(),
    pending = [];
  const loader = new T.TextureLoader();
  function load(url) {
    let texture;
    pending.push(
      new Promise((resolve, reject) => {
        texture = loader.load(url, resolve, undefined, reject);
      }),
    );
    texture.colorSpace = T.SRGBColorSpace;
    textures.add(texture);
    return texture;
  }
  function emblem(symbol) {
    const tex = paintedTexture((ctx, n) => {
      ctx.font = `${n * 0.83}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(symbol, n * 0.5, n * 0.54);
    });
    textures.add(tex);
    return tex;
  }
  const bgTex = load(config.backdrop);
  const backdrop = mesh(
    scene,
    new T.PlaneGeometry(1, 1),
    simple('#e1e6ec', { map: bgTex }),
    0,
    2,
    -9,
  );
  const floorTexture = paintedTexture((ctx, n) => {
    ctx.fillStyle = 'rgba(46,65,83,.60)';
    ctx.fillRect(0, 0, n, n);
    ctx.strokeStyle = 'rgba(153,235,245,.55)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= n; i += n / 24) {
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(n, i);
      ctx.moveTo(i, 0);
      ctx.lineTo(i, n);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'destination-in';
    const fade = ctx.createRadialGradient(
      n / 2,
      n / 2,
      n * 0.18,
      n / 2,
      n / 2,
      n / 2,
    );
    fade.addColorStop(0, 'white');
    fade.addColorStop(1, 'transparent');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, n, n);
  }, 512);
  textures.add(floorTexture);
  mesh(
    scene,
    new T.PlaneGeometry(23, 23),
    simple('white', {
      map: floorTexture,
      transparent: true,
      depthWrite: false,
    }),
    0,
    -0.28,
  ).rotation.x = -Math.PI / 2;
  const deck = group(scene, 0, -0.24, 0);
  const plateTex = deckTexture(color);
  textures.add(plateTex);
  const sideMat = solid('#36465c');
  mesh(
    deck,
    new T.CylinderGeometry(4.45, 4.26, 0.24, 64),
    [sideMat, simple('white', { map: plateTex }), sideMat],
    0,
    0.1,
  );
  horizontalRing(deck, 4.37, 0.036, simple(color), 0.075);
  horizontalRing(deck, 4.27, 0.048, solid('#243449'), 0);
  const shadowTex = paintedTexture((ctx, n) => {
    const grad = ctx.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    grad.addColorStop(0, 'rgba(8,12,25,.94)');
    grad.addColorStop(0.46, 'rgba(8,12,25,.55)');
    grad.addColorStop(1, 'rgba(8,12,25,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, n, n);
  }, 64);
  textures.add(shadowTex);
  function fighter(x, z, height, width, texture, accent) {
    const root = group(scene, x, 0, z);
    const shadow = mesh(
      root,
      new T.PlaneGeometry(2.4, 1.35),
      simple('white', { map: shadowTex, transparent: true, depthWrite: false }),
      0,
      0.014,
    );
    shadow.rotation.x = -Math.PI / 2;
    const ring = horizontalRing(root, 1.02, 0.022, simple(accent), 0.02);
    const pivot = group(root);
    const body = mesh(
      pivot,
      new T.PlaneGeometry(width, height),
      simple('white', {
        map: texture,
        transparent: true,
        alphaTest: 0.07,
        side: T.DoubleSide,
      }),
      0,
      height / 2,
    );
    return { root, pivot, body, ring };
  }
  const readyTex = forest
    ? emblem(config.emblem)
    : load(`./art/combat/${actor}-ready.webp`);
  const poses = {
    ready: readyTex,
    guard: forest ? readyTex : load(`./art/combat/${actor}-guard.webp`),
    cast: forest ? readyTex : load(`./art/combat/${actor}-cast.webp`),
  };
  const hero = fighter(
    -1.78,
    0.62,
    2.96,
    forest ? 2.96 : (2.96 * 326) / 278,
    readyTex,
    color,
  );
  // Retain the silver helmet, eyes and original painted highlights. Only the
  // saturated red and violet panels of the suit change with the active form.
  const formColor = { value: 0 };
  if (!forest && (actor === 'tiga' || actor === 'trigger')) {
    hero.body.material.onBeforeCompile = (shader) => {
      shader.uniforms.formColor = formColor;
      shader.fragmentShader =
        'uniform float formColor;\n' +
        shader.fragmentShader.replace(
          '#include <map_fragment>',
          `
        #include <map_fragment>
        vec3 suit = diffuseColor.rgb;
        float red = max(0.0, suit.r - max(suit.g,suit.b));
        float violet = max(0.0, min(suit.r,suit.b) - suit.g);
        float ink = smoothstep(0.015,0.12, max(red,violet));
        float value = max(suit.r,max(suit.g,suit.b));
        vec3 dye = formColor > 0.0 ? vec3(1.0,0.07,0.09) : vec3(0.28,0.25,1.0);
        diffuseColor.rgb = mix(suit, dye*value, abs(formColor)*ink);
      `,
        );
    };
  }
  const enemyReady = forest
    ? emblem('🐻')
    : load(`./art/combat/${config.enemy}-ready.webp`);
  const enemyPoses = {
    ready: enemyReady,
    counter: forest
      ? enemyReady
      : load(`./art/combat/${config.enemy}-counter.webp`),
    recoil: forest
      ? enemyReady
      : load(`./art/combat/${config.enemy}-recoil.webp`),
  };
  const enemy = fighter(
    1.92,
    -0.6,
    3.08,
    forest ? 3.08 : (3.08 * 396) / 360,
    enemyReady,
    '#ff9b97',
  );
  const shields = Array.from({ length: 3 }, (_, i) => {
    const o = group(enemy.root, -0.94 + 0.045 * i, 0.76 + i * 0.5, 0.35);
    o.rotation.y = -0.4;
    mesh(
      o,
      new T.CylinderGeometry(0.25, 0.25, 0.09, 6),
      simple('#a9558c', { transparent: true, opacity: 0.74 }),
    ).rotation.x = Math.PI / 2;
    mesh(
      o,
      new T.TorusGeometry(0.24, 0.023, 5, 6),
      simple('#ffd4f1'),
      0,
      0,
      0.055,
    );
    return o;
  });
  const barrier = group(hero.root, 0.27, 1.15, 0.1);
  mesh(barrier, new T.SphereGeometry(1.38, 24, 16), glow('#5acaff', 0.21));
  mesh(
    barrier,
    new T.IcosahedronGeometry(1.39, 1),
    simple('#b3f8ff', {
      wireframe: true,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    }),
  );
  const projectile = mesh(
    scene,
    new T.SphereGeometry(0.16, 16, 10),
    simple('#fff2bf'),
  );
  mesh(projectile, new T.SphereGeometry(0.25, 16, 10), glow('#ff7535', 0.72));
  const beam = group(scene);
  const core = simple('#fff9df'),
    outer = glow(color, 0.72);
  for (const [radius, material] of [
    [0.105, core],
    [0.22, outer],
  ]) {
    const tube = mesh(
      beam,
      new T.CylinderGeometry(radius, radius, 1, 20),
      material,
      0,
      0.5,
    );
    tube.renderOrder = 2;
  }
  const hoops = Array.from({ length: 4 }, () => {
    const o = mesh(
      scene,
      new T.TorusGeometry(0.27, 0.035, 6, 30),
      simple(trim),
    );
    o.rotation.y = Math.PI / 2;
    return o;
  });
  const blades = [0, 1].map(() => mesh(scene, crescent(), solid('#baf7ff')));
  const impact = group(scene);
  const sparks = Array.from({ length: 14 }, (_, i) =>
    mesh(
      impact,
      new T.OctahedronGeometry(i % 3 ? 0.065 : 0.1),
      simple(i % 2 ? trim : '#fff7b4'),
    ),
  );
  const muzzle = mesh(
    scene,
    new T.SphereGeometry(0.17, 14, 10),
    simple('#fff9da'),
  );
  mesh(muzzle, new T.SphereGeometry(0.26, 14, 10), glow(color, 0.6));
  const timer = mesh(
    hero.pivot,
    new T.SphereGeometry(0.055, 12, 8),
    simple('#68efff'),
    0.01,
    1.27,
    0.04,
  );
  timer.visible = !forest;
  const entryRing = horizontalRing(
    hero.root,
    0.94,
    0.045,
    glow(color, 0.88),
    0.1,
  );
  const cross = group(scene);
  for (const angle of [-0.68, 0.68]) {
    mesh(
      cross,
      new T.CylinderGeometry(0.055, 0.08, 0.98, 9),
      simple(angle < 0 ? '#90eaff' : '#ff7dac'),
    ).rotation.z = angle;
  }
  const up = new T.Vector3(0, 1, 0),
    start = new T.Vector3(),
    end = new T.Vector3(),
    direction = new T.Vector3();
  let time = 0,
    elapsed = 0,
    lastTime = 0,
    frame = 0,
    distance = 9,
    loaded = false,
    active = false,
    disposed = false,
    lost = false;
  let effect = 'entry',
    charge = 0,
    stamp = '',
    won = false,
    isRed = false;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function resize() {
    const box = host.parentElement
      ?.querySelector('.arena, .stage-art')
      ?.getBoundingClientRect();
    if (!box) return;
    const screen = host.getBoundingClientRect();
    const w = box.width,
      h = box.height;
    if (!w || !h) return;
    renderer.setSize(screen.width, screen.height, false);
    camera.setViewOffset(
      w,
      h,
      screen.left - box.left,
      screen.top - box.top,
      screen.width,
      screen.height,
    );
    const halfFov = Math.tan((camera.fov * Math.PI) / 360);
    distance = Math.max(5, 7.45 / camera.aspect) / (2 * halfFov);
    camera.updateProjectionMatrix();
    const bgHeight = (distance + 11) * 2 * halfFov * 1.18;
    const bgRatio = bgTex.image
      ? bgTex.image.width / bgTex.image.height
      : 16 / 9;
    const coverY =
      (2 *
        Math.max(
          box.top + box.height / 2 - screen.top,
          screen.bottom - box.top - box.height / 2,
        )) /
      h;
    const coverX =
      (2 *
        Math.max(
          box.left + box.width / 2 - screen.left,
          screen.right - box.left - box.width / 2,
        )) /
      w;
    const scale =
      Math.max(
        bgHeight * coverY,
        (bgHeight * camera.aspect * coverX) / bgRatio,
      ) * 1.14;
    backdrop.scale.set(scale * bgRatio, scale, 1);
  }
  function draw() {
    const t = elapsed,
      ult = effect === 'ultimate',
      casting = effect === 'beam' || ult;
    const duration = ult ? 1.36 : 0.83,
      p = clamp(t / duration);
    const block = effect === 'shield',
      blocking = block && p < 1;
    const flying = casting && p > 0.21 && p < 0.9;
    const windup = casting ? sine(p / 0.36) : 0;
    const lunge = casting ? sine((p - 0.16) / 0.84) : 0;
    const knock = casting ? sine((p - 0.5) / 0.48) : 0;
    const entry = effect === 'entry' ? 1 - clamp(t / 0.65) : 0;
    entryRing.visible = entry > 0;
    entryRing.position.y = (1 - entry) * 3.05;
    entryRing.scale.setScalar(0.65 + entry * 0.55);
    const step = reduceMotion ? 0 : 1;
    const pulse = Math.sin(time * 2.7) * 0.015 * step;
    hero.root.position.set(
      -1.78 + 0.54 * lunge * step - 1.2 * entry * step,
      0,
      0.62 - 0.18 * lunge * step,
    );
    hero.pivot.scale.set(
      1 - pulse,
      1 + pulse - 0.1 * windup - 0.11 * (blocking ? sine(p) : 0),
      1,
    );
    hero.pivot.rotation.z =
      (-0.12 * lunge + 0.075 * windup + (blocking ? 0.1 * sine(p) : 0)) * step;
    const pose = blocking
      ? 'guard'
      : (casting && (p < 0.91 || charge === 3)) || won
        ? 'cast'
        : 'ready';
    hero.body.material.map = poses[pose];
    const retreat = won ? clamp((p - 0.62) / 0.37) : 0;
    enemy.root.position.x = 1.92 + knock * 0.48 * step + retreat * 0.9;
    enemy.pivot.rotation.z = (-0.2 * knock - 0.25 * retreat) * step;
    enemy.pivot.position.y = 0.12 * knock * step;
    enemy.pivot.scale.setScalar(1 - retreat * 0.88);
    enemy.root.visible = retreat < 1;
    enemy.body.material.map = blocking
      ? enemyPoses.counter
      : knock > 0.05 || retreat > 0
        ? enemyPoses.recoil
        : enemyPoses.ready;
    timer.visible = !forest;
    timer.position.x = pose === 'guard' ? 0.09 : 0.01;
    timer.position.y = pose === 'guard' ? 1.4 : 1.27;
    timer.scale.setScalar(isRed ? 1.35 : 1);
    timer.material.color.set(
      isRed && Math.sin(time * 11) > -0.2 ? '#ff4b54' : '#65efff',
    );
    shields.forEach((s, i) => {
      s.visible = i < 3 - charge + (casting && !ult && p < 0.54 ? 1 : 0);
      s.rotation.y = -0.4 + Math.sin(time * 1.7 + i) * 0.16;
    });
    barrier.visible = blocking && p > 0.25;
    barrier.rotation.y = time * 1.4;
    projectile.visible = blocking;
    if (blocking) {
      const f = clamp(p / 0.6);
      projectile.position.set(
        1.6 - f * 2.68 + 2.3 * clamp((p - 0.6) / 0.4),
        1.38 + sine(f) * 0.4 + 2.7 * clamp((p - 0.6) / 0.4),
        -0.4 + 0.95 * f,
      );
    }
    start.set(
      hero.root.position.x + (forest ? 0.72 : 1.08),
      1.55 + 0.11 * lunge,
      hero.root.position.z + 0.12,
    );
    end.set(enemy.root.position.x - 0.7, 1.68, enemy.root.position.z + 0.22);
    const flight = clamp((p - 0.22) / 0.32);
    const isBlade = !forest && actor === 'zero' && charge <= 2 && !ult;
    const isBolt = !forest && charge === 1 && !ult && actor !== 'zero';
    muzzle.visible = casting && p < 0.86;
    muzzle.position.copy(start);
    if (isBolt && p > 0.24) muzzle.position.lerp(end, flight);
    muzzle.scale.setScalar(0.55 + 1.3 * windup + (ult ? 0.9 : 0));
    const wide = ult ? 1.85 : 0.58 + charge * 0.22;
    beam.visible = flying && !isBlade && !isBolt;
    if (beam.visible) {
      beam.position.copy(start);
      direction.subVectors(end, start);
      beam.scale.set(wide, direction.length() * Math.max(0.01, flight), wide);
      beam.quaternion.setFromUnitVectors(up, direction.normalize());
      outer.color.set(ult && actor === 'tiga' && !forest ? '#ffc843' : color);
    }
    hoops.forEach((o, i) => {
      o.visible = beam.visible;
      o.position.lerpVectors(start, end, ((p * 2 + i * 0.24) % 1) * flight);
      o.scale.setScalar(wide * (actor === 'trigger' ? 1.6 : 1));
      o.rotation.z = time * 3;
    });
    blades.forEach((o, i) => {
      o.visible = flying && isBlade && i < charge;
      o.position.lerpVectors(start, end, flight);
      o.position.y += sine(flight) * (0.45 + i * 0.25);
      o.rotation.z = p * TAU * (i ? -2 : 2);
    });
    cross.visible = actor === 'geed' && !forest && flying && !isBolt;
    cross.position.lerpVectors(start, end, flight);
    cross.scale.setScalar(wide);
    impact.visible = casting && p > 0.5 && p < 0.98;
    impact.position.copy(end);
    const burst = clamp((p - 0.5) / 0.48);
    sparks.forEach((o, i) => {
      const a = i * 2.4;
      o.position.set(
        Math.cos(a) * burst,
        Math.sin(a) * burst + 0.22 * burst,
        Math.sin(i * 0.91) * burst * 0.5,
      );
      o.scale.setScalar((1 - burst) * (ult ? 2.1 : 1.45));
    });
    const drift =
      step * (0.2 * Math.sin(time * 0.5) + 0.08 * knock * Math.sin(p * 50));
    camera.position.set(
      drift,
      1.36 + distance * 0.26,
      distance * (1 - 0.045 * lunge * step),
    );
    camera.lookAt(0.03, 1.34, 0);
    backdrop.quaternion.copy(camera.quaternion);
    renderer.render(scene, camera);
  }
  function animate(now) {
    frame = 0;
    if (!active || disposed || lost || !loaded) return;
    const delta = lastTime ? (now - lastTime) / 1000 : 0;
    lastTime = now;
    time += delta;
    elapsed += delta;
    draw();
    frame = requestAnimationFrame(animate);
  }
  function run() {
    cancelAnimationFrame(frame);
    lastTime = 0;
    if (active && loaded && !disposed && !lost)
      frame = requestAnimationFrame(animate);
  }
  function onLost(e) {
    e.preventDefault();
    lost = true;
    host.classList.remove('live');
    run();
  }
  function onRestore() {
    lost = false;
    if (loaded) host.classList.add('live');
    run();
  }
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestore);
  const observer = new ResizeObserver(resize);
  function observeStage() {
    observer.disconnect();
    observer.observe(host);
    const area = host.parentElement?.querySelector('.arena, .stage-art');
    if (area) observer.observe(area);
    resize();
  }
  observeStage();
  Promise.all(pending)
    .then(() => {
      if (disposed) return;
      loaded = true;
      resize();
      draw();
      host.classList.add('live');
      run();
    })
    .catch(() => {
      host.classList.remove('live');
    });
  return {
    update(s) {
      observeStage();
      const b = s.battle || { charge: 0, blocks: 0, effect: '' };
      const next = `${s.phase}/${b.charge}/${b.blocks}`;
      if (next === stamp) return;
      const initial = !stamp;
      stamp = next;
      charge = b.charge;
      const form = battleForm(s);
      formColor.value = form === '强力型' ? 1 : form === '空中型' ? -1 : 0;
      won = s.phase === 'result';
      isRed = b.effect === 'shield';
      effect = won
        ? 'ultimate'
        : s.phase === 'fight' && !charge && !b.blocks
          ? 'entry'
          : b.effect;
      elapsed = initial && (charge || b.blocks) ? 2 : 0;
    },
    setActive(value) {
      if (active !== value) {
        active = value;
        run();
      }
    },
    dispose() {
      disposed = true;
      active = false;
      run();
      observer.disconnect();
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestore);
      const geometries = new Set(),
        materials = new Set();
      scene.traverse((o) => {
        if (o.geometry) geometries.add(o.geometry);
        if (o.material) for (const m of [].concat(o.material)) materials.add(m);
      });
      for (const item of [...textures, ...geometries, ...materials])
        item.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
