// backend/src/services/voicePack.js
// Pacote de vozes (opcional, baixado em Preferências): o Piper, um sintetizador de voz neural que roda
// no próprio PC, sem internet, e as vozes em português. Com o pacote instalado, o app responde aos
// comandos de voz falando, sempre com a mesma voz em qualquer PC (não depende das vozes do Windows).
// Sem o pacote, o app só toca os alertas sonoros.
//
// Origem dos arquivos:
//   Piper 2023.11.14-2 (licença MIT): github.com/rhasspy/piper
//   Vozes pt-BR: huggingface.co/rhasspy/piper-voices (v1.0.0). faber, cadu e jeff foram treinadas
//   com gravações em domínio público (CC0); edresson, com o TTS-Portuguese-Corpus (CC BY 4.0).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { Readable } = require('stream');
const { EventEmitter } = require('events');
const db = require('../database/db');
const { runPowerShell } = require('../utils/powershell');

const ENGINE = {
  url: 'https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip',
  size: 22477236
};
const HF = 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/pt/pt_BR';
const VOICES = [
  { id: 'faber', name: 'Faber', gender: 'male', quality: 'medium', size: 63201294, license: 'CC0' },
  { id: 'cadu', name: 'Cadu', gender: 'male', quality: 'medium', size: 62950044, license: 'CC0' },
  { id: 'jeff', name: 'Jeff', gender: 'male', quality: 'medium', size: 62950044, license: 'CC0' },
  { id: 'edresson', name: 'Edresson', gender: 'male', quality: 'low', size: 63104526, license: 'CC BY 4.0 (Edresson Casanova, TTS-Portuguese-Corpus)' }
];
const DEFAULT_VOICE = 'faber';

// Reconhecimento de voz com o Whisper (opcional, mais preciso que o do Windows e funciona com o app
// como administrador): whisper.cpp build b5454 (licença MIT, github.com/ggml-org/whisper.cpp) e o
// modelo multilíngue "base" quantizado (huggingface.co/ggerganov/whisper.cpp)
const WHISPER = {
  url: 'https://github.com/ggml-org/whisper.cpp/releases/download/b5454/whisper-bin-x64.zip',
  size: 8928640,
  modelUrl: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base-q5_1.bin',
  modelSize: 59707625,
  model: 'ggml-base-q5_1.bin'
};
const MIC_SOURCE = path.join(__dirname, '..', 'native', 'cwu-mic.cs');

const voiceFiles = (v) => {
  const base = `pt_BR-${v.id}-${v.quality}`;
  return { model: `${base}.onnx`, config: `${base}.onnx.json`, url: `${HF}/${v.id}/${v.quality}/${base}.onnx` };
};

const packDir = () => path.join(db.dataDir || path.join(os.homedir(), 'CWU-App'), 'voice-pack');

function findPiper(dir = packDir()) {
  for (const p of [path.join(dir, 'piper', 'piper.exe'), path.join(dir, 'piper.exe')]) if (fs.existsSync(p)) return p;
  return null;
}

const whisperDir = (dir = packDir()) => path.join(dir, 'whisper');

function findWhisperServer(dir = packDir()) {
  for (const p of [path.join(whisperDir(dir), 'Release', 'whisper-server.exe'), path.join(whisperDir(dir), 'whisper-server.exe')]) if (fs.existsSync(p)) return p;
  return null;
}

function whisperModel(dir = packDir()) {
  const f = path.join(whisperDir(dir), WHISPER.model);
  try { return fs.statSync(f).size === WHISPER.modelSize ? f : null; } catch (e) { return null; }
}

// Captura do microfone (C#, compilada no próprio PC). Recompila se o código mudar.
function micExe(dir = packDir()) {
  const exe = path.join(whisperDir(dir), 'cwu-mic.exe');
  const src = fs.readFileSync(MIC_SOURCE, 'utf8');
  const stamp = path.join(whisperDir(dir), 'cwu-mic.hash');
  const hash = require('crypto').createHash('sha1').update(src).digest('hex');
  try { if (fs.existsSync(exe) && fs.readFileSync(stamp, 'utf8') === hash) return exe; } catch (e) {}
  const csc = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  if (!fs.existsSync(csc)) throw new Error('compilador do .NET Framework não encontrado');
  const tmpSrc = path.join(whisperDir(dir), 'cwu-mic.cs');
  fs.mkdirSync(whisperDir(dir), { recursive: true });
  fs.writeFileSync(tmpSrc, src);
  const r = require('child_process').spawnSync(csc, ['-nologo', '-optimize', '-target:exe', `-out:${exe}`, tmpSrc], { windowsHide: true, encoding: 'utf8' });
  if (r.status !== 0 || !fs.existsSync(exe)) throw new Error('falha ao compilar a captura do microfone');
  fs.writeFileSync(stamp, hash);
  return exe;
}

