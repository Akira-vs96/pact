export interface MafiaRoleSeed {
  code: string;
  title: string;
  team: "TOWN" | "MAFIA" | "SOLO";
  description: string;
  nightOrder: number;
  isAdult: boolean;
}

export const MAFIA_ROLES_SEED: MafiaRoleSeed[] = [
  {
    code: "CIVILIAN",
    title: "Мирный житель",
    team: "TOWN",
    description: "Обычный горожанин без ночных действий. Ищет мафию на дневном обсуждении.",
    nightOrder: 99,
    isAdult: false,
  },
  {
    code: "MAFIA",
    title: "Мафия",
    team: "MAFIA",
    description: "Знает всех членов клана. Ночью голосует за устранение мирного жителя.",
    nightOrder: 2,
    isAdult: false,
  },
  {
    code: "DON",
    title: "Дон мафии",
    team: "MAFIA",
    description: "Глава клана. Участвует в ночном выстреле и каждую ночь ищет Комиссара.",
    nightOrder: 2,
    isAdult: false,
  },
  {
    code: "COMMISSIONER",
    title: "Комиссар",
    team: "TOWN",
    description: "Каждую ночь проверяет одного игрока и узнаёт, относится ли он к мафии.",
    nightOrder: 3,
    isAdult: false,
  },
  {
    code: "DOCTOR",
    title: "Доктор",
    team: "TOWN",
    description:
      "Каждую ночь лечит одного игрока, спасая от гибели. Нельзя лечить одного и того же дважды подряд.",
    nightOrder: 4,
    isAdult: false,
  },
  {
    code: "MANIAC",
    title: "Маньяк",
    team: "SOLO",
    description: "Одиночка, играющий сам за себя. Каждую ночь выбирает собственную жертву.",
    nightOrder: 5,
    isAdult: false,
  },
  // 18+ Roles
  {
    code: "COURTESAN",
    title: "Куртизанка",
    team: "TOWN",
    description:
      "18+ роль. Ночью посещает выбранного игрока и блокирует его ночное действие (выстрел, проверку или лечение).",
    nightOrder: 1,
    isAdult: true,
  },
  {
    code: "STRIPPER",
    title: "Стриптизёр",
    team: "TOWN",
    description:
      "18+ роль. Устраивает приватное шоу выбранному игроку, полностью отвлекая его от ночного хода.",
    nightOrder: 1,
    isAdult: true,
  },
  {
    code: "LAWYER",
    title: "Адвокат мафии",
    team: "MAFIA",
    description:
      "18+ роль. Играет за мафию. Ночью оформляет алиби выбранному игроку — Комиссар увидит его мирным.",
    nightOrder: 2,
    isAdult: true,
  },
  {
    code: "WEREWOLF",
    title: "Оборотень",
    team: "TOWN",
    description:
      "18+ роль. Начинает как мирный, но если мафия стреляет в него ночью — не погибает, а переходит в клан Мафии.",
    nightOrder: 6,
    isAdult: true,
  },
];
