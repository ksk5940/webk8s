package api

import (
	"context"
	"encoding/json"
	"fmt"
	"log"

	"github.com/gin-gonic/gin"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/types"

	"webk8s/internal/k8s"
)

// ScaleResource scales a deployment, replicaset, or statefulset.
// DaemonSets intentionally excluded — they are node-managed.
func ScaleResource(c *gin.Context) {
	ns := c.Query("namespace")
	name := c.Query("name")
	rtype := c.Query("type")

	if ns == "" || name == "" || rtype == "" {
		c.JSON(400, gin.H{"error": "namespace, name and type are required"})
		return
	}

	var body struct {
		Replicas int32 `json:"replicas"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": "invalid request body: " + err.Error()})
		return
	}

	if body.Replicas < 0 {
		c.JSON(400, gin.H{"error": "replicas cannot be negative"})
		return
	}

	patch := fmt.Sprintf(`{"spec":{"replicas":%d}}`, body.Replicas)
	patchBytes := []byte(patch)

	client := k8s.Clientset()
	var err error

	switch rtype {
	case "deployments":
		_, err = client.AppsV1().Deployments(ns).Patch(
			context.TODO(), name,
			types.MergePatchType, patchBytes,
			metav1.PatchOptions{},
		)
	case "replicasets":
		_, err = client.AppsV1().ReplicaSets(ns).Patch(
			context.TODO(), name,
			types.MergePatchType, patchBytes,
			metav1.PatchOptions{},
		)
	case "statefulsets":
		_, err = client.AppsV1().StatefulSets(ns).Patch(
			context.TODO(), name,
			types.MergePatchType, patchBytes,
			metav1.PatchOptions{},
		)
	case "daemonsets":
		// DaemonSets are managed by node count — no manual scaling
		c.JSON(400, gin.H{"error": "DaemonSets cannot be scaled manually (node-managed)"})
		return
	default:
		c.JSON(400, gin.H{"error": "unsupported resource type for scaling: " + rtype})
		return
	}

	if err != nil {
		log.Printf("Error scaling %s %s/%s to %d: %v", rtype, ns, name, body.Replicas, err)
		c.JSON(500, gin.H{"error": err.Error()})
		return
	}

	// Return updated resource info for optimistic UI confirmation
	var replicasInfo interface{}
	switch rtype {
	case "deployments":
		d, getErr := client.AppsV1().Deployments(ns).Get(context.TODO(), name, metav1.GetOptions{})
		if getErr == nil {
			replicasInfo, _ = json.Marshal(map[string]interface{}{
				"desired": d.Spec.Replicas,
				"ready":   d.Status.ReadyReplicas,
			})
		}
	case "replicasets":
		rs, getErr := client.AppsV1().ReplicaSets(ns).Get(context.TODO(), name, metav1.GetOptions{})
		if getErr == nil {
			replicasInfo, _ = json.Marshal(map[string]interface{}{
				"desired": rs.Spec.Replicas,
				"ready":   rs.Status.ReadyReplicas,
			})
		}
	case "statefulsets":
		s, getErr := client.AppsV1().StatefulSets(ns).Get(context.TODO(), name, metav1.GetOptions{})
		if getErr == nil {
			replicasInfo, _ = json.Marshal(map[string]interface{}{
				"desired": s.Spec.Replicas,
				"ready":   s.Status.ReadyReplicas,
			})
		}
	}

	log.Printf("Successfully scaled %s %s/%s to %d", rtype, ns, name, body.Replicas)
	c.JSON(200, gin.H{
		"message":  fmt.Sprintf("Scaled %s to %d replicas", name, body.Replicas),
		"replicas": body.Replicas,
		"info":     replicasInfo,
	})
}
