import { formatDate, formatNumber } from '../utils'

export interface ChartPoint {
  x: number
  y: number
}

const W = 340
const H = 170
const PAD = { top: 16, right: 14, bottom: 26, left: 40 }

/** Small dependency-free line chart, enough for a weight-progress trend. */
export function LineChart({ points, unit = 'kg' }: { points: ChartPoint[]; unit?: string }) {
  if (points.length === 0) return null
  const ys = points.map((p) => p.y)
  let min = Math.min(...ys)
  let max = Math.max(...ys)
  if (min === max) {
    min -= 5
    max += 5
  }
  const span = max - min
  min = Math.max(0, min - span * 0.1)
  max = max + span * 0.1

  const innerW = W - PAD.left - PAD.right
  const innerH = H - PAD.top - PAD.bottom
  const sx = (i: number) => PAD.left + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW)
  const sy = (y: number) => PAD.top + innerH - ((y - min) / (max - min)) * innerH
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${sx(i).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ')
  const ticks = [min, (min + max) / 2, max]
  const best = Math.max(...ys)

  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Evolução da carga máxima por treino">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.left} x2={W - PAD.right} y1={sy(t)} y2={sy(t)} className="chart-grid" />
          <text x={PAD.left - 6} y={sy(t) + 4} textAnchor="end" className="chart-label">
            {formatNumber(Math.round(t))}
          </text>
        </g>
      ))}
      <path d={path} className="chart-line" />
      {points.map((p, i) => (
        <circle
          key={i}
          cx={sx(i)}
          cy={sy(p.y)}
          r={p.y === best ? 4.5 : 3}
          className={p.y === best ? 'chart-dot best' : 'chart-dot'}
        >
          <title>{`${formatDate(p.x)}: ${formatNumber(p.y)} ${unit}`}</title>
        </circle>
      ))}
      <text x={PAD.left} y={H - 6} className="chart-label">
        {formatDate(points[0].x)}
      </text>
      {points.length > 1 && (
        <text x={W - PAD.right} y={H - 6} textAnchor="end" className="chart-label">
          {formatDate(points[points.length - 1].x)}
        </text>
      )}
    </svg>
  )
}
