// What `sgi` can do, so your editor can complete and check it. Not part of the finished plugin.
// Full guides: https://steamgameidler.com/docs/plugins

declare const sgi: Sgi

interface Sgi {
  id: string
  version: string
  appVersion: string
  platform: 'windows' | 'linux' | 'macos'
  /** SGI's language, such as 'en-US' or 'de-DE'. */
  language: string
  /** Null for a plugin with "scope": "app". */
  account: { steamId: string } | null

  /** Listens for an event. Returns a function that stops listening. */
  on(event: 'language-changed', listener: (language: string) => void): () => void
  on(event: 'settings-changed', listener: (settings: Record<string, any>) => void): () => void
  /** What `sgi.idle.get()` answers with changed. */
  on(event: 'idle-changed', listener: (idling: SgiIdling) => void): () => void
  /** What `sgi.features.get()` answers with changed. Needs `features`. */
  on(event: 'features-changed', listener: (features: SgiFeatures) => void): () => void
  /** SGI just did something for this account. Needs `features`. */
  on(event: 'activity', listener: (activity: SgiActivity) => void): () => void
  /** Background only. SGI is closing or the account signed out. You have 3 seconds to finish up. */
  on(
    event: 'stopping',
    listener: (event: { reason: 'closing' | 'signed-out' }) => void | Promise<void>,
  ): () => void
  /** Steam's connection dropped, or came back after that. What happened in between isn't sent. */
  on(event: 'steam-disconnected' | 'steam-connected', listener: () => void): () => void
  /** Background only. Discord started or closed. Only sent once there's been a status to show. */
  on(event: 'discord-connected' | 'discord-disconnected', listener: () => void): () => void
  /** Background only. The user stopped this plugin's games from the Idling page. */
  on(event: 'idle-stopped', listener: () => void): () => void
  /** Background only. */
  on(
    event: 'steam-notification',
    listener: (event: SteamMessage & { method: string }) => void,
  ): () => void
  /** Background only. */
  on(
    event: 'steam-message',
    listener: (event: SteamMessage & { msgType: number }) => void,
  ): () => void
  /** Background only. */
  on(
    event: 'steam-game-message',
    listener: (event: SteamMessage & { appId: number; msgType: number }) => void,
  ): () => void
  /** Pages only. */
  on(event: 'theme-changed', listener: (theme: SgiTheme) => void): () => void
  /** Pages only: whatever the background script sent with `sgi.ui.send`. */
  on(event: string, listener: (data: any) => void): () => void

  steam: {
    /** Calls a service method, such as 'Player.GetOwnedGames#1'. Needs `steam:<Service>`, or
     * `steam:<Service>:write` to change things with a service that's otherwise read-only. */
    call(method: string, message?: object | Uint8Array, options?: SteamOptions): Promise<SteamReply>
    /** Sends any other Steam message, by number. Needs `steam-messages`, or `steam:Player` for 9330. */
    send(
      msgType: number,
      message?: object | Uint8Array,
      options?: SteamOptions,
    ): Promise<SteamReply>
    /** Sends a message to a game's servers while it's idling. Needs `steam-game-servers`. */
    sendToGame(
      appId: number,
      msgType: number,
      message?: object | Uint8Array,
      options?: SteamOptions,
    ): Promise<SteamReply>
    /** Chooses what to hear from Steam. Replaces the previous choice. */
    listen(what: { notifications?: string[]; messages?: number[]; games?: number[] }): Promise<void>
    /** Reads a message that arrived as bytes, such as a game server's. `type` describes it, or is the
     * name of one SGI knows. */
    decode(
      bytes: Uint8Array,
      type: string | SteamField[],
      types?: Record<string, SteamField[]>,
    ): Promise<any>
    /** The other way around. */
    encode(
      message: object,
      type: string | SteamField[],
      types?: Record<string, SteamField[]>,
    ): Promise<Uint8Array>
    /** Like fetch, for Steam's website and Web API, signed in as the user. */
    fetch(url: string | URL, options?: SgiFetchOptions): Promise<SgiResponse>
    /** Whether the account has a Steam Web API key, never the key itself. Needs `steam-web-read`. */
    apiKey(): Promise<{ exists: boolean; domain: string | null }>
    /** Where the account is signed in. Needs `steam-web-read`. */
    devices(): Promise<SgiDevice[]>
  }

  /** Needs `net:<host>`. */
  fetch(url: string | URL, options?: SgiFetchOptions): Promise<SgiResponse>

  games: {
    /** The account's games, without hidden ones. Needs `steam:Player`. */
    list(): Promise<{ appId: number; name: string; playtimeMinutes: number; lastPlayed: number }[]>
  }

