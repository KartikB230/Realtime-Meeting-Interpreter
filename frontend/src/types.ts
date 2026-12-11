export type Language = "hi" | "en";
export type Voice = "en-IN" | "en-US" | "en-GB" | "hi-IN";
export type EnglishVoice = "en-IN" | "en-US" | "en-GB" | "hi-IN";

export type CaptionChoice =
  | "english"
  | "hindi_devanagari"
  | "hinglish"
  | "original"
  | "bilingual_en_hi"
  | "bilingual_en_hinglish";

export interface ParticipantPreferences {
  source_language: Language;
  target_language: Language;
  caption_choice: CaptionChoice;
  captions_enabled: boolean;
  audio_enabled: boolean;
  voice: Voice;
  tts_engine?: "browser" | "server";
  echo_prevention?: boolean;
  font_size?: "sm" | "base" | "lg";
}

export interface Participant {
  id: string;
  display_name: string;
  is_host: boolean;
  joined_at: number;
  preferences: ParticipantPreferences;
  connected: boolean;
}

export interface CaptionEntry {
  id: string;
  fromParticipantId: string;
  speakerName: string;
  isSelf?: boolean;
  text: string;
  secondaryText?: string;
  secondaryTtsText?: string;
  secondaryTtsVoice?: string;
  captionChoice?: string;
  ttsText?: string;
  ttsVoice?: string;
  latencyMs?: Record<string, number>;
  timestamp: number;
}

export interface InterimSpeaker {
  speakerId: string;
  speakerName: string;
  text: string;
}

export interface CreateMeetingResponse {
  meeting_id: string;
  host_participant_id: string;
  join_url: string;
  lan_ip: string;
}

export interface JoinMeetingResponse {
  meeting_id: string;
  participant_id: string;
  participants: Participant[];
}
