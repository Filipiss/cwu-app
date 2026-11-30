// frontend/scripts/modules/hotkeys.js
/**
 * Configurações › Preferências: atalhos personalizáveis e comandos de voz.
 * "Alterar" grava a próxima combinação de teclas (Esc cancela). O app só aceita se o Windows
 * deixar registrar (não pode estar em uso por outro programa).
 */
const HotkeysModule = {
  capturing: null,   // id do atalho sendo gravado
  voiceTimer: null,

  init() {
    document.getElementById('hotkeys-list')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-hotkey]');
      if (!btn) return;
      if (btn.dataset.op === 'change') this.startCapture(btn.dataset.hotkey, btn);
      else if (btn.dataset.op === 'reset') this.reset(btn.dataset.hotkey);
    });
    document.getElementById('btn-voice-toggle')?.addEventListener('click', () => this.toggleVoice());
    document.addEventListener('keydown', (e) => this.onKey(e), true);
    this.load();
    this.loadVoice();
    this.loadPack();
    document.querySelectorAll('.js-voice-sound').forEach(btn => btn.addEventListener('click', () => {
      API.request('/api/voice/sound', { method: 'POST', body: JSON.stringify({ name: btn.dataset.sound }) }).catch(() => {});
    }));
    document.getElementById('setting-voice-name')?.addEventListener('change', (e) => this.chooseVoice(e.target.value));
    this.watchVoiceUi();
    this.trackTabs();
    document.getElementById('btn-voice-preview')?.addEventListener('click', () => {
      API.request('/api/voice/preview', {
        method: 'POST',
        body: JSON.stringify({ voice: document.getElementById('setting-voice-name')?.value || '', rate: Number(document.getElementById('setting-voice-rate')?.value) || 100 })
      }).then(r => { if (!(r.data || {}).spoken) App.showToast(this.t('Não foi possível tocar a voz. Tente baixar o pacote de novo.'), 'warning', 6000); }).catch(() => {});
    });
    // Atualiza o estado da voz enquanto a aba de configurações está aberta
    this.voiceTimer = setInterval(() => {
      const card = document.getElementById('voice-card');
      if (card && card.offsetParent && !document.hidden) this.loadVoice();
    }, 1500);
  },

  esc(v) { return String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); },
  kbd(acc) { return String(acc).split('+').map(k => `<kbd class="c-kbd">${this.esc(k === 'Super' ? 'Win' : k)}</kbd>`).join('<span class="c-kbd__plus">+</span>'); },

  async load() {
    const box = document.getElementById('hotkeys-list');
    if (!box) return;
    let d;
    try { d = (await API.request('/api/hotkeys')).data || {}; } catch (e) { d = {}; }
    if (!d.hotkeys) { box.innerHTML = '<p class="c-field__hint">Não foi possível ler os atalhos.</p>'; return; }
    box.innerHTML = d.hotkeys.map(h => `
      <div class="c-hotkey-row">
        <div class="c-hotkey-row__text">
          <span>${this.esc(h.label)}</span>
          ${h.registered ? '' : '<span class="c-field__hint c-hotkey-row__warn">Em uso por outro programa: escolha outro atalho.</span>'}
        </div>
        <div class="c-hotkey-row__keys" id="hotkey-keys-${this.esc(h.id)}">${this.kbd(h.accelerator)}</div>
        <div class="c-hotkey-row__actions">
          <button type="button" class="c-btn c-btn--secondary c-btn--sm" data-hotkey="${this.esc(h.id)}" data-op="change"${d.supported ? '' : ' disabled'}>Alterar</button>
          ${h.accelerator !== h.default ? `<button type="button" class="c-btn c-btn--ghost c-btn--sm" data-hotkey="${this.esc(h.id)}" data-op="reset" title="Voltar para ${this.esc(h.default)}">Padrão</button>` : ''}
        </div>
      </div>`).join('') + (d.supported ? '' : '<p class="c-field__hint">Os atalhos funcionam só no app instalado (não no modo navegador).</p>');
  },

  startCapture(id, btn) {
    this.capturing = id;
    const keys = document.getElementById(`hotkey-keys-${id}`);
    if (keys) keys.innerHTML = '<span class="c-hotkey-row__capture">Pressione o novo atalho… (Esc cancela)</span>';
    btn.disabled = true;
  },

  // Monta o atalho no formato do Electron a partir da tecla apertada
  accelerator(e) {
    const code = e.code || '';
    let key = null;
    if (/^Key[A-Z]$/.test(code)) key = code.slice(3);
    else if (/^Digit[0-9]$/.test(code)) key = code.slice(5);
    else if (/^Numpad[0-9]$/.test(code)) key = 'Num' + code.slice(6);
    else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) key = code;
    else key = { Space: 'Space', Insert: 'Insert', Delete: 'Delete', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right' }[code] || null;
    if (!key) return null;
    const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean);
    return mods.length ? [...mods, key].join('+') : null;
  },

  async onKey(e) {
    if (!this.capturing) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') { this.capturing = null; this.load(); return; }
    if (['Control', 'Alt', 'Shift', 'Meta', 'AltGraph'].includes(e.key)) return; // espera a tecla principal
    const acc = this.accelerator(e);
    if (!acc) {
      App.showToast(this.t('Use Ctrl, Alt ou Win junto com uma letra, número ou tecla F.'), 'warning');
      return;
    }
    const id = this.capturing;
    this.capturing = null;
    try {
      const r = (await API.request('/api/hotkeys/set', { method: 'POST', body: JSON.stringify({ id, accelerator: acc }) })).data || {};
      App.showToast(r.message || 'Atalho alterado.', r.success ? 'success' : 'warning', 7000);
    } catch (err) {
      App.showToast('Não foi possível alterar o atalho.', 'danger');
    }
    this.load();
  },

  async reset(id) {
    try {
      const r = (await API.request('/api/hotkeys/reset', { method: 'POST', body: JSON.stringify({ id }) })).data || {};
      App.showToast(r.message || 'Atalho restaurado.', r.success ? 'success' : 'warning', 6000);
    } catch (e) {}
    this.load();
  },

  t(x) { return typeof I18N !== 'undefined' ? I18N.t(x) : x; },

  // ===== Comandos de voz =====
  async loadVoice() {
    let d;
    try { d = (await API.request('/api/voice/status')).data || {}; } catch (e) { return; }
    const badge = document.getElementById('voice-status');
    const btn = document.getElementById('btn-voice-toggle');
    const err = document.getElementById('voice-error');
    const last = document.getElementById('voice-last');
    const labels = { off: ['neutral', 'Desligado'], starting: ['warning', 'Ligando…'], listening: ['success', 'Ouvindo'], error: ['danger', 'Erro'] };
    const [cls, label] = labels[d.status] || labels.off;
    if (badge) { badge.className = `c-badge c-badge--${cls}`; badge.textContent = label; }
    if (btn) {
      const on = d.status === 'listening' || d.status === 'starting';
      btn.querySelector('span').textContent = on ? 'Desligar comandos de voz' : 'Ligar comandos de voz';
      btn.classList.toggle('c-btn--primary', !on);
      btn.classList.toggle('c-btn--secondary', on);
      btn.disabled = d.supported === false;
    }
    if (err) { err.textContent = d.status === 'error' ? d.error || '' : ''; err.classList.toggle('u-hidden', d.status !== 'error'); }
    if (last) {
      last.classList.toggle('u-hidden', !d.last);
      if (d.last) last.textContent = `Último comando: "${d.last.phrase}" → ${d.last.reply}`;
    }
  },

  // ===== Pacote de vozes (Piper) =====
  pack: null,
  packTimer: null,

  mb(bytes) { return (Number(bytes || 0) / 1048576).toLocaleString(I18N.lang || 'pt-BR', { maximumFractionDigits: 1 }); },

  async loadPack() {
    let st;
    try { st = (await API.request('/api/voice/pack')).data; } catch (e) { return; }
    if (!st) return;
    this.pack = st;
    this.renderPack();
    // Enquanto baixa, atualiza a cada 700 ms
    clearTimeout(this.packTimer);
    if (st.downloading) this.packTimer = setTimeout(() => this.loadPack(), 700);
  },

  renderPack() {
    const body = document.getElementById('voice-pack-body');
    const opts = document.getElementById('voice-pack-options');
    const st = this.pack;
    if (!body || !st) return;
    const def = st.voices.find(v => v.id === st.defaultVoice) || st.voices[0];
    const size = this.mb((st.engine ? 0 : 22477236) + def.size);
    let html = '';
    if (st.downloading && st.downloading.voice !== 'whisper') {
      const d = st.downloading;
      const pct = d.total ? Math.min(100, Math.round(d.received / d.total * 100)) : 0;
      const step = d.step === 'engine' ? this.t('Baixando o Piper…') : d.step === 'extract' ? this.t('Instalando o Piper…') : `${this.t('Baixando a voz')} ${this.esc((st.voices.find(v => v.id === d.voice) || {}).name || '')}…`;
      const speed = d.speed ? ` · ${this.mb(d.speed)} MB/s` : '';
      html = `<div class="c-voice__progress">
        <span class="c-field__hint">${step} ${this.mb(d.received)} ${this.t('de')} ${this.mb(d.total)} MB${speed}</span>
        <div class="c-progress-bar"><div class="c-progress-bar__fill" style="width:${pct}%"></div></div>
        <div><button type="button" class="c-btn c-btn--secondary c-btn--sm" id="btn-voice-pack-cancel">${this.t('Cancelar')}</button></div>
      </div>`;
    } else if (st.installed) {
      html = `<div class="c-voice__pack-row">
        <span class="c-badge c-badge--success">${this.t('Instalado')}</span>
        <span class="c-field__hint">${this.t('Vozes neurais que rodam no seu PC, sem internet. Escolha a voz abaixo.')}</span>
        <button type="button" class="c-btn c-btn--ghost c-btn--sm" id="btn-voice-pack-remove">${this.t('Remover pacote')}</button>
      </div>`;
    } else {
      html = `<p class="c-field__hint">${this.t('Com o pacote, o app responde aos comandos falando, com uma voz neural (Piper) que roda no seu PC, sem internet e igual em qualquer computador. Sem ele, o app só usa os alertas sonoros.')}</p>
        <div class="c-voice__pack-row">
          <button type="button" class="c-btn c-btn--primary c-btn--sm" id="btn-voice-pack-install"><svg class=c-icon aria-hidden=true><use href=#i-download></use></svg> <span>${this.t('Baixar pacote de vozes')}</span></button>
          <span class="c-field__hint">${this.t('Download único de')} ${size} MB</span>
        </div>`;
    }
    if (st.error && !st.downloading) html += `<p class="c-field__hint c-voice__error">${this.esc(this.t(st.error))}</p>`;
    body.innerHTML = html;
    body.querySelector('#btn-voice-pack-install')?.addEventListener('click', () => this.installVoice(st.defaultVoice));
    body.querySelector('#btn-voice-pack-cancel')?.addEventListener('click', async () => { await API.request('/api/voice/pack/cancel', { method: 'POST', body: '{}' }).catch(() => {}); this.loadPack(); });
    body.querySelector('#btn-voice-pack-remove')?.addEventListener('click', () => this.removePack());

    this.renderEngine();

    // Opções de fala: só com o pacote instalado
    opts?.classList.toggle('u-hidden', !st.installed);
    const sel = document.getElementById('setting-voice-name');
    if (sel && st.installed) {
      const g = (v) => this.t(v.gender === 'male' ? 'masculina' : 'feminina');
      sel.innerHTML = st.voices.map(v => `<option value="${this.esc(v.id)}">${this.esc(v.name)} (${g(v)}${v.quality === 'low' ? ', ' + this.t('qualidade menor') : ''})${v.installed ? '' : ` — ${this.t('baixar')} ${this.mb(v.size)} MB`}</option>`).join('');
      const want = (typeof SettingsModule !== 'undefined' && SettingsModule.settings.voiceName) || '';
      const active = st.voices.find(v => v.id === want && v.installed) || st.voices.find(v => v.installed);
      if (active) sel.value = active.id;
      sel.disabled = Boolean(st.downloading);
    }
  },

  // Motor de reconhecimento: Windows (padrão) ou Whisper (baixado à parte)
  renderEngine() {
    const box = document.getElementById('voice-engine-body');
    const st = this.pack;
    if (!box || !st) return;
    const w = st.whisper || {};
    const engine = (typeof SettingsModule !== 'undefined' && SettingsModule.settings.voiceEngine) || 'windows';
    const busy = st.downloading && st.downloading.voice === 'whisper';
    const opt = (id, title, hint, disabled) => `<label class="c-check-row">
        <input type="radio" name="voice-engine" value="${id}" ${engine === id ? 'checked' : ''} ${disabled ? 'disabled' : ''}>
        <span class="c-check-row__text"><span>${title}</span><span class="c-field__hint">${hint}</span></span>
      </label>`;
    let html = opt('windows', this.t('Windows (padrão)'), this.t('Reconhecimento de fala do próprio Windows, já instalado. Entende bem as palavras-chave dos comandos.'), false) +
      opt('whisper', this.t('Whisper (mais preciso)'), this.t('Entende fala livre muito melhor e funciona igual com o app como administrador. Roda no seu PC, sem internet. Usa mais processador enquanto você fala.'), !w.installed);
    if (busy) {
      const d = st.downloading;
      const pct = d.total ? Math.min(100, Math.round(d.received / d.total * 100)) : 0;
      const step = d.step === 'whisper-mic' ? this.t('Preparando o microfone…') : d.step === 'extract' ? this.t('Instalando o Whisper…') : this.t('Baixando o Whisper…');
      html += `<div class="c-voice__progress">
        <span class="c-field__hint">${step} ${this.mb(d.received)} ${this.t('de')} ${this.mb(d.total)} MB${d.speed ? ` · ${this.mb(d.speed)} MB/s` : ''}</span>
        <div class="c-progress-bar"><div class="c-progress-bar__fill" style="width:${pct}%"></div></div>
        <div><button type="button" class="c-btn c-btn--secondary c-btn--sm" id="btn-whisper-cancel">${this.t('Cancelar')}</button></div>
      </div>`;
    } else if (!w.installed) {
      html += `<div class="c-voice__pack-row">
        <button type="button" class="c-btn c-btn--secondary c-btn--sm" id="btn-whisper-install" ${st.downloading ? 'disabled' : ''}><svg class=c-icon aria-hidden=true><use href=#i-download></use></svg> <span>${this.t('Baixar o Whisper')}</span></button>
        <span class="c-field__hint">${this.t('Download único de')} ${this.mb(w.size)} MB</span>
      </div>`;
    } else {
      html += `<div class="c-voice__pack-row"><button type="button" class="c-btn c-btn--ghost c-btn--sm" id="btn-whisper-remove">${this.t('Remover o Whisper')}</button></div>`;
    }
    box.innerHTML = html;
    box.querySelectorAll('input[name="voice-engine"]').forEach(r => r.addEventListener('change', () => {
      SettingsModule.settings.voiceEngine = r.value;
      SettingsModule.saveSettings();
    }));
    box.querySelector('#btn-whisper-install')?.addEventListener('click', async () => {
      await API.request('/api/voice/whisper/install', { method: 'POST', body: '{}' }).catch(() => {});
      this.loadPack();
    });
    box.querySelector('#btn-whisper-cancel')?.addEventListener('click', async () => { await API.request('/api/voice/pack/cancel', { method: 'POST', body: '{}' }).catch(() => {}); this.loadPack(); });
    box.querySelector('#btn-whisper-remove')?.addEventListener('click', async () => {
      const ok = await Confirm.ask({ title: this.t('Remover o Whisper?'), message: this.t('O reconhecimento volta para o do Windows. Dá para baixar de novo quando quiser.'), confirmLabel: this.t('Remover'), danger: true });
      if (!ok) return;
      await API.request('/api/voice/whisper/remove', { method: 'POST', body: '{}' }).catch(() => {});
      if (SettingsModule.settings.voiceEngine === 'whisper') SettingsModule.settings.voiceEngine = 'windows';
      this.loadPack();
    });
  },

  async installVoice(voice) {
    await API.request('/api/voice/pack/install', { method: 'POST', body: JSON.stringify({ voice }) }).catch(() => {});
    this.loadPack();
  },

  chooseVoice(id) {
    const v = (this.pack?.voices || []).find(x => x.id === id);
    if (!v) return;
    if (!v.installed) { this.installVoice(id); return; } // escolher uma voz que falta já baixa ela
    SettingsModule.settings.voiceName = id;
    SettingsModule.saveSettings();
  },

  async removePack() {
    const ok = await Confirm.ask({ title: this.t('Remover pacote de vozes?'), message: this.t('O app volta a responder só com os alertas sonoros. Dá para baixar de novo quando quiser.'), confirmLabel: this.t('Remover'), danger: true });
    if (!ok) return;
    await API.request('/api/voice/pack/remove', { method: 'POST', body: '{}' }).catch(() => {});
    this.loadPack();
  },

  // ===== Histórico de abas (para "voltar") =====
  tabHistory: [],

  trackTabs() {
    const original = App.switchTab.bind(App);
    App.switchTab = (tabId) => {
      const from = App.currentTab;
      original(tabId);
      if (from && App.currentTab !== from && !this.goingBack) this.tabHistory = [...this.tabHistory, from].slice(-20);
    };
  },

  stepTab(dir) {
    const tabs = [...document.querySelectorAll('.js-nav-item')].filter(el => el.offsetParent !== null).map(el => el.dataset.tab);
    if (!tabs.length) return;
    const i = tabs.indexOf(App.currentTab);
    App.switchTab(tabs[(i + dir + tabs.length) % tabs.length]);
  },

  backTab() {
    const prev = this.tabHistory.pop();
    if (!prev) return;
    this.goingBack = true;
    try { App.switchTab(prev); } finally { this.goingBack = false; }
  },

  // ===== Ações de tela pedidas por comando de voz (abrir aba, analisar, tema…) =====
  uiSeq: null,

  watchVoiceUi() {
    const tick = async () => {
      let d;
      try { d = (await API.request(`/api/voice/ui?after=${this.uiSeq || 0}`)).data || {}; } catch (e) { return; }
      // Na primeira leitura, só marca onde está (não repete ações antigas)
      if (this.uiSeq === null) { this.uiSeq = d.seq || 0; return; }
      for (const a of d.actions || []) {
        this.uiSeq = Math.max(this.uiSeq, a.seq);
        try { await this.runVoiceUi(a); } catch (e) { console.error('[voz]', e); }
      }
    };
    tick();
    setInterval(tick, 1000);
  },

  async runVoiceUi(a) {
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    switch (a.type) {
      case 'navigate':
        App.switchTab(a.tab);
        if (a.group && a.view && typeof SubTabs !== 'undefined') SubTabs.show(a.group, a.view);
        break;
      case 'tab-step':
        this.stepTab(a.dir < 0 ? -1 : 1);
        break;
      case 'tab-back':
        this.backTab();
        break;
      case 'disk-analyze':
        DisksModule.load();
        await wait(300);
        DisksModule.analyzeCleanup();
        break;
      case 'disk-clean':
        DisksModule.load();
        await wait(300);
        if (await DisksModule.analyzeCleanup()) {
          if (DisksModule.selectedCleanup().length) DisksModule.runCleanup();
          else App.showToast(this.t('Nada recomendado para limpar agora. Veja os outros itens na Limpeza de disco.'), 'info', 7000);
        }
        break;
      case 'drivers-scan':
        if (typeof ScanModule !== 'undefined') ScanModule.runScan();
        break;
      case 'updates-check':
        if (typeof VersionsModule !== 'undefined') VersionsModule.checkForUpdates();
        break;
      case 'report-export':
        document.getElementById('btn-export-report')?.click();
        break;
      case 'theme':
        if (['graphite', 'frost', 'indigo'].includes(a.theme)) { SettingsModule.setTheme(a.theme); SettingsModule.saveSettings(); }
        break;
      case 'language':
        if (['pt-BR', 'en-US'].includes(a.lang)) {
          SettingsModule.settings.language = a.lang;
          SettingsModule.saveSettings();
          I18N.set(a.lang);
          const sel = document.getElementById('setting-language-select');
          if (sel) sel.value = a.lang;
        }
        break;
      case 'voice-help':
        await wait(200);
        document.getElementById('voice-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        break;
    }
  },

  async toggleVoice() {
    try { await API.request('/api/voice/toggle', { method: 'POST', body: '{}' }); } catch (e) {}
    setTimeout(() => this.loadVoice(), 300);
  }
};
