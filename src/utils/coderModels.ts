import type {HuggingFaceModel, ModelFile} from './types';

// Qwen2.5-Coder, open-source GGUF files on Hugging Face (none are gated).
// One list feeds both the Vibe Code screen and the main model catalog, so the
// names, sizes and notes are the same everywhere.
export type CoderQuant = 'Q4_K_M' | 'Q6_K';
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
    id: 'q36-27b',
    name: 'Qwen3.6-27B',
    tag: 'tagHeavy',
    author: 'unsloth',
    repo: 'unsloth/Qwen3.6-27B-GGUF',
    fileOf: q => `Qwen3.6-27B-${q}.gguf`,
    params: 27000000000,
    files: [['Q6_K', 22523238624]],
  },
];

export const CODER_OPTIONS: CoderOption[] = FAMILIES.flatMap(f =>
  f.files.map(([quant, bytes]) => ({
    key: f.id,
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
