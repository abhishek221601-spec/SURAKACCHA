import { expect, it } from 'vitest'
import { simulate } from './browserDemo'

it('runs a local host and rejects GPS and phone pairing in the static demo', async () => {
  await expect(simulate({ action: 'host', demo: false })).rejects.toThrow('403')
  await expect(simulate({ action: 'join' })).rejects.toThrow('403')
  const host = await simulate<{ id: string; key: string }>({ action: 'host', demo: true })
  expect(await simulate({ ...host, action: 'guide' })).toMatchObject({ guided: true })
  expect(await simulate({ ...host, action: 'stop' }).catch(e => e.message)).toBe('403')
  await simulate({ ...host, action: 'end' })
})
