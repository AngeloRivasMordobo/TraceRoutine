/**
 * From the image on screen to a PNG in the share sheet (TR-92). react-native-svg's `toDataURL` gives the PNG of an
 * Svg view as base64, through a callback: on Android once the view has been drawn, so the image has to be on screen,
 * which the preview is. Nothing here imports a native module, so Node can test it with a stand-in.
 */

/** What the export uses of react-native-svg's Svg. */
export interface DataUrlSource {
  toDataURL(callback: (base64: string) => void, options?: object): void;
}

/** How long the PNG may take before the share gives up and says so. */
export const EXPORT_TIMEOUT_MS = 5000;

/**
 * The PNG of `svg` as base64, at the size `options` asks for (`exportLayout`). Rejects when there is no view, when
 * nothing comes back (iOS answers an image it could not make with nothing) and when it takes too long.
 */
export function exportPng(svg: DataUrlSource | null, options: { width: number; height: number }): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!svg) {
      reject(new Error('The image is not on screen'));
      return;
    }
    const timer = setTimeout(() => reject(new Error('The image took too long')), EXPORT_TIMEOUT_MS);
    try {
      svg.toDataURL((base64) => {
        clearTimeout(timer);
        // iOS may break the base64 into lines.
        const png = typeof base64 === 'string' ? base64.replace(/\s/g, '') : '';
        if (png) resolve(png);
        else reject(new Error('No image came back'));
      }, options);
    } catch (e) {
      clearTimeout(timer);
      reject(e instanceof Error ? e : new Error(String(e)));
    }
  });
}

export interface ShareRun {
  svg: DataUrlSource | null;
  options: { width: number; height: number };
  /** The file's name, with its extension. */
  fileName: string;
  /** Hands the PNG to the system share sheet (`shareImage` in src/data/files.ts). */
  send: (fileName: string, base64: string) => Promise<void>;
}

/** Exports the image and hands it to the share sheet: true once the sheet took it, false when either step failed. */
export async function shareSvg({ svg, options, fileName, send }: ShareRun): Promise<boolean> {
  try {
    await send(fileName, await exportPng(svg, options));
    return true;
  } catch {
    return false;
  }
}
