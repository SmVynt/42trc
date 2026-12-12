package handlers

import (
	"context"
	"log"
	"time"

	"github.com/SmVynt/42trc/back-game/services"
)

func (c *Client) handleTicTacToeMove(payload interface{}) {
	fields, _ := payload.(map[string]interface{})
	matchID := asString(fields["matchId"])
	cell, hasCell := fields["cell"].(float64)
	version, hasVersion := fields["version"].(float64)

	h := c.hub
	h.playerConnMu.Lock()
	defer h.playerConnMu.Unlock()

	if h.playerConns[c.playerID] != c {
		return
	}
	match, exists := h.matches[matchID]
	if !exists || h.matchByPlayer[c.playerID] != matchID {
		c.sendMatchmakingUpdate("tictactoe:error", "match is unavailable")
		return
	}
	if match.XReconnectDeadline != 0 || match.OReconnectDeadline != 0 {
		c.sendMatchmakingUpdate("tictactoe:state", match)
		return
	}
	if !hasCell || cell < 0 || cell >= float64(len(match.Board)) || cell != float64(int(cell)) || !hasVersion {
		c.sendMatchmakingUpdate("tictactoe:error", "invalid move payload")
		return
	}
	if version != float64(match.Version) {
		c.sendMatchmakingUpdate("tictactoe:state", match)
		return
	}
	if err := match.ApplyMove(c.playerID, int(cell)); err != nil {
		c.sendMatchmakingUpdate("tictactoe:error", err.Error())
		return
	}

	if match.Result != "" {
		if !h.finishTicTacToeMatch(match) {
			c.sendMatchmakingUpdate("tictactoe:error", "Could not save the result. Try your last move again.")
		}
		return
	}
	h.matches[matchID] = match
	h.broadcastTicTacToeState(match)
}

func (c *Client) handleTicTacToeLeave(payload interface{}) {
	fields, _ := payload.(map[string]interface{})
	matchID := asString(fields["matchId"])

	h := c.hub
	h.playerConnMu.Lock()
	defer h.playerConnMu.Unlock()
	if h.playerConns[c.playerID] != c {
		return
	}
	match, ok := h.matches[matchID]
	if !ok || h.matchByPlayer[c.playerID] != matchID {
		c.sendMatchmakingUpdate("tictactoe:error", "Match is unavailable.")
		return
	}
	if !h.expireTicTacToeMatch(matchID) {
		c.sendMatchmakingUpdate("tictactoe:error", "Could not save the result. Try again.")
		return
	}
	if _, active := h.matches[matchID]; !active {
		c.sendMatchmakingUpdate("tictactoe:left", nil)
		return
	}

	match.Result = "X"
	if c.playerID == match.XPlayerID {
		match.Result = "O"
	}
	match.Turn = ""
	match.Version++
	if !h.finishTicTacToeMatch(match) {
		c.sendMatchmakingUpdate("tictactoe:error", "Could not save the result. Try again.")
		return
	}
	c.sendMatchmakingUpdate("tictactoe:left", nil)
}

const ticTacToeReconnectWindow = 15 * time.Second

// Match lifecycle helpers are called with playerConnMu held.
func (h *Hub) pauseTicTacToeMatch(playerID string) {
	match, ok := h.matches[h.matchByPlayer[playerID]]
	if !ok {
		return
	}

	deadline := time.Now().Add(ticTacToeReconnectWindow).UnixMilli()
	if playerID == match.XPlayerID {
		if match.XReconnectDeadline != 0 {
			return
		}
		match.XReconnectDeadline = deadline
	} else {
		if match.OReconnectDeadline != 0 {
			return
		}
		match.OReconnectDeadline = deadline
	}
	h.matches[match.ID] = match
	h.broadcastTicTacToeState(match)
	h.scheduleTicTacToeExpiry(match.ID, time.Until(time.UnixMilli(deadline)))
}

func (h *Hub) scheduleTicTacToeExpiry(matchID string, delay time.Duration) {
	time.AfterFunc(delay, func() {
		h.playerConnMu.Lock()
		defer h.playerConnMu.Unlock()
		if !h.expireTicTacToeMatch(matchID) {
			h.scheduleTicTacToeExpiry(matchID, time.Second)
		}
	})
}

func (h *Hub) resumeTicTacToeMatch(c *Client) {
	playerID := c.playerID
	matchID := h.matchByPlayer[playerID]
	h.expireTicTacToeMatch(matchID)
	h.playerConns[playerID] = c

	if result, ok := h.missedMatchResults[playerID]; ok {
		delete(h.missedMatchResults, playerID)
		c.sendMatchmakingUpdate("tictactoe:resume", result)
	}
	if match, ok := h.matches[matchID]; ok {
		now := time.Now().UnixMilli()
		if playerID == match.XPlayerID && match.XReconnectDeadline > now {
			match.XReconnectDeadline = 0
		}
		if playerID == match.OPlayerID && match.OReconnectDeadline > now {
			match.OReconnectDeadline = 0
		}
		h.matches[matchID] = match
		c.sendMatchmakingUpdate("tictactoe:resume", match)
		opponentID := match.XPlayerID
		if playerID == opponentID {
			opponentID = match.OPlayerID
		}
		if opponent := h.playerConns[opponentID]; opponent != nil {
			opponent.sendMatchmakingUpdate("tictactoe:state", match)
		}
	}
}

// A failed stats write leaves the expired match paused for another attempt.
func (h *Hub) expireTicTacToeMatch(matchID string) bool {
	match, ok := h.matches[matchID]
	if !ok {
		return true
	}
	deadline, winner := match.XReconnectDeadline, "O"
	if other := match.OReconnectDeadline; other != 0 && (deadline == 0 || other < deadline) {
		deadline, winner = other, "X"
	}
	if deadline == 0 || deadline > time.Now().UnixMilli() {
		return true
	}
	match.Result = winner
	match.Turn = ""
	match.Version++
	return h.finishTicTacToeMatch(match)
}

func (h *Hub) finishTicTacToeMatch(match services.TicTacToeMatch) bool {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if err := h.playerSvc.UpdateTicTacToeStats(ctx, match); err != nil {
		log.Printf("Could not update stats for tic-tac-toe match %s: %v", match.ID, err)
		return false
	}

	delete(h.matches, match.ID)
	for _, playerID := range [2]string{match.XPlayerID, match.OPlayerID} {
		delete(h.matchByPlayer, playerID)
		if h.playerConns[playerID] == nil {
			h.missedMatchResults[playerID] = match
		}
	}
	h.broadcastTicTacToeState(match)
	return true
}

func (h *Hub) broadcastTicTacToeState(match services.TicTacToeMatch) {
	for _, playerID := range [2]string{match.XPlayerID, match.OPlayerID} {
		if player := h.playerConns[playerID]; player != nil {
			player.sendMatchmakingUpdate("tictactoe:state", match)
		}
	}
}
