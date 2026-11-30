// backend/src/services/voiceService.js
// Comandos por voz com o reconhecedor de fala do próprio Windows (Windows.Media.SpeechRecognition),
// sem internet: o áudio não sai do PC. O reconhecedor usa uma gramática SRGS gerada a partir das
// palavras-chave de voiceIntents.js, com coringas (GARBAGE) entre elas: o usuário pode falar do jeito
// dele, desde que comece com a palavra de ativação ("Ei app") e use as palavras-chave do comando.
// A escuta só fica ligada quando o usuário liga (atalho Alt + H, configurável).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { EventEmitter } = require('events');
const db = require('../database/db');
const intents = require('./voiceIntents');

const LANGUAGE = 'pt-BR';

/**
 * Comando a partir do que o reconhecedor devolveu (pura). Primeiro o texto: o interpretador escolhe o
 * comando mais específico ("abrir o boost" abre a aba, não executa o boost). A etiqueta da gramática
 * é só o plano B, porque o reconhecedor pode seguir qualquer caminho que sirva na frase.
 */
function resolveCommand({ tag, text }) {
  return intents.parseIntent(text) || intents.fromTag(tag);
}

// Diário do que a voz ouviu (para entender quando um comando não funciona)
const LOG_MAX = 300;
function logHeard(entry) {
  try {
    const file = path.join(db.dataDir || os.tmpdir(), 'voice.log');
    let lines = [];
    try { lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean); } catch (e) {}
    lines.push(JSON.stringify({ at: new Date().toISOString(), ...entry }));
    fs.writeFileSync(file, lines.slice(-LOG_MAX).join('\n') + '\n', 'utf8');
  } catch (e) {}
}

const WATCH_PID = '__CWU_WATCH_PID__';

// Ajudante em C# que recebe os eventos da escuta contínua do Windows (o PowerShell 5.1 não consegue)
const LISTENER_CS = Buffer.from(`using System;
using System.Collections.Concurrent;
using Windows.Media.SpeechRecognition;
public class CwuVoiceListener {
  private readonly BlockingCollection<object[]> queue = new BlockingCollection<object[]>();
  public void Attach(SpeechRecognizer rec) {
    rec.ContinuousRecognitionSession.ResultGenerated += (s, e) => queue.Add(new object[] { "result", e.Result });
    rec.ContinuousRecognitionSession.Completed += (s, e) => queue.Add(new object[] { "done", e.Status.ToString() });
  }
  public object[] Next(int ms) { object[] x; return queue.TryTake(out x, ms) ? x : null; }
}
`, 'utf8').toString('base64');

