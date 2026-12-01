import {I18nManager} from 'react-native';

const RTL_LANGUAGES = ['ar', 'fa', 'he'];

export const isRtlLanguage = (lang: string) => RTL_LANGUAGES.includes(lang);

/**
 * Makes the native layout direction match the app language. Android applies a
 * changed direction only after the app is restarted, so this returns true when
 * the direction was changed and a restart is needed.
 */
export function syncRtl(lang: string): boolean {
  const wantRtl = isRtlLanguage(lang);
  I18nManager.allowRTL(true);
  if (I18nManager.isRTL !== wantRtl) {
    I18nManager.forceRTL(wantRtl);
    return true;
  }
  return false;
}
