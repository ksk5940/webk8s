package api

import (
	"context"
	"encoding/json"
	"fmt"
	"log"

	"github.com/gin-gonic/gin"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/types"

	"webk8s/internal/k8s"
)

// ─────────────────────────────────────────────────────────────────────────────
// Shared types
// ─────────────────────────────────────────────────────────────────────────────

type ProbeInfo struct {
	Enabled             bool   `json:"enabled"`
	Type                string `json:"type"`              // "http" | "tcp" | "exec"
	Path                string `json:"path,omitempty"`    // HTTP only
	Port                string `json:"port,omitempty"`    // HTTP / TCP — always string
	Command             string `json:"command,omitempty"` // Exec only (space-joined)
	InitialDelaySeconds int32  `json:"initialDelaySeconds"`
	PeriodSeconds       int32  `json:"periodSeconds"`
	TimeoutSeconds      int32  `json:"timeoutSeconds"`
	FailureThreshold    int32  `json:"failureThreshold"`
	SuccessThreshold    int32  `json:"successThreshold"`
}

type ContainerResourceInfo struct {
	Name       string    `json:"name"`
	CPURequest string    `json:"cpuRequest"`
	CPULimit   string    `json:"cpuLimit"`
	MemRequest string    `json:"memRequest"`
	MemLimit   string    `json:"memLimit"`
	Liveness   ProbeInfo `json:"liveness"`
	Readiness  ProbeInfo `json:"readiness"`
	Startup    ProbeInfo `json:"startup"`
}

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/resource/limits?namespace=&name=&type=
// ─────────────────────────────────────────────────────────────────────────────

func GetResourceLimits(c *gin.Context) {
	ns := c.Query("namespace")
	name := c.Query("name")
	rtype := c.Query("type")

	if ns == "" || name == "" || rtype == "" {
		c.JSON(400, gin.H{"error": "namespace, name and type are required"})
		return
	}

	client := k8s.Clientset()
	var containers []corev1.Container

	switch rtype {
	case "pod":
		obj, err := client.CoreV1().Pods(ns).Get(context.TODO(), name, metav1.GetOptions{})
		if err != nil {
			c.JSON(500, gin.H{"error": err.Error()})
			return
		}
		containers = obj.Spec.Containers

	case "deployments":
		obj, err := client.AppsV1().Deployments(ns).Get(context.TODO(), name, metav1.GetOptions{})
		if err != nil {
			c.JSON(500, gin.H{"error": err.Error()})
			return
		}
		containers = obj.Spec.Template.Spec.Containers

	case "statefulsets":
		obj, err := client.AppsV1().StatefulSets(ns).Get(context.TODO(), name, metav1.GetOptions{})
		if err != nil {
			c.JSON(500, gin.H{"error": err.Error()})
			return
		}
		containers = obj.Spec.Template.Spec.Containers

	case "daemonsets":
		obj, err := client.AppsV1().DaemonSets(ns).Get(context.TODO(), name, metav1.GetOptions{})
		if err != nil {
			c.JSON(500, gin.H{"error": err.Error()})
			return
		}
		containers = obj.Spec.Template.Spec.Containers

	default:
		c.JSON(400, gin.H{"error": "unsupported type: " + rtype})
		return
	}

	result := make([]ContainerResourceInfo, 0, len(containers))
	for _, ct := range containers {
		info := ContainerResourceInfo{
			Name:      ct.Name,
			Liveness:  probeToInfo(ct.LivenessProbe),
			Readiness: probeToInfo(ct.ReadinessProbe),
			Startup:   probeToInfo(ct.StartupProbe),
		}
		if ct.Resources.Requests != nil {
			if v, ok := ct.Resources.Requests[corev1.ResourceCPU]; ok {
				info.CPURequest = v.String()
			}
			if v, ok := ct.Resources.Requests[corev1.ResourceMemory]; ok {
				info.MemRequest = v.String()
			}
		}
		if ct.Resources.Limits != nil {
			if v, ok := ct.Resources.Limits[corev1.ResourceCPU]; ok {
				info.CPULimit = v.String()
			}
			if v, ok := ct.Resources.Limits[corev1.ResourceMemory]; ok {
				info.MemLimit = v.String()
			}
		}
		result = append(result, info)
	}

	c.JSON(200, gin.H{
		"containers": result,
		"readOnly":   rtype == "pod",
	})
}

