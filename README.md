# VoxAI · Voice and text support assistant

[![CI](https://github.com/ashmit65/ai-calling-backend/actions/workflows/ci.yml/badge.svg)](https://github.com/ashmit65/ai-calling-backend/actions/workflows/ci.yml)

VoxAI answers customer questions through a React voice interface and a NestJS API. A shared conversation engine routes each turn to a curated FAQ, an appointment workflow, or a response grounded in the client’s own documents.

[Architecture](#architecture) · [Tech stack](#tech-stack) · [Local setup](#local-setup) · [HTTP API](#http-api) · [Socket.IO events](#socketio-events) · [Validation](#validation)

## Features

- **Voice conversations** — Record a browser microphone clip, see the transcript and reply, then hear the answer through browser speech synthesis or ElevenLabs.
- **Intent routing** — Classify requests with rules, cache results in Redis, and handle common questions and appointment commands without a model call.
- **Client knowledge bases** — Ingest text documents, split them into chunks, and retrieve relevant passages using keywords and optional Jina embeddings.
- **Conversation history** — Scope saved turns to the signed-in user and client. The voice gateway keeps a conversation ID across turns and retrieves up to six recent turns for context.
- **Operational visibility** — Track call volume, latency by handler, and recorded token usage per client. Check PostgreSQL and Redis through a single health endpoint.

The current interface handles recorded audio and text. A call record represents a conversation turn. Appointment workflows provide guidance and status messages. Outbound telephone dialing and calendar synchronization are outside the current implementation.

## Architecture

### System overview

```mermaid
flowchart LR
    UI[React client] -->|JSON and JWT| HTTP
    UI <-->|Socket.IO| WS
    subgraph API[NestJS]
        HTTP[REST controllers]
        WS[Audio gateway]
        Engine[Conversation orchestrator]
        KB[Knowledge service]
        HTTP --> Engine
        HTTP --> KB
        WS --> Engine
        Engine --> KB
    end
    WS <-->|Transcription| STT[Groq Whisper or Deepgram]
    WS -->|Optional synthesis| TTS[ElevenLabs]
    Engine <-->|Intent cache| Redis[(Redis)]
    Engine -->|Grounded replies| Groq[Groq]
    KB -->|Optional embeddings| Jina[Jina AI]
    KB -->|Documents and chunks| DB[(PostgreSQL)]
    Engine -->|Turns and analytics| DB
```

### How a turn is routed

```mermaid
flowchart TD
    A[Audio clip] --> B[Transcribe]
    B --> C[Create call record]
    T[Text transcript] --> C
    C --> D[Detect intent and confidence]
    D --> E{Decision engine}
    E -->|FAQ above 0.5| F[Look up a curated answer]
    E -->|Workflow above 0.5| W[Handle appointment command]
    E -->|Otherwise| R[Retrieval-augmented generation]
    R --> G[Reply using context or fallback]
    F --> S[Save reply and analytics]
    W --> S
    G --> S
    S --> O[Return reply to the caller]
```

The [decision engine](src/orchestrator/decision-engine.service.ts) distinguishes direct commands such as “Cancel my appointment” from questions about policy. For knowledge questions, the [retrieval service](src/knowledge/knowledge.service.ts) returns up to four matching chunks. When embeddings are available, it combines cosine similarity (80%) with keyword overlap (20%). Keyword search also works independently.

## Tech stack

| Layer | Technologies |
| --- | --- |
| Browser | React, TypeScript, Vite, MediaRecorder, Web Speech API |
| Application | Node.js, NestJS 11, Express, Socket.IO |
| Data | PostgreSQL 15, Prisma 7, Redis 7, ioredis |
| AI and speech | Groq, Deepgram, ElevenLabs, Jina AI, NVIDIA via the OpenAI SDK |
| Authentication | JSON Web Tokens, bcryptjs |
| Development and testing | Docker Compose, Jest, Supertest, ESLint, GitHub Actions |

## Local setup

Use Node.js 24, npm, Docker with Compose v2, and a browser with microphone access. The commands below assume Bash and a fresh local database.

### 1. Install dependencies

```bash
git clone https://github.com/ashmit65/ai-calling-backend.git
cd ai-calling-backend
npm ci --legacy-peer-deps
npm ci --prefix frontend
```

The backend lockfile needs legacy peer resolution with npm 11. Both installs use the committed lockfiles.

### 2. Configure the backend

Create a private `.env` in the repository root. The database URL below matches the development [Compose file](docker-compose.yml). Replace the placeholders before starting the server. Generate a JWT signing secret with `openssl rand -hex 32`.

```dotenv
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5433/aicalling
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
PORT=3000

JWT_SECRET=<random-signing-secret>
DEMO_CLIENT_ID=local-demo
DEMO_EMAIL=demo@example.com
DEMO_PASSWORD=<local-password>

GROQ_API_KEY=<groq-key>
NVIDIA_API_KEY=<nvidia-key>
STT_PROVIDER=groq
TTS_PROVIDER=browser
```

Both Groq and NVIDIA clients initialize at startup. Keep provider keys on the server and out of Git. Leave `API_KEY` unset for the default local browser workflow.

| Optional setting | Effect |
| --- | --- |
| `GROQ_MODEL`, `GROQ_STT_MODEL` | Override the chat and transcription models. |
| `STT_PROVIDER=deepgram` | Select Deepgram and supply `DEEPGRAM_API_KEY`. |
| `TTS_PROVIDER=elevenlabs` | Enable server-generated speech with `ELEVENLABS_API_KEY`. |
| `JINA_API_KEY` | Enable embeddings. Reindex existing documents after enabling this. |
| `VITE_API_URL` | Override the frontend’s default API origin of `http://localhost:3000`. Set this in the frontend environment. |

### 3. Initialize storage

```bash
docker compose up -d
docker compose exec -T postgres pg_isready -U postgres -d aicalling
docker compose exec -T redis redis-cli ping
```

Wait for PostgreSQL to accept connections and Redis to return `PONG`. Then generate the client, apply the schema to the local database, and create the demo account.

```bash
npx prisma generate
npx prisma db push
npm run db:seed
```

Prisma may download a verified engine from `binaries.prisma.sh`. The [seed script](prisma/seed.ts) updates the password and client assignment if the demo email already exists. Use a dedicated development account.

### 4. Start the application

Run each command in a separate terminal from the repository root.

```bash
# Terminal 1 · NestJS
npm run dev
```

```bash
# Terminal 2 · React
npm run dev --prefix frontend
```

Open [VoxAI](http://localhost:5173) and sign in with the demo credentials. Allow microphone access to test voice input. For a knowledge-based demo, use the [sample support document](knowledge/acme-support.txt) as the content of a new knowledge entry.

## HTTP API

The default base URL is `http://localhost:3000`. Send JSON unless a route specifies another format.

### Authentication and first request

`GET /health`, `GET /hello`, and `POST /auth/login` are public. All other routes below require `Authorization: Bearer <accessToken>`. If the server sets `API_KEY`, also send `x-api-key` on protected HTTP requests.

These examples use Bash, curl, and jq. Enter the email and password used during seeding.

```bash
BASE=http://localhost:3000
curl -fsS "$BASE/health" | jq '.services'

read -rp 'Demo email: ' EMAIL
read -rsp 'Demo password: ' PASSWORD
echo
LOGIN=$(jq -n --arg email "$EMAIL" --arg password "$PASSWORD" '{email:$email,password:$password}' |
  curl -fsS "$BASE/auth/login" -H 'Content-Type: application/json' -d @-)
unset PASSWORD
TOKEN=$(jq -er '.accessToken' <<< "$LOGIN")
CLIENT_ID=$(jq -er '.user.clientId' <<< "$LOGIN")
AUTH=(-H "Authorization: Bearer $TOKEN")
if [[ -n "${API_KEY:-}" ]]; then AUTH+=(-H "x-api-key: $API_KEY"); fi

curl -fsS "$BASE/auth/me" "${AUTH[@]}" | jq
curl -fsS "$BASE/calls" "${AUTH[@]}" -H 'Content-Type: application/json' \
  -d '{"phone":"+12025550123","transcript":"Cancel my appointment"}' |
  jq '{intent,branch,response}'
```

The example selects the `WORKFLOW` branch. Each HTTP submission starts a fresh conversation. Use Socket.IO to keep context across turns.

### Route reference

| Method | Path | Request or result |
| --- | --- | --- |
| GET | `/health` | Returns service health, uptime, latency, and memory usage. Returns HTTP 503 if either dependency is unhealthy. |
| GET | `/hello` | Basic application response. |
| POST | `/auth/login` | Send `email` and `password`. Returns `accessToken` and `user`. |
| GET | `/auth/me` | Returns the verified user identity. |
| POST | `/calls` | Send `phone` and `transcript`. Returns `call`, `intent`, `branch`, and `response`. |
| GET | `/calls` | Lists the current user’s call history within their client. |
| DELETE | `/calls` | Deletes that user’s history for the client and returns a count. |
| POST | `/intent` | Send `transcript` to get an intent and confidence score. |
| GET | `/analytics/summary` | Returns client-level metrics including `totalCalls`, `avgLatencyMs`, and `totalTokensUsed`. |
| POST | `/stt` | Upload multipart field `file` to transcribe an audio clip. |
| POST | `/tts` | Send `text` to receive binary audio. Requires server-side synthesis. |
| GET | `/ai?q=...` | Sends a URL-encoded prompt to the standalone NVIDIA model endpoint. |
| POST | `/clients` | Create a client with `name` and optional `supportPhone` and `supportEmail`. |

### Knowledge documents

Use the client ID from the login response. The controller checks it against the authenticated user’s client ID.

```bash
KB="$BASE/clients/$CLIENT_ID/knowledge"
jq -n --rawfile content knowledge/acme-support.txt \
  '{title:"Acme Support",content:$content}' |
  curl -fsS "$KB" "${AUTH[@]}" -H 'Content-Type: application/json' -d @-
```

| Method | Path | Operation |
| --- | --- | --- |
| POST | `/clients/:clientId/knowledge` | Ingest a document with `title` and `content`. |
| GET | `/clients/:clientId/knowledge` | List documents. |
| POST | `/clients/:clientId/knowledge/reindex` | Rebuild the client’s index. |
| DELETE | `/clients/:clientId/knowledge/:documentId` | Remove one document. |

## Socket.IO events

Connect to the API origin using `io(origin, { auth: { token: accessToken } })` from `socket.io-client`. Pass the raw JWT. Each `audio` event carries a complete recording.

| Direction | Event | Payload or behavior |
| --- | --- | --- |
| Client → server | `audio` | Binary WebM data or `{ audio, mimeType }` for an explicit format. |
| Client → server | `new-chat` | Starts a new conversation ID on the same connection. |
| Server → client | `tts-mode` | Selected speech provider on connection. |
| Server → client | `user-text` | Recognized transcript. |
| Server → client | `ai-text` | Reply text. In browser mode the client speaks this locally. |
| Server → client | `audio-echo` | Synthesized audio bytes in ElevenLabs mode. |
| Server → client | `audio-error` | Failure details with `stage` and `message`. |

## Validation

```bash
npm test -- --runInBand
npm run test:e2e -- --runInBand
npm run build
npm run build --prefix frontend
curl -fsS http://localhost:3000/health
```

The [end-to-end suite](test/app.e2e-spec.ts) substitutes test providers for external dependencies. Use the health check and authenticated call example to verify the running application against local services. Live speech and model requests can incur provider charges.

For deployment configuration, see [DEPLOY.md](DEPLOY.md).
