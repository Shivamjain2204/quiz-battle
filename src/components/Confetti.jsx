import { useMemo } from 'react'

const COLORS = ['#7c5cff', '#00b4d8', '#ff8c42', '#ff4d8d', '#ffd23f', '#3ecf8e']

// Pure-CSS confetti: a few dozen little pieces that fall once
export default function Confetti({ count = 60 }) {
  const pieces = useMemo(
    () => Array.from({ length: count }, (_, i) => ({
      left: Math.random() * 100,
      delay: Math.random() * 0.8,
      duration: 2.4 + Math.random() * 1.8,
      size: 6 + Math.random() * 7,
      color: COLORS[i % COLORS.length],
      drift: (Math.random() - 0.5) * 160,
      spin: Math.random() * 720 - 360,
      round: Math.random() > 0.6,
    })),
    [count]
  )

  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((p, i) => (
        <span
          key={i}
          style={{
            left: `${p.left}%`,
            width: p.size,
            height: p.round ? p.size : p.size * 0.45,
            background: p.color,
            borderRadius: p.round ? '50%' : '2px',
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
            '--drift': `${p.drift}px`,
            '--spin': `${p.spin}deg`,
          }}
        />
      ))}
    </div>
  )
}
