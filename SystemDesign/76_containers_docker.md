---
layout: default
title: "Lesson 76 — Containers vs VMs, Docker internals, images, networking, storage, Compose"
---
{% raw %}

# Lesson 76 — Containers vs VMs, Docker internals, images, networking, storage, Compose

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 75](75_review_7_production_failures.md)

**Phase:** 8 · **Prerequisites:** Lesson 8 · **Study time:** 4 hours

## 0. Retrieval warm-up

1. What is a process, and what does it share with a thread of another process?
2. What happens to a process that ignores SIGKILL?
3. Why should a secret never be committed to git, even if deleted later?

<details markdown="1"><summary>Answers</summary>

1. A running program with its own address space. It does not share memory with threads of other processes by default.
2. It cannot ignore SIGKILL; the kernel ends it.
3. History keeps it. Images have a similar property, as you will see.
</details>

## 1. Learning objectives

You will be able to:

- explain what a container is in terms of the operating system;
- choose between a container and a virtual machine;
- write small, cache-friendly, safer images for Node;
- reason about container networking, storage, limits and shutdown;
- use Compose for local multi-service work, and know where it stops.

## 2. Context and intuition

You use Docker. The question is what it does. A container is **not a small computer**. It is an ordinary process to which the kernel shows a restricted view and limited resources.

| Mechanism (Linux) | Gives |
|---|---|
| Namespaces | own process IDs, network, mounts, hostname, users |
| cgroups | limits and accounting for CPU, memory, I/O |
| Layered filesystem | a root filesystem assembled from image layers |
| Capabilities, seccomp, LSMs | fewer privileged operations |

```mermaid
flowchart TB
  subgraph VM["Virtual machines"]
    H1[Hardware] --> HV[Hypervisor] --> G1[Guest kernel + app A]
    HV --> G2[Guest kernel + app B]
  end
  subgraph CT["Containers"]
    H2[Hardware] --> K[One shared kernel] --> C1[Process A<br/>namespaces, cgroups]
    K --> C2[Process B<br/>namespaces, cgroups]
  end
```

| | VM | Container |
|---|---|---|
| Kernel | its own | the host's |
| Isolation boundary | hypervisor, stronger | kernel, weaker |
| Start and size | heavier | light |
| Fits | untrusted tenants, other kernels | packaging and dense deployment of your services |

A kernel flaw can cross containers. For hostile code, use VMs or sandboxed runtimes. They combine well: containers usually run inside cloud VMs. On macOS and Windows, Docker Desktop runs Linux containers inside a VM.

## 3. Technical foundations

### 3.1 Images and layers

