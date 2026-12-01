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
  it('coder list is the two models with unique ids', () => {
    expect(CODER_OPTIONS.map(o => o.key)).toEqual(['q35-4b', 'q36-27b']);
  });
});
