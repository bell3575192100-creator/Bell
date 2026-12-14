import { describe, expect, it } from 'vitest';
import { detectIsMac, getPlatformShortcuts } from '@/utils/platform';

describe('platform shortcut detection', () => {
  it('detects macOS via userAgentData, platform, or userAgent', () => {
    expect(detectIsMac({ platform: 'MacIntel', userAgent: '' })).toBe(true);
    expect(detectIsMac({ platform: '', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' })).toBe(true);
    expect(detectIsMac({ platform: 'Win32', userAgent: '', userAgentData: { platform: 'macOS' } })).toBe(true);
  });

  it('detects Windows / Linux as non-Mac', () => {
    expect(detectIsMac({ platform: 'Win32', userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' })).toBe(false);
    expect(detectIsMac({ platform: 'Linux x86_64', userAgent: '', userAgentData: { platform: 'Windows' } })).toBe(false);
  });

  it('returns Mac-native Option symbols for macOS and Alt labels for Windows', () => {
    const mac = getPlatformShortcuts(true);
    expect(mac.toggleTransKey).toBe('⌥V');
    expect(mac.peekKey).toBe('⌥ Option');
    expect(mac.eavesdropKey).toBe('⌘ Command');
    expect(mac.skipComboTip).toContain('⌃Return');

    const win = getPlatformShortcuts(false);
    expect(win.toggleTransKey).toBe('Alt+V');
    expect(win.peekKey).toBe('Alt');
    expect(win.eavesdropKey).toBe('Ctrl');
    expect(win.skipComboTip).toContain('Ctrl+Enter');
  });
});
