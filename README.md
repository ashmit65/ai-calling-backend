# VoxAI - Enterprise Real-Time AI Voice Assistant & Multi-Tenant Calling Platform

![CI/CD Pipeline](https://github.com/ashmit65/ai-calling-backend/actions/workflows/ci.yml/badge.svg)
![NestJS](https://img.shields.io/badge/NestJS-v11-E0234E?logo=nestjs)
![TypeScript](https://img.shields.io/badge/TypeScript-v5-3178C6?logo=typescript)
![React](https://img.shields.io/badge/React-v18-61DAFB?logo=react)
![Vite](https://img.shields.io/badge/Vite-v6-646CFF?logo=vite)
![Prisma](https://img.shields.io/badge/Prisma-PostgreSQL-2D3748?logo=prisma)
![Redis](https://img.shields.io/badge/Redis-Cache%20%26%20Queue-DC382D?logo=redis)
![Deepgram](https://img.shields.io/badge/Deepgram-Nova--2%20STT-13EF93?logo=deepgram)
![ElevenLabs](https://img.shields.io/badge/ElevenLabs-Flash%20v2.5%20TTS-000000?logo=elevenlabs)
![NVIDIA NIM](https://img.shields.io/badge/NVIDIA%20NIM-Llama%203.2-76B900?logo=nvidia)

**VoxAI** is an enterprise-grade, real-time AI voice calling platform engineered with NestJS, Socket.IO WebSockets, Deepgram, ElevenLabs, and NVIDIA NIM LLMs. The system ingests streaming voice over duplex WebSockets, transcribes speech in real time, routes caller intent through an intelligent decision engine (Redis cache, instant FAQ matching, workflow actions, or multi-tenant grounded RAG), and streams synthesized speech back to the caller in milliseconds.

---

## Architecture & Request Flow

```mermaid
sequenceDiagram
    autonumber
    actor Caller as Web Client / Caller Mic
    participant WS as Audio Gateway (WebSocket)
    participant Auth as Auth & Guards (JWT / API Key)
    participant STT as STT Provider (Groq Whisper or Deepgram)
    participant Orch as Conversation Orchestrator
    participant Dec as Decision Engine & Router
    participant Redis as Redis Cache (Intent / Session)
    participant KB as Multi-Tenant RAG (Prisma & Embeddings)
    participant LLM as Groq Chat Model
    participant TTS as Browser speechSynthesis or ElevenLabs
    participant DB as PostgreSQL (Call Logs & Analytics)

    Caller->>WS: Connect WebSocket (Handshake with JWT / API Key)
    WS->>Auth: Validate Credentials
    Auth-->>WS: Authorized

    Caller->>WS: Send audio bytes and MIME type (Event: 'audio')
    WS->>STT: Transcribe Audio Stream
    STT-->>WS: Return Transcribed Text
    WS->>Caller: Emit 'user-text' Event

    WS->>Orch: Process transcript with verified client ID
    Orch->>DB: Persist Call Session Record
    Orch->>Dec: Evaluate Intent & Handler Confidence

    opt Intent Cached in Redis
        Dec->>Redis: Check Pre-classified Intent
        Redis-->>Dec: Return Cached Intent
    end

    alt Intent == FAQ (High Confidence)
        Dec->>Orch: Route to FAQ Handler
        Orch-->>WS: Return Instant Static Answer
    else Intent == WORKFLOW (High Confidence)
        Dec->>Orch: Route to Workflow Handler
        Orch-->>WS: Return Structured Action (e.g., booking, escalation)
    else Fallback / Domain Query (RAG Handler)
        Dec->>KB: Semantic Search (Cosine Similarity on Chunks)
        alt Knowledge Chunks Found
            KB-->>Dec: Relevant Knowledge Context
            Dec->>LLM: Grounded generation with client context
            LLM-->>Dec: Return AI Grounded Response
        else No Knowledge Match
            Dec-->>Orch: Graceful Escalation ("Connect to customer care")
        end
        Dec-->>Orch: Return Generated Response
    end

    Orch->>DB: Record Analytics (Latency, Handler Branch, Tokens)
    Orch-->>WS: Final Response Text
    WS->>Caller: Emit 'ai-text' Event

    alt Browser TTS selected
        Caller->>TTS: Speak reply with speechSynthesis
    else ElevenLabs selected
        WS->>TTS: Synthesize reply audio
        TTS-->>WS: Return MP3 audio buffer
        WS->>Caller: Emit 'audio-echo'
        Caller->>Caller: Play audio response in browser
    end
```

---

## 🌟 Key Features

- **Duplex WebSocket Gateway**: Ultra-low latency bidirectional audio streaming and event handling powered by Socket.IO.
- **Deepgram Nova-2 STT**: High-accuracy speech-to-text with smart punctuation and domain-specific formatting.
- **Intelligent Decision Engine**: Dynamically routes requests across four execution paths:
  - **Instant FAQ Matcher**: Substring/fuzzy lookup for rapid answers with zero LLM overhead.
  - **Structured Workflow Handler**: Executes multi-step business logic (e.g., appointment scheduling, call transfers).
  - **Grounded Semantic RAG**: Vector similarity search using NVIDIA embeddings (`nv-embedqa-e5-v5`) over client knowledge bases, with automated keyword fallback.
  - **Dynamic LLM Fallback**: High-speed conversational AI powered by NVIDIA NIM (`meta/llama-3.2-11b-vision-instruct`).
- **ElevenLabs Flash v2.5 TTS**: Realistic voice generation with low time-to-first-byte (TTFB).
- **Multi-Tenant Client Architecture**: Dedicated workspaces, client-scoped knowledge documents, and role-based access control (`CLIENT_ADMIN`).
- **Authentication & Security**:
  - JWT Authentication for client logins and WebSocket handshakes.
  - API Key Guards (`x-api-key`) for service-to-service endpoints.
  - Rate limiting with `@nestjs/throttler` (60 req/min default).
- **Dual Frontend Interfaces**:
  1. **Built-in Vanilla JS Call Simulator** (`/public`): Live audio visualizer, interactive mic tester, latency metrics, and real-time logs served directly on `http://localhost:3000`.
  2. **Modern React 18 + Vite Portal** (`/frontend`): Full client dashboard with JWT authentication, document uploads for RAG ingestion, and live call testing.
- **Observability & Analytics**:
  - PostgreSQL transaction logging for every call session and turn.
  - Fine-grained analytics tracking: latency (ms), token consumption, and execution branch (`FAQ`, `WORKFLOW`, `RAG`, `LLM`).
  - Active `/health` endpoint checking PostgreSQL and Redis connectivity, memory, and uptime.
- **Production-Ready Containerization**: Multi-stage `Dockerfile` creating an optimized, non-root runner image.
- **Automated CI/CD**: GitHub Actions workflow covering linting, unit testing, E2E testing, and TypeScript compilation checks.

---

## 🛠️ Tech Stack

| Domain | Technology | Description |
| :--- | :--- | :--- |
| **Framework** | NestJS 11 + TypeScript 5 | Enterprise Node.js backend architecture |
| **WebSockets** | Socket.IO / `@nestjs/websockets` | Real-time duplex voice streaming |
| **Speech-to-Text** | Deepgram API (`nova-2`) | Real-time speech transcription |
| **Text-to-Speech** | ElevenLabs API (`eleven_flash_v2_5`) | Ultra-low latency voice synthesis |
| **LLM & Embeddings** | NVIDIA NIM API (`llama-3.2`, `nv-embedqa-e5-v5`) | Grounded conversational AI & semantic embeddings |
| **Database** | PostgreSQL + Prisma ORM (v7) | Multi-tenant relational storage & migrations |
| **Caching & Queuing**| Redis (`ioredis`) + BullMQ | Intent caching, fast lookups, background tasks |
| **Authentication** | JWT (`jsonwebtoken`) + bcryptjs | Secure multi-tenant authentication |
| **Frontends** | React 18 + Vite & Vanilla JS / HTML5 | Client management dashboard & audio calling simulators |
| **Testing** | Jest + Supertest | Unit and End-to-End integration test suites |
| **DevOps** | Docker, Docker Compose, GitHub Actions | Multi-stage container builds & automated CI/CD |

---

## 📂 Repository Structure

```text
ai-calling-backend/
├── .github/workflows/       # GitHub Actions CI/CD workflows
│   └── ci.yml
├── frontend/                # React 18 + Vite Multi-Tenant Dashboard
│   ├── src/
│   │   ├── main.tsx         # Auth provider, Router, Live Call & Knowledge Base pages
│   │   └── styles.css       # Clean dashboard styling
│   ├── index.html
│   ├── package.json
│   └── vite.config.ts
├── prisma/
│   ├── migrations/          # SQL migration files
│   ├── schema.prisma        # Database schema (Client, User, KnowledgeChunk, Call, etc.)
│   └── seed.ts              # Database seeder (Demo client & admin account)
├── public/                  # Embedded Vanilla JS Voice Simulator (Served at root)
│   ├── index.html           # Interactive calling dashboard & visualizer
│   ├── app.js               # Web Audio API mic capture & WebSocket client
│   └── style.css            # Dark-mode dashboard UI
├── src/
│   ├── agents/              # Voice agent configuration modules
│   ├── ai/                  # REST AI query endpoints
│   ├── analytics/           # Call analytics recording & summary endpoints
│   ├── audio/               # WebSocket audio gateway (`audio.gateway.ts`)
│   ├── auth/                # JWT authentication service, controller & guards
│   ├── calls/               # Call lifecycle orchestrator & REST endpoints
│   ├── common/              # Decorators, API key guards, shared filters
│   ├── faq/                 # Static FAQ dataset and matching engine
│   ├── health/              # System health check endpoint (`/health`)
│   ├── intent/              # Intent classification service with Redis caching
│   ├── knowledge/           # RAG document ingestion, chunking, and semantic search
│   ├── llm/                 # NVIDIA NIM LLM provider and grounded prompt builder
│   ├── media/
│   │   ├── stt/             # Speech-To-Text module & Deepgram provider
│   │   └── tts/             # Text-To-Speech module & ElevenLabs provider
│   ├── orchestrator/        # Decision engine, RAG/FAQ/Workflow handlers
│   ├── prisma/              # Prisma client service with pg-adapter
│   ├── redis/               # Redis connection provider & CacheService
│   ├── transcripts/         # Call transcript formatting
│   ├── workflows/           # Action execution engine for transactional workflows
│   ├── app.module.ts        # Root NestJS module
│   └── main.ts              # Server bootstrapper & global pipes/guards
├── docker-compose.yml       # Local PostgreSQL & Redis infrastructure
├── Dockerfile               # Multi-stage production container build
├── package.json
└── tsconfig.json
```

---

## 📡 API Reference

### 1. Authentication (`/auth`)
- **`POST /auth/login`**: Authenticate client user.
  - Body: `{ "email": "your-email", "password": "your-password" }`
  - Returns: `{ "accessToken": "jwt...", "user": { ... } }`
- **`GET /auth/me`**: Get authenticated user profile (Requires Bearer token).

### 2. Multi-Tenant Knowledge Base (`/clients`)
- **`POST /clients`**: Create a new business client.
  - Body: `{ "name": "Acme Corp", "supportPhone": "+1234567890", "supportEmail": "support@acme.com" }`
- **`GET /clients/:clientId/knowledge`**: List uploaded documents and chunk counts.
- **`POST /clients/:clientId/knowledge`**: Upload text, Markdown, or JSON FAQ content. Automatically parses, chunks, and creates vector embeddings.
  - Body: `{ "title": "Refund Policy", "content": "..." }`
- **`DELETE /clients/:clientId/knowledge/:documentId`**: Delete a knowledge document and its embeddings.
- **`POST /clients/:clientId/knowledge/reindex`**: Re-generate vector embeddings for all client chunks.

### 3. Real-Time Audio Streaming (WebSocket Gateway)
Connect to `ws://localhost:3000` via Socket.IO:
- **Authentication**: Pass `{ auth: { token: "<jwt_token>" } }`.
- **Client Emits**:
  - `audio`: Sends raw audio buffer (WebM / Ogg / WAV) captured from the user's microphone.
- **Server Emits**:
  - `user-text`: Emits real-time transcription from Deepgram STT.
  - `ai-text`: Emits the AI assistant's text response.
  - `audio-echo`: Emits the synthesized MP3 audio buffer from ElevenLabs for immediate browser playback.
  - `audio-error`: Emits pipeline diagnostic errors if STT, Orchestration, or TTS fails.

### 4. Media Processing (REST)
- **`POST /stt`**: Upload an audio file (`multipart/form-data`, field: `file`) to receive an instant transcription.
- **`POST /tts`**: Generate synthesized speech directly.
  - Body: `{ "text": "Hello, welcome to VoxAI support!" }`
  - Returns: `audio/mpeg` stream.

### 5. Calls & Analytics (REST)
- **`GET /calls`**: Retrieve recent call session logs.
- **`POST /calls`**: Create a manual call session entry.
  - Body: `{ "phone": "+1234567890", "transcript": "What are your business hours?" }`
- **`GET /analytics/summary`**: Retrieve aggregated performance metrics (call volume, average latency, total duration).
- **`GET /health`**: Health check monitoring PostgreSQL, Redis, memory usage, and uptime.
- **`POST /intent`**: Test transcript classification against the Intent Engine.
- **`GET /ai?q=...`**: Test direct LLM chat completions.

---

## ⚙️ Environment Variables

Create a `.env` file in the project root:

```env
# Application Port & Secrets
PORT=3000
JWT_SECRET="replace-with-a-long-random-secret"
JWT_EXPIRES_IN="24h"
API_KEY="optional-static-api-key-for-gateways"

# PostgreSQL Database Connection
DATABASE_URL="postgresql://postgres:postgres@localhost:5433/aicalling?schema=public"

# Redis Cache & Queue
REDIS_HOST="localhost"
REDIS_PORT=6379

# NVIDIA NIM LLM & Embeddings
NVIDIA_API_KEY="your-nvidia-nim-api-key"
EMBEDDING_MODEL="nvidia/nv-embedqa-e5-v5"

# Deepgram Speech-to-Text
STT_PROVIDER=deepgram
DEEPGRAM_API_KEY="your-deepgram-api-key"
DEEPGRAM_MODEL=nova-2
DEEPGRAM_LANGUAGE=en
DEEPGRAM_SMART_FORMAT=true

# ElevenLabs Text-to-Speech
TTS_PROVIDER=elevenlabs
ELEVENLABS_API_KEY="your-elevenlabs-api-key"
ELEVENLABS_MODEL="eleven_flash_v2_5"
ELEVENLABS_VOICE_ID="ErXwobaYiN019PkySvjV"
ELEVENLABS_OUTPUT_FORMAT="mp3_44100_128"

# Initial Demo Credentials (Used by prisma/seed.ts)
DEMO_CLIENT_ID="7a09fe71-5605-4136-8f38-8d89e4367b71"
```

---

## 💻 Quick Start & Local Setup

### 1. Prerequisites
- **Node.js**: `v20.x` or higher
- **Docker & Docker Compose**: For local PostgreSQL and Redis containers
- **API Keys**:
  - [NVIDIA NIM](https://build.nvidia.com/) (LLM & Embeddings)
  - [Deepgram](https://deepgram.com/) (Speech-to-Text)
  - [ElevenLabs](https://elevenlabs.io/) (Text-to-Speech)

### 2. Clone & Install Dependencies
```bash
git clone https://github.com/ashmit65/ai-calling-backend.git
cd ai-calling-backend

# Install backend dependencies
npm install

# Install frontend dependencies
cd frontend && npm install && cd ..
```

### 3. Spin Up Infrastructure
Start local PostgreSQL (port 5433) and Redis (port 6379) containers:
```bash
docker compose up -d
```

### 4. Database Schema & Seeding
```bash
# Generate Prisma Client & apply schema
npx prisma generate
npx prisma db push

# Seed demo client and admin credentials
npm run db:seed
```

### 5. Run the Application

#### Option A: Run Backend with Built-in Simulator
```bash
npm run dev
```
- **Backend API**: `http://localhost:3000`
- **Built-in Call Simulator**: Open `http://localhost:3000` directly in your browser!
- **Health Check**: `http://localhost:3000/health`

#### Option B: Run the React 18 + Vite Management Portal
In a second terminal window:
```bash
cd frontend
npm run dev
```
- Open `http://localhost:5173`
- Sign in with default demo credentials:
- Upload your knowledge base documents (`.txt`, `.md`, `.json`) and run test voice calls!

---

## 🧪 Testing & Quality Assurance

This repository follows a strict testing strategy ensuring reliability across the speech, decision, and database layers:

```bash
# Run unit tests
npm test

# Run tests in watch mode
npm run test:watch

# Generate code coverage report
npm run test:cov

# Run End-to-End (E2E) integration tests
npm run test:e2e

# Run ESLint code checks
npm run lint
```

---

## 🐳 Docker Deployment

The project includes a multi-stage `Dockerfile` creating a lightweight, non-root production container.

### Build the Image
```bash
docker build -t voxai-backend:latest .
```

### Run the Container
```bash
docker run -d \
  --name voxai-app \
  -p 3000:3000 \
  --env-file .env \
  voxai-backend:latest
```

---

## 🔄 Automated CI/CD Pipeline

The `.github/workflows/ci.yml` pipeline automatically validates every pull request and push to `main`:

1. **Environment Setup**: Prepares Node.js 20 with cached dependencies.
2. **Dependency Audit**: Validates dependency resolution and installs packages.
3. **Prisma Generation**: Generates TypeScript database client types.
4. **Code Quality**: Enforces code style with ESLint and Prettier.
5. **Unit Tests**: Runs the full Jest test suite across all services and gateways.
6. **E2E Integration Tests**: Verifies end-to-end endpoints with Supertest.
7. **Production Compilation**: Confirms clean `nest build` TypeScript compilation.

---

## 🛠️ Troubleshooting

### `Audio pipeline failed during transcription: Unsupported audio format.`

**Symptom:**
When streaming microphone audio over WebSockets, the backend logs:
```text
ERROR [AudioGateway] Audio pipeline failed during transcription: Unsupported audio format.
BadRequestException: Unsupported audio format.
    at SttService.transcribe (src/media/stt/stt.service.ts:20:13)
```

**Root Cause:**
`SttService.transcribe` (`src/media/stt/stt.service.ts`) validates `mimeType` using an exact `Set` lookup against `SUPPORTED_AUDIO_TYPES` (`'audio/webm'`, `'audio/ogg'`, `'audio/wav'`, etc.):
```ts
if (!mimeType || !SUPPORTED_AUDIO_TYPES.has(mimeType.toLowerCase())) {
  throw new BadRequestException('Unsupported audio format.');
}
```
This fails in two cases:
1. **Browser `MediaRecorder` codec suffixes:** In `public/app.js`, the simulator emits `{ audio: buffer, mimeType: blob.type || recorder.mimeType || 'audio/webm' }`. Chromium/Edge/Firefox commonly report `recorder.mimeType` with a codec parameter (e.g., `audio/webm;codecs=opus` or `audio/ogg;codecs=opus`), which does not match the base strings in `SUPPORTED_AUDIO_TYPES`.
2. **Missing `mimeType`:** If a client emits a raw binary buffer without `{ audio, mimeType }`, `payload?.mimeType` in `AudioGateway.handleAudio` (`src/audio/audio.gateway.ts`) is `undefined`, which also triggers `!mimeType`.

**Fix:**
Normalize `mimeType` in `SttService.transcribe` by stripping codec parameters before checking `SUPPORTED_AUDIO_TYPES`:
```ts
const normalizedMime = mimeType?.split(';')[0].trim().toLowerCase();
if (!normalizedMime || !SUPPORTED_AUDIO_TYPES.has(normalizedMime)) {
  throw new BadRequestException('Unsupported audio format.');
}
```
*(And ensure WebSocket clients always send `{ audio, mimeType }`, or default `payload?.mimeType` in `AudioGateway.handleAudio` when receiving raw browser audio.)*

---

## 📄 License

This project is licensed under the [UNLICENSED](LICENSE) license for portfolio and educational use.
