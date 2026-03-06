# 🚀 Amazon EKS Cluster Management Guide

---

## 📦 Cluster Information

| Property | Value |
|----------|--------|
| Cluster Name | dev-eks |
| Region | ap-south-1 |
| Kubernetes Version | 1.29 |
| Node Group | ng-dev |
| Node Type | t2.medium |
| Nodes | 3 (min: 3, max: 5) |
| Addons | OIDC, IRSA, EBS CSI Driver, VPC CNI |

---

# 🏗️ EKS Cluster Creation Script

### Step 1: Create EKS Cluster with Autoscaling Node Group (10–15 mins)

```bash
eksctl create cluster \
  --name dev-eks \
  --region ap-south-1 \
  --version 1.29 \
  --nodegroup-name ng-dev \
  --node-type t2.medium \
  --nodes 3 \
  --nodes-min 3 \
  --nodes-max 5 \
  --managed
```

---

### Step 2: Associate OIDC Provider (one-time per cluster)

```bash
eksctl utils associate-iam-oidc-provider \
  --region ap-south-1 \
  --cluster dev-eks \
  --approve
```

---

### Step 3: Install Addons (EBS CSI Driver)

```bash
eksctl create addon \
  --name aws-ebs-csi-driver \
  --cluster dev-eks \
  --region ap-south-1 \
  --force
```

---

### Step 4: Configure gp3 StorageClass as Default

```bash
kubectl apply -f - <<EOF
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: gp3
  annotations:
    storageclass.kubernetes.io/is-default-class: "true"
provisioner: ebs.csi.aws.com
parameters:
  type: gp3
reclaimPolicy: Delete
volumeBindingMode: WaitForFirstConsumer
allowVolumeExpansion: true
EOF
```

Disable gp2 default:

```bash
kubectl patch storageclass gp2 \
  -p '{"metadata": {"annotations":{"storageclass.kubernetes.io/is-default-class":"false"}}}'
```

---

### Step 5: Get kubeconfig to Access Cluster

```bash
aws eks update-kubeconfig \
  --region ap-south-1 \
  --name dev-eks
```

---

# 🧹 EKS Cluster Deletion Script

### Step 1: Delete Workloads (Prevents stuck LoadBalancers/Volumes)

```bash
kubectl delete svc --all -A
kubectl delete pvc --all -A
kubectl delete pods --all -A
```

Wait 2–3 minutes for AWS to delete:
- ELBs / ALBs
- EBS volumes created from PVCs

---

### Step 2: Delete EKS Addons

```bash
eksctl delete addon --name aws-ebs-csi-driver --cluster dev-eks --region ap-south-1
eksctl delete addon --name vpc-cni --cluster dev-eks --region ap-south-1
```

---

### Step 3: Delete the EKS Cluster

```bash
eksctl delete cluster \
  --name dev-eks \
  --region ap-south-1
```

Removes:
- Control plane
- Node groups
- Security groups
- EKS-managed IAM roles
- CloudFormation stacks

⏱️ Takes ~10 minutes

---

### Step 4: Delete OIDC Provider (Manual Cleanup)

Find OIDC:

```bash
aws iam list-open-id-connect-providers | grep eks
```

Delete:

```bash
aws iam delete-open-id-connect-provider \
  --open-id-connect-provider-arn arn:aws:iam::<ACCOUNT_ID>:oidc-provider/oidc.eks.ap-south-1.amazonaws.com/id/<OIDC_ID>
```

---

### Step 5: Remove Leftover IAM Roles (if any)

List roles:

```bash
aws iam list-roles | grep dev-eks
```

Delete:

```bash
aws iam delete-role --role-name <ROLE_NAME>
```

(Only needed if manual IRSA roles were created)

---

### Step 6: Verify No Resources Left (Cost Check)

```bash
aws ec2 describe-instances --filters Name=tag:eks:cluster-name,Values=dev-eks
aws elbv2 describe-load-balancers
aws ec2 describe-volumes --filters Name=tag:KubernetesCluster,Values=dev-eks
```

Should return empty.

---

# ✅ Final Outcome

| Resource         | Removed |
|------------------|---------|
| Cluster          | Yes |
| Nodes            | Yes |
| Addons           | Yes |
| ELBs             | Yes |
| EBS Volumes      | Yes (if Delete policy) |
| OIDC Provider    | No (manual delete) |
| Manual IAM Roles | No (manual delete) |

---

# 📌 Golden Rule

Cluster delete = infrastructure gone  
IAM/OIDC = **your responsibility**