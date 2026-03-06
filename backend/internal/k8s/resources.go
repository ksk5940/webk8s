package k8s

import (
	"context"
	"errors"
	"fmt"
	"strings"

	v1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
)

type ResourceRow struct {
	Name              string            `json:"name"`
	Namespace         string            `json:"namespace"`
	CreationTimestamp string            `json:"creationTimestamp"`
	Status            map[string]any    `json:"status"`
	Labels            map[string]string `json:"labels"`
}

// ─────────────────────────────────────────────────────────────────────────────
// podStatusDetail derives the rich status fields that the frontend needs for
// the full priority-chain status badge logic.
//
// It mirrors kubectl's own status derivation (see:
// k8s.io/kubectl/pkg/describe/describe.go and
// k8s.io/kubectl/pkg/util/pod/pod.go).
// ─────────────────────────────────────────────────────────────────────────────
func podStatusDetail(pod *v1.Pod) map[string]any {
	st := map[string]any{}

	// ── 1. Terminating ────────────────────────────────────────────────────────
	if pod.DeletionTimestamp != nil {
		st["terminating"] = true
	}

	// ── 2. Init container status ──────────────────────────────────────────────
	initCount := len(pod.Spec.InitContainers)
	if initCount > 0 {
		initDone := 0
		initStatus := ""
		for i, cs := range pod.Status.InitContainerStatuses {
			if cs.State.Terminated != nil && cs.State.Terminated.ExitCode == 0 {
				initDone++
				continue
			}
			if cs.State.Waiting != nil {
				r := cs.State.Waiting.Reason
				if r == "" {
					r = "PodInitializing"
				}
				initStatus = "Init:" + r
			} else if cs.State.Terminated != nil {
				r := cs.State.Terminated.Reason
				if r == "" {
					r = fmt.Sprintf("Init:ExitCode:%d", cs.State.Terminated.ExitCode)
				} else {
					r = "Init:" + r
				}
				initStatus = r
			} else {
				// Still running
				initStatus = fmt.Sprintf("Init:%d/%d", i, initCount)
			}
			break
		}
		// All init containers done but not reflected in phase yet
		if initStatus == "" && initDone < initCount {
			initStatus = fmt.Sprintf("Init:%d/%d", initDone, initCount)
		}
		if initStatus != "" {
			st["initStatus"] = initStatus
		}
	}

	// ── 3 & 4. Container waiting / terminated ─────────────────────────────────
	for _, cs := range pod.Status.ContainerStatuses {
		if cs.State.Waiting != nil && cs.State.Waiting.Reason != "" {
			st["waitingReason"] = cs.State.Waiting.Reason
			break // first non-empty wins
		}
	}
	for _, cs := range pod.Status.ContainerStatuses {
		if cs.State.Terminated != nil {
			if cs.State.Terminated.Reason != "" {
				st["terminatedReason"] = cs.State.Terminated.Reason
			}
			if cs.State.Terminated.ExitCode != 0 {
				st["terminatedExitCode"] = cs.State.Terminated.ExitCode
			}
			break
		}
	}

	// ── 5. Pod conditions ──────────────────────────────────────────────────────
	for _, cond := range pod.Status.Conditions {
		switch cond.Type {
		case v1.PodReady:
			st["conditionsReady"] = cond.Status == v1.ConditionTrue
		case v1.PodScheduled:
			st["conditionsScheduled"] = cond.Status == v1.ConditionTrue
		}
	}

	return st
}

