import { useState } from 'react'
import './App.css'
import PlayersList from './components/PlayersList'

function App() {
  const [count, setCount] = useState(0)

  return (
    <PlayersList />
  )
     
}

export default App
