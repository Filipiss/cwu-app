// backend/src/utils/tts.js
// Som dos comandos de voz: alertas sonoros e, com o pacote de vozes instalado, as respostas faladas.
// Um único processo de áudio fica aberto e pronto: cada som sai em fração de segundo. Tocar um som
// novo interrompe o anterior, então o app nunca fica "devendo" respostas atrasadas.
// Sem o pacote de vozes, o app não fala: só toca os alertas (ver utils/sounds.js).
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const db = require('../database/db');
const sounds = require('./sounds');

const b64 = (s) => Buffer.from(String(s), 'utf8').toString('base64');

// Processo de áudio: lê um caminho de .wav por linha (em base64) e toca
function workerScript() {
  return `
$ErrorActionPreference = 'Stop'
$player = New-Object System.Media.SoundPlayer
[Console]::Out.WriteLine('@@AUDIO@@ready'); [Console]::Out.Flush()
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  try {
    $file = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line.Trim()))
    $player.Stop()
    $player.SoundLocation = $file
    $player.Load()
    $player.Play()
    [Console]::Out.WriteLine('@@AUDIO@@played'); [Console]::Out.Flush()
  } catch {}
}
`;
}

/** Linha de pedido para o processo de áudio (pura). */
const requestLine = (file) => `${b64(file)}\n`;

let worker = null;
let workerReady = false;
let backlog = null;

function startWorker() {
  if (worker) return worker;
  // O script vai em -EncodedCommand; o stdin fica só para os pedidos
  const encoded = Buffer.from(workerScript(), 'utf16le').toString('base64');
  const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  worker = child;
  workerReady = false;
  child.stdout.on('data', (d) => {
    if (!workerReady && String(d).includes('@@AUDIO@@ready')) {
      workerReady = true;
      if (backlog) { try { child.stdin.write(backlog); } catch (e) {} backlog = null; }
    }
  });
  child.on('error', () => { if (worker === child) worker = null; });
  child.on('exit', () => { if (worker === child) { worker = null; workerReady = false; } });
  child.stdin.on('error', () => {});
  return child;
}

function playFile(file) {
  if (process.platform !== 'win32' || !file) return;
  const child = startWorker();
  const line = requestLine(file);
  if (workerReady) { try { child.stdin.write(line); } catch (e) {} }
  else backlog = line; // só o som mais recente importa
}

/** Toca um alerta: on, off, listening, ok, error. */
function play(name) {
  try { playFile(sounds.soundFile(name, path.join(db.dataDir || os.tmpdir(), 'sounds'))); } catch (e) {}
}

/** Deixa o áudio pronto (chamado quando a voz liga) e, com o pacote, a voz já carregada no Piper. */
function warmUp() {
  if (process.platform !== 'win32') return;
  startWorker();
  try {
    const pack = require('../services/voicePack');
    const voice = canSpeak() && pack.activeVoice();
    if (voice) pack.startPiper(voice, (Number(db.getSettings().voiceRate) || 100) / 100);
  } catch (e) {}
}

/** As respostas podem ser faladas? (pacote de vozes instalado e opção ligada) */
function canSpeak() {
  return Boolean(db.getSettings().voiceReplies) && require('../services/voicePack').isReady();
}

/** Fala o texto com a voz do pacote. Devolve false se não deu para falar (sem pacote, por exemplo). */
async function speak(text, opts = {}) {
  if (process.platform !== 'win32' || !text) return false;
  const file = await require('../services/voicePack').synthesize(text, opts);
  if (!file) return false;
  playFile(file);
  return true;
}

function stop() {
  if (worker) { try { worker.kill(); } catch (e) {} worker = null; workerReady = false; }
}

process.on('exit', stop);

module.exports = { play, speak, canSpeak, warmUp, stop, requestLine, workerScript };
