package k8s

import (
	"context"
	"fmt"

	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
)

// listHPAs returns HorizontalPodAutoscalers for the given namespace.
// Called by ListResources("hpa").
func listHPAs(namespace string) ([]ResourceRow, error) {
	cs := Clientset()

	list, err := cs.AutoscalingV2().HorizontalPodAutoscalers(namespace).List(
		context.TODO(), metav1.ListOptions{},
	)
	if err != nil {
		// Fallback to v1 if v2 unavailable (older clusters)
		return listHPAsV1(namespace)
	}

	out := make([]ResourceRow, 0, len(list.Items))
	for i := range list.Items {
		hpa := &list.Items[i]

		targetRef := fmt.Sprintf("%s/%s", hpa.Spec.ScaleTargetRef.Kind, hpa.Spec.ScaleTargetRef.Name)

		minReplicas := int32(1)
		if hpa.Spec.MinReplicas != nil {
			minReplicas = *hpa.Spec.MinReplicas
		}

		// Extract CPU utilization from current metrics
		var cpuPercent *int32
		for _, m := range hpa.Status.CurrentMetrics {
			if m.Resource != nil && string(m.Resource.Name) == "cpu" {
				if m.Resource.Current.AverageUtilization != nil {
					cpuPercent = m.Resource.Current.AverageUtilization
				}
			}
		}

		// Extract memory utilization
		var memPercent *int32
		for _, m := range hpa.Status.CurrentMetrics {
			if m.Resource != nil && string(m.Resource.Name) == "memory" {
				if m.Resource.Current.AverageUtilization != nil {
					memPercent = m.Resource.Current.AverageUtilization
				}
			}
		}

		// Condition summary
		condition := "Unknown"
		for _, c := range hpa.Status.Conditions {
			if string(c.Type) == "ScalingActive" {
				if c.Status == "True" {
					condition = "Active"
				} else {
					condition = string(c.Reason)
				}
				break
			}
		}

		st := map[string]any{
			"targetRef":       targetRef,
			"minReplicas":     minReplicas,
			"maxReplicas":     hpa.Spec.MaxReplicas,
			"currentReplicas": hpa.Status.CurrentReplicas,
			"desiredReplicas": hpa.Status.DesiredReplicas,
			"condition":       condition,
		}
		if cpuPercent != nil {
			st["cpuPercent"] = *cpuPercent
		}
		if memPercent != nil {
			st["memPercent"] = *memPercent
		}

		out = append(out, ResourceRow{
			Name:              hpa.Name,
			Namespace:         hpa.Namespace,
			CreationTimestamp: hpa.CreationTimestamp.Time.Format("2006-01-02T15:04:05Z"),
			Labels:            hpa.Labels,
			Status:            st,
		})
	}
	return out, nil
}

// listHPAsV1 is a fallback for clusters that don't support autoscaling/v2.
func listHPAsV1(namespace string) ([]ResourceRow, error) {
	cs := Clientset()

	list, err := cs.AutoscalingV1().HorizontalPodAutoscalers(namespace).List(
		context.TODO(), metav1.ListOptions{},
	)
	if err != nil {
		return nil, err
	}

	out := make([]ResourceRow, 0, len(list.Items))
	for i := range list.Items {
		hpa := &list.Items[i]

		targetRef := fmt.Sprintf("%s/%s", hpa.Spec.ScaleTargetRef.Kind, hpa.Spec.ScaleTargetRef.Name)

		minReplicas := int32(1)
		if hpa.Spec.MinReplicas != nil {
			minReplicas = *hpa.Spec.MinReplicas
		}

		st := map[string]any{
			"targetRef":       targetRef,
			"minReplicas":     minReplicas,
			"maxReplicas":     hpa.Spec.MaxReplicas,
			"currentReplicas": hpa.Status.CurrentReplicas,
			"desiredReplicas": hpa.Status.DesiredReplicas,
		}
		if hpa.Status.CurrentCPUUtilizationPercentage != nil {
			st["cpuPercent"] = *hpa.Status.CurrentCPUUtilizationPercentage
		}

		out = append(out, ResourceRow{
			Name:              hpa.Name,
			Namespace:         hpa.Namespace,
			CreationTimestamp: hpa.CreationTimestamp.Time.Format("2006-01-02T15:04:05Z"),
			Labels:            hpa.Labels,
			Status:            st,
		})
	}
	return out, nil
}
