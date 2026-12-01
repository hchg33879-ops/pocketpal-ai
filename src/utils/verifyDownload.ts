import * as RNFS from '@dr.pogodin/react-native-fs';

import {getSHA256Hash} from './index';
import type {Model} from './types';

// Where the expected SHA-256 of a Hugging Face file comes from: the repo's own
// file listing (lfs.oid is the SHA-256 of the file's content).
const repoAndFile = (model: Model): {repo: string; file: string} | null => {
  const parts = model.id.split('/');
  if (parts.length < 3) {
    return null;
  }
  const repo = model.hfModel?.id ?? `${parts[0]}/${parts[1]}`;
  const file = model.hfModelFile?.rfilename ?? parts.slice(2).join('/');
  return {repo, file};
};

export async function fetchExpectedSha256(
  model: Model,
): Promise<string | null> {
  const known = model.hfModelFile?.lfs?.oid;
  if (known && /^[0-9a-f]{64}$/i.test(known)) {
    return known.toLowerCase();
  }
  const rf = repoAndFile(model);
  if (!rf) {
    return null;
  }
  const dir = rf.file.includes('/')
    ? rf.file.slice(0, rf.file.lastIndexOf('/'))
    : '';
  const url = `https://huggingface.co/api/models/${rf.repo}/tree/main${
    dir ? `/${dir}` : ''
  }`;
  const res = await fetch(url);
  if (!res.ok) {
    return null;
  }
  const list = (await res.json()) as Array<{
    path: string;
    lfs?: {oid?: string};
  }>;
  const hit = list.find(f => f.path === rf.file);
  const oid = hit?.lfs?.oid;
  return oid && /^[0-9a-f]{64}$/i.test(oid) ? oid.toLowerCase() : null;
}

export type VerifyResult = 'ok' | 'mismatch' | 'unverified';

/**
 * Checks a finished download against the SHA-256 Hugging Face publishes.
 * 'unverified' means the reference hash could not be obtained (offline, API
 * change): the size and GGUF checks the downloader already did still apply.
 */
export async function verifyDownloadedModel(
  model: Model,
  path: string,
): Promise<VerifyResult> {
  let expected: string | null;
  try {
    expected = await fetchExpectedSha256(model);
  } catch {
    return 'unverified';
  }
  if (!expected) {
    return 'unverified';
  }
  try {
    await RNFS.stat(path);
    const actual = (await getSHA256Hash(path)).toLowerCase();
    return actual === expected ? 'ok' : 'mismatch';
  } catch {
    return 'unverified';
  }
}
