import NativeSaveToDownloads from '../specs/NativeSaveToDownloads';
import {
  artifactFileName,
  artifactFileType,
  type CodeArtifact,
} from './codeArtifact';

let lastHash = '';
let lastPath = '';

const hashString = (value: string): string => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36) + ':' + value.length;
};

export const resetSaveState = () => {
  lastHash = '';
  lastPath = '';
};

/**
 * Writes a finished artifact to Downloads/PocketPal.
 *
 * Returns the path it landed at. Saving the same code twice returns the first
 * path instead of writing a second copy, so tapping Update with no real change
 * does not litter the folder.
 */
export async function saveArtifact(
  artifact: CodeArtifact,
  prompt: string,
): Promise<string> {
  const code = artifact.code.trim();
  if (!code) {
    throw new Error('There is no code to save.');
  }
  const hash = hashString(code);
  if (hash === lastHash && lastPath) {
    return lastPath;
  }
  if (!NativeSaveToDownloads) {
    throw new Error('Saving to Downloads is only available on Android.');
  }
  const name = artifactFileName({...artifact, code}, prompt);
  const path = await NativeSaveToDownloads.saveToDownloads(
    name,
    artifactFileType(artifact.language).mime,
    code,
  );
  lastHash = hash;
  lastPath = path;
  return path;
}
