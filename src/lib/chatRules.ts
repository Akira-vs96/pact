export type ChatChannel = "GENERAL" | "MAFIA" | "DEAD";

export interface ChatPermissions {
  enabled: boolean;
  readableChannels: ChatChannel[];
  writableChannels: ChatChannel[];
  voiceChannel: ChatChannel | null;
  defaultChannel: ChatChannel;
  phaseNotice: string | null;
}

export interface ChatPermissionInput {
  playModeCode: string;
  gameTypeCode: string;
  statusCode: string;
  phaseCode?: string | null;
  isAlive: boolean;
  mafiaRoleCode?: string | null;
  isLastWordSpeaker?: boolean;
}

const MAFIA_CLAN_ROLES = new Set(["MAFIA", "DON", "LAWYER"]);

/**
 * Computes strict channel and voice permissions for a player.
 * Chat and voice are strictly disabled outside ONLINE mode.
 */
export function computeChatPermissions(input: ChatPermissionInput): ChatPermissions {
  if (input.playModeCode !== "ONLINE") {
    return {
      enabled: false,
      readableChannels: [],
      writableChannels: [],
      voiceChannel: null,
      defaultChannel: "GENERAL",
      phaseNotice: null,
    };
  }

  const phase = input.phaseCode ?? null;

  // Lobby, finished room, or result screen -> open GENERAL chat & voice for everyone
  if (
    input.statusCode === "LOBBY" ||
    input.statusCode === "FINISHED" ||
    Boolean(phase?.endsWith("_RESULT"))
  ) {
    return {
      enabled: true,
      readableChannels: ["GENERAL"],
      writableChannels: ["GENERAL"],
      voiceChannel: "GENERAL",
      defaultChannel: "GENERAL",
      phaseNotice: null,
    };
  }

  // Empire: chat & voice open to all participants throughout the match
  if (input.gameTypeCode === "EMPIRE") {
    return {
      enabled: true,
      readableChannels: ["GENERAL"],
      writableChannels: ["GENERAL"],
      voiceChannel: "GENERAL",
      defaultChannel: "GENERAL",
      phaseNotice: null,
    };
  }

  // Bunker: eliminated players move to read-only GENERAL + DEAD observer chat/voice
  if (input.gameTypeCode === "BUNKER") {
    if (input.isAlive) {
      return {
        enabled: true,
        readableChannels: ["GENERAL"],
        writableChannels: ["GENERAL"],
        voiceChannel: "GENERAL",
        defaultChannel: "GENERAL",
        phaseNotice: null,
      };
    }
    return {
      enabled: true,
      readableChannels: ["GENERAL", "DEAD"],
      writableChannels: ["DEAD"],
      voiceChannel: "DEAD",
      defaultChannel: "DEAD",
      phaseNotice: "Вы изгнаны из бункера — общий чат только для чтения, доступен чат наблюдателей.",
    };
  }

  // Mafia: strict day / night / dead isolation
  if (input.gameTypeCode === "MAFIA") {
    if (!input.isAlive) {
      if (
        input.isLastWordSpeaker &&
        (phase === "MAFIA_LAST_WORD" || phase === "MAFIA_MORNING")
      ) {
        return {
          enabled: true,
          readableChannels: ["GENERAL", "DEAD"],
          writableChannels: ["GENERAL"],
          voiceChannel: "GENERAL",
          defaultChannel: "GENERAL",
          phaseNotice: "Ваше последнее слово — общий чат и голос временно открыты.",
        };
      }
      return {
        enabled: true,
        readableChannels: ["GENERAL", "DEAD"],
        writableChannels: ["DEAD"],
        voiceChannel: "DEAD",
        defaultChannel: "DEAD",
        phaseNotice: "Вы выбыли — доступен только чат наблюдателей.",
      };
    }

    const isMafiaClan = Boolean(input.mafiaRoleCode && MAFIA_CLAN_ROLES.has(input.mafiaRoleCode));
    const isNight = phase === "MAFIA_NIGHT" || phase === "MAFIA_MEET";

    if (isNight) {
      if (isMafiaClan) {
        return {
          enabled: true,
          readableChannels: ["GENERAL", "MAFIA"],
          writableChannels: ["MAFIA"],
          voiceChannel: "MAFIA",
          defaultChannel: "MAFIA",
          phaseNotice: "Ночь в городе — открыт приватный канал клана Мафии.",
        };
      }
      return {
        enabled: true,
        readableChannels: ["GENERAL"],
        writableChannels: [],
        voiceChannel: null,
        defaultChannel: "GENERAL",
        phaseNotice: "Ночь в городе — общий чат и голос заблокированы до утра.",
      };
    }

    // Day phases: MAFIA_DAY, MAFIA_VOTE, MAFIA_MORNING
    return {
      enabled: true,
      readableChannels: isMafiaClan ? ["GENERAL", "MAFIA"] : ["GENERAL"],
      writableChannels: ["GENERAL"],
      voiceChannel: "GENERAL",
      defaultChannel: "GENERAL",
      phaseNotice: null,
    };
  }

  return {
    enabled: true,
    readableChannels: ["GENERAL"],
    writableChannels: ["GENERAL"],
    voiceChannel: "GENERAL",
    defaultChannel: "GENERAL",
    phaseNotice: null,
  };
}
