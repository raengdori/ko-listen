// 순수 로직 (브라우저·node 공용)
(function (root) {
  // 공유 텍스트에서 유튜브 링크를 찾아 표준 watch URL로 바꿈
  function extractYouTubeUrl(...inputs) {
    const text = inputs.filter(Boolean).join(' ');
    const patterns = [
      /youtu\.be\/([A-Za-z0-9_-]{11})/,
      /youtube\.com\/(?:watch\?(?:[^\s]*&)?v=|shorts\/|live\/|embed\/)([A-Za-z0-9_-]{11})/
    ];
    for (const p of patterns) {
      const m = text.match(p);
      if (m) return 'https://www.youtube.com/watch?v=' + m[1];
    }
    return null;
  }

  // 원고를 TTS 한 번에 보낼 크기로 문장 단위 분할
  function splitScript(script, maxLen = 1200) {
    const clean = script.replace(/\r/g, '').replace(/[ \t]+/g, ' ').trim();
    const sentences = clean.match(/[^.!?。\n]+(?:[.!?。]+|\n+|$)/g) || [];
    const chunks = [];
    let cur = '';
    for (let s of sentences) {
      s = s.trim();
      if (!s) continue;
      while (s.length > maxLen) {           // 아주 긴 문장은 쉼표·공백에서 자름
        let cut = s.lastIndexOf(',', maxLen);
        if (cut < maxLen / 2) cut = s.lastIndexOf(' ', maxLen);
        if (cut < maxLen / 2) cut = maxLen;
        if (cur) { chunks.push(cur); cur = ''; }
        chunks.push(s.slice(0, cut + 1).trim());
        s = s.slice(cut + 1).trim();
      }
      if (cur && (cur.length + 1 + s.length) > maxLen) { chunks.push(cur); cur = s; }
      else cur = cur ? cur + ' ' + s : s;
    }
    if (cur) chunks.push(cur);
    return chunks;
  }

  // base64 → Uint8Array
  function b64ToBytes(b64) {
    if (typeof atob === 'function') {
      const bin = atob(b64); const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }

  // 응답이 WAV(RIFF)면 PCM 부분만, 아니면 그대로 반환. 샘플레이트도 같이.
  function toPcm(bytes, mimeType) {
    let rate = 24000;
    const m = /rate=(\d+)/.exec(mimeType || '');
    if (m) rate = +m[1];
    const isRiff = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
    if (!isRiff) return { pcm: bytes, rate };
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let off = 12;
    while (off + 8 <= bytes.length) {
      const id = String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
      const size = dv.getUint32(off + 4, true);
      if (id === 'fmt ') rate = dv.getUint32(off + 12, true);
      if (id === 'data') return { pcm: bytes.subarray(off + 8, off + 8 + size), rate };
      off += 8 + size + (size % 2);
    }
    return { pcm: bytes.subarray(44), rate };
  }

  // 16bit mono PCM 조각들 → WAV 바이트
  function pcmToWav(pcmParts, rate = 24000) {
    const len = pcmParts.reduce((a, p) => a + p.length, 0);
    const buf = new Uint8Array(44 + len);
    const dv = new DataView(buf.buffer);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) buf[o + i] = s.charCodeAt(i); };
    w(0, 'RIFF'); dv.setUint32(4, 36 + len, true); w(8, 'WAVE');
    w(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    w(36, 'data'); dv.setUint32(40, len, true);
    let o = 44;
    for (const p of pcmParts) { buf.set(p, o); o += p.length; }
    return buf;
  }

  // 모델 목록에서 최신 flash 텍스트 모델 / TTS 모델 고르기
  function verOf(name) {
    const m = /gemini-(\d+(?:\.\d+)?)/.exec(name);
    return m ? parseFloat(m[1]) : 0;
  }
  function pickModels(models) {
    const gen = models.filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map(m => m.name.replace(/^models\//, ''));
    const bad = /(lite|tts|image|live|audio|embedding|thinking|exp|robotics|computer)/;
    const text = gen.filter(n => /flash/.test(n) && !bad.test(n))
      .sort((a, b) => (/preview/.test(a) - /preview/.test(b)) || (verOf(b) - verOf(a)) || a.length - b.length)[0];
    const tts = gen.filter(n => /tts/.test(n))
      .sort((a, b) => (/lite/.test(a) - /lite/.test(b)) || (/flash/.test(b) - /flash/.test(a)) || (verOf(b) - verOf(a)) || (/preview/.test(a) - /preview/.test(b)))[0];
    return { text, tts };
  }

  const api = { extractYouTubeUrl, splitScript, b64ToBytes, toPcm, pcmToWav, pickModels };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Core = api;
})(this);
