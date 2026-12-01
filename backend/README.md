Here is a **complete professional GitHub `README.md`** for your project based on the backend structure and functionality inside the ZIP.

You can copy directly into `README.md`.

---

# WebK8s – Kubernetes Resource Management UI & API

WebK8s is a lightweight **Kubernetes management backend service** built with **Go (Golang)** and **Gin Framework**.
It provides REST APIs and static UI support for interacting with Kubernetes clusters, allowing users to inspect, monitor, and manage cluster resources such as pods, nodes, deployments, and services.

The project is designed for **DevOps, SRE, and platform engineers** who need a **simple web interface and API layer** to perform operational tasks on Kubernetes.

---

# 🚀 Features

### Cluster Resource Discovery

* List Kubernetes **Namespaces**
* Discover supported **resource types**
* List resources by namespace and type

### Pod Management

* View pod details
* List containers inside a pod
* View pod events
* Fetch real-time pod metrics
* View resource limits of pods
* Clone standalone pods
* Delete standalone pods

### Node Monitoring

* View node details
* Node CPU and memory metrics
* Node capacity information

### Workload Management

Supports operations on:

* Deployments
* StatefulSets
* DaemonSets

Capabilities include:

* View workload YAML
* Apply YAML changes
* Scale workloads
* Update resource limits
* Update probes

### Resource Limits & Probes Management

Update:

* CPU requests
* CPU limits
* Memory requests
* Memory limits
* Liveness probes
* Readiness probes

### Kubernetes YAML Editor

Retrieve and update Kubernetes YAML resources directly from the UI.

### Pod Logs Streaming

Real-time log streaming using **Server Sent Events (SSE)**.

### Service Inspection

Inspect Kubernetes services including metadata and configuration.

### ConfigMap Inspection

View details and contents of ConfigMaps.

### Metrics Integration

Supports Kubernetes metrics for:

* Pods
* Nodes

---

# 🏗 Project Architecture

```
backend
│
├── cmd
│   └── server
│       └── main.go
│
├── internal
│   ├── api
│   │   ├── handlers.go
│   │   ├── pod_api_handlers.go
│   │   ├── resource_limits_handler.go
│   │   ├── scale_handlers.go
│   │   ├── yaml_handlers.go
│   │   └── routes.go
│   │
│   ├── k8s
│   │   ├── client.go
│   │   ├── helpers.go
│   │   ├── resources.go
│   │   ├── resources_workloads.go
│   │   ├── pod_metrics.go
│   │   ├── pod_routes.go
│   │   └── hpa_resources.go
│   │
│   └── web
│       └── static.go
│
├── go.mod
└── go.sum
```

### Key Components

| Component      | Description             |
| -------------- | ----------------------- |
| `cmd/server`   | Application entry point |
| `internal/api` | REST API handlers       |
| `internal/k8s` | Kubernetes client logic |
| `internal/web` | Static UI serving       |
| `routes.go`    | API route registration  |

---

# ⚙️ Technology Stack

| Technology           | Purpose                    |
| -------------------- | -------------------------- |
| Go                   | Backend language           |
| Gin                  | HTTP framework             |
| Kubernetes client-go | Kubernetes API interaction |
| SSE                  | Real-time log streaming    |
| REST API             | Communication with UI      |

---

# 📦 Dependencies

Main dependencies used:

```
github.com/gin-gonic/gin
k8s.io/api
k8s.io/apimachinery
k8s.io/client-go
```

These libraries allow the application to communicate directly with the Kubernetes API server.

---

# 🧩 Environment Variables

| Variable      | Description           | Default |
| ------------- | --------------------- | ------- |
| `PORT`        | Server listening port | `8080`  |
| `APP_VERSION` | Application version   | `1.0.0` |

Example:

```bash
export PORT=8080
export APP_VERSION=1.0.0
```

---

# ▶️ Running the Application

### 1️⃣ Clone Repository

```bash
git clone https://github.com/your-org/webk8s.git
cd webk8s/backend
```

### 2️⃣ Install Dependencies

```bash
go mod tidy
```

### 3️⃣ Run Server

```bash
go run cmd/server/main.go
```

Server starts at:

```
http://localhost:8080
```

---

# 🐳 Docker Build (Recommended)

Example lightweight Dockerfile:

```dockerfile
FROM golang:1.22-alpine AS builder

WORKDIR /app
COPY . .

RUN go mod download
RUN go build -o webk8s cmd/server/main.go

FROM alpine:3.19

WORKDIR /app
COPY --from=builder /app/webk8s .

EXPOSE 8080

CMD ["./webk8s"]
```

Build image:

```
docker build -t webk8s .
```

Run container:

```
docker run -p 8080:8080 webk8s
```

---

# 🔌 API Endpoints

### Cluster

| Endpoint               | Description                   |
| ---------------------- | ----------------------------- |
| `/api/namespaces`      | List namespaces               |
| `/api/resources/types` | List supported resource types |
| `/api/resources`       | List resources                |

---

### Pods

| Endpoint              | Description           |
| --------------------- | --------------------- |
| `/api/pod`            | Pod details           |
| `/api/pod/containers` | List containers       |
| `/api/pod/events`     | Pod events            |
| `/api/pod/metrics`    | Pod metrics           |
| `/api/pod/limits`     | Pod resource limits   |
| `/api/pod/delete`     | Delete standalone pod |
| `/api/pod/clone`      | Clone standalone pod  |

---

### Nodes

| Endpoint             | Description   |
| -------------------- | ------------- |
| `/api/node`          | Node details  |
| `/api/node/metrics`  | Node metrics  |
| `/api/node/capacity` | Node capacity |

---

### Workloads

| Endpoint                      | Description         |
| ----------------------------- | ------------------- |
| `/api/resource/yaml`          | Get resource YAML   |
| `/api/resource/yaml` (POST)   | Apply YAML          |
| `/api/resource/scale`         | Scale workload      |
| `/api/resource/limits`        | Get resource limits |
| `/api/resource/limits` (POST) | Update limits       |

---

### Logs

| Endpoint           | Description     |
| ------------------ | --------------- |
| `/api/logs/stream` | Stream pod logs |

---

# 🔒 Kubernetes Permissions

The service requires Kubernetes RBAC permissions for:

* Pods
* Deployments
* StatefulSets
* DaemonSets
* Nodes
* Services
* ConfigMaps
* Events
* Logs
* Metrics

Typical deployment should use a **service account with cluster read access and workload modification permissions**.

---

# 📊 Use Cases

WebK8s can be used for:

* Internal Kubernetes dashboard
* DevOps operations tooling
* Lightweight alternative to Kubernetes Dashboard
* Cluster debugging interface
* Resource scaling interface
* YAML editing UI
* Pod monitoring and troubleshooting

---

# 🧠 Design Philosophy

WebK8s focuses on:

* **Lightweight architecture**
* **Simple REST APIs**
* **Direct Kubernetes API access**
* **Operational efficiency**
* **DevOps friendly tooling**

---

# 🔮 Future Improvements

Potential enhancements:

* Authentication (OIDC / OAuth)
* RBAC UI management
* Multi-cluster support
* Helm integration
* GitOps integration
* Advanced metrics visualization
* WebSocket based log streaming
* Alerting & notifications

---

# 🎯 Maintainer & Developed By

**Sreekanth K**
Lead DevSecOps & Site Reliability Engineer
