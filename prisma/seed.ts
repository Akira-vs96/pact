import { PrismaClient } from "@prisma/client";
import {
  BUNKER_CARDS_PART_1,
} from "./seedData/bunkerCardsPart1";
import {
  BUNKER_CARDS_PART_2,
} from "./seedData/bunkerCardsPart2";
import {
  BUNKER_CATASTROPHES,
  BUNKER_CATEGORIES,
  BUNKER_EVENTS,
  BUNKER_FACILITIES,
} from "./seedData/bunkerData";
import { EMPIRE_BOT_WORDS_SEED, EMPIRE_THEMES_SEED } from "./seedData/empireData";
import { MAFIA_ROLES_SEED } from "./seedData/mafiaData";

const prisma = new PrismaClient();

function normalizeWord(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/\s+/g, " ");
}

async function main() {
  console.log("Seeding Pact (Пакт) 3NF dictionaries...");

  // 1. Game Types
  const gameTypes = [
    {
      code: "BUNKER",
      title: "Бункер",
      description:
        "Глобальная катастрофа. Мест в убежище ровно вдвое меньше, чем выживших — докажи свою полезность и попади внутрь.",
      minPlayers: 4,
      maxPlayers: 16,
      accentKey: "bunker",
    },
    {
      code: "MAFIA",
      title: "Мафия",
      description:
        "Классическая ночная дедукция без живого ведущего: приложение само ведёт ночь, голосования и проверяет роли.",
      minPlayers: 5,
      maxPlayers: 16,
      accentKey: "mafia",
    },
    {
      code: "EMPIRE",
      title: "Империя",
      description:
        "Блеф, память и ассоциации: угадай чужого персонажа, присоедини соперника к своей Империи и стань единственным Императором.",
      minPlayers: 3,
      maxPlayers: 16,
      accentKey: "empire",
    },
  ];

  for (const gt of gameTypes) {
    await prisma.gameType.upsert({
      where: { code: gt.code },
      update: gt,
      create: gt,
    });
  }

  // 2. Play Modes
  const playModes = [
    {
      code: "ONLINE",
      label: "Онлайн",
      description: "Созвон в Discord или Zoom — у каждого свой экран и полный интерфейс.",
    },
    {
      code: "IN_PERSON",
      label: "За одним столом (Живая встреча)",
      description:
        "Все в одной комнате со своими телефонами: шторка приватности от подглядывания и режим «Главный экран» для ТВ/ноутбука.",
    },
    {
      code: "PASS_AND_PLAY",
      label: "Один телефон на всех (Pass & Play)",
      description:
        "Передавайте одно устройство по кругу с защитным экраном «Передайте телефон игроку [Имя]».",
    },
  ];

  for (const pm of playModes) {
    await prisma.playMode.upsert({
      where: { code: pm.code },
      update: pm,
      create: pm,
    });
  }

  // 3. Game SubModes
  const subModes = [
    // Bunker
    {
      code: "BUNKER_CLASSIC",
      gameTypeCode: "BUNKER",
      title: "Классический стол",
      howItPlays: "По очереди вскрываете по 1 карте и голосуете за лишнего, пока не останется ровно половина.",
      phoneUsage: "Вскрытие карт, спецкарты и тайное голосование.",
      bestFor: "Первой партии и спокойного тактического спора.",
      sortOrder: 1,
    },
    {
      code: "BUNKER_HARDCORE",
      gameTypeCode: "BUNKER",
      title: "Хардкор с событиями и 18+ хаосом",
      howItPlays: "Каждый раунд сервер выбрасывает неожиданное ЧП в бункере, меняющее ценность уже вскрытых карт.",
      phoneUsage: "Вскрытие карт, сводная таблица, события раундов и голосование.",
      bestFor: "Опытных компаний, любящих неожиданные повороты.",
      sortOrder: 2,
    },
    // Mafia
    {
      code: "MAFIA_AUTO_HOST",
      gameTypeCode: "MAFIA",
      title: "Голосовой Авто-ведущий (За одним столом)",
      howItPlays: "Русский диктор и звуковые эффекты сами объявляют ночь, рассвет и ходы — никто не жертвует ролью.",
      phoneUsage: "Тайная роль, ночные действия и голосование.",
      bestFor: "Живой компании за одним столом без отдельного ведущего.",
      sortOrder: 1,
    },
    {
      code: "MAFIA_ONLINE",
      gameTypeCode: "MAFIA",
      title: "Тихий режим (Онлайн / Без озвучки)",
      howItPlays: "Тихий интерфейс с таймерами фаз для игры через Discord, Zoom или чат.",
      phoneUsage: "Все фазы и ночные действия на экране без звука.",
      bestFor: "Созвонов или тихих вечеров.",
      sortOrder: 2,
    },
    // Empire
    {
      code: "EMPIRE_FLASH",
      gameTypeCode: "EMPIRE",
      title: "Вспышка памяти (Живая игра без телефонов)",
      howItPlays: "Все тайно вводят слово, затем отсчёт 5..1 и список вспыхивает на 5–10 сек и скрывается. Дальше играете вживую!",
      phoneUsage: "Только ввод слова, вспышка списка и голосование за повторный показ.",
      bestFor: "Шумной вечеринки вживую, чтобы отложить телефоны.",
      sortOrder: 1,
    },
    {
      code: "EMPIRE_INTERACTIVE",
      gameTypeCode: "EMPIRE",
      title: "Интерактивная Империя",
      howItPlays: "После короткой вспышки списка вы отмечаете угадывания прямо в телефоне, а сайт строит дерево Империй.",
      phoneUsage: "Ввод слова, выбор цели и учёт захватов на экране.",
      bestFor: "Онлайн-встреч и компаний, любящих наглядную карту вассалов.",
      sortOrder: 2,
    },
  ];

  for (const sm of subModes) {
    await prisma.gameSubMode.upsert({
      where: { code: sm.code },
      update: sm,
      create: sm,
    });
  }

  // Clean up deprecated EMPIRE_MULTI_SPY submode if present
  await prisma.room.updateMany({
    where: { subModeCode: "EMPIRE_MULTI_SPY" },
    data: { subModeCode: "EMPIRE_FLASH" },
  });
  await prisma.gameSubMode.deleteMany({
    where: { code: "EMPIRE_MULTI_SPY" },
  });

  // 4. Room Statuses
  const roomStatuses = [
    { code: "LOBBY", label: "Ожидание игроков" },
    { code: "IN_PROGRESS", label: "Игра идёт" },
    { code: "FINISHED", label: "Игра завершена" },
  ];

  for (const rs of roomStatuses) {
    await prisma.roomStatus.upsert({
      where: { code: rs.code },
      update: rs,
      create: rs,
    });
  }

  // 5. Game Phases
  const gamePhases = [
    // Bunker
    { code: "BUNKER_CATASTROPHE", gameTypeCode: "BUNKER", label: "Катастрофа и бункер", stepOrder: 1 },
    { code: "BUNKER_REVEAL", gameTypeCode: "BUNKER", label: "Вскрытие карт", stepOrder: 2 },
    { code: "BUNKER_SPEECH", gameTypeCode: "BUNKER", label: "Выступление", stepOrder: 3 },
    { code: "BUNKER_DISCUSS", gameTypeCode: "BUNKER", label: "Обсуждение", stepOrder: 4 },
    { code: "BUNKER_VOTE", gameTypeCode: "BUNKER", label: "Тайное голосование", stepOrder: 5 },
    { code: "BUNKER_TIEBREAK", gameTypeCode: "BUNKER", label: "Переголосование", stepOrder: 6 },
    { code: "BUNKER_RESULT", gameTypeCode: "BUNKER", label: "Итоги выживания", stepOrder: 7 },
    // Mafia
    { code: "MAFIA_MEET", gameTypeCode: "MAFIA", label: "Знакомство мафии", stepOrder: 1 },
    { code: "MAFIA_DAY", gameTypeCode: "MAFIA", label: "Дневное обсуждение", stepOrder: 2 },
    { code: "MAFIA_VOTE", gameTypeCode: "MAFIA", label: "Суд и голосование", stepOrder: 3 },
    { code: "MAFIA_LAST_WORD", gameTypeCode: "MAFIA", label: "Последнее слово", stepOrder: 4 },
    { code: "MAFIA_NIGHT", gameTypeCode: "MAFIA", label: "Ночь в городе", stepOrder: 5 },
    { code: "MAFIA_MORNING", gameTypeCode: "MAFIA", label: "Утренняя сводка", stepOrder: 6 },
    { code: "MAFIA_RESULT", gameTypeCode: "MAFIA", label: "Финал партии", stepOrder: 7 },
    // Empire
    { code: "EMPIRE_SUBMIT", gameTypeCode: "EMPIRE", label: "Загадывание слов", stepOrder: 1 },
    { code: "EMPIRE_COUNTDOWN", gameTypeCode: "EMPIRE", label: "Обратный отсчёт", stepOrder: 2 },
    { code: "EMPIRE_MEMORIZE", gameTypeCode: "EMPIRE", label: "Вспышка списка", stepOrder: 3 },
    { code: "EMPIRE_LIVE_PLAY", gameTypeCode: "EMPIRE", label: "Живая игра", stepOrder: 4 },
    { code: "EMPIRE_GUESS", gameTypeCode: "EMPIRE", label: "Захват империй", stepOrder: 5 },
    { code: "EMPIRE_RESULT", gameTypeCode: "EMPIRE", label: "Коронация Императора", stepOrder: 6 },
  ];

  for (const gp of gamePhases) {
    await prisma.gamePhase.upsert({
      where: { code: gp.code },
      update: gp,
      create: gp,
    });
  }

  // 6. Bunker Catastrophes (idempotent by title)
  const existingCats = await prisma.bunkerCatastrophe.findMany({ select: { id: true, title: true } });
  const existingCatMap = new Map(existingCats.map((c) => [c.title, c.id]));
  const catsToCreate = BUNKER_CATASTROPHES.filter((c) => !existingCatMap.has(c.title));
  if (catsToCreate.length > 0) {
    await prisma.bunkerCatastrophe.createMany({ data: catsToCreate });
  }
  for (const c of BUNKER_CATASTROPHES) {
    const id = existingCatMap.get(c.title);
    if (id) {
      await prisma.bunkerCatastrophe.update({ where: { id }, data: { isAdult: c.isAdult } });
    }
  }

  // 7. Bunker Facilities (idempotent by title)
  const existingFacs = await prisma.bunkerFacility.findMany({ select: { id: true, title: true } });
  const existingFacMap = new Map(existingFacs.map((f) => [f.title, f.id]));
  const facsToCreate = BUNKER_FACILITIES.filter((f) => !existingFacMap.has(f.title));
  if (facsToCreate.length > 0) {
    await prisma.bunkerFacility.createMany({ data: facsToCreate });
  }
  for (const f of BUNKER_FACILITIES) {
    const id = existingFacMap.get(f.title);
    if (id) {
      await prisma.bunkerFacility.update({ where: { id }, data: { isAdult: f.isAdult } });
    }
  }

  // 8. Bunker Events (idempotent by title)
  const existingEvents = await prisma.bunkerEvent.findMany({ select: { id: true, title: true } });
  const existingEventSet = new Set(existingEvents.map((e) => e.title));
  const eventsToCreate = BUNKER_EVENTS.filter((e) => !existingEventSet.has(e.title));
  if (eventsToCreate.length > 0) {
    await prisma.bunkerEvent.createMany({ data: eventsToCreate });
  }

  // 9. Bunker Card Categories
  for (const cat of BUNKER_CATEGORIES) {
    await prisma.bunkerCardCategory.upsert({
      where: { code: cat.code },
      update: cat,
      create: cat,
    });
  }

  // 10. Bunker Cards (idempotent by categoryCode + title)
  const existingCards = await prisma.bunkerCard.findMany({
    select: { id: true, categoryCode: true, title: true },
  });
  const existingCardMap = new Map(
    existingCards.map((c) => [`${c.categoryCode}::${c.title}`, c.id])
  );
  const allBunkerCards = [...BUNKER_CARDS_PART_1, ...BUNKER_CARDS_PART_2];
  const cardsToCreate = allBunkerCards.filter(
    (c) => !existingCardMap.has(`${c.categoryCode}::${c.title}`)
  );
  if (cardsToCreate.length > 0) {
    await prisma.bunkerCard.createMany({ data: cardsToCreate });
  }

  // 11. Mafia Roles
  for (const mr of MAFIA_ROLES_SEED) {
    await prisma.mafiaRole.upsert({
      where: { code: mr.code },
      update: mr,
      create: mr,
    });
  }

  // 12. Empire Themes (idempotent by title)
  const existingThemes = await prisma.empireTheme.findMany({ select: { id: true, title: true } });
  const existingThemeMap = new Map(existingThemes.map((t) => [t.title, t.id]));
  const themesToCreate = EMPIRE_THEMES_SEED.filter((t) => !existingThemeMap.has(t.title));
  if (themesToCreate.length > 0) {
    await prisma.empireTheme.createMany({ data: themesToCreate });
  }
  for (const t of EMPIRE_THEMES_SEED) {
    const id = existingThemeMap.get(t.title);
    if (id) {
      await prisma.empireTheme.update({ where: { id }, data: { isAdult: t.isAdult } });
    }
  }

  // Reload themes to link bot words
  const allThemes = await prisma.empireTheme.findMany({ select: { id: true, title: true } });
  const themeIdByTitle = new Map(allThemes.map((t) => [t.title, t.id]));

  // 13. Empire Bot Words (strict sync: delete stale/mismatched, insert missing, update flags)
  const existingBotWords = await prisma.empireBotWord.findMany({
    select: { id: true, themeId: true, wordDisplay: true, wordNormalized: true, isAdult: true },
  });
  const existingBotMap = new Map(
    existingBotWords.map((w) => [`${w.themeId ?? "null"}::${w.wordNormalized}`, w])
  );

  const desiredKeys = new Set<string>();
  const botWordsToCreate: {
    themeId: number | null;
    wordDisplay: string;
    wordNormalized: string;
    isAdult: boolean;
  }[] = [];
  const botWordsToUpdate: { id: number; wordDisplay: string; isAdult: boolean }[] = [];

  for (const bw of EMPIRE_BOT_WORDS_SEED) {
    let themeId: number | null = null;
    if (bw.themeTitle !== null) {
      const resolvedId = themeIdByTitle.get(bw.themeTitle);
      if (resolvedId === undefined) {
        console.warn(`[Seed] Warning: Empire theme not found for bot word: "${bw.themeTitle}" -> "${bw.wordDisplay}"`);
        continue;
      }
      themeId = resolvedId;
    }

    const wordNormalized = normalizeWord(bw.wordDisplay);
    const key = `${themeId ?? "null"}::${wordNormalized}`;
    if (desiredKeys.has(key)) continue;
    desiredKeys.add(key);

    const existing = existingBotMap.get(key);
    if (!existing) {
      botWordsToCreate.push({
        themeId,
        wordDisplay: bw.wordDisplay,
        wordNormalized,
        isAdult: bw.isAdult,
      });
    } else if (existing.isAdult !== bw.isAdult || existing.wordDisplay !== bw.wordDisplay) {
      botWordsToUpdate.push({
        id: existing.id,
        wordDisplay: bw.wordDisplay,
        isAdult: bw.isAdult,
      });
    }
  }

  const staleIds = existingBotWords
    .filter((w) => !desiredKeys.has(`${w.themeId ?? "null"}::${w.wordNormalized}`))
    .map((w) => w.id);

  if (staleIds.length > 0) {
    await prisma.empireBotWord.deleteMany({ where: { id: { in: staleIds } } });
    console.log(`Removed ${staleIds.length} stale/mismatched empire bot words.`);
  }

  if (botWordsToCreate.length > 0) {
    await prisma.empireBotWord.createMany({ data: botWordsToCreate, skipDuplicates: true });
  }

  for (const u of botWordsToUpdate) {
    await prisma.empireBotWord.update({
      where: { id: u.id },
      data: { wordDisplay: u.wordDisplay, isAdult: u.isAdult },
    });
  }

  // Log final counts
  const [catCount, facCount, evCount, cardCount, themeCount, botCount] = await Promise.all([
    prisma.bunkerCatastrophe.count(),
    prisma.bunkerFacility.count(),
    prisma.bunkerEvent.count(),
    prisma.bunkerCard.count(),
    prisma.empireTheme.count(),
    prisma.empireBotWord.count(),
  ]);

  console.log(
    `Seed completed: ${catCount} catastrophes, ${facCount} bunkers, ${evCount} events, ${cardCount} bunker cards, ${themeCount} empire themes, ${botCount} empire bot words.`
  );
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
