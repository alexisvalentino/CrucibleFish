import { describe, expect, it, vi } from 'vitest'
import { keepStorage } from './run-store'

describe('keepStorage', () => {
  it('asks the browser to keep storage when it is not kept yet', async () => {
    const persist = vi.fn(async () => true)
    expect(await keepStorage({ persisted: async () => false, persist })).toBe(true)
    expect(persist).toHaveBeenCalledOnce()
  })
  it('does not ask again when storage is already kept', async () => {
    const persist = vi.fn(async () => true)
    expect(await keepStorage({ persisted: async () => true, persist })).toBe(true)
    expect(persist).not.toHaveBeenCalled()
  })
  it('reports a refusal, a missing API or an error as not kept', async () => {
    expect(await keepStorage({ persisted: async () => false, persist: async () => false })).toBe(false)
    expect(await keepStorage(undefined)).toBe(false)
    expect(await keepStorage({ persisted: async () => false, persist: async () => Promise.reject(new Error('blocked')) })).toBe(false)
  })
})
