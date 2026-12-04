import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export const pct = (v: number, digits = 1) => `${(v * 100).toFixed(digits)}%`
export const signedPct = (v: number, digits = 1) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(digits)}%`
export const day = (d: number) => `Day ${String(d).padStart(2, '0')}`
