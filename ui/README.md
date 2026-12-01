Here is a **complete professional `README.md` for the UI project** based on the contents of your `ui.zip`.

This README assumes the UI connects to the **WebK8s backend API** you shared earlier.

You can copy directly into your **UI repository `README.md`**.

---

# WebK8s UI – Kubernetes Web Management Interface

WebK8s UI is a **lightweight browser-based interface** designed to interact with Kubernetes clusters through the WebK8s backend API.

It provides a **clean operational dashboard** for DevOps engineers to inspect, monitor, and manage Kubernetes workloads such as Pods, Deployments, StatefulSets, Nodes, and Services.

The UI communicates with the backend REST APIs to perform cluster operations in a simple and intuitive way.

---

# 🚀 Features

### Kubernetes Resource Explorer

Browse cluster resources including:

* Namespaces
* Pods
* Deployments
* StatefulSets
* DaemonSets
* Services
* ConfigMaps
* Nodes

Users can easily navigate resources per namespace.

---

### Pod Management

The UI allows DevOps engineers to:

* View pod details
* Inspect containers inside pods
* Check pod events
* View pod metrics
* View resource limits
* Delete standalone pods
* Clone pods

---

### Node Monitoring

Provides node level operational insights:

* Node details
* Node CPU usage
* Node memory usage
* Node capacity information

---

### Workload Management

Supports Kubernetes workload operations:

* Deployments
* StatefulSets
* DaemonSets

Users can:

* Scale workloads
* View workload YAML
* Edit YAML
* Update CPU and memory limits
* Update probes

---

### YAML Editor

Built-in Kubernetes YAML viewer and editor allowing users to:

* View current resource YAML
* Modify configuration
* Apply updates directly to the cluster

---

### Pod Logs Viewer

Dedicated logs viewer page (`logs.html`) with:

* Real-time log streaming
* Container selection
* Continuous log updates

---

### Resource Limits Management

Users can modify:

* CPU requests
* CPU limits
* Memory requests
* Memory limits

Changes are applied via backend API.

---

# 🏗 Project Structure

```
ui
│
├── index.html
├── logs.html
│
└── assets
    ├── api.js
    ├── app.js
    ├── styles.css
    ├── ui.js
    └── utils.js
```

### Component Overview

| File         | Purpose                      |
| ------------ | ---------------------------- |
| `index.html` | Main Kubernetes dashboard UI |
| `logs.html`  | Dedicated log viewer page    |
| `api.js`     | API communication layer      |
| `app.js`     | Application initialization   |
| `ui.js`      | UI rendering logic           |
| `utils.js`   | Utility helper functions     |
| `styles.css` | UI styling                   |

---

# ⚙️ Technology Stack

| Technology           | Purpose                    |
| -------------------- | -------------------------- |
| HTML5                | UI structure               |
| CSS3                 | Styling                    |
| JavaScript (Vanilla) | UI logic                   |
| REST API             | Communication with backend |

The UI intentionally avoids heavy frameworks to keep the application **fast and lightweight**.

---

# 🔌 Backend Dependency

The UI requires the **WebK8s backend service** to be running.

Default backend API:

```
http://localhost:8080/api
```

Ensure the backend server is started before accessing the UI.

---

# ▶️ Running the UI

### Option 1 — Run with Backend Server

If backend serves static files, simply open:

```
http://localhost:8080
```

---

### Option 2 — Run UI Separately

Serve using any simple HTTP server.

Example using Python:

```bash
python3 -m http.server 3000
```

Open:

```
http://localhost:3000
```

---

### Option 3 — Nginx

Example configuration:

```
server {
    listen 80;

    location / {
        root /usr/share/nginx/html/ui;
        index index.html;
    }
}
```

---

# 🐳 Docker Deployment

Example Dockerfile to run UI with Nginx:

```dockerfile
FROM nginx:alpine

COPY ./ui /usr/share/nginx/html

EXPOSE 80
```

Build:

```bash
docker build -t webk8s-ui .
```

Run:

```bash
docker run -p 8081:80 webk8s-ui
```

Open:

```
http://localhost:8081
```

---

# 📊 UI Capabilities Overview

| Feature                   | Supported |
| ------------------------- | --------- |
| Cluster Resource Explorer | ✅         |
| Pod Management            | ✅         |
| Workload Scaling          | ✅         |
| YAML Editing              | ✅         |
| Logs Streaming            | ✅         |
| Node Monitoring           | ✅         |
| Metrics Visualization     | ✅         |
| Resource Limits Editing   | ✅         |

---

# 🎯 Use Cases

WebK8s UI is useful for:

* DevOps operational dashboards
* Kubernetes debugging interface
* Lightweight alternative to Kubernetes Dashboard
* Internal platform tooling
* Cluster troubleshooting
* Workload scaling and management

---

# 🧠 Design Principles

The UI was built with the following philosophy:

* **Lightweight**
* **Fast loading**
* **Minimal dependencies**
* **DevOps focused workflows**
* **Simple Kubernetes operations**

---

# 🔮 Future Enhancements

Planned improvements may include:

* Authentication integration (OIDC / SSO)
* Multi-cluster support
* Role-based UI access
* Helm release management
* Metrics charts & dashboards
* Dark mode UI
* Advanced logs filtering
* GitOps integration

---

# 🎯 Maintainer & Developed By

**Sreekanth K**
Lead DevSecOps & Site Reliability Engineer
