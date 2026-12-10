import type { Appearance } from './matcap';

export interface ViewportOptions {
  cullBackfaces: boolean;
  outline: boolean;
  outlineColor: string;
  cavity: boolean;
  ridge: number;
  valley: number;
}

export const defaultViewportOptions: ViewportOptions = {
  cullBackfaces: false,
  outline: false,
  outlineColor: '#000000',
  cavity: false,
  ridge: 1,
  valley: 1,
};

export interface ScreenEffects {
  outlineColor: string | undefined;
  ridge: number;
  valley: number;
}

export function supportsScreenEffects(mode: Appearance) {
  return mode !== 'attribute';
}

export function getScreenEffects(options: ViewportOptions, mode: Appearance): ScreenEffects | undefined {
  if (!supportsScreenEffects(mode)) return;
  const outlineColor = options.outline ? options.outlineColor : undefined;
  const ridge = options.cavity ? options.ridge : 0;
  const valley = options.cavity ? options.valley : 0;
  if (outlineColor || ridge || valley) return { outlineColor, ridge, valley };
}
