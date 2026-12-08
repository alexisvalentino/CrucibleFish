import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export const pct = (v: number, digits = 1) => `${(v * 100).toFixed(digits)}%`
export const signedPct = (v: number, digits = 1) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(digits)}%`
/** Difference between two shares, in percentage points: 0.12 -> "+12.0 pts". */
export const signedPts = (v: number, digits = 1) => `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(digits)} pts`
export const day = (d: number) => `Day ${String(d).padStart(2, '0')}`

/** Save text as a file in the browser's downloads. */
export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** File name for a full backup, dated today. */
export const backupFileName = () => `cruciblefish-backup-${new Date().toISOString().slice(0, 10)}.json`
