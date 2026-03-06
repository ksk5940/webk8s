package api

import (
	"log"

	"github.com/gin-gonic/gin"
)

func RegisterRoutes(r *gin.Engine) {
	api := r.Group("/api")
	{
		// Namespace and resource type endpoints
		api.GET("/namespaces", func(c *gin.Context) {
			log.Println("GET /api/namespaces")
			GetNamespaces(c)
		})

		api.GET("/resources/types", func(c *gin.Context) {
			log.Println("GET /api/resources/types")
			GetResourceTypes(c)
		})

		api.GET("/resources", func(c *gin.Context) {
			log.Printf("GET /api/resources?namespace=%s&type=%s", c.Query("namespace"), c.Query("type"))
			ListResources(c)
		})

		// Pod detail endpoints
		api.GET("/pod", func(c *gin.Context) {
			log.Printf("GET /api/pod?namespace=%s&pod=%s", c.Query("namespace"), c.Query("pod"))
			GetPodDetails(c)
		})

		api.GET("/pod/containers", func(c *gin.Context) {
			log.Printf("GET /api/pod/containers?namespace=%s&pod=%s", c.Query("namespace"), c.Query("pod"))
			GetPodContainers(c)
		})

		api.GET("/pod/events", func(c *gin.Context) {
			log.Printf("GET /api/pod/events?namespace=%s&pod=%s", c.Query("namespace"), c.Query("pod"))
			GetPodEvents(c)
		})

		api.GET("/pod/metrics", func(c *gin.Context) {
			log.Printf("GET /api/pod/metrics?namespace=%s&pod=%s", c.Query("namespace"), c.Query("pod"))
			GetPodMetrics(c)
		})

		// Pod limits (read-only view for pods)
		api.GET("/pod/limits", func(c *gin.Context) {
			log.Printf("GET /api/pod/limits?namespace=%s&pod=%s", c.Query("namespace"), c.Query("pod"))
			GetPodLimits(c)
		})

		// Pod delete & clone (standalone pods only)
		api.POST("/pod/delete", func(c *gin.Context) {
			log.Printf("POST /api/pod/delete?namespace=%s&pod=%s", c.Query("namespace"), c.Query("pod"))
			DeletePod(c)
		})

		api.POST("/pod/clone", func(c *gin.Context) {
			log.Printf("POST /api/pod/clone?namespace=%s&pod=%s", c.Query("namespace"), c.Query("pod"))
			ClonePod(c)
		})

		// Node detail endpoints
		api.GET("/node", func(c *gin.Context) {
			log.Printf("GET /api/node?node=%s", c.Query("node"))
			GetNodeDetails(c)
		})

		api.GET("/node/metrics", func(c *gin.Context) {
			log.Printf("GET /api/node/metrics?node=%s", c.Query("node"))
			GetNodeMetrics(c)
		})

		// Node capacity
		api.GET("/node/capacity", func(c *gin.Context) {
			log.Printf("GET /api/node/capacity?node=%s", c.Query("node"))
			GetNodeCapacity(c)
		})

		// Service detail endpoints
		api.GET("/service", func(c *gin.Context) {
			log.Printf("GET /api/service?namespace=%s&service=%s", c.Query("namespace"), c.Query("service"))
			GetServiceDetails(c)
		})

		// ConfigMap detail endpoints
		api.GET("/configmap", func(c *gin.Context) {
			log.Printf("GET /api/configmap?namespace=%s&configmap=%s", c.Query("namespace"), c.Query("configmap"))
			GetConfigMapDetails(c)
		})
		
		// ConfigMap full data for inline editing
		api.GET("/configmap/data", func(c *gin.Context) {
			log.Printf("GET /api/configmap/data?namespace=%s&configmap=%s", c.Query("namespace"), c.Query("configmap"))
			GetConfigMapData(c)
		})

		api.POST("/configmap/update", func(c *gin.Context) {
			log.Printf("POST /api/configmap/update?namespace=%s&configmap=%s", c.Query("namespace"), c.Query("configmap"))
			UpdateConfigMapData(c)
		})		

		// YAML endpoints
		api.GET("/resource/yaml", func(c *gin.Context) {
			log.Printf("GET /api/resource/yaml?namespace=%s&name=%s&type=%s", c.Query("namespace"), c.Query("name"), c.Query("type"))
			GetResourceYAML(c)
		})

		api.POST("/resource/yaml", func(c *gin.Context) {
			log.Printf("POST /api/resource/yaml?namespace=%s&name=%s&type=%s", c.Query("namespace"), c.Query("name"), c.Query("type"))
			ApplyResourceYAML(c)
		})

		// Scale endpoint
		api.POST("/resource/scale", func(c *gin.Context) {
			log.Printf("POST /api/resource/scale?namespace=%s&name=%s&type=%s", c.Query("namespace"), c.Query("name"), c.Query("type"))
			ScaleResource(c)
		})

		// Resource limits & probes — read + edit
		// GET  = all types incl. pods (read-only for pods)
		// POST = update limits+probes on deployments, statefulsets, daemonsets
		api.GET("/resource/limits", func(c *gin.Context) {
			log.Printf("GET /api/resource/limits?namespace=%s&name=%s&type=%s", c.Query("namespace"), c.Query("name"), c.Query("type"))
			GetResourceLimits(c)
		})

		api.POST("/resource/limits", func(c *gin.Context) {
			log.Printf("POST /api/resource/limits?namespace=%s&name=%s&type=%s", c.Query("namespace"), c.Query("name"), c.Query("type"))
			UpdateResourceLimits(c)
		})

		// Log streaming endpoint
		api.GET("/logs/stream", func(c *gin.Context) {
			log.Printf("GET /api/logs/stream?namespace=%s&pod=%s&container=%s",
				c.Query("namespace"), c.Query("pod"), c.Query("container"))
			StreamPodLogsSSE(c)
		})
	}

	log.Println("API routes registered successfully")
}
