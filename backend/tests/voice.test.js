const test = require('node:test');
const assert = require('node:assert/strict');
const hotkeys = require('../src/utils/hotkeys');
const voice = require('../src/services/voiceService');
const db = require('../src/database/db');

test('atalhos: normaliza e exige um modificador de verdade', () => {
  assert.equal(hotkeys.normalize('alt+h'), 'Alt+H');
  assert.equal(hotkeys.normalize('Shift + Ctrl + f5'), 'Ctrl+Shift+F5', 'ordem padrão dos modificadores');
  assert.equal(hotkeys.normalize('Win+K'), 'Super+K');
  assert.equal(hotkeys.normalize('H'), null, 'sem modificador');
  assert.equal(hotkeys.normalize('Shift+A'), null, 'só Shift atrapalharia a digitação');
  assert.equal(hotkeys.normalize('Alt+Alt+H'), null);
  assert.equal(hotkeys.normalize('Ctrl+H+J'), null, 'duas teclas principais');
  assert.equal(hotkeys.normalize('Ctrl+Escape'), null, 'tecla não aceita');
});

test('atalhos: só grava quando o Windows aceita e não repete atalho de outra função', () => {
  const saved = { ...db.getSettings() };
  const accepted = [];
  hotkeys.setImpl({ apply: (id, acc) => { if (acc === 'Ctrl+Alt+X') return false; accepted.push([id, acc]); return true; } });
  try {
    let r = hotkeys.set('voice', 'Ctrl+Alt+V');
    assert.equal(r.success, true);
    assert.equal(hotkeys.current('voice'), 'Ctrl+Alt+V');
    r = hotkeys.set('voice', 'Ctrl+Alt+X');
    assert.equal(r.success, false, 'em uso por outro programa');
    assert.match(r.message, /em uso/);
    assert.equal(hotkeys.current('voice'), 'Ctrl+Alt+V', 'mantém o anterior');
    r = hotkeys.set('voice', hotkeys.current('overlay'));
    assert.equal(r.success, false, 'já é o atalho da sobreposição');
    assert.equal(hotkeys.set('constructor', 'Alt+K').success, false);
    r = hotkeys.reset('voice');
    assert.equal(r.success, true);
    assert.equal(hotkeys.current('voice'), 'Alt+H');
  } finally {
    hotkeys.setImpl(null);
    db.updateSettings({ hotkeyVoice: saved.hotkeyVoice, hotkeyOverlay: saved.hotkeyOverlay });
  }
});

const intents = require('../src/services/voiceIntents');
const commands = require('../src/services/voiceCommands');
const P = (t) => intents.parseIntent(t);

test('voz: frases livres com as mesmas palavras-chave viram o mesmo comando', () => {
  const topRight = { id: 'overlay_position', arg: 'top-right' };
  for (const t of [
    'ei app, sobreposição no canto superior direito',
    'ei app mudar a sobreposição para a direita em cima',
    'ei app alinhe a sobreposição à direita superior',
    'ei app joga essa sobreposição lá pra cima na direita',
    'ei app coloca na direita em cima a sobreposição'
  ]) assert.deepEqual(P(t), topRight, t);
  assert.deepEqual(P('ei app sobreposição embaixo no meio'), { id: 'overlay_position', arg: 'bottom-center' });
  assert.deepEqual(P('ei app manda a sobreposição pro canto inferior esquerdo'), { id: 'overlay_position', arg: 'bottom-left' });
});

test('voz: ligar e desligar não se confundem ("desligar" contém "ligar")', () => {
  assert.deepEqual(P('Ei app, ligue a sobreposição!'), { id: 'overlay_on', arg: null });
  assert.deepEqual(P('ei app desliga essa sobreposição'), { id: 'overlay_off', arg: null });
  assert.deepEqual(P('ei app ativa o alto desempenho'), { id: 'power_high', arg: null });
  assert.deepEqual(P('ei app desativa o alto desempenho'), { id: 'power_restore', arg: null });
});

