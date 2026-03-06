# 🚀 WebK8s Kubernetes Deployment Guide

---

# 📦 Application Information

| Property | Value |
|----------|--------|
| Application | webk8s |
| Namespace | webk8s |
| Current Version | v1.2026.03.06.1 |
| Image | ksk5940/webk8s:v1.2026.03.06.1 |
| Container Port | 8080 |
| Service Port | 80 |
| Replicas | 2 |

---

# 📁 Files Included

| File | Purpose |
|------|----------|
| 01-namespace.yaml | Creates namespace |
| 02-rbac.yaml | ServiceAccount & RBAC |
| 03-deployment.yaml | Application deployment |
| 04-service.yaml | LoadBalancer service |
| 05-ingress.yaml | Optional ingress |
| 06-networkpolicy.yaml | Network security |
| 07-pdb.yaml | Pod disruption protection |

---

# 🛠 Prerequisites

- Kubernetes Cluster (kubeadm / bare metal / cloud)
- kubectl configured
- Docker image pushed to DockerHub
- NGINX Ingress Controller (if using ingress)
- Metrics Server (optional, for scaling)
- CI/CD pipeline (GitHub Actions / Jenkins / GitLab CI)
- Access to monitoring stack (Prometheus/Grafana recommended)

---

# 🚀 Deployment

## Step 1: Deploy Namespace

```bash
kubectl apply -f 01-namespace.yaml
```

## Step 2: Deploy All Resources

```bash
kubectl apply -f .
```

Or individually:

```bash
kubectl apply -f 02-rbac.yaml
kubectl apply -f 03-deployment.yaml
kubectl apply -f 04-service.yaml
kubectl apply -f 05-ingress.yaml
kubectl apply -f 06-networkpolicy.yaml
kubectl apply -f 07-pdb.yaml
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

1. Edit `03-deployment.yaml`:
   - Update labels, image tag, and APP_VERSION env.
2. Apply changes:
   ```bash
   kubectl apply -f 03-deployment.yaml
   ```
3. Kubernetes performs rolling update automatically.

---

# ⏪ Rollback Deployment

```bash
kubectl rollout undo deployment webk8s -n webk8s
kubectl rollout history deployment webk8s -n webk8s
```

---

# 📈 Scaling Application

```bash
kubectl scale deployment webk8s --replicas=3 -n webk8s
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
- PodDisruptionBudget configured
- Resource limits enforced
- Secrets stored in Kubernetes Secrets
- Images scanned for vulnerabilities

---

# 🧹 Uninstall / Remove Application

```bash
kubectl delete namespace webk8s
```

Or:

```bash
kubectl delete -f .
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
  - Build → Test → Push Docker image → Update Deployment YAML → `kubectl apply`
- **Versioning**:
  - Tags follow `vYYYY.MM.DD.X`
- **Automation**:
  - Canary/Blue-Green supported via CI/CD pipeline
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

- HorizontalPodAutoscaler
- TLS via cert-manager
- Prometheus monitoring
- GitOps integration
- CI/CD auto versioning
- Canary / Blue-Green deployment

---

# 🎯 Maintainer & Developed By

**Sreekanth K**  
Lead DevSecOps & Site Reliability Engineer  


WebK8s Kubernetes Deployment  
Version: v1.2026.03.06.1