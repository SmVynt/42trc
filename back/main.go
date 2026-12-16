package main

import (
	"context"
	"log"
	"os"

	"github.com/SmVynt/42trc/back/database"
	"github.com/SmVynt/42trc/back/handlers"
	"github.com/SmVynt/42trc/back/models"
	"github.com/SmVynt/42trc/back/services"
	"github.com/gin-gonic/gin"
	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load("../.env")

	database.Connect()

	err := database.DB.AutoMigrate(
		&models.Item{},
		&models.GamblingLog{},
		&models.User{},
		&models.UserCursus{},
		&models.UserProject{},
		&models.UserInventory{},
		&models.Rod{},
		&models.UserRod{},
		&models.Fish{},
		&models.FishCatch{},
		&models.TeamMetadata{},
		&models.ProjectMetadata{},
	)
	if err != nil {
		log.Fatal("AutoMigrate failed: ", err)
	}

	if err := handlers.CreateRods(database.DB); err != nil {
		log.Fatal("create rods failed: ", err)
	}
	if err := handlers.CreateFish(database.DB); err != nil {
		log.Fatal("create fish failed: ", err)
	}
	profileSyncer := services.NewProfileSyncer(database.DB)
	profileSyncer.Start(context.Background())

	r := gin.Default()

	r.GET("/", func(c *gin.Context) {
		c.String(200, "Server works!")
	})

	api := r.Group("/api")
	{
		api.GET("/users/levels", handlers.GetLevels(database.DB))
		api.POST("/auth/oauth/42/callback", handlers.Handle42Callback(database.DB, profileSyncer))
		api.GET("/auth/me", handlers.GetMe(database.DB))
		api.POST("/auth/test-login", handlers.HandleTestLogin(database.DB))
		api.GET("/users/:username/clothing", handlers.GetUserClothing(database.DB))
		api.POST("/users/me/buy-item", handlers.BuyItem(database.DB))
		api.POST("/users/me/equip-item", handlers.EquipItem(database.DB))
		api.POST("/gambling/coinflip", handlers.HandleCoinFlip(database.DB))
		api.POST("/fishing/cast", handlers.CastFish(database.DB))
		api.GET("/fishing/rods", handlers.GetRods(database.DB))
		api.GET("/fishing/shop", handlers.RodShop(database.DB))
		api.POST("/fishing/buy", handlers.BuyRod(database.DB))
		api.POST("/fishing/equip", handlers.EquipRod(database.DB))
		api.POST("/gambling/slot", handlers.HandleSlotMachine(database.DB))
		api.POST("/fishing/catch", handlers.CatchFish(database.DB))
		api.GET("/fishing/leaderboard", handlers.GetLeaderboard(database.DB))
		api.GET("/fishing/journal", handlers.GetJournal(database.DB))
	}

	apiV1 := r.Group("/api/v1")
	{
		apiV1.GET("/inventory", handlers.GetInventory(database.DB))
		apiV1.POST("/inventory/sell", handlers.SellInventory(database.DB))
	}

	port := os.Getenv("PORT")
	if port == "" {
		port = "5055"
	}
	r.Run(":" + port)
}