test('voz: o comando mais específico ganha', () => {
  assert.deepEqual(P('ei app tira a temperatura da cpu da sobreposição'), { id: 'overlay_item_off', arg: 'overlayCpuTemp' });
  assert.deepEqual(P('ei app mostra o fps na sobreposição'), { id: 'overlay_item_on', arg: 'overlayFps' });
  assert.deepEqual(P('ei app qual a temperatura da cpu'), { id: 'info_cpu_temp', arg: null });
  assert.deepEqual(P('ei app abrir o boost'), { id: 'navigate', arg: 'boost' });
  assert.deepEqual(P('ei app executa o boost'), { id: 'boost', arg: null });
  assert.deepEqual(P('ei app boost'), { id: 'boost', arg: null });
});

test('voz: cobre as funções do app', () => {
  const cases = {
    'ei app execute game booster': 'boost',
    'ei app limpa a memória ram': 'memory_clean',
    'ei app apaga os arquivos temporários': 'temp_clean',
    'ei app analisa o disco': 'disk_analyze',
    'ei app faz a limpeza do disco': 'disk_clean',
    'ei app deixa a sobreposição maior': 'overlay_bigger',
    'ei app diminui a sobreposição': 'overlay_smaller',
    'ei app sobreposição mais transparente': 'overlay_more_transparent',
    'ei app deixa a sobreposição mais opaca': 'overlay_less_transparent',
    'ei app coloca a sobreposição na horizontal': 'overlay_layout',
    'ei app quero posicionar a sobreposição': 'overlay_edit',
    'ei app restaura o plano de energia': 'power_restore',
    'ei app desliga a telemetria': 'telemetry_off',
    'ei app liga o modo de jogo': 'tweak_on',
    'ei app desativa a aceleração do mouse': 'mouse_accel_off',
    'ei app coloca o monitor na taxa máxima': 'monitor_max',
    'ei app desliga a game bar': 'gamebar_off',
    'ei app desativa a suspensão seletiva': 'usb_suspend_off',
    'ei app cria um ponto de restauração': 'restore_point',
    'ei app verifica os drivers': 'drivers_scan',
    'ei app procura atualizações': 'updates_check',
    'ei app exporta o relatório': 'report_export',
    'ei app muda o tema para azul': 'theme',
    'ei app troca o idioma para inglês': 'language',
    'ei app vai para os logs': 'navigate',
    'ei app minimiza o app': 'hide_app',
    'ei app quanto de memória está em uso': 'info_ram',
    'ei app qual o fps': 'info_fps',
    'ei app quanto espaço livre tem no disco': 'info_disk_free',
    'ei app pare de ouvir': 'voice_off',
    'ei app ajuda': 'help',
    'ei app você me escuta': 'ping',
    'ei app tá me ouvindo': 'ping',
    'ei app está aí': 'ping',
    'ei app consegue me ouvir': 'ping',
    'ei app teste': 'ping'
  };
  for (const [t, id] of Object.entries(cases)) assert.equal(P(t)?.id, id, t);
});

test('voz: sem "Ei app" ou fora do que o app faz, nada acontece', () => {
  assert.equal(P('ligue a sobreposição'), null);
  assert.equal(P('ei app faça um bolo de cenoura'), null);
  assert.equal(P(''), null);
});

