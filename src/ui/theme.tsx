import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { DEFAULT_APPEARANCE, type AccentMode, type CellStyle } from './appearance';
import { dark, light, withAppearance, type Theme } from './tokens';

export type ThemeMode = 'dark' | 'light' | 'auto';

const ThemeContext = createContext<Theme>(dark);

/**
 * The theme every screen draws with: dark or light by `mode`, with the appearance choices of Settings on it (TR-98),
 * the defaults unless they are passed, as app/_layout.tsx passes the store's.
 */
export function ThemeProvider({ mode, cellStyle = DEFAULT_APPEARANCE.cellStyle, accentMode = DEFAULT_APPEARANCE.accentMode, children }: { mode: ThemeMode; cellStyle?: CellStyle; accentMode?: AccentMode; children: ReactNode }) {
  const scheme = useColorScheme();
  const theme = useMemo(() => {
    const resolved = mode === 'auto' ? (scheme === 'light' ? 'light' : 'dark') : mode;
    return withAppearance(resolved === 'light' ? light : dark, { cellStyle, accentMode });
  }, [mode, scheme, cellStyle, accentMode]);
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}
