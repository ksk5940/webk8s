# WebK8s - Docker Compose deployment

This Compose setup builds the WebK8s image from the repository's root `Dockerfile` and runs it on the Docker host at `http://localhost:8055`.

For Compose/local operation, WebK8s loads Kubernetes credentials from a read-only kubeconfig mount. When deployed inside Kubernetes, it continues to prefer the in-cluster ServiceAccount configuration.

## Requirements

- Docker Engine with the Compose v2 plugin, or Docker Desktop
- A working kubeconfig on the Docker host
- Network access from the WebK8s container to the Kubernetes API endpoint referenced by the kubeconfig

## 1. Configure kubeconfig path

Run these commands from the repository root:

Linux / macOS:
```bash
cp Deployment/docker-compose/.env.example Deployment/docker-compose/.env
```

Windows PowerShell:
```powershell
Copy-Item Deployment/docker-compose/.env.example Deployment/docker-compose/.env
```

Edit `Deployment/docker-compose/.env` and set `KUBECONFIG_HOST_PATH` to the absolute path of your kubeconfig.

Examples:
- Linux: `/home/ubuntu/.kube/config`
- Windows: `C:/Users/<YOUR_WINDOWS_USER>/.kube/config`
- macOS: `/Users/<YOUR_USER>/.kube/config`

Do not commit `.env` or kubeconfig files. The kubeconfig may contain credentials.

## 2. Check the kubeconfig API endpoint

The API server address inside kubeconfig must be reachable from inside Docker.

For example, `https://127.0.0.1:6443` or `https://localhost:6443` usually refers to the container itself, not the Docker host. For Docker Desktop, use a host-reachable address or a DNS name/IP that the container can reach. For remote clusters, use the reachable control-plane endpoint.

If the kubeconfig uses certificate-authority file paths, client certificate/key file paths, or other external files, those files must also be available inside the container at the same paths. Prefer an appropriately configured kubeconfig with embedded certificate data when possible. Do not disable Kubernetes API TLS verification as a workaround.

## 3. Build and start

From the repository root:

```bash
docker compose --env-file Deployment/docker-compose/.env \
  -f Deployment/docker-compose/compose.yaml \
  up -d --build
```

Check status and logs:

```bash
docker compose --env-file Deployment/docker-compose/.env \
  -f Deployment/docker-compose/compose.yaml ps

docker compose --env-file Deployment/docker-compose/.env \
  -f Deployment/docker-compose/compose.yaml logs -f webk8s
```

Open:

```text
http://localhost:8055
```

## 4. Update after code changes

```bash
docker compose --env-file Deployment/docker-compose/.env \
  -f Deployment/docker-compose/compose.yaml \
  up -d --build
```

## 5. Stop / remove

Stop the application:

```bash
docker compose --env-file Deployment/docker-compose/.env \
  -f Deployment/docker-compose/compose.yaml down
```

This Compose project has no database or persistent application volume. The kubeconfig is bind-mounted read-only and is not deleted by `down`.

## Troubleshooting

### Kubeconfig file not found / bind mount error
- Confirm `KUBECONFIG_HOST_PATH` is an absolute path.
- Confirm the file exists and is readable by Docker Desktop / Docker Engine.
- Re-run Compose after editing `.env`.

### Cannot connect to Kubernetes API
- Check the `server:` entry in kubeconfig.
- Ensure the address is reachable from inside the container.
- Do not use `localhost` in kubeconfig unless the API server is inside the same container.
- If using a VPN, ensure Docker Desktop containers can route through it.

### Forbidden / RBAC errors
The kubeconfig identity must have the Kubernetes permissions required by the WebK8s features being used. Grant only the required least-privilege permissions; do not use `cluster-admin` as a default.

### Metrics not available
Metrics Server must be installed and its APIService must be healthy:

```bash
kubectl get apiservice v1beta1.metrics.k8s.io
kubectl top nodes
```

For Kubernetes v1.32.x, the lab installation documented in the root README uses Metrics Server v0.8.1. A TLS verification bypass for kubelet certificates is lab-only; it does not change HTTPS to HTTP. Production clusters should use trusted kubelet serving certificates.

## Security notes

- Kubeconfig is mounted read-only.
- The container runs as the non-root user from the existing distroless Dockerfile.
- Linux capabilities are dropped and the root filesystem is read-only.
- Treat the kubeconfig as a secret. Never commit it to Git.
