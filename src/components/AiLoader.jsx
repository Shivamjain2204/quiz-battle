import { useEffect, useState } from 'react'

const MESSAGES = [
  'Asking Claude for questions…',
  'Reading up on {topic}…',
  'Thinking of tricky options…',
  'Making sure only one answer is right…',
  'Shuffling the answers…',
  'Polishing the wording…',
  'Almost ready…',
]

// Full-screen loader shown while the AI writes the quiz
export default function AiLoader({ topic }) {
  const [i, setI] = useState(0)
  const [seconds, setSeconds] = useState(0)

  useEffect(() => {
    const msg = setInterval(() => setI((n) => Math.min(n + 1, MESSAGES.length - 1)), 2200)
    const clock = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => { clearInterval(msg); clearInterval(clock) }
  }, [])

  return (
    <div className="ai-overlay" role="status" aria-live="polite">
      <div className="ai-orb">
        <span className="ai-dot d1" />
        <span className="ai-dot d2" />
        <span className="ai-dot d3" />
        <span className="ai-dot d4" />
        <span className="ai-core">✨</span>
      </div>
      <h2>Building your quiz</h2>
      <p className="ai-topic">“{topic}”</p>
      <p key={i} className="ai-msg">{MESSAGES[i].replace('{topic}', topic)}</p>
      <p className="muted small">{seconds}s · usually takes 5–15 seconds</p>
    </div>
  )
}
