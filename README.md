
# 🌐 WebK8s

### Lightweight Kubernetes Web UI for DevOps & SRE

![Kubernetes](https://img.shields.io/badge/Kubernetes-Compatible-blue)
![Helm](https://img.shields.io/badge/Helm-v3-blue)
![DevOps](https://img.shields.io/badge/DevOps-Friendly-orange)
![Status](https://img.shields.io/badge/status-active-success)

**WebK8s** is a **lightweight Kubernetes Web UI** designed for **DevOps engineers and SRE teams** to inspect cluster resources, view logs, monitor pods, and explore workloads directly from the browser.

Unlike heavy dashboards, WebK8s focuses on **speed, simplicity, and operational visibility**.

It runs as a **single container inside your Kubernetes cluster** and communicates directly with the **Kubernetes API server**.

---

# 🚀 Why WebK8s?

Many Kubernetes dashboards are **heavy, complex, and require extensive RBAC configuration**.

WebK8s solves this by providing:

* ⚡ Extremely lightweight UI
* 🔍 Fast resource inspection
* 📊 Real-time pod metrics
* 📜 Live pod logs
* 🧭 Simple namespace navigation
* 🔒 Secure design (no container exec)

---

# ✨ Features

### 🔎 Resource Explorer

Browse Kubernetes resources quickly:

* Pods
* Deployments
* ReplicaSets
* StatefulSets
* DaemonSets
* Services
* Jobs
* CronJobs
* ConfigMaps
* Secrets

---

### 📦 Namespace Switching

* Dropdown selector for namespaces
* Default namespace automatically selected
* Instant resource refresh when switching namespaces

---

### 📋 Resource Table View

Resources are displayed in a clean **table layout** including:

* Name
* Namespace
* Status
* Age
* Ready containers

---

### 🧾 Pod Details Drawer

Clicking a pod opens a **side drawer** showing detailed information.

#### Overview

* Node
* Pod IP
* Phase
* Containers
* Restart count

#### Logs

* Live streaming logs using **Server Sent Events (SSE)**

#### Events

* Kubernetes pod events

#### Metrics

* CPU usage
* Memory usage

Metrics are collected using **Kubernetes metrics-server**.

---

# 📸 Screenshots

### Dashboard

![Dashboard](ui/assets/images/dashboard.png)

---

### Pod Logs

![Pod Logs](ui/assets/images/pod-logs.png)

---

### Pod Metrics

![Pod Metrics](ui/assets/images/pod-metrics.png)

---

# 🔒 Security

WebK8s intentionally **does NOT include dangerous features** such as:

❌ Pod exec
❌ Container shell access

This ensures the UI cannot be used to gain shell access into running containers.

---

# 🏗 Architecture

```
User Browser
     │
     ▼
WebK8s UI Pod
     │
     ├── Kubernetes API Server
     │      ├ Pods
     │      ├ Deployments
     │      ├ Services
     │      └ ConfigMaps
     │
     └── Metrics Server
            ├ CPU Metrics
            └ Memory Metrics
```

---

# 🛠 Prerequisites

Before deploying WebK8s ensure the following are installed:

| Requirement    | Description                           |
| -------------- | ------------------------------------- |
| Kubernetes     | EKS / GKE / AKS / kubeadm / OpenShift |
| kubectl        | Configured with cluster access        |
| Helm v3        | Kubernetes package manager            |
| Metrics Server | Required for CPU and Memory metrics   |

---

# 📊 Metrics Server Installation

WebK8s uses the Kubernetes Metrics API to display CPU and memory usage. The Metrics Server version must be compatible with your Kubernetes version.

## Compatibility

For Kubernetes **v1.32.x**, use Metrics Server **v0.8.1**. Avoid using the `latest` manifest because it may install a version that requires a newer Kubernetes release.

> **Lab / troubleshooting configuration:** The steps below disable kubelet serving-certificate verification. Metrics Server still communicates with kubelets over HTTPS; this does not switch kubelet traffic to plain HTTP. Use properly configured kubelet serving certificates in production and remove `--kubelet-insecure-tls`.

## Fresh installation

If an older Metrics Server installation exists, remove its resources first. These commands remove Metrics Server only; they do not remove Calico or other Kubernetes components.

```bash
kubectl delete apiservice v1beta1.metrics.k8s.io --ignore-not-found

kubectl delete deployment metrics-server -n kube-system --ignore-not-found
kubectl delete service metrics-server -n kube-system --ignore-not-found
kubectl delete serviceaccount metrics-server -n kube-system --ignore-not-found

kubectl delete clusterrole metrics-server:system:auth-delegator --ignore-not-found
kubectl delete clusterrole system:metrics-server --ignore-not-found

kubectl delete clusterrolebinding metrics-server:system:auth-delegator --ignore-not-found
kubectl delete clusterrolebinding system:metrics-server --ignore-not-found

kubectl delete rolebinding metrics-server-auth-reader -n kube-system --ignore-not-found
```

Install the compatible official release:

```bash
kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/download/v0.8.1/components.yaml
```

Add the lab-only kubelet TLS verification bypass:

```bash
kubectl patch deployment metrics-server \
  -n kube-system \
  --type='json' \
  -p='[{"op":"add","path":"/spec/template/spec/containers/0/args/-","value":"--kubelet-insecure-tls"}]'
```

Wait for the deployment to become ready:

```bash
kubectl rollout status deployment/metrics-server -n kube-system --timeout=180s
```

## Verify installation

Check the deployment image and pod:

```bash
kubectl get deployment metrics-server -n kube-system \
  -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'

kubectl get pods -n kube-system -o wide | grep metrics-server
```

Check the APIService, service and endpoints:

```bash
kubectl get apiservice v1beta1.metrics.k8s.io
kubectl get service metrics-server -n kube-system
kubectl get endpoints metrics-server -n kube-system -o wide
```

Test the Metrics API:

```bash
kubectl top nodes
kubectl top pods -A
kubectl get --raw /apis/metrics.k8s.io/v1beta1
```

The APIService should report `Available=True`, and `kubectl top nodes` should return CPU and memory usage.

## Troubleshooting

If the APIService reports `FailedDiscoveryCheck` or `kubectl top` reports that the Metrics API is unavailable, inspect the APIService, endpoints and Metrics Server logs:

```bash
kubectl describe apiservice v1beta1.metrics.k8s.io
kubectl get endpoints metrics-server -n kube-system -o wide
kubectl logs deployment/metrics-server -n kube-system --tail=100
```

If the APIService reports a connection timeout, reinstalling Metrics Server or disabling TLS verification will not fix the underlying network problem. Verify that the Kubernetes control plane can reach the Metrics Server Pod IP on TCP port `10250`, and check the cluster CNI, routing and firewall rules.

For a direct connectivity test, get the Metrics Server Pod IP and test from a control-plane node:

```bash
METRICS_POD_IP=$(kubectl get pods -n kube-system \
  -l k8s-app=metrics-server \
  -o jsonpath='{.items[0].status.podIP}')

echo "$METRICS_POD_IP"

curl -vk --connect-timeout 5 \
  "https://${METRICS_POD_IP}:10250/livez"
```

A timeout or `No route to host` indicates a connectivity issue that must be resolved separately. Do not flush iptables or disable the firewall as a general troubleshooting step.

---

# 🐳 Run WebK8s Using Docker Compose

Docker Compose is provided for local testing and standalone deployments. It builds the image from the repository Dockerfile and exposes WebK8s at `http://localhost:8055`.

The Compose deployment uses a read-only kubeconfig mount. The backend prefers in-cluster ServiceAccount credentials when running in Kubernetes and falls back to the mounted kubeconfig when running outside Kubernetes.

See [`Deployment/docker-compose/README.md`](Deployment/docker-compose/README.md) for prerequisites, kubeconfig configuration, build, start, logs, update, stop and troubleshooting commands.

Quick start from the repository root:

```bash
# Linux/macOS
cp Deployment/docker-compose/.env.example Deployment/docker-compose/.env

# Edit Deployment/docker-compose/.env and set KUBECONFIG_HOST_PATH.
docker compose --env-file Deployment/docker-compose/.env \\
  -f Deployment/docker-compose/compose.yaml up -d --build

# Open http://localhost:8055
```

Windows PowerShell:

```powershell
Copy-Item Deployment/docker-compose/.env.example Deployment/docker-compose/.env
# Edit Deployment/docker-compose/.env and set KUBECONFIG_HOST_PATH.
docker compose --env-file Deployment/docker-compose/.env -f Deployment/docker-compose/compose.yaml up -d --build
```

> The Kubernetes API endpoint and any certificate/key files referenced by kubeconfig must be reachable/available inside the container. Do not commit kubeconfig credentials or the local `.env` file.

---

# 🚀 Deploy WebK8s Using Helm

### Create Namespace

```bash
kubectl create namespace webk8s
```

---

### Install WebK8s

```bash
helm upgrade --install webk8s . -n webk8s -f values.yaml
```

---

### Verify Deployment

```bash
kubectl get pods -n webk8s
```

```bash
helm list -n webk8s
```

---

### Upgrade Deployment

```bash
helm upgrade webk8s . -n webk8s -f values.yaml
```

---

### Restart Deployment

```bash
kubectl rollout restart deployment webk8s -n webk8s
```

---

### Uninstall

```bash
helm uninstall webk8s -n webk8s
```

---

# 🌐 Accessing WebK8s

If using **ClusterIP service**, access it via port forwarding:

```bash
kubectl port-forward svc/webk8s 80:80 -n webk8s
```

Open browser:

```
http://localhost:80
```

---

# 📂 Repository Structure

```
WEBK8S
│
├── backend
│   ├── cmd
│   ├── internal
│   ├── go.mod
│   ├── go.sum
│   └── README.md
│
├── Deployment
│   ├── docker-compose
│   │   ├── compose.yaml
│   │   ├── .env.example
│   │   └── README.md
│   ├── eks
│   ├── helm
│   └── k8s
│
├── ui
│   ├── assets
│   │   └── images
│   │       ├── dashboard.png
│   │       ├── pod-logs.png
│   │       └── pod-metrics.png
│   │
│   ├── index.html
│   ├── logs.html
│   └── README.md
│
├── Dockerfile
├── Jenkinsfile
├── Jenkinsfile_sonarscan
└── README.md
```

---

# 🧠 Design Goals

WebK8s was built with the following goals:

* Lightweight architecture
* Fast UI loading
* DevOps-focused operations
* Secure cluster visibility
* Minimal dependencies

---

# 🔮 Future Improvements

Planned enhancements:

* RBAC aware UI
* Multi-cluster support
* Dark mode
* YAML editor
* Workload scaling
* Node metrics dashboard
* Helm release viewer

---

# 🎯 Maintainer & Developed By

**Sreekanth K**
Lead DevSecOps & Site Reliability Engineer

---
