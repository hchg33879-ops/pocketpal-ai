import type {HuggingFaceModel, ModelFile} from './types';

// Qwen2.5-Coder, open-source GGUF files on Hugging Face (none are gated).
// One list feeds both the Vibe Code screen and the main model catalog, so the
// names, sizes and notes are the same everywhere.
export type CoderQuant = 'Q4_K_M' | 'Q3_K_M' | 'Q2_K' | 'Q2_K_XL';
export type CoderTag =
  | 'tagRecommended'
  | 'tagFaster'
  | 'tagBetter'
  | 'tagCoder'
  | 'tagHeavy'
  | 'tagSmartest'
  | 'tagExperimental';

export interface CoderOption {
  key: string;
  name: string;
  quant: CoderQuant;
  tag: CoderTag;
  author: string;
  repo: string;
  file: string;
  bytes: number;
  params: number;
}

type Family = {
  id: string;
  name: string;
  tag: CoderTag;
  author: string;
  repo: string;
  fileOf: (q: CoderQuant) => string;
  params: number;
  files: Array<[CoderQuant, number]>;
};

const qwen25 = (size: string) => (q: CoderQuant) =>
  `qwen2.5-coder-${size}-instruct-${q.toLowerCase()}.gguf`;

// Sizes are the real byte sizes reported by Hugging Face for each file.
const FAMILIES: Family[] = [
  {
    id: 'q35-4b',
    name: 'Qwen3.5-4B',
    tag: 'tagRecommended',
    author: 'bartowski',
    repo: 'bartowski/Qwen_Qwen3.5-4B-GGUF',
    fileOf: q => `Qwen_Qwen3.5-4B-${q}.gguf`,
    params: 4000000000,
    files: [['Q4_K_M', 3013027808]],
  },
  {
    id: 'q35-9b',
    name: 'Qwen3.5-9B',
    tag: 'tagBetter',
    author: 'bartowski',
    repo: 'bartowski/Qwen_Qwen3.5-9B-GGUF',
    fileOf: q => `Qwen_Qwen3.5-9B-${q}.gguf`,
    params: 9000000000,
    files: [
      ['Q4_K_M', 6169341984],
      ['Q3_K_M', 5178748960],
    ],
  },
  {
    id: 'q36-27b',
    name: 'Qwen3.6-27B',
    tag: 'tagHeavy',
    author: 'unsloth',
    repo: 'unsloth/Qwen3.6-27B-GGUF',
    fileOf: q => `Qwen3.6-27B-${q === 'Q2_K_XL' ? 'UD-Q2_K_XL' : q}.gguf`,
    params: 27000000000,
    files: [
      ['Q4_K_M', 16817244384],
      ['Q3_K_M', 13586217184],
      ['Q2_K_XL', 11849779424],
    ],
  },
  {
    id: '7b',
    name: 'Qwen2.5-Coder-7B',
    tag: 'tagCoder',
    author: 'Qwen',
    repo: 'Qwen/Qwen2.5-Coder-7B-Instruct-GGUF',
    fileOf: qwen25('7b'),
    params: 7615616512,
    files: [
      ['Q4_K_M', 4683073536],
      ['Q3_K_M', 3808391104],
    ],
  },
  {
    id: '14b',
    name: 'Qwen2.5-Coder-14B',
    tag: 'tagSmartest',
    author: 'Qwen',
    repo: 'Qwen/Qwen2.5-Coder-14B-Instruct-GGUF',
    fileOf: qwen25('14b'),
    params: 14770033664,
    files: [
      ['Q4_K_M', 8988110272],
      ['Q3_K_M', 7339203968],
      ['Q2_K', 5770497408],
    ],
  },
  {
    id: '32b',
    name: 'Qwen2.5-Coder-32B',
    tag: 'tagExperimental',
    author: 'Qwen',
    repo: 'Qwen/Qwen2.5-Coder-32B-Instruct-GGUF',
    fileOf: qwen25('32b'),
    params: 32763876352,
    files: [
      ['Q4_K_M', 19851335872],
      ['Q3_K_M', 15935047872],
      ['Q2_K', 12313098432],
    ],
  },
];

export const CODER_OPTIONS: CoderOption[] = FAMILIES.flatMap(f =>
  f.files.map(([quant, bytes]) => ({
    key:
      quant === 'Q4_K_M' ? f.id : `${f.id}-${quant.slice(0, 2).toLowerCase()}`,
    name: f.name,
    quant,
    tag: f.tag,
    author: f.author,
    repo: f.repo,
    file: f.fileOf(quant),
    bytes,
    params: f.params,
  })),
);

export const coderId = (o: CoderOption) => `${o.repo}/${o.file}`;
export const coderUrl = (o: CoderOption) =>
  `https://huggingface.co/${o.repo}/resolve/main/${o.file}`;

export const coderPair = (
  o: CoderOption,
): {hfModel: HuggingFaceModel; modelFile: ModelFile} => ({
  hfModel: {
    id: o.repo,
    author: o.author,
    url: `https://huggingface.co/${o.repo}`,
    specs: {gguf: {total: o.params}},
    siblings: [] as ModelFile[],
  } as HuggingFaceModel,
  modelFile: {rfilename: o.file, url: coderUrl(o), size: o.bytes} as ModelFile,
});