function voiceInstalled(v, dir = packDir()) {
  const f = voiceFiles(v);
  try {
    return fs.statSync(path.join(dir, 'voices', f.model)).size === v.size && fs.existsSync(path.join(dir, 'voices', f.config));
  } catch (e) { return false; }
}

// Texto falado: uma linha por fala (o Piper lê linha a linha) e sem símbolos que ele soletraria (pura)
function speakable(text) {
  return String(text || '')
    .replace(/°\s*C\b/g, ' graus').replace(/°/g, ' graus').replace(/%/g, ' por cento')
    .replace(/\bGB\b/g, 'gigas').replace(/\bMB\b/g, 'megas').replace(/\bFPS\b/g, 'éfe pê ésse')
    .replace(/\bCPU\b/g, 'cê pê u').replace(/\bGPU\b/g, 'gê pê u').replace(/\bRAM\b/g, 'ram')
    .replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
}

class VoicePack extends EventEmitter {
  constructor() {
    super();
    this.job = null;      // { voice, received, total, startedAt, samples, abort }
    this.error = null;
    this.piper = null;    // { child, key, pending: [{ resolve }], buf }
  }

  status() {
    const dir = packDir();
    const engine = Boolean(findPiper(dir));
    const voices = VOICES.map(v => ({ ...v, installed: engine && voiceInstalled(v, dir) }));
    const job = this.job ? {
      voice: this.job.voice, received: this.job.received, total: this.job.total,
      speed: this.job.speed || 0, step: this.job.step
    } : null;
    const whisper = { installed: Boolean(findWhisperServer(dir) && whisperModel(dir)), size: WHISPER.size + WHISPER.modelSize };
    return { engine, installed: voices.some(v => v.installed), voices, whisper, downloading: job, error: this.error, defaultVoice: DEFAULT_VOICE };
  }

  /** Arquivos do Whisper prontos para usar: { server, model, mic } ou null. */
  whisperFiles() {
    const dir = packDir();
    const server = findWhisperServer(dir);
    const model = whisperModel(dir);
    if (!server || !model) return null;
    return { server, model, mic: micExe(dir) };
  }

  /** Baixa e instala o Whisper (programa + modelo) e compila a captura do microfone. */
  installWhisper() {
    if (this.job) return this.status();
    const dir = packDir();
    const wdir = whisperDir(dir);
    const needEngine = !findWhisperServer(dir);
    const needModel = !whisperModel(dir);
    this.error = null;
    this.job = {
      voice: 'whisper', received: 0, total: (needEngine ? WHISPER.size : 0) + (needModel ? WHISPER.modelSize : 0),
      samples: [], speed: 0, step: needEngine ? 'whisper-engine' : 'whisper-model', abort: new AbortController()
    };
    (async () => {
      fs.mkdirSync(wdir, { recursive: true });
      if (needEngine) {
        const zip = path.join(wdir, 'whisper.zip');
        await this.download(WHISPER.url, zip, WHISPER.size);
        this.job.step = 'extract';
        const b = (s) => Buffer.from(s, 'utf8').toString('base64');
        await runPowerShell(`
$zip = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b(zip)}'))
$dest = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b(wdir)}'))
Expand-Archive -LiteralPath $zip -DestinationPath $dest -Force
Remove-Item -LiteralPath $zip -Force
'ok' | ConvertTo-Json`, 120000);
        if (!findWhisperServer(dir)) throw new Error('não foi possível extrair o Whisper');
      }
      if (needModel) {
        this.job.step = 'whisper-model';
        await this.download(WHISPER.modelUrl, path.join(wdir, WHISPER.model), WHISPER.modelSize);
      }
      this.job.step = 'whisper-mic';
      micExe(dir);
    })().catch((e) => {
      this.error = this.job && this.job.abort.signal.aborted ? null : `Não foi possível instalar o Whisper (${e.message}). Verifique a internet e tente de novo.`;
      try { for (const f of fs.readdirSync(wdir)) if (/\.part$|\.zip$/.test(f)) fs.unlinkSync(path.join(wdir, f)); } catch (err) {}
    }).finally(() => {
      this.job = null;
      this.emit('change', this.status());
    });
    return this.status();
  }

