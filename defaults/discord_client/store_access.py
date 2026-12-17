from asyncio import Event, wait_for

class User:
    def __init__(self, data) -> None:
        self.id = data["id"]
        self.name = data["username"]
        self.discriminator = data["discriminator"]
        self.avatar = data["avatar"]
        # Nom affiché Discord, distinct de l'identifiant de connexion. L'objet
        # UserStore du client le nomme `globalName`, l'API REST `global_name`.
        self.global_name = data.get("globalName") or data.get("global_name") or ""
        # Server nickname in the guild of the current voice channel. Discord
        # shows it before the display name there; empty outside a server.
        self.nick = data.get("nick") or ""

        self.is_muted = False
        self.is_deafened = False
        self.is_live = False        # partage d'écran (Go Live)
        self.is_video = False       # caméra activée
        self.is_speaking = False
        self.is_watching_me = False  # #92 : regarde mon Go Live

    @classmethod
    def from_vc(self, data):
        usr = User({"id": data["userId"], "username": "", "discriminator": None, "avatar": ""})
        usr.is_muted = data["mute"]
        usr.is_deafened = data["deaf"]
        usr.is_speaking = False
        return usr

    async def populate(self, api, guild_id=None):
        if self.name:
            return

        r = await api.get_user(self.id)
        self.name = r["username"]
        self.discriminator = r["discriminator"]
        self.avatar = r["avatar"]
        self.global_name = r.get("globalName") or r.get("global_name") or ""
        # Surnom de serveur, sinon celui qu'on a donné à un ami (MP compris).
        self.nick = await api.get_nick(guild_id, self.id)

    def to_dict(self):
        return {
            "id": self.id,
            "username": str(self),
            "global_name": self.global_name,
            "nick": self.nick,
            "avatar": self.avatar,
            "is_muted": self.is_muted,
            "is_deafened": self.is_deafened,
            "is_live": self.is_live,
            "is_video": self.is_video,
            "is_speaking": self.is_speaking,
            "is_watching_me": self.is_watching_me,
        }

    def __str__(self) -> str:
        return f"{self.name}{'#'+self.discriminator if self.discriminator and self.discriminator != '0' else ''}"


class Response:
    def __init__(self) -> None:
        self.lock = Event()
        self.response = None


