export interface PlatformShortcuts {
  isMac: boolean;
  pronounceKey: string;
  toggleTransKey: string;
  resetKey: string;
  skipKey: string;
  skipComboTip: string;
  peekKey: string;
  peekTip: string;
  eavesdropKey: string;
  eavesdropTip: string;
}

interface NavigatorWithUAData extends Navigator {
  userAgentData?: {
    platform?: string;
  };
}

/**
 * Automatically detect whether the current browser runs on macOS / iPadOS (Apple desktop keyboards).
 */
export function detectIsMac(
  nav: Pick<NavigatorWithUAData, 'platform' | 'userAgent' | 'userAgentData'> | undefined =
    typeof navigator !== 'undefined' ? (navigator as NavigatorWithUAData) : undefined,
): boolean {
  if (!nav) return false;
  const uaDataPlatform = nav.userAgentData?.platform ?? '';
  if (uaDataPlatform) {
    return /mac/i.test(uaDataPlatform);
  }
  const platform = nav.platform ?? '';
  if (/mac|iphone|ipad|ipod/i.test(platform)) {
    return true;
  }
  const ua = nav.userAgent ?? '';
  return /macintosh|mac os x/i.test(ua);
}

export function getPlatformShortcuts(isMac = detectIsMac()): PlatformShortcuts {
  if (isMac) {
    return {
      isMac: true,
      pronounceKey: 'Tab',
      toggleTransKey: '⌥V',
      resetKey: 'Esc',
      skipKey: '→',
      skipComboTip: '→ 或 ⌃Return',
      peekKey: '⌥ Option',
      peekTip: '按住 Option (⌥) 键临时偷看拼写',
      eavesdropKey: '⌘ Command',
      eavesdropTip: '按住 Command (⌘) 键临时偷听读音',
    };
  }
  return {
    isMac: false,
    pronounceKey: 'Tab',
    toggleTransKey: 'Alt+V',
    resetKey: 'Esc',
    skipKey: '→',
    skipComboTip: '→ 或 Ctrl+Enter',
    peekKey: 'Alt',
    peekTip: '按住 Alt 键临时偷看拼写',
    eavesdropKey: 'Ctrl',
    eavesdropTip: '按住 Ctrl 键临时偷听读音',
  };
}