// probeToInfo converts a k8s Probe pointer to our frontend-friendly struct.
func probeToInfo(p *corev1.Probe) ProbeInfo {
	if p == nil {
		return ProbeInfo{Enabled: false}
	}
	info := ProbeInfo{
		Enabled:             true,
		InitialDelaySeconds: p.InitialDelaySeconds,
		PeriodSeconds:       p.PeriodSeconds,
		TimeoutSeconds:      p.TimeoutSeconds,
		FailureThreshold:    p.FailureThreshold,
		SuccessThreshold:    p.SuccessThreshold,
	}
	if info.PeriodSeconds == 0 {
		info.PeriodSeconds = 10
	}
	if info.TimeoutSeconds == 0 {
		info.TimeoutSeconds = 1
	}
	if info.FailureThreshold == 0 {
		info.FailureThreshold = 3
	}
	if info.SuccessThreshold == 0 {
		info.SuccessThreshold = 1
	}

	if p.HTTPGet != nil {
		info.Type = "http"
		info.Path = p.HTTPGet.Path
		info.Port = p.HTTPGet.Port.String()
	} else if p.TCPSocket != nil {
		info.Type = "tcp"
		info.Port = p.TCPSocket.Port.String()
	} else if p.Exec != nil {
		info.Type = "exec"
		cmd := ""
		for i, c := range p.Exec.Command {
			if i > 0 {
				cmd += " "
			}
			cmd += c
		}
		info.Command = cmd
	} else {
		// Probe exists but handler not set — default to http for editing
		info.Type = "http"
	}

	return info
}

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/resource/limits?namespace=&name=&type=
// ─────────────────────────────────────────────────────────────────────────────

