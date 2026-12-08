import { useEffect, useRef, useState } from 'react'

// Counts down from the server's start time. Calls onEnd once when it hits 0.
export function useCountdown(startedAt, limit, onEnd) {
  const [left, setLeft] = useState(limit)
  const endedRef = useRef(false)
  const onEndRef = useRef(onEnd)
  onEndRef.current = onEnd

  useEffect(() => {
    endedRef.current = false
    if (!startedAt) return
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
  return (
    <div className="timer">
      <div className="timer-bar" style={{ width: `${pct}%`, background: left < 5 ? '#ef5350' : '#3ecf8e' }} />
      <span className="timer-num">{Math.ceil(left)}</span>
    </div>
  )
}
