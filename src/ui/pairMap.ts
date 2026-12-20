// Relative positions only. No GPS coordinates or map requests are needed.
export function mapSpacing(height: number, gap: number | null) {
  if (gap === null) return null
  const space = Math.max(46, height - 140)
  return 46 + (space - 46) * Math.min(1, Math.max(0, gap) / 200)
}

export function drawPairMap(c: CanvasRenderingContext2D, w: number, h: number, opts: {
  distance: number; gap: number | null; lead: string; chaser: string
  warning?: 'stop' | 'slow'; hi: boolean; live: boolean
  nearby: ReturnType<typeof import('../pair/traffic').nearbyCars>
}) {
  c.save()
  c.fillStyle = '#e6e9e8'
  c.fillRect(0, 0, w, h)
  const center = w / 2
  const scroll = opts.distance * 1.3
  const y = h - 45
  const spacing = mapSpacing(h, opts.gap)
  const x = (p: number) => center + Math.sin((p - scroll) / 95) * Math.min(24, w * .055)
  c.translate(center, h / 2)
  c.rotate(-.22)
  c.translate(-center, -h / 2)
  for (let i = -Math.ceil(h / 100) - 3; i < Math.ceil(h / 100) + 3; i++) {
    const top = i * 100 + scroll % 100
    const row = i - Math.floor(scroll / 100)
    for (let j = -2; j < w / 128 + 2; j++) {
      const left = j * 128
      c.fillStyle = '#ffffff'
      c.fillRect(left, top, 128, 7)
      c.fillRect(left, top, 7, 100)
      c.fillStyle = (row + j * 3) % 5 === 0 ? '#b4dfbc' : '#d5dcd9'
      c.fillRect(left + 14, top + 14, 107, 79)
      c.fillStyle = '#e6e9e8'
      c.fillRect(left + 48, top + 14, 5, 79)
      c.fillRect(left + 53, top + 46, 68, 5)
    }
  }
  c.restore()
  c.save()
  c.lineCap = 'round'
  c.lineJoin = 'round'
  const path = (from: number, to: number, width: number, color: string, offset = 0) => {
    c.beginPath()
    c.moveTo(x(from) + offset, from)
    for (let p = from + 3; p < to; p += 3) c.lineTo(x(p) + offset, p)
    c.lineTo(x(to) + offset, to)
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke()
  }
  path(0, h, 42, '#add8ef', w * .4)
  path(0, h, 27, '#cfb781')
  path(0, h, 24, '#fff5cc')
  path(0, h, 12, '#fff')
  path(0, h, 7, '#4484ee')
  for (const car of opts.nearby) {
    const py = y - car.distance / 152 * (h - 70)
    c.save()
    c.translate(x(py) + car.side * 12, py)
    if (car.opposite) c.rotate(Math.PI)
    c.fillStyle = car.opposite ? '#a94a0f' : '#1558a6'
    c.beginPath()
    c.moveTo(0, -8)
    c.lineTo(6, 6)
    c.lineTo(-6, 6)
    c.closePath()
    c.fill()
    c.strokeStyle = '#fff'
    c.lineWidth = 1.5
    c.stroke()
    c.restore()
  }
  const warning = opts.warning === 'stop' ? '#cc2a42' : opts.warning ? '#bc5805' : undefined
  if (spacing !== null) {
    path(y - spacing, y, 8, warning ?? '#1648c4')
    const marker = (py: number, label: string, color: string, side: number) => {
      const px = x(py)
      c.fillStyle = color
      c.beginPath()
      c.arc(px, py, 13, 0, Math.PI * 2)
      c.fill()
      c.strokeStyle = '#fff'
      c.lineWidth = 3
      c.stroke()
      c.fillStyle = '#fff'
      c.beginPath()
      c.moveTo(px, py - 8)
      c.lineTo(px + 6, py + 6)
      c.lineTo(px, py + 3)
      c.lineTo(px - 6, py + 6)
      c.fill()
      c.font = 'bold 12px system-ui'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      const width = Math.min(c.measureText(label).width + 20, w / 2 - 38)
      const mid = px + side * (20 + width / 2)
      c.fillStyle = color
      c.beginPath()
      c.roundRect(mid - width / 2, py - 14, width, 28, 8)
      c.fill()
      c.fillStyle = '#fff'
      c.fillText(label, mid, py, width - 10)
    }
    marker(y - spacing, (opts.hi ? 'आगे' : 'Leader') + ' · ' + opts.lead + ' km/h', warning ?? '#006959', -1)
    marker(y, (opts.hi ? 'पीछे' : 'Chaser') + ' · ' + opts.chaser + ' km/h', '#6237ad', 1)
  }
  c.font = '600 11px system-ui'
  c.textAlign = 'center'
  c.fillStyle = '#13273d'
  c.fillRect(0, h - 21, w, 21)
  c.fillStyle = '#fff'
  c.textBaseline = 'middle'
  c.fillText(opts.live ? (opts.hi ? 'सांकेतिक मार्ग · वास्तविक स्थान नहीं' : 'Illustrative route · No actual locations')
    : (opts.hi ? 'सिमुलेटेड मार्ग' : 'Simulated route · Illustrative spacing'), center, h - 10, w - 10)
  c.restore()
}
