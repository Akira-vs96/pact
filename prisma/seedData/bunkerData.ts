export interface BunkerCategorySeed {
  code: string;
  label: string;
  isMandatoryFirstRound: boolean;
  sortOrder: number;
}

export interface BunkerCatastropheSeed {
  title: string;
  description: string;
  severity: number;
  survivalRequirement: string;
  isAdult: boolean;
}

export interface BunkerFacilitySeed {
  title: string;
  areaSqm: number;
  foodMonths: number;
  conditionNote: string;
  problemDescription: string;
  isAdult: boolean;
}

export interface BunkerEventSeed {
  title: string;
  description: string;
  impactNote: string;
  isAdult: boolean;
}

export interface BunkerCardSeed {
  categoryCode: string;
  title: string;
  detail: string;
  utilityScore: number;
  actionEffectCode?: string;
  isAdult: boolean;
}

export const BUNKER_CATEGORIES: BunkerCategorySeed[] = [
  { code: "PROFESSION", label: "Профессия", isMandatoryFirstRound: true, sortOrder: 1 },
  { code: "BIOLOGY", label: "Биология", isMandatoryFirstRound: false, sortOrder: 2 },
  { code: "HEALTH", label: "Здоровье", isMandatoryFirstRound: false, sortOrder: 3 },
  { code: "PHOBIA", label: "Фобия", isMandatoryFirstRound: false, sortOrder: 4 },
  { code: "HOBBY", label: "Хобби", isMandatoryFirstRound: false, sortOrder: 5 },
  { code: "LUGGAGE", label: "Багаж", isMandatoryFirstRound: false, sortOrder: 6 },
  { code: "FACT", label: "Факт о персонаже", isMandatoryFirstRound: false, sortOrder: 7 },
  { code: "SPECIAL_ACTION", label: "Особая карта", isMandatoryFirstRound: false, sortOrder: 8 },
];

