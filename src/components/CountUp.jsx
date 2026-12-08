import { useEffect, useRef, useState } from 'react'

// Animates a number from its old value to the new one (e.g. 0 → 912)
// `start` = where to count from the first time (default: no animation on first show)
export default function CountUp({ value, start, duration = 900 }) {
  const [shown, setShown] = useState(start ?? value)
  const from = useRef(start ?? value)

  useEffect(() => {
    const t0 = performance.now()
    const begin = from.current
    let frame
    function step(now) {
      const t = Math.min(1, (now - t0) / duration)
      const eased = 1 - Math.pow(1 - t, 3) // fast at first, then slows down
      setShown(Math.round(begin + (value - begin) * eased))
      if (t < 1) frame = requestAnimationFrame(step)
      else from.current = value
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [value, duration])

  return <>{shown}</>
}
