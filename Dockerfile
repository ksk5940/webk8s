# ---------- build stage ----------
FROM golang:1.22 AS builder

WORKDIR /src

# Accept version from CI (e.g. "42-a1b2c3d")
ARG APP_VERSION=dev

# Copy go mod first for layer caching
COPY backend/go.mod backend/go.sum ./backend/
WORKDIR /src/backend
RUN go mod download

# Copy full source
WORKDIR /src
COPY backend ./backend
COPY ui ./ui

# Build binary — embed APP_VERSION via ldflags so the binary reports it
WORKDIR /src/backend
RUN CGO_ENABLED=0 GOOS=linux GOARCH=amd64 \
    go build \
      -ldflags="-X main.AppVersion=${APP_VERSION}" \
      -o /out/webk8s ./cmd/server

# ---------- runtime stage ----------
FROM gcr.io/distroless/static-debian12:nonroot

WORKDIR /
COPY --from=builder /out/webk8s /webk8s
COPY --from=builder /src/ui /ui

EXPOSE 8080
USER nonroot:nonroot

ENTRYPOINT ["/webk8s"]