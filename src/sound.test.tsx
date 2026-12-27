import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, jest, test } from '@jest/globals';
import { useSound } from './sound';

test('plays music and cues only while enabled and releases the audio device', () => {
  jest.useFakeTimers();
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const previous = environment.IS_REACT_ACT_ENVIRONMENT;
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const original = Object.getOwnPropertyDescriptor(window, 'AudioContext');
  const setGain = jest.fn();
  const start = jest.fn();
  const close = jest.fn(() => Promise.resolve());
  class MockAudioContext {
    state = 'running';
    currentTime = 0;
    destination = {};
    createGain() { return { gain: { setValueAtTime: setGain, exponentialRampToValueAtTime: jest.fn() }, connect: jest.fn(), disconnect: jest.fn() }; }
    createOscillator() { return { frequency: { setValueAtTime: jest.fn() }, connect: jest.fn(), disconnect: jest.fn(), start, stop: jest.fn() }; }
    close = close;
  }
  Object.defineProperty(window, 'AudioContext', { configurable: true, value: MockAudioContext });
  localStorage.removeItem('quick-quip-sound');
  const container = document.createElement('div');
  const root = createRoot(container);
  function TestPlayer() {
    const sound = useSound(true);
    return <><button onClick={sound.toggle}>Toggle</button><button onClick={() => sound.play('start')}>Cue</button></>;
  }
  try {
    act(() => root.render(<TestPlayer />));
    const [toggle, cue] = Array.from(container.querySelectorAll('button'));
    act(() => cue.click());
    expect(start).not.toHaveBeenCalled();
    act(() => toggle.click());
    expect(start).toHaveBeenCalledTimes(1); // First music note.
    act(() => cue.click());
    expect(start).toHaveBeenCalledTimes(4); // Three-note start cue.
    act(() => { jest.advanceTimersByTime(420); });
    expect(start).toHaveBeenCalledTimes(5);
    act(() => toggle.click());
    expect(setGain).toHaveBeenCalledWith(0, 0);
    act(() => { cue.click(); jest.advanceTimersByTime(1000); });
    expect(start).toHaveBeenCalledTimes(5);
    act(() => root.unmount());
    expect(close).toHaveBeenCalledTimes(1);
  } finally {
    if (original) Object.defineProperty(window, 'AudioContext', original);
    else Reflect.deleteProperty(window, 'AudioContext');
    localStorage.removeItem('quick-quip-sound');
    environment.IS_REACT_ACT_ENVIRONMENT = previous;
    jest.useRealTimers();
  }
});