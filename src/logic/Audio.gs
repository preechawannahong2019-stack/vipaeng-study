/**
 * ห่อ PCM 16-bit เป็นไฟล์ WAV คืน array ของไบต์แบบมีเครื่องหมาย (-128..127)
 * ใช้กับ Utilities.newBlob(bytes, 'audio/wav') ได้ทันที
 */
function pcmToWavBytes(pcm, sampleRate, channels, bits) {
  sampleRate = sampleRate || 24000; channels = channels || 1; bits = bits || 16;
  var byteRate = sampleRate * channels * bits / 8;
  var out = new Array(44 + pcm.length);
  var p = 0;
  function str(s) { for (var i = 0; i < s.length; i++) out[p++] = s.charCodeAt(i); }
  function u32(v) { for (var i = 0; i < 4; i++) out[p++] = (v >>> (8 * i)) & 255; }
  function u16(v) { out[p++] = v & 255; out[p++] = (v >>> 8) & 255; }
  str('RIFF'); u32(36 + pcm.length); str('WAVE');
  str('fmt '); u32(16); u16(1); u16(channels); u32(sampleRate); u32(byteRate); u16(channels * bits / 8); u16(bits);
  str('data'); u32(pcm.length);
  for (var i = 0; i < 44; i++) if (out[i] > 127) out[i] -= 256;
  for (var j = 0; j < pcm.length; j++) { var b = pcm[j] & 255; out[44 + j] = b > 127 ? b - 256 : b; }
  return out;
}

/** ความยาวเสียง (วินาที) จากจำนวนไบต์ PCM 16-bit mono */
function pcmDurationSec(byteLength, sampleRate) {
  return byteLength / ((sampleRate || 24000) * 2);
}
