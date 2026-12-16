import assert from 'node:assert/strict'

const urgency = { Due: 0, Missed: 1, Failed: 2, Dispensing: 3, Upcoming: 4, Dispensed: 5, Collected: 6 }
const doses = [
  { id: '1', status: 'Collected', time: '08:00' },
  { id: '2', status: 'Due', time: '09:00' },
  { id: '3', status: 'Missed', time: '07:00' },
  { id: '4', status: 'Upcoming', time: '20:00' },
]

const sorted = [...doses].sort((a, b) => (urgency[a.status] ?? 9) - (urgency[b.status] ?? 9) || a.time.localeCompare(b.time))
assert.deepEqual(sorted.map((d) => d.status), ['Due', 'Missed', 'Upcoming', 'Collected'])

const ist = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
}).format(new Date('2026-12-17T03:30:00Z'))
assert.match(ist, /09:00\s*am/i)

console.log('All scheduling urgency & IST time zone tests passed.')