// Script do reconhecedor: escuta em loop e avisa por linha "@@VOICE@@{json}". O texto vai em base64
// (para não depender da codificação do console) junto com a etiqueta do comando definida na gramática.
// Com "outFile", as linhas vão para esse arquivo em vez do console, e com "watchPid" o script se
// encerra sozinho quando aquele processo termina (usado quando o app está como administrador).
function recognizerScript(grammarPath, { outFile = null, watchPid = null } = {}) {
  const p = Buffer.from(grammarPath, 'utf8').toString('base64');
  const o = outFile ? Buffer.from(outFile, 'utf8').toString('base64') : '';
  return `
$ErrorActionPreference = 'Stop'
$outFile = ${outFile ? `[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${o}'))` : '$null'}
$watchPid = ${watchPid ? `'${watchPid}'` : '$null'}
$utf8 = New-Object Text.UTF8Encoding $false
function Out-Voice($o) {
  $line = '@@VOICE@@' + ($o | ConvertTo-Json -Compress)
  if (-not $outFile) { [Console]::Out.WriteLine($line); [Console]::Out.Flush(); return }
  # O arquivo pode estar ocupado por um instante (antivírus, leitura do app): tenta de novo
  for ($i = 0; $i -lt 20; $i++) {
    try { [IO.File]::AppendAllText($outFile, $line + [char]10, $utf8); return } catch { Start-Sleep -Milliseconds 50 }
  }
}
function Get-Inner($ex) { while ($ex.InnerException) { $ex = $ex.InnerException }; $ex.Message }
Out-Voice @{ type = 'pid'; pid = $PID }
function Test-Watch { if ($watchPid -and -not (Get-Process -Id ([int]$watchPid) -ErrorAction SilentlyContinue)) { exit 0 } }
# Com o app minimizado, o Windows 11 pode desacelerar os processos dele (modo de eficiência) e a
# captura do microfone para de chegar. O reconhecedor sai dessa economia e roda com prioridade alta.
try {
  $sig = '[StructLayout(LayoutKind.Sequential)] public struct PPTS { public uint Version; public uint ControlMask; public uint StateMask; } [DllImport("kernel32.dll")] public static extern bool SetProcessInformation(IntPtr h, int cls, ref PPTS info, uint size); [DllImport("kernel32.dll")] public static extern IntPtr GetCurrentProcess();'
  Add-Type -Namespace CwuVoice -Name Native -MemberDefinition $sig
  $pt = New-Object CwuVoice.Native+PPTS
  $pt.Version = 1; $pt.ControlMask = 5; $pt.StateMask = 0
  $null = [CwuVoice.Native]::SetProcessInformation([CwuVoice.Native]::GetCurrentProcess(), 4, [ref]$pt, 12)
  [Diagnostics.Process]::GetCurrentProcess().PriorityClass = 'AboveNormal'
} catch {}
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' } | Select-Object -First 1
  function Await($op, [Type]$type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); while (-not $t.Wait(500)) { Test-Watch }; $t.Result }
  $null = [Windows.Media.SpeechRecognition.SpeechRecognizer, Windows.Media.SpeechRecognition, ContentType = WindowsRuntime]
  $null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
  $null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
  $grammarPath = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${p}'))
  try { $rec = New-Object Windows.Media.SpeechRecognition.SpeechRecognizer (New-Object Windows.Globalization.Language '${LANGUAGE}') }
  catch { Out-Voice @{ type = 'error'; code = 'language'; message = $_.Exception.Message }; exit 2 }
  $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($grammarPath)) ([Windows.Storage.StorageFile])
  $constraint = [Windows.Media.SpeechRecognition.SpeechRecognitionGrammarFileConstraint]::new($file, 'cwu')
  [System.Collections.Generic.ICollection[Windows.Media.SpeechRecognition.ISpeechRecognitionConstraint]].GetMethod('Add').Invoke($rec.Constraints, @($constraint))
  $comp = Await ($rec.CompileConstraintsAsync()) ([Windows.Media.SpeechRecognition.SpeechRecognitionCompilationResult])
  if ([string]$comp.Status -ne 'Success') { Out-Voice @{ type = 'error'; code = 'language'; message = [string]$comp.Status }; exit 2 }
  $rec.Timeouts.InitialSilenceTimeout = [TimeSpan]::FromSeconds(30)
  $rec.Timeouts.EndSilenceTimeout = [TimeSpan]::FromMilliseconds(600)
  $script:lastOdd = $null
  function Send-Result($r) {
    $st = [string]$r.Status
    if ($st -ne 'Success' -and $st -ne 'TimeoutExceeded' -and $st -ne 'UserCanceled') {
      # Situação fora do normal (microfone indisponível, áudio ruim…): avisa uma vez por minuto
      if (-not $script:lastOdd -or ((Get-Date) - $script:lastOdd).TotalSeconds -gt 60) { $script:lastOdd = Get-Date; Out-Voice @{ type = 'status'; status = $st } }
      return
    }
    if (-not $r.Text) { return }
    $tag = ''
    try { $props = $r.SemanticInterpretation.Properties; if ($props.ContainsKey('cmd')) { $tag = [string]($props['cmd'] | Select-Object -First 1) } } catch {}
    Out-Voice @{ type = 'heard'; text = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($r.Text)); tag = $tag; confidence = [string]$r.Confidence }
  }
  # Escuta contínua: o Windows separa as frases sozinho, sem o intervalo entre uma escuta e outra em
  # que o começo da próxima frase se perdia. Se não der, usa a escuta frase a frase.
  $continuous = $false
  try {
    $asAction = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' } | Select-Object -First 1
    # O PowerShell 5.1 não assina eventos do WinRT: um ajudante em C#, compilado aqui, recebe os
    # eventos da escuta contínua e os põe numa fila que este laço lê
    $fw = [Runtime.InteropServices.RuntimeEnvironment]::GetRuntimeDirectory()
    $cp = New-Object System.CodeDom.Compiler.CompilerParameters
    foreach ($ref in @((Join-Path $fw 'System.Runtime.dll'), (Join-Path $fw 'System.Runtime.WindowsRuntime.dll'), (Join-Path $fw 'System.Threading.Tasks.dll'), (Join-Path $fw 'System.Runtime.InteropServices.WindowsRuntime.dll'), (Join-Path $env:windir 'System32/WinMetadata/Windows.Media.winmd'), (Join-Path $env:windir 'System32/WinMetadata/Windows.Foundation.winmd'), 'System.dll', 'System.Core.dll')) { [void]$cp.ReferencedAssemblies.Add($ref) }
    $cp.GenerateInMemory = $true
    $cs = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${LISTENER_CS}'))
    $built = (New-Object Microsoft.CSharp.CSharpCodeProvider).CompileAssemblyFromSource($cp, $cs)
    if ($built.Errors.HasErrors) { throw 'listener' }
    $listener = New-Object CwuVoiceListener
    $listener.Attach($rec)
    $session = $rec.ContinuousRecognitionSession
    $session.AutoStopSilenceTimeout = [TimeSpan]::FromHours(12)
    $asAction.Invoke($null, @($session.StartAsync())).Wait(-1) | Out-Null
    $continuous = $true
  } catch { $continuous = $false }
  Out-Voice @{ type = 'ready'; mode = $(if ($continuous) { 'continuous' } else { 'single' }) }
  if ($continuous) {
    while ($true) {
      $e = $listener.Next(1000)
      Test-Watch
      if (-not $e) { continue }
      if ($e[0] -eq 'done') {
        # A sessão parou (silêncio longo, troca de microfone…): avisa se foi problema e volta a ouvir
        $st = [string]$e[1]
        if ($st -ne 'Success' -and $st -ne 'TimeoutExceeded' -and $st -ne 'UserCanceled') { Out-Voice @{ type = 'status'; status = $st } }
        Start-Sleep -Milliseconds 300
        try { $asAction.Invoke($null, @($session.StartAsync())).Wait(-1) | Out-Null }
        catch { Out-Voice @{ type = 'status'; status = 'restart: ' + (Get-Inner $_.Exception) }; break }
        continue
      }
      Send-Result $e[1]
    }
  }
  while ($true) {
    $r = Await ($rec.RecognizeAsync()) ([Windows.Media.SpeechRecognition.SpeechRecognitionResult])
    if ([string]$r.Status -ne 'Success' -and [string]$r.Status -ne 'TimeoutExceeded') { Start-Sleep -Milliseconds 300 }
    Send-Result $r
  }
} catch {
  $m = $_.Exception.ToString()
  $code = if ($m -match 'Access is denied|acesso negado|0x80070005|UnauthorizedAccess') { 'microphone' } else { 'failed' }
  Out-Voice @{ type = 'error'; code = $code; message = (Get-Inner $_.Exception) }
  exit 1
}

