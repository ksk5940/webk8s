package k8s

import (
	"log"
	"sync"
	"time"

	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/rest"
)

var (
	clientset *kubernetes.Clientset
	once      sync.Once
)

func Clientset() *kubernetes.Clientset {
	once.Do(func() {
		cfg, err := rest.InClusterConfig()
		if err != nil {
			log.Fatalf("failed to get incluster config: %v", err)
		}

		// ✅ FIX: Increase timeout from default 5s to 30s
		cfg.Timeout = 30 * time.Second

		// ✅ FIX: Increase QPS and Burst for better performance
		cfg.QPS = 50
		cfg.Burst = 100

		log.Printf("Kubernetes client config: Timeout=%v, QPS=%.0f, Burst=%d",
			cfg.Timeout, cfg.QPS, cfg.Burst)

		cs, err := kubernetes.NewForConfig(cfg)
		if err != nil {
			log.Fatalf("failed to create clientset: %v", err)
		}

		log.Println("Kubernetes clientset created successfully")
		clientset = cs
	})
	return clientset
}

func RestConfig() *rest.Config {
	cfg, err := rest.InClusterConfig()
	if err != nil {
		log.Fatalf("failed to get incluster config: %v", err)
	}

	// ✅ FIX: Apply same timeout to REST config
	cfg.Timeout = 30 * time.Second
	cfg.QPS = 50
	cfg.Burst = 100

	return cfg
}
