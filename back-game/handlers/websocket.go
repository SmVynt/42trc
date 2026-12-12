package handlers

import (
	"log"
	"math/rand"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"

	"github.com/SmVynt/42trc/back-game/models"
	"github.com/SmVynt/42trc/back-game/services"
)

var upgrader = websocket.Upgrader{
	ReadBufferSize:  1024,
	WriteBufferSize: 1024,
	CheckOrigin: func(r *http.Request) bool {
		return true
	},
}

type Hub struct {
	clients    map[*Client]bool
	broadcast  chan interface{}
	register   chan *Client
	unregister chan *Client
	mu         sync.RWMutex

	roomManager *services.RoomManager
	matchmaking services.Matchmaking
	// playerConnMu also protects match registration and lookup.
	matches            map[string]services.TicTacToeMatch
	matchByPlayer      map[string]string
	nextMatchID        uint64
	missedMatchResults map[string]services.TicTacToeMatch
	playerSvc          *services.PlayerService
	playerConns        map[string]*Client
	playerConnMu       sync.RWMutex
}

type Client struct {
	playerID string
	username string
	userID   int64
	conn     *websocket.Conn
	send     chan interface{}
	hub      *Hub
	roomID   int
}

func NewHub(roomManager *services.RoomManager, playerSvc *services.PlayerService) *Hub {
	return &Hub{
		clients:            make(map[*Client]bool),
		broadcast:          make(chan interface{}, 256),
		register:           make(chan *Client),
		unregister:         make(chan *Client),
		roomManager:        roomManager,
		playerSvc:          playerSvc,
		playerConns:        make(map[string]*Client),
		matches:            make(map[string]services.TicTacToeMatch),
		matchByPlayer:      make(map[string]string),
		missedMatchResults: make(map[string]services.TicTacToeMatch),
	}
}

func (h *Hub) Run() {
	for {
		select {
		case client := <-h.register:
			h.mu.Lock()
			h.clients[client] = true
			h.mu.Unlock()
			log.Printf("✅ Client registered: %s", client.playerID)

		case client := <-h.unregister:
			h.playerConnMu.Lock()
			current := h.playerConns[client.playerID] == client
			if current {
				delete(h.playerConns, client.playerID)
				h.pauseTicTacToeMatch(client.playerID)
				h.matchmaking.LeaveQueue(client.playerID)
				h.roomManager.RemovePlayer(client.playerID)
				h.broadcastToRoomLocked(client.roomID, map[string]interface{}{
					"event":    "player:left",
					"playerId": client.playerID,
				}, client)
			}

			h.mu.Lock()
			if _, ok := h.clients[client]; ok {
				delete(h.clients, client)
				close(client.send)
			}
			h.mu.Unlock()

			h.playerConnMu.Unlock()

			log.Printf("❌ Client unregistered: %s", client.playerID)

		case msg := <-h.broadcast:
			h.mu.RLock()
			for client := range h.clients {
				select {
				case client.send <- msg:
				default:
					log.Printf("⚠️ Client send channel full: %s", client.playerID)
				}
			}
			h.mu.RUnlock()
		}
	}
}

func (h *Hub) HandleWebSocket(w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("❌ WebSocket upgrade error: %v", err)
		return
	}

	client := &Client{
		playerID: conn.RemoteAddr().String(),
		conn:     conn,
		send:     make(chan interface{}, 256),
		hub:      h,
	}

	h.register <- client

	go client.readPump()
	go client.writePump()
}

func (c *Client) readPump() {
	defer func() {
		c.hub.unregister <- c
		c.conn.Close()
	}()

	c.conn.SetReadDeadline(time.Now().Add(60 * time.Second))
	c.conn.SetPongHandler(func(string) error {
		c.conn.SetReadDeadline(time.Now().Add(60 * time.Second))
		return nil
	})

	for {
		_, message, err := c.conn.ReadMessage()
		if err != nil {
			if websocket.IsUnexpectedCloseError(err, websocket.CloseGoingAway, websocket.CloseAbnormalClosure) {
				log.Printf("❌ WebSocket error: %v", err)
			}
			break
		}

		decodedMessage, err := decodeGameMessage(message)
		if err != nil {
			log.Printf("❌ JSON unmarshal error: %v", err)
			continue
		}

		c.handleMessage(decodedMessage)
	}
}