`; // a linha em branco no fim faz o PowerShell (lendo pelo stdin) executar o bloco try
}

// O reconhecimento de fala do Windows não funciona em processo de administrador ("Internal Speech
// Error"). Com o app elevado, este lançador (elevado) cria uma tarefa agendada que roda o reconhecedor
// como usuário comum, sem janela, e repassa para o app as linhas que ele grava no arquivo.
function elevatedLauncherScript(recognizerFile, outFile, recognizerSource) {
  const b = (s) => Buffer.from(s, 'utf8').toString('base64');
  const name = `CWU-App-Voice-${process.pid}`;
  return `
$ErrorActionPreference = 'Stop'
function Dec($s) { [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($s)) }
$ps1 = Dec '${b(recognizerFile)}'
$out = Dec '${b(outFile)}'
try {
  $src = (Dec '${b(recognizerSource)}').Replace('${WATCH_PID}', [string]$PID)
  [IO.File]::WriteAllText($ps1, $src, (New-Object Text.UTF8Encoding $true))
  [IO.File]::WriteAllText($out, '')
  $a = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument ('--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File "' + $ps1 + '"')
  $pr = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
  $set = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances Parallel
  Register-ScheduledTask -TaskName '${name}' -Action $a -Principal $pr -Settings $set -Force | Out-Null
  Start-ScheduledTask -TaskName '${name}'
  Start-Sleep -Milliseconds 1500
  Unregister-ScheduledTask -TaskName '${name}' -Confirm:$false
} catch {
  [Console]::Out.WriteLine('@@VOICE@@' + (@{ type = 'error'; code = 'failed'; message = $_.Exception.Message } | ConvertTo-Json -Compress)); exit 1
}
$sr = New-Object IO.StreamReader([IO.File]::Open($out, 'Open', 'Read', 'ReadWrite, Delete'), [Text.Encoding]::UTF8)
$pending = ''
$recPid = $null
$started = Get-Date
$lastCheck = Get-Date
while ($true) {
  $chunk = $sr.ReadToEnd()
  if ($chunk) {
    $pending += $chunk
    $parts = $pending -split [string][char]10
    $pending = $parts[-1]
    foreach ($l in $parts[0..($parts.Count - 2)]) {
      if ($l -match '"type":"pid"' -and $l -match '"pid":([0-9]+)') { $recPid = [int]$Matches[1]; continue }
      [Console]::Out.WriteLine($l.TrimEnd()); [Console]::Out.Flush()
    }
  }
  # O reconhecedor parou sem avisar (ou nem começou): avisa o app, que liga de novo
  if (((Get-Date) - $lastCheck).TotalSeconds -ge 2) {
    $lastCheck = Get-Date
    $dead = if ($recPid) { -not (Get-Process -Id $recPid -ErrorAction SilentlyContinue) } else { ((Get-Date) - $started).TotalSeconds -gt 25 }
    if ($dead) {
      [Console]::Out.WriteLine('@@VOICE@@' + (@{ type = 'lost' } | ConvertTo-Json -Compress)); [Console]::Out.Flush()
      exit 3
    }
  }
  Start-Sleep -Milliseconds 120
}

