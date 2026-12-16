/**
 * The app's own native module for Siri, the Shortcuts app and Android's launcher (TR-172, modules/shortcuts). Null on
 * the web and in a native build made before it.
 */
import { requireOptionalNativeModule } from 'expo';

export interface ShortcutsNative {
  /** Told when a day is marked from outside the app while its JavaScript runs. */
  addListener(event: 'onMark', listener: () => void): { remove(): void };
  /** The marks waiting, as JSON (`readMarks` in model.ts), oldest first. */
  marks(): string;
  /** Takes the first `count` marks away: the store has them. */
  drop(count: number): void;
  /** Forgets the marks and, on iOS, the sheet. */
  clear(): void;
  /** iOS: the sheet Siri answers from, as JSON, and whether the names one can ask for changed. */
  write?(sheet: string, namesChanged: boolean): void;
  /**
   * Android: the icon's shortcuts, the ids of `due` in order, each named as in `all`. One the user put on the home
   * screen follows its activity's name, and once the activity is gone it opens nothing and says `gone`.
   */
  publish?(all: { id: string; name: string }[], due: string[], gone: string): void;
}

export const shortcutsNative = requireOptionalNativeModule<ShortcutsNative>('TraceShortcuts');
