package k8s

import (
	"context"
	"encoding/json"
	"fmt"
	"math/rand"
	"net/http"
	"strings"
	"time"

	v1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
)

// HandlePodDelete deletes a standalone pod (scales it to 0).
//
//	POST /api/pod/delete?namespace=<ns>&pod=<name>
func HandlePodDelete(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	ns := r.URL.Query().Get("namespace")
	name := r.URL.Query().Get("pod")
	if ns == "" || name == "" {
		http.Error(w, "namespace and pod are required", http.StatusBadRequest)
		return
	}

	cs := Clientset()

	// Safety check: refuse to delete a pod that has an owner controller.
	pod, err := cs.CoreV1().Pods(ns).Get(context.TODO(), name, metav1.GetOptions{})
	if err != nil {
		http.Error(w, fmt.Sprintf("pod not found: %v", err), http.StatusNotFound)
		return
	}
	if len(pod.OwnerReferences) > 0 {
		http.Error(w, fmt.Sprintf("pod %q is managed by a %s — scale the parent controller instead",
			name, pod.OwnerReferences[0].Kind), http.StatusBadRequest)
		return
	}

	gracePeriod := int64(0)
	err = cs.CoreV1().Pods(ns).Delete(context.TODO(), name, metav1.DeleteOptions{
		GracePeriodSeconds: &gracePeriod,
	})
	if err != nil {
		http.Error(w, fmt.Sprintf("delete failed: %v", err), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"status": "deleted", "pod": name})
}

// HandlePodClone creates a new pod that is a copy of an existing standalone pod.
// The new pod gets an auto-generated name based on the original + a short random suffix.
//
//	POST /api/pod/clone?namespace=<ns>&pod=<name>
func HandlePodClone(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	ns := r.URL.Query().Get("namespace")
	name := r.URL.Query().Get("pod")
	if ns == "" || name == "" {
		http.Error(w, "namespace and pod are required", http.StatusBadRequest)
		return
	}

	cs := Clientset()

	// Fetch the source pod
	src, err := cs.CoreV1().Pods(ns).Get(context.TODO(), name, metav1.GetOptions{})
	if err != nil {
		http.Error(w, fmt.Sprintf("pod not found: %v", err), http.StatusNotFound)
		return
	}

	// Safety: only clone standalone pods
	if len(src.OwnerReferences) > 0 {
		http.Error(w, fmt.Sprintf("pod %q is managed by a %s — scale the parent controller instead",
			name, src.OwnerReferences[0].Kind), http.StatusBadRequest)
		return
	}

	// Build the new pod spec — strip all server-assigned metadata
	suffix := randomSuffix(5)
	// Truncate base name so total stays ≤ 63 chars (k8s DNS label limit)
	baseName := name
	if len(baseName) > 57 {
		baseName = baseName[:57]
	}
	// Remove any existing trailing suffix like "-xxxxx" to avoid double-suffixing
	if idx := strings.LastIndex(baseName, "-"); idx > 0 && len(baseName)-idx == 6 {
		baseName = baseName[:idx]
	}
	newName := baseName + "-" + suffix

	newPod := &v1.Pod{
		ObjectMeta: metav1.ObjectMeta{
			Name:        newName,
			Namespace:   ns,
			Labels:      src.Labels,
			Annotations: src.Annotations,
		},
		Spec: *src.Spec.DeepCopy(),
	}

	// Clear any fields that cannot be set on create
	newPod.Spec.NodeName = "" // let scheduler assign

	created, err := cs.CoreV1().Pods(ns).Create(context.TODO(), newPod, metav1.CreateOptions{})
	if err != nil {
		http.Error(w, fmt.Sprintf("clone failed: %v", err), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{
		"status":     "created",
		"newPod":     created.Name,
		"clonedFrom": name,
	})
}

// randomSuffix returns a short lowercase alphanumeric string.
func randomSuffix(n int) string {
	const chars = "abcdefghijklmnopqrstuvwxyz0123456789"
	rng := rand.New(rand.NewSource(time.Now().UnixNano()))
	b := make([]byte, n)
	for i := range b {
		b[i] = chars[rng.Intn(len(chars))]
	}
	return string(b)
}