  idle: {
    /** Starts idling a game, or a list of them. Needs `idle`, like all but `get`. */
    add(games: SgiIdleGame | SgiIdleGame[]): Promise<SgiIdling>
    /** Stops idling a game, or a list of them. */
    remove(appIds: number | number[]): Promise<SgiIdling>
    /** Replaces this plugin's whole list. */
    set(games: SgiIdleGame[]): Promise<SgiIdling>
    get(): Promise<SgiIdling>
    stop(): Promise<SgiIdling>
  }

  /** SGI's own features. Needs `features`, and `features-start` for `start`. */
  features: {
    get(): Promise<SgiFeatures>
    stop(feature: keyof SgiFeatures): Promise<void>
    /** The same as the user pressing Start, with the same limits. */
    start(feature: keyof SgiFeatures): Promise<void>
  }

  /** What SGI did for the account. `months` goes by the user's clock, such as '2027-01'. Needs `features`. */
  history: { get(): Promise<{ today: SgiCounts; months: Record<string, SgiCounts> }> }

  storage: {
    get<T = any>(key: string, fallback?: T): Promise<T>
    set(key: string, value: unknown): Promise<void>
    remove(key: string): Promise<void>
    keys(prefix?: string): Promise<string[]>
  }

  settings: {
    get(key: string): Promise<any>
    all(): Promise<Record<string, any>>
    set(key: string, value: unknown): Promise<void>
  }

  /** The system's secure storage, for tokens and keys. Needs `secrets`. */
  secrets: {
    get(key: string): Promise<string | null>
    set(key: string, value: string): Promise<void>
    remove(key: string): Promise<void>
  }

  files: {
    /** Asks the user to pick. Empty if they cancelled. */
    pick(options?: {
      folder?: boolean
      multiple?: boolean
      write?: boolean
      extensions?: string[]
    }): Promise<SgiFile[]>
    /** Everything picked before and not forgotten. */
    picked(): Promise<SgiFile[]>
    forget(file: SgiFile): Promise<void>
    list(folder: SgiFile, path?: string): Promise<{ name: string; folder: boolean; size: number }[]>
    read(file: SgiFile, path?: string): Promise<Uint8Array>
    readText(file: SgiFile, path?: string): Promise<string>
    write(file: SgiFile, data: string | Uint8Array | ArrayBuffer, path?: string): Promise<void>
    remove(folder: SgiFile, path: string): Promise<void>
    /** Asks where to save. False if the user cancelled. */
    saveAs(name: string, data: string | Uint8Array | ArrayBuffer): Promise<boolean>
  }

  /** SGI 6.7.1 and newer. A status on the user's Discord profile, under your own Discord application.
   * Needs `discord-status`, and `discordAppId` in the manifest. */
  discord: {
    /** Replaces the previous one, and stays until it's cleared or the plugin stops. Resolves with whether
     * it's showing now. False means Discord isn't running, and SGI shows it once it is. */
    setStatus(status: SgiDiscordStatus): Promise<boolean>
    clearStatus(): Promise<void>
  }

  /** Needs `clipboard`. */
  clipboard: { read(): Promise<string>; write(text: string): Promise<void> }

  /** Needs `notifications`. */
  notify(title: string, body?: string): Promise<void>

  /** Opens an https link in the user's browser. */
  openLink(url: string | URL): Promise<void>

  /** Background only. */
  ui: {
    /** Answers `sgi.background.call(name, data)` from a page. */
    handle(name: string, handler: (data: any) => unknown): void
    /** Sends an event to the plugin's open pages. */
    send(event: string, data?: unknown): Promise<void>
    /** The number beside the plugin in the sidebar. 0 hides it. */
    setBadge(count: number): Promise<void>
    /** The dot that shows it's doing something. */
    setRunning(running: boolean): Promise<void>
    /** One line under the plugin's name on the Plugins page. */
    setStatus(text: string | null): Promise<void>
  }

  /** Background only. A raw connection. Needs `net:<host>`. */
  connect(options: { host: string; port: number; type?: 'tcp' | 'tls' | 'udp' }): Promise<{
    ondata: ((data: Uint8Array) => void) | null
    onclose: ((error?: string) => void) | null
    write(data: string | Uint8Array | ArrayBuffer): Promise<void>
    close(): Promise<void>
  }>

  /** Pages only. Asks the background script, which answers with `sgi.ui.handle`. */
  background: { call<T = any>(name: string, data?: unknown): Promise<T> }
  /** Pages only, in SGI's main window. Shows one of SGI's own pages. */
  openPage(
    page:
      | 'games'
      | 'idling'
      | 'favorites'
      | 'free-games'
      | 'card-farming'
      | 'achievement-unlocker'
      | 'auto-idle'
      | 'inventory-manager'
      | 'leaderboard',
  ): Promise<void>
  /** A game's achievements. The account has to have the game. */
  openPage(page: 'achievements', options: { appId: number }): Promise<void>
  /** Pages only. Resolves once `sgi.account`, `sgi.theme` and the rest are filled in. */
  ready: Promise<Sgi>
  /** Pages only. */
  theme: SgiTheme
  /** Pages only. Small windows, each showing one of the plugin's pages. */
  windows: {
    /** Opening the same `id` again brings that window to the front. */
    open(options: {
      id: string
      /** The id of a page in the manifest. The first one unless you say. */
      page?: string
      title?: string
      width?: number
      height?: number
      /** What the page inside gets as `sgi.window.data`. */
      data?: unknown
    }): Promise<void>
  }
  /** Pages only. The small window this page is in, or null in SGI's main one. */
  window: { id: string; data: any } | null
}

