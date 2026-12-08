import { useRef } from 'react'

// 6 separate boxes for the game code, like an OTP screen.
// Typing moves to the next box, Backspace goes back, and pasting "482913" fills all boxes.
export default function CodeInput({ value, onChange, length = 6, autoFocus = false }) {
  const refs = useRef([])
  const digits = Array.from({ length }, (_, i) => value[i] || '')

  function setAt(index, digit) {
    const next = digits.slice()
    next[index] = digit
    onChange(next.join('').slice(0, length))
  }

  function handleChange(i, e) {
    const typed = e.target.value.replace(/\D/g, '')
    if (!typed) return
    if (typed.length > 1) {
      // pasted or auto-filled several digits at once
      onChange((value.slice(0, i) + typed).slice(0, length))
      refs.current[Math.min(i + typed.length, length - 1)]?.focus()
      return
    }
    setAt(i, typed)
    refs.current[i + 1]?.focus()
  }

  function handleKeyDown(i, e) {
    if (e.key === 'Backspace') {
      e.preventDefault()
      if (digits[i]) setAt(i, '')
      else if (i > 0) { setAt(i - 1, ''); refs.current[i - 1]?.focus() }
    }
    if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus()
    if (e.key === 'ArrowRight' && i < length - 1) refs.current[i + 1]?.focus()
  }

  function handlePaste(e) {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length)
    if (!pasted) return
    e.preventDefault()
    onChange(pasted)
    refs.current[Math.min(pasted.length, length - 1)]?.focus()
  }

  return (
    <div className="code-boxes" onPaste={handlePaste}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => (refs.current[i] = el)}
          className={`code-box ${d ? 'filled' : ''}`}
          style={{ '--i': i }}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={length}
          value={d}
          autoFocus={autoFocus && i === 0}
          aria-label={`Code digit ${i + 1}`}
          onChange={(e) => handleChange(i, e)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onFocus={(e) => e.target.select()}
        />
      ))}
    </div>
  )
}
