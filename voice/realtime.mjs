// One transcription-only WebRTC connection per reviewed answer. No audio output
// or instruction-generation channel is attached to this peer.
export function realtimeTurn(op, language, {onReady, onInterim}) {
  return new Promise((resolve,reject) => {
    if (!globalThis.isSecureContext || !navigator.mediaDevices?.getUserMedia || !globalThis.RTCPeerConnection) {
      reject(new Error('Realtime microphone input needs HTTPS or localhost and a WebRTC-capable browser.'));
      return;
    }
    const controller = new AbortController();
    let peer, channel, stream, settled = false, committed = false, interim = '';
    const stopTracks = media => media?.getTracks().forEach(track => track.stop());
    const fail = message => settle(new Error(message));
    const abort = () => settle(new DOMException('Stopped.', 'AbortError'));
    let timer;
    function timeout(ms) {
      clearTimeout(timer);
      timer = setTimeout(() => fail('The voice session timed out. Try again or type your answer.'), ms);
    }
    function settle(error, answer) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      op.finish = null;
      op.signal.removeEventListener('abort', abort);
      controller.abort();
      stopTracks(stream);
      channel?.close();
      peer?.close();
      if (error) reject(error); else resolve(answer);
    }
    op.signal.addEventListener('abort', abort, {once:true});
    if (op.signal.aborted) { abort(); return; }
    timeout(30000);

    function handleMessage(evt) {
      let message;
      try { message = JSON.parse(evt.data); } catch { return; }
      switch (message.type) {
        case 'conversation.item.input_audio_transcription.delta':
          interim = (interim + (message.delta || '')).slice(0,8000);
          onInterim?.(interim);
          break;
        case 'conversation.item.input_audio_transcription.completed':
          if (!committed) return;
          if (typeof message.transcript === 'string' && message.transcript.trim()) settle(null,message.transcript.trim());
          else fail('No speech was transcribed. Try again or type your answer.');
          break;
        case 'error':
        case 'conversation.item.input_audio_transcription.failed':
          fail('The provider could not transcribe this answer. Try again or type it.');
          break;
      }
    }

    async function connect() {
      // Acquire permission before minting the short-lived token. A late permission
      // grant after navigation must immediately release its microphone tracks.
      stream = await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true}});
      if (settled) { stopTracks(stream); return; }
      const track = stream.getAudioTracks()[0];
      if (!track) throw new Error('No microphone was found.');
      track.enabled = false;
      peer = new RTCPeerConnection();
      peer.addTrack(track, stream);
      channel = peer.createDataChannel('oai-events');
      channel.onmessage = handleMessage;
      channel.onerror = () => fail('The voice connection was interrupted. Try again or type your answer.');
      channel.onclose = () => fail('The voice connection closed before a final transcript arrived.');
      peer.onconnectionstatechange = () => {
        if (['failed','disconnected'].includes(peer.connectionState)) fail('The microphone connection was lost. Try again or type your answer.');
      };
      channel.onopen = () => {
        if (settled) return;
        track.enabled = true;
        op.finish = () => {
          if (committed || settled) return;
          committed = true;
          track.enabled = false;
          stopTracks(stream);
          timeout(18000);
          try { channel.send(JSON.stringify({type:'input_audio_buffer.commit'})); }
          catch { fail('The recording could not be submitted. Try again or type your answer.'); }
        };
        timeout(90000);
        onReady?.();
      };
      const offer = await peer.createOffer();
      if (settled) return;
      await peer.setLocalDescription(offer);
      const tokenResponse = await fetch('/api/voice/session', {
        method:'POST', credentials:'same-origin', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({language}), signal:controller.signal
      });
      if (!tokenResponse.ok) throw new Error('The app could not authorize voice input. Check consent or type your answer.');
      const token = await tokenResponse.json();
      if (typeof token.value !== 'string' || !token.value) throw new Error('The voice session could not be opened.');
      const answer = await fetch('https://api.openai.com/v1/realtime/calls', {
        method:'POST', headers:{Authorization:'Bearer ' + token.value,'Content-Type':'application/sdp'},
        body:offer.sdp, signal:controller.signal
      });
      if (!answer.ok) throw new Error('The transcription service is unavailable. Try again or type your answer.');
      await peer.setRemoteDescription({type:'answer',sdp:await answer.text()});
    }
    connect().catch(error => {
      if (error.name === 'NotAllowedError') fail('Microphone access was denied. Allow it or type your answer.');
      else settle(error);
    });
  });
}
