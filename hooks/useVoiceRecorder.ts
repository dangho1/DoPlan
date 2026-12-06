import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { useCallback, useState } from "react";

export type VoiceRecording = { uri: string; durationMs: number };
export type VoiceRecorderStart = "started" | "denied" | "failed";

/**
 * Record a voice message (DOP-150). `start` asks for the microphone on first
 * use; `stop` resolves with the m4a file and how long it ran, `cancel` throws
 * the recording away.
 */
export function useVoiceRecorder() {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 200);
  const [busy, setBusy] = useState(false);

  const start = useCallback(async (): Promise<VoiceRecorderStart> => {
    setBusy(true);
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) return "denied";
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      return "started";
    } catch {
      return "failed";
    } finally {
      setBusy(false);
    }
  }, [recorder]);

  const resetAudioMode = () =>
    setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(
      () => {},
    );

  const stop = useCallback(async (): Promise<VoiceRecording | null> => {
    try {
      const durationMs = recorder.currentTime
        ? Math.round(recorder.currentTime * 1000)
        : state.durationMillis;
      await recorder.stop();
      const uri = recorder.uri;
      return uri ? { uri, durationMs } : null;
    } catch {
      return null;
    } finally {
      resetAudioMode();
    }
  }, [recorder, state.durationMillis]);

  const cancel = useCallback(async () => {
    try {
      await recorder.stop();
    } catch {
      // Nothing was recording.
    }
    resetAudioMode();
  }, [recorder]);

  return {
    start,
    stop,
    cancel,
    isRecording: state.isRecording,
    durationMs: state.durationMillis,
    busy,
  };
}
