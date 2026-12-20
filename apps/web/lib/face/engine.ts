import type { Config, Human } from '@vladmandic/human';

// Everything here runs on the device. The models are served by this site, never by a CDN.
// faceres also computes age and gender internally: never read, show, store or log those values.

/** Changes with the library or model version; older templates are then enrolled again. */
export const FACE_MODEL_VERSION = 'human-3.3.6-faceres';

export interface FaceEngine {
  /** `embedding` is set only when exactly one face is in view. Throws when the frame could not be checked. */
  embed(video: HTMLVideoElement): Promise<{ faces: number; embedding: number[] | null }>;
  similarity(a: number[], b: number[]): number;
}

const TIMEOUT_MS = 30000;
const MODEL_DIR = '/models/human/';
const MODEL_FILES = ['blazeface.json', 'blazeface.bin', 'faceres.json', 'faceres.bin'];

/** Human's load() and detect() never settle when they fail inside, hence the timeout. */
async function limited<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('face engine timed out')), TIMEOUT_MS); });
  try { return await Promise.race([work, timeout]); } finally { clearTimeout(timer); }
}

const CONFIG: Partial<Config> = {
  backend: 'humangl', // WebGL2
  modelBasePath: MODEL_DIR,
  wasmPath: '/no-wasm/', // the default is a CDN
  cacheModels: false,
  cacheSensitivity: 0, // never reuse the previous frame's result
  warmup: 'none', // Human's own warm-up uses a built-in photo; warmUp() uses blank input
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

/** Compiles the shaders with blank input, so the first real check does not stall the game. */
async function warmUp(human: Human) {
  const c = document.createElement('canvas');
  c.width = 640; c.height = 480;
  c.getContext('2d')?.fillRect(0, 0, c.width, c.height);
  await human.detect(c);
  const input = human.tf.zeros([1, 224, 224, 3]);
  human.tf.dispose([input, human.models.models.faceres?.execute(input)]);
}

async function create(): Promise<FaceEngine> {
  // downloaded here first (Human then reads them from the browser cache), so a missing file is known at once
  await Promise.all(MODEL_FILES.map(async (f) => {
    const r = await fetch(MODEL_DIR + f);
    if (!r.ok) throw new Error(`face model not available: ${f}`);
    await r.arrayBuffer();
  }));
  const { Human } = await import('@vladmandic/human');
  const human = new Human(CONFIG);
  await human.load();
  if (!human.models.models.blazeface || !human.models.models.faceres) throw new Error('face models not loaded');
  // without WebGL2 each check takes seconds on the CPU and would freeze the game
  if (human.tf.getBackend() !== 'humangl') throw new Error('WebGL2 not available');
  await warmUp(human);
  return {
    async embed(video) {
      const r = await limited(human.detect(video));
      if (r.error) throw new Error('face check failed');
      if (r.face.length !== 1) return { faces: r.face.length, embedding: null };
      const embedding = r.face[0].embedding;
      if (!embedding?.length) throw new Error('face check failed');
      return { faces: 1, embedding };
    },
    similarity: (a, b) => human.match.similarity(a, b),
  };
}

let engine: Promise<FaceEngine> | null = null;

/** Downloads the library and models on the first call only; a failed load is tried again on the next call. */
export function loadFaceEngine(): Promise<FaceEngine> {
  engine ??= limited(create()).catch((e) => { engine = null; throw e; });
  return engine;
}
