import * as RNFS from '@dr.pogodin/react-native-fs';

import {fetchExpectedSha256, verifyDownloadedModel} from '../verifyDownload';

const HASH = 'a'.repeat(64);
const model = {
  id: 'bartowski/Qwen_Qwen3.5-4B-GGUF/Qwen_Qwen3.5-4B-Q4_K_M.gguf',
} as any;

describe('verifyDownload', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (global as any).fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        {path: 'Qwen_Qwen3.5-4B-Q4_K_M.gguf', lfs: {oid: HASH}},
        {path: 'other.gguf', lfs: {oid: 'b'.repeat(64)}},
      ],
    });
    (RNFS.stat as jest.Mock).mockResolvedValue({size: 1});
  });

  it('reads the published SHA-256 for the exact file', async () => {
    expect(await fetchExpectedSha256(model)).toBe(HASH);
  });

  it('ok when the file hash matches', async () => {
    (RNFS.hash as jest.Mock).mockResolvedValue(HASH.toUpperCase());
    expect(await verifyDownloadedModel(model, '/f.gguf')).toBe('ok');
  });

  it('mismatch when the file hash differs', async () => {
    (RNFS.hash as jest.Mock).mockResolvedValue('c'.repeat(64));
    expect(await verifyDownloadedModel(model, '/f.gguf')).toBe('mismatch');
  });

  it('unverified (not failed) when Hugging Face cannot be reached', async () => {
    (global as any).fetch = jest.fn().mockRejectedValue(new Error('offline'));
    expect(await verifyDownloadedModel(model, '/f.gguf')).toBe('unverified');
    expect(RNFS.hash).not.toHaveBeenCalled();
  });
});
