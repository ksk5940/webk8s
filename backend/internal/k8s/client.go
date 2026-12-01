package k8s

import (
	"log"
	"os"
	"path/filepath"
	"sync"
	"time"

	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/rest"
	"k8s.io/client-go/tools/clientcmd"
)

var (
	clientset *kubernetes.Clientset
	once      sync.Once
)

func buildConfig() *rest.Config {
	// In a Kubernetes Pod, prefer the ServiceAccount mounted by Kubernetes.
	cfg, err := rest.InClusterConfig()
	if err == nil {
		log.Println("Using in-cluster Kubernetes configuration")
		return cfg
	}

	// For Docker Compose/local operation, use the kubeconfig mounted into the
	// container. KUBECONFIG can point to a custom path; otherwise use the
	// standard location.
	kubeconfig := os.Getenv("KUBECONFIG")
	if kubeconfig == "" {
		home, homeErr := os.UserHomeDir()
		if homeErr == nil {
			kubeconfig = filepath.Join(home, ".kube", "config")
		}
	}

	if kubeconfig == "" {
		log.Fatalf("in-cluster config unavailable (%v) and KUBECONFIG is not set", err)
	}

	cfg, configErr := clientcmd.BuildConfigFromFlags("", kubeconfig)
	if configErr != nil {
		log.Fatalf("failed to load in-cluster config (%v) or kubeconfig %q: %v", err, kubeconfig, configErr)
	}
	log.Printf("Using kubeconfig: %s", kubeconfig)
	return cfg
}

func tuneConfig(cfg *rest.Config) *rest.Config {
	cfg.Timeout = 30 * time.Second
	cfg.QPS = 50
	cfg.Burst = 100
	return cfg
}

func Clientset() *kubernetes.Clientset {
	once.Do(func() {
		cfg := tuneConfig(buildConfig())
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
	return tuneConfig(buildConfig())
}
