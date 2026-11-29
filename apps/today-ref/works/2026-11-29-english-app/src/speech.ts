// 기기의 음성 읽기로 영어 문장을 읽는다. 실제 앱은 Android TextToSpeech를 쓴다.
// 영어 음성이 없는 브라우저에서는 소리 단추를 끈다.

export function canSpeak(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function speak(text: string, onEnd?: () => void): () => void {
  if (!canSpeak()) {
    onEnd?.();
    return () => {};
  }
  const utterance = new SpeechSynthesisUtterance(text.replace(/\[\[|\]\]/g, ""));
  utterance.lang = "en-US";
  utterance.rate = 0.9;
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
  return () => window.speechSynthesis.cancel();
}