func UpdateResourceLimits(c *gin.Context) {
	ns := c.Query("namespace")
	name := c.Query("name")
	rtype := c.Query("type")

	if ns == "" || name == "" || rtype == "" {
		c.JSON(400, gin.H{"error": "namespace, name and type are required"})
		return
	}

	if rtype == "pod" {
		c.JSON(400, gin.H{"error": "cannot update resource limits on a running pod — edit the parent controller (Deployment/StatefulSet/DaemonSet)"})
		return
	}

	var body struct {
		Containers []ContainerResourceInfo `json:"containers"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": "invalid body: " + err.Error()})
		return
	}
	if len(body.Containers) == 0 {
		c.JSON(400, gin.H{"error": "containers array is required"})
		return
	}

	containerPatches := make([]map[string]interface{}, 0, len(body.Containers))
	for _, ci := range body.Containers {
		cp := buildContainerPatch(ci)
		containerPatches = append(containerPatches, cp)
	}

	var patchObj map[string]interface{}
	switch rtype {
	case "deployments", "statefulsets", "daemonsets":
		patchObj = map[string]interface{}{
			"spec": map[string]interface{}{
				"template": map[string]interface{}{
					"spec": map[string]interface{}{
						"containers": containerPatches,
					},
				},
			},
		}
	default:
		c.JSON(400, gin.H{"error": "unsupported type for limit updates: " + rtype})
		return
	}

	patchBytes, err := json.Marshal(patchObj)
	if err != nil {
		c.JSON(500, gin.H{"error": "failed to build patch: " + err.Error()})
		return
	}

	client := k8s.Clientset()
	var patchErr error

	switch rtype {
	case "deployments":
		_, patchErr = client.AppsV1().Deployments(ns).Patch(
			context.TODO(), name,
			types.StrategicMergePatchType, patchBytes,
			metav1.PatchOptions{},
		)
	case "statefulsets":
		_, patchErr = client.AppsV1().StatefulSets(ns).Patch(
			context.TODO(), name,
			types.StrategicMergePatchType, patchBytes,
			metav1.PatchOptions{},
		)
	case "daemonsets":
		_, patchErr = client.AppsV1().DaemonSets(ns).Patch(
			context.TODO(), name,
			types.StrategicMergePatchType, patchBytes,
			metav1.PatchOptions{},
		)
	}

	if patchErr != nil {
		log.Printf("Error patching limits for %s %s/%s: %v", rtype, ns, name, patchErr)
		c.JSON(500, gin.H{"error": patchErr.Error()})
		return
	}

	log.Printf("Successfully updated limits for %s %s/%s", rtype, ns, name)
	c.JSON(200, gin.H{"message": fmt.Sprintf("Limits updated for %s", name)})
}

// buildContainerPatch converts a ContainerResourceInfo into the JSON patch.
func buildContainerPatch(ci ContainerResourceInfo) map[string]interface{} {
	cp := map[string]interface{}{
		"name": ci.Name,
	}

	resources := map[string]interface{}{}
	requests := map[string]interface{}{}
	limits := map[string]interface{}{}

	if ci.CPURequest != "" {
		requests["cpu"] = ci.CPURequest
	}
	if ci.MemRequest != "" {
		requests["memory"] = ci.MemRequest
	}
	if ci.CPULimit != "" {
		limits["cpu"] = ci.CPULimit
	}
	if ci.MemLimit != "" {
		limits["memory"] = ci.MemLimit
	}

	if len(requests) > 0 {
		resources["requests"] = requests
	}
	if len(limits) > 0 {
		resources["limits"] = limits
	}
	if len(resources) > 0 {
		cp["resources"] = resources
	}

	// Liveness probe
	if ci.Liveness.Enabled {
		probePatch := buildProbePatch(ci.Liveness)
		if probePatch != nil {
			cp["livenessProbe"] = probePatch
		} else {
			log.Printf("Warning: liveness probe for %s has no valid handler — omitting from patch", ci.Name)
			// Don't set to nil — leave existing probe untouched when handler is invalid
		}
	} else {
		cp["livenessProbe"] = nil
	}

	// Readiness probe
	if ci.Readiness.Enabled {
		probePatch := buildProbePatch(ci.Readiness)
		if probePatch != nil {
			cp["readinessProbe"] = probePatch
		} else {
			log.Printf("Warning: readiness probe for %s has no valid handler — omitting from patch", ci.Name)
		}
	} else {
		cp["readinessProbe"] = nil
	}

	// Startup probe
	if ci.Startup.Enabled {
		probePatch := buildProbePatch(ci.Startup)
		if probePatch != nil {
			cp["startupProbe"] = probePatch
		} else {
			log.Printf("Warning: startup probe for %s has no valid handler — omitting from patch", ci.Name)
		}
	} else {
		cp["startupProbe"] = nil
	}

	return cp
}

// buildProbePatch converts a ProbeInfo into the k8s probe JSON object.
// Returns nil if the probe has no valid handler — caller must skip setting it
// to avoid the "must specify a handler type" k8s validation error.
func buildProbePatch(p ProbeInfo) map[string]interface{} {
	probe := map[string]interface{}{
		"initialDelaySeconds": p.InitialDelaySeconds,
		"periodSeconds":       p.PeriodSeconds,
		"timeoutSeconds":      p.TimeoutSeconds,
		"failureThreshold":    p.FailureThreshold,
		"successThreshold":    p.SuccessThreshold,
	}

	switch p.Type {
	case "http":
		// Port is required for HTTP probe; must be string (named port or numeric string)
		port := p.Port
		if port == "" {
			return nil
		}
		probe["httpGet"] = map[string]interface{}{
			"path": p.Path,
			"port": port, // always string — matches ProbeInfo.Port type
		}

	case "tcp":
		port := p.Port
		if port == "" {
			return nil
		}
		probe["tcpSocket"] = map[string]interface{}{
			"port": port,
		}

	case "exec":
		args := splitCommand(p.Command)
		if len(args) == 0 {
			return nil
		}
		probe["exec"] = map[string]interface{}{
			"command": args,
		}

	default:
		// Empty or unknown type — no handler
		return nil
	}

	return probe
}

// splitCommand splits a command string into args, respecting quoted strings.
func splitCommand(s string) []string {
	var result []string
	var current []byte
	inQuote := false
	for i := 0; i < len(s); i++ {
		ch := s[i]
		if ch == '"' || ch == '\'' {
			inQuote = !inQuote
		} else if ch == ' ' && !inQuote {
			if len(current) > 0 {
				result = append(result, string(current))
				current = current[:0]
			}
		} else {
			current = append(current, ch)
		}
	}
	if len(current) > 0 {
		result = append(result, string(current))
	}
	return result
}
