import { Routes, Route, Navigate } from 'react-router-dom'
import { useSession, isRealUser } from './useSession'
import Home from './pages/Home'
import HostLogin from './pages/HostLogin'
import Dashboard from './pages/Dashboard'
import QuizEditor from './pages/QuizEditor'
import HostGame from './pages/HostGame'
import PlayGame from './pages/PlayGame'

// Host pages need an email login. If not logged in, show the login page.
function HostOnly({ session, children }) {
  if (session === undefined) return <div className="center muted">Loading…</div>
  if (!isRealUser(session)) return <HostLogin />
  return children
}

export default function App() {
  const session = useSession()

  return (
    <Routes>
      <Route path="/" element={<Home session={session} />} />
      <Route path="/play/:gameId" element={<PlayGame session={session} />} />

      <Route path="/host" element={<HostOnly session={session}><Dashboard session={session} /></HostOnly>} />
      <Route path="/host/quiz/:quizId" element={<HostOnly session={session}><QuizEditor /></HostOnly>} />
      <Route path="/host/game/:gameId" element={<HostOnly session={session}><HostGame /></HostOnly>} />

      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
  )
}
