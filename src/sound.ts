import { useCallback, useEffect, useRef, useState } from 'react';

type Cue = 'tick' | 'start' | 'success' | 'end';
const SOUND_KEY = 'quick-quip-sound';
type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };

function initialSound(): boolean {
  try { return window.localStorage.getItem(SOUND_KEY) === 'on'; } catch { return false; }
}

/** All audio is generated locally and starts only after a user gesture. */
export function useSound(musicActive: boolean) {
  const [enabled, setEnabled] = useState(initialSound);
  const [unlocked, setUnlocked] = useState(false);
  const context = useRef<AudioContext | null>(null);
  const master = useRef<GainNode | null>(null);

  const unlock = useCallback(() => {
    try {
      const Audio = window.AudioContext || (window as AudioWindow).webkitAudioContext;
      if (!Audio) return;
      if (!context.current) {
        context.current = new Audio();
        master.current = context.current.createGain();
        master.current.connect(context.current.destination);
      }
      if (context.current.state === 'suspended') void context.current.resume().catch(() => {});
      setUnlocked(true);
    } catch { /* Audio is optional and may be blocked by the browser. */ }
  }, []);

  useEffect(() => {
    try { window.localStorage.setItem(SOUND_KEY, enabled ? 'on' : 'off'); } catch { /* Storage is optional. */ }
    if (master.current && context.current) master.current.gain.setValueAtTime(enabled ? 1 : 0, context.current.currentTime);
    if (!enabled || unlocked) return;
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
  }, [enabled, unlocked, unlock]);

  useEffect(() => () => {
    if (context.current) void context.current.close().catch(() => {});
    context.current = null;
    master.current = null;
  }, []);

  const note = useCallback((frequency: number, offset: number, duration: number, volume: number) => {
    const audio = context.current;
    if (!audio || !master.current || audio.state !== 'running') return;
    try {
      const start = audio.currentTime + offset;
      const oscillator = audio.createOscillator();
      const envelope = audio.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, start);
      envelope.gain.setValueAtTime(0.0001, start);
      envelope.gain.exponentialRampToValueAtTime(volume, start + 0.015);
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(envelope);
      envelope.connect(master.current);
      oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
      oscillator.start(start);
      oscillator.stop(start + duration + 0.01);
    } catch { /* A closed or unavailable audio device should never interrupt play. */ }
  }, []);

  useEffect(() => {
    if (!enabled || !unlocked || !musicActive) return;
    const melody = [261.63, 329.63, 392, 329.63, 293.66, 349.23, 440, 349.23];
    let beat = 0;
    const playBeat = () => { note(melody[beat % melody.length], 0, 0.32, 0.025); beat++; };
    playBeat();
    const timer = window.setInterval(playBeat, 420);
    return () => window.clearInterval(timer);
  }, [enabled, unlocked, musicActive, note]);

  const play = useCallback((cue: Cue) => {
    if (!enabled) return;
    const notes = cue === 'tick' ? [523.25] : cue === 'start' ? [523.25, 659.25, 783.99] : cue === 'success' ? [523.25, 659.25, 783.99, 1046.5] : [392, 293.66];
    notes.forEach((frequency, index) => note(frequency, index * 0.1, 0.18, 0.12));
  }, [enabled, note]);

  const toggle = () => {
    if (!enabled) {
      unlock();
      if (master.current && context.current) master.current.gain.setValueAtTime(1, context.current.currentTime);
    } else if (master.current && context.current) {
      master.current.gain.setValueAtTime(0, context.current.currentTime);
    }
    setEnabled(current => !current);
  };
  return { enabled, toggle, play };
}