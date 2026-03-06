# 🚀 WebK8s Helm Deployment Guide

---

# 📦 Application Information

| Property | Value |
|----------|--------|
| Application | webk8s |
| Namespace | webk8s |
| Current Version | v1.2026.03.06.1 |
| Chart Name | webk8s |
| Chart Version | 1.0.0 |
| Container Port | 8080 |
| Service Port | 80 |
| Replicas | 2 |

---

# 📁 Helm Chart Structure

```
helm/
 ├── Chart.yaml          # Chart metadata
 ├── values.yaml         # Default configuration values
 └── templates/          # Kubernetes resource templates
      ├── deployment.yaml
      ├── service.yaml
      ├── ingress.yaml
      └── rbac.yaml
```

---

# 🛠 Prerequisites

- Kubernetes Cluster (kubeadm / bare metal / cloud)
- kubectl configured
- Helm v3 installed
- Docker image pushed to DockerHub
- NGINX Ingress Controller (if using ingress)
- Metrics Server (optional, for scaling)

---

# 🚀 Deployment

## Step 1: Install Helm Chart

```bash
helm install webk8s ./helm -n webk8s --create-namespace
```

## Step 2: Verify Installation

```bash
helm list -n webk8s
kubectl get pods -n webk8s
```

---

# 🔍 Verification

- **Pods**: `kubectl get pods -n webk8s`
- **Deployment**: `kubectl get deployment -n webk8s`
- **Service**: `kubectl get svc -n webk8s`
- **Ingress**: `kubectl get ingress -n webk8s`
- **Logs**: `kubectl logs <pod-name> -n webk8s`

---

# 🌐 Access Application

- **LoadBalancer**: Use `EXTERNAL-IP` from `kubectl get svc -n webk8s`
- **NodePort**: `http://<NodeIP>:<NodePort>`
- **Ingress**: Configure DNS → `www.webk8s.com → Ingress External IP`

---

# 🔄 Updating Application Version

Update `values.yaml`:

```yaml
image:
  repository: ksk5940/webk8s
  tag: v1.2026.03.06.1
```

Apply upgrade:

```bash
helm upgrade webk8s ./helm -n webk8s
```

---

# ⏪ Rollback Deployment

```bash
helm rollback webk8s <revision> -n webk8s
helm history webk8s -n webk8s
```

---

# 📈 Scaling Application

Edit `values.yaml`:

```yaml
replicaCount: 3
```

Apply:

```bash
helm upgrade webk8s ./helm -n webk8s
```

---

# 🔎 Debugging

- **Pod not starting**: `kubectl describe pod <pod-name> -n webk8s`
- **Image pull error**: Verify DockerHub image/tag
- **Network issues**: `kubectl get networkpolicy -n webk8s`

---

# 🔐 Security Features

- Dedicated namespace
- ServiceAccount isolation
- Limited RBAC permissions
- NetworkPolicy enabled
- PodDisruptionBudget configurable via Helm values
- Resource limits enforced
- Secrets managed via Helm values

---

# 🧹 Uninstall / Remove Application

```bash
helm uninstall webk8s -n webk8s
```

Verify deletion:

```bash
kubectl get all -n webk8s
```

---

# 📊 Monitor Application

- **Resource usage**: `kubectl top pods -n webk8s`
- **Cluster health**: Prometheus + Grafana dashboards
- **Logs**: Centralized logging (ELK/EFK stack)

---

# 🏗 Architecture Summary

```
[User] → [Ingress] → [Service: LoadBalancer] → [Pods: webk8s Deployment]
       ↘ [NetworkPolicy] → [RBAC/ServiceAccount]
```

- 2 replicas (HA)
- LoadBalancer service
- Optional Ingress
- Rolling updates + rollback
- Network isolation
- Resource control

---

# ⚙️ CI/CD Integration

- **GitHub Actions / Jenkins**:
  - Build → Test → Push Docker image → `helm upgrade`
- **Versioning**:
  - Tags follow `vYYYY.MM.DD.X`
- **Automation**:
  - Canary/Blue-Green supported via Helm values
  - GitOps (ArgoCD/Flux) recommended

---

# 🛡️ Production Hardening Checklist

- [ ] Enable PodSecurity admission
- [ ] Enforce TLS via cert-manager
- [ ] Configure HorizontalPodAutoscaler
- [ ] Enable audit logging
- [ ] Regular image vulnerability scans
- [ ] Backup/restore tested
- [ ] Disaster recovery plan documented
- [ ] RBAC least privilege enforced
- [ ] Secrets rotated periodically

---

# 📌 Future Improvements

- Helm chart parameterization for PDB/NetworkPolicy
- TLS via cert-manager
- Prometheus monitoring
- GitOps integration
- CI/CD auto versioning
- Canary / Blue-Green deployment

---

# 🎯 Maintainer & Developed By

**Sreekanth K**  
Lead DevSecOps & Site Reliability Engineer  


WebK8s Helm Deployment  
Version: v1.2026.03.06.1