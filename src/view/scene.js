// Babylon engine, lights, table. Draws a frame only when something changed.
import { Engine } from '@babylonjs/core/Engines/engine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder.js';
import '@babylonjs/core/Culling/ray.js';
import { VIEW } from '../config.js';

const PLANK = 12; // table units covered by one repeat of the wood picture

function woodTexture(scene) {
  const size = 1024, tex = new DynamicTexture('wood', size, scene, true), g = tex.getContext();
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const planks = 4, h = size / planks;
  for (let p = 0; p < planks; p++) {
    const tone = 30 + rand() * 7;
    g.fillStyle = `hsl(${23 + rand() * 4} 48% ${tone}%)`;
    g.fillRect(0, p * h, size, h);
    for (let i = 0; i < 46; i++) { // grain: whole waves, so the picture repeats cleanly
      const y0 = p * h + rand() * h, amp = 1 + rand() * 5, waves = 1 + Math.floor(rand() * 2), phase = rand() * 7;
      g.strokeStyle = `hsl(22 50% ${tone + (rand() < 0.6 ? -8 : 6)}% / ${0.1 + rand() * 0.3})`;
      g.lineWidth = 0.8 + rand() * 2.4;
      g.beginPath();
      for (let x = 0; x <= size; x += 16) g.lineTo(x, Math.min(p * h + h - 2, Math.max(p * h + 2, y0 + amp * Math.sin((x / size) * waves * Math.PI * 2 + phase))));
      g.stroke();
    }
    g.fillStyle = 'rgb(20 9 4 / 0.75)';
    g.fillRect(0, p * h, size, 3);
    g.fillRect(((p * 0.37 + 0.12) % 1) * size, p * h, 3, h);
  }
  tex.wrapU = tex.wrapV = 1; // repeat
  tex.update();
  tex.anisotropicFilteringLevel = 8;
  return tex;
}

export function createStage(canvas) {
  let engine;
  try { engine = new Engine(canvas, true, { stencil: false, preserveDrawingBuffer: false, powerPreference: 'default' }, false); }
  catch (e) { throw Object.assign(new Error(`no 3D: ${e.message ?? e}`), { name: 'NoGraphics' }); }
  const scene = new Scene(engine);
  scene.clearColor = Color4.FromColor3(Color3.FromHexString(VIEW.colors.background), 1);
  scene.skipPointerMovePicking = true;
  scene.detachControl();

  const sky = new HemisphericLight('sky', new Vector3(0.2, 1, 0.1), scene);
  sky.intensity = 0.68;
  sky.diffuse = new Color3(1, 0.95, 0.86);
  sky.groundColor = new Color3(0.45, 0.36, 0.3);
  const sun = new DirectionalLight('sun', new Vector3(0.5, -1, -0.3), scene);
  sun.intensity = 0.85;
  sun.diffuse = new Color3(1, 0.9, 0.74);
  sun.autoUpdateExtends = true;
  sun.shadowMinZ = 1; // measured from the sun, which follows the group; deep enough to reach the table
  sun.shadowMaxZ = 90;
  const shadows = new ShadowGenerator(VIEW.shadowMap, sun);
  shadows.usePercentageCloserFiltering = true;
  shadows.bias = 0.002;
  shadows.normalBias = 0.02;
  shadows.darkness = 0.1;

  const table = CreateGround('table', { width: VIEW.table * 2, height: VIEW.table * 2 }, scene), wood = new StandardMaterial('wood', scene);
  wood.diffuseTexture = woodTexture(scene);
  wood.diffuseTexture.uScale = wood.diffuseTexture.vScale = (VIEW.table * 2) / PLANK;
  wood.specularColor = new Color3(0.08, 0.06, 0.04);
  wood.maxSimultaneousLights = 2;
  table.material = wood;
  table.receiveShadows = true;
  table.isPickable = false;

  const tickers = new Set();
  let dirty = 4, low = false, onFrame = null;
  const sharpen = () => engine.setHardwareScalingLevel(1 / (Math.min(window.devicePixelRatio || 1, VIEW.maxPixelRatio) * (low ? VIEW.lowScale : 1)));
  const stage = {
    engine, scene, shadows, sun, table,
    draw() { dirty = Math.max(dirty, 1); },
    onTick(f) { tickers.add(f); return () => tickers.delete(f); },
    setLow(on) { // plainer graphics for slow devices
      low = on;
      sun.shadowEnabled = !on;
      sharpen();
      stage.draw();
    },
    watch(f) { onFrame = f; }, // told after every tick: the time, and whether a frame was drawn
    follow(x, z) { // the group can wander, so the table and sun go with it
      sun.position.set(x - 22, 44, z + 13);
      // whole planks at a time, so the wood never slides under the bugs
      table.position.x = Math.round(x / PLANK) * PLANK;
      table.position.z = Math.round(z / PLANK) * PLANK;
    },
    dispose() {
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', stage.draw);
      engine.stopRenderLoop();
      scene.dispose();
      engine.dispose();
    },
  };
  stage.follow(0, 0);
  sharpen();
  const resize = () => { sharpen(); engine.resize(); stage.draw(); };
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', stage.draw);
  engine.onContextRestoredObservable.add(stage.draw);
  engine.runRenderLoop(() => {
    const now = performance.now();
    for (const f of [...tickers]) f(now);
    const drawn = dirty > 0 && !!scene.activeCamera;
    if (drawn) {
      scene.render();
      if (scene.isReady()) dirty--; // shaders may still be compiling
    }
    onFrame?.(now, drawn);
  });
  return stage;
}
