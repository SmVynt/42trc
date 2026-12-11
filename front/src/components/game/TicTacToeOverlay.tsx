import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { gameSocket } from '../../services/gameSocket'
import type { GameMessage } from './utils/gameCodec'
import { ticTacToeColors } from './utils/picnicTable'
import './TicTacToeOverlay.css'

type Mark = 'X' | 'O'

const emptyBoard = Array<Mark | ''>(9).fill('')
const winningLines = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
]

const boardPalette = {
  '--board-frame': ticTacToeColors.frame,
  '--tile-light': ticTacToeColors.lightTile,
  '--tile-sand': ticTacToeColors.sandTile,
  '--mark-x': ticTacToeColors.X,
  '--mark-o': ticTacToeColors.O,
} as CSSProperties

export type TicTacToeMatch = {
  xReconnectDeadline?: number
  oReconnectDeadline?: number
  id: string
  xUsername: string
  oUsername: string
  xPlayerId: string
  oPlayerId: string
  board: (Mark | '')[]
  turn: Mark | ''
  version: number
  result?: Mark | 'draw'
}

export default function TicTacToeOverlay({ onClose, resumedMatch }: { onClose: () => void; resumedMatch: TicTacToeMatch | null }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const confirmation = useRef<HTMLDialogElement>(null)
  const keepPlaying = useRef<HTMLButtonElement>(null)
  const cancelSearchIntent = useRef<'stay' | 'hub' | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [searching, setSearching] = useState(false)
  const [match, setMatch] = useState<TicTacToeMatch | null>(resumedMatch)
  const [error, setError] = useState('')
  const mark = match?.xPlayerId === gameSocket.playerId ? 'X' : 'O'
  const [now, setNow] = useState(Date.now)
  const deadline = match?.result ? undefined : match?.xReconnectDeadline ?? match?.oReconnectDeadline
  const canMove = Boolean(match && !match.result && !deadline && match.turn === mark)
  const board = match?.board ?? emptyBoard
  const winner = match?.result
  const winningLine = winner === 'X' || winner === 'O'
    ? winningLines.find((line) => line.every((cell) => board[cell] === winner))
    : undefined
  const firstCell = winningLine?.[0]
  const lastCell = winningLine?.[2]

  useEffect(() => {
    dialog.current?.showModal()

    const handleAction = ({ action, payload }: GameMessage) => {
      switch (action) {
        case 'tictactoe:waiting':
          setSearching(true)
          break
        case 'tictactoe:idle':
          if (cancelSearchIntent.current === 'hub') onClose()
          cancelSearchIntent.current = null
          setSearching(false)
          break
        case 'tictactoe:matched':
        case 'tictactoe:state':
          cancelSearchIntent.current = null
          setMatch(payload as TicTacToeMatch)
          setSearching(false)
          setError('')
          break
        case 'tictactoe:left':
          onClose()
          break
        case 'tictactoe:error':
          cancelSearchIntent.current = null
          setLeaving(false)
          setSearching(false)
          setError(String(payload))
          break
      }
    }

    gameSocket.on('player:action', handleAction)
    return () => gameSocket.off('player:action', handleAction)
  }, [onClose])

  useEffect(() => {
    if (resumedMatch) setMatch(resumedMatch)
  }, [resumedMatch])

  useEffect(() => {
    if (!deadline) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [deadline])

  useEffect(() => {
    if (!winner) return
    confirmation.current?.close()
    const timer = window.setTimeout(onClose, 5000)
    return () => window.clearTimeout(timer)
  }, [winner, onClose])

  const cancelSearch = (intent: 'stay' | 'hub') => {
    if (cancelSearchIntent.current) return
    cancelSearchIntent.current = intent
    gameSocket.sendAction('tictactoe:leaveQueue')
  }

  const close = () => {
    if (match && !winner) {
      if (!leaving && !confirmation.current?.open) {
        confirmation.current?.showModal()
        keepPlaying.current?.focus()
      }
      return
    }
    if (searching) {
      cancelSearch('hub')
      return
    }
    onClose()
  }

  const escapeBoard = () => {
    if (searching) {
      cancelSearch('stay')
    } else if (match && !winner) {
      close()
    }
  }

  const handleEscape = (event: KeyboardEvent<HTMLDialogElement>, onEscape: () => void) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    if (!event.repeat) onEscape()
  }

  let status = searching ? 'Looking for an opponent…' : 'Find an opponent to start a match.'
  if (match?.result) {
    status = match.result === 'draw' ? 'Draw' : match.result === mark ? 'You won!' : 'Your opponent won'
  } else if (deadline) {
    const seconds = Math.min(15, Math.max(0, Math.ceil((deadline - now) / 1000)))
    status = `Waiting for reconnection… ${seconds}s`
  } else if (match) {
    const opponent = (mark === 'X' ? match.oUsername : match.xUsername) || 'Opponent'
    status = canMove ? 'Your turn' : `${opponent}’s turn`
  }

  return (
    <>
      <dialog
        ref={dialog}
        className="tic-tac-toe"
        style={boardPalette}
        aria-labelledby="tic-tac-toe-title"
        onKeyDown={(event) => handleEscape(event, escapeBoard)}
        onCancel={(event) => {
          event.preventDefault()
          escapeBoard()
        }}
      >
        <header>
          <h2 id="tic-tac-toe-title">Tic-Tac-Toe</h2>
          {match && <span>You play as {mark}</span>}
        </header>
        <p role="status">{status}</p>

        <div className="tic-tac-toe-board" aria-label="Game board" role="group">
          {board.map((cell, index) => (
            <button
              key={index}
              type="button"
              aria-label={`Cell ${index + 1}, ${cell || 'empty'}`}
              data-mark={cell}
              disabled={!canMove || Boolean(cell)}
              onClick={() => {
                if (!match || !canMove || cell) return
                gameSocket.sendAction('tictactoe:move', {
                  matchId: match.id,
                  cell: index,
                  version: match.version,
                })
              }}
            >
              {cell}
            </button>
          ))}
          {firstCell !== undefined && lastCell !== undefined && (
            <svg className="tic-tac-toe-win" viewBox="0 0 300 300" aria-hidden="true" data-mark={winner}>
              <line
                x1={(firstCell % 3) * 100 + 50}
                y1={Math.floor(firstCell / 3) * 100 + 50}
                x2={(lastCell % 3) * 100 + 50}
                y2={Math.floor(lastCell / 3) * 100 + 50}
                pathLength="1"
              />
            </svg>
          )}
        </div>

        {error && <p role="alert">{error}</p>}
        <footer>
          {!match && !searching && (
            <button type="button" onClick={() => {
              setError('')
              setSearching(true)
              gameSocket.sendAction('tictactoe:joinQueue')
            }}>
              Find opponent
            </button>
          )}
          {!match && searching && (
            <button type="button" onClick={() => cancelSearch('stay')}>
              Cancel search
            </button>
          )}
          <button type="button" onClick={close} disabled={leaving && !winner}>
            {match && !winner ? 'Leave match' : 'Return to hub'}
          </button>
        </footer>
      </dialog>
      <dialog
        ref={confirmation}
        className="tic-tac-toe tic-tac-toe-confirmation"
        style={boardPalette}
        aria-labelledby="tic-tac-toe-leave-title"
        onKeyDown={(event) => handleEscape(event, () => confirmation.current?.close())}
        onCancel={(event) => {
          event.preventDefault()
          confirmation.current?.close()
        }}
      >
        <h2 id="tic-tac-toe-leave-title">Are you sure?</h2>
        <p>Leaving counts as a loss.</p>
        <footer>
          <button type="button" onClick={() => {
            confirmation.current?.close()
            if (!match || winner) return
            setError('')
            setLeaving(true)
            gameSocket.sendAction('tictactoe:leaveMatch', { matchId: match.id })
          }}>Yes</button>
          <button ref={keepPlaying} type="button" onClick={() => confirmation.current?.close()}>No</button>
        </footer>
      </dialog>
    </>
  )
}
