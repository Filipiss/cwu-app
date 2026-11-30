const test = require('node:test');
const assert = require('node:assert/strict');
const { buildRelaunchTarget, buildInnerScript } = require('../src/services/elevationService');

test('modo servidor: reabre o node com server.js na pasta do backend (caminho com espaços)', () => {
  const t = buildRelaunchTarget({ isElectron: false, execPath: 'C:\\Program Files\\nodejs\\node.exe', argv: [], serverPath: 'D:\\Projetos\\Projetos Pessoais\\CWU app\\backend\\server.js' });
  assert.deepEqual(t, { exe: 'C:\\Program Files\\nodejs\\node.exe', args: ['server.js'], cwd: 'D:\\Projetos\\Projetos Pessoais\\CWU app\\backend' });
});

test('Electron em desenvolvimento: mesmo executável e argumentos', () => {
  const t = buildRelaunchTarget({ isElectron: true, execPath: 'C:\\x\\electron.exe', argv: ['C:\\x\\electron.exe', '.'], cwd: 'D:\\app\\backend' });
  assert.deepEqual(t, { exe: 'C:\\x\\electron.exe', args: ['.'], cwd: 'D:\\app\\backend' });
});

test('Electron portátil: reabre o .exe original, não a cópia temporária', () => {
  const t = buildRelaunchTarget({ isElectron: true, portableExe: 'D:\\Downloads\\CWU App.exe', execPath: 'C:\\Temp\\x\\CWU App.exe', argv: [] });
  assert.equal(t.exe, 'D:\\Downloads\\CWU App.exe');
  assert.equal(t.cwd, 'D:\\Downloads');
});

test('script interno recebe os dados em base64 (sem injeção) e põe aspas nos argumentos', () => {
  const script = buildInnerScript({ exe: "C:\\a'; Remove-Item C:\\ -Recurse #", args: ['x y'], cwd: 'C:\\' });
  assert.ok(!script.includes('Remove-Item'), 'conteúdo não aparece literal no script');
  assert.match(script, /\[char\]34/);
  assert.match(script, /Start-Sleep -Seconds 2/);
});

test('administrador sem aviso: tarefa agendada com privilégio máximo que abre este mesmo app', () => {
  const elev = require('../src/services/elevationService');
  const target = { exe: 'C:\Program Files\CWU App\CWU App.exe', args: [], cwd: 'C:\Program Files\CWU App' };
  const script = elev.buildTaskScript(target);
  assert.equal(elev.TASK_NAME, 'CWU-App-Admin');
  assert.match(script, /-RunLevel Highest/);
  assert.match(script, /-LogonType Interactive/);
  assert.match(script, /conhost\.exe/);
  assert.ok(script.includes(`-Description '${elev.targetMark(target)}'`), 'marca do alvo na descrição');
  assert.ok(!script.includes('Program Files'), 'o caminho vai codificado');
  // Mesmo alvo, mesma marca; outro caminho (app reinstalado em outra pasta), marca diferente
  assert.equal(elev.targetMark(target), elev.targetMark({ ...target }));
  assert.notEqual(elev.targetMark(target), elev.targetMark({ ...target, exe: 'D:\CWU\CWU App.exe' }));
});
