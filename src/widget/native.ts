/**
 * The app's own native module for the home-screen widget (TR-91, modules/widget). Null on the web, in a native build
 * made before it and, on an iPhone, in a build made without the widget (app.config.js).
 */
import { requireOptionalNativeModule } from 'expo';

/** The two sizes: the week, small, and the month, medium. */
export type WidgetSize = 'week' | 'month';

export interface WidgetNative {
  /** Told when a day is marked on the widget while the app's JavaScript runs. */
  addListener(event: 'onMark', listener: () => void): { remove(): void };
  /** Keeps the sheet the widgets draw (`WidgetSheet` in model.ts), as JSON, and has them drawn again. */
  write(sheet: string): void;
  /** The days marked on the widget that wait for the store, as JSON (`readMarks` in src/shortcuts/model.ts), oldest first. */
  marks(): string;
  /** Takes away the first `count` marks of those `marks()` last returned: the store has them. One made since stays. */
  drop(count: number): void;
  /** Forgets the sheet and the marks, and draws the widgets empty. */
  clear(): void;
  /** Android: whether the home screen takes a widget when asked (`pin`). */
  canPin?(): boolean;
  /** Android: asks the home screen to add the widget of that size; the launcher shows its own question. False when it cannot be asked. */
  pin?(size: WidgetSize): boolean;
}

export const widgetNative = requireOptionalNativeModule<WidgetNative>('TraceWidget');
