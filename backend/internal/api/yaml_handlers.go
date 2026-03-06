package api

import (
	"context"
	"encoding/json"
	"log"

	"github.com/gin-gonic/gin"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/types"
	sigsyaml "sigs.k8s.io/yaml"

	"webk8s/internal/k8s"
)

// GetResourceYAML returns full YAML for a given resource
func GetResourceYAML(c *gin.Context) {
	ns := c.Query("namespace")
	name := c.Query("name")
	rtype := c.Query("type")

	if name == "" || rtype == "" {
		c.JSON(400, gin.H{"error": "name and type are required"})
		return
	}

	client := k8s.Clientset()
	var obj interface{}
	var err error

	switch rtype {
	case "pod":
		obj, err = client.CoreV1().Pods(ns).Get(context.TODO(), name, metav1.GetOptions{})
	case "deployments":
		obj, err = client.AppsV1().Deployments(ns).Get(context.TODO(), name, metav1.GetOptions{})
	case "statefulsets":
		obj, err = client.AppsV1().StatefulSets(ns).Get(context.TODO(), name, metav1.GetOptions{})
	case "daemonsets":
		obj, err = client.AppsV1().DaemonSets(ns).Get(context.TODO(), name, metav1.GetOptions{})
	case "services":
		obj, err = client.CoreV1().Services(ns).Get(context.TODO(), name, metav1.GetOptions{})
	case "replicasets":
		obj, err = client.AppsV1().ReplicaSets(ns).Get(context.TODO(), name, metav1.GetOptions{})
	case "configmaps":
		obj, err = client.CoreV1().ConfigMaps(ns).Get(context.TODO(), name, metav1.GetOptions{})
	case "jobs":
		obj, err = client.BatchV1().Jobs(ns).Get(context.TODO(), name, metav1.GetOptions{})
	case "cronjobs":
		obj, err = client.BatchV1().CronJobs(ns).Get(context.TODO(), name, metav1.GetOptions{})
	case "nodes":
		obj, err = client.CoreV1().Nodes().Get(context.TODO(), name, metav1.GetOptions{})
	case "hpa":
		obj, err = client.AutoscalingV2().HorizontalPodAutoscalers(ns).Get(context.TODO(), name, metav1.GetOptions{})
	default:
		c.JSON(400, gin.H{"error": "unsupported resource type: " + rtype})
		return
	}

	if err != nil {
		log.Printf("Error getting %s YAML (ns=%s, name=%s): %v", rtype, ns, name, err)
		c.JSON(500, gin.H{"error": err.Error()})
		return
	}

	jsonBytes, err := json.Marshal(obj)
	if err != nil {
		c.JSON(500, gin.H{"error": "failed to marshal: " + err.Error()})
		return
	}

	yamlBytes, err := sigsyaml.JSONToYAML(jsonBytes)
	if err != nil {
		c.JSON(500, gin.H{"error": "failed to convert to YAML: " + err.Error()})
		return
	}

	c.JSON(200, gin.H{"yaml": string(yamlBytes)})
}

// sanitizeServiceJSON removes immutable/server-managed fields from a Service JSON map
// to prevent "field is immutable" errors when applying via merge patch.
func sanitizeServiceJSON(data map[string]interface{}) map[string]interface{} {
	// Strip metadata fields managed by the server
	if meta, ok := data["metadata"].(map[string]interface{}); ok {
		delete(meta, "resourceVersion")
		delete(meta, "uid")
		delete(meta, "creationTimestamp")
		delete(meta, "managedFields")
		delete(meta, "generation")
		delete(meta, "selfLink")
	}

	// Strip immutable spec fields that cause errors on update
	if spec, ok := data["spec"].(map[string]interface{}); ok {
		delete(spec, "clusterIP")
		delete(spec, "clusterIPs")
		delete(spec, "ipFamilies")
		delete(spec, "ipFamilyPolicy")
		delete(spec, "sessionAffinityConfig")
		delete(spec, "internalTrafficPolicy")
		delete(spec, "allocateLoadBalancerNodePorts")

		// Remove nodePort from each port entry (auto-assigned by k8s)
		if ports, ok := spec["ports"].([]interface{}); ok {
			for _, p := range ports {
				if port, ok := p.(map[string]interface{}); ok {
					delete(port, "nodePort")
				}
			}
		}
	}

	// Strip status entirely
	delete(data, "status")

	return data
}

// sanitizeGenericJSON removes common server-managed metadata fields
// from any resource before patching, to avoid "field is immutable" errors.
func sanitizeGenericJSON(data map[string]interface{}) map[string]interface{} {
	if meta, ok := data["metadata"].(map[string]interface{}); ok {
		delete(meta, "resourceVersion")
		delete(meta, "uid")
		delete(meta, "creationTimestamp")
		delete(meta, "managedFields")
		delete(meta, "generation")
		delete(meta, "selfLink")
	}
	delete(data, "status")
	return data
}

