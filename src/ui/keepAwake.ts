/**
 * Keeps the screen on while a countdown is in sight (TR-94, TR-168): the phone lies on the table and nothing is tapped
 * for minutes. It asks for no permission, and the phone sleeps as ever once the countdown stops or its screen closes.
 */
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect } from 'react';

const TAG = 'timer';
const ignore = () => {};

export function useAwakeWhile(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    activateKeepAwakeAsync(TAG).catch(ignore);
    return () => void deactivateKeepAwake(TAG).catch(ignore);
  }, [on]);
}