export const BUNKER_CATASTROPHES: BunkerCatastropheSeed[] = [
  {
    title: "Ядерная зима",
    description: "Серия термоядерных ударов подняла в стратосферу миллионы тонн пепла. Температура упала до -45°C.",
    severity: 18,
    survivalRequirement: "Нужны врачи, инженеры энергосистем, агрономы и специалисты по радиации.",
    isAdult: false,
  },
  {
    title: "Пандемия «Алый Штамм»",
    description: "Неизвестный вирус поражает нервную систему за 72 часа. Воздух снаружи опасен 18 месяцев.",
    severity: 17,
    survivalRequirement: "Критически важны медики, биологи, химики и строгий контроль здоровья.",
    isAdult: false,
  },
  {
    title: "Пробуждение супервулкана",
    description: "Извержение накрыло континент слоем пепла. Кислотные дожди разрушают технику и отравляют воду.",
    severity: 16,
    survivalRequirement: "Потребуются специалисты по фильтрации воды, механики и геологи.",
    isAdult: false,
  },
  {
    title: "Падение астероида «Апофис-Б»",
    description: "Удар космического тела вызвал цунами и землетрясения. Поверхность в руинах.",
    severity: 19,
    survivalRequirement: "Необходимы строители, спасатели, психологи и крепкое здоровье.",
    isAdult: false,
  },
  {
    title: "Восстание автономного ИИ",
    description: "Военная нейросеть перехватила управление дронами. Любое радиоизлучение привлекает рои охотников.",
    severity: 17,
    survivalRequirement: "Ценны программисты, связисты, электрики и мастера маскировки.",
    isAdult: false,
  },
  {
    title: "Солнечная супервспышка",
    description: "Корональный выброс выжег электросети и спутники. УФ-излучение смертельно днём.",
    severity: 15,
    survivalRequirement: "Нужны электронщики, ремесленники и навыки выживания без сети.",
    isAdult: false,
  },
  {
    title: "Глобальное затопление",
    description: "Таяние глубинных ледников подняло океан на 60 метров. Суша превратилась в редкие архипелаги.",
    severity: 15,
    survivalRequirement: "Пригодятся моряки, водолазы, гидроинженеры и повара.",
    isAdult: false,
  },
  {
    title: "Биологическая аномалия «Споры»",
    description: "Мутировавшие грибковые колонии захватили леса, выделяя токсичные споры при движении воздуха.",
    severity: 16,
    survivalRequirement: "Важны ботаники, врачи, специалисты по вентиляции.",
    isAdult: false,
  },
  {
    title: "Ледниковый сдвиг",
    description: "Ось планеты сместилась, и вечная мерзлота накрыла умеренные широты за две недели.",
    severity: 17,
    survivalRequirement: "Нужны теплотехники, охотники, врачи и швеи.",
    isAdult: false,
  },
  {
    title: "Нашествие роевых наноботов",
    description: "Экспериментальные микромашины вышли из-под контроля и перерабатывают металл в пыль.",
    severity: 18,
    survivalRequirement: "Нужны физики, химики и специалисты по композитным материалам.",
    isAdult: false,
  },
  {
    title: "Кислородное истощение",
    description: "Планктон океанов погиб от химической утечки. Уровень кислорода снаружи упал до 12%.",
    severity: 18,
    survivalRequirement: "Необходимы биологи, ботаники для теплиц и специалисты по воздуху.",
    isAdult: false,
  },
  {
    title: "Сейсмический разлом континента",
    description: "Серия 9-балльных толчков уничтожила города, плотины и линии снабжения.",
    severity: 16,
    survivalRequirement: "Нужны инженеры-конструкторы, спасатели и хирурги.",
    isAdult: false,
  },
  {
    title: "Магнитный коллапс полюсов",
    description: "Магнитное поле Земли ослабло в десять раз, пропуская жёсткую космическую радиацию.",
    severity: 17,
    survivalRequirement: "Важны ядерщики, медики и специалисты по экранированию.",
    isAdult: false,
  },
  {
    title: "Эпидемия бессонницы «Морфей-0»",
    description: "Прионный патоген лишает людей сна, вызывая психоз через 10 суток.",
    severity: 15,
    survivalRequirement: "Нужны психиатры, фармацевты и строгая дисциплина.",
    isAdult: false,
  },
  {
    title: "Химический смог «Жёлтая пелена»",
    description: "Горящие химзаводы окутали планету едким туманом с тяжёлыми металлами.",
    severity: 16,
    survivalRequirement: "Критичны химики, пульмонологи и ремонтники фильтров.",
    isAdult: false,
  },
  {
    title: "Зомби-грибок «Кордицепс-Х»",
    description: "Поражённые теряют разум и сбиваются в агрессивные стаи у входов в убежища.",
    severity: 18,
    survivalRequirement: "Нужны стрелки, тактики, врачи и плотники для баррикад.",
    isAdult: false,
  },
  {
    title: "Вечная засуха",
    description: "Нарушение течений остановило дожди на 5 лет. Поверхность превратилась в пыльную пустыню.",
    severity: 16,
    survivalRequirement: "Нужны гидрологи, агрономы и мастера замкнутого водооборота.",
    isAdult: false,
  },
  {
    title: "Космическая пыль «Сон разума»",
    description: "Земля прошла через хвост кометы, вызывающий массовые галлюцинации у тех, кто выходит наружу.",
    severity: 15,
    survivalRequirement: "Помогут неврологи, психологи и надёжные лидеры.",
    isAdult: false,
  },
  {
    title: "Вторжение глубоководных хищников",
    description: "Подземные и прибрежные воды кишат агрессивными мутантами из-за утечки мутагена.",
    severity: 16,
    survivalRequirement: "Нужны инженеры, военные и биологи.",
    isAdult: false,
  },
  // 18+ Catastrophes (~30%)
  {
    title: "Вирус гормональной ярости «Эрос-18»",
    description: "Аэрозольный мутаген вызывает неконтролируемое либидо и вспышки агрессии. В бункере царит напряжение.",
    severity: 16,
    survivalRequirement: "Нужны сексологи, эндокринологи, психологи и железная выдержка.",
    isAdult: true,
  },
  {
    title: "Глобальная утечка психотропного газа",
    description: "Секретные склады «сыворотки правды» взорвались: люди не могут врать и теряют все социальные тормоза.",
    severity: 15,
    survivalRequirement: "Ценны дипломаты, психотерапевты и люди без тёмных секретов.",
    isAdult: true,
  },
  {
    title: "Эпидемия бесплодия и вырождения",
    description: "Излучение разрушило репродуктивную функцию у 95% населения. Выжившие обязаны возродить человечество.",
    severity: 17,
    survivalRequirement: "Критически важны генетики, акушеры, здоровые доноры и врачи.",
    isAdult: true,
  },
  {
    title: "Наркотический туман «Блаженство»",
    description: "Биолаборатория распылила эйфоретик по всей атмосфере. Люди снаружи забывают есть и пить.",
    severity: 16,
    survivalRequirement: "Нужны наркологи, токсикологи и люди с высокой силой воли.",
    isAdult: true,
  },
  {
    title: "Бунт элитных картелей",
    description: "Государства пали, миром правят вооружённые синдикаты и подпольные рынки органов.",
    severity: 18,
    survivalRequirement: "Нужны телохранители, переговорщики, хирурги и мастера скрытности.",
    isAdult: true,
  },
  {
    title: "Паразит «Сирена»",
    description: "Паразит передаётся при близком контакте и подчиняет волю носителя. Доверять нельзя никому.",
    severity: 17,
    survivalRequirement: "Нужны паразитологи, следователи и строгий карантин.",
    isAdult: true,
  },
  {
    title: "Глобальный блэкаут и анархия",
    description: "После краха всех банков и сетей города погрузились в мародёрство, оргии и беззаконие.",
    severity: 15,
    survivalRequirement: "Нужны охранники, психологи, техники и мастера бартера.",
    isAdult: true,
  },
  {
    title: "Сектантский апокалипсис",
    description: "Фанатики захватили поверхности и ищут «грешников» с помощью тепловизоров.",
    severity: 16,
    survivalRequirement: "Нужны конспирологи, инженеры маскировки и хладнокровные лидеры.",
    isAdult: true,
  },
  {
    title: "Токсичный дождь «Кислотный кураж»",
    description: "Химическая смесь вызывает тяжёлое похмелье и дезориентацию при малейшем вдохе.",
    severity: 15,
    survivalRequirement: "Нужны химики, бармены-алхимики и специалисты по герметизации.",
    isAdult: true,
  },
];

export const BUNKER_FACILITIES: BunkerFacilitySeed[] = [
  {
    title: "Военный объект «Гранит-7»",
    areaSqm: 220,
    foodMonths: 14,
    conditionNote: "Бронированные двери, дизельный генератор и старая мастерская.",
    problemDescription: "Течёт система охлаждения реактора — нужен механик.",
    isAdult: false,
  },
  {
    title: "Научный комплекс «Биосфера-М»",
    areaSqm: 260,
    foodMonths: 10,
    conditionNote: "Гидропонная ферма, медкабинет и чистая лаборатория.",
    problemDescription: "Запасы воды требуют регулярной химической очистки.",
    isAdult: false,
  },
  {
    title: "Заброшенная станция метро «Глубокая»",
    areaSqm: 340,
    foodMonths: 8,
    conditionNote: "Огромная площадь, тоннели для хранения и артезианская скважина.",
    problemDescription: "Высокая сырость, риск плесени и простудных болезней.",
    isAdult: false,
  },
  {
    title: "Частный бункер миллиардера",
    areaSqm: 190,
    foodMonths: 18,
    conditionNote: "Комфортные каюты, винный погреб и солнечные накопители.",
    problemDescription: "Электронный замок периодически сбоит без программиста.",
    isAdult: false,
  },
  {
    title: "Подземный госпиталь №4",
    areaSqm: 240,
    foodMonths: 11,
    conditionNote: "Операционная, запас антибиотиков и автономная вентиляция.",
    problemDescription: "Почти нет инструментов для тяжёлого ремонта.",
    isAdult: false,
  },
  {
    title: "Шахта ракетного комплекса «Стрела»",
    areaSqm: 280,
    foodMonths: 15,
    conditionNote: "Толстые бетонные стены и мощный воздушный фильтр.",
    problemDescription: "Остаточный радиационный фон в нижнем отсеке.",
    isAdult: false,
  },
  {
    title: "Арктическая база «Север-2»",
    areaSqm: 175,
    foodMonths: 16,
    conditionNote: "Отличная теплоизоляция, консервы и радиорубка.",
    problemDescription: "Система отопления требует ручной регулировки каждые 6 часов.",
    isAdult: false,
  },
  {
    title: "Склад Росрезерва под горой",
    areaSqm: 310,
    foodMonths: 24,
    conditionNote: "Горы тушёнки, круп, топлива и запчастей.",
    problemDescription: "Нет медицинского блока и мало жилых комнат.",
    isAdult: false,
  },
  {
    title: "Убежище под библиотекой",
    areaSqm: 200,
    foodMonths: 9,
    conditionNote: "Тысячи бумажных справочников, тишина и твёрдотопливный котёл.",
    problemDescription: "Вентиляция забивается сажей и требует чистки.",
    isAdult: false,
  },
  {
    title: "Подземный дата-центр «Облако-0»",
    areaSqm: 250,
    foodMonths: 10,
    conditionNote: "Мощнейшие аккумуляторы, серверы с базой знаний человечества.",
    problemDescription: "Шум от охлаждения и нехватка спальных мест.",
    isAdult: false,
  },
  {
    title: "Катакомбы старого монастыря",
    areaSqm: 230,
    foodMonths: 12,
    conditionNote: "Подземный родник, погреба с соленьями и свечной склад.",
    problemDescription: "Нет электричества и современной медицины.",
    isAdult: false,
  },
  {
    title: "Подводный модуль «Немо»",
    areaSqm: 160,
    foodMonths: 13,
    conditionNote: "Надёжно спрятан от поверхностных угроз, опреснитель воды.",
    problemDescription: "Теснота и риск разгерметизации при сильных толчках.",
    isAdult: false,
  },
  {
    title: "Бункер телецентра",
    areaSqm: 210,
    foodMonths: 11,
    conditionNote: "Студия связи, генераторы и запас сухпайков.",
    problemDescription: "Слабая броня внешней двери.",
    isAdult: false,
  },
  {
    title: "Подземная оранжерея «Эдем»",
    areaSqm: 270,
    foodMonths: 14,
    conditionNote: "Свежие овощи, фитолампы и чистый воздух.",
    problemDescription: "Если сломается полив — урожай погибнет за 3 дня.",
    isAdult: false,
  },
  {
    title: "Заводской бомбоубежище-цех",
    areaSqm: 290,
    foodMonths: 10,
    conditionNote: "Токарные станки, сварочный аппарат и склад металла.",
    problemDescription: "Мало медикаментов и жёсткие нары.",
    isAdult: false,
  },
  {
    title: "Горный тоннель «Перевал»",
    areaSqm: 240,
    foodMonths: 12,
    conditionNote: "Природный камень защищает от радиации и взрывов.",
    problemDescription: "Сквозняки и постоянный холод.",
    isAdult: false,
  },
  {
    title: "Секретная лаборатория «Вектор»",
    areaSqm: 215,
    foodMonths: 13,
    conditionNote: "Биозащита 4-го уровня, стерильные боксы.",
    problemDescription: "В одном из отсеков заперты неизвестные образцы.",
    isAdult: false,
  },
  {
    title: "Автономная яхта-ковчег",
    areaSqm: 185,
    foodMonths: 11,
    conditionNote: "Мобильность, опреснители и рыболовные снасти.",
    problemDescription: "Зависимость от топлива и штормов.",
    isAdult: false,
  },
  {
    title: "Убежище школы олимпийского резерва",
    areaSqm: 260,
    foodMonths: 12,
    conditionNote: "Спортзал, душевые, баня и большая кухня.",
    problemDescription: "Нет резервного фильтра для химических угроз.",
    isAdult: false,
  },
  // 18+ Facilities (~30%)
  {
    title: "Подпольный элитный VIP-клуб «Абсент»",
    areaSqm: 210,
    foodMonths: 10,
    conditionNote: "Кожаные диваны, огромный бар, звукоизоляция и скрытый вход.",
    problemDescription: "Мало нормальной еды, но алкоголя хватит на 3 года.",
    isAdult: true,
  },
  {
    title: "Закрытый БДСМ-особняк с подвалом",
    areaSqm: 230,
    foodMonths: 11,
    conditionNote: "Прочные цепи, замки, генератор и запасы консервов.",
    problemDescription: "Специфический интерьер давит на впечатлительных жильцов.",
    isAdult: true,
  },
  {
    title: "Бункер-казино «Рояль»",
    areaSqm: 245,
    foodMonths: 12,
    conditionNote: "Оружейная комната охраны, сейф с наличкой и кухня ресторана.",
    problemDescription: "Постоянный соблазн играть на ресурсы и пайки.",
    isAdult: true,
  },
  {
    title: "Подземная крио-клиника репродукции",
    areaSqm: 200,
    foodMonths: 14,
    conditionNote: "Банк биоматериалов, идеальная стерильность и медтехника.",
    problemDescription: "Высокое энергопотребление криокамер.",
    isAdult: true,
  },
  {
    title: "Секретный бордель для чиновников",
    areaSqm: 195,
    foodMonths: 13,
    conditionNote: "Тайные тоннели, камеры наблюдения, элитная косметика и вип-комнаты.",
    problemDescription: "Компромат на половину города лежит в сейфе — риск конфликтов.",
    isAdult: true,
  },
  {
    title: "Подпольная нарколаборатория в шахте",
    areaSqm: 220,
    foodMonths: 9,
    conditionNote: "Отличная вентиляция, химреактивы и обезболивающие.",
    problemDescription: "Опасные испарения при отключении вытяжки.",
    isAdult: true,
  },
  {
    title: "Бункер скандального стримера",
    areaSqm: 170,
    foodMonths: 10,
    conditionNote: "Неоновая подсветка, энергетики, снеки и мощный сервер.",
    problemDescription: "Плохая шумоизоляция между каютами.",
    isAdult: true,
  },
  {
    title: "Тюремный спецблок «Тишина»",
    areaSqm: 280,
    foodMonths: 16,
    conditionNote: "Надёжные решётки, карцер, арсенал и пищеблок.",
    problemDescription: "Атмосфера безысходности провоцирует бунты.",
    isAdult: true,
  },
  {
    title: "СПА-бункер «Искушение»",
    areaSqm: 205,
    foodMonths: 11,
    conditionNote: "Джакузи с подогревом, сауна, массажные комнаты и травяные чаи.",
    problemDescription: "Вода быстро расходуется на банные процедуры.",
    isAdult: true,
  },
];

export const BUNKER_EVENTS: BunkerEventSeed[] = [
  {
    title: "Поломка главного фильтра",
    description: "Воздухоочиститель забит! Дышать становится тяжело, ценность здоровых лёгких и инженеров резко растёт.",
    impactNote: "Люди с астмой и проблемами дыхания под угрозой; технари и врачи незаменимы.",
    isAdult: false,
  },
  {
    title: "Находка замурованного тайника",
    description: "За фальш-стеной обнаружен ящик с инструментами и консервами.",
    impactNote: "Продлевает автономность убежища, но усиливает споры о дележе.",
    isAdult: false,
  },
  {
    title: "Вспышка сезонного гриппа",
    description: "Кто-то пронёс инфекцию с поверхности. Температура и кашель у половины отряда.",
    impactNote: "Врачи, медикаменты и крепкий иммунитет становятся главным козырем.",
    isAdult: false,
  },
  {
    title: "Короткое замыкание",
    description: "Свет в бункере мигает, половина розеток обесточена.",
    impactNote: "Электрики, программисты и владельцы фонариков в цене.",
    isAdult: false,
  },
  {
    title: "Стук в гермодверь",
    description: "Снаружи кто-то просит о помощи. Открывать нельзя — или можно?",
    impactNote: "Охранники, дипломаты и люди со стальными нервами решают исход.",
    isAdult: false,
  },
  {
    title: "Утечка в гидропонике",
    description: "Половина запасов воды ушла в дренаж, растения вянут.",
    impactNote: "Биологи, агрономы и слесари спасают ситуацию.",
    isAdult: false,
  },
  {
    title: "Крысы в провианте",
    description: "Грызуны пробрались к крупам. Запасы под угрозой уничтожения.",
    impactNote: "Нужны ловцы, охотники, повара и владельцы кошек/ядов.",
    isAdult: false,
  },
  {
    title: "Сбой системы отопления",
    description: "Температура внутри упала до +6°C.",
    impactNote: "Тёплые вещи, инженеры и выносливое телосложение критичны.",
    isAdult: false,
  },
  {
    title: "Ложная тревога датчика радиации",
    description: "Сирена орёт без остановки, люди в панике.",
    impactNote: "Фобии обостряются! Психологи и хладнокровные люди успокаивают толпу.",
    isAdult: false,
  },
  {
    title: "Редкий радиосигнал",
    description: "Удалось поймать сигнал другого уцелевшего убежища.",
    impactNote: "Связисты, лингвисты и переговорщики выходят на первый план.",
    isAdult: false,
  },
  {
    title: "Засор канализации",
    description: "Санузел вышел из строя, в отсеке невыносимый запах.",
    impactNote: "Сантехники, химики и брезгливые люди меняются ролями.",
    isAdult: false,
  },
  {
    title: "Трещина в несущей балке",
    description: "После толчка потолок начал осыпаться.",
    impactNote: "Строители, инженеры и силачи срочно ставят подпорки.",
    isAdult: false,
  },
  {
    title: "Истощение батарей",
    description: "Запас энергии на минимуме, нужно экономить каждый ватт.",
    impactNote: "Специалисты по энергетике и ручному труду ценнее IT-специалистов.",
    isAdult: false,
  },
  {
    title: "Загадочная карта местности",
    description: "В столе найдена схема старых подземных ходов.",
    impactNote: "Картографы, диггеры и разведчики могут найти выход.",
    isAdult: false,
  },
  {
    title: "Психологический срыв",
    description: "Напряжение замкнутого пространства давит на каждого.",
    impactNote: "Психологи, музыканты и юмористы спасают моральный дух.",
    isAdult: false,
  },
  {
    title: "Неожиданная инвентаризация",
    description: "Обнаружилось, что часть пайков испорчена.",
    impactNote: "Повара, диетологи и экономные хозяйственники на вес золота.",
    isAdult: false,
  },
  {
    title: "Кислотная протечка",
    description: "Через вентиляцию капает едкий конденсат.",
    impactNote: "Химики и владельцы защитных костюмов в приоритете.",
    isAdult: false,
  },
  {
    title: "Пожар на кухне",
    description: "Вспыхнуло масло, дым заполнил коридор.",
    impactNote: "Пожарные, врачи от ожогов и смелые люди спасают отсек.",
    isAdult: false,
  },
  {
    title: "Заблокированный шлюз",
    description: "Механизм внешней двери заклинило ржавчиной.",
    impactNote: "Слесари, механики и сильные руки необходимы.",
    isAdult: false,
  },
  {
    title: "Музыкальная находка",
    description: "Найдены старые пластинки и патефон.",
    impactNote: "Творческие личности поднимают боевой дух команды.",
    isAdult: false,
  },
  {
    title: "Анализ воды",
    description: "Вода из скважины помутнела.",
    impactNote: "Биологи и химики должны проверить её безопасность.",
    isAdult: false,
  },
  {
    title: "Ночной обход",
    description: "Нужно организовать круглосуточные дежурства у двери.",
    impactNote: "Военные, охранники и совы ценятся выше остальных.",
    isAdult: false,
  },
  // 18+ Events (~35%)
  {
    title: "Пропажа нижнего белья и игрушек",
    description: "В общем отсеке кто-то устроил тайник с чужими личными вещами. Подозрение падает на всех.",
    impactNote: "Доверие в коллективе подорвано — проверяйте факты и багаж!",
    isAdult: true,
  },
  {
    title: "Ящик элитного алкоголя и афродизиаков",
    description: "Кто-то вскрыл бар и смешал странный коктейль. Дисциплина трещит по швам.",
    impactNote: "Трезвые головы и люди без зависимостей получают преимущество.",
    isAdult: true,
  },
  {
    title: "Любовный треугольник",
    description: "Двое жильцов не поделили симпатию третьего — назревает громкий скандал.",
    impactNote: "Харизма, психология и умение гасить драму решают голосование.",
    isAdult: true,
  },
  {
    title: "Утечка компромата",
    description: "На общем мониторе случайно открылась папка с личными фото и секретами участников.",
    impactNote: "Люди с пикантными фактами и профессиями вынуждены оправдываться.",
    isAdult: true,
  },
  {
    title: "Дефицит контрацепции и лекарств",
    description: "В медблоке закончились базовые средства защиты и успокоительные.",
    impactNote: "Врачи, фармацевты и люди с полезным багажом вырываются вперёд.",
    isAdult: true,
  },
  {
    title: "Испытание на детекторе лжи",
    description: "Найден рабочий полиграф. Все требуют честных ответов о прошлом.",
    impactNote: "Самое время вскрывать факты о персонаже!",
    isAdult: true,
  },
  {
    title: "Нехватка спальных мест",
    description: "Две койки сломались — придётся спать по очереди или парами.",
    impactNote: "Коммуникабельность и личная гигиена становятся решающими.",
    isAdult: true,
  },
  {
    title: "Вечеринка на краю света",
    description: "Кто-то решил, что завтра не наступит, и включил громкую музыку.",
    impactNote: "Артисты, бармены и харизматики объединяют вокруг себя сторонников.",
    isAdult: true,
  },
  {
    title: "Подозрительная инфекция",
    description: "У одного из обитателей странная сыпь. Нужен срочный осмотр.",
    impactNote: "Здоровье и медицинские профессии выходят на первый план.",
    isAdult: true,
  },
  {
    title: "Борьба за власть",
    description: "Двое лидеров открыто спорят, кто будет командовать в убежище.",
    impactNote: "Военные, юристы и манипуляторы перетягивают голоса.",
    isAdult: true,
  },
  {
    title: "Тайное свидание в тех-отсеке",
    description: "Кто-то случайно задел рубильник вентиляции во время бурной ночи.",
    impactNote: "Технарям снова чинить, а виновникам — краснеть.",
    isAdult: true,
  },
  {
    title: "Аукцион за последнюю порцию кофе",
    description: "Кофеин стал главной валютой бункера.",
    impactNote: "Торговцы и владельцы ценного багажа диктуют условия.",
    isAdult: true,
  },
];
