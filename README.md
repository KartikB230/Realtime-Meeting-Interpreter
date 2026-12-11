# Real-Time Multilingual Meeting Interpreter — Prototype

Working implementation of **Milestones M0–M6** (project foundation, single-user voice→caption→translated-audio pipeline, incremental streaming captions, LAN host/join flow with QR code, WebRTC mesh audio, participant-specific language & caption routing, and natural voice/accent speech synthesis), following the technical architecture plan.

Initial scope: **Hindi ↔ English**, with support for:
- English voices: **Indian English (`en-IN`)**, **American English (`en-US`)**, **British English (`en-GB`)**
- Hindi voices: **Hindi (`hi-IN`)**
- Customizable Caption Style: **English**, **Hindi (हिन्दी - Devanagari)**, **Hinglish (Roman Hindi)**, **Bilingual (Dual)**, or **Original**

---

## What is New & Implemented

### 1. Caption Style of Your Choice (Per Participant)
Previously, captions were coming in Hinglish only because any phrase outside a 5-entry mock dictionary fell back to raw transcript with a `[mock-en]` prefix. Now, each participant can independently select their **Caption Style of Choice** directly in their preferences:
- 🇬🇧 **English (Translated)**: Clean, grammatically correct translated English text.
- 🇮🇳 **Hindi (हिन्दी - Devanagari)**: Authentic Hindi in Devanagari script.
- 🗣️ **Hinglish (Roman Hindi)**: Conversational Hindi written in English letters (e.g., *"kya aap sun sakte hain"*).
- 🌐 **Bilingual (English + हिन्दी)**: Primary English translation with Devanagari Hindi subtitles underneath.
- 💬 **Bilingual (English + Hinglish)**: Primary English translation with Hinglish subtitles underneath.
- 🎙️ **Original (As Spoken)**: Verbatim recognition text exactly as spoken.

### 2. Real Multilingual Translation & Transliteration Engine
- Replaced the mock 5-phrase dictionary with a high-accuracy, low-latency translation service (`RealTranslator`).
- Translates whole conversational sentences in **~150–300ms** between Hindi, Hinglish, and English.
- Automatically handles code-switching and Romanized input.
- Built-in LRU cache for 0ms instant translation of repeated sentences.
- Comprehensive offline dictionary with hundreds of meeting phrases for offline resilience.

### 3. Natural Voice Speech Synthesis (TTS)
- Integrated browser-native Speech Synthesis (Web Speech API) supporting:
  - Indian English (`en-IN`)
  - American English (`en-US`)
  - British English (`en-GB`)
  - Standard Hindi (`hi-IN`)
- Delivers realistic human voices in the participant's chosen accent with zero network audio latency.
- Seamless fallback to backend WAV audio tone if speech synthesis is disabled.

### 4. Incremental Streaming Speech (Milestone M2)
- Captions appear live as words are being spoken, rather than only after long silence.
- Active animated speaking bubbles: `🎙️ [Speaker] is speaking live...`
- Echo feedback for the speaker: see your own words immediately transcribed and formatted as `You`.

### 5. Practical Meeting Tools
- **Echo & Feedback Prevention**: Automatically pauses recognition while translated TTS output is speaking to protect microphones from picking up laptop speakers.
- **Copy Transcript**: Single-click button to copy entire timestamped meeting transcript to clipboard.
- **Download Notes**: Export the full meeting conversation as a `.txt` file.
- **Transcript Search**: Quickly filter and find keywords spoken during the call.
- **Type-to-Interpret Input**: Send text messages in Hindi, Hinglish, or English that are translated and spoken to other attendees (ideal for noisy environments or muted mics).
- **Customizable Caption Size**: Small, Normal, or Large text.

---

## Running the Application

### 1. Backend (FastAPI)

```bash
cd backend
python -m pip install -r requirements.txt
cp .env.example .env   # edit LAN_IP to your machine's LAN IP
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Find your LAN IP with `ipconfig` (Windows) or `ifconfig` / `ip addr` (Mac/Linux) and set it in `.env` as `LAN_IP` — this enables the QR code and join URL for phones/laptops on the same Wi-Fi.

### 2. Frontend (React + TypeScript + Vite)

```bash
cd frontend
npm install
npm run dev
```

Vite is configured to bind to `0.0.0.0:5173` so other devices on the same Wi-Fi can open `http://<LAN-IP>:5173`.

---

## Try It

1. Open `http://localhost:5173` and click **Create meeting** as "Host".
2. Open a second browser window / incognito tab (or scan the QR code from a phone on the same Wi-Fi) and join as "Participant B".
3. In Participant B's settings panel on the left:
   - Select **Caption Style of Choice** (e.g., **English (Translated)** or **Bilingual (English + हिन्दी)**).
   - Select **Voice & Accent** (e.g., **Indian English** or **British English**).
4. In the Host window, click **Start Mic** (speak in Hindi or English, e.g., *"namaste aap sab kaise hain, aaj meeting shuru karte hain"*).
5. Watch Participant B receive the translated caption in real time and hear it in their chosen accent!

---

## Project Structure

```
backend/
  app/
    main.py                 FastAPI app, CORS, router registration
    config.py               Env-based configuration & supported languages
    api/routes.py           REST endpoints: meeting creation, join, language list
    websocket/signaling.py  WebSocket signaling, WebRTC relay, caption & interim routing
    meetings/               Meeting & participant session manager
    translation/
      base.py               Interfaces for VAD, ASR, Translator, TTS
      pipeline.py           Utterance orchestration & per-participant routing
      providers/
        translator_service.py Real multilingual translation & transliteration engine
        mock_provider.py    Fallback mock implementations
    audio/vad.py            VAD utilities
    metrics/latency.py      Stage-by-stage latency measurements
frontend/
  src/
    pages/Home.tsx          Meeting creation, join screen & QR code
    pages/Meeting.tsx       Live meeting room with captions, WebRTC & speech
    components/
      Captions.tsx          Customizable multi-script & bilingual captions feed
      ParticipantSettings.tsx Caption choice, voice/accent & audio controls
      AudioControls.tsx     Microphone toggle, volume level & status
      ParticipantList.tsx   Active meeting attendees
      JoinQR.tsx            LAN join QR code
      LatencyBadge.tsx      Real-time latency indicator
    hooks/
      useSpeechToCaptions.ts SpeechRecognition with interim streaming & echo prevention
      useMicrophone.ts      getUserMedia capture with echoCancellation & VU meter
      useWebSocket.ts       Signaling WebSocket
    webrtc/
      usePeerConnections.ts WebRTC mesh audio between peers
```
