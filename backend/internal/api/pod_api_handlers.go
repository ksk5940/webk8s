package api

import (
	"context"
	"fmt"
	"log"
	"math/rand"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	v1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"

	"webk8s/internal/k8s"
)

// DeletePod deletes a standalone (unowned) pod.
// POST /api/pod/delete?namespace=<ns>&pod=<name>
func DeletePod(c *gin.Context) {
	ns := c.Query("namespace")
	name := c.Query("pod")
	if ns == "" || name == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "namespace and pod are required"})
		return
	}

	cs := k8s.Clientset()

	pod, err := cs.CoreV1().Pods(ns).Get(context.TODO(), name, metav1.GetOptions{})
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": fmt.Sprintf("pod not found: %v", err)})
		return
	}
	if len(pod.OwnerReferences) > 0 {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": fmt.Sprintf("pod %q is managed by a %s — scale the parent controller instead",
				name, pod.OwnerReferences[0].Kind),
		})
		return
	}

	grace := int64(0)
	if err = cs.CoreV1().Pods(ns).Delete(context.TODO(), name, metav1.DeleteOptions{
		GracePeriodSeconds: &grace,
	}); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("delete failed: %v", err)})
		return
	}

	log.Printf("Deleted standalone pod %s/%s", ns, name)
	c.JSON(http.StatusOK, gin.H{"status": "deleted", "pod": name})
}

// ClonePod clones a standalone pod with an auto-generated name.
// POST /api/pod/clone?namespace=<ns>&pod=<name>
func ClonePod(c *gin.Context) {
	ns := c.Query("namespace")
	name := c.Query("pod")
	if ns == "" || name == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "namespace and pod are required"})
		return
	}

	cs := k8s.Clientset()

	src, err := cs.CoreV1().Pods(ns).Get(context.TODO(), name, metav1.GetOptions{})
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": fmt.Sprintf("pod not found: %v", err)})
		return
	}
	if len(src.OwnerReferences) > 0 {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": fmt.Sprintf("pod %q is managed by a %s — scale the parent controller instead",
				name, src.OwnerReferences[0].Kind),
		})
		return
	}

	// Generate new name with random suffix, capped at 63 chars
	suffix := podRandomSuffix(5)
	base := name
	if len(base) > 57 {
		base = base[:57]
	}
	newName := base + "-" + suffix

	newPod := &v1.Pod{
		ObjectMeta: metav1.ObjectMeta{
			Name:        newName,
			Namespace:   ns,
			Labels:      src.Labels,
			Annotations: src.Annotations,
		},
		Spec: *src.Spec.DeepCopy(),
	}
	newPod.Spec.NodeName = "" // let scheduler place it

	created, err := cs.CoreV1().Pods(ns).Create(context.TODO(), newPod, metav1.CreateOptions{})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("clone failed: %v", err)})
		return
	}

	log.Printf("Cloned pod %s/%s -> %s", ns, name, created.Name)
	c.JSON(http.StatusOK, gin.H{
		"status":     "created",
		"newPod":     created.Name,
		"clonedFrom": name,
	})
}

func podRandomSuffix(n int) string {
	const chars = "abcdefghijklmnopqrstuvwxyz0123456789"
	rng := rand.New(rand.NewSource(time.Now().UnixNano()))
	b := make([]byte, n)
	for i := range b {
		b[i] = chars[rng.Intn(len(chars))]
	}
	return string(b)
}