// ApplyResourceYAML applies updated YAML via merge patch
func ApplyResourceYAML(c *gin.Context) {
	ns := c.Query("namespace")
	name := c.Query("name")
	rtype := c.Query("type")

	if name == "" || rtype == "" || ns == "" {
		c.JSON(400, gin.H{"error": "namespace, name and type are required"})
		return
	}

	var body struct {
		YAML string `json:"yaml"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": "invalid request body: " + err.Error()})
		return
	}

	jsonBytes, err := sigsyaml.YAMLToJSON([]byte(body.YAML))
	if err != nil {
		c.JSON(400, gin.H{"error": "invalid YAML: " + err.Error()})
		return
	}

	// Sanitize all resources — strip server-managed metadata.
	// Services get additional immutable spec field stripping.
	var raw map[string]interface{}
	if err := json.Unmarshal(jsonBytes, &raw); err == nil {
		if rtype == "services" || rtype == "service" {
			raw = sanitizeServiceJSON(raw)
		} else {
			raw = sanitizeGenericJSON(raw)
		}
		if cleaned, err := json.Marshal(raw); err == nil {
			jsonBytes = cleaned
		}
	}

	client := k8s.Clientset()
	var applyErr error

	switch rtype {
	case "pod":
		_, applyErr = client.CoreV1().Pods(ns).Patch(
			context.TODO(), name,
			types.MergePatchType, jsonBytes,
			metav1.PatchOptions{},
		)
	case "deployments":
		_, applyErr = client.AppsV1().Deployments(ns).Patch(
			context.TODO(), name,
			types.StrategicMergePatchType, jsonBytes,
			metav1.PatchOptions{},
		)
	case "statefulsets":
		_, applyErr = client.AppsV1().StatefulSets(ns).Patch(
			context.TODO(), name,
			types.StrategicMergePatchType, jsonBytes,
			metav1.PatchOptions{},
		)
	case "daemonsets":
		_, applyErr = client.AppsV1().DaemonSets(ns).Patch(
			context.TODO(), name,
			types.StrategicMergePatchType, jsonBytes,
			metav1.PatchOptions{},
		)
	case "services":
		// MergePatchType for services — StrategicMergePatch can corrupt ports arrays.
		// Immutable fields are stripped above by sanitizeServiceJSON.
		_, applyErr = client.CoreV1().Services(ns).Patch(
			context.TODO(), name,
			types.MergePatchType, jsonBytes,
			metav1.PatchOptions{},
		)
	case "replicasets":
		_, applyErr = client.AppsV1().ReplicaSets(ns).Patch(
			context.TODO(), name,
			types.StrategicMergePatchType, jsonBytes,
			metav1.PatchOptions{},
		)
	case "configmaps":
		_, applyErr = client.CoreV1().ConfigMaps(ns).Patch(
			context.TODO(), name,
			types.MergePatchType, jsonBytes,
			metav1.PatchOptions{},
		)
	case "hpa":
		_, applyErr = client.AutoscalingV2().HorizontalPodAutoscalers(ns).Patch(
			context.TODO(), name,
			types.MergePatchType, jsonBytes,
			metav1.PatchOptions{},
		)
	default:
		c.JSON(400, gin.H{"error": "unsupported resource type: " + rtype})
		return
	}

	if applyErr != nil {
		log.Printf("Error applying %s YAML (ns=%s, name=%s): %v", rtype, ns, name, applyErr)
		c.JSON(500, gin.H{"error": applyErr.Error()})
		return
	}

	log.Printf("Successfully applied %s YAML (ns=%s, name=%s)", rtype, ns, name)
	c.JSON(200, gin.H{"message": "Applied successfully"})
}

// GetPodLimits returns resource limits defined in the pod spec
func GetPodLimits(c *gin.Context) {
	ns := c.Query("namespace")
	podName := c.Query("pod")

	if ns == "" || podName == "" {
		c.JSON(400, gin.H{"error": "namespace and pod are required"})
		return
	}

	client := k8s.Clientset()
	pod, err := client.CoreV1().Pods(ns).Get(context.TODO(), podName, metav1.GetOptions{})
	if err != nil {
		c.JSON(500, gin.H{"error": err.Error()})
		return
	}

	type ContainerLimits struct {
		Name     string `json:"name"`
		CPULimit string `json:"cpuLimit"`
		MemLimit string `json:"memLimit"`
		CPUReq   string `json:"cpuRequest"`
		MemReq   string `json:"memRequest"`
	}

	limits := []ContainerLimits{}
	for _, ct := range pod.Spec.Containers {
		cl := ContainerLimits{Name: ct.Name}
		if ct.Resources.Limits != nil {
			if cpu, ok := ct.Resources.Limits["cpu"]; ok {
				cl.CPULimit = cpu.String()
			}
			if mem, ok := ct.Resources.Limits["memory"]; ok {
				cl.MemLimit = mem.String()
			}
		}
		if ct.Resources.Requests != nil {
			if cpu, ok := ct.Resources.Requests["cpu"]; ok {
				cl.CPUReq = cpu.String()
			}
			if mem, ok := ct.Resources.Requests["memory"]; ok {
				cl.MemReq = mem.String()
			}
		}
		limits = append(limits, cl)
	}

	c.JSON(200, gin.H{"containers": limits})
}

// GetNodeCapacity returns node allocatable capacity
func GetNodeCapacity(c *gin.Context) {
	nodeName := c.Query("node")
	if nodeName == "" {
		c.JSON(400, gin.H{"error": "node is required"})
		return
	}

	client := k8s.Clientset()
	node, err := client.CoreV1().Nodes().Get(context.TODO(), nodeName, metav1.GetOptions{})
	if err != nil {
		c.JSON(500, gin.H{"error": err.Error()})
		return
	}

	allocatable := node.Status.Allocatable
	capacity := node.Status.Capacity

	cpuAlloc, memAlloc, cpuCap, memCap := "", "", "", ""

	if cpu, ok := allocatable["cpu"]; ok {
		cpuAlloc = cpu.String()
	}
	if mem, ok := allocatable["memory"]; ok {
		memAlloc = mem.String()
	}
	if cpu, ok := capacity["cpu"]; ok {
		cpuCap = cpu.String()
	}
	if mem, ok := capacity["memory"]; ok {
		memCap = mem.String()
	}

	c.JSON(200, gin.H{
		"allocatableCPU":    cpuAlloc,
		"allocatableMemory": memAlloc,
		"capacityCPU":       cpuCap,
		"capacityMemory":    memCap,
	})
}
