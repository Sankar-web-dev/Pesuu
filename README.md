# SpeakMate — AI-Powered Real-Time English Communication Practice

SpeakMate is a full-stack mobile application (Expo + React Native + TypeScript) and Python media/AI backend (FastAPI + `aiortc` + Faster Whisper + OpenRouter) that connects two learners for real-time 10-minute internet voice conversations and generates personalised post-call English communication feedback.

---

## 1. Architecture Overview

```text
+---------------------------+        HTTPS / WSS         +----------------------------------+
|   Mobile App (Expo RN)    | <========================> |     FastAPI Backend (Uvicorn)    |
|  - Expo Router (29 screens)|                           |  - REST APIs + Swagger (/docs)   |
|  - Zustand + TanStack Query|                           |  - WebSocket Signaling (/ws)     |
|  - Expo SecureStore (JWT)  |                           |  - APScheduler (reminders/no-show|
|  - Expo SQLite (Offline)   |                           |    & recording cleanup)          |
|  - React Native WebRTC     |                           +--------+---------------+---------+
+-------------+-------------+                                     |               |
              |                                                   |               |
              |   WebRTC Audio (SRTP/ICE/STUN/TURN)               v               v
              +----------------------------------------> +----------------+  +--------------+
                                                         | aiortc Media   |  | SQLite (WAL) |
                                                         | Relay Server   |  | + Alembic    |
                                                         | (A <-> B)      |  +------+-------+
                                                         +-------+--------+         |
                                                                 |                  |
                                                  Separate WAVs  |                  |
                                                  participant_a  |                  v
                                                  participant_b  |         +------------------+
                                                                 +-------> | Analysis Worker  |
                                                                           | - Faster Whisper |
                                                                           | - WebRTC VAD     |
                                                                           | - Librosa        |
                                                                           | - LanguageTool   |
                                                                           | - NLTK           |
                                                                           | - OpenRouter API |
                                                                           +------------------+
```

### Key Architectural Guarantees
- **Zero Paid Calling / DB SaaS**: Uses SQLite (backend + mobile), `aiortc`, `react-native-webrtc`, and self-hosted Coturn. No Supabase, Firebase, MongoDB, PostgreSQL, Agora, or Twilio.
- **Two-Connection Media Relay**: User A and User B each establish an audio-only WebRTC peer connection to the Python `aiortc` server (`MediaRelay`). Each participant's incoming mic audio is forwarded to the partner AND recorded to an isolated `16 kHz` mono WAV file (`recordings/<session_id>/participant_a.wav` and `participant_b.wav`).
- **Privacy & Consent First**: Both participants must explicitly grant recording consent before WebRTC media starts. Redacted transcripts (emails, phone numbers, URLs stripped) and locally computed metrics are sent to OpenRouter (`openrouter/free` by default). Temporary WAV files are deleted automatically after analysis (max 24h retention).
- **Offline Support**: Feedback reports, transcripts, practice history, achievements, cached profile, and appearance preferences work offline via Expo SQLite.

---

## 2. Monorepo Structure

```text
speakmate/
├── mobile/                  # Expo SDK 58 + React Native + TypeScript app
│   ├── app/                 # 29 Expo Router screens (auth, tabs, call, feedback, progress, profile)
│   ├── components/ui/       # Reusable design-system primitives & SVG charts
│   ├── constants/           # Colors, typography, topics, local prompts, tips, achievements
│   ├── database/            # Expo SQLite migrations & offline cache repository
│   ├── hooks/               # Theme & network connectivity hooks
│   ├── schemas/             # Zod validation schemas
│   ├── services/            # REST API client, WebSocket client, WebRTC service, SecureStore, Notifications
│   ├── stores/              # Zustand auth, theme, and active call stores
│   ├── types/               # TypeScript API models
│   └── utils/               # Date, countdown, and timer formatters
├── backend/                 # Python 3.11 + FastAPI backend
│   ├── app/
│   │   ├── api/             # REST endpoints (/api/auth, /users, /conversations, /sessions, /feedback, /progress, /notifications, /reports)
│   │   ├── ai/              # Faster Whisper transcription, Librosa/VAD/LanguageTool/NLTK engine, OpenRouter client
│   │   ├── audio/           # SeparateWavRecorder (isolated per-user 16kHz PCM WAV recording)
│   │   ├── core/            # Settings, SQLite WAL engine, Argon2/JWT/TURN security, rate limiter
│   │   ├── models/          # 14 SQLAlchemy ORM entities with UUIDs, FKs, unique constraints, indexes
│   │   ├── repositories/    # Serialization and blocked-user query helpers
│   │   ├── schemas/         # Strict Pydantic request/response & AI JSON validation schemas
│   │   ├── services/        # Auth, atomic conversation accept/lifecycle, session consent, progress, push notifications
│   │   ├── webrtc/          # aiortc SessionRoom, PartnerAudioProxyTrack, MediaRelay, authoritative 10-min timer
│   │   ├── websocket/       # Authenticated WebSocket manager & signaling routes
│   │   └── workers/         # Persistent SQLite analysis job worker, startup recovery, APScheduler reminders & cleanup
│   ├── migrations/          # Alembic configuration & initial schema migration
│   ├── tests/               # Pytest unit & integration test suite
│   ├── Dockerfile
│   └── requirements.txt
├── infrastructure/coturn/   # Coturn TURN/STUN config (ephemeral HMAC credentials)
├── docker-compose.yml
├── .env.example
├── IMPLEMENTATION_CHECKLIST.md
└── README.md
```

