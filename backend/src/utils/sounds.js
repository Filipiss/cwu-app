// backend/src/utils/sounds.js
// Alertas sonoros dos comandos de voz, gerados pelo próprio app (tons curtos, sem arquivos de fora):
//   on        voz ligada           (duas notas subindo)
//   off       voz desligada        (duas notas descendo)
//   listening "você me escuta?"    (toque duplo, agudo e rápido)
//   ok        comando entendido    (um toque curto)
//   error     não entendi / falhou (tom grave duplo)
const fs = require('fs');
const path = require('path');

const RATE = 22050;
const VERSION = 1; // muda o nome dos arquivos quando os sons mudarem

const SOUNDS = {
  on: [{ f: 659, ms: 90 }, { gap: 25 }, { f: 988, ms: 140 }],
  off: [{ f: 988, ms: 90 }, { gap: 25 }, { f: 587, ms: 150 }],
  listening: [{ f: 1319, ms: 55 }, { gap: 60 }, { f: 1319, ms: 55 }],
  ok: [{ f: 1175, ms: 70 }],
  error: [{ f: 311, ms: 120 }, { gap: 70 }, { f: 262, ms: 160 }]
};

/** WAV (PCM 16 bits, mono) a partir de uma sequência de tons e pausas (pura). */
function toneWav(segments, volume = 0.32) {
  const samples = [];
  for (const seg of segments) {
    const n = Math.round(RATE * ((seg.ms || seg.gap || 0) / 1000));
    if (seg.gap) { for (let i = 0; i < n; i++) samples.push(0); continue; }
    const fade = Math.min(Math.round(RATE * 0.008), Math.floor(n / 2)); // entrada e saída suaves (sem estalo)
    for (let i = 0; i < n; i++) {
      const env = Math.min(1, i / fade, (n - 1 - i) / fade);
      // um pouco da oitava acima deixa o som menos "bipe de computador"
      const v = Math.sin(2 * Math.PI * seg.f * i / RATE) * 0.8 + Math.sin(4 * Math.PI * seg.f * i / RATE) * 0.2;
      samples.push(v * env * volume);
    }
  }
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), i * 2));
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

/** Caminho do arquivo do som (cria na primeira vez). */
function soundFile(name, dir) {
  if (!SOUNDS[name]) return null;
  const file = path.join(dir, `cwu-${name}-v${VERSION}.wav`);
  if (!fs.existsSync(file)) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, toneWav(SOUNDS[name]));
  }
  return file;
}

module.exports = { SOUNDS, toneWav, soundFile };
