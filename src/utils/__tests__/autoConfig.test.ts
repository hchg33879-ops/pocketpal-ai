import {autoContextSize, needsMmap} from '../autoConfig';
import {CODER_OPTIONS} from '../coderModels';

describe('autoConfig', () => {
  it('gives a bigger context only when memory is left over', () => {
    expect(autoContextSize(10e9, 4.7e9)).toBe(8192);
    expect(autoContextSize(10e9, 8.9e9)).toBe(2048);
    expect(autoContextSize(10e9, 7.5e9)).toBe(4096);
    expect(autoContextSize(undefined, 4e9)).toBe(2048);
  });
  it('memory-maps a model that does not fit in RAM', () => {
    expect(needsMmap(10e9, 19.8e9)).toBe(true);
    expect(needsMmap(10e9, 4.7e9)).toBe(false);
  });
  it('coder list has unique ids and lighter quants are smaller', () => {
    expect(new Set(CODER_OPTIONS.map(o => o.key)).size).toBe(
      CODER_OPTIONS.length,
    );
    const s32 = CODER_OPTIONS.filter(o => o.key.startsWith('32b')).map(
      o => o.bytes,
    );
    expect(s32).toEqual([...s32].sort((a, b) => b - a));
  });
});
