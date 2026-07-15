# Nginx-Project

A hands-on demo of **Nginx as a reverse proxy and load balancer** in front of a horizontally-scaled Node.js/Express application, fully containerized with Docker.

Three identical Express app replicas run behind an Nginx server that terminates SSL, redirects HTTP → HTTPS, and load-balances traffic across the replicas using the **least connections** algorithm — with a graceful maintenance page if all backends go down.

## Architecture

```
                        ┌──────────────────────────┐
        HTTP :8080  ──▶ │   301 redirect → HTTPS    │
                        └──────────────────────────┘

                        ┌──────────────────────────┐
       HTTPS :443   ──▶ │          Nginx            │
                        │   (SSL termination +      │
                        │    reverse proxy/LB)      │
                        └────────────┬─────────────┘
                                     │ least_conn
                 ┌───────────────────┼───────────────────┐
                 ▼                   ▼                   ▼
           ┌───────────┐       ┌───────────┐       ┌───────────┐
           │    ap1     │       │    ap2     │       │    ap3     │
           │  Express   │       │  Express   │       │  Express   │
           │  :3000     │       │  :3000     │       │  :3000     │
           └───────────┘       └───────────┘       └───────────┘
                 (all attached to a shared external Docker network)
```

Each `apN` container runs the **same** Express app; the only difference is an `APP_NAME` environment variable, so you can see in the logs (and terminal output) exactly which replica served a given request — a simple way to prove load balancing is actually happening.

## Tech Stack

| Layer | Technology |
|---|---|
| Reverse proxy / load balancer | Nginx (SSL termination, `least_conn` upstream) |
| Backend | Node.js + Express |
| Frontend (served statically by Express) | Static HTML/CSS landing page |
| Containerization | Docker & Docker Compose |
| Process reload (dev) | nodemon |

## Project Structure

```
Nginx-Project/
├── Nginx/
│   └── nginx.conf          # Reverse proxy + load balancer config
├── Dockerfile               # Builds the Express app image
├── docker-compose.yaml      # Spins up 3 app replicas (ap1, ap2, ap3)
├── server.js                # Express server entry point
├── index.html                # Static landing page served by Express
├── package.json
├── package-lock.json
├── .dockerignore
└── .gitignore
```

## How It Works

**`server.js`** — a minimal Express server that serves `index.html` on `/` and listens on port `3000`. It reads `process.env.APP_NAME` and logs which replica handled each request:

```js
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
  console.log(`Request handled by ${replicaApp}`);
});
```

**`docker-compose.yaml`** — builds three containers (`ap1`, `ap2`, `ap3`) from the same `Dockerfile`, each with a distinct `APP_NAME`, all joined to a **pre-existing external** Docker network (`shared-network`) so Nginx can reach them by container name.

**`Nginx/nginx.conf`** — the core of the project:
- Defines an `upstream nodejs_cluster` pointing at `ap1:3000`, `ap2:3000`, `ap3:3000` with `least_conn` balancing and automatic failure handling (`max_fails`, `fail_timeout`).
- Listens on port `8080` for HTTP and issues a `301` redirect to HTTPS.
- Listens on port `443` with a self-signed SSL certificate, proxies requests to the upstream cluster, and falls back to a plain-text maintenance message if all backends return `502/503/504`.

> The config also keeps a commented-out **monolithic alternative**, where Nginx itself would run as one of the Compose services. That approach is intentionally avoided here because if the stack goes down, Nginx goes down with it — this project instead runs Nginx independently, attached to the same external network, so the proxy survives app-container restarts.

## Getting Started

### Prerequisites
- Docker & Docker Compose installed
- OpenSSL (to generate a self-signed cert for local testing)

### 1. Create the shared external network
```bash
docker network create shared-network
```

### 2. Start the app replicas
```bash
docker compose up --build -d
```
This builds and starts `ap1`, `ap2`, and `ap3`, each running the Express server on port `3000` inside the `shared-network`.

### 3. Generate a self-signed SSL certificate
```bash
mkdir -p certs
openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
  -keyout certs/nginx-selfsigned.key \
  -out certs/nginx-selfsigned.crt
```

### 4. Run Nginx on the same network
```bash
docker run -d --name nginx-proxy \
  --network shared-network \
  -p 8080:8080 -p 443:443 \
  -v $(pwd)/Nginx/nginx.conf:/etc/nginx/nginx.conf:ro \
  -v $(pwd)/certs:/etc/nginx/certs:ro \
  nginx:latest
```

### 5. Test it
Visit `https://localhost` (accept the self-signed certificate warning) and refresh a few times — check the container logs to see requests being distributed across `ap1`, `ap2`, and `ap3`:
```bash
docker compose logs -f
```
Visiting `http://localhost:8080` should redirect you straight to HTTPS.

### 6. Simulate a failure
Stop one of the app containers and confirm traffic keeps flowing to the remaining replicas:
```bash
docker stop ap1
```
If you stop all three, Nginx serves the maintenance page instead of an error.

## Key Nginx Concepts Demonstrated
- **Reverse proxying** with `proxy_pass`
- **Load balancing** with the `least_conn` algorithm
- **Health-aware upstreams** via `max_fails` / `fail_timeout`
- **SSL/TLS termination** at the proxy layer
- **HTTP → HTTPS redirection**
- **Custom error handling** for upstream outages (`error_page 502 503 504`)

## License
No license specified — add one if you intend to open this project up for reuse.
