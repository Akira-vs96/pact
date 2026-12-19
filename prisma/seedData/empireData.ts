import { EMPIRE_WORDS_ADULT } from "./empireWordsAdult";
import { EMPIRE_WORDS_NORMAL } from "./empireWordsNormal";

export interface EmpireThemeSeed {
  title: string;
  description: string;
  exampleHint: string;
  isAdult: boolean;
}

export interface EmpireBotWordSeed {
  themeTitle: string | null;
  wordDisplay: string;
  isAdult: boolean;
}

export const EMPIRE_THEMES_SEED: EmpireThemeSeed[] = [
  // Normal Themes (31)
  { title: "Киногерои и персонажи сериалов", description: "Любой узнаваемый герой фильма, мультфильма или сериала.", exampleHint: "Например: Дарт Вейдер, Шрек, Тони Старк", isAdult: false },
  { title: "Исторические личности", description: "Правители, учёные, полководцы и знаменитые люди прошлого.", exampleHint: "Например: Клеопатра, Никола Тесла, Наполеон", isAdult: false },
  { title: "Мировые бренды", description: "Известные компании, марки техники, одежды или еды.", exampleHint: "Например: Nike, Nintendo, Ikea", isAdult: false },
  { title: "Слова на букву «К»", description: "Любое существительное в единственном числе на букву К.", exampleHint: "Например: Космос, Капибара, Клавиатура", isAdult: false },
  { title: "Музыканты и группы", description: "Исполнители любого жанра и эпохи.", exampleHint: "Например: Queen, Земфира, Daft Punk", isAdult: false },
  { title: "Персонажи видеоигр", description: "Культовые герои или злодеи из компьютерных и консольных игр.", exampleHint: "Например: Геральт, Марио, Кратос", isAdult: false },
  { title: "Города мира", description: "Столицы и крупные города в любой точке планеты.", exampleHint: "Например: Токио, Рейкьявик, Казань", isAdult: false },
  { title: "Мифические существа", description: "Персонажи легенд, фольклора и мифологии.", exampleHint: "Например: Феникс, Кракен, Леший", isAdult: false },
  { title: "Спортсмены", description: "Легендарные чемпионы и действующие звёзды спорта.", exampleHint: "Например: Месси, Хабиб, Серена Уильямс", isAdult: false },
  { title: "Книжные герои", description: "Персонажи классической или современной литературы.", exampleHint: "Например: Шерлок Холмс, Воланд, Гэтсби", isAdult: false },
  { title: "Еда и напитки", description: "Блюда, десерты, фрукты или культовые напитки.", exampleHint: "Например: Тирамису, Том-ям, Эспрессо", isAdult: false },
  { title: "Свободная тема", description: "Любое слово, персонаж или мем, который поймёт ваша компания.", exampleHint: "Полная свобода фантазии", isAdult: false },
  { title: "Аниме и манга", description: "Персонажи культовых японских сериалов и фильмов.", exampleHint: "Например: Наруто, Тоторо, Сайтама", isAdult: false },
  { title: "Животные и звери", description: "От домашних питомцев до экзотических хищников.", exampleHint: "Например: Капибара, Снежный барс, Фламинго", isAdult: false },
  { title: "Профессии и ремёсла", description: "Любые занятия — от космонавта до бариста.", exampleHint: "Например: Пилот, Кузнец, Детектив", isAdult: false },
  { title: "Супергерои и злодеи", description: "Персонажи комиксов Marvel, DC и не только.", exampleHint: "Например: Бэтмен, Локи, Человек-паук", isAdult: false },
  { title: "Советское кино", description: "Персонажи и крылатые образы из любимой классики.", exampleHint: "Например: Шурик, Остап Бендер, Штирлиц", isAdult: false },
  { title: "Космос и астрономия", description: "Планеты, звёзды, корабли и космические явления.", exampleHint: "Например: Сатурн, Вояджер, Сверхновая", isAdult: false },
  { title: "Музыкальные инструменты", description: "От классики до редкой этники.", exampleHint: "Например: Саксофон, Укулеле, Терменвокс", isAdult: false },
  { title: "Транспорт и техника", description: "Машины, корабли, поезда и легендарные модели.", exampleHint: "Например: Титаник, DeLorean, Сапсан", isAdult: false },
  { title: "Страны мира", description: "Любое государство на карте.", exampleHint: "Например: Исландия, Перу, Япония", isAdult: false },
  { title: "Изобретения человечества", description: "Вещи, изменившие историю.", exampleHint: "Например: Компас, Лазер, Пенициллин", isAdult: false },
  { title: "Мемы и интернет-культура", description: "Вирусные персонажи, фразы и герои соцсетей.", exampleHint: "Например: Думер, Гарольд, Шлёпа", isAdult: false },
  { title: "Сказочные персонажи", description: "Герои детских сказок и народных историй.", exampleHint: "Например: Баба-Яга, Золушка, Колобок", isAdult: false },
  { title: "Ютуберы и стримеры", description: "Известные блогеры, ведущие и подкастеры.", exampleHint: "Например: MrBeast, Куплинов, Дудь", isAdult: false },
  { title: "Драгоценности и минералы", description: "Камни, металлы и кристаллы.", exampleHint: "Например: Изумруд, Обсидиан, Платина", isAdult: false },
  { title: "Растения и цветы", description: "Деревья, цветы и необычная флора.", exampleHint: "Например: Секвойя, Орхидея, Кактус", isAdult: false },
  { title: "Настольные и карточные игры", description: "От классики до современных хитов.", exampleHint: "Например: Монополия, Мафия, Уно", isAdult: false },
  { title: "Архитектурные чудеса", description: "Знаменитые здания, мосты и памятники.", exampleHint: "Например: Колизей, Тадж-Махал, Эрмитаж", isAdult: false },
  { title: "Школьные предметы и науки", description: "Дисциплины и области знаний.", exampleHint: "Например: Астрофизика, География, Алгебра", isAdult: false },
  { title: "Погодные явления", description: "Стихии и природные феномены.", exampleHint: "Например: Цунами, Северное сияние, Торнадо", isAdult: false },

  // 18+ Themes (15)
  { title: "18+ Горячие клише и тропы", description: "Откровенные сюжеты, ролевые образы и пикантные сценарии.", exampleHint: "Например: Медсестра, Служебный роман, Незнакомец", isAdult: true },
  { title: "18+ Ночная жизнь и бары", description: "Коктейли, клубы, танцы и всё, что происходит после полуночи.", exampleHint: "Например: Текила, Фейсконтроль, Афтепати", isAdult: true },
  { title: "18+ Запретные удовольствия", description: "Секрет-слово из взрослой жизни, искушений и азарта.", exampleHint: "Например: Казино, Плётка, Похмелье", isAdult: true },
  { title: "18+ Скандальные знаменитости", description: "Звёзды, прославившиеся эпатажем и громкими историями.", exampleHint: "Например: Мэрилин Монро, Моргенштерн, Памела Андерсон", isAdult: true },
  { title: "18+ Криминал и мафия", description: "Бандиты, аферисты, детективы и теневой мир.", exampleHint: "Например: Аль Капоне, Крестный отец, Контрабанда", isAdult: true },
  { title: "18+ Пикантные прозвища", description: "Забавные или дерзкие клички и архетипы.", exampleHint: "Например: Казанова, Роковая красотка, Плохой парень", isAdult: true },
  { title: "18+ Вечеринка без тормозов", description: "Атрибуты самых безумных тусовок и мальчишников.", exampleHint: "Например: Бирпонг, Стриптиз, Тату в Лас-Вегасе", isAdult: true },
  { title: "18+ Приложения для знакомств", description: "Сленг и ситуации из мира свиданий и свайпов.", exampleHint: "Например: Гостинг, Мэтч, Френдзона", isAdult: true },
  { title: "18+ Элитный алкоголь", description: "Крепкие напитки, коктейли и винные сорта.", exampleHint: "Например: Абсент, Негрони, Бурбон", isAdult: true },
  { title: "18+ Кино для взрослых и эротика", description: "Культовые эротические фильмы, жанры и образы (без жести).", exampleHint: "Например: 50 оттенков, Эммануэль, Стриптиз", isAdult: true },
  { title: "18+ Грехи и пороки", description: "Страсти, слабости и тёмные стороны характера.", exampleHint: "Например: Похоть, Жадность, Зависть", isAdult: true },
  { title: "18+ Страшные тайны и скелеты в шкафу", description: "То, в чём стыдно признаться при родителях.", exampleHint: "Например: Бывший, Переписка в 3 ночи, Долг", isAdult: true },
  { title: "18+ Хорроры и слэшеры", description: "Культовые маньяки и монстры фильмов ужасов.", exampleHint: "Например: Фредди Крюгер, Пеннивайз, Пила", isAdult: true },
  { title: "18+ Азарт и ставки", description: "Всё про риск, покер, рулетку и блеф.", exampleHint: "Например: Ва-банк, Роял-флеш, Джекпот", isAdult: true },
  { title: "18+ Откровенный словарь", description: "Двусмысленные слова, которые вызывают улыбку в компании.", exampleHint: "Например: Наручники, Латекс, Фантазия", isAdult: true },
];

const ALL_WORD_GROUPS = [...EMPIRE_WORDS_NORMAL, ...EMPIRE_WORDS_ADULT];

export const EMPIRE_BOT_WORDS_SEED: EmpireBotWordSeed[] = ALL_WORD_GROUPS.flatMap((group) =>
  group.words.map((wordDisplay) => ({
    themeTitle: group.theme,
    wordDisplay,
    isAdult: group.isAdult,
  }))
);
