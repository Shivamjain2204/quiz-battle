import { useEffect, useState } from 'react'

function currentTheme() {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
}

// Floating ☀️/🌙 button. The choice is saved in this browser.
export default function ThemeToggle() {
  const [theme, setTheme] = useState(currentTheme)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'light' ? '#f5f5fa' : '#0a0a0f')
    try { localStorage.setItem('qb-theme', theme) } catch { /* private mode etc. */ }
  }, [theme])

  const next = theme === 'dark' ? 'light' : 'dark'
  return (
    <button
      className="theme-toggle"
      onClick={() => setTheme(next)}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
    >
      <span key={theme} className="theme-icon">{theme === 'dark' ? '🌙' : '☀️'}</span>
    </button>
  )
}
