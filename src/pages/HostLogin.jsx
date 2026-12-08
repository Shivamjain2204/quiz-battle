import { Link } from 'react-router-dom'
import Logo from '../components/Logo'
import HostAuthForm from '../components/HostAuthForm'

// Shown when someone opens a /host page without being logged in as a host.
// After login, the session updates and the host page shows by itself.
export default function HostLogin() {
  return (
    <div className="page narrow">
      <div className="brand">
        <Logo />
        <h1>Host login</h1>
        <p className="muted">Hosts need an account to create quizzes. Players don't.</p>
      </div>

      <div className="card">
        <HostAuthForm />
      </div>

      <p className="center muted"><Link to="/">← Join a game instead</Link></p>
    </div>
  )
}
