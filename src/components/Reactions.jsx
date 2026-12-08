import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../supabaseClient'
import { REACTIONS } from '../avatars'

// ---------------------------------------------------------------------
// Realtime BROADCAST: send small messages between browsers directly,
// without saving anything in the database. Perfect for emoji reactions.
// ---------------------------------------------------------------------
export function useReactionChannel(gameId, onReaction) {
  const channelRef = useRef(null)
  const onReactionRef = useRef(onReaction)
  onReactionRef.current = onReaction

  useEffect(() => {
    const channel = supabase.channel(`reactions-${gameId}`)
    channel
      .on('broadcast', { event: 'react' }, ({ payload }) => {
        // only accept emojis from our list
        if (payload && REACTIONS.includes(payload.emoji)) onReactionRef.current?.(payload)
      })
      .subscribe()
    channelRef.current = channel
    return () => { supabase.removeChannel(channel) }
  }, [gameId])

  return useCallback((payload) => {
    channelRef.current?.send({ type: 'broadcast', event: 'react', payload })
  }, [])
}

// Keeps a short list of emojis that float up and disappear after ~3 seconds
export function useFloatingEmojis() {
  const [items, setItems] = useState([])
  const add = useCallback(({ emoji, name, avatar }) => {
    const id = Math.random().toString(36).slice(2)
    const item = {
      id, emoji,
      name: String(name || '').slice(0, 20),
      avatar: avatar || '',
      left: 8 + Math.random() * 84,      // % from the left
      drift: (Math.random() - 0.5) * 80, // px sideways wobble
    }
    setItems((list) => [...list.slice(-40), item])
    setTimeout(() => setItems((list) => list.filter((x) => x.id !== id)), 3200)
  }, [])
  return [items, add]
}

export function FloatingEmojis({ items, showNames = false }) {
  return (
    <div className="float-layer" aria-hidden="true">
      {items.map((r) => (
        <span key={r.id} className="float-emoji" style={{ left: `${r.left}%`, '--drift': `${r.drift}px` }}>
          <span className="float-icon">{r.emoji}</span>
          {showNames && r.name && <span className="float-name">{r.avatar} {r.name}</span>}
        </span>
      ))}
    </div>
  )
}

// Row of emoji buttons for players (with a small cooldown so nobody spams)
export function ReactionBar({ onSend }) {
  const [cooling, setCooling] = useState(false)
  function send(emoji) {
    if (cooling) return
    onSend(emoji)
    setCooling(true)
    setTimeout(() => setCooling(false), 700)
  }
  return (
    <div className={`reaction-bar ${cooling ? 'cooling' : ''}`}>
      {REACTIONS.map((e) => (
        <button key={e} type="button" className="reaction-btn" onClick={() => send(e)} aria-label={`React ${e}`}>
          {e}
        </button>
      ))}
    </div>
  )
}
