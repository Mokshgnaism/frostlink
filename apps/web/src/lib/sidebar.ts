// Whether the sidebar is open. On laptops it is remembered between visits (open by default);
// on phones it is a drawer that always starts closed. One store, so every screen agrees.
import { useSyncExternalStore } from 'react';

const KEY = 'frostlink.sidebar';
const listeners = new Set<() => void>();

let desktopOpen = readStored();
let drawerOpen = false;

function readStored(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'closed';
  } catch {
    return true;
  }
}

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function toggleSidebar() {
  desktopOpen = !desktopOpen;
  try {
    localStorage.setItem(KEY, desktopOpen ? 'open' : 'closed');
  } catch {
    // Private mode: the choice lasts until reload.
  }
  emit();
}

export function setDrawer(open: boolean) {
  drawerOpen = open;
  emit();
}

export function useSidebar() {
  const open = useSyncExternalStore(subscribe, () => desktopOpen);
  const drawer = useSyncExternalStore(subscribe, () => drawerOpen);
  return { open, drawer };
}
