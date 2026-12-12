package handlers

import (
	"database/sql"
	"errors"
	"math"
	"math/rand"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/SmVynt/42trc/back/internal/auth"
	"github.com/SmVynt/42trc/back/models"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// pendingCasts holds the fish rolled by CastFish for each user until it is
// caught. CatchFish only saves this fish, so the client can't pick one.
// A cast expires after castTTL, so it can't be kept open and caught later.
const castTTL = 5 * 60 * time.Second

type pendingCast struct {
	FishID uint
	CastAt time.Time
}

var (
	pendingCasts   = map[uint]pendingCast{}
	pendingCastsMu sync.Mutex
)

// fishItemID maps a fish to its inventory item, e.g. "Carp" -> "fish_carp".
func fishItemID(name string) string {
	return "fish_" + strings.ToLower(name)
}

// CastFish picks a random fish weighted by Rarity (higher = more common)
// and returns it. The pick happens server-side so the client can't choose.
func CastFish(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		user, ok := currentUserFromRequest(db, c)
		if !ok {
			return
		}

		var fish []models.Fish
		if err := db.Find(&fish).Error; err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load fish"})
			return
		}
		if len(fish) == 0 {
			c.JSON(http.StatusNotFound, gin.H{"error": "no fish available"})
			return
		}

		// Sum all weights
		total := 0
		for _, f := range fish {
			total += f.Rarity
		}

		// Roll a number in [0, total) and walk the list subtracting weights.
		picked := fish[len(fish)-1] // fallback (shouldn't happen if total > 0)
		roll := rand.Intn(total)
		for _, f := range fish {
			roll -= f.Rarity
			if roll < 0 {
				picked = f
				break
			}
		}

		pendingCastsMu.Lock()
		pendingCasts[user.ID] = pendingCast{FishID: picked.ID, CastAt: time.Now()}
		pendingCastsMu.Unlock()

		c.JSON(http.StatusOK, picked)
	}
}

// GetRods returns all rods (catalog) for the client to choose from
func GetRods(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		var rods []models.Rod
		if err := db.Order("id").Find(&rods).Error; err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load rods"})
			return
		}
		c.JSON(http.StatusOK, rods)
	}
}

// CreateRods inserts the base rods if they don't exist yet
func CreateRods(db *gorm.DB) error {
	rods := []models.Rod{
		{Name: "Piscine Rod", BarHeight: 18, Control: 0.8, CatchRate: 0.28},
		{Name: "Cadet Rod", BarHeight: 24, Control: 1.0, CatchRate: 0.35},
		{Name: "Internship Rod", BarHeight: 30, Control: 1.3, CatchRate: 0.45},
	}
	for i := range rods {
		if err := db.Where("name = ?", rods[i].Name).FirstOrCreate(&rods[i]).Error; err != nil {
			return err
		}
	}
	return nil
}

// CreateFish inserts the base fish if they don't exist yet
func CreateFish(db *gorm.DB) error {
	fish := []models.Fish{
		{Name: "Carp", Speed: 0.28, EscapeRate: 0.35, Rarity: 10, MinWeight: 0.5, MaxWeight: 4}, // slow, forgiving
		{Name: "Perch", Speed: 0.35, EscapeRate: 0.40, Rarity: 7, MinWeight: 0.2, MaxWeight: 2},
		{Name: "Bass", Speed: 0.42, EscapeRate: 0.45, Rarity: 5, MinWeight: 0.3, MaxWeight: 3},
		{Name: "Pike", Speed: 0.62, EscapeRate: 0.60, Rarity: 2, MinWeight: 1.0, MaxWeight: 12}, // fast, punishing
		{Name: "Koi", Speed: 0.55, EscapeRate: 0.55, Rarity: 1, MinWeight: 1.0, MaxWeight: 8},   // rarest, valuable
	}
	for i := range fish {
		if err := db.Where("name = ?", fish[i].Name).
			Assign(fish[i]).
			FirstOrCreate(&fish[i]).Error; err != nil {
			return err
		}
	}

	items := []models.Item{
		{ID: fishItemID("Carp"), Name: "Carp", Category: "fish", IsSellable: true, Price: 5},
		{ID: fishItemID("Perch"), Name: "Perch", Category: "fish", IsSellable: true, Price: 7},
		{ID: fishItemID("Bass"), Name: "Bass", Category: "fish", IsSellable: true, Price: 10},
		{ID: fishItemID("Pike"), Name: "Pike", Category: "fish", IsSellable: true, Price: 25},
		{ID: fishItemID("Koi"), Name: "Koi", Category: "fish", IsSellable: true, Price: 40},
	}
	for i := range items {
		if err := db.Where("id = ?", items[i].ID).
			Assign(items[i]).
			FirstOrCreate(&items[i]).Error; err != nil {
			return err
		}
	}
	return nil
}

