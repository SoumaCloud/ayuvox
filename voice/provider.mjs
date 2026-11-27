// Server only. Caller must establish patient identity, consent and rate limits.
export function realtimeConfigured(env = process.env) {
  return Boolean(env.OPENAI_API_KEY?.trim());
}

export async function createTranscriptionSession(language, env = process.env) {
  if (!['en', 'hi', 'bn'].includes(language)) throw new Error('Choose English, Hindi or Bengali.');
  if (!realtimeConfigured(env)) throw new Error('Realtime transcription has not been configured.');

  const response = await fetch('https://api.openai.com/v1/realtime/client_secrets', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + env.OPENAI_API_KEY, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(12_000),
    body: JSON.stringify({
      expires_after: { anchor: 'created_at', seconds: 30 },
      session: {
        type: 'transcription',
        audio: { input: {
          transcription: { model: 'gpt-live-transcribe', languages: [language] },
          turn_detection: null
        } }
      }
    })
  });
  if (!response.ok) throw new Error('Realtime transcription is unavailable. Use browser dictation or type your answer.');
  const token = await response.json();
  if (typeof token.value !== 'string' || !token.value || !Number.isFinite(token.expires_at)) {
    throw new Error('The voice provider returned an incomplete session.');
  }
  return { value: token.value, expires_at: token.expires_at };
}
