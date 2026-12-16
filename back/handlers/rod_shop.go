package handlers

import (
	"errors"
	"net/http"

	"github.com/SmVynt/42trc/back/models"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type rodOffer struct {
	models.Rod
	Owned bool `json:"owned"`
}

func offers(db *gorm.DB, userID uint) *gorm.DB {
	return db.Model(&models.Rod{}).
		Select("rods.*, (rods.price = 0 OR user_rods.rod_id IS NOT NULL) AS owned").
		Joins("LEFT JOIN user_rods ON user_rods.rod_id = rods.id AND user_rods.user_id = ?", userID)
}

func RodShop(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		user, ok := currentUserFromRequest(db, c)
		if !ok {
			return
		}
		var rods []rodOffer
		if err := offers(db, user.ID).Order("rods.price, rods.id").Find(&rods).Error; err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to load rods."})
			return
		}
		c.JSON(http.StatusOK, rods)
	}
}

func requestedRod(db *gorm.DB, c *gin.Context, userID uint) (*rodOffer, bool) {
	var body struct {
		RodID uint `json:"rodId" binding:"required"`
	}
	if c.ShouldBindJSON(&body) != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid rod."})
		return nil, false
	}
	var rod rodOffer
	err := offers(db, userID).Where("rods.id = ?", body.RodID).Take(&rod).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		c.JSON(http.StatusNotFound, gin.H{"message": "Rod not found."})
		return nil, false
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to load rod."})
		return nil, false
	}
	return &rod, true
}

func EquipRod(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		user, ok := currentUserFromRequest(db, c)
		if !ok {
			return
		}
		rod, ok := requestedRod(db, c, user.ID)
		if !ok {
			return
		}
		if !rod.Owned {
			c.JSON(http.StatusForbidden, gin.H{"message": "You don't own this rod."})
			return
		}
		if err := db.Model(user).Update("equipped_rod_id", rod.ID).Error; err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to equip rod."})
			return
		}
		c.JSON(http.StatusOK, gin.H{"message": "Rod equipped.", "user": userResponse(*user)})
	}
}

var errAlreadyOwned = errors.New("You already own this rod.")
var errLowBalance = errors.New("Not enough coins.")

func BuyRod(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		user, ok := currentUserFromRequest(db, c)
		if !ok {
			return
		}
		rod, ok := requestedRod(db, c, user.ID)
		if !ok {
			return
		}
		if rod.Owned || rod.Price <= 0 {
			c.JSON(http.StatusConflict, gin.H{"message": errAlreadyOwned.Error()})
			return
		}
		err := db.Transaction(func(tx *gorm.DB) error {
			purchase := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&models.UserRod{UserID: user.ID, RodID: rod.ID})
			if purchase.Error != nil {
				return purchase.Error
			}
			if purchase.RowsAffected == 0 {
				return errAlreadyOwned
			}
			debit := tx.Model(user).Clauses(clause.Returning{}).Where("wallet >= ?", rod.Price).
				Updates(map[string]any{"wallet": gorm.Expr("wallet - ?", rod.Price), "equipped_rod_id": rod.ID})
			if debit.Error != nil {
				return debit.Error
			}
			if debit.RowsAffected == 0 {
				return errLowBalance
			}
			return nil
		})
		switch err {
		case nil:
			c.JSON(http.StatusOK, gin.H{"user": userResponse(*user)})
		case errAlreadyOwned, errLowBalance:
			c.JSON(http.StatusConflict, gin.H{"message": err.Error()})
		default:
			c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to buy rod."})
		}
	}
}
