package api

import (
	"context"
	"log"

	"github.com/gin-gonic/gin"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/types"

	"encoding/json"

	sigsyaml "sigs.k8s.io/yaml"

	"webk8s/internal/k8s"
)

// UpdateConfigMapData patches the data keys of a ConfigMap.
// POST /api/configmap/update?namespace=&name=
// Body: { "data": { "key1": "value1", "key2": "value2" } }
func UpdateConfigMapData(c *gin.Context) {
	ns := c.Query("namespace")
	name := c.Query("configmap")

	if ns == "" || name == "" {
		c.JSON(400, gin.H{"error": "namespace and configmap are required"})
		return
	}

	var body struct {
		Data map[string]string `json:"data"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": "invalid body: " + err.Error()})
		return
	}

	patchObj := map[string]interface{}{
		"data": body.Data,
	}

	patchBytes, err := json.Marshal(patchObj)
	if err != nil {
		c.JSON(500, gin.H{"error": "failed to build patch: " + err.Error()})
		return
	}

	client := k8s.Clientset()
	_, patchErr := client.CoreV1().ConfigMaps(ns).Patch(
		context.TODO(), name,
		types.MergePatchType, patchBytes,
		metav1.PatchOptions{},
	)
	if patchErr != nil {
		log.Printf("Error patching configmap %s/%s: %v", ns, name, patchErr)
		c.JSON(500, gin.H{"error": patchErr.Error()})
		return
	}

	log.Printf("Successfully updated configmap %s/%s", ns, name)
	c.JSON(200, gin.H{"message": "ConfigMap updated successfully"})
}

// GetConfigMapData returns the full key-value data of a ConfigMap for editing.
// GET /api/configmap/data?namespace=&configmap=
func GetConfigMapData(c *gin.Context) {
	ns := c.Query("namespace")
	cmName := c.Query("configmap")

	if ns == "" || cmName == "" {
		c.JSON(400, gin.H{"error": "namespace and configmap are required"})
		return
	}

	client := k8s.Clientset()
	cm, err := client.CoreV1().ConfigMaps(ns).Get(context.TODO(), cmName, metav1.GetOptions{})
	if err != nil {
		c.JSON(500, gin.H{"error": err.Error()})
		return
	}

	// Return full data map including YAML representation of each value
	entries := []map[string]interface{}{}
	for k, v := range cm.Data {
		entries = append(entries, map[string]interface{}{
			"key":   k,
			"value": v,
		})
	}

	// Also return YAML view of the full configmap
	jsonBytes, _ := json.Marshal(cm)
	yamlBytes, _ := sigsyaml.JSONToYAML(jsonBytes)

	c.JSON(200, gin.H{
		"name":      cm.Name,
		"namespace": cm.Namespace,
		"data":      cm.Data,
		"entries":   entries,
		"yaml":      string(yamlBytes),
		"keyCount":  len(cm.Data),
	})
}