  removeWhisper() {
    if (this.job) return this.status();
    try { fs.rmSync(whisperDir(), { recursive: true, force: true }); } catch (e) {}
    if (db.getSettings().voiceEngine === 'whisper') db.updateSettings({ voiceEngine: 'windows' });
    this.emit('change', this.status());
    return this.status();
  }

  isReady() { return this.status().installed; }

  /** Voz a usar: a escolhida, se estiver instalada; senão a primeira instalada. */
  activeVoice() {
    const st = this.status();
    const want = db.getSettings().voiceName;
    return st.voices.find(v => v.id === want && v.installed) || st.voices.find(v => v.installed) || null;
  }

  // ---------------------------------------------------------------- download
  async download(url, file, expected) {
    const part = `${file}.part`;
    const res = await fetch(url, { headers: { 'User-Agent': 'CWU-App' }, signal: this.job.abort.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const out = fs.createWriteStream(part);
    let got = 0;
    try {
      for await (const chunk of Readable.fromWeb(res.body)) {
        got += chunk.length;
        this.job.received += chunk.length;
        const now = Date.now();
        this.job.samples = [...this.job.samples.filter(s => now - s.at < 3000), { at: now, bytes: this.job.received }];
        const first = this.job.samples[0];
        this.job.speed = now > first.at ? Math.round((this.job.received - first.bytes) / ((now - first.at) / 1000)) : 0;
        if (!out.write(chunk)) await new Promise(r => out.once('drain', r));
      }
    } finally {
      await new Promise(r => out.end(r));
    }
    if (expected && got !== expected) { try { fs.unlinkSync(part); } catch (e) {} throw new Error('arquivo incompleto'); }
    fs.renameSync(part, file);
  }

  /** Baixa e instala o Piper (se faltar) e a voz pedida. Acompanhe pelo status(). */
  install(voiceId = DEFAULT_VOICE) {
    if (this.job) return this.status();
    const voice = VOICES.find(v => v.id === voiceId) || VOICES.find(v => v.id === DEFAULT_VOICE);
    const dir = packDir();
    const needEngine = !findPiper(dir);
    this.error = null;
    this.job = {
      voice: voice.id, received: 0, total: (needEngine ? ENGINE.size : 0) + voice.size,
      samples: [], speed: 0, step: needEngine ? 'engine' : 'voice', abort: new AbortController()
    };
    (async () => {
      fs.mkdirSync(path.join(dir, 'voices'), { recursive: true });
      if (needEngine) {
        const zip = path.join(dir, 'piper.zip');
        await this.download(ENGINE.url, zip, ENGINE.size);
        this.job.step = 'extract';
        const b = (s) => Buffer.from(s, 'utf8').toString('base64');
        const r = await runPowerShell(`
$zip = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b(zip)}'))
$dest = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b(dir)}'))
Expand-Archive -LiteralPath $zip -DestinationPath $dest -Force
Remove-Item -LiteralPath $zip -Force
'ok' | ConvertTo-Json`, 120000);
        if (!findPiper(dir)) throw new Error((r && r.error) || 'não foi possível extrair o Piper');
      }
      this.job.step = 'voice';
      const f = voiceFiles(voice);
      await this.download(`${f.url}.json`, path.join(dir, 'voices', f.config), 0);
      await this.download(f.url, path.join(dir, 'voices', f.model), voice.size);
      if (!db.getSettings().voiceName || !voiceInstalled(VOICES.find(v => v.id === db.getSettings().voiceName) || {}, dir)) {
        db.updateSettings({ voiceName: voice.id });
      }
    })().catch((e) => {
      this.error = this.job && this.job.abort.signal.aborted ? null : `Não foi possível baixar o pacote de vozes (${e.message}). Verifique a internet e tente de novo.`;
      for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).concat(fs.existsSync(path.join(dir, 'voices')) ? fs.readdirSync(path.join(dir, 'voices')).map(x => path.join('voices', x)) : []) : []) {
        if (/\.part$|\.zip$/.test(f)) { try { fs.unlinkSync(path.join(dir, f)); } catch (err) {} }
      }
    }).finally(() => {
      this.job = null;
      this.stopPiper();
      this.emit('change', this.status());
    });
    return this.status();
  }