An **image** is an immutable set of layers plus configuration; a **container** is a running instance with a writable layer on top. The [OCI](https://opencontainers.org/) specifications standardize the format, so images are not tied to one tool.

A build step is reused from cache when it and everything before it are unchanged. So copy what changes rarely first.

A tag such as `node:24` can move. A **digest** (`@sha256:…`) names exact content. Pin digests for reproducibility, and update them deliberately so you still get security fixes.

### 3.2 A production Dockerfile for NestJS (not run: this environment cannot reach a registry)

```dockerfile
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
```

Why: the lockfile layer is cached until dependencies change; compilers stay in the build stage; the process is not root; `node` starts directly, not through `npm start`, so it receives signals. Check the current Node LTS before choosing a tag. Add a `.dockerignore` for `.git`, `node_modules` and `.env`. Build secrets go through `RUN --mount=type=secret`, never `ARG` or `COPY`.

### 3.3 Networking

Each container has its own network namespace. On a **user-defined bridge network**, containers find each other by name through Docker's DNS. `localhost` inside a container means that container. A published port (`-p 127.0.0.1:8080:3000`) maps a host port; without an address it listens on all host interfaces, a common accidental exposure. `EXPOSE` only documents.

### 3.4 Storage

| Option | Lifetime | Use |
|---|---|---|
| Writable layer | until the container is removed | scratch only |
| Volume | independent, managed by Docker | database data |
| Bind mount | a host directory | source code in development |
| tmpfs | memory | temporary sensitive files |

A volume is not a backup.

### 3.5 Limits, PID 1 and shutdown

Exceeding a memory limit gets the process killed; exceeding a CPU quota gets it **throttled**, which shows up as latency. Set Node's heap below the container limit and leave room for buffers and native memory. The first process is PID 1, which does not get the default action for signals such as SIGTERM: handle it, or use `--init`. In NestJS, call `app.enableShutdownHooks()`, stop accepting work, finish in-flight requests and close pools within the grace period.

## 4. Implementation lab

With no registry available, the lab builds an image `FROM scratch` containing the host's `node` binary and its libraries. That shows there is no operating system inside beyond the files you put there.

```js
import { createServer } from 'node:http';
import { readFileSync, appendFileSync } from 'node:fs';
import { hostname } from 'node:os';
if (process.env.HANDLE_SIGTERM) process.on('SIGTERM', () => process.exit(0));
createServer(async (req, res) => {
  if (req.url === '/visit') { appendFileSync('/data/visits', 'x'); return res.end(String(readFileSync('/data/visits').length)); }
  if (req.url === '/call') return res.end(await (await fetch('http://api:3000/')).text());
  res.end(`pid ${process.pid} on ${hostname()}`);
}).listen(3000);
```

```dockerfile
FROM scratch
COPY rootfs/ /
COPY server.mjs /app/server.mjs
CMD ["/bin/node","/app/server.mjs"]
```

(`rootfs/` holds `bin/node` and the files listed by `ldd`. A second image, `lab:data`, adds an empty `/data` directory.) The experiments:

```bash
echo "== 1. same kernel"
echo "host $(uname -r)"; docker run --rm lab:1 /bin/node -p "'container ' + require('os').release()"
echo "== 2. PID 1 and stop"
for v in 0 1; do
  if [ $v = 1 ]; then docker run -d --name sig -e HANDLE_SIGTERM=1 lab:1 >/dev/null; else docker run -d --name sig lab:1 >/dev/null; fi
  sleep 1; a=$(date +%s%N); docker stop sig >/dev/null; b=$(date +%s%N)
  echo "handles SIGTERM=$v  stop took $(( (b-a)/100000000 ))00ms  exit $(docker inspect -f "{{.State.ExitCode}}" sig)"; docker rm sig >/dev/null
done
echo "== 3. memory limit"
docker run --name mem --memory 64m --memory-swap 64m lab:1 /bin/node -e "const a=[];for(;;)a.push(Buffer.alloc(8<<20,1))" >/dev/null 2>&1
echo "exit $(docker inspect -f '{{.State.ExitCode}} oomkilled={{.State.OOMKilled}}' mem)"; docker rm mem >/dev/null
echo "== 4. network and DNS"
docker network create labnet >/dev/null
docker run -d --name api --hostname api-box --network labnet lab:1 >/dev/null
docker run -d --name web --hostname web-box --network labnet -p 127.0.0.1:38080:3000 lab:1 >/dev/null; sleep 1
echo "host -> web (published): $(curl -s --noproxy 127.0.0.1 http://127.0.0.1:38080/)"
echo "web -> api by name: $(curl -s --noproxy 127.0.0.1 http://127.0.0.1:38080/call)"
docker rm -f api web >/dev/null; docker network rm labnet >/dev/null
echo "== 5. storage"
printf 'FROM lab:1\nCOPY empty /data/\n' > Dockerfile.data; mkdir -p empty; touch empty/.keep
docker build -q -f Dockerfile.data -t lab:data . >/dev/null
visit2() { docker run -d --name vol "$@" lab:data >/dev/null; sleep 1; docker exec vol /bin/node -e "fetch('http://127.0.0.1:3000/visit').then(r=>r.text()).then(console.log)"; docker rm -f vol >/dev/null; }
echo "no volume:  $(visit2) then $(visit2)"
docker volume create labdata >/dev/null
echo "volume:     $(visit2 -v labdata:/data) then $(visit2 -v labdata:/data)"
docker volume rm labdata >/dev/null
echo "== 6. a deleted file stays in an earlier layer"
echo "SMS_KEY=not-a-real-key" > secret.env
printf 'FROM lab:1\nCOPY secret.env /app/secret.env\nRUN ["/bin/node","-e","require(%s).unlinkSync(%s)"]\n' "'fs'" "'/app/secret.env'" > Dockerfile.leak
docker build -q -f Dockerfile.leak -t lab:leak . >/dev/null
docker run --rm lab:leak /bin/node -p "'in container: ' + require('fs').existsSync('/app/secret.env')"
rm -rf saved && mkdir saved && docker save lab:leak | tar -x -C saved
for l in saved/blobs/sha256/*; do tar -xOf $l app/secret.env 2>/dev/null | sed 's/^/found in a saved layer: /'; done
```

Output (Docker Engine 29.10.2, cgroup v1 on this machine):

```
== 1. same kernel
host 6.18.44-fc-v5796
container 6.18.44-fc-v5796
== 2. PID 1 and stop
handles SIGTERM=0  stop took 10100ms  exit 137
handles SIGTERM=1  stop took 100ms  exit 0
== 3. memory limit
exit 137 oomkilled=true
== 4. network and DNS
host -> web (published): pid 1 on web-box
web -> api by name: pid 1 on api-box
== 5. storage
no volume:  1 then 1
volume:     1 then 2
== 6. a deleted file stays in an earlier layer
in container: false
found in a saved layer: SMS_KEY=not-a-real-key
```

Read it:

1. Same kernel inside and outside.
2. Without a SIGTERM handler, `stop` waited about 10 s and then killed it (137 = 128 + SIGKILL). With one, it exited cleanly in about 0.1 s.
3. The memory limit ended in an OOM kill.
4. Names resolve on the user-defined network.
5. Without a volume, the count reset; with one, it survived a new container.
6. A file deleted in a later layer was gone at run time and **still recoverable** from the saved image. Treat any secret that entered a layer as leaked: rotate it.

On rebuild after a one-line code change, the large `rootfs` layer was `CACHED` and only the code layer was rebuilt. Most current Linux distributions use cgroup v2; limit files and some metrics differ.

### Compose

```yaml
services:
  api:
    image: lab:1
    hostname: api-box
    mem_limit: 128m
    read_only: true
  web:
    image: lab:1
    hostname: web-box
    ports: ["127.0.0.1:38080:3000"]
    depends_on: [api]
```

A request to `web`'s `/call` returned `pid 1 on api-box`: Compose created a network and both services resolved by name. `depends_on` in this short form orders **start**, not readiness; use a health check with `condition: service_healthy`, and still retry connections in the app. For your stack, add `postgres` with a volume and `redis`. Compose suits development and small single-host deployments; it does not reschedule work when the host dies (Lesson 77).

## 5. Failure scenario: the restart that lost bookings

A deploy stops the API container. The process ignores SIGTERM because `npm start` sits between Docker and Node. After the grace period it is killed mid-request. Some clients see errors and retry.

```mermaid
sequenceDiagram
  participant D as Docker
  participant P as PID 1 (wrapper)
  participant N as Node
  participant C as Client
  C->>N: POST /bookings
  D->>P: SIGTERM
  Note over P,N: signal not handled or not forwarded
  Note over D: grace period passes
  D->>P: SIGKILL
  N--xC: connection lost
```

The database transaction keeps data consistent; the client does not know the outcome. Fix shutdown **and** keep idempotency keys (Lesson 52), because machines also die without any signal.

## 6. Production considerations

- Run as non-root, drop capabilities, use a read-only filesystem where possible.
- Never mount the Docker socket into an application container; it is effectively host control.
- Scan images, rebuild to pick up base fixes, sign and record provenance (Lesson 71).
- Write logs to stdout; configure rotation.
- Configuration and secrets come at run time, so one image moves through environments.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Alpine (musl) base | small | native module and behavior differences from glibc |
| Distroless base | less attack surface | harder debugging |
| One process per container | independent scaling and health | more units to run |
| Database in a container | easy locally | in production you own backups, upgrades and failover |

## 8. Common mistakes

1. Treating a container as a VM.
2. `latest` tags.
3. `COPY . .` before installing dependencies.
4. Secrets in layers or build arguments.
5. `localhost` to reach another container.
6. No memory limit, or a heap larger than the limit.
7. Data in the writable layer.

## 9. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Explain namespaces and cgroups to a colleague with one example each.

**Level 2.** Containerize your NestJS app with the Dockerfile above. Compare size and rebuild time with a single-stage version.

**Level 3.** Write a Compose file with API, worker, PostgreSQL and Redis, health checks and volumes. Stop the database and record what the API does.

**Level 4.** You must run customer-supplied report scripts. Design the isolation and justify containers, VMs or something else.

## 10. System design questions

1. What must change in an app before you can run ten identical containers of it?
2. How does a zero-downtime replacement work on a single host?
3. An image contains a vulnerable library. How do you find every running copy?

## 11. Interview preparation

- "Container versus VM?" Shared kernel versus guest kernel, then the isolation consequence.
- "Why is my container slow or restarting?" Throttling, OOM, exit codes, probes, logs.
- "How do you shrink and secure an image?" Multi-stage, minimal base, non-root, no secrets, pinned and patched.

## 12. Key takeaways

- A container is a restricted, limited process.
- Images are immutable layers; deletion does not erase history.
- Handle SIGTERM; the kill comes anyway.
- State belongs outside the container.

## References

- [Docker: build best practices](https://docs.docker.com/build/building/best-practices/)
- [Docker: networking](https://docs.docker.com/engine/network/) and [volumes](https://docs.docker.com/engine/storage/volumes/)
- [Compose file reference](https://docs.docker.com/reference/compose-file/)
- [Open Container Initiative](https://opencontainers.org/)
- [Node.js Docker image best practices](https://github.com/nodejs/docker-node/blob/main/docs/BestPractices.md)

**Source types:** OCI is a specification; kernel mechanisms are Linux-specific; Docker behavior is product-specific and version-dependent; the experiments were run, the NestJS Dockerfile was not.

**Next:** Lesson 77 — Kubernetes control plane, pods, deployments, jobs and stateful sets.

{% endraw %}
