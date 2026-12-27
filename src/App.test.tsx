import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, jest, test } from '@jest/globals';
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

test('waits for the player and counts down before starting the full challenge timer', () => {
  jest.useFakeTimers();
  jest.setSystemTime(1000);
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const previous = environment.IS_REACT_ACT_ENVIRONMENT;
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const button = (text: string) => Array.from(container.querySelectorAll('button')).find(item => item.textContent?.includes(text))!;
  const addPlayer = (name: string) => {
    const input = container.querySelector<HTMLInputElement>('#player-name')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, name);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => button('Add player').click());
  };
  try {
    act(() => root.render(<App />));
    addPlayer('Ada');
    addPlayer('Bea');
    act(() => button('Let’s play').click());
    act(() => button('Place bid').click());
    act(() => button('Pass').click());
    expect(container.textContent).toContain('Ready to');
    act(() => { jest.advanceTimersByTime(60000); });
    expect(container.querySelector('[role="timer"]')).toBeNull();
    act(() => button('Start timer').click());
    expect(container.querySelector('.countdown strong')?.textContent).toBe('3');
    act(() => { jest.advanceTimersByTime(1000); });
    expect(container.querySelector('.countdown strong')?.textContent).toBe('2');
    act(() => { jest.advanceTimersByTime(1000); });
    expect(container.querySelector('.countdown strong')?.textContent).toBe('1');
    act(() => { jest.advanceTimersByTime(1000); });
    expect(container.querySelector('[role="timer"]')?.getAttribute('aria-label')).toBe('60 seconds remaining');
    act(() => { jest.advanceTimersByTime(1000); });
    expect(container.querySelector('[role="timer"]')?.getAttribute('aria-label')).toBe('59 seconds remaining');
  } finally {
    act(() => root.unmount());
    container.remove();
    environment.IS_REACT_ACT_ENVIRONMENT = previous;
    jest.useRealTimers();
  }
});

test('sound toggle persists its preference', () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const previous = environment.IS_REACT_ACT_ENVIRONMENT;
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.removeItem('quick-quip-sound');
  const container = document.createElement('div');
  document.body.appendChild(container);
  let root = createRoot(container);
  try {
    act(() => root.render(<App />));
    const toggle = container.querySelector<HTMLButtonElement>('button[aria-label="Sound and music"]')!;
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    act(() => toggle.click());
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem('quick-quip-sound')).toBe('on');
    act(() => root.unmount());
    root = createRoot(container);
    act(() => root.render(<App />));
    expect(container.querySelector('button[aria-label="Sound and music"]')?.getAttribute('aria-pressed')).toBe('true');
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="Sound and music"]')!.click());
    expect(localStorage.getItem('quick-quip-sound')).toBe('off');
  } finally {
    act(() => root.unmount());
    container.remove();
    localStorage.removeItem('quick-quip-sound');
    environment.IS_REACT_ACT_ENVIRONMENT = previous;
  }
});
