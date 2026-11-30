<div align="center">

# CWU App

<sub>CWU = Chico Wagner Utility, em homenagem ao Chico Wagner, meu gato laranja 🐈</sub>

**Pós-formatação e otimização do Windows para jogos, em um único app. Sem placebo.**

[![Testes](https://github.com/Filipiss/cwu-app/actions/workflows/tests.yml/badge.svg)](https://github.com/Filipiss/cwu-app/actions/workflows/tests.yml)
![Versão](https://img.shields.io/badge/versão-1.3.2-blue)
![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6?logo=windows)
![Electron](https://img.shields.io/badge/Electron-45-47848F?logo=electron)

[**⬇️ Baixar para Windows**](https://github.com/Filipiss/cwu-app/releases/latest)

<img src="docs/media/icon.svg" alt="Ícone do CWU App" width="128">

</div>

## Por que existe

Depois de formatar um PC, você perde horas instalando drivers e programas e caçando "otimizações" na internet. Metade delas não faz nada e algumas pioram o sistema. O CWU App junta o que **realmente funciona** num só lugar: lê o hardware de verdade, instala o essencial em lote e aplica ajustes de jogo explicando o que cada um faz. Toda alteração é registrada e pode ser desfeita.

**Princípios:** nenhum dado inventado (se uma leitura falha, o app diz que falhou), nenhuma promessa de "FPS mágico", e tudo reversível.

## Funcionalidades

| Módulo | Status | O que faz |
| :--- | :---: | :--- |
| **System Specs** | ✅ | Lê CPU, GPUs (VRAM real via registro), RAM (tipo, frequência, nº de pentes), todos os discos (NVMe/SSD/HDD + saúde), placa-mãe, BIOS e Windows. Dá uma nota de 0 a 10 por componente. |
| **Discos (Performance)** | ✅ | Sub-aba com vida útil, espaço e limpeza. Vida útil: para cada SSD, NVMe e HD: % de vida útil restante, temperatura, horas ligado e erros sem correção (contadores SMART do Windows), com alerta quando é hora de fazer backup ou trocar. |
| **Driver Scan** | ✅ | Lista dispositivos com erro no Gerenciador de Dispositivos (com explicação do código de erro), drivers genéricos da Microsoft e **verifica atualizações de verdade**: Windows Update para todos os dispositivos e o serviço oficial da NVIDIA para placas GeForce. Tabela ordenável por dispositivo, fabricante, versão ou situação. |
| **Driver Update** | ✅ | Atalhos para as páginas oficiais (NVIDIA, AMD, Intel, Realtek), filtrados pelo hardware real (ex.: não sugere driver de vídeo Intel para CPU linha F). |
| **Softwares pós-formatação** | ✅ | Catálogo pesquisável com 48 runtimes e programas essenciais e links oficiais. |
| **Instalação em lote (winget)** | ✅ | Marque vários programas (ou use as "Sugestões de programas pós-formatação") e instale todos de uma vez pelo winget, com fila, progresso e detecção do que já está instalado. |
| **Diagnóstico de erros / BSOD** | ✅ | Analisa 30 dias do Visualizador de Eventos (Kernel-Power 41, BugCheck 1001, WHEA, disco, crashes de apps), agrupa repetições e lista minidumps. |
| **Boost** | ✅ | Plano de energia, baixa latência NVIDIA/AMD, limpeza de RAM e de %TEMP% (com MB liberados reais), pausa de telemetria. Toda alteração fica registrada e pode ser **revertida**. |
| **Competitivo (input lag e consistência)** | ✅ | Monitor na taxa máxima (EnumDisplaySettings/ChangeDisplaySettingsEx), aceleração e velocidade 1:1 do mouse, teste de polling rate no navegador (pointerrawupdate), overlays em execução, plano Alto desempenho do Windows (sem criar planos; em PCs com Modern Standby, liga o Modo de energia "Melhor desempenho"), suspensão seletiva de USB, teste de ping/jitter/perda com ajustes da placa de rede, guia de latência por GPU (Reflex/Anti-Lag/XeLL + limite de FPS para VRR) e uma seção de mitos de otimização. |
| **Prioridade de processos** | ✅ | Escolha um programa em execução e defina a prioridade de CPU, na hora ou de forma permanente (Image File Execution Options). |
| **Monitor em tempo real** | ✅ | Uso de CPU, GPU, RAM e disco com histórico, temperaturas (GPU de qualquer fabricante, discos, ACPI com detecção de sensor travado) e processos que mais consomem. Um único PowerShell contínuo, para não pesar o PC. |
| **Programas na inicialização** | ✅ | Ativa/desativa pelo mesmo mecanismo do Gerenciador de Tarefas (StartupApproved), reversível. |
| **Ajustes do Windows** | ✅ | Modo de Jogo, HAGS, otimizações para jogos em janela, gravação em segundo plano do Game Bar, SysMain e inicialização rápida. |
| **Espaço nas unidades** | ✅ | Espaço livre de cada unidade, com alerta abaixo de 15% (mais rígido na unidade do Windows) e atalho para o Armazenamento. |
| **Limpeza de disco** | ✅ | Mede e apaga só pastas conhecidas que se recriam sozinhas: caches de shaders (NVIDIA, AMD, Intel, DirectX), temporários, despejos de travamento, downloads do Windows Update, Otimização de Entrega, relatórios de erro, Lixeira e Windows.old, além do arquivo de hibernação sem uso. Mostra o tamanho de cada item antes e o total liberado depois. |
| **Diagnóstico de RAM** | ✅ | Detecta XMP/EXPO desligado, canal simples e pentes diferentes. |
| **Processos suspeitos** | ✅ | Escaneia todos os processos em execução e aponta os com sinais de malware (nome de processo do Windows fora do lugar, nomes disfarçados, pastas temporárias, sem assinatura, extensão dupla, padrão de minerador), explicando o que esse tipo de programa costuma fazer. Triagem, não antivírus. |
| **Ponto de restauração** | ✅ | O app **pergunta** antes da primeira alteração de sistema da sessão se você quer criar um (nunca cria sozinho), ou cria manualmente pela aba Logs. Toda ação que altera o Windows pede confirmação. |
| **Relatório exportável** | ✅ | Baixa um HTML com nota, hardware, drivers com problema e erros dos últimos 30 dias, pronto para enviar a um técnico. |
| **Atualizações do app** | ✅ | Consulta a última release no GitHub e, na versão instalada, baixa com barra de progresso, velocidade e tempo restante, com pausar, parar e retomar (continua de onde parou). Confere o SHA-512 e aplica com um clique. |
| **Sobreposição de desempenho (Alt + I)** | ✅ | FPS e 1% low do jogo em primeiro plano (PresentMon, sem injeção), uso e temperatura de CPU/GPU e RAM sobre a tela. Posição fixa ou livre (arrastar), vertical/horizontal, tamanho e transparência ajustáveis. Funciona em tela cheia, janela e janela sem bordas; em tela cheia exclusiva de verdade, o app avisa o que fazer. |
| **Comandos de voz** | ✅ | Com a escuta ligada (Alt + H), fale "Ei app", "Ei CWU" ou "Ei Chico" e o que quer fazer, com suas palavras: sobreposição, boost, limpezas, energia, ajustes do Windows, abas do app e perguntas (temperatura, uso, FPS, espaço). Gramática com palavras-chave e coringas no reconhecimento de fala do Windows, em português e sem internet. Confirma com alertas sonoros; respostas faladas com o pacote de vozes opcional (Piper, offline). |
| **Atalhos personalizáveis** | ✅ | Troque os atalhos globais (sobreposição e voz) em Configurações › Preferências; o app confere se o Windows aceita a combinação. |
| **Ícones ocultos** | ✅ | O X mantém o app na bandeja do Windows, com menu para abrir, ligar a sobreposição ou sair. |
| **Assistente IA** | ✅ | Chat sobre hardware, software, configurações de jogos e periféricos, com respostas baseadas no hardware lido pelo app (Gemini via Supabase Edge Function; a chave nunca fica no app). |
| **Minha Conta** | ✅ | Login opcional (Supabase) para montar a sua lista pós-formatação e levá-la para qualquer PC. |
| **Temas e idiomas** | ✅ | Grafite (escuro), Névoa (claro) e Índigo (azul-marinho); português e inglês com troca na hora; menu lateral recolhível (Ctrl+B) e layout que se adapta ao tamanho da janela. |


## Arquitetura

```
┌──────────────── Electron (janela) ────────────────┐
│  Frontend: HTML + CSS (BEMIT) + JavaScript puro   │
└──────────────┬────────────────────────────────────┘
               │ HTTP em 127.0.0.1 (cookie de sessão)
┌──────────────▼────────────────────────────────────┐
│  Servidor Node.js nativo (http, sem frameworks)    │
│  rotas → controllers → services                    │
└──────────────┬────────────────────────────────────┘
               │ PowerShell / WMI / CIM / registro / winget
            Windows
```

- **Zero dependências em produção:** o servidor usa só módulos nativos do Node.
- **Monitor eficiente:** um único processo PowerShell contínuo envia as métricas, em vez de abrir um processo por leitura.
- **Carregamento sob demanda:** cada aba só busca dados quando é aberta.
- **86 testes automatizados** (`node:test`) rodando no GitHub Actions a cada push.

## Segurança

O app roda como administrador, então a API local foi tratada como superfície de ataque:

| Ameaça | Proteção |
| :--- | :--- |
| Outro programa do PC usar o app elevado | Token aleatório por execução, entregue à janela num cookie `HttpOnly` + `SameSite=Strict` e comparado em tempo constante |
| Site malicioso chamando a API (CSRF / DNS rebinding) | Servidor só em `127.0.0.1`, listas de `Host` e `Origin` permitidos, POST exige JSON |
| Injeção de script na interface | Content-Security-Policy sem scripts inline; dados externos inseridos como texto |
| Injeção de comandos no PowerShell | Ações por lista fechada, parâmetros validados (booleanos, GUIDs, IDs do catálogo) |
| Links e arquivos | Apenas `http/https` abrem no navegador; bloqueio de *path traversal* nos arquivos estáticos |
| Abuso da janela | `contextIsolation`, sem `nodeIntegration`, DevTools desativado na versão distribuída |

## Como a nota do PC é calculada

| Componente | Peso | Critério |
| :--- | :---: | :--- |
| GPU | 35% | Faixa de desempenho por modelo (GTX 10 → RTX 50, RX 500 → RX 9000, Arc); VRAM como desempate |
| CPU | 30% | Núcleos/threads, família (i3…i9, Ryzen 3…9, Core Ultra) e geração |
| RAM | 20% | Capacidade, com penalidade para canal simples (1 pente) |
| Armazenamento | 15% | NVMe > SATA SSD > HDD; disco com falhas limita a nota |

É uma heurística para orientar o usuário, não um benchmark.

## Contas de usuário (Supabase)

Login é opcional: sem conta, tudo funciona. Com conta, o usuário monta a própria lista de programas pós-formatação e ela vai junto para qualquer PC.

1. Crie um projeto no [Supabase](https://supabase.com) e rode `supabase/schema.sql` no SQL Editor (tabela `user_preferences` com RLS: cada usuário só lê e altera a própria linha).
2. Em *Authentication › Providers*, deixe **Email** ligado (de preferência com confirmação de e-mail).
3. Copie a *Project URL* e a chave **anon** (*Project Settings › API*) para `frontend/scripts/config.js`. A chave `service_role` nunca vai para o app.

O app fala com o Supabase direto pela API REST (sem bibliotecas). A senha só trafega para o Supabase por HTTPS e nunca é salva no PC; o app guarda apenas o token de sessão.

## Como usar

**Usuário:** baixe o `CWU-App-Setup.exe` em [Releases](https://github.com/Filipiss/cwu-app/releases/latest) e execute. O instalador deixa escolher se instala só para você ou para todos os usuários, a pasta, os atalhos (área de trabalho e menu Iniciar) e se o app inicia com o Windows. Depois, as atualizações são feitas pelo próprio app. Algumas funções pedem administrador, e o próprio app oferece reabrir com permissão.

**Desenvolvimento:**

```bash
cd backend
npm install
npm run app            # abre o app (Electron)
npm start              # só o servidor, em http://127.0.0.1:4321
npm test               # testes
npm run dist:portable  # gera o .exe em release/
```

## Roadmap

- [x] Contas de usuário com Supabase (lista pós-formatação personalizada)
- [ ] Análise de frame time com PresentMon
- [ ] Perfil gamer de um clique
- [ ] Encerrar programas em segundo plano antes de jogar
- [ ] Assinatura digital do executável

## Histórico

Veja o [CHANGELOG](CHANGELOG.md).

## Créditos

- [PresentMon](https://github.com/GameTechDev/PresentMon) (Intel, licença MIT): medição de FPS da sobreposição. Veja `backend/bin/README.md`.

## Autor

Feito por **Filipi Soares Silva**