  cancel() {
    if (this.job) this.job.abort.abort();
    return this.status();
  }

  async remove(voiceId = null) {
    if (this.job) return this.status();
    this.stopPiper();
    const dir = packDir();
    if (voiceId) {
      const v = VOICES.find(x => x.id === voiceId);
      if (v) for (const f of Object.values(voiceFiles(v)).slice(0, 2)) { try { fs.unlinkSync(path.join(dir, 'voices', f)); } catch (e) {} }
    } else {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
    }
    this.emit('change', this.status());
    return this.status();
  }

  // ---------------------------------------------------------------- fala
  // O Piper fica aberto com a voz carregada: cada linha de texto vira um .wav e ele devolve o caminho.
  startPiper(voice, rate) {
    const key = `${voice.id}|${rate}`;
    if (this.piper && this.piper.key === key) return this.piper;
    this.stopPiper();
    const exe = findPiper();
    if (!exe) return null;
    const f = voiceFiles(voice);
    const out = path.join(os.tmpdir(), `cwu-piper-${process.pid}`);
    fs.mkdirSync(out, { recursive: true });
    const lengthScale = (1 / Math.min(2, Math.max(0.5, rate))).toFixed(2);
    const child = spawn(exe, ['--model', path.join(packDir(), 'voices', f.model), '--output_dir', out, '--length_scale', lengthScale],
      { cwd: path.dirname(exe), windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    const p = { child, key, pending: [], buf: '', out };
    child.stdout.on('data', (d) => {
      p.buf += d.toString('utf8');
      const lines = p.buf.split(/\r?\n/);
      p.buf = lines.pop();
      for (const line of lines) {
        const file = line.trim();
        if (/\.wav$/i.test(file)) { const w = p.pending.shift(); if (w) w.resolve(file); }
      }
    });
    child.stdin.on('error', () => {});
    const fail = () => { if (this.piper === p) this.piper = null; p.pending.splice(0).forEach(w => w.resolve(null)); };
    child.on('error', fail);
    child.on('exit', fail);
    this.piper = p;
    return p;
  }

  stopPiper() {
    const p = this.piper;
    this.piper = null;
    if (p) { try { p.child.kill(); } catch (e) {} p.pending.splice(0).forEach(w => w.resolve(null)); }
  }

  /** Gera o áudio da fala e devolve o caminho do .wav (ou null sem o pacote). */
  async synthesize(text, { voice: voiceId, rate } = {}) {
    const s = db.getSettings();
    const voice = (voiceId && this.status().voices.find(v => v.id === voiceId && v.installed)) || this.activeVoice();
    const line = speakable(text);
    if (!voice || !line) return null;
    const p = this.startPiper(voice, (Number(rate !== undefined ? rate : s.voiceRate) || 100) / 100);
    if (!p) return null;
    // Apaga áudios antigos (já tocados)
    try { for (const f of fs.readdirSync(p.out)) { const fp = path.join(p.out, f); if (Date.now() - fs.statSync(fp).mtimeMs > 30000) fs.unlinkSync(fp); } } catch (e) {}
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), 15000);
      p.pending.push({ resolve: (file) => { clearTimeout(timer); resolve(file); } });
      try { p.child.stdin.write(line + '\n'); } catch (e) { clearTimeout(timer); resolve(null); }
    });
  }
}

const instance = new VoicePack();
process.on('exit', () => instance.stopPiper());
module.exports = instance;
module.exports.VOICES = VOICES;
module.exports.WHISPER = WHISPER;
module.exports.ENGINE = ENGINE;
module.exports.voiceFiles = voiceFiles;
module.exports.speakable = speakable;
module.exports.packDir = packDir;
