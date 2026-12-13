import { useSyncExternalStore } from 'react';
import { Platform, useWindowDimensions } from 'react-native';

function subscribeToViewport(onChange: () => void) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
}

function getCompactViewport() {
  return typeof window !== 'undefined' && window.innerWidth < 760;
}

function getServerCompactViewport() {
  return false;
}

export function useCompactLayout() {
  const { width } = useWindowDimensions();
  const compactWeb = useSyncExternalStore(
    subscribeToViewport,
    getCompactViewport,
    getServerCompactViewport,
  );
  return Platform.OS === 'web' ? compactWeb : width < 760;
}
