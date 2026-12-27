import type { PushState } from '../types';

export function pushPillLabel(state: PushState): string {
  switch (state) {
    case 'on':
      return 'On';
    case 'off':
      return 'Turn on';
    case 'denied':
      return 'Blocked';
    case 'unsupported':
      return 'Unavailable';
    case 'working':
      return 'Working…';
    case 'error':
      return 'Try again';
    default:
      return 'Checking…';
  }
}

export function pushSideLabel(state: PushState): string {
  switch (state) {
    case 'on':
      return 'On for this device';
    case 'off':
      return 'Tap to turn on';
    case 'denied':
      return 'Blocked in browser';
    case 'unsupported':
      return 'Not supported here';
    case 'working':
      return 'Setting up…';
    case 'error':
      return 'Could not start';
    default:
      return 'Checking…';
  }
}
