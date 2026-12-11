# Architecture Notes

## Data flow for one utterance (current mock pipeline)

1. Browser captures mic audio (`useMicrophone`) and, in parallel, runs the
   browser's `SpeechRecognition` (`useSpeechToCaptions`) to get real
   recognized text.
2. On a final speech result, the client sends
   `{ type: "caption_input", text, source_language }` over the meeting
   WebSocket.
3. `app/websocket/signaling.py` looks up every other participant's current
   preferences and calls `TranslationPipeline.process_typed_caption(...)`.
4. The pipeline (`app/translation/pipeline.py`) translates the text **once
   per distinct target language** actually requested in the meeting (Section
   6 of the plan — avoid re-translating the same source utterance per
   participant), then runs mock TTS **once per participant** since voice
   choice is per-person.
5. Each participant receives a `caption_output` message with their own
   translated text, a per-stage latency breakdown, and (if audio is enabled)
   a short base64-encoded WAV tone standing in for real translated speech.
6. The frontend appends the caption to the feed and plays the audio via a
   plain `Audio` element.

## Swapping in real models

- **VAD**: `app/translation/providers/mock_provider.py::EnergyVAD` currently
  does simple RMS thresholding. Replace with Silero VAD by implementing the
  same `VoiceActivityDetector` interface (see `app/translation/base.py`) and
  wiring it into `TranslationPipeline.__init__`.
- **ASR / Translation**: replace `MockSpeechRecognizer` / `MockTranslator`
  with an implementation backed by SeamlessM4T/SeamlessStreaming or a managed
  streaming speech-translation API. The interface expects raw PCM16 chunks
  in and a `TranscriptResult`/`TranslationResult` out — no other code needs
  to change.
- **TTS**: replace `MockSpeechSynthesizer` with a real multi-voice TTS
  provider that supports en-IN/en-US/en-GB (and eventually Hindi) voices.

## WebRTC signaling shape

All real-time messages travel over one WebSocket per participant
(`/ws/{meeting_id}/{participant_id}`):

| type                 | direction         | purpose                                |
|----------------------|-------------------|-----------------------------------------|
| `webrtc_offer`       | peer -> peer (via server relay) | SDP offer |
| `webrtc_answer`      | peer -> peer (via server relay) | SDP answer |
| `webrtc_ice`         | peer -> peer (via server relay) | ICE candidate |
| `update_preferences` | client -> server  | change source/target language, voice, captions/audio toggles |
| `preferences_updated`| server -> all     | broadcast a participant's new preferences |
| `caption_input`      | client -> server  | recognized text for the pipeline to translate |
| `caption_output`     | server -> client  | translated caption + optional mock audio for this listener |
| `caption_echo`       | server -> speaker | echoes back what was recognized, for the speaker's own UI |
| `participant_joined` / `participant_left` | server -> all | presence updates |

## Known simplifications (intentional, for a first prototype)

- In-memory session state only — restarting the backend clears all meetings
  (Section 11 recommends this for the prototype stage; Redis/Postgres come
  with Milestone M9+).
- Full-mesh WebRTC — fine for 2–5 participants, not for large meetings.
- Translation is triggered by *typed/recognized text*, not by streaming raw
  audio to the backend — this was a deliberate simplification to get a
  genuinely working end-to-end demo without a self-hosted ASR model.
