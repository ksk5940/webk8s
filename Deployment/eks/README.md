# 🚀 WebK8s Deployment on Amazon EKS

---

# 📦 Application Information

| Property | Value |
|----------|--------|
| Application | webk8s |
| Namespace | webk8s |
| Version | v1.2026.03.06.2 |
| Image | ksk5940/webk8s:v1.2026.03.06.2 |
| Container Port | 8080 |
| Service Port | 80 |
| Replicas | 2 |

---

# 🛠 Prerequisites

- Amazon EKS Cluster provisioned
- `kubectl` configured with EKS context
- AWS Load Balancer Controller installed
- Metrics Server installed

### Install Metrics Server

```bash
kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml
```

Verify installation:

```bash
kubectl top pods -A
```

---

# 🚀 Deployment

Apply resources in order:

```bash
kubectl apply -f 01-namespace.yaml
kubectl apply -f 02-rbac.yaml
kubectl apply -f 03-deployment.yaml
kubectl apply -f 04-service.yaml
kubectl apply -f 05-ingress.yaml
kubectl apply -f 06-hpa.yaml
kubectl apply -f 07-networkpolicy.yaml
kubectl apply -f 08-pdb.yaml
```

---

# 🔍 Verification

```bash
kubectl get pods -n webk8s
kubectl get svc -n webk8s
kubectl get ingress -n webk8s
kubectl get hpa -n webk8s
```

---

# ⏪ Rollback Deployment

```bash
kubectl rollout undo deployment webk8s -n webk8s
```

---

# 🧹 Uninstall / Remove Application

```bash
kubectl delete namespace webk8s
```

---

# 📊 Monitor Application

- **Resource usage**: `kubectl top pods -n webk8s`
- **HPA scaling events**: `kubectl describe hpa webk8s -n webk8s`
- **Load Balancer health**: Check AWS console → EC2 → Target Groups

---

# 🏗 Architecture Summary (EKS)

```
[User] → [AWS Load Balancer Controller] → [Service: LoadBalancer] → [Pods: webk8s Deployment]
       ↘ [Ingress] → [DNS Route53 / External DNS]
       ↘ [HPA] → [Metrics Server]
       ↘ [NetworkPolicy] → [RBAC/ServiceAccount]
```

- Runs on Amazon EKS
- Integrated with AWS Load Balancer Controller
- HorizontalPodAutoscaler enabled
- Rolling updates + rollback supported
- Network isolation enforced
- Resource control applied

---

# 🎯 Maintainer & Developed By

**Sreekanth K**  
Lead DevSecOps & Site Reliability Engineer  


WebK8s EKS Deployment  
Version: v1.2026.03.06.2