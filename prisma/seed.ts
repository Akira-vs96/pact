import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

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

  // 2. Room Statuses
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

  // 3. Game Phases
  const gamePhases = [
    // Bunker
    { code: "BUNKER_CATASTROPHE", gameTypeCode: "BUNKER", label: "Катастрофа и бункер", stepOrder: 1 },
    { code: "BUNKER_REVEAL", gameTypeCode: "BUNKER", label: "Вскрытие карт", stepOrder: 2 },
    { code: "BUNKER_VOTE", gameTypeCode: "BUNKER", label: "Тайное голосование", stepOrder: 3 },
    { code: "BUNKER_TIEBREAK", gameTypeCode: "BUNKER", label: "Переголосование", stepOrder: 4 },
    { code: "BUNKER_RESULT", gameTypeCode: "BUNKER", label: "Итоги выживания", stepOrder: 5 },
    // Mafia
    { code: "MAFIA_MEET", gameTypeCode: "MAFIA", label: "Знакомство мафии", stepOrder: 1 },
    { code: "MAFIA_DAY", gameTypeCode: "MAFIA", label: "Дневное обсуждение", stepOrder: 2 },
    { code: "MAFIA_VOTE", gameTypeCode: "MAFIA", label: "Дневное голосование", stepOrder: 3 },
    { code: "MAFIA_NIGHT", gameTypeCode: "MAFIA", label: "Ночь в городе", stepOrder: 4 },
    { code: "MAFIA_MORNING", gameTypeCode: "MAFIA", label: "Утренняя сводка", stepOrder: 5 },
    { code: "MAFIA_RESULT", gameTypeCode: "MAFIA", label: "Финал партии", stepOrder: 6 },
    // Empire
    { code: "EMPIRE_SUBMIT", gameTypeCode: "EMPIRE", label: "Загадывание слов", stepOrder: 1 },
    { code: "EMPIRE_MEMORIZE", gameTypeCode: "EMPIRE", label: "Запоминание списка", stepOrder: 2 },
    { code: "EMPIRE_GUESS", gameTypeCode: "EMPIRE", label: "Захват империй", stepOrder: 3 },
    { code: "EMPIRE_RESULT", gameTypeCode: "EMPIRE", label: "Коронация Императора", stepOrder: 4 },
  ];

  for (const gp of gamePhases) {
    await prisma.gamePhase.upsert({
      where: { code: gp.code },
      update: gp,
      create: gp,
    });
  }

  // 4. Bunker Catastrophes
  const existingCatastrophes = await prisma.bunkerCatastrophe.count();
  if (existingCatastrophes === 0) {
    await prisma.bunkerCatastrophe.createMany({
      data: [
        {
          title: "Ядерная зима",
          description:
            "Серия термоядерных ударов подняла в стратосферу миллионы тонн пепла. Температура на поверхности упала до -45°C, солнце не пробивается сквозь облака.",
          severity: 18,
          survivalRequirement: "Нужны врачи, инженеры энергосистем, агрономы и специалисты по радиационной защите.",
        },
        {
          title: "Пандемия «Алый Штамм»",
          description:
            "Неизвестный вирус поражает нервную систему за 72 часа. Большие города опустели, а воздух снаружи остаётся опасным минимум 18 месяцев.",
          severity: 17,
          survivalRequirement: "Критически важны медики, биологи, химики и строгий контроль здоровья внутри убежища.",
        },
        {
          title: "Пробуждение супервулкана",
          description:
            "Извержение кальдеры накрыло континент слоем вулканического пепла. Кислотные дожди разрушают технику, водоёмы отравлены серой.",
          severity: 16,
          survivalRequirement: "Потребуются специалисты по фильтрации воды, механики, геологи и организаторы.",
        },
        {
          title: "Падение астероида «Апофис-Б»",
          description:
            "Удар космического тела вызвал глобальные цунами и серию землетрясений. Поверхность превратилась в руины с ядовитыми испарениями.",
          severity: 19,
          survivalRequirement: "Необходимы строители, спасатели, психологи и люди с крепким здоровьем.",
        },
        {
          title: "Восстание автономного ИИ",
          description:
            "Военная нейросеть перехватила управление дронами и инфраструктурой. Любое радиоизлучение на поверхности мгновенно привлекает рои охотников.",
          severity: 17,
          survivalRequirement: "Ценны программисты, связисты, электрики и специалисты по маскировке.",
        },
        {
          title: "Солнечная супервспышка",
          description:
            "Мощнейший корональный выброс выжег электросети и спутники по всей планете. Озоновый слой истончён, уровень УФ-излучения смертелен днём.",
          severity: 15,
          survivalRequirement: "Нужны инженеры-электронщики, ремесленники, врачи и люди с навыками выживания без сети.",
        },
        {
          title: "Глобальное затопление",
          description:
            "Таяние глубинных ледников подняло уровень океана на 60 метров. Суша превратилась в редкие архипелаги с постоянными штормами.",
          severity: 15,
          survivalRequirement: "Пригодятся моряки, водолазы, инженеры гидросистем и повара.",
        },
        {
          title: "Биологическая аномалия «Споры»",
          description:
            "Мутировавшие грибковые колонии за месяц захватили леса и сельхозугодья, выделяя токсичные споры при любом движении воздуха.",
          severity: 16,
          survivalRequirement: "Важны ботаники, врачи, специалисты по вентиляции и физической защите.",
        },
      ],
    });
  }

  // 5. Bunker Facilities
  const existingFacilities = await prisma.bunkerFacility.count();
  if (existingFacilities === 0) {
    await prisma.bunkerFacility.createMany({
      data: [
        {
          title: "Бункер «Гранит-4»",
          areaSqm: 180,
          foodMonths: 14,
          conditionNote: "Законсервированная военная станция с автономным дизель-генератором и медблоком.",
          problemDescription: "Неисправна система очистки воды — требует регулярного ручного ремонта.",
        },
        {
          title: "Убежище «Ковчег-М»",
          areaSqm: 220,
          foodMonths: 10,
          conditionNote: "Бывшая научная лаборатория глубокого заложения с гидропонной теплицей.",
          problemDescription: "Запас еды невелик, нужно срочно наладить выращивание культур.",
        },
        {
          title: "Станция «Метро-9»",
          areaSqm: 150,
          foodMonths: 18,
          conditionNote: "Глубокий технический узел под городом с гермозатворами и складом консервов.",
          problemDescription: "Высокая влажность и риск протечек грунтовых вод в жилом отсеке.",
        },
        {
          title: "Шахта «Кедр»",
          areaSqm: 240,
          foodMonths: 12,
          conditionNote: "Переоборудованная ракетная шахта с геотермальным отоплением и мастерской.",
          problemDescription: "Полностью отсутствует медицинский инвентарь — надежда только на личный багаж и навыки.",
        },
        {
          title: "Комплекс «Аврора»",
          areaSqm: 195,
          foodMonths: 16,
          conditionNote: "Частное элитное убежище с библиотекой, тренажёрным залом и солнечными коллекторами.",
          problemDescription: "Гермодверь заклинивает, а фильтры воздуха изношены на 70%.",
        },
        {
          title: "Объект «Сфера-2»",
          areaSqm: 165,
          foodMonths: 20,
          conditionNote: "Автономный склад госрезерва с мощной вентиляцией и системой рециркуляции.",
          problemDescription: "Очень тесные каюты — высок риск психологических конфликтов.",
        },
        {
          title: "Бункер «Маяк»",
          areaSqm: 210,
          foodMonths: 11,
          conditionNote: "Прибрежный командный пункт с радиорубкой и резервной опреснительной установкой.",
          problemDescription: "Периодические перебои с электропитанием на основном контуре.",
        },
        {
          title: "Форт «Титан»",
          areaSqm: 260,
          foodMonths: 15,
          conditionNote: "Промышленный подземный ангар с инструментами, сварочным постом и арсеналом.",
          problemDescription: "Плохая теплоизоляция — температура внутри не поднимается выше +12°C.",
        },
      ],
    });
  }

  // 6. Bunker Card Categories
  const categories = [
    { code: "PROFESSION", label: "Профессия", isMandatoryFirstRound: true, sortOrder: 1 },
    { code: "BIOLOGY", label: "Биология", isMandatoryFirstRound: false, sortOrder: 2 },
    { code: "HEALTH", label: "Здоровье и фобия", isMandatoryFirstRound: false, sortOrder: 3 },
    { code: "HOBBY", label: "Хобби", isMandatoryFirstRound: false, sortOrder: 4 },
    { code: "LUGGAGE", label: "Багаж", isMandatoryFirstRound: false, sortOrder: 5 },
    { code: "SPECIAL_ACTION", label: "Особая карта", isMandatoryFirstRound: false, sortOrder: 6 },
  ];

  for (const cat of categories) {
    await prisma.bunkerCardCategory.upsert({
      where: { code: cat.code },
      update: cat,
      create: cat,
    });
  }

  // 7. Bunker Cards (20+ per category to guarantee uniqueness for 16+ players)
  const existingCards = await prisma.bunkerCard.count();
  if (existingCards === 0) {
    await prisma.bunkerCard.createMany({
      data: [
        // PROFESSIONS (22)
        { categoryCode: "PROFESSION", title: "Военный хирург", detail: "Стаж 11 лет. Умеет оперировать в полевых условиях.", utilityScore: 5 },
        { categoryCode: "PROFESSION", title: "Инженер-энергетик", detail: "Стаж 8 лет. Разбирается в генераторах и проводке.", utilityScore: 5 },
        { categoryCode: "PROFESSION", title: "Агроном-гидропонист", detail: "Стаж 6 лет. Вырастит еду даже без солнечного света.", utilityScore: 5 },
        { categoryCode: "PROFESSION", title: "Вирусолог", detail: "Стаж 9 лет. Разрабатывал вакцины и знает микробиологию.", utilityScore: 5 },
        { categoryCode: "PROFESSION", title: "Слесарь-механик", detail: "Стаж 14 лет. Починит любой насос и гермозатвор.", utilityScore: 4 },
        { categoryCode: "PROFESSION", title: "Пожарный-спасатель", detail: "Стаж 7 лет. Физически вынослив, знает первую помощь.", utilityScore: 4 },
        { categoryCode: "PROFESSION", title: "Кризисный психолог", detail: "Стаж 10 лет. Умеет гасить панику и конфликты.", utilityScore: 4 },
        { categoryCode: "PROFESSION", title: "Химик-технолог", detail: "Стаж 5 лет. Может очистить воду и синтезировать антисептик.", utilityScore: 4 },
        { categoryCode: "PROFESSION", title: "Программист-кибербезопасник", detail: "Стаж 6 лет. Работает с контроллерами и системами бункера.", utilityScore: 4 },
        { categoryCode: "PROFESSION", title: "Шеф-повар столовой", detail: "Стаж 12 лет. Приготовит обед из минимума продуктов.", utilityScore: 3 },
        { categoryCode: "PROFESSION", title: "Радиоинженер", detail: "Стаж 9 лет. Соберёт передатчик из подручных деталей.", utilityScore: 4 },
        { categoryCode: "PROFESSION", title: "Строитель-бетонщик", detail: "Стаж 15 лет. Укрепит стены и устранит течи.", utilityScore: 4 },
        { categoryCode: "PROFESSION", title: "Ветеринар", detail: "Стаж 4 года. Базовые хирургические навыки и работа с животными.", utilityScore: 3 },
        { categoryCode: "PROFESSION", title: "Учитель истории", detail: "Стаж 13 лет. Эрудиция, педагогика и сохранение знаний.", utilityScore: 2 },
        { categoryCode: "PROFESSION", title: "Юрист-медиатор", detail: "Стаж 8 лет. Помогает договариваться и строить правила.", utilityScore: 2 },
        { categoryCode: "PROFESSION", title: "Фитнес-тренер", detail: "Стаж 5 лет. Отличная форма, но мало технических навыков.", utilityScore: 2 },
        { categoryCode: "PROFESSION", title: "Бариста", detail: "Стаж 3 года. Поднимает моральный дух и варит идеальный кофе.", utilityScore: 1 },
        { categoryCode: "PROFESSION", title: "Иллюзионист", detail: "Стаж 7 лет. Ловкость рук, развлечение и чтение эмоций.", utilityScore: 1 },
        { categoryCode: "PROFESSION", title: "Блогер-миллионник", detail: "Стаж 4 года. Харизматичный лидер мнений без прикладной профессии.", utilityScore: 1 },
        { categoryCode: "PROFESSION", title: "Геолог-разведчик", detail: "Стаж 10 лет. Найдёт подземные воды и безопасные породы.", utilityScore: 4 },
        { categoryCode: "PROFESSION", title: "Фармацевт", detail: "Стаж 6 лет. Знает дозировки и совместимость любых лекарств.", utilityScore: 4 },
        { categoryCode: "PROFESSION", title: "Электрик-высоковольтник", detail: "Стаж 11 лет. Спасёт любую сеть от короткого замыкания.", utilityScore: 5 },

        // BIOLOGY (20)
        { categoryCode: "BIOLOGY", title: "Мужчина, 28 лет", detail: "Высокая выносливость, группа крови I(-).", utilityScore: 4 },
        { categoryCode: "BIOLOGY", title: "Женщина, 25 лет", detail: "Отличный иммунитет, быстрая реакция.", utilityScore: 4 },
        { categoryCode: "BIOLOGY", title: "Мужчина, 36 лет", detail: "Крепкое телосложение, без вредных привычек.", utilityScore: 4 },
        { categoryCode: "BIOLOGY", title: "Женщина, 31 год", detail: "Универсальный донор, высокий болевой порог.", utilityScore: 4 },
        { categoryCode: "BIOLOGY", title: "Мужчина, 44 года", detail: "Опытный, хладнокровный, носит очки.", utilityScore: 3 },
        { categoryCode: "BIOLOGY", title: "Женщина, 39 лет", detail: "Спокойный темперамент, выносливая.", utilityScore: 3 },
        { categoryCode: "BIOLOGY", title: "Мужчина, 21 год", detail: "Молодой и энергичный, но импульсивный.", utilityScore: 3 },
        { categoryCode: "BIOLOGY", title: "Женщина, 22 года", detail: "Лёгкая, гибкая, мало потребляет кислорода и еды.", utilityScore: 4 },
        { categoryCode: "BIOLOGY", title: "Мужчина, 56 лет", detail: "Солидный жизненный опыт, но быстрая утомляемость.", utilityScore: 2 },
        { categoryCode: "BIOLOGY", title: "Женщина, 52 года", detail: "Мудрая и рассудительная, есть возрастная дальнозоркость.", utilityScore: 2 },
        { categoryCode: "BIOLOGY", title: "Мужчина, 33 года", detail: "Левша, феноменальная память на цифры.", utilityScore: 3 },
        { categoryCode: "BIOLOGY", title: "Женщина, 29 лет", detail: "Профессионально плавает, большой объём лёгких.", utilityScore: 4 },
        { categoryCode: "BIOLOGY", title: "Мужчина, 47 лет", detail: "Переболел редкой лихорадкой в детстве — стойкий иммунитет.", utilityScore: 4 },
        { categoryCode: "BIOLOGY", title: "Женщина, 35 лет", detail: "Бесплодна, зато невосприимчива к радиационному фону ниже нормы.", utilityScore: 2 },
        { categoryCode: "BIOLOGY", title: "Мужчина, 24 года", detail: "Очень высокий (198 см), требует больше спального места.", utilityScore: 2 },
        { categoryCode: "BIOLOGY", title: "Женщина, 42 года", detail: "Идеальный слух, слышит малейшие утечки газа.", utilityScore: 3 },
        { categoryCode: "BIOLOGY", title: "Мужчина, 63 года", detail: "Пожилой возраст, но невероятная стрессоустойчивость.", utilityScore: 1 },
        { categoryCode: "BIOLOGY", title: "Женщина, 19 лет", detail: "Самая молодая в группе, быстро адаптируется.", utilityScore: 3 },
        { categoryCode: "BIOLOGY", title: "Мужчина, 30 лет", detail: "Атлетичное телосложение, ест двойную порцию.", utilityScore: 2 },
        { categoryCode: "BIOLOGY", title: "Женщина, 27 лет", detail: "Ночное зрение выше среднего, чуткий сон.", utilityScore: 3 },

        // HEALTH & PHOBIA (20)
        { categoryCode: "HEALTH", title: "Абсолютно здоров", detail: "Без хронических заболеваний и выраженных фобий.", utilityScore: 5 },
        { categoryCode: "HEALTH", title: "Лёгкая близорукость", detail: "Минус 2,5. Нужны очки, в остальном здоров.", utilityScore: 4 },
        { categoryCode: "HEALTH", title: "Аллергия на пыльцу", detail: "В герметичном бункере никак не проявляется.", utilityScore: 4 },
        { categoryCode: "HEALTH", title: "Клаустрофобия", detail: "Панические атаки в тесных замкнутых помещениях.", utilityScore: 1 },
        { categoryCode: "HEALTH", title: "Астма средней тяжести", detail: "Требуется ингалятор при запылении воздуха.", utilityScore: 2 },
        { categoryCode: "HEALTH", title: "Сахарный диабет I типа", detail: "Зависимость от регулярного инсулина.", utilityScore: 1 },
        { categoryCode: "HEALTH", title: "Гемофобия", detail: "Теряет сознание при виде крови.", utilityScore: 2 },
        { categoryCode: "HEALTH", title: "Бессонница", detail: "Спит по 3 часа в сутки — может нести ночные дежурства.", utilityScore: 3 },
        { categoryCode: "HEALTH", title: "Никтофобия", detail: "Острый страх полной темноты при отключении света.", utilityScore: 2 },
        { categoryCode: "HEALTH", title: "Хронический гастрит", detail: "Плохо переносит грубые сухие пайки.", utilityScore: 2 },
        { categoryCode: "HEALTH", title: "Травма колена", detail: "Не может бегать и таскать тяжёлые грузы.", utilityScore: 2 },
        { categoryCode: "HEALTH", title: "Арахнофобия", detail: "Боится насекомых и пауков — в бункере почти не критично.", utilityScore: 4 },
        { categoryCode: "HEALTH", title: "Мигрени от шума", detail: "Теряет работоспособность рядом с работающим генератором.", utilityScore: 2 },
        { categoryCode: "HEALTH", title: "Идеальное здоровье", detail: "Пройдена полная медкомиссия неделю назад.", utilityScore: 5 },
        { categoryCode: "HEALTH", title: "Аритмия", detail: "Противопоказаны экстремальные физические нагрузки.", utilityScore: 2 },
        { categoryCode: "HEALTH", title: "Мизофобия", detail: "Одержим чистотой, поддерживает идеальную стерильность.", utilityScore: 3 },
        { categoryCode: "HEALTH", title: "Скрытая инфекция", detail: "Носитель вируса гриппа, может заразить соседей без лечения.", utilityScore: 1 },
        { categoryCode: "HEALTH", title: "Тугоухость на левое ухо", detail: "Слышит на 60%, но читает по губам.", utilityScore: 3 },
        { categoryCode: "HEALTH", title: "Непереносимость лактозы", detail: "Отказ от молочных продуктов, в остальном крепок.", utilityScore: 4 },
        { categoryCode: "HEALTH", title: "Лунатизм", detail: "Иногда ходит во сне по отсекам бункера.", utilityScore: 2 },

        // HOBBY (20)
        { categoryCode: "HOBBY", title: "Радиолюбительство", detail: "Собирает приёмники и паяет платы с 12 лет.", utilityScore: 4 },
        { categoryCode: "HOBBY", title: "Охота и выживание", detail: "Разделка, ориентирование, обращение с оружием.", utilityScore: 4 },
        { categoryCode: "HOBBY", title: "Домашняя гидропоника", detail: "Выращивает зелень и овощи на подоконнике.", utilityScore: 4 },
        { categoryCode: "HOBBY", title: "Столярное дело", detail: "Умеет работать с ручным инструментом и чинить мебель.", utilityScore: 3 },
        { categoryCode: "HOBBY", title: "Курсы первой помощи", detail: "Волонтёр-спасатель по выходным.", utilityScore: 4 },
        { categoryCode: "HOBBY", title: "Шахматы", detail: "Стратегическое мышление и досуг для всей группы.", utilityScore: 2 },
        { categoryCode: "HOBBY", title: "Игра на гитаре", detail: "Снимает стресс и объединяет компанию по вечерам.", utilityScore: 3 },
        { categoryCode: "HOBBY", title: "Кулинария и заготовки", detail: "Умеет консервировать, сушить и экономить продукты.", utilityScore: 4 },
        { categoryCode: "HOBBY", title: "Альпинизм", detail: "Владеет узлами, страховкой и работой на высоте.", utilityScore: 3 },
        { categoryCode: "HOBBY", title: "Автомеханика в гараже", detail: "Переберёт двигатель закрытыми глазами.", utilityScore: 4 },
        { categoryCode: "HOBBY", title: "Настольные игры", detail: "Знает десятки игр, не даст сойти с ума от скуки.", utilityScore: 2 },
        { categoryCode: "HOBBY", title: "Самогоноварение", detail: "Перегонит спирт для дезинфекции и технических нужд.", utilityScore: 3 },
        { categoryCode: "HOBBY", title: "Йога и медитация", detail: "Обучает дыхательным практикам против паники.", utilityScore: 2 },
        { categoryCode: "HOBBY", title: "Чтение детективов", detail: "Внимателен к деталям и противоречиям в словах людей.", utilityScore: 2 },
        { categoryCode: "HOBBY", title: "Шитьё и ремонт одежды", detail: "Сошьёт фильтрующие маски и починит любую экипировку.", utilityScore: 3 },
        { categoryCode: "HOBBY", title: "Бокс", detail: "Поможет навести порядок и защитить убежище.", utilityScore: 3 },
        { categoryCode: "HOBBY", title: "Коллекционирование марок", detail: "Увлекательно, но малоприменимо при выживании.", utilityScore: 1 },
        { categoryCode: "HOBBY", title: "Пчеловодство", detail: "Знает биологию и основы сельского хозяйства.", utilityScore: 2 },
        { categoryCode: "HOBBY", title: "Фотография", detail: "Задокументирует историю нового мира.", utilityScore: 1 },
        { categoryCode: "HOBBY", title: "Астрономия", detail: "Ориентируется по звёздам и предсказывает погоду.", utilityScore: 2 },

        // LUGGAGE (20)
        { categoryCode: "LUGGAGE", title: "Чемодан медикаментов", detail: "Антибиотики, жгуты, перевязка, обезболивающие.", utilityScore: 5 },
        { categoryCode: "LUGGAGE", title: "Ящик слесарного инструмента", detail: "Ключи, отвёртки, паяльник, мультиметр.", utilityScore: 5 },
        { categoryCode: "LUGGAGE", title: "Семянной фонд (50 культур)", detail: "Семена овощей, зелени и злаков в вакууме.", utilityScore: 5 },
        { categoryCode: "LUGGAGE", title: "Портативный фильтр воды", detail: "Ресурс на 10 000 литров + сменные картриджи.", utilityScore: 5 },
        { categoryCode: "LUGGAGE", title: "Дозиметр и противогазы (3 шт)", detail: "Запасные фильтры класса P3 для вылазок.", utilityScore: 4 },
        { categoryCode: "LUGGAGE", title: "Рация дальнего действия", detail: "Две станции с ручным динамо-зарядником.", utilityScore: 4 },
        { categoryCode: "LUGGAGE", title: "Энциклопедия выживания и медицины", detail: "Толстый бумажный справочник на все случаи.", utilityScore: 4 },
        { categoryCode: "LUGGAGE", title: "Охотничье ружьё и 40 патронов", detail: "Защита бункера от мародёров снаружи.", utilityScore: 4 },
        { categoryCode: "LUGGAGE", title: "Солнечная панель + пауэрбанк", detail: "Зарядка фонарей и мелкой электроники.", utilityScore: 4 },
        { categoryCode: "LUGGAGE", title: "Коробка тушёнки (24 банки)", detail: "Дополнительный запас белковой пищи.", utilityScore: 3 },
        { categoryCode: "LUGGAGE", title: "Акустическая гитара", detail: "Поддержит боевой дух в долгие вечера.", utilityScore: 2 },
        { categoryCode: "LUGGAGE", title: "Кот в переноске", detail: "Ловит мышей и снимает стресс, но требует корма.", utilityScore: 2 },
        { categoryCode: "LUGGAGE", title: "Бутылка элитного виски", detail: "Ценный обменный ресурс или антисептик.", utilityScore: 2 },
        { categoryCode: "LUGGAGE", title: "Спальный мешок (-30°C)", detail: "Незаменим, если откажет отопление.", utilityScore: 3 },
        { categoryCode: "LUGGAGE", title: "Сварочный инвертор (мини)", detail: "Компактный аппарат и пачка электродов.", utilityScore: 4 },
        { categoryCode: "LUGGAGE", title: "Набор настольных игр и карты", detail: "Спасение от конфликтов и скуки.", utilityScore: 2 },
        { categoryCode: "LUGGAGE", title: "Слиток золота 500 г", detail: "Дорогая вещь, совершенно бесполезная внутри бункера.", utilityScore: 1 },
        { categoryCode: "LUGGAGE", title: "Газовая горелка + 6 баллонов", detail: "Резервный способ вскипятить воду без света.", utilityScore: 3 },
        { categoryCode: "LUGGAGE", title: "Очки ночного видения", detail: "Помогут при разведке и аварийном отключении.", utilityScore: 3 },
        { categoryCode: "LUGGAGE", title: "Плед и термос с чаем", detail: "Уютно, но скромно для конца света.", utilityScore: 1 },

        // SPECIAL ACTION CARDS (16)
        {
          categoryCode: "SPECIAL_ACTION",
          title: "Кадровая ротация",
          detail: "Поменяйтесь картой «Профессия» с любым выбранным игроком.",
          utilityScore: 2,
          actionEffectCode: "SWAP_PROFESSION",
        },
        {
          categoryCode: "SPECIAL_ACTION",
          title: "Чудесное исцеление",
          detail: "Вылечите себя или любого игрока — его карта здоровья становится «Абсолютно здоров».",
          utilityScore: 3,
          actionEffectCode: "HEAL_PLAYER",
        },
        {
          categoryCode: "SPECIAL_ACTION",
          title: "Принудительный медосмотр",
          detail: "Заставьте любого игрока немедленно вскрыть карту «Здоровье и фобия».",
          utilityScore: 2,
          actionEffectCode: "FORCE_REVEAL_HEALTH",
        },
        {
          categoryCode: "SPECIAL_ACTION",
          title: "Конфискация багажа",
          detail: "Обменяйтесь картой «Багаж» с любым живым игроком.",
          utilityScore: 2,
          actionEffectCode: "SWAP_LUGGAGE",
        },
        {
          categoryCode: "SPECIAL_ACTION",
          title: "Пересмотр угрозы",
          detail: "Замените текущую глобальную катастрофу на другую случайную.",
          utilityScore: 2,
          actionEffectCode: "CHANGE_CATASTHE",
        },
        {
          categoryCode: "SPECIAL_ACTION",
          title: "Обмен специальностями",
          detail: "Поменяйтесь картой «Профессия» с другим участником по вашему выбору.",
          utilityScore: 2,
          actionEffectCode: "SWAP_PROFESSION",
        },
        {
          categoryCode: "SPECIAL_ACTION",
          title: "Экстренная терапия",
          detail: "Полностью снимите негативный диагноз с любого игрока.",
          utilityScore: 3,
          actionEffectCode: "HEAL_PLAYER",
        },
        {
          categoryCode: "SPECIAL_ACTION",
          title: "Вскрытие медкарты",
          detail: "Откройте карту здоровья выбранного игрока для всех.",
          utilityScore: 2,
          actionEffectCode: "FORCE_REVEAL_HEALTH",
        },
        {
          categoryCode: "SPECIAL_ACTION",
          title: "Досмотр вещей",
          detail: "Заберите чужой багаж, отдав свой взамен.",
          utilityScore: 2,
          actionEffectCode: "SWAP_LUGGAGE",
        },
        {
          categoryCode: "SPECIAL_ACTION",
          title: "Сыворотка здоровья",
          detail: "Исцелите себя или союзника от любой болезни и фобии.",
          utilityScore: 3,
          actionEffectCode: "HEAL_PLAYER",
        },
        {
          categoryCode: "SPECIAL_ACTION",
          title: "Перевод по службе",
          detail: "Обменяйтесь профессиями с любым игроком за столом.",
          utilityScore: 2,
          actionEffectCode: "SWAP_PROFESSION",
        },
        {
          categoryCode: "SPECIAL_ACTION",
          title: "Секретный рентген",
          detail: "Принудительно раскройте карту здоровья выбранного игрока.",
          utilityScore: 2,
          actionEffectCode: "FORCE_REVEAL_HEALTH",
        },
        {
          categoryCode: "SPECIAL_ACTION",
          title: "Бартер на пороге",
          detail: "Поменяйтесь багажом с выбранным игроком.",
          utilityScore: 2,
          actionEffectCode: "SWAP_LUGGAGE",
        },
        {
          categoryCode: "SPECIAL_ACTION",
          title: "Реабилитация",
          detail: "Снимите диагноз у любого игрока — он становится полностью здоров.",
          utilityScore: 3,
          actionEffectCode: "HEAL_PLAYER",
        },
        {
          categoryCode: "SPECIAL_ACTION",
          title: "Новый прогноз",
          detail: "Смените катастрофу на поверхности на новую случайную.",
          utilityScore: 2,
          actionEffectCode: "CHANGE_CATASTROPHE",
        },
        {
          categoryCode: "SPECIAL_ACTION",
          title: "Медосмотр без очереди",
          detail: "Откройте карту «Здоровье и фобия» любого игрока.",
          utilityScore: 2,
          actionEffectCode: "FORCE_REVEAL_HEALTH",
        },
      ],
    });
  }

  // Fix typo in one seeded actionEffectCode if needed
  await prisma.bunkerCard.updateMany({
    where: { actionEffectCode: "CHANGE_CATASTHE" },
    data: { actionEffectCode: "CHANGE_CATASTROPHE" },
  });

  // 8. Mafia Roles
  const mafiaRoles = [
    {
      code: "CIVILIAN",
      title: "Мирный житель",
      team: "TOWN",
      description: "Днём вычисляет мафию по словам и поведению, ночью спит.",
      nightOrder: 0,
    },
    {
      code: "MAFIA",
      title: "Мафия",
      team: "MAFIA",
      description: "Знает своих союзников. Каждую ночь вместе с кланом выбирает жертву.",
      nightOrder: 1,
    },
    {
      code: "DON",
      title: "Дон мафии",
      team: "MAFIA",
      description: "Глава клана. Участвует в ночном выстреле и каждую ночь ищет Комиссара.",
      nightOrder: 2,
    },
    {
      code: "COMMISSIONER",
      title: "Комиссар",
      team: "TOWN",
      description: "Каждую ночь проверяет одного игрока и узнаёт, относится ли он к мафии.",
      nightOrder: 3,
    },
    {
      code: "DOCTOR",
      title: "Доктор",
      team: "TOWN",
      description: "Каждую ночь лечит одного игрока, спасая от гибели. Нельзя лечить одного и того же дважды подряд.",
      nightOrder: 4,
    },
    {
      code: "MANIAC",
      title: "Маньяк",
      team: "SOLO",
      description: "Одиночка, играющий сам за себя. Каждую ночь выбирает собственную жертву.",
      nightOrder: 5,
    },
  ];

  for (const mr of mafiaRoles) {
    await prisma.mafiaRole.upsert({
      where: { code: mr.code },
      update: mr,
      create: mr,
    });
  }

  // 9. Empire Themes
  const existingThemes = await prisma.empireTheme.count();
  if (existingThemes === 0) {
    await prisma.empireTheme.createMany({
      data: [
        {
          title: "Киногерои и персонажи сериалов",
          description: "Любой узнаваемый герой фильма, мультфильма или сериала.",
          exampleHint: "Например: Дарт Вейдер, Шрек, Тони Старк",
        },
        {
          title: "Исторические личности",
          description: "Правители, учёные, полководцы и знаменитые люди прошлого.",
          exampleHint: "Например: Клеопатра, Никола Тесла, Наполеон",
        },
        {
          title: "Мировые бренды",
          description: "Известные компании, марки техники, одежды или еды.",
          exampleHint: "Например: Nike, Nintendo, Ikea",
        },
        {
          title: "Слова на букву «К»",
          description: "Любое существительное в единственном числе на букву К.",
          exampleHint: "Например: Космос, Капибара, Клавиатура",
        },
        {
          title: "Музыканты и группы",
          description: "Исполнители любого жанра и эпохи.",
          exampleHint: "Например: Queen, Земфира, Daft Punk",
        },
        {
          title: "Персонажи видеоигр",
          description: "Культовые герои или злодеи из компьютерных и консольных игр.",
          exampleHint: "Например: Геральт, Марио, Кратос",
        },
        {
          title: "Города мира",
          description: "Столицы и крупные города в любой точке планеты.",
          exampleHint: "Например: Токио, Рейкьявик, Казань",
        },
        {
          title: "Мифические существа",
          description: "Персонажи легенд, фольклора и мифологии.",
          exampleHint: "Например: Феникс, Кракен, Леший",
        },
        {
          title: "Спортсмены",
          description: "Легендарные чемпионы и действующие звёзды спорта.",
          exampleHint: "Например: Месси, Хабиб, Серена Уильямс",
        },
        {
          title: "Книжные герои",
          description: "Персонажи классической или современной литературы.",
          exampleHint: "Например: Шерлок Холмс, Воланд, Гэтсби",
        },
        {
          title: "Еда и напитки",
          description: "Блюда, десерты, фрукты или культовые напитки.",
          exampleHint: "Например: Тирамису, Том-ям, Эспрессо",
        },
        {
          title: "Свободная тема",
          description: "Любое слово, персонаж или мем, который поймёт ваша компания.",
          exampleHint: "Полная свобода фантазии",
        },
      ],
    });
  }

  console.log("Seed completed successfully.");
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
