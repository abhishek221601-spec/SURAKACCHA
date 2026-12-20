import { live, memoryRooms } from '../../server/live'

// A private, tab-local simulation for static hosting. No GPS or shared rooms.
const rooms = memoryRooms()
export async function simulate<T>(body: object): Promise<T> {
  const { action, demo } = body as Record<string, unknown>
  if (!['host', 'observe', 'guide', 'traffic', 'stop', 'reset', 'end', 'demoImpact'].includes(String(action))
    || (action === 'host' && demo !== true)) throw new Error('403')
  const result = await live(rooms, body)
  if (result.status >= 400) throw new Error(String(result.status))
  return result.data as T
}
