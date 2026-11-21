import { Redirect } from 'expo-router';

/**
 * The middle slot of the design's bottom bar. Its tab button opens the editor
 * instead of navigating, so this screen only renders if something focuses the
 * route directly — in which case it hands over to the editor.
 *
 * The link traceroutine://new never comes here: app/+native-intent.tsx sends it
 * straight to the editor. This hand-over replaces the tabs, and doing that while
 * a link was focusing the tab crashed the app with the tabs on screen (TR-144).
 */
export default function NewActivityTab() {
  return <Redirect href="/editor" />;
}
