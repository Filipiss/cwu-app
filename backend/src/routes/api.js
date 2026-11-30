// backend/src/routes/api.js
const specsController = require('../controllers/specsController');
const diskHealthService = require('../services/diskHealthService');
const driverController = require('../controllers/driverController');
const logsController = require('../controllers/logsController');
const boostController = require('../controllers/boostController');
const settingsController = require('../controllers/settingsController');
const versionController = require('../controllers/versionController');
const wingetController = require('../controllers/wingetController');
const restorePointService = require('../services/restorePointService');
const reportService = require('../services/reportService');
const processService = require('../services/processService');
const monitorService = require('../services/monitorService');
const startupService = require('../services/startupService');
const tweaksService = require('../services/tweaksService');
const securityService = require('../services/securityService');
const competitiveService = require('../services/competitiveService');
const elevationService = require('../services/elevationService');

/**
 * Tabela de rotas da API
 */
const routes = [
  // System Specs
  { method: 'GET', path: '/api/specs', handler: (req, res) => specsController.getSpecs(req, res) },
  { method: 'GET', path: '/api/specs/disks', handler: async (req, res) => res.json({ success: true, data: await diskHealthService.getDiskHealth() }) },
  { method: 'GET', path: '/api/cleanup/analyze', handler: async (req, res) => res.json({ success: true, data: await require('../services/cleanupService').analyze() }) },
  { method: 'POST', path: '/api/cleanup/run', handler: async (req, res) => res.json({ success: true, data: await require('../services/cleanupService').clean(req.body || {}) }) },
  { method: 'GET', path: '/api/specs/volumes', handler: async (req, res) => res.json({ success: true, data: await diskHealthService.getVolumes() }) },

  // Driver Scanner & Catalogs
  { method: 'GET', path: '/api/drivers/scan', handler: (req, res) => driverController.scan(req, res) },
  { method: 'GET', path: '/api/drivers/outdated', handler: (req, res) => driverController.getOutdated(req, res) },
  { method: 'GET', path: '/api/software/essential', handler: (req, res) => driverController.getEssentialSoftwares(req, res) },

  // Logs & Histórico de Atualizações
  { method: 'GET', path: '/api/logs', handler: (req, res) => logsController.getLogs(req, res) },
  { method: 'GET', path: '/api/logs/updates', handler: (req, res) => logsController.getUpdateLogs(req, res) },
  { method: 'POST', path: '/api/logs/revert', handler: (req, res) => logsController.revertUpdate(req, res) },
  { method: 'POST', path: '/api/logs/record', handler: (req, res) => logsController.recordUpdate(req, res) },
  { method: 'POST', path: '/api/logs/clear', handler: (req, res) => logsController.clearUpdateLogs(req, res) },

  // Boost Gamer Demo
  { method: 'GET', path: '/api/boost/status', handler: (req, res) => boostController.getStatus(req, res) },
  { method: 'POST', path: '/api/boost/optimize', handler: (req, res) => boostController.runOptimization(req, res) },

  // Settings & History
  { method: 'GET', path: '/api/settings', handler: (req, res) => settingsController.getSettings(req, res) },
  { method: 'POST', path: '/api/settings', handler: (req, res) => settingsController.updateSettings(req, res) },
  { method: 'GET', path: '/api/history', handler: (req, res) => settingsController.getScanHistory(req, res) },

  // Instalação em lote (winget)
  { method: 'GET', path: '/api/winget/status', handler: wingetController.status },
  { method: 'POST', path: '/api/winget/install', handler: wingetController.install },
  { method: 'GET', path: '/api/winget/job', handler: wingetController.job },
  { method: 'POST', path: '/api/winget/cancel', handler: wingetController.cancel },

  // Ponto de restauração manual
  { method: 'POST', path: '/api/system/restore-point', handler: async (req, res) => res.json({ success: true, data: await restorePointService.create('CWU App') }) },

  // Relatório HTML para download
  { method: 'GET', path: '/api/report', handler: async (req, res) => {
    const html = await reportService.buildHtml();
    const stamp = new Date().toISOString().slice(0, 10);
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': `attachment; filename="relatorio-cwu-${stamp}.html"`
    });
    res.end(html);
  } },

  // Prioridade de processos
  { method: 'GET', path: '/api/processes', handler: async (req, res) => res.json({ success: true, data: await processService.list() }) },
  { method: 'POST', path: '/api/processes/priority', handler: async (req, res) => res.json({ success: true, data: await processService.setPriority(req.body || {}) }) },
  { method: 'POST', path: '/api/processes/priority/remove', handler: async (req, res) => res.json({ success: true, data: await processService.removePersistent((req.body || {}).exe) }) },

  // Performance: monitor, inicialização, ajustes do Windows e diagnóstico de RAM
  // Sobreposição: o Electron escuta este evento e mostra/esconde a janela (mesmo que Alt+I)
  // A sobreposição informa o próprio tamanho (depende de layout, escala e linhas) e pede para salvar a posição livre
  { method: 'POST', path: '/api/overlay/size', handler: (req, res) => {
    const w = Number(req.body && req.body.width); const h = Number(req.body && req.body.height);
    if (w > 0 && w < 4000 && h > 0 && h < 4000) require('../database/db').events.emit('overlay-size', { width: w, height: h });
    res.json({ success: true });
  } },
  { method: 'POST', path: '/api/overlay/edit', handler: (req, res) => { require('../database/db').events.emit('overlay-edit'); res.json({ success: true }); } },
  { method: 'POST', path: '/api/overlay/save-position', handler: (req, res) => { require('../database/db').events.emit('overlay-save-position'); res.json({ success: true }); } },
  { method: 'POST', path: '/api/overlay/cancel-edit', handler: (req, res) => { require('../database/db').events.emit('overlay-cancel-edit'); res.json({ success: true }); } },
  { method: 'POST', path: '/api/overlay/toggle', handler: (req, res) => { require('../database/db').events.emit('overlay-toggle'); res.json({ success: true }); } },
  // Atualização automática (versão instalada): o Electron baixa e aplica; aqui só repassa
  // Atualização: estado do app (suporte e volta de versão) + o download com pausar/parar/retomar
  { method: 'GET', path: '/api/update/status', handler: (req, res) => res.json({ success: true, data: { ...require('../utils/updateState').get(), download: require('../services/updateDownloader').snapshot() } }) },
  { method: 'POST', path: '/api/update/download', handler: async (req, res) => {
    const version = req.body && req.body.version ? String(req.body.version) : undefined;
    if (version && !/^\d+\.\d+\.\d+$/.test(version)) return res.json({ success: false, error: 'Versão inválida.' });
    res.json({ success: true, data: await require('../services/updateDownloader').start(version) });
  } },
  { method: 'POST', path: '/api/update/pause', handler: (req, res) => res.json({ success: true, data: require('../services/updateDownloader').pause() }) },
  { method: 'POST', path: '/api/update/stop', handler: (req, res) => res.json({ success: true, data: require('../services/updateDownloader').stop() }) },
  { method: 'POST', path: '/api/update/resume', handler: async (req, res) => res.json({ success: true, data: await require('../services/updateDownloader').resume() }) },
  // Atalhos globais personalizáveis e comandos de voz
  { method: 'GET', path: '/api/hotkeys', handler: (req, res) => res.json({ success: true, data: require('../utils/hotkeys').list() }) },
  { method: 'POST', path: '/api/hotkeys/set', handler: (req, res) => {
    const b = req.body || {};
    res.json({ success: true, data: require('../utils/hotkeys').set(String(b.id || ''), String(b.accelerator || '')) });
  } },
  { method: 'POST', path: '/api/hotkeys/reset', handler: (req, res) => res.json({ success: true, data: require('../utils/hotkeys').reset(String((req.body || {}).id || '')) }) },
  { method: 'GET', path: '/api/voice/ui', handler: (req, res) => {
    const voice = require('../services/voiceService');
    const after = Number(new URL(req.url, 'http://x').searchParams.get('after')) || 0;
    res.json({ success: true, data: { seq: voice.uiSeq, actions: voice.uiSince(after) } });
  } },
  // Pacote de vozes (Piper): baixar, cancelar, remover e ouvir; e os alertas sonoros
  { method: 'GET', path: '/api/voice/pack', handler: (req, res) => res.json({ success: true, data: require('../services/voicePack').status() }) },
  { method: 'POST', path: '/api/voice/pack/install', handler: (req, res) => res.json({ success: true, data: require('../services/voicePack').install(String((req.body || {}).voice || '')) }) },
  { method: 'POST', path: '/api/voice/whisper/install', handler: (req, res) => res.json({ success: true, data: require('../services/voicePack').installWhisper() }) },
  { method: 'POST', path: '/api/voice/whisper/remove', handler: (req, res) => res.json({ success: true, data: require('../services/voicePack').removeWhisper() }) },
  { method: 'POST', path: '/api/voice/pack/cancel', handler: (req, res) => res.json({ success: true, data: require('../services/voicePack').cancel() }) },
  { method: 'POST', path: '/api/voice/pack/remove', handler: async (req, res) => res.json({ success: true, data: await require('../services/voicePack').remove((req.body || {}).voice || null) }) },
  { method: 'POST', path: '/api/voice/preview', handler: async (req, res) => {
    const b = req.body || {};
    const spoken = await require('../utils/tts').speak('Olá! É assim que eu vou responder aos seus comandos.', { voice: String(b.voice || ''), rate: Number(b.rate) || 100 });
    res.json({ success: true, data: { spoken } });
  } },
  { method: 'POST', path: '/api/voice/sound', handler: (req, res) => {
    const name = String((req.body || {}).name || '');
    if (require('../utils/sounds').SOUNDS[name]) require('../utils/tts').play(name);
    res.json({ success: true });
  } },
  { method: 'GET', path: '/api/voice/status', handler: (req, res) => res.json({ success: true, data: require('../services/voiceService').snapshot() }) },
  { method: 'POST', path: '/api/voice/toggle', handler: (req, res) => {
    // No app, o Electron liga/desliga (e avisa na tela); sem ele, o próprio serviço alterna
    const db = require('../database/db');
    const voice = require('../services/voiceService');
    if (db.events.listenerCount('voice-toggle') > 0) db.events.emit('voice-toggle');
    else voice.toggle();
    res.json({ success: true, data: voice.snapshot() });
  } },
  { method: 'POST', path: '/api/update/install', handler: (req, res) => { require('../database/db').events.emit('update-install'); res.json({ success: true }); } },
  // Voltar para uma versão anterior (lista vem do GitHub; quem instala é o Electron)
  { method: 'GET', path: '/api/update/versions', handler: async (req, res) => {
    try { res.json({ success: true, data: await require('../services/rollbackService').listVersions() }); }
    catch (e) { res.json({ success: false, error: 'Não foi possível consultar as versões no GitHub.' }); }
  } },
  { method: 'POST', path: '/api/update/rollback', handler: (req, res) => {
    const version = String((req.body && req.body.version) || '');
    if (!/^\d+\.\d+\.\d+$/.test(version)) return res.json({ success: false, error: 'Versão inválida.' });
    require('../database/db').events.emit('rollback-install', version);
    res.json({ success: true });
  } },
  { method: 'GET', path: '/api/fps', handler: async (req, res) => {
    const data = await require('../services/fpsService').snapshot();
    // Jogo em tela cheia exclusiva: a sobreposição não aparece por cima; o app avisa o usuário
    if (data.exclusive && data.app) require('../database/db').events.emit('overlay-exclusive', data.app);
    res.json({ success: true, data });
  } },
  { method: 'GET', path: '/api/monitor', handler: (req, res) => res.json({ success: true, data: monitorService.snapshot() }) },
  { method: 'GET', path: '/api/startup', handler: async (req, res) => res.json({ success: true, data: await startupService.list() }) },
  { method: 'POST', path: '/api/startup/toggle', handler: async (req, res) => res.json({ success: true, data: await startupService.toggle(req.body || {}) }) },
  { method: 'GET', path: '/api/tweaks', handler: async (req, res) => res.json({ success: true, data: await tweaksService.getStatus() }) },
  { method: 'POST', path: '/api/tweaks/set', handler: async (req, res) => res.json({ success: true, data: await tweaksService.set(req.body || {}) }) },
  { method: 'GET', path: '/api/ram-diagnostic', handler: async (req, res) => res.json({ success: true, data: await tweaksService.ramDiagnostic() }) },

  // Segurança: triagem de processos suspeitos
  { method: 'GET', path: '/api/security/scan', handler: async (req, res) => res.json({ success: true, data: await securityService.scanProcesses() }) },

  // Competitivo: latência, mira e conexão
  { method: 'GET', path: '/api/competitive', handler: async (req, res) => res.json({ success: true, data: await competitiveService.getStatus() }) },
  { method: 'GET', path: '/api/competitive/network', handler: async (req, res) => res.json({ success: true, data: await competitiveService.networkTest() }) },
  { method: 'POST', path: '/api/competitive/display', handler: async (req, res) => res.json({ success: true, data: await competitiveService.setRefreshRate(req.body || {}) }) },
  { method: 'POST', path: '/api/competitive/mouse-accel', handler: async (req, res) => res.json({ success: true, data: await competitiveService.setMouseAcceleration(req.body || {}) }) },
  { method: 'POST', path: '/api/competitive/mouse-speed', handler: async (req, res) => res.json({ success: true, data: await competitiveService.setMouseSpeed(req.body || {}) }) },
  { method: 'POST', path: '/api/competitive/gamebar', handler: async (req, res) => res.json({ success: true, data: await competitiveService.setGameBarOverlay(req.body || {}) }) },
  { method: 'POST', path: '/api/competitive/ultimate', handler: async (req, res) => res.json({ success: true, data: await competitiveService.setPowerPlan(req.body || {}) }) },
  { method: 'POST', path: '/api/competitive/usb-suspend', handler: async (req, res) => res.json({ success: true, data: await competitiveService.setUsbSelectiveSuspend(req.body || {}) }) },
  { method: 'POST', path: '/api/competitive/adapter', handler: async (req, res) => res.json({ success: true, data: await competitiveService.setAdapterPowerSaving(req.body || {}) }) },

  // Permissão de administrador
  { method: 'GET', path: '/api/system/elevation', handler: async (req, res) => res.json({ success: true, data: await elevationService.status() }) },
  { method: 'POST', path: '/api/system/relaunch-admin', handler: async (req, res) => res.json({ success: true, data: await elevationService.relaunchAsAdmin() }) },

  // Versioning
  { method: 'GET', path: '/api/version', handler: (req, res) => versionController.getInfo(req, res) },
  { method: 'GET', path: '/api/version/check', handler: (req, res) => versionController.checkUpdate(req, res) }
];

module.exports = routes;
