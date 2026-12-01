package main

import (
	"log"
	"net/http"
	"os"

	"webk8s/internal/api"
	"webk8s/internal/web"

	"github.com/gin-gonic/gin"
)

func main() {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	appVersion := os.Getenv("APP_VERSION")
	if appVersion == "" {
		appVersion = "1.0.0"
	}

	r := gin.New()
	r.Use(gin.Logger(), gin.Recovery())

	// Serve UI + assets
	web.RegisterStatic(r)

	// API
	api.RegisterRoutes(r)

	// App info endpoint for frontend
	r.GET("/api/app-info", func(c *gin.Context) {
		c.JSON(200, gin.H{
			"version": appVersion,
		})
	})

	srv := &http.Server{
		Addr:    ":" + port,
		Handler: r,
	}

	log.Printf("webk8s listening on :%s (version=%s)", port, appVersion)
	if err := srv.ListenAndServe(); err != nil {
		log.Fatal(err)
	}
}