// addFishToInventory gives the user one fish: new inventory row or quantity +1.
func addFishToInventory(tx *gorm.DB, userID uint, itemID string) error {
	var inv models.UserInventory
	err := tx.Where("user_id = ? AND item_id = ?", userID, itemID).First(&inv).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return createInventoryItem(tx, userID, itemID)
	}
	if err != nil {
		return err
	}
	return incrementInventoryItem(tx, inv.ID)
}

// createInventoryItem adds a new inventory row with quantity 1.
func createInventoryItem(tx *gorm.DB, userID uint, itemID string) error {
	return tx.Create(&models.UserInventory{
		UserID:   userID,
		ItemID:   itemID,
		Quantity: 1,
	}).Error
}

// incrementInventoryItem adds 1 to an existing inventory row.
func incrementInventoryItem(tx *gorm.DB, inventoryID uint) error {
	return tx.Model(&models.UserInventory{}).
		Where("id = ?", inventoryID).
		Update("quantity", gorm.Expr("quantity + ?", 1)).Error
}

// previousBestWeight returns the user's heaviest catch of this fish so far.
// Valid is false if they never caught it.
func previousBestWeight(tx *gorm.DB, userID, fishID uint) (sql.NullFloat64, error) {
	var best sql.NullFloat64
	err := tx.Model(&models.FishCatch{}).
		Select("MAX(weight)").
		Where("user_id = ? AND fish_id = ?", userID, fishID).
		Row().Scan(&best)
	return best, err
}

// CatchFish saves the user's pending fish (rolled by CastFish) as a catch.
func CatchFish(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		user, ok := currentUserFromRequest(db, c)
		if !ok {
			return
		}

		pendingCastsMu.Lock()
		cast, found := pendingCasts[user.ID]
		delete(pendingCasts, user.ID)
		pendingCastsMu.Unlock()

		if !found {
			c.JSON(http.StatusBadRequest, gin.H{"message": "No fish on the line."})
			return
		}
		if time.Since(cast.CastAt) > castTTL {
			c.JSON(http.StatusBadRequest, gin.H{"message": "Cast expired."})
			return
		}

		var fish models.Fish
		if err := db.First(&fish, cast.FishID).Error; err != nil {
			c.JSON(http.StatusNotFound, gin.H{"message": "Fish not found."})
			return
		}

		// Random weight in the fish's range, rounded to 2 decimals (kg).
		weight := fish.MinWeight + rand.Float64()*(fish.MaxWeight-fish.MinWeight)
		weight = math.Round(weight*100) / 100

		catch := models.FishCatch{
			UserID: user.ID,
			FishID: fish.ID,
			Weight: weight,
		}

		// Previous best for this fish (Valid=false means first catch).
		prevBest, err := previousBestWeight(db, user.ID, fish.ID)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to load previous best."})
			return
		}

		// Save the catch (leaderboard) and add the fish to the inventory together.
		err = db.Transaction(func(tx *gorm.DB) error {
			if err := tx.Create(&catch).Error; err != nil {
				return err
			}
			return addFishToInventory(tx, user.ID, fishItemID(fish.Name))
		})

		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to save catch."})
			return
		}

		resp := gin.H{
			"message":      "Fish caught.",
			"catch":        catch,
			"fish":         fish,
			"firstCatch":   !prevBest.Valid,
			"personalBest": prevBest.Valid && weight > prevBest.Float64,
		}
		if prevBest.Valid {
			resp["previousBest"] = prevBest.Float64
		}

		c.JSON(http.StatusCreated, resp)
	}
}