interface SgiTheme {
  scheme: 'light' | 'dark'
  variables: Record<string, string>
}

interface SgiIdleGame {
  appId: number
  name: string
}

interface SgiIdling {
  /** App ids this plugin asked for. */
  mine: number[]
  /** App ids that are idling, for the whole account. */
  idling: number[]
  /** The user is playing on another device, so nothing counts until they stop. */
  paused: boolean
}

interface SgiFeatures {
  cardFarming: {
    running: boolean
    /** Unix milliseconds, 0 if it isn't running. */
    startedAt: number
    cardsDropped: number
    games: { appId: number; name: string; dropsLeft: number }[]
    /** How many more games are in line. */
    waiting: number
  }
  achievementUnlocker: {
    running: boolean
    startedAt: number
    unlocked: number
    games: { appId: number; name: string; achievementsLeft: number }[]
    waiting: number
  }
  autoIdle: { running: boolean; games: number[] }
}

interface SgiActivity {
  /** More can be added, so ignore the ones you don't know. */
  type:
    | 'cards'
    | 'achievements'
    | 'freeGames'
    | 'badges'
    | 'boosters'
    | 'gems'
    | 'itemsListed'
    | 'gamesRotated'
    | (string & {})
  /** Null when it isn't about one game. */
  appId: number | null
  count: number
  /** For `achievements`: their names in Steam's own data. */
  achievementIds?: string[]
}

interface SgiCounts {
  /** Two games idling for an hour count as two hours. */
  idleSeconds: number
  cards: number
  achievements: number
  freeGames: number
  /** Badge levels. */
  badges: number
  boosters: number
  gems: number
  itemsListed: number
}

interface SgiDevice {
  /** Only good for telling devices apart. */
  id: string
  name: string
  /** The one SGI is using. */
  isCurrent: boolean
  /** Unix seconds, 0 if Steam doesn't say. */
  firstSeen: number
  lastSeen: number
  country: string | null
  city: string | null
}

interface SgiDiscordStatus {
  /** 'playing' unless you change it. */
  type?: 'playing' | 'listening' | 'watching' | 'competing'
  /** The first line under your application's name. Cut off after 128 characters, like all text here. */
  details?: string
  /** The second line. */
  state?: string
  /** Shows how long it's been, from a time like `Date.now()`. */
  startedAt?: number
  /** Shows how long is left. */
  endsAt?: number
  /** `image` is the name of a picture you uploaded to your Discord application, or an https link. */
  large?: { image: string; text?: string }
  /** A small round one in the corner of the large one. */
  small?: { image: string; text?: string }
  /** Up to 2. Only other people can see and click them. */
  buttons?: { label: string; url: string }[]
  /** What to show beside the user's name in lists. Your application's name unless you change it. */
  shortText?: 'name' | 'details' | 'state'
}

interface SgiFile {
  id: string
  name: string
  folder: boolean
  write: boolean
}

interface SteamMessage {
  /** The message as an object, if SGI has a definition of it. */
  message?: any
  /** The same thing as bytes. */
  body: Uint8Array
}

interface SteamReply extends SteamMessage {
  /** 1 is success. */
  eResult: number
}

/** Such as [1, 'appid', 'uint32'], [2, 'tags', 'repeated string'] or [3, 'item', '.Item']. */
type SteamField = [number: number, name: string, type: string]

interface SteamOptions {
  /** How long to wait for a reply. 10 seconds unless you change it, 2 minutes at most. */
  timeoutMs?: number
  /** False to send without waiting for a reply. */
  awaitReply?: boolean
  isProto?: boolean
  requestType?: SteamField[]
  replyType?: SteamField[]
  /** Messages those two mention that SGI doesn't know, by name. */
  types?: Record<string, SteamField[]>
}

interface SgiFetchOptions {
  method?: string
  headers?: Record<string, string>
  body?: string | URLSearchParams | Uint8Array | ArrayBuffer
  /** 30 seconds unless you change it, 2 minutes at most. */
  timeoutMs?: number
}

interface SgiResponse {
  ok: boolean
  status: number
  url: string
  headers: Headers
  json(): Promise<any>
  text(): Promise<string>
  bytes(): Promise<Uint8Array>
  arrayBuffer(): Promise<ArrayBuffer>
}