---

## 3. Environment Variables

Copy `.env.example` to `.env` (and `backend/.env`, `mobile/.env` when running locally outside Docker).

| Variable | Default / Purpose |
|---|---|
| `DATABASE_URL` | `sqlite:///./data/speakmate.db` |
| `JWT_SECRET` | Long random secret (`python -c "import secrets; print(secrets.token_urlsafe(48))"`) |
| `OPENROUTER_API_KEY` | Backend-only OpenRouter key (NEVER put in `mobile/.env`) |
| `OPENROUTER_MODEL` | `openrouter/free` |
| `OPENROUTER_BASE_URL` | `https://openrouter.ai/api/v1` |
| `WHISPER_MODEL` | `base` (`tiny` or `base` recommended for CPU) |
| `WHISPER_DEVICE` | `cpu` |
| `WHISPER_COMPUTE_TYPE` | `int8` |
| `MAX_CALL_DURATION_SECONDS` | `600` (10 minutes) |
| `CALL_JOIN_GRACE_SECONDS` | `300` (5 minutes before NO_SHOW) |
| `STUN_SERVER_URL` | `stun:stun.l.google.com:19302` |
| `TURN_SERVER_URL` | Public TURN URI (e.g., `turn:<public-ip>:3478`) |
| `TURN_SHARED_SECRET` | Shared secret matching Coturn `--static-auth-secret` |
| `ADMIN_API_KEY` | Protects `GET /api/admin/reports` & `PATCH /api/admin/reports/{id}` |
| `EXPO_PUBLIC_API_URL` | Backend HTTP URL reachable from mobile device (e.g., `http://192.168.1.10:8000`) |
| `EXPO_PUBLIC_WS_URL` | Backend WebSocket URL (e.g., `ws://192.168.1.10:8000`) |

---

## 4. Local Setup (Windows / Linux / macOS without Docker)

### Backend Setup
1. **Prerequisites**: Python 3.11+, Java 17+ (for LanguageTool grammar analysis), FFmpeg (optional if using PyAV wheels; recommended on `PATH` for audio tooling).
2. **Create virtual environment & install dependencies**:
   ```powershell
   cd backend
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   ```
3. **Download NLTK data**:
   ```powershell
   python -c "import nltk; nltk.download('punkt'); nltk.download('punkt_tab'); nltk.download('stopwords')"
   ```
4. **Download Faster Whisper model (first run auto-downloads, or pre-cache)**:
   ```powershell
   python -c "from faster_whisper import WhisperModel; WhisperModel('base', device='cpu', compute_type='int8')"
   ```
5. **Run Alembic database migrations**:
   ```powershell
   alembic upgrade head
   ```
6. **Start the backend API + inline analysis worker**:
   ```powershell
   uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
   ```
   Swagger/OpenAPI docs are available at `http://localhost:8000/docs`.
   - *(Optional)* To run the analysis worker in a separate process, set `SPEAKMATE_EXTERNAL_WORKER=1` when starting Uvicorn and run `python -m app.workers.runner` in a second terminal.
   - *(Optional dev seed)* Run `python -m app.utils.seed_dev` to create two sample test accounts (`aarav@example.com` and `maya@example.com`, password `SpeakMate123!`).

### Mobile App Setup (Expo Development Build)
> **Important**: `react-native-webrtc` requires native modules and **will not work in Expo Go**. Use an Expo development build (`expo run:android` or EAS Build).

1. **Install dependencies**:
   ```powershell
   cd mobile
   npm install --legacy-peer-deps
   ```
2. **Configure `mobile/.env`**:
   ```env
   EXPO_PUBLIC_API_URL=http://<YOUR_LAN_IP>:8000
   EXPO_PUBLIC_WS_URL=ws://<YOUR_LAN_IP>:8000
   ```
3. **Build & run Android Development Client on a connected device/emulator**:
   ```powershell
   npx expo prebuild --platform android
   npx expo run:android
   ```