// EquipRod stores which rod the current user has equipped.
func EquipRod(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		authHeader := c.GetHeader("Authorization")
		token := ""
		if strings.HasPrefix(authHeader, "Bearer ") {
			token = strings.TrimPrefix(authHeader, "Bearer ")
		}
		if token == "" {
			token = c.Query("token")
		}
		if token == "" {
			c.JSON(http.StatusUnauthorized, gin.H{"message": "Missing auth token."})
			return
		}

		claims, err := auth.ParseSessionToken(token)
		if err != nil {
			c.JSON(http.StatusUnauthorized, gin.H{"message": "Invalid or expired token."})
			return
		}

		var user models.User
		if err := db.Where("email = ?", claims.Email).First(&user).Error; err != nil {
			c.JSON(http.StatusNotFound, gin.H{"message": "User not found."})
			return
		}

		var body struct {
			RodID uint `json:"rodId"`
		}
		if err := c.ShouldBindJSON(&body); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid request body."})
			return
		}

		// verify the rod exists
		var rod models.Rod
		if err := db.First(&rod, body.RodID).Error; err != nil {
			c.JSON(http.StatusNotFound, gin.H{"message": "Rod not found."})
			return
		}

		user.EquippedRodID = &rod.ID
		if err := db.Save(&user).Error; err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to equip rod."})
			return
		}

		c.JSON(http.StatusOK, gin.H{
			"message": "Rod equipped.",
			"user":    userResponse(user),
		})
	}
}

// GetLeaderboard returns the top 10 players: by number of catches (type=count)
// or by their biggest single fish (type=biggest).
func GetLeaderboard(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		switch c.DefaultQuery("type", "count") {
		case "count":
			var rows []struct {
				Username string `json:"username"`
				Catches  int    `json:"catches"`
			}
			if err := db.Raw(`
				SELECT u.username, COUNT(*) AS catches
				FROM fish_catches fc
				JOIN users u ON u.id = fc.user_id
				GROUP BY u.username
				ORDER BY catches DESC
				LIMIT 10`).Scan(&rows).Error; err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to load leaderboard."})
				return
			}
			c.JSON(http.StatusOK, gin.H{"leaderboard": rows})

		case "biggest":
			var rows []struct {
				Username string  `json:"username"`
				Fish     string  `json:"fish"`
				Weight   float64 `json:"weight"`
			}
			// Best single catch per player, then the top 10 of those.
			if err := db.Raw(`
				SELECT username, fish, weight FROM (
					SELECT DISTINCT ON (fc.user_id) u.username, f.name AS fish, fc.weight
					FROM fish_catches fc
					JOIN users u ON u.id = fc.user_id
					JOIN fish f ON f.id = fc.fish_id
					ORDER BY fc.user_id, fc.weight DESC
				) best
				ORDER BY weight DESC
				LIMIT 10`).Scan(&rows).Error; err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to load leaderboard."})
				return
			}
			c.JSON(http.StatusOK, gin.H{"leaderboard": rows})

		default:
			c.JSON(http.StatusBadRequest, gin.H{"message": "type must be count or biggest."})
		}
	}
}

// GetJournal returns every fish species, most common first, with the
// current user's catch count and biggest catch (0 if never caught)
func GetJournal(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		user, ok := currentUserFromRequest(db, c)
		if !ok {
			return
		}

		var rows []struct {
			ID        uint    `json:"id"`
			Name      string  `json:"name"`
			Rarity    int     `json:"rarity"`
			MinWeight float64 `json:"minWeight"`
			MaxWeight float64 `json:"maxWeight"`
			Caught    int     `json:"caught"`
			Biggest   float64 `json:"biggest"`
		}
		if err := db.Raw(`
			SELECT f.id, f.name, f.rarity, f.min_weight, f.max_weight,
				COUNT(fc.fish_id) AS caught,
				COALESCE(MAX(fc.weight), 0) AS biggest
			FROM fish f
			LEFT JOIN fish_catches fc ON fc.fish_id = f.id AND fc.user_id = ?
			GROUP BY f.id
			ORDER BY f.rarity DESC, f.name`, user.ID).Scan(&rows).Error; err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to load journal."})
			return
		}
		c.JSON(http.StatusOK, gin.H{"journal": rows})
	}
}
