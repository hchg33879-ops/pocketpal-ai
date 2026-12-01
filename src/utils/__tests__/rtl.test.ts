import {I18nManager} from 'react-native';

import {isRtlLanguage, syncRtl} from '../rtl';

describe('rtl', () => {
  const originalIsRtl = I18nManager.isRTL;

  const setIsRtl = (value: boolean) => {
    Object.defineProperty(I18nManager, 'isRTL', {
      value,
      configurable: true,
      writable: true,
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(I18nManager, 'allowRTL').mockImplementation(() => {});
    jest.spyOn(I18nManager, 'forceRTL').mockImplementation(() => {});
  });

  afterAll(() => {
    Object.defineProperty(I18nManager, 'isRTL', {
      value: originalIsRtl,
      configurable: true,
      writable: true,
    });
  });

  it('treats Arabic as RTL and English as LTR', () => {
    expect(isRtlLanguage('ar')).toBe(true);
    expect(isRtlLanguage('en')).toBe(false);
  });

  it('asks for no restart when the direction already matches', () => {
    setIsRtl(true);

    expect(syncRtl('ar')).toBe(false);
    expect(I18nManager.forceRTL).not.toHaveBeenCalled();
  });

  it('forces the direction and asks for a restart when it differs', () => {
    setIsRtl(false);

    expect(syncRtl('ar')).toBe(true);
    expect(I18nManager.forceRTL).toHaveBeenCalledWith(true);
  });
});
