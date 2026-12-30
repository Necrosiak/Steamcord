# Steamcord

**Discord в игровом режиме Steam: голос, сообщения и показ экрана, не выходя из игры.**

[![Release](https://img.shields.io/github/v/release/Necrosiak/Steamcord?style=flat-square)](https://github.com/Necrosiak/Steamcord/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/Necrosiak/Steamcord/total?style=flat-square)](https://github.com/Necrosiak/Steamcord/releases)

🌍 [English](../README.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Italiano](README.it.md) · [Português](README.pt.md) · [Nederlands](README.nl.md) · [Polski](README.pl.md) · **Русский**

Плагин [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader) для Steam Deck, Steam Machine, Bazzite, SteamOS и других Linux, а также для Windows в Big Picture. В фоне он управляет [Vesktop](https://github.com/Vencord/Vesktop) — настоящим клиентом Discord.

<p align="center">
  <img src="img/steamcord-qam-call.jpg" width="49%" alt="Steamcord"/>
  <img src="img/steamcord-expanded-friends.jpg" width="49%" alt="Steamcord"/>
</p>

## Возможности

- 🎙️ **Голос**: видно, кто говорит, громкость каждого, звуковая панель
- 💬 **ЛС, группы и каналы**: читать, отвечать, отправлять скриншоты и видео, избранное
- 🖥️ **Показ экрана** со звуком игры и просмотр чужих трансляций
- 🕹️ **Рация или отключение микрофона** на геймпаде, в том числе в игре
- 🔔 **Уведомления Steam** о звонках и сообщениях, придерживаются во время стрима
- 📱 **Вход по QR-коду**, отдельный профиль Discord для каждого аккаунта Steam
- 🖼️ **Полноэкранный вид** с друзьями, серверами, событиями и текущим звонком

## Установка

1. Установите [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader).
2. В настройках Decky включите **режим разработчика**, откройте **Разработчик** → *Установить плагин по URL* и вставьте:
   ```
   https://github.com/Necrosiak/Steamcord/releases/latest/download/Steamcord.zip
   ```
3. Decky предупредит, что плагин не из его магазина: подождите 5 секунд и подтвердите. Дальше плагин обновляется сам.

## Документация

- [Все возможности подробно](FEATURES.ru.md)
- [Windows: установка и ограничения](WINDOWS.md)
- [Заметки по дистрибутивам Linux](OS-NOTES.md)
- [Доступность](ACCESSIBILITY.md)
- [Ручная установка и сборка](BUILD.md)
- [История версий](../CHANGELOG.md)
- [Авторы и благодарности](../CREDITS.md)
- 📺 [Gaming On Steam](https://www.youtube.com/watch?v=lTR5N7Zerls)

## Ошибки и идеи

Откройте [issue](https://github.com/Necrosiak/Steamcord/issues), даже по мелочи. Больше всего помогают версия плагина, ваша система и журналы (**Сохранить журналы в «Загрузки»** в настройках, или `~/homebrew/logs/Steamcord/`).

---

[Ko-fi](https://ko-fi.com/nekyron) ☕ · [Лицензия](../LICENSE)

<sub>ИИ (Claude от Anthropic и Codex от OpenAI) используется для обратной разработки, программирования и документации, но не для графики и художественных текстов. Всё публикуемое проверяет человек, ответственность за результат несу я.</sub>
