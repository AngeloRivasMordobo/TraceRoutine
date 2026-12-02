/**
 * File I/O for export/import (TR-65, TR-66) and for sharing an image (TR-92): writes to the cache directory and hands
 * the file to the system share sheet.
 */
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** A new, empty file of that name in the app's cache, in place of the one a share before left there. */
function cacheFile(fileName: string): File {
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  return file;
}

export async function shareText(fileName: string, content: string, mimeType: string): Promise<void> {
  const file = cacheFile(fileName);
  file.write(content);
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: fileName, UTI: mimeType === 'application/json' ? 'public.json' : 'public.comma-separated-values-text' });
}

/**
 * Hands a PNG to the system share sheet (TR-92): `base64` is the image as react-native-svg exports it. It resolves
 * once the share sheet has closed; the system does not say whether the image was sent.
 */
export async function shareImage(fileName: string, base64: string): Promise<void> {
  const file = cacheFile(fileName);
  file.write(base64, { encoding: 'base64' });
  await Sharing.shareAsync(file.uri, { mimeType: 'image/png', dialogTitle: fileName, UTI: 'public.png' });
}

/** Lets the user pick a file and returns its text, or null if they cancelled. */
export async function pickTextFile(): Promise<string | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true, multiple: false });
  if (res.canceled || !res.assets?.length) return null;
  return new File(res.assets[0].uri).text();
}