func ListResources(namespace, rtype string) ([]ResourceRow, error) {
	cs := Clientset()
	rtype = strings.ToLower(rtype)

	switch rtype {

	// ─────────────────────────────────────────────────────────────────────────
	// Core resources
	// ─────────────────────────────────────────────────────────────────────────
	case "nodes":
		list, err := cs.CoreV1().Nodes().List(context.TODO(), metav1.ListOptions{})
		if err != nil {
			return nil, err
		}
		out := make([]ResourceRow, 0, len(list.Items))
		for i := range list.Items {
			node := &list.Items[i]

			ready := "NotReady"
			for _, cond := range node.Status.Conditions {
				if cond.Type == v1.NodeReady {
					if cond.Status == v1.ConditionTrue {
						ready = "Ready"
					}
					break
				}
			}

			roles := "worker"
			if _, ok := node.Labels["node-role.kubernetes.io/master"]; ok {
				roles = "master"
			} else if _, ok := node.Labels["node-role.kubernetes.io/control-plane"]; ok {
				roles = "control-plane"
			}

			version := node.Status.NodeInfo.KubeletVersion

			nodeIP := ""
			for _, addr := range node.Status.Addresses {
				if addr.Type == v1.NodeInternalIP {
					nodeIP = addr.Address
					break
				}
			}

			out = append(out, ResourceRow{
				Name:              node.Name,
				Namespace:         "",
				CreationTimestamp: node.CreationTimestamp.Time.Format("2006-01-02T15:04:05Z"),
				Labels:            node.Labels,
				Status: map[string]any{
					"ready":   ready,
					"role":    roles,
					"version": version,
					"ip":      nodeIP,
					"os":      node.Status.NodeInfo.OSImage,
				},
			})
		}
		return out, nil

	case "pods":
		list, err := cs.CoreV1().Pods(namespace).List(context.TODO(), metav1.ListOptions{})
		if err != nil {
			return nil, err
		}
		out := make([]ResourceRow, 0, len(list.Items))
		for i := range list.Items {
			pod := &list.Items[i]
			ready, total := PodReadyCount(pod)
			restarts := PodRestarts(pod)

			// Start with rich status detail (priority-chain fields)
			status := podStatusDetail(pod)

			// Add the standard flat fields used by table rendering & sorting
			status["phase"] = string(pod.Status.Phase)
			status["ready"] = fmt.Sprintf("%d/%d", ready, total)
			status["restarts"] = restarts
			status["nodeName"] = pod.Spec.NodeName

			// ownerKind: empty = standalone (user-created), else the controller kind.
			// Frontend uses this to decide whether direct pod scaling is allowed.
			ownerKind := ""
			if len(pod.OwnerReferences) > 0 {
				ownerKind = pod.OwnerReferences[0].Kind
			}
			status["ownerKind"] = ownerKind

			// Legacy "reason" field — pod-level message (eviction, etc.)
			if pod.Status.Reason != "" {
				status["reason"] = pod.Status.Reason
			}

			out = append(out, ResourceRow{
				Name:              pod.Name,
				Namespace:         pod.Namespace,
				CreationTimestamp: pod.CreationTimestamp.Time.Format("2006-01-02T15:04:05Z"),
				Labels:            pod.Labels,
				Status:            status,
			})
		}
		return out, nil

	case "services":
		list, err := cs.CoreV1().Services(namespace).List(context.TODO(), metav1.ListOptions{})
		if err != nil {
			return nil, err
		}
		out := make([]ResourceRow, 0, len(list.Items))
		for i := range list.Items {
			svc := &list.Items[i]

			type PortInfo struct {
				Port       int32  `json:"port"`
				NodePort   int32  `json:"nodePort,omitempty"`
				Protocol   string `json:"protocol"`
				TargetPort string `json:"targetPort"`
				Name       string `json:"name,omitempty"`
			}
			ports := []PortInfo{}
			for _, p := range svc.Spec.Ports {
				pi := PortInfo{
					Port:       p.Port,
					Protocol:   string(p.Protocol),
					TargetPort: p.TargetPort.String(),
					Name:       p.Name,
				}
				if p.NodePort != 0 {
					pi.NodePort = p.NodePort
				}
				ports = append(ports, pi)
			}

			out = append(out, ResourceRow{
				Name:              svc.Name,
				Namespace:         svc.Namespace,
				CreationTimestamp: svc.CreationTimestamp.Time.Format("2006-01-02T15:04:05Z"),
				Labels:            svc.Labels,
				Status: map[string]any{
					"type":      string(svc.Spec.Type),
					"clusterIP": svc.Spec.ClusterIP,
					"ports":     ports,
				},
			})
		}
		return out, nil

	case "configmaps":
		list, err := cs.CoreV1().ConfigMaps(namespace).List(context.TODO(), metav1.ListOptions{})
		if err != nil {
			return nil, err
		}
		out := make([]ResourceRow, 0, len(list.Items))
		for i := range list.Items {
			cm := &list.Items[i]
			out = append(out, ResourceRow{
				Name:              cm.Name,
				Namespace:         cm.Namespace,
				CreationTimestamp: cm.CreationTimestamp.Time.Format("2006-01-02T15:04:05Z"),
				Labels:            cm.Labels,
				Status: map[string]any{
					"keys": len(cm.Data),
				},
			})
		}
		return out, nil

	// ─────────────────────────────────────────────────────────────────────────
	// Apps resources
	// ─────────────────────────────────────────────────────────────────────────
	case "deployments":
		return listDeployments(namespace)

	case "replicasets":
		return listReplicaSets(namespace)

	case "statefulsets":
		return listStatefulSets(namespace)

	case "daemonsets":
		return listDaemonSets(namespace)

	// ─────────────────────────────────────────────────────────────────────────
	// Batch resources
	// ─────────────────────────────────────────────────────────────────────────
	case "jobs":
		return listJobs(namespace)

	case "cronjobs":
		return listCronJobs(namespace)

	// ─────────────────────────────────────────────────────────────────────────
	// Autoscaling resources
	// ─────────────────────────────────────────────────────────────────────────
	case "hpa":
		return listHPAs(namespace)
	}

	return nil, errors.New("unsupported resource type: " + rtype)
}

// Used by logs stream
func defaultLogOptions() *v1.PodLogOptions {
	tail := int64(50)
	return &v1.PodLogOptions{
		Follow:    true,
		TailLines: &tail,
	}
}
