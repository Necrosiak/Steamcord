# Steamcord

**Discord no Modo Jogo do Steam** — um plugin [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader) para Steam Deck / Steam Machine / Bazzite / SteamOS e Windows (Big Picture).

Chat de voz, mensagens privadas e partilha de ecrã a partir do menu de acesso rápido, sem sair do modo de jogo e sem um segundo dispositivo.

🌍 **Idiomas:** [English](../README.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Italiano](README.it.md) · **Português** · [Nederlands](README.nl.md) · [Polski](README.pl.md) · [Русский](README.ru.md)

> **Steamcord é um projeto independente.** Foi originalmente inspirado pelo
> [Deckcord](https://github.com/marios8543/Deckcord) (ver Créditos), mas o código foi
> amplamente reescrito e agora segue sua própria direção — não é afiliado nem endossado
> por esse projeto.
>
> A interface está disponível em 9 idiomas e segue o idioma do Steam. Novas etiquetas podem aparecer temporariamente em inglês.

## Novidades

- **[1.49.0](https://github.com/Necrosiak/Steamcord/releases/tag/v1.49.0) — Conversations**: mensagens privadas, grupos e canais recentes ou favoritos no QAM e na vista ampliada.
- **Estado do Discord**: as alterações renovam a data e removem uma expiração anterior. A interface aguarda a confirmação do cliente e avisa se falhar.
- **Avatares das notificações**: imagens ausentes ou inválidas mantêm o avatar predefinido, incluindo avisos do Clyde.
- O mesmo ZIP para Linux e Windows. Ver [Windows](WINDOWS.md), [Linux](OS-NOTES.md) e o [histórico](../CHANGELOG.md).

O suporte Windows baseia-se no trabalho de [@SilvertongueRED](https://github.com/SilvertongueRED).

---

## Como funciona

O Steamcord executa o **[Vesktop](https://github.com/Vencord/Vesktop)** — um cliente Discord nativo de verdade — invisível em segundo plano, e o controla pelo Chrome DevTools Protocol. O plugin injeta um pequeno cliente nele e expõe tudo no **menu de acesso rápido** do Steam.

Ir para o nativo resolve os problemas difíceis da antiga abordagem de navegador oculto: **seu microfone e o áudio de voz funcionam de forma nativa**, exatamente como no app de desktop do Discord — sem truques de captura, sem contornos de autoplay. O Vesktop é iniciado (e instalado se faltar) automaticamente, mantém o login após reiniciar e nunca precisa de uma janela de desktop no Modo Jogo.

---

## Funcionalidades

Voz, mensagens e conversas são comuns ao Linux e Windows. O encaminhamento de áudio Linux, overlays em jogo e atalhos de voz com comando têm requisitos específicos da plataforma: ver [Windows](WINDOWS.md#linux-only-features) e [Linux](OS-NOTES.md).

- **Um Discord por conta Steam (multissessão)** — Cada utilizador Steam da máquina tem **o seu próprio perfil Discord**: mude de conta Steam e o Steamcord troca de Discord automaticamente em segundos (da primeira vez mostra o login por QR; depois cada sessão fica memorizada). Ninguém cai no Discord de outra pessoa.
- **Login por código QR** — Escaneie um código QR com o app do Discord no celular para entrar na hora. No celular: *Discord → Configurações → Ler código QR*, depois aponte para o código mostrado no painel. Sem digitar senha no Deck.
- **Resolver o CAPTCHA, sem Modo Área de Trabalho** — O Discord por vezes coloca um CAPTCHA na página de login; enquanto não for resolvido não emite qualquer ticket de login e o código QR regenera-se indefinidamente. O Steamcord deteta isso e espelha a página de login no Modo Jogo para resolver o desafio com o comando: o direcional move o ponteiro, A clica.
- **Navegação unificada** — Abas **Voz / Texto / ⚙️ Configurações** no topo, com um seletor **Servidores / DMs** compartilhado logo abaixo: o mesmo interruptor de fonte vale para a voz e para o texto.
- **Chat de voz** — Entre em canais de voz e ouça todos, com cada membro mostrado ao vivo (anel ao falar, selos de mudo/sem áudio), um controle de volume por pessoa (0–200 %) **e um mudo local por pessoa** (silencie alguém só para você, sem que a pessoa saiba). Microfone e áudio nativos (Vesktop).
- **Som Jogo / Discord** — Um controle na chamada equilibra o jogo e o Discord no seu fone, como a mixagem do chat do PlayStation. Só muda o que você ouve: a chamada e o seu Go Live não são afetados.
- **Mensagens diretas (DMs e grupos)** — Navegue pelas suas conversas e inicie/entre em chamadas de voz com amigos direto pelo menu de acesso rápido. Chamadas ativas são destacadas.
- **Navegador de voz dos servidores** — Veja quais canais de voz têm pessoas (com avatares) antes de entrar.
- **Chat de texto — servidores *e* DMs** — Leia e responda a um canal de servidor **ou a uma conversa privada** pelo QAM (campo em largura total, o teclado do Steam abre sozinho). **Imagens anexadas aparecem como miniaturas** (carregadas só enquanto o canal está aberto) e **links abrem no navegador do Modo Jogo**. Rolagem automática até a última mensagem.
- **Status do Discord no seu nome** — Seu **nome de usuário clicável** no topo mostra o status atual; toque nele para mudar. Uma sincronização automática opcional faz o Discord **seguir o seu status do Steam** em segundo plano; escolher um status manualmente volta ao modo manual.
- **Seleção de dispositivos de áudio** — Nas Configurações, escolha o dispositivo de **saída (som do Discord)** e de **entrada (microfone)** — *Auto (padrão do sistema)* ou um específico, p. ex. mandar o som do Discord só para o **fone** enquanto o jogo continua no HDMI. Um botão **Recarregar dispositivos de áudio** faz o sistema e o Discord relerem os dispositivos — para um microfone que não é captado no modo Jogo.
- **Mudo / Sem áudio / Desconectar** — Controles de voz com um toque pelo QAM.
- **Compartilhar tela** — Compartilhe sua tela inteira em um canal de voz (Go Live), de forma nativa no Desktop, Big Picture e Modo Jogo. No Modo Jogo, o Steamcord fornece um pequeno portal ScreenCast (`portal_shim.py`) que entrega ao Chromium o nó PipeWire do gamescope usado pela gravação do Steam. O áudio do jogo passa por uma ponte isolada, para que o áudio das chamadas do Discord nunca volte ao stream. Não requer módulo de kernel nem escrita no rootfs. O relay WebRTC GStreamer e o botão de câmera virtual **«Compartilhar tela (modo jogo)»** (v4l2loopback) continuam como alternativas; o botão da câmara fica oculto, a menos que ative *Mostrar partilha por câmara virtual* nas Definições.
- **Ver uma stream mantém o ecrã ligado** — enquanto vês o Go Live de alguém (no painel, na vista ampliada ou na grelha em ecrã inteiro), a proteção de ecrã do SteamOS é desligada e depois reposta tal como estava. Pode ser desativado nas Definições; o escurecimento do ecrã e a suspensão automática nunca são tocados.
- **Compartilhar o áudio do jogo** — Transmita o som do seu jogo para o canal de voz **junto com a sua voz**. Dois controles de mixagem (🎙️ voz / 🎮 jogo) definem o que os outros ouvem, enquanto você continua ouvindo o jogo normalmente — e funciona até **sem microfone físico** (o plugin cria uma entrada virtual *Steamcord Mic*).
- **Notificações no jogo** — Chamadas de DM e menções aparecem como **notificações nativas do Steam (popup + som)**, respeitando seu status do Discord (silenciadas em invisível / não perturbe). Uma mensagem toca dos dois lados ao mesmo tempo (o som do Discord e o da Steam): as definições de notificação deixam escolher qual manter — Discord por predefinição.
- **Abrir notificações** — Selecionar uma DM ou menção num servidor abre a conversa na mensagem certa. Uma chamada recebida abre a janela Steamcord para atender ou recusar; ambas as janelas usam o estilo escuro do Steamcord.
- **🕹️ Atalho de controle para a voz** — Capture **qualquer combinação de botões do seu controle** e atribua ao **mudo (alternar)** ou ao **push-to-talk**. Também funciona dentro do jogo com o QAM fechado, com um **Steam Controller (2026)**, o **controle integrado do Steam Deck** ou um controle padrão (Xbox, DualSense, Switch 2, 8BitDo…). Configura-se na aba de Configurações.
- **Enviar capturas** — Envie uma captura do Steam direto na conversa aberta.
- **[Vencord](https://vencord.dev/)** está integrado no Vesktop, dando acesso ao seu ecossistema de plugins.
- **Guardar anexos** — Qualquer ficheiro publicado numa conversa pode ser guardado na sua pasta Transferências: imagens, vídeos e tudo o resto (PDF, arquivos, registos) que antes surgia apenas como um número. Imagens e vídeos abrem em ecrã inteiro no painel, e não no navegador do Steam.
- **Reencaminhar mensagens** — Enviar uma mensagem, com as suas imagens e ficheiros, para outro canal ou mensagem direta sem sair do jogo. O nome do autor segue com ela.
- **Eventos agendados** — Ver o que se aproxima nos seus servidores, abrir um evento para ver o seu banner, a descrição e os participantes, e entrar diretamente no canal de voz de um evento a decorrer.
- **🖥️ Vista ampliada (prova de conceito)** — Um Discord em ecrã inteiro, aberto a partir do ícone ao lado do teu nome: MD com a atividade de cada pessoa, **amigos** (atividade, escrever a qualquer pessoa, ligar, adicionar por nome de utilizador, pedidos), **servidores** que se abrem em **membros por cargo**, eventos, canais de texto e de voz com o seu **chat do canal**, todos os eventos num só sítio, a chamada em curso e as definições. Os chats abrem dentro da vista; **L1 / R1** recuam e avançam, **B** sobe um nível: sai de uma conversa ou dos membros de um servidor e depois devolve o painel de acesso rápido, que a barra lateral também oferece como botão. As definições do painel escolhem qual dos dois o ícone do Steamcord abre; **Y** sobre uma pessoa abre Perfil, Mensagem, Ligar e as ações de amizade e bloqueio. Sair da vista nunca termina uma chamada. O escurecimento do fundo ajusta-se nas definições, até o ocultar por completo. *Ainda uma prova de conceito — são esperados bugs, os relatos são bem-vindos.*
- **Modo streamer** — Enquanto estás em direto (Go Live do Discord, ou uma transmissão ou gravação [BoneCast](https://github.com/Necrosiak/BoneCast)), as notificações ficam retidas para não aparecerem no vídeo e são mostradas depois. *Sempre ativo* cobre o OBS e outros programas de streaming.
- **Nome de exibição** — O painel mostra o teu nome de exibição do Discord em vez do login, e podes alterá-lo nas Definições.
- 🐧 **Compatibilidade** — trabalhamos ativamente para suportar todos os SO capazes de executar o Steam em modo de jogo / Big Picture (Linux e Windows, consoante a funcionalidade): deteção portátil, dependências Python incluídas, sem suposições específicas de distribuição. Notas por distribuição: [OS-NOTES.md](OS-NOTES.md).

---

## Conversas recentes e favoritas

1. **QAM:** Steamcord → separador de texto → **Conversations**, nas mensagens privadas ou nos servidores.
2. **Vista ampliada:** **Conversations** na barra lateral.
3. **Recent** mostra as conversas recentes e **Favorites** as favoritas. Seleciona uma linha para abrir o chat e usa a estrela para adicionar ou remover uma favorita.

A lista regista chats abertos e mensagens enviadas com sucesso pelo Steamcord. Reutiliza as mensagens privadas fixadas e mostra primeiro as favoritas. A lista separada de mensagens privadas continua a seguir a última mensagem enviada/recebida. O histórico é limitado, local e separado por conta Discord: guarda IDs de canais, não mensagens, e não sincroniza entre dispositivos. Os canais inacessíveis ficam ocultos. As duas interfaces partilham as listas.

---

## 📸 Capturas de ecrã

<p align="center">
  <img src="img/steamcord-qam-servers.jpg" width="49%" alt="Painel do Steamcord no menu de acesso rápido, lista de servidores"/>
  <img src="img/steamcord-qam-call.jpg" width="49%" alt="Painel do Steamcord durante uma chamada de voz"/>
</p>
<p align="center">
  <img src="img/steamcord-expanded-friends.jpg" width="49%" alt="Vista ampliada, amigos online com a sua atividade"/>
  <img src="img/steamcord-expanded-servers.jpg" width="49%" alt="Vista ampliada, lista de servidores"/>
</p>
<p align="center">
  <img src="img/steamcord-expanded-chat.jpg" width="49%" alt="Vista ampliada, chat aberto dentro da vista"/>
  <img src="img/steamcord-expanded-call.jpg" width="49%" alt="Vista ampliada, chamada em curso"/>
</p>

## 📺 Falam de nós

[![Gaming On Steam — Steamcord](https://i.ytimg.com/vi/lTR5N7Zerls/hqdefault.jpg)](https://www.youtube.com/watch?v=lTR5N7Zerls)

Vídeo e guia escrito por **[Gaming On Steam](https://www.youtube.com/@gaming_onsteam)** — [ver o vídeo](https://www.youtube.com/watch?v=lTR5N7Zerls) · [ler o guia](https://gamingonsteam.com/2026/10/21/steam-deck-guide-steamcord-discord-gaming-mode). Obrigado!

## Instalação

> **Ainda não está na Decky Store.** Instalação manual pelo modo desenvolvedor.

1. Ative o **modo desenvolvedor** em Decky → Configurações gerais
2. Vá em **Desenvolvedor** nas configurações do Decky
3. Instale pela URL:
   `https://github.com/Necrosiak/Steamcord/releases/latest/download/Steamcord.zip`
   > ⚠️ A partir do Decky Loader 3.3 aparece aqui um aviso de *instalação de plugin de terceiros*, porque o plugin não vem da Decky Store. É normal: espere 5 segundos e confirme. Só aparece uma vez e depois as atualizações instalam-se sozinhas.

O Vesktop é instalado e iniciado automaticamente pelo plugin na primeira vez. Basta fazer login uma vez (código QR, ou Vesktop no Modo Área de Trabalho) e você permanece conectado.

### Requisito (compartilhamento de tela)
A partilha de ecrã funciona logo — o plugin instala automaticamente a sua dependência Python (aiohttp) no primeiro arranque. O GStreamer é fornecido pelo sistema.

---

## Compilar a partir do código

```bash
git clone https://github.com/Necrosiak/Steamcord
cd Steamcord
pnpm install --frozen-lockfile
pnpm run build
decky plugin build .
```

Usa Node.js 22, pnpm 9 e Decky Plugin CLI (0.0.8 no workflow de release). Instala `out/Steamcord.zip` pelo instalador de desenvolvimento do Decky. O pacote coloca o conteúdo de `defaults/` na raiz e inclui `py_modules/`; copiar `defaults/` como subpasta não equivale a instalar o pacote.

---

## 🐛 Issues e ideias — não hesite!

Um bug, um comportamento estranho na sua distribuição, uma função em falta?
**Abra uma [issue](https://github.com/Necrosiak/Steamcord/issues)** — cada
relato orienta diretamente o que será construído a seguir. Inclua se puder:

- a sua distribuição e versão (Bazzite 42, CachyOS, Ubuntu 24.04…) e como o Steam roda (modo jogo / Big Picture / desktop)
- a versão do plugin (Definições → Atualização) e se o Vesktop é flatpak ou nativo
- o que fez, o que esperava, o que aconteceu em vez disso
- os logs: `~/homebrew/logs/Steamcord/` e `journalctl -b | grep -i steamcord`

Pedidos de funcionalidades e relatos de «funciona!» em configurações incomuns valem tanto quanto.

## Créditos

- Projeto original: [marios8543/Deckcord](https://github.com/marios8543/Deckcord) — arquitetura, BrowserView, compartilhamento de tela GStreamer
- [@aagaming](https://github.com/AAGaming00) — suporte de microfone via a aba SteamClient (relé WebRTC)
- [@Epictek](https://github.com/Epictek) — base do login por QR Code
- [@jessebofill](https://github.com/jessebofill) — código de patch do menu do Steam
- [Vesktop / Vencord](https://github.com/Vencord/Vesktop) — o cliente Discord nativo que o Steamcord controla
- [@SilvertongueRED](https://github.com/SilvertongueRED) — o **port para Windows** do fork [Steamcord-for-Windows](https://github.com/SilvertongueRED/Steamcord-for-Windows) ([#85](https://github.com/Necrosiak/Steamcord/pull/85)), que mostrou os pontos de integração do suporte a Windows (na v1.43.0)
- [@theupriser](https://github.com/theupriser) — **entrada no menu principal do Steam** que abre a vista expandida ([#80](https://github.com/Necrosiak/Steamcord/pull/80), desde v1.42.4)
- [@mweitl](https://github.com/mweitl) — **estado do Discord para jogos Battle.net no Proton**, com um patch pronto ([#81](https://github.com/Necrosiak/Steamcord/issues/81), desde v1.42.4), e as **alcunhas do servidor na sobreposição de voz** ([#124](https://github.com/Necrosiak/Steamcord/pull/124), desde v1.48.5)
- [@deathtenk](https://github.com/deathtenk) — **as notificações partilhadas do Decky ficam intactas**, as dos outros plugins voltam a funcionar ([#78](https://github.com/Necrosiak/Steamcord/pull/78), desde v1.42.3)
- [@bookcasey](https://github.com/bookcasey) — o **ícone de desligar**: um telefone em vez de uma ficha, do [fork do Steamcord](https://github.com/bookcasey/Steamcord) (desde v1.38.0)
- [@borborisovai](https://github.com/borborisovai) — **suporte de proxy para o Discord**, do fork [Steamcord-proxysupport](https://github.com/borborisovai/Steamcord-proxysupport) (desde v1.45.0)
- [@simonesessa](https://github.com/simonesessa) — **partilha de ecrã pelo botão do próprio Vesktop** no modo Ambiente de Trabalho, com teste de regressão ([#94](https://github.com/Necrosiak/Steamcord/pull/94), desde v1.45.0)

## Aviso sobre IA

Foi usada IA (Claude da Anthropic e Codex da OpenAI) na criação deste projeto: para engenharia reversa, desenvolvimento e documentação. **Não** foi usada para arte nem escrita criativa. Tudo o que é publicado é revisto por um humano, e o resultado é da minha responsabilidade. Se isso o incomoda, fica avisado.

## Apoie o desenvolvimento

Se este projeto é útil para si, pode apoiar o seu desenvolvimento contínuo no [Ko-fi](https://ko-fi.com/nekyron).

[![Apoie-me no Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/nekyron)
