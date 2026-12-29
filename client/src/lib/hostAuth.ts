export const HOST_PIN_STORAGE_KEY = 'local-games:host-pin';

export function readStoredHostPin(): string | null {
  try {
    const value = window.sessionStorage.getItem(HOST_PIN_STORAGE_KEY);
    return value && value.trim().length > 0 ? value.trim() : null;
  } catch {
    return null;
  }
}

export function saveStoredHostPin(pin: string): void {
  try {
    window.sessionStorage.setItem(HOST_PIN_STORAGE_KEY, pin);
  } catch {
    // Ignore sessionStorage restrictions
  }
}

export function clearStoredHostPin(): void {
  try {
    window.sessionStorage.removeItem(HOST_PIN_STORAGE_KEY);
  } catch {
    // Ignore sessionStorage restrictions
  }
}