test('voz: toda intenção tem execução e a gramática gerada tem todas as palavras', () => {
  const ids = new Set(intents.INTENTS.map(i => i.id));
  const src = require('fs').readFileSync(require.resolve('../src/services/voiceCommands'), 'utf8');
  for (const id of ids) assert.ok(src.includes(`case '${id}'`), `voiceCommands não executa "${id}"`);
  const g = intents.buildGrammar();
  assert.match(g, /<ruleref special="GARBAGE"\/>/);
  assert.match(g, /xml:lang="pt-BR"/);
  assert.equal((g.match(/<tag>out\.cmd="/g) || []).length, intents.INTENTS.reduce((n, i) => n + i.seqs.length, 0) + 1); // + o caminho "não entendi"
  assert.match(g, /weight="0.05"><ruleref special="GARBAGE"\/><tag>out\.cmd="unknown\|";/);
  for (const it of intents.INTENTS) assert.deepEqual(intents.fromTag(`${it.id}|${it.arg || ''}`), { id: it.id, arg: it.arg });
});

test('voz: etiqueta da gramática tem prioridade; sem ela, o texto é interpretado', () => {
  assert.deepEqual(voice.resolveCommand({ tag: 'overlay_position|top-right', text: 'qualquer coisa' }), { id: 'overlay_position', arg: 'top-right' });
  assert.deepEqual(voice.resolveCommand({ tag: '', text: 'ei app ... sobreposição ... esquerda ... baixo' }), { id: 'overlay_position', arg: 'bottom-left' });
  assert.equal(voice.resolveCommand({ tag: 'inexistente|x', text: 'nada' }), null);
  // o texto ganha da etiqueta: o reconhecedor pode ter seguido o caminho menos específico
  assert.deepEqual(voice.resolveCommand({ tag: 'boost|', text: 'ei app abrir o boost' }), { id: 'navigate', arg: 'boost' });
});

test('voz: o script do reconhecedor carrega a gramática e termina com linha em branco', () => {
  const script = voice.recognizerScript("C:\\Temp\\cwu 'teste'.grxml");
  assert.ok(!script.includes("'teste'"), 'caminho vai em base64');
  assert.match(script, /SpeechRecognitionGrammarFileConstraint/);
  assert.match(script, /pt-BR/);
  assert.ok(/\}\r?\n\r?\n$/.test(script), 'sem a linha em branco o PowerShell (stdin) não executa o bloco try');
});

test('voz: "Ei app, ligue a sobreposição" mostra a sobreposição e responde', async () => {
  const seen = [];
  const onSet = (v) => seen.push(v);
  const onFeedback = (f) => seen.push(f.text);
  db.events.on('overlay-set', onSet);
  db.events.on('voice-feedback', onFeedback);
  try {
    await voice.onHeard({ text: 'ei app liga a sobreposição', tag: '' });
    assert.deepEqual(seen, [true, 'Sobreposição ligada.']);
    assert.equal(voice.snapshot().last.command, 'overlay_on');
  } finally {
    db.events.off('overlay-set', onSet);
    db.events.off('voice-feedback', onFeedback);
  }
});

test('voz: ações de tela entram na fila só uma vez', async () => {
  const before = voice.uiSeq;
  await commands.run({ id: 'navigate', arg: 'disks' }, voice);
  const acts = voice.uiSince(before);
  assert.equal(acts.length, 1);
  assert.deepEqual([acts[0].type, acts[0].tab, acts[0].group, acts[0].view], ['navigate', 'perf', 'perf', 'disks']);
  assert.equal(voice.uiSince(voice.uiSeq).length, 0);
});

test('voz: tamanho e transparência da sobreposição ficam nos limites', async () => {
  const saved = { overlayScale: db.getSettings().overlayScale, overlayOpacity: db.getSettings().overlayOpacity };
  try {
    db.updateSettings({ overlayScale: 190, overlayOpacity: 25 });
    await commands.run({ id: 'overlay_bigger' }, voice);
    assert.equal(db.getSettings().overlayScale, 200);
    await commands.run({ id: 'overlay_more_transparent' }, voice);
    assert.equal(db.getSettings().overlayOpacity, 20);
  } finally {
    db.updateSettings(saved);
  }
});

test('voz: com o app como administrador, o reconhecedor roda como usuário comum por tarefa agendada', () => {
  const rec = voice.recognizerScript('C:\Temp\g.grxml', { outFile: "C:\Temp\o 'x'.out", watchPid: '__CWU_WATCH_PID__' });
  assert.match(rec, /AppendAllText/);
  assert.match(rec, /\$watchPid = '__CWU_WATCH_PID__'/);
  assert.ok(!rec.includes("'x'"), 'caminho vai em base64');
  const launcher = voice.elevatedLauncherScript('C:\Temp\r.ps1', 'C:\Temp\o.out', rec);
  assert.match(launcher, /-RunLevel Limited/);
  assert.match(launcher, /Replace\('__CWU_WATCH_PID__', \[string\]\$PID\)/);
  assert.match(launcher, /Unregister-ScheduledTask/);
  assert.ok(/\}\r?\n\r?\n$/.test(launcher), 'linha em branco no fim (stdin)');
});

test('voz: "Ei app" com algo que não é comando pede para repetir; sem "Ei app" fica calado', async () => {
  const said = [];
  const onFeedback = (f) => said.push(f.text);
  db.events.on('voice-feedback', onFeedback);
  try {
    await voice.onHeard({ text: 'ei app faça um bolo de cenoura', tag: '', confidence: 'Medium' });
    await voice.onHeard({ text: 'ei app ...', tag: 'unknown|', confidence: 'Low' });
    await voice.onHeard({ text: 'conversa qualquer', tag: '', confidence: 'Medium' });
    assert.deepEqual(said, ['Desculpa, não entendi. Pode repetir?', 'Desculpa, não entendi. Pode repetir?']);
  } finally {
    db.events.off('voice-feedback', onFeedback);
  }
});

test('voz: janela do app (fechar fica nos ícones ocultos; encerrar sai de vez)', () => {
  const cases = {
    'ei app minimiza': 'hide_app',
    'ei app minimizar o aplicativo': 'hide_app',
    'ei app maximiza a janela': 'open_app',
    'ei app maximize o app': 'open_app',
    'ei app deixa em tela cheia': 'window_maximize',
    'ei app deixe o app em tela cheia': 'window_maximize',
    'ei app coloca o aplicativo em tela inteira': 'window_maximize',
    'ei app volta o tamanho normal': 'window_restore',
    'ei app fecha o app': 'window_close',
    'ei app fechar': 'window_close',
    'ei app encerra o app': 'app_quit',
    'ei app sair do aplicativo': 'app_quit',
    'ei app fecha a sobreposição': 'overlay_off',
    'ei app abre o app': 'open_app',
    'ei app mostra o aplicativo': 'open_app',
    'ei app traz a janela de volta': 'open_app',
    'ei app volta o app': 'open_app'
  };
  for (const [t, id] of Object.entries(cases)) assert.equal(P(t)?.id, id, t);
});

test('voz: navegar pelas abas e seções', () => {
  const nav = {
    'ei app abre a memória ram': 'ram',
    'ei app vai para os ajustes do windows': 'tweaks',
    'ei app abre a prioridade de processos': 'priority',
    'ei app abre o monitor': 'monitor',
    'ei app abrir os erros do windows': 'win_errors',
    'ei app abre o histórico do app': 'app_history',
    'ei app abre o histórico de versões': 'versions',
    'ei app abre as configurações da sobreposição': 'overlay_settings',
    'ei app abre as configurações': 'settings',
    'ei app abre as preferências': 'prefs',
    'ei app abre os temas': 'themes',
    'ei app vai para os logs': 'logs'
  };
  for (const [t, page] of Object.entries(nav)) assert.deepEqual(P(t), { id: 'navigate', arg: page }, t);
  assert.equal(P('ei app próxima aba')?.id, 'tab_next');
  assert.equal(P('ei app vai para a aba seguinte')?.id, 'tab_next');
  assert.equal(P('ei app aba anterior')?.id, 'tab_prev');
  assert.equal(P('ei app voltar')?.id, 'tab_back');
  assert.equal(P('ei app volta o plano de energia')?.id, 'power_restore');
  // toda página da voz tem destino na tela
  for (const [page] of intents.PAGES) assert.ok(commands.PAGE_TARGETS[page], page);
});

test('voz: alertas sonoros são gerados pelo app (WAV válido, um som diferente para cada situação)', () => {
  const sounds = require('../src/utils/sounds');
  assert.deepEqual(Object.keys(sounds.SOUNDS).sort(), ['error', 'listening', 'off', 'ok', 'on']);
  const wavs = Object.values(sounds.SOUNDS).map(seg => sounds.toneWav(seg));
  for (const w of wavs) {
    assert.equal(w.toString('ascii', 0, 4), 'RIFF');
    assert.equal(w.readUInt32LE(40), w.length - 44);
    assert.ok(w.length > 44 + 2000, 'tem áudio');
  }
  assert.equal(new Set(wavs.map(w => w.toString('base64'))).size, wavs.length, 'sons distintos');
  // Um processo de áudio sempre pronto: um caminho por linha
  const tts = require('../src/utils/tts');
  assert.ok(tts.requestLine('C:/x/a.wav').endsWith('\n'));
  assert.match(tts.workerScript(), /\$player\.Stop\(\)/, 'som novo interrompe o anterior');
  assert.doesNotMatch(tts.workerScript(), /System\.Speech|SpeechSynthesis/, 'sem vozes do Windows');
});

test('voz: pacote de vozes (Piper) — sem ele o app não fala; arquivos e textos', () => {
  const pack = require('../src/services/voicePack');
  assert.equal(pack.ENGINE.url, 'https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip');
  const faber = pack.VOICES.find(v => v.id === 'faber');
  assert.equal(pack.voiceFiles(faber).url, 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/pt/pt_BR/faber/medium/pt_BR-faber-medium.onnx');
  assert.equal(pack.speakable('A CPU está a 54 °C\ne 30% de uso.'), 'A cê pê u está a 54 graus e 30 por cento de uso.');
  if (!pack.status().installed) {
    assert.equal(require('../src/utils/tts').canSpeak(), false);
    assert.equal(pack.activeVoice(), null);
  }
});

test('voz: "você me escuta?" e "pare de ouvir" pedem os alertas próprios', async () => {
  assert.equal((await commands.run({ id: 'ping' }, voice)).sound, 'listening');
  const r = await commands.run({ id: 'voice_off' }, { stop() {} });
  assert.equal(r.sound, 'off');
});

test('voz: escuta contínua (sem buracos entre as frases), com a escuta frase a frase de reserva', () => {
  const script = voice.recognizerScript('C:\Temp\g.grxml');
  assert.match(script, /ContinuousRecognitionSession/);
  assert.match(script, /CompileAssemblyFromSource/);
  assert.match(script, /RecognizeAsync\(\)/, 'reserva frase a frase');
  assert.match(script, /PriorityClass = 'AboveNormal'/);
});

test('voz: chama por "Ei app", "Ei CWU" ou "Ei Chico"', () => {
  const on = { id: 'overlay_on', arg: null };
  for (const t of ['ei app liga a sobreposição', 'Ei CWU, liga a sobreposição', 'ei c w u liga a sobreposição', 'ei cê dáblio u liga a sobreposição',
    'Ei Chico, liga a sobreposição', 'oi chico liga a sobreposição', 'hey chico liga a sobreposição']) assert.deepEqual(P(t), on, t);
  assert.equal(P('ei chico abre o app')?.id, 'open_app');
  assert.equal(P('chico liga a sobreposição'), null);
  assert.equal(intents.hasWake('ei chico faz um café'), true);
});

test('voz: frase certa com confiança baixa vale; só a etiqueta, sem o texto confirmar, não', async () => {
  const seen = [];
  const onSet = (v) => seen.push(v);
  db.events.on('overlay-set', onSet);
  try {
    await voice.onHeard({ text: 'ei app ... liga ... sobreposição ...', tag: '', confidence: 'Low' });
    assert.deepEqual(seen, [true]);
    await voice.onHeard({ text: 'ei app ...', tag: 'overlay_on|', confidence: 'Low' });
    assert.deepEqual(seen, [true], 'etiqueta sozinha com confiança baixa é ignorada');
  } finally {
    db.events.off('overlay-set', onSet);
  }
});

test('voz: cada sessão de escuta usa arquivos próprios (desligar e ligar rápido não apaga os da nova)', () => {
  const a = voice.grammarFile();
  const b = voice.grammarFile();
  try { assert.notEqual(a, b); } finally { for (const f of [a, b]) { try { require('fs').unlinkSync(f); } catch (e) {} } }
  const launcher = voice.elevatedLauncherScript('C:/t/r.ps1', 'C:/t/o.out', 'x');
  assert.match(launcher, /ReadToEnd\(\)/, 'lê só linhas completas');
  assert.match(launcher, /type = 'lost'/, 'avisa se o reconhecedor morreu');
  assert.match(voice.recognizerScript('C:/t/g.grxml', { outFile: 'C:/t/o.out' }), /for \(\$i = 0; \$i -lt 20/, 'tenta gravar de novo');
});

test('bandeja: ponto colorido no canto do ícone conforme o estado da voz', () => {
  const { paintDot, COLORS } = require('../src/utils/trayDot');
  const w = 32, h = 32;
  const base = Buffer.alloc(w * h * 4); // ícone transparente
  const px = (buf, x, y) => [...buf.slice((y * w + x) * 4, (y * w + x) * 4 + 4)];
  const green = paintDot(base, w, h, 'listening');
  const c = px(green, 25, 25); // perto do centro do ponto
  assert.deepEqual(c, [COLORS.listening[2], COLORS.listening[1], COLORS.listening[0], 255], 'BGRA verde e opaco');
  assert.deepEqual(px(green, 2, 2), [0, 0, 0, 0], 'o resto do ícone não muda');
  assert.notDeepEqual(px(paintDot(base, w, h, 'error'), 25, 25), c);
  assert.deepEqual(paintDot(base, w, h, 'desconhecido'), base, 'sem estado, sem ponto');
});

test('voz: Whisper — arquivos fixos, captura em C# e frases como o Whisper escreve', () => {
  const pack = require('../src/services/voicePack');
  assert.equal(pack.WHISPER.url, 'https://github.com/ggml-org/whisper.cpp/releases/download/b5454/whisper-bin-x64.zip');
  assert.equal(pack.WHISPER.model, 'ggml-base-q5_1.bin');
  const src = require('fs').readFileSync(require.resolve('../src/native/cwu-mic.cs'), 'utf8');
  assert.match(src, /waveInOpen/);
  assert.match(src, /RATE = 16000/, 'formato do Whisper');
  // "Ei" escrito como "E" ou "Em", e palavras quase iguais
  assert.equal(P('E CWU, abre memória RAM.')?.id, 'navigate');
  assert.equal(P('Em app, executo boost.')?.id, 'boost');
  assert.deepEqual(P('Ei app, subeposição no canto superior direito.'), { id: 'overlay_position', arg: 'top-right' });
  // tolerância só em palavras longas: curtas continuam exatas
  assert.equal(intents.sameWord('posiciono', 'posiciona'), true);
  assert.equal(intents.sameWord('ligar', 'desligar'), false);
  assert.equal(intents.sameWord('maximizar', 'minimizar'), false);
  assert.equal(P('ei app minimiza')?.id, 'hide_app');
});

test('voz: Whisper — fila curta de falas (as antigas caem se a pessoa falar muito seguido)', async () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const files = [1, 2, 3, 4].map(i => { const f = path.join(os.tmpdir(), `cwu-fila-${process.pid}-${i}.wav`); fs.writeFileSync(f, 'x'); return f; });
  const w = { queue: [], busy: true, ready: true, port: 1 }; // ocupado: só enfileira
  for (const f of files) await voice.transcribe(w, f);
  assert.deepEqual(w.queue, files.slice(2), 'fica com as 2 mais recentes');
  assert.equal(fs.existsSync(files[0]), false, 'as antigas são apagadas');
  for (const f of files) { try { fs.unlinkSync(f); } catch (e) {} }
});
