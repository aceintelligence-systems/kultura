"use client";

import { useRef, useState } from "react";
import { transcribeAudioApi } from "@/lib/api";

export function useVoiceRecorder(onTranscript: (text: string) => void) {
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  function showVoiceError(msg: string) {
    setVoiceError(msg);
    setTimeout(() => setVoiceError((prev) => (prev === msg ? null : prev)), 4500);
  }

  const toggleVoiceRecording = async () => {
    setVoiceError(null);
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      showVoiceError("Microphone recording is not supported in this browser context.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        if (blob.size === 0) {
          showVoiceError("No audio captured. Please try speaking again.");
          return;
        }
        setTranscribing(true);
        try {
          const data = await transcribeAudioApi(blob, "voice.webm");
          if (data.text) {
            onTranscript(data.text);
          } else {
            showVoiceError("No speech detected in recording.");
          }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : "Whisper STT service unavailable";
          showVoiceError(msg);
        } finally {
          setTranscribing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch (err: unknown) {
      setRecording(false);
      const msg =
        err instanceof Error && err.name === "NotAllowedError"
          ? "Microphone access denied. Allow mic permission in browser settings."
          : "Could not access microphone.";
      showVoiceError(msg);
    }
  };

  return { recording, transcribing, voiceError, toggleVoiceRecording };
}
