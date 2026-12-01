import type {TurboModule} from 'react-native';
import {Platform, TurboModuleRegistry} from 'react-native';

export interface Spec extends TurboModule {
  /**
   * Writes a text file into the public Downloads/PocketPal folder and returns
   * the path it landed at. On Android 10+ this goes through MediaStore, so the
   * file is visible in any file manager without asking for a permission.
   */
  saveToDownloads(
    fileName: string,
    mimeType: string,
    content: string,
  ): Promise<string>;
}

const NativeSaveToDownloads: Spec | null =
  Platform.OS === 'android'
    ? TurboModuleRegistry.getEnforcing<Spec>('SaveToDownloadsModule')
    : null;

export default NativeSaveToDownloads;
