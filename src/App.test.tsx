import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, test } from '@jest/globals';
import App from './App';

test('dark mode toggles and remains selected after remounting', () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const previous = environment.IS_REACT_ACT_ENVIRONMENT;
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.setItem('quick-quip-theme', 'light');
  const container = document.createElement('div');
  document.body.appendChild(container);
  let root = createRoot(container);
  try {
    act(() => root.render(<App />));
    const toggle = container.querySelector<HTMLButtonElement>('button[aria-label="Dark mode"]')!;
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    act(() => toggle.click());
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('quick-quip-theme')).toBe('dark');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    act(() => root.unmount());
    root = createRoot(container);
    act(() => root.render(<App />));
    expect(container.querySelector('button[aria-label="Dark mode"]')?.getAttribute('aria-pressed')).toBe('true');
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="Dark mode"]')!.click());
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('quick-quip-theme')).toBe('light');
  } finally {
    act(() => root.unmount());
    container.remove();
    localStorage.removeItem('quick-quip-theme');
    delete document.documentElement.dataset.theme;
    environment.IS_REACT_ACT_ENVIRONMENT = previous;
  }
});
