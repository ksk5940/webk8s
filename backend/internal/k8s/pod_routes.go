package k8s

// RegisterPodScaleRoutes wires the pod scale endpoints into the Gin router.
// Call this from api.RegisterRoutes after your existing routes, for example:
//
//	k8s.RegisterPodScaleRoutes(r)
//
// Or add these two lines directly inside your RegisterRoutes func:
//
//	r.POST("/api/pod/delete", ginHandlerOf(HandlePodDeleteGin))
//	r.POST("/api/pod/clone",  ginHandlerOf(HandlePodCloneGin))

import (
	"context"
	"fmt"
	"net/http"

	"github.com/gin-gonic/gin"
	v1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
)

// RegisterPodScaleRoutes registers POST /api/pod/delete and POST /api/pod/clone
// on the supplied Gin Engine (or RouterGroup).
func RegisterPodScaleRoutes(r gin.IRoutes) {
	r.POST("/api/pod/delete", HandlePodDeleteGin)
	r.POST("/api/pod/clone", HandlePodCloneGin)
}

// HandlePodDeleteGin deletes a standalone (unowned) pod.
//
//	POST /api/pod/delete?namespace=<ns>&pod=<name>
func HandlePodDeleteGin(c *gin.Context) {
	ns := c.Query("namespace")
	name := c.Query("pod")
	if ns == "" || name == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "namespace and pod are required"})
		return
	}

	cs := Clientset()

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

	c.JSON(http.StatusOK, gin.H{"status": "deleted", "pod": name})
}

// HandlePodCloneGin clones a standalone pod with an auto-generated name.
//
//	POST /api/pod/clone?namespace=<ns>&pod=<name>
func HandlePodCloneGin(c *gin.Context) {
	ns := c.Query("namespace")
	name := c.Query("pod")
	if ns == "" || name == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "namespace and pod are required"})
		return
	}

	cs := Clientset()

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

	// Generate cloned pod name, capped at 63 chars
	suffix := randomSuffix(5)
	base := name
	if len(base) > 57 {
		base = base[:57]
	}

	newPod := &v1.Pod{
		ObjectMeta: metav1.ObjectMeta{
			Name:        base + "-" + suffix,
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

	c.JSON(http.StatusOK, gin.H{
		"status":     "created",
		"newPod":     created.Name,
		"clonedFrom": name,
	})
}