`;
}

let elevatedCache = null;
function isElevated() {
  if (elevatedCache === null) {
    try { elevatedCache = require('child_process').spawnSync('net', ['session'], { windowsHide: true, stdio: 'ignore' }).status === 0; }
    catch (e) { elevatedCache = false; }
  }
  return elevatedCache;
}

// Dica de vocabulário para o Whisper: ajuda a acertar o nome do app e as palavras dos comandos
const WHISPER_PROMPT = 'Ei app, Ei Chico, Ei CWU. Sobreposição, HUD, boost, FPS, CPU, GPU, memória RAM, game bar, drivers, telemetria, tela cheia, minimizar.';

const ERRORS = {
  microphone: 'O Windows bloqueou o microfone para o CWU App. Libere em Configurações › Privacidade e segurança › Microfone › "Permitir que aplicativos da área de trabalho acessem o microfone".',
  language: 'O reconhecimento de fala em português não está instalado neste Windows. Instale em Configurações › Hora e idioma › Idioma e região › Português (Brasil) › Opções › Reconhecimento de fala.',
  failed: 'O reconhecimento de voz do Windows parou de funcionar. Verifique se há um microfone conectado e ligue de novo.'
};

class VoiceService extends EventEmitter {
  constructor() {
    super();
    this.child = null;
    this.status = 'off';   // off | starting | listening | error
    this.error = null;
    this.last = null;      // { phrase, command, reply, ok, at }
    this.buffer = '';
    this.uiSeq = 0;
    this.uiQueue = [];     // ações de tela para o app (navegar, analisar, tema…)
  }

  snapshot() {
    return { supported: process.platform === 'win32', status: this.status, error: this.error, last: this.last, wake: 'Ei app, Ei CWU ou Ei Chico', uiSeq: this.uiSeq };
  }

  setStatus(status, error = null) {
    this.status = status;
    this.error = error;
    this.emit('state', this.snapshot());
  }

  /** Ação para a janela do app executar (a tela consulta /api/voice/ui). */
  pushUi(action) {
    this.uiSeq += 1;
    this.uiQueue.push({ seq: this.uiSeq, at: Date.now(), ...action });
    this.uiQueue = this.uiQueue.filter(a => Date.now() - a.at < 60000).slice(-20);
    return this.uiSeq;
  }

  uiSince(seq) {
    return this.uiQueue.filter(a => a.seq > (Number(seq) || 0) && Date.now() - a.at < 60000);
  }

  grammarFile() {
    this.session = (this.session || 0) + 1;
    const file = path.join(os.tmpdir(), `cwu-voice-${process.pid}-${this.session}.grxml`);
    fs.writeFileSync(file, intents.buildGrammar(LANGUAGE), 'utf8');
    return file;
  }

  start() {
    if (process.platform !== 'win32') return this.snapshot();
    if (this.child) return this.snapshot();
    this.wanted = true;
    this.errorCode = null;
    this.setStatus('starting');
    // Motor escolhido em Preferências: o do Windows (padrão) ou o Whisper (pacote de vozes)
    let whisper = null;
    if (db.getSettings().voiceEngine === 'whisper') {
      try { whisper = require('./voicePack').whisperFiles(); } catch (e) { whisper = null; }
    }
    logHeard({ event: 'start', elevated: isElevated(), engine: whisper ? 'whisper' : 'windows' });
    if (whisper) return this.startWhisper(whisper);
    let grammar;
    try { grammar = this.grammarFile(); } catch (e) { this.setStatus('error', ERRORS.failed); return this.snapshot(); }
    const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', '-'], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    this.child = child;
    this.buffer = '';
    child.stdout.on('data', (chunk) => this.onData(chunk));
    child.stderr.on('data', () => {});
    const temp = [grammar];
    this.watchChild(child, temp);
    if (isElevated()) {
      const base = grammar.replace(/\.grxml$/, '');
      const outFile = `${base}.out`;
      const ps1 = `${base}.ps1`;
      temp.push(outFile, ps1);
      child.stdin.end(elevatedLauncherScript(ps1, outFile, recognizerScript(grammar, { outFile, watchPid: WATCH_PID })));
    } else {
      child.stdin.end(recognizerScript(grammar));
    }
    return this.snapshot();
  }

  // Saída do processo de escuta: limpa os arquivos e, se parou sozinho, liga de novo
  watchChild(child, temp) {
    child.on('error', () => { if (this.child === child) { this.child = null; this.setStatus('error', ERRORS.failed); } });
    child.on('exit', (code) => {
      logHeard({ event: 'exit', code, expected: this.child !== child });
      // O reconhecedor (tarefa agendada) leva até meio segundo para notar e soltar os arquivos
      const clean = () => temp.forEach(f => { try { fs.unlinkSync(f); } catch (e) {} });
      clean();
      setTimeout(clean, 2000).unref();
      if (this.child !== child) return;
      this.child = null;
      // Parou sozinho (não foi o usuário): liga de novo, até 5 vezes em 2 minutos. Microfone bloqueado
      // ou falta do idioma não se resolvem assim: aí mostra o erro.
      const now = Date.now();
      this.restarts = (this.restarts || []).filter(t => now - t < 120000);
      const fixable = this.errorCode !== 'microphone' && this.errorCode !== 'language';
      if (this.wanted && fixable && this.restarts.length < 5) {
        this.restarts.push(now);
        logHeard({ event: 'restart', reason: this.errorCode || `exit ${code}` });
        this.setStatus('starting');
        setTimeout(() => { if (this.wanted && !this.child) this.start(); }, 1000);
        return;
      }
      if (this.errorCode) this.setStatus('error', ERRORS[this.errorCode] || ERRORS.failed);
      else this.setStatus('off');
      this.wanted = false;
    });
  }

  // ---------------------------------------------------------------- motor Whisper
  // O servidor do Whisper fica com o modelo carregado; a captura (cwu-mic.exe) detecta cada fala e
  // grava um .wav, que vai para o servidor com uma dica do vocabulário do app. Funciona igual com o
  // app como administrador (não usa o reconhecedor do Windows).
  startWhisper({ server, model, mic }) {
    const session = (this.session = (this.session || 0) + 1);
    const outDir = path.join(os.tmpdir(), `cwu-voice-${process.pid}-${session}`);
    fs.mkdirSync(outDir, { recursive: true });
    const port = 20000 + Math.floor(Math.random() * 20000);
    const threads = String(Math.max(2, Math.min(8, os.cpus().length)));
    const srv = spawn(server, ['-m', model, '-l', 'pt', '--host', '127.0.0.1', '--port', String(port), '-nt', '-t', threads, '-ac', '512', '-nf'],
      { cwd: path.dirname(server), windowsHide: true, stdio: ['ignore', 'ignore', 'ignore'] });
    const child = spawn(mic, [outDir], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    this.child = child;
    this.whisper = { srv, port, ready: false, micReady: false, queue: [], busy: false };
    const w = this.whisper;
    // Se o servidor cair, derruba a captura: a saída dela religa tudo
    srv.on('exit', () => { if (this.child === child) { try { child.kill(); } catch (e) {} } });
    child.on('exit', () => {
      try { srv.kill(); } catch (e) {}
      setTimeout(() => { try { fs.rmSync(outDir, { recursive: true, force: true }); } catch (e) {} }, 1000).unref();
    });
    this.watchChild(child, []);
    const readyCheck = () => {
      if (w.ready && w.micReady && this.child === child && this.status !== 'listening') {
        this.setStatus('listening');
        logHeard({ event: 'ready', mode: 'whisper' });
      }
    };
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d.toString('utf8');
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (const line of lines) {
        const at = line.indexOf('@@MIC@@');
        if (at < 0) continue;
        const msg = line.slice(at + 7).trim();
        if (msg === 'ready') { w.micReady = true; readyCheck(); }
        else if (msg.startsWith('error')) { this.errorCode = 'microphone'; logHeard({ event: 'error', code: 'microphone', message: msg }); }
        else if (/\.wav$/i.test(msg)) this.transcribe(w, msg);
      }
    });
    // Espera o servidor carregar o modelo (até 30 s)
    (async () => {
      const t0 = Date.now();
      while (this.child === child && Date.now() - t0 < 30000) {
        try { await fetch(`http://127.0.0.1:${port}/`); w.ready = true; readyCheck(); return; } catch (e) { await new Promise(r => setTimeout(r, 250)); }
      }
      if (this.child === child) { this.errorCode = 'failed'; logHeard({ event: 'error', code: 'failed', message: 'o Whisper não abriu' }); try { child.kill(); } catch (e) {} }
    })();
    return this.snapshot();
  }

  // Manda a fala para o Whisper. Fila curta: se a pessoa falar muito seguido, as falas antigas caem.
  async transcribe(w, file) {
    w.queue.push(file);
    while (w.queue.length > 2) { try { fs.unlinkSync(w.queue.shift()); } catch (e) {} }
    if (w.busy || !w.ready) return;
    w.busy = true;
    try {
      while (w.queue.length) {
        const f = w.queue.shift();
        let text = '';
        try {
          const fd = new FormData();
          fd.append('file', new Blob([fs.readFileSync(f)], { type: 'audio/wav' }), 'fala.wav');
          fd.append('prompt', WHISPER_PROMPT);
          fd.append('language', 'pt');
          fd.append('response_format', 'json');
          const res = await fetch(`http://127.0.0.1:${w.port}/inference`, { method: 'POST', body: fd });
          text = String((await res.json()).text || '').trim();
        } catch (e) { /* servidor ocupado ou caindo: a fala se perde */ }
        try { fs.unlinkSync(f); } catch (e) {}
        if (text) await this.onHeard({ text, tag: '', confidence: null });
      }
    } finally { w.busy = false; }
  }

  stop() {
    this.wanted = false;
    const child = this.child;
    this.child = null;
    if (child) { try { child.kill(); } catch (e) {} }
    if (this.whisper) { try { this.whisper.srv.kill(); } catch (e) {} this.whisper = null; }
    this.setStatus('off');
    return this.snapshot();
  }

  toggle() {
    return (this.child || this.wanted) ? this.stop() : this.start();
  }

  onData(chunk) {
    this.buffer += chunk.toString('utf8');
    const parts = this.buffer.split(/\r?\n/);
    this.buffer = parts.pop();
    for (const line of parts) {
      const at = line.indexOf('@@VOICE@@');
      if (at < 0) continue;
      let msg;
      try { msg = JSON.parse(line.slice(at + 9)); } catch (e) { continue; }
      if (msg.type === 'ready') { this.setStatus('listening'); logHeard({ event: 'ready', mode: msg.mode || null }); }
      else if (msg.type === 'status') logHeard({ event: 'status', status: msg.status });
      else if (msg.type === 'error') {
        // Quem decide se liga de novo ou mostra o erro é a saída do processo (logo depois)
        this.errorCode = msg.code || 'failed';
        logHeard({ event: 'error', code: msg.code, message: msg.message });
      }
      else if (msg.type === 'lost') logHeard({ event: 'lost' });
      else if (msg.type === 'heard') {
        let text = '';
        try { text = Buffer.from(String(msg.text || ''), 'base64').toString('utf8'); } catch (e) {}
        this.onHeard({ text, tag: msg.tag, confidence: msg.confidence });
      }
    }
  }

  async onHeard({ text, tag, confidence }) {
    // O texto (que começa com "Ei app/CWU/Chico" e tem as palavras de um comando) vale mesmo com
    // confiança baixa: o Windows marca "baixa" muita frase certa por causa dos coringas da gramática.
    // Só a etiqueta da gramática, sem o texto confirmar, exige confiança média ou alta.
    const sure = !confidence || confidence === 'High' || confidence === 'Medium';
    const cmd = intents.parseIntent(text) || (sure ? intents.fromTag(tag) : null);
    // Chamou o app ("Ei app…") mas não deu para entender o comando: pede para repetir
    const missed = !cmd && (tag === intents.UNKNOWN || intents.hasWake(text));
    logHeard({ text, tag, confidence: confidence || null, command: cmd ? `${cmd.id}${cmd.arg ? '|' + cmd.arg : ''}` : (missed ? 'nao-entendi' : null) });
    if (!cmd) {
      if (missed) {
        const reply = 'Desculpa, não entendi. Pode repetir?';
        this.last = { phrase: String(text || '').replace(/\.\.\./g, '…').trim(), command: null, reply, ok: false, at: new Date().toISOString() };
        this.emit('state', this.snapshot());
        db.events.emit('voice-feedback', { text: reply, ok: false, short: reply });
      }
      return;
    }
    const phrase = String(text || '').replace(/\.\.\./g, '…').trim();
    let result;
    try { result = await require('./voiceCommands').run(cmd, this); }
    catch (e) { result = { ok: false, reply: 'Não consegui executar o comando.' }; }
    this.last = { phrase, command: cmd.id, reply: result.reply, ok: result.ok, at: new Date().toISOString() };
    this.emit('state', this.snapshot());
    db.events.emit('voice-feedback', { text: result.reply, ok: result.ok, sound: result.sound || null });
  }
}

const instance = new VoiceService();
process.on('exit', () => { if (instance.child) { try { instance.child.kill(); } catch (e) {} } });
module.exports = instance;
module.exports.VoiceService = VoiceService;
module.exports.recognizerScript = recognizerScript;
module.exports.elevatedLauncherScript = elevatedLauncherScript;
module.exports.resolveCommand = resolveCommand;
module.exports.parseCommand = intents.parseIntent;