4. **Generate an installable Android APK** (release or preview via EAS / Gradle):
   ```powershell
   cd mobile\android
   .\gradlew assembleRelease
   ```
   Or using EAS Build: `eas build -p android --profile preview`.

---

## 5. Docker Compose & Coturn Networking

Start backend, dedicated analysis worker, persistent SQLite/recording volumes, and Coturn TURN server:
```bash
cp .env.example .env
# Edit .env with strong JWT_SECRET, TURN_SHARED_SECRET, and OPENROUTER_API_KEY
docker compose up --build -d
```

### Important Networking Note for WebRTC Over Different Networks
- An HTTP/HTTPS tunnel (such as ngrok or Cloudflare Tunnel) forwards TCP HTTP/WebSocket traffic **only** and does **not** forward WebRTC UDP media packets.
- For calling between two phones on separate networks (e.g., 4G mobile data + home Wi-Fi):
  1. Host the backend and **Coturn** on a VPS/server with a public IPv4 address.
  2. Open TCP/UDP port `3478` (STUN/TURN) and UDP relay ports `49152-49252` (configured in `infrastructure/coturn/turnserver.conf`), plus UDP media ports used by `aiortc`.
  3. Set `TURN_SERVER_URL=turn:<PUBLIC_IP>:3478` and matching `TURN_SHARED_SECRET`. The backend issues short-lived HMAC credentials via `GET /api/sessions/{id}/ice-config` so permanent TURN secrets never reach mobile clients.

---

## 6. Push Notifications Configuration (Android)
- Local reminders (15-min & 5-min before session, daily practice reminder) work out of the box via `expo-notifications`.
- For remote background push notifications on Android when the app is closed:
  1. Configure an Expo project ID in `mobile/app.json` (`extra.eas.projectId`) and add `google-services.json` from Firebase Cloud Messaging (used solely as the OS push transport token via Expo Push Service, without Firebase Auth/DB).
  2. Optionally set `EXPO_ACCESS_TOKEN` in backend `.env`.

---

## 7. Authorised Moderator Report Review
Administrators can list and update submitted user safety reports using the `X-Admin-Key` header matching `ADMIN_API_KEY`:
- `GET /api/admin/reports`
- `PATCH /api/admin/reports/{report_id}` (`{"status": "REVIEWING" | "RESOLVED" | "DISMISSED"}`)

---

## 8. Known Limitations (Single-Server SQLite Architecture)
- Designed for development and small-scale deployments on a single host.
- SQLite with WAL mode handles moderate concurrent reads and short write transactions cleanly, but horizontal multi-node scaling would later require migrating `DATABASE_URL` to a multi-writer RDBMS and shared object storage for temporary recordings.
- CPU-based Faster Whisper transcription (`base` / `int8`) is bounded by `MAX_CONCURRENT_ANALYSIS_JOBS=2` so live `aiortc` audio relay stays responsive.

---

## 9. Testing

### Automated Backend Unit & Integration Tests
Run from `backend/`:
```powershell
.\.venv\Scripts\python.exe -m pytest -v
```
Automated tests verify:
- Registration, login, invalid credentials, Argon2 hashing, JWT refresh rotation, logout revocation, profile updates, data export, and account deletion.
- Conversation scheduling (UTC storage, past-time rejection, overlap prevention), self-accept prevention, concurrent atomic accept race condition, editing, cancellation, blocking, and reporting.
- Waiting room join, consent & consent withdrawal, ephemeral TURN credential generation, WebSocket JWT auth & ping/resync, grace-period no-show transition, and isolated `SeparateWavRecorder` PCM WAV output.
- Faster Whisper error handling (no transcript fabrication), context-aware filler detection, insufficient-audio guard, PII redaction, OpenRouter missing-key/schema checks, persistent job recovery on restart, temporary recording cleanup, report ownership isolation, progress metrics, and achievement unlocking.

### Physical Mobile Device Testing Checklist
The following require two physical Android devices (with `expo run:android` dev client):
- [ ] Microphone permission prompt & recording consent flow on both devices.
- [ ] Two-way real-time voice call over LAN Wi-Fi and across separate networks (Wi-Fi + 4G via Coturn TURN).
- [ ] Mute/unmute and speaker/earpiece audio toggle via `InCallManager`.
- [ ] Authoritative 10-minute countdown timer sync, 1-minute & 10-second warnings, and auto-termination.
- [ ] Temporary network disconnect/reconnect without resetting the backend call timer.
- [ ] Background/screen-locked call continuity on Android.
- [ ] Offline viewing of previously synced AI feedback reports, transcripts, and achievements in Airplane Mode.
- [ ] Push notification delivery and deep linking when tapping a notification.
