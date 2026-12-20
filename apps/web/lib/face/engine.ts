import { withTimeout } from '@cognicare/shared';
import type { Config, Human } from '@vladmandic/human';

// Everything here runs on the device. The models are served by this site, never by a CDN.
// faceres also computes age and gender internally: never read, show, store or log those values.

/** Changes with the library or model version; older templates are then enrolled again. */
export const FACE_MODEL_VERSION = 'human-3.3.6-faceres';

export interface FaceEngine {
  /** `embedding` is set only when exactly one face is in view. Throws when the frame could not be checked. */
  embed(video: HTMLVideoElement): Promise<{ faces: number; embedding: number[] | null }>;
  similarity(a: number[], b: number[]): number;
  /** Runs on a blank picture, so the last camera frame and its result do not stay in memory. */
  clear(): Promise<void>;
}

const TIMEOUT_MS = 30000;
const MODEL_DIR = '/models/human/';
const MODEL_FILES = ['blazeface.json', 'blazeface.bin', 'faceres.json', 'faceres.bin'];

const CONFIG: Partial<Config> = {
  backend: 'humangl', // WebGL2
  modelBasePath: MODEL_DIR,
  wasmPath: '/no-wasm/', // the default is a CDN
  cacheModels: false,
  cacheSensitivity: 0, // never reuse the previous frame's result
  warmup: 'none', // Human's own warm-up uses a built-in photo; create() uses blank input
  debug: false,
  filter: { enabled: false },
  gesture: { enabled: false },
  body: { enabled: false },
  hand: { enabled: false },
  object: { enabled: false },
  segmentation: { enabled: false },
  face: {
    enabled: true,
    detector: { maxDetected: 3, minConfidence: 0.5, rotation: true },
    description: { enabled: true },
    mesh: { enabled: false },
    attention: { enabled: false },
    iris: { enabled: false },
    emotion: { enabled: false },
    antispoof: { enabled: false },
    liveness: { enabled: false },
  },
};

function blank(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 640; c.height = 480;
  c.getContext('2d')?.fillRect(0, 0, c.width, c.height);
  return c;
}

// Lost graphics context, or a check that never came back: nothing the engine says can be trusted until the page is reloaded.
let dead = false;
export const faceEngineDead = () => dead;

let human: Human | undefined; // one instance, also when loading is tried again

async function create(): Promise<FaceEngine> {
  // downloaded here first (Human then reads them from the browser cache), so a missing file is known at once
  await Promise.all(MODEL_FILES.map(async (f) => {
    const r = await fetch(MODEL_DIR + f);
    if (!r.ok) throw new Error(`face model not available: ${f}`);
    await r.arrayBuffer();
  }));
  const lib = await import('@vladmandic/human');
  const h = human ??= new lib.Human(CONFIG);
  await h.load();
  if (!h.models.models.blazeface || !h.models.models.faceres) throw new Error('face models not loaded');
  // without WebGL2 each check takes seconds on the CPU and would freeze the game
  if (h.tf.getBackend() !== 'humangl') throw new Error('WebGL2 not available');

  const gl = (h.tf.backend() as unknown as { getGPGPUContext(): { gl: WebGL2RenderingContext } }).getGPGPUContext().gl;
  const lost = new Promise<never>((_, reject) => {
    gl.canvas.addEventListener('webglcontextlost', () => { dead = true; reject(new Error('graphics context lost')); });
  });
  lost.catch(() => undefined);
  const assertAlive = () => {
    if (gl.isContextLost()) dead = true;
    if (dead) throw new Error('face engine stopped');
  };
  async function detect(input: HTMLVideoElement | HTMLCanvasElement) {
    assertAlive();
    let r;
    try {
      // detect() never settles if it fails inside, hence the limit
      r = await Promise.race([withTimeout(h.detect(input), TIMEOUT_MS), lost]);
    } catch (e) {
      dead = true;
      throw e;
    }
    assertAlive(); // results made while the context was going away are garbage
    return r;
  }
  // Human handles one picture at a time
  let queue: Promise<unknown> = Promise.resolve();
  function next<T>(work: () => Promise<T>): Promise<T> {
    const result = queue.then(work);
    queue = result.catch(() => undefined);
    return result;
  }

  // Compiles the shaders with blank input, so the first real check does not stall the game.
  await detect(blank());
  const input = h.tf.zeros([1, 224, 224, 3]);
  h.tf.dispose([input, h.models.models.faceres.execute(input)]);
  assertAlive();

  let used = false; // a camera picture was read since the last clear()
  return {
    embed: (video) => next(async () => {
      used = true;
      const r = await detect(video);
      if (r.error) throw new Error('face check failed');
      if (r.face.length !== 1) return { faces: r.face.length, embedding: null };
      const embedding = r.face[0].embedding;
      if (!embedding?.length) throw new Error('face check failed');
      return { faces: 1, embedding };
    }),
    similarity: (a, b) => h.match.similarity(a, b),
    clear: () => next(async () => {
      if (!used) return;
      used = false;
      await detect(blank());
    }),
  };
}

let engine: Promise<FaceEngine> | null = null;

/**
 * Downloads the library and models on the first call only; a failed load is tried again on the next call.
 * A slow load only ends the wait: the next call waits for the same load instead of starting another.
 */
export async function loadFaceEngine(): Promise<FaceEngine> {
  if (dead) throw new Error('face engine stopped');
  engine ??= create().catch((e) => { engine = null; throw e; });
  return withTimeout(engine, TIMEOUT_MS);
}
