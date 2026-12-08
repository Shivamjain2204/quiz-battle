import { useEffect, useRef, useState } from 'react'

// Counts down from a start time. Calls onEnd once when it hits 0.
// Pass startedAt = null to pause it.
export function useCountdown(startedAt, limit, onEnd) {
  const [left, setLeft] = useState(limit)
  const endedRef = useRef(false)
  const onEndRef = useRef(onEnd)
  onEndRef.current = onEnd

  useEffect(() => {
    endedRef.current = false
    if (!startedAt) { setLeft(limit); return }
    const start = new Date(startedAt).getTime()

    function tick() {
      const remaining = Math.max(0, limit - (Date.now() - start) / 1000)
      setLeft(remaining)
      if (remaining <= 0 && !endedRef.current) {
        endedRef.current = true
        onEndRef.current?.()
      }
    }
    tick()
    const id = setInterval(tick, 200)
    return () => clearInterval(id)
  }, [startedAt, limit])

  return left
}

export default function Timer({ left, limit }) {
  const pct = Math.max(0, Math.min(100, (left / limit) * 100))
  const urgent = left > 0 && left <= 5
  return (
    <div className={`timer ${urgent ? 'urgent' : ''}`}>
      <div className="timer-bar" style={{ width: `${pct}%` }} />
      <span className="timer-num" key={Math.ceil(left)}>{Math.ceil(left)}</span>
    </div>
  )
}