func (c *Client) writePump() {
	ticker := time.NewTicker(54 * time.Second)
	defer func() {
		ticker.Stop()
		c.conn.Close()
	}()

	for {
		select {
		case message, ok := <-c.send:
			c.conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if !ok {
				c.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}

			writer, err := c.conn.NextWriter(websocket.TextMessage)
			if err != nil {
				return
			}

			data, err := encodeGameMessage(message)
			if err != nil {
				_ = writer.Close()
				return
			}

			if _, err := writer.Write(data); err != nil {
				return
			}

			if err := writer.Close(); err != nil {
				return
			}

		case <-ticker.C:
			c.conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if err := c.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}

func (c *Client) handleMessage(msg map[string]interface{}) {
	event, _ := msg["event"].(string)

	switch event {
	case "player:join":
		c.handlePlayerJoin(msg)
	case "player:move":
		c.handlePlayerMove(msg)
	case "player:action":
		c.handlePlayerAction(msg)
	case "room:getState":
		c.handleGetRoomState(msg)
	case "room:chat":
		c.handleChat(msg)
	case "ping":
		c.send <- map[string]interface{}{
			"event":     "pong",
			"timestamp": time.Now().UnixMilli(),
		}
	default:
		log.Printf("⚠️ Unknown event: %s", event)
	}
}

func (c *Client) handlePlayerJoin(msg map[string]interface{}) {
	if c.roomID != 0 {
		return
	}
	roomID := asInt(msg["roomId"])
	username := asString(msg["username"])
	playerID := asString(msg["playerId"])
	if playerID == "" {
		playerID = c.playerID
	}
	if token := asString(msg["token"]); token != "" {
		userID, err := services.ResolveSessionUser(token)
		if err != nil {
			log.Printf("Could not verify game session: %v", err)
			return
		}
		c.userID = userID
		playerID = "user_" + strconv.FormatInt(userID, 10)
	} else if strings.HasPrefix(playerID, "user_") {
		return
	}

	log.Printf("[Handler] Player joining room %d as %s", roomID, username)

	if err := c.hub.playerSvc.GetRoom(roomID); err != nil {
		c.hub.playerSvc.CreateRoom(roomID, "Room "+string(rune(roomID)), 4)
	}

	c.hub.playerSvc.CreatePlayer(playerID, username, roomID)

	c.playerID = playerID
	c.username = username
	c.roomID = roomID

	player := &models.Player{
		ID:       playerID,
		Username: username,
		RoomID:   roomID,
		Position: models.Position{X: 0, Y: 0, Z: 0},
		Rotation: models.Rotation{Y: 0},
		State:    "idle",
		JoinedAt: time.Now(),
	}

	c.hub.playerConnMu.Lock()
	defer c.hub.playerConnMu.Unlock()
	c.hub.roomManager.AddPlayerToRoom(roomID, roomID, player)
	c.hub.resumeTicTacToeMatch(c)
	playersInRoom := c.hub.roomManager.GetRoomPlayers(roomID)

	c.hub.broadcastToRoomLocked(roomID, map[string]interface{}{
		"event":         "player:joined",
		"playerId":      playerID,
		"username":      username,
		"playersInRoom": playersInRoom,
	}, nil)

	c.send <- map[string]interface{}{
		"event":   "room:players",
		"players": playersInRoom,
	}

	log.Printf("[Handler] Player %s joined room %d. Total players: %d", playerID, roomID, len(playersInRoom))
}

func (c *Client) handlePlayerMove(msg map[string]interface{}) {
	if c.roomID == 0 {
		return
	}

	positionData, _ := msg["position"].(map[string]interface{})
	rotationData, _ := msg["rotation"].(map[string]interface{})
	state := asString(msg["state"])

	position := models.Position{
		X: float32(asFloat32(positionData["x"])),
		Y: float32(asFloat32(positionData["y"])),
		Z: float32(asFloat32(positionData["z"])),
	}
	rotation := models.Rotation{Y: float32(asFloat32(rotationData["y"]))}

	c.hub.roomManager.UpdatePlayerPosition(c.playerID, position)
	c.hub.roomManager.UpdatePlayerRotation(c.playerID, rotation)
	if state != "" {
		c.hub.roomManager.UpdatePlayerState(c.playerID, state)
	}

	go func() {
		c.hub.playerSvc.UpdatePlayerPosition(c.playerID, position.X, position.Y, position.Z)
		c.hub.playerSvc.UpdatePlayerRotation(c.playerID, rotation.Y)
	}()

	c.hub.BroadcastToRoom(c.roomID, map[string]interface{}{
		"event":    "player:moved",
		"playerId": c.playerID,
		"position": position,
		"rotation": rotation,
		"state":    state,
	}, c)
}

func (c *Client) handlePlayerAction(msg map[string]interface{}) {
	if c.roomID == 0 {
		return
	}

	action := asString(msg["action"])
	switch action {
	case "tictactoe:joinQueue", "tictactoe:leaveQueue":
		c.handleMatchmakingAction(action)
		return
	case "tictactoe:leaveMatch":
		c.handleTicTacToeLeave(msg["payload"])
		return
	case "tictactoe:move":
		c.handleTicTacToeMove(msg["payload"])
		return
	}
	payload := msg["payload"]

	log.Printf("[Handler] Player action: %s from %s", action, c.playerID)

	go c.hub.playerSvc.LogPlayerEvent(c.playerID, c.roomID, "action:"+action, payload)

	c.hub.BroadcastToRoom(c.roomID, map[string]interface{}{
		"event":    "player:action",
		"playerId": c.playerID,
		"action":   action,
		"payload":  payload,
	}, nil)
}

func (c *Client) handleMatchmakingAction(action string) {
	h := c.hub
	h.playerConnMu.Lock()
	defer h.playerConnMu.Unlock()

	if c.userID == 0 {
		c.sendMatchmakingUpdate("tictactoe:error", "Sign in to play tic-tac-toe.")
		return
	}
	if h.playerConns[c.playerID] != c {
		return
	}

	if matchID := h.matchByPlayer[c.playerID]; matchID != "" {
		c.sendMatchmakingUpdate("tictactoe:matched", h.matches[matchID])
		return
	}

	if action == "tictactoe:leaveQueue" {
		h.matchmaking.LeaveQueue(c.playerID)
		c.sendMatchmakingUpdate("tictactoe:idle", nil)
		return
	}

	pair := h.matchmaking.JoinQueue(c.playerID)
	if pair == nil {
		c.sendMatchmakingUpdate("tictactoe:waiting", nil)
		return
	}

	xPlayer, oPlayer := h.playerConns[pair.FirstPlayerID], h.playerConns[pair.SecondPlayerID]
	if rand.Intn(2) == 1 {
		xPlayer, oPlayer = oPlayer, xPlayer
	}

	h.nextMatchID++
	match := services.TicTacToeMatch{
		ID:        strconv.FormatUint(h.nextMatchID, 10),
		XPlayerID: xPlayer.playerID,
		XUsername: xPlayer.username,
		XUserID:   xPlayer.userID,
		OPlayerID: oPlayer.playerID,
		OUsername: oPlayer.username,
		OUserID:   oPlayer.userID,
		Turn:      "X",
		Version:   1,
	}
	h.matches[match.ID] = match
	h.matchByPlayer[match.XPlayerID] = match.ID
	h.matchByPlayer[match.OPlayerID] = match.ID

	xPlayer.sendMatchmakingUpdate("tictactoe:matched", match)
	oPlayer.sendMatchmakingUpdate("tictactoe:matched", match)
}

func (c *Client) sendMatchmakingUpdate(action string, payload interface{}) {
	select {
	case c.send <- map[string]interface{}{
		"event":   "player:action",
		"action":  action,
		"payload": payload,
	}:
	default:
		log.Printf("Matchmaking update dropped for %s: send channel full", c.playerID)
	}
}

func (c *Client) handleGetRoomState(msg map[string]interface{}) {
	roomID := asInt(msg["roomId"])
	c.hub.playerConnMu.RLock()
	defer c.hub.playerConnMu.RUnlock()
	players := c.hub.roomManager.GetRoomPlayers(roomID)

	c.send <- map[string]interface{}{
		"event":     "room:state",
		"roomId":    roomID,
		"players":   players,
		"timestamp": time.Now().UnixMilli(),
	}
}

func (c *Client) handleChat(msg map[string]interface{}) {
	if c.roomID == 0 {
		return
	}

	message := asString(msg["message"])

	c.hub.BroadcastToRoom(c.roomID, map[string]interface{}{
		"event":     "room:message",
		"playerId":  c.playerID,
		"message":   message,
		"timestamp": time.Now().UnixMilli(),
	}, nil)
}

func (h *Hub) BroadcastToRoom(roomID int, message interface{}, excludeClient *Client) {
	h.playerConnMu.RLock()
	defer h.playerConnMu.RUnlock()
	h.broadcastToRoomLocked(roomID, message, excludeClient)
}

// The caller holds playerConnMu while selecting and notifying room members.
func (h *Hub) broadcastToRoomLocked(roomID int, message interface{}, excludeClient *Client) {
	for _, player := range h.roomManager.GetRoomPlayers(roomID) {
		if client, ok := h.playerConns[player.ID]; ok {
			if excludeClient != nil && client == excludeClient {
				continue
			}
			select {
			case client.send <- message:
			default:
				log.Printf("⚠️ Client channel full: %s", player.ID)
			}
		}
	}
}