class StoreAccess:
    def __init__(self) -> None:
        self.request_increment = 0
        self.requests = {}
        # Posé par EventHandler.main() à la connexion du client injecté. Avant
        # ça (ou pendant une re-init Vesktop), il n'existait PAS → AttributeError
        # brut dans le QAM.
        self.ws = None

    def _set_result(self, increment, result):
        # .get : la réponse peut arriver APRÈS le timeout de la requête (entrée
        # déjà retirée) — un KeyError ici tuerait la boucle d'events du ws.
        response = self.requests.get(increment)
        if response is None:
            return
        response.result = result
        response.lock.set()

    async def _store_access_request(self, command, id="", **kwargs):
        # Bascule Bureau↔gamemode : Vesktop meurt et le ws client traîne en
        # fermeture pendant la re-init (~2 min). Échouer NET avec un code stable
        # que le frontend traduit, au lieu d'exposer « Cannot write to closing
        # transport » brut dans le QAM.
        if self.ws is None or self.ws.closed:
            raise Exception("discord_reconnecting")
        self.request_increment += 1
        increment = self.request_increment
        response = Response()
        self.requests[increment] = response
        try:
            await self.ws.send_json({"type": command, "id": id, "increment": increment, **kwargs})
            # Si le ws meurt entre l'envoi et la réponse, lock n'est jamais posé
            # → sans timeout l'appel Decky resterait suspendu pour toujours
            # (spinner infini côté QAM).
            await wait_for(response.lock.wait(), timeout=30)
        except Exception:
            raise Exception("discord_reconnecting")
        finally:
            self.requests.pop(increment, None)
        # Échec côté onglet Discord : le dispatcher répond quand même, avec une
        # enveloppe `__sc_error` (voir le catch de steamcord_client.js). Sans ce
        # relais, l'appel Decky réussissait avec un résultat vide et le frontend
        # croyait l'action passée — une édition ratée fermait son éditeur et
        # affichait le nouveau texte jusqu'au rafraîchissement suivant, sans
        # rien signaler à personne (David #21). Clé dédiée : un simple `error`
        # est un avertissement doux légitime pour d'autres commandes.
        if isinstance(response.result, dict) and response.result.get("__sc_error"):
            raise Exception(str(response.result["__sc_error"]))
        return response.result

    async def grab_preview_frame(self, width=640):
        """Une image JPEG (base64) tirée de la stream que Vesktop encode déjà.

        Rien n'est capturé en plus : pas de `gamescopectl`, pas de ffmpeg, et
        surtout aucun second consommateur PipeWire sur le node gamescope — c'est
        ce dernier qui figeait le partage chez les spectateurs (01/09).
        """
        return await self._store_access_request("$preview_grab", None, width=width)

    async def get_user(self, id):
        return await self._store_access_request("$getuser", id)

    async def get_nick(self, guild_id, user_id):
        """Server nickname, or "" when the member has none. Never raises: a
        missing nickname must not keep a participant out of the voice list."""
        try:
            nick = await self._store_access_request("$get_nick", user_id, guild_id=guild_id)
        except Exception:
            return ""
        return nick if isinstance(nick, str) else ""

    async def get_channel(self, id):
        return await self._store_access_request("$getchannel", id)

    async def get_guild(self, id):
        return await self._store_access_request("$getguild", id)

    async def get_media(self):
        return await self._store_access_request("$getmedia")

    async def get_last_channels(self):
        return await self._store_access_request("$get_last_channels")

    async def post_screenshot(self, channel_id, data):
        return await self._store_access_request("$screenshot", channel_id=channel_id, attachment_b64=data)

    async def upload_screenshot(self, channel_id, data, filename):
        return await self._store_access_request("$upload_screenshot", channel_id=channel_id,
                                                attachment_b64=data, filename=filename)

    async def post_files(self, channel_id, files):
        return await self._store_access_request("$post_files", channel_id=channel_id, files=files)

    async def get_screen_bounds(self):
        return await self._store_access_request("$get_screen_bounds")

    async def get_guilds_vc(self):
        return await self._store_access_request("$get_guilds_vc")

    async def join_vc(self, channel_id, guild_id):
        return await self._store_access_request("$join_vc", id=channel_id, guild_id=guild_id)

    async def get_voice_states(self, channel_id):
        return await self._store_access_request("$get_voice_states", id=channel_id)

    async def get_soundboard_sounds(self):
        return await self._store_access_request("$get_soundboard_sounds")

    async def play_soundboard_sound(self, sound_id, source_guild_id=None):
        return await self._store_access_request("$play_soundboard_sound", soundId=sound_id, sourceGuildId=source_guild_id)

    async def get_dm_channels(self):
        return await self._store_access_request("$get_dm_channels")

    async def get_friends(self):
        return await self._store_access_request("$get_friends")

    async def open_dm(self, user_id):
        return await self._store_access_request("$open_dm", user_id=user_id)

    async def friend_request(self, username):
        return await self._store_access_request("$friend_request", username=username)

    async def get_guild_members(self, guild_id, start=0):
        return await self._store_access_request("$get_guild_members", guild_id=guild_id, start=start)

    async def get_profile(self, user_id):
        return await self._store_access_request("$get_profile", user_id=user_id)

    async def close_dm(self, channel_id):
        return await self._store_access_request("$close_dm", channel_id=channel_id)

    # Comptes multiples (#111) : sélecteur natif de Discord, aucun jeton échangé.
    async def accounts_list(self):
        return await self._store_access_request("$accounts_list")

    async def accounts_switch(self, user_id):
        return await self._store_access_request("$accounts_switch", user_id=user_id)

    async def accounts_remove(self, user_id):
        return await self._store_access_request("$accounts_remove", user_id=user_id)

    async def accounts_add(self, action):
        return await self._store_access_request(f"$accounts_add_{action}")

    async def friend_block(self, user_id):
        return await self._store_access_request("$friend_block", user_id=user_id)

    async def friend_add(self, user_id):
        return await self._store_access_request("$friend_add", user_id=user_id)

    async def friend_accept(self, user_id):
        return await self._store_access_request("$friend_accept", user_id=user_id)

    async def friend_remove(self, user_id):
        return await self._store_access_request("$friend_remove", user_id=user_id)

    async def dm_call(self, channel_id, join_existing=False):
        return await self._store_access_request("$dm_call", id=channel_id, join_existing=join_existing)

    async def call_ringing(self, channel_id):
        return await self._store_access_request("$call_ringing", id=channel_id)

    async def decline_call(self, channel_id):
        return await self._store_access_request("$call_decline", id=channel_id)

    async def get_text_channels(self):
        return await self._store_access_request("$get_text_channels")

    async def get_threads(self, channel_id, offset=0, name="", tags=None):
        return await self._store_access_request("$get_threads", id=channel_id, offset=offset, name=name, tags=tags or [])

    async def create_thread(self, channel_id, name, content="", tags=None):
        return await self._store_access_request("$create_thread", id=channel_id, name=name, content=content, tags=tags or [])

    async def get_events(self):
        return await self._store_access_request("$events")

    async def get_event_users(self, guild_id, event_id):
        return await self._store_access_request("$event_users", guild_id=guild_id, id=event_id)

    async def set_event_interest(self, guild_id, event_id, interested):
        return await self._store_access_request(
            "$event_rsvp", guild_id=guild_id, id=event_id, interested=bool(interested))

    async def get_messages(self, channel_id, before=None):
        return await self._store_access_request("$get_messages", id=channel_id, before=before)

    async def send_message(self, channel_id, content, reply_to=None):
        return await self._store_access_request("$send_message", id=channel_id, content=content, reply_to=reply_to)

    async def send_typing(self, channel_id):
        return await self._store_access_request("$send_typing", id=channel_id)

    async def watch_channel(self, channel_id):
        # channel_id vide/None = plus aucun salon suivi (fermeture du chat).
        return await self._store_access_request("$watch_channel", id=channel_id or None)

    async def edit_message(self, channel_id, message_id, content):
        return await self._store_access_request("$edit_message", id=channel_id, message_id=message_id, content=content)

    async def set_global_name(self, name):
        return await self._store_access_request("$set_global_name", name=name)

    async def delete_message(self, channel_id, message_id):
        return await self._store_access_request("$delete_message", id=channel_id, message_id=message_id)

    async def add_reaction(self, channel_id, message_id, emoji):
        return await self._store_access_request("$add_reaction", id=channel_id, message_id=message_id, emoji=emoji)

    async def remove_reaction(self, channel_id, message_id, emoji):
        return await self._store_access_request("$remove_reaction", id=channel_id, message_id=message_id, emoji=emoji)

    async def get_local_mute(self, user_id):
        return await self._store_access_request("$get_local_mute", id=user_id)

    async def get_user_volume(self, user_id, context="default"):
        return await self._store_access_request("$get_user_volume", id=user_id, context=context)

    async def toggle_local_mute(self, user_id):
        return await self._store_access_request("$toggle_local_mute", id=user_id)
    async def set_local_mute(self, user_id, muted):
        return await self._store_access_request("$set_local_mute", id=user_id, muted=muted)

    async def get_audio_processing(self):
        return await self._store_access_request("$get_audio_processing")

    async def reload_audio_devices(self):
        return await self._store_access_request("$reload_audio_devices")

    async def set_noise_reduction(self, mode):
        return await self._store_access_request("$set_noise_reduction", mode=mode)

    async def set_echo_cancellation(self, enabled):
        return await self._store_access_request("$set_echo_cancellation", enabled=enabled)

    async def set_automatic_gain_control(self, enabled):
        return await self._store_access_request("$set_automatic_gain_control", enabled=enabled)

    async def get_active_stream(self):
        """Ce que DISCORD dit d'un partage en cours (pas notre cache `is_live`)."""
        return await self._store_access_request("$get_active_stream")

    async def set_stream_quality(self, resolution, frameRate):
        return await self._store_access_request(
            "$set_stream_quality", resolution=resolution, frameRate=frameRate)
