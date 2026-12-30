import type { Champion } from '../types';

export const ARCHETYPE_COLORS: Record<Champion['archetype'], string> = {
  fighter: '#D97706',
  tank: '#64748B',
  assassin: '#DC2626',
  mage: '#7C3AED',
  marksman: '#0EA5E9',
  support: '#10B981',
};

export const ARCHETYPE_LABELS: Record<Champion['archetype'], string> = {
  fighter: 'Боец',
  tank: 'Танк',
  assassin: 'Убийца',
  mage: 'Маг',
  marksman: 'Стрелок',
  support: 'Поддержка',
};

const RAW_CHAMPIONS: Champion[] = [
  // A
  { id: 'aatrox', name: 'Атрокс', nameEn: 'Aatrox', roles: ['top', 'jungle'], archetype: 'fighter', color: '#B91C1C', short: 'Ат', avatar: '/assets/aistudio/_______642f6662.webp' },
  { id: 'aurora', name: 'Аврора', nameEn: 'Aurora', roles: ['mid', 'top'], archetype: 'mage', color: '#0891B2', short: 'Ав', avatar: '/assets/aistudio/_______19bc7100.webp' },
  { id: 'akali', name: 'Акали', nameEn: 'Akali', roles: ['mid', 'top'], archetype: 'assassin', color: '#15803D', short: 'Ак', avatar: '/assets/aistudio/______5ca83dc1.webp' },
  { id: 'akshan', name: 'Акшан', nameEn: 'Akshan', roles: ['mid', 'top', 'adc'], archetype: 'marksman', color: '#D97706', short: 'Акш', avatar: '/assets/aistudio/______9a93c054.webp' },
  { id: 'alistar', name: 'Алистар', nameEn: 'Alistar', roles: ['sup'], archetype: 'tank', color: '#4338CA', short: 'Ал', avatar: '/assets/aistudio/________1daf00ce.webp' },
  { id: 'ambessa', name: 'Амбесса', nameEn: 'Ambessa', roles: ['top', 'jungle'], archetype: 'fighter', color: '#9F1239', short: 'Ам', avatar: '/assets/aistudio/________1bbdbfbf.webp' },
  { id: 'amumu', name: 'Амуму', nameEn: 'Amumu', roles: ['jungle', 'sup'], archetype: 'tank', color: '#059669', short: 'Ам', avatar: '/assets/aistudio/______5494faaa.webp' },
  { id: 'ahri', name: 'Ари', nameEn: 'Ahri', roles: ['mid'], archetype: 'mage', color: '#DB2777', short: 'Ар', avatar: '/assets/aistudio/____3a118f4c.webp' },
  { id: 'aurelionsol', name: 'Аурелион Сол', nameEn: 'Aurelion Sol', roles: ['mid'], archetype: 'mage', color: '#1D4ED8', short: 'АС', avatar: '/assets/aistudio/_____________d09377d7.webp' },
  { id: 'aphelios', name: 'Афелий', nameEn: 'Aphelios', roles: ['adc'], archetype: 'marksman', color: '#0369A1', short: 'Аф', avatar: '/assets/aistudio/_______ffef547f.webp' },

  // Б
  { id: 'bard', name: 'Бард', nameEn: 'Bard', roles: ['sup'], archetype: 'support', color: '#D97706', short: 'Бд', avatar: '/assets/aistudio/_____1364ad98.webp' },
  { id: 'blitzcrank', name: 'Блицкранк', nameEn: 'Blitzcrank', roles: ['sup'], archetype: 'tank', color: '#CA8A04', short: 'Бл', avatar: '/assets/aistudio/__________11ba0989.webp' },
  { id: 'braum', name: 'Браум', nameEn: 'Braum', roles: ['sup'], archetype: 'tank', color: '#0369A1', short: 'Бр', avatar: '/assets/aistudio/______4549f1e8.webp' },
  { id: 'brand', name: 'Брэнд', nameEn: 'Brand', roles: ['sup', 'mid', 'jungle'], archetype: 'mage', color: '#EA580C', short: 'Бн', avatar: '/assets/aistudio/______49f1e10f.webp' },

  // В
  { id: 'vi', name: 'Вай', nameEn: 'Vi', roles: ['jungle'], archetype: 'fighter', color: '#BE123C', short: 'Ви', avatar: '/assets/aistudio/____d72b15d4.webp' },
  { id: 'warwick', name: 'Варвик', nameEn: 'Warwick', roles: ['jungle', 'top'], archetype: 'fighter', color: '#0F766E', short: 'Вв', avatar: '/assets/aistudio/_______f669c788.webp' },
  { id: 'varus', name: 'Варус', nameEn: 'Varus', roles: ['adc', 'mid'], archetype: 'marksman', color: '#7E22CE', short: 'Вр', avatar: '/assets/aistudio/______55cf5e81.webp' },
  { id: 'veigar', name: 'Вейгар', nameEn: 'Veigar', roles: ['mid', 'sup', 'adc'], archetype: 'mage', color: '#4338CA', short: 'Вг', avatar: '/assets/aistudio/_______647ea4c3.webp' },
  { id: 'vayne', name: 'Вейн', nameEn: 'Vayne', roles: ['adc', 'top'], archetype: 'marksman', color: '#334155', short: 'Вн', avatar: '/assets/aistudio/_____0fa0983d.webp' },
  { id: 'vex', name: 'Векс', nameEn: 'Vex', roles: ['mid'], archetype: 'mage', color: '#475569', short: 'Вк', avatar: '/assets/aistudio/_____be224eb4.webp' },
  { id: 'velkoz', name: "Вел'Коз", nameEn: "Vel'Koz", roles: ['mid', 'sup'], archetype: 'mage', color: '#7E22CE', short: 'ВК', avatar: '/assets/aistudio/________654545b5.webp' },
  { id: 'viego', name: 'Виего', nameEn: 'Viego', roles: ['jungle', 'mid', 'top'], archetype: 'assassin', color: '#047857', short: 'Вг', avatar: '/assets/aistudio/______07347532.webp' },
  { id: 'viktor', name: 'Виктор', nameEn: 'Viktor', roles: ['mid', 'top'], archetype: 'mage', color: '#C2410C', short: 'Вкт', avatar: '/assets/aistudio/_______9bef8a84.webp' },
  { id: 'vladimir', name: 'Владимир', nameEn: 'Vladimir', roles: ['mid', 'top'], archetype: 'mage', color: '#991B1B', short: 'Вл', avatar: '/assets/aistudio/_________e7c8fcac.webp' },
  { id: 'volibear', name: 'Волибир', nameEn: 'Volibear', roles: ['top', 'jungle'], archetype: 'fighter', color: '#0369A1', short: 'Влб', avatar: '/assets/aistudio/________dafd7716.webp' },
  { id: 'wukong', name: 'Вуконг', nameEn: 'Wukong', roles: ['jungle', 'top'], archetype: 'fighter', color: '#B45309', short: 'Вк', avatar: '/assets/aistudio/_______e2832e94.webp' },

  // Г
  { id: 'galio', name: 'Галио', nameEn: 'Galio', roles: ['mid', 'sup'], archetype: 'tank', color: '#64748B', short: 'Гл', avatar: '/assets/aistudio/______9184dea5.webp' },
  { id: 'garen', name: 'Гарен', nameEn: 'Garen', roles: ['top', 'mid'], archetype: 'fighter', color: '#2563EB', short: 'Гр', avatar: '/assets/aistudio/______d375ec71.webp' },
  { id: 'gwen', name: 'Гвен', nameEn: 'Gwen', roles: ['top', 'jungle'], archetype: 'fighter', color: '#0EA5E9', short: 'Гв', avatar: '/assets/aistudio/_____2d5ac259.webp' },
  { id: 'hecarim', name: 'Гекарим', nameEn: 'Hecarim', roles: ['jungle'], archetype: 'fighter', color: '#0D9488', short: 'Гк', avatar: '/assets/aistudio/________97f3acba.webp' },
  { id: 'gnar', name: 'Гнар', nameEn: 'Gnar', roles: ['top'], archetype: 'fighter', color: '#D97706', short: 'Гн', avatar: '/assets/aistudio/_____838e4716.webp' },
  { id: 'gragas', name: 'Грагас', nameEn: 'Gragas', roles: ['jungle', 'top', 'mid', 'sup'], archetype: 'tank', color: '#B45309', short: 'Гг', avatar: '/assets/aistudio/_______80dc3b7b.webp' },
  { id: 'graves', name: 'Грейвз', nameEn: 'Graves', roles: ['jungle', 'top'], archetype: 'marksman', color: '#78350F', short: 'Гз', avatar: '/assets/aistudio/_______3eac0945.webp' },

  // Д
  { id: 'darius', name: 'Дариус', nameEn: 'Darius', roles: ['top', 'jungle'], archetype: 'fighter', color: '#991B1B', short: 'Др', avatar: '/assets/aistudio/_______13b102e7.webp' },
  { id: 'jax', name: 'Джакс', nameEn: 'Jax', roles: ['top', 'jungle'], archetype: 'fighter', color: '#7E22CE', short: 'Дж', avatar: '/assets/aistudio/______3453ce3c.webp' },
  { id: 'jarvaniv', name: 'Джарван IV', nameEn: 'Jarvan IV', roles: ['jungle', 'top', 'sup'], archetype: 'fighter', color: '#D97706', short: 'J4', avatar: '/assets/aistudio/________IV_3c5d2882.webp' },
  { id: 'jayce', name: 'Джейс', nameEn: 'Jayce', roles: ['top', 'mid'], archetype: 'fighter', color: '#CA8A04', short: 'Дс', avatar: '/assets/aistudio/______a1705d91.webp' },
  { id: 'jhin', name: 'Джин', nameEn: 'Jhin', roles: ['adc'], archetype: 'marksman', color: '#991B1B', short: 'Джн', avatar: '/assets/aistudio/_____07026a9d.webp' },
  { id: 'jinx', name: 'Джинкс', nameEn: 'Jinx', roles: ['adc'], archetype: 'marksman', color: '#DB2777', short: 'Джк', avatar: '/assets/aistudio/_______d24f3465.webp' },
  { id: 'diana', name: 'Диана', nameEn: 'Diana', roles: ['jungle', 'mid'], archetype: 'assassin', color: '#4F46E5', short: 'Дн', avatar: '/assets/aistudio/______b399e1ba.webp' },
  { id: 'drmundo', name: 'Доктор Мундо', nameEn: 'Dr. Mundo', roles: ['top', 'jungle'], archetype: 'tank', color: '#6D28D9', short: 'ДМ', avatar: '/assets/aistudio/_____________91fff377.webp' },
  { id: 'draven', name: 'Дрейвен', nameEn: 'Draven', roles: ['adc'], archetype: 'marksman', color: '#B91C1C', short: 'Дв', avatar: '/assets/aistudio/________2b9cbd12.webp' },

  // Ё
  { id: 'yone', name: 'Ёне', nameEn: 'Yone', roles: ['mid', 'top'], archetype: 'assassin', color: '#B91C1C', short: 'Ён', avatar: '/assets/aistudio/____6b1d26bc.webp' },

  // Ж
  { id: 'janna', name: 'Жанна', nameEn: 'Janna', roles: ['sup'], archetype: 'support', color: '#0EA5E9', short: 'Жн', avatar: '/assets/aistudio/______6397830c.webp' },

  // З
  { id: 'zyra', name: 'Зайра', nameEn: 'Zyra', roles: ['sup', 'mid'], archetype: 'mage', color: '#15803D', short: 'Зр', avatar: '/assets/aistudio/______d91a6175.webp' },
  { id: 'zed', name: 'Зед', nameEn: 'Zed', roles: ['mid', 'jungle'], archetype: 'assassin', color: '#334155', short: 'Зд', avatar: '/assets/aistudio/____9e86e359.webp' },
  { id: 'zeri', name: 'Зери', nameEn: 'Zeri', roles: ['adc', 'mid'], archetype: 'marksman', color: '#16A34A', short: 'Зр', avatar: '/assets/aistudio/_____28f920ed.webp' },
  { id: 'ziggs', name: 'Зиггс', nameEn: 'Ziggs', roles: ['mid', 'adc'], archetype: 'mage', color: '#EA580C', short: 'Зг', avatar: '/assets/aistudio/______997bff70.webp' },
  { id: 'zilean', name: 'Зилеан', nameEn: 'Zilean', roles: ['sup', 'mid'], archetype: 'support', color: '#A16207', short: 'Зл', avatar: '/assets/aistudio/_______dc29373a.webp' },
  { id: 'zoe', name: 'Зои', nameEn: 'Zoe', roles: ['mid'], archetype: 'mage', color: '#C026D3', short: 'Зо', avatar: '/assets/aistudio/____ff910133.webp' },

  // И
  { id: 'irelia', name: 'Ирелия', nameEn: 'Irelia', roles: ['top', 'mid'], archetype: 'fighter', color: '#4338CA', short: 'Ир', avatar: '/assets/aistudio/_______d2e6c283.webp' },

  // К
  { id: 'ksante', name: "К'Санте", nameEn: "K'Sante", roles: ['top', 'mid'], archetype: 'tank', color: '#B45309', short: 'КС', avatar: '/assets/aistudio/________e63b9246.webp' },
  { id: 'khazix', name: "Ка'Зикс", nameEn: "Kha'Zix", roles: ['jungle'], archetype: 'assassin', color: '#6D28D9', short: 'КЗ', avatar: '/assets/aistudio/________89bf6f2f.webp' },
  { id: 'kayn', name: 'Каин', nameEn: 'Kayn', roles: ['jungle', 'top'], archetype: 'assassin', color: '#991B1B', short: 'Кн', avatar: '/assets/aistudio/_____b6daab9b.webp' },
  { id: 'kaisa', name: "Кай'Са", nameEn: "Kai'Sa", roles: ['adc', 'mid'], archetype: 'marksman', color: '#7E22CE', short: 'КС', avatar: '/assets/aistudio/_______11ada7f5.webp' },
  { id: 'kalista', name: 'Калиста', nameEn: 'Kalista', roles: ['adc', 'top'], archetype: 'marksman', color: '#0F766E', short: 'Кл', avatar: '/assets/aistudio/________a42e1e1e.webp' },
  { id: 'camille', name: 'Камилла', nameEn: 'Camille', roles: ['top', 'jungle'], archetype: 'fighter', color: '#0284C7', short: 'Км', avatar: '/assets/aistudio/________e533e49a.webp' },
  { id: 'karma', name: 'Карма', nameEn: 'Karma', roles: ['sup', 'mid', 'top'], archetype: 'support', color: '#059669', short: 'Кр', avatar: '/assets/aistudio/______8947617f.webp' },
  { id: 'kassadin', name: 'Кассадин', nameEn: 'Kassadin', roles: ['mid'], archetype: 'assassin', color: '#5B21B6', short: 'Кс', avatar: '/assets/aistudio/_________e40bec6f.webp' },
  { id: 'katarina', name: 'Катарина', nameEn: 'Katarina', roles: ['mid'], archetype: 'assassin', color: '#BE123C', short: 'Кт', avatar: '/assets/aistudio/_________6a0a06f7.webp' },
  { id: 'kayle', name: 'Кейл', nameEn: 'Kayle', roles: ['top', 'mid', 'jungle'], archetype: 'fighter', color: '#CA8A04', short: 'Кл', avatar: '/assets/aistudio/_____907dca34.webp' },
  { id: 'caitlyn', name: 'Кейтлин', nameEn: 'Caitlyn', roles: ['adc'], archetype: 'marksman', color: '#4F46E5', short: 'Ктл', avatar: '/assets/aistudio/________143b0af4.webp' },
  { id: 'kennen', name: 'Кеннен', nameEn: 'Kennen', roles: ['top', 'mid'], archetype: 'mage', color: '#6366F1', short: 'Кн', avatar: '/assets/aistudio/_______0a1e1e11.webp' },
  { id: 'kindred', name: 'Киндред', nameEn: 'Kindred', roles: ['jungle', 'adc'], archetype: 'marksman', color: '#475569', short: 'Кд', avatar: '/assets/aistudio/________8d6c3807.webp' },
  { id: 'kogmaw', name: "Ког'Мао", nameEn: "Kog'Maw", roles: ['adc', 'mid'], archetype: 'marksman', color: '#65A30D', short: 'КМ', avatar: '/assets/aistudio/________d5109123.webp' },
  { id: 'corki', name: 'Корки', nameEn: 'Corki', roles: ['mid', 'adc'], archetype: 'marksman', color: '#B91C1C', short: 'Кк', avatar: '/assets/aistudio/______c6617ef6.webp' },
  { id: 'xinzhao', name: 'Ксин Жао', nameEn: 'Xin Zhao', roles: ['jungle', 'top'], archetype: 'fighter', color: '#1D4ED8', short: 'КЖ', avatar: '/assets/aistudio/_________43a89d52.webp' },

  // Л
  { id: 'leona', name: 'Леона', nameEn: 'Leona', roles: ['sup'], archetype: 'tank', color: '#D97706', short: 'Лн', avatar: '/assets/aistudio/______9cdb8c16.webp' },
  { id: 'leesin', name: 'Ли Син', nameEn: 'Lee Sin', roles: ['jungle', 'top'], archetype: 'fighter', color: '#DC2626', short: 'ЛС', avatar: '/assets/aistudio/_______143e1501.webp' },
  { id: 'lillia', name: 'Лиллия', nameEn: 'Lillia', roles: ['jungle', 'top'], archetype: 'mage', color: '#DB2777', short: 'Лл', avatar: '/assets/aistudio/_______0162660d.webp' },
  { id: 'lissandra', name: 'Лиссандра', nameEn: 'Lissandra', roles: ['mid'], archetype: 'mage', color: '#0369A1', short: 'Лс', avatar: '/assets/aistudio/__________064b3916.webp' },
  { id: 'lulu', name: 'Лулу', nameEn: 'Lulu', roles: ['sup'], archetype: 'support', color: '#9333EA', short: 'Лу', avatar: '/assets/aistudio/_____d9b904d0.webp' },
  { id: 'lux', name: 'Люкс', nameEn: 'Lux', roles: ['sup', 'mid'], archetype: 'mage', color: '#EAB308', short: 'Лк', avatar: '/assets/aistudio/_____0d154eaf.webp' },
  { id: 'lucian', name: 'Люциан', nameEn: 'Lucian', roles: ['adc', 'mid', 'top'], archetype: 'marksman', color: '#475569', short: 'Лю', avatar: '/assets/aistudio/_______73f30918.webp' },

  // М
  { id: 'malphite', name: 'Мальфит', nameEn: 'Malphite', roles: ['top', 'sup', 'mid'], archetype: 'tank', color: '#475569', short: 'Мф', avatar: '/assets/aistudio/________6753d047.webp' },
  { id: 'maokai', name: 'Маокай', nameEn: 'Maokai', roles: ['jungle', 'sup', 'top'], archetype: 'tank', color: '#166534', short: 'Мо', avatar: '/assets/aistudio/_______378312cb.webp' },
  { id: 'masteryi', name: 'Мастер Йи', nameEn: 'Master Yi', roles: ['jungle'], archetype: 'assassin', color: '#16A34A', short: 'Йи', avatar: '/assets/aistudio/__________9a844605.webp' },
  { id: 'milio', name: 'Милио', nameEn: 'Milio', roles: ['sup'], archetype: 'support', color: '#EA580C', short: 'Мл', avatar: '/assets/aistudio/______f5ee913a.webp' },
  { id: 'missfortune', name: 'Мисс Фортуна', nameEn: 'Miss Fortune', roles: ['adc', 'sup'], archetype: 'marksman', color: '#C2410C', short: 'МФ', avatar: '/assets/aistudio/_____________139f9711.webp' },
  { id: 'mordekaiser', name: 'Мордекайзер', nameEn: 'Mordekaiser', roles: ['top', 'jungle'], archetype: 'fighter', color: '#0F766E', short: 'Мк', avatar: '/assets/aistudio/____________59f80e90.webp' },
  { id: 'morgana', name: 'Моргана', nameEn: 'Morgana', roles: ['sup', 'mid', 'jungle'], archetype: 'mage', color: '#581C87', short: 'Мг', avatar: '/assets/aistudio/________489a2307.webp' },
  { id: 'mel', name: 'Мэл', nameEn: 'Mel', roles: ['mid', 'sup', 'adc'], archetype: 'mage', color: '#CA8A04', short: 'Мл', avatar: '/assets/aistudio/____ca54b110.webp' },

  // Н
  { id: 'nami', name: 'Нами', nameEn: 'Nami', roles: ['sup'], archetype: 'support', color: '#0891B2', short: 'Нм', avatar: '/assets/aistudio/_____f7a5a5db.webp' },
  { id: 'nasus', name: 'Насус', nameEn: 'Nasus', roles: ['top', 'jungle', 'sup'], archetype: 'fighter', color: '#7C2D12', short: 'Нс', avatar: '/assets/aistudio/______41e6a8f7.webp' },
  { id: 'nautilus', name: 'Наутилус', nameEn: 'Nautilus', roles: ['sup', 'jungle', 'top'], archetype: 'tank', color: '#0F766E', short: 'Нт', avatar: '/assets/aistudio/_________a392a752.webp' },
  { id: 'nidalee', name: 'Нидали', nameEn: 'Nidalee', roles: ['jungle', 'sup'], archetype: 'assassin', color: '#65A30D', short: 'Нд', avatar: '/assets/aistudio/_______b26d31ef.webp' },
  { id: 'nilah', name: 'Нила', nameEn: 'Nilah', roles: ['adc', 'jungle'], archetype: 'marksman', color: '#0284C7', short: 'Нл', avatar: '/assets/aistudio/_____37855619.webp' },
  { id: 'nocturne', name: 'Ноктюрн', nameEn: 'Nocturne', roles: ['jungle', 'mid', 'top'], archetype: 'assassin', color: '#1E293B', short: 'Нк', avatar: '/assets/aistudio/________0d490c44.webp' },
  { id: 'norra', name: 'Норра', nameEn: 'Norra', roles: ['mid', 'sup'], archetype: 'mage', color: '#9333EA', short: 'Нр', avatar: '/assets/aistudio/______190827bc.webp' },
  { id: 'nunu', name: 'Нуну и Виллумп', nameEn: 'Nunu & Willump', roles: ['jungle', 'mid'], archetype: 'tank', color: '#0284C7', short: 'Нн', avatar: '/assets/aistudio/_______________331cf6cc.webp' },

  // О
  { id: 'olaf', name: 'Олаф', nameEn: 'Olaf', roles: ['jungle', 'top'], archetype: 'fighter', color: '#DC2626', short: 'Ол', avatar: '/assets/aistudio/_____c094eef3.webp' },
  { id: 'orianna', name: 'Орианна', nameEn: 'Orianna', roles: ['mid'], archetype: 'mage', color: '#0D9488', short: 'Орн', avatar: '/assets/aistudio/________7f1b7c32.webp' },
  { id: 'ornn', name: 'Орн', nameEn: 'Ornn', roles: ['top', 'sup'], archetype: 'tank', color: '#C2410C', short: 'Ор', avatar: '/assets/aistudio/____92a3063d.webp' },

  // П
  { id: 'pyke', name: 'Пайк', nameEn: 'Pyke', roles: ['sup', 'mid'], archetype: 'assassin', color: '#155E75', short: 'Пк', avatar: '/assets/aistudio/_____84c2eb09.webp' },
  { id: 'pantheon', name: 'Пантеон', nameEn: 'Pantheon', roles: ['top', 'jungle', 'sup', 'mid'], archetype: 'fighter', color: '#B45309', short: 'Пн', avatar: '/assets/aistudio/________5f74ccdf.webp' },
  { id: 'poppy', name: 'Поппи', nameEn: 'Poppy', roles: ['top', 'jungle', 'sup'], archetype: 'tank', color: '#1D4ED8', short: 'Пп', avatar: '/assets/aistudio/______2a18ea4f.webp' },

  // Р
  { id: 'ryze', name: 'Райз', nameEn: 'Ryze', roles: ['mid', 'top'], archetype: 'mage', color: '#1D4ED8', short: 'Рз', avatar: '/assets/aistudio/_____3d7d0955.webp' },
  { id: 'rumble', name: 'Рамбл', nameEn: 'Rumble', roles: ['top', 'mid', 'jungle'], archetype: 'mage', color: '#EA580C', short: 'Рм', avatar: '/assets/aistudio/______6c46197f.webp' },
  { id: 'rammus', name: 'Раммус', nameEn: 'Rammus', roles: ['jungle', 'top'], archetype: 'tank', color: '#A16207', short: 'Рс', avatar: '/assets/aistudio/_______e4fb8388.webp' },
  { id: 'reksai', name: "Рек'Сай", nameEn: "Rek'Sai", roles: ['jungle', 'top'], archetype: 'fighter', color: '#6D28D9', short: 'РС', avatar: '/assets/aistudio/________11d5c2eb.webp' },
  { id: 'rell', name: 'Релл', nameEn: 'Rell', roles: ['sup', 'jungle'], archetype: 'tank', color: '#475569', short: 'Рл', avatar: '/assets/aistudio/_____7de8efe6.webp' },
  { id: 'renata', name: 'Рената Гласк', nameEn: 'Renata Glasc', roles: ['sup'], archetype: 'support', color: '#701A75', short: 'РГ', avatar: '/assets/aistudio/_____________4a45ec1e.webp' },
  { id: 'rengar', name: 'Ренгар', nameEn: 'Rengar', roles: ['jungle', 'top'], archetype: 'assassin', color: '#713F12', short: 'Рг', avatar: '/assets/aistudio/_______52a51a09.webp' },
  { id: 'renekton', name: 'Ренектон', nameEn: 'Renekton', roles: ['top', 'mid'], archetype: 'fighter', color: '#15803D', short: 'Рн', avatar: '/assets/aistudio/_________395a875a.webp' },
  { id: 'riven', name: 'Ривен', nameEn: 'Riven', roles: ['top', 'jungle'], archetype: 'fighter', color: '#059669', short: 'Рв', avatar: '/assets/aistudio/______c6faa06b.webp' },
  { id: 'rakan', name: 'Рэйкан', nameEn: 'Rakan', roles: ['sup'], archetype: 'support', color: '#B45309', short: 'Рк', avatar: '/assets/aistudio/______3026e853.webp' },

  // С
  { id: 'sylas', name: 'Сайлас', nameEn: 'Sylas', roles: ['mid', 'jungle', 'top'], archetype: 'mage', color: '#1E40AF', short: 'Сл', avatar: '/assets/aistudio/_______af1e36a9.webp' },
  { id: 'samira', name: 'Самира', nameEn: 'Samira', roles: ['adc'], archetype: 'marksman', color: '#9F1239', short: 'См', avatar: '/assets/aistudio/_______5a495e52.webp' },
  { id: 'swain', name: 'Свейн', nameEn: 'Swain', roles: ['mid', 'sup', 'top', 'adc'], archetype: 'mage', color: '#991B1B', short: 'Свн', avatar: '/assets/aistudio/______e4e45b56.webp' },
  { id: 'senna', name: 'Сенна', nameEn: 'Senna', roles: ['sup', 'adc'], archetype: 'support', color: '#0F766E', short: 'Сн', avatar: '/assets/aistudio/______f5aac6d4.webp' },
  { id: 'seraphine', name: 'Серафина', nameEn: 'Seraphine', roles: ['sup', 'mid', 'adc'], archetype: 'support', color: '#EC4899', short: 'Срф', avatar: '/assets/aistudio/_________e7dd8361.webp' },
  { id: 'sett', name: 'Сетт', nameEn: 'Sett', roles: ['top', 'sup', 'jungle'], archetype: 'fighter', color: '#DC2626', short: 'Ст', avatar: '/assets/aistudio/_____e64913bd.webp' },
  { id: 'sivir', name: 'Сивир', nameEn: 'Sivir', roles: ['adc'], archetype: 'marksman', color: '#B45309', short: 'Св', avatar: '/assets/aistudio/______fb9a4b8d.webp' },
  { id: 'singed', name: 'Синджед', nameEn: 'Singed', roles: ['top', 'sup'], archetype: 'tank', color: '#15803D', short: 'Сд', avatar: '/assets/aistudio/________17d7b9c8.webp' },
  { id: 'syndra', name: 'Синдра', nameEn: 'Syndra', roles: ['mid', 'adc'], archetype: 'mage', color: '#6D28D9', short: 'Сн', avatar: '/assets/aistudio/_______ede8c8a2.webp' },
  { id: 'sion', name: 'Сион', nameEn: 'Sion', roles: ['top', 'jungle', 'sup'], archetype: 'tank', color: '#57534E', short: 'Сн', avatar: '/assets/aistudio/_____faf6b639.webp' },
  { id: 'skarner', name: 'Скарнер', nameEn: 'Skarner', roles: ['jungle', 'top'], archetype: 'tank', color: '#64748B', short: 'Ск', avatar: '/assets/aistudio/________03311f73.webp' },
  { id: 'smolder', name: 'Смолдер', nameEn: 'Smolder', roles: ['adc', 'mid', 'top'], archetype: 'marksman', color: '#EA580C', short: 'См', avatar: '/assets/aistudio/________439527bc.webp' },
  { id: 'sona', name: 'Сона', nameEn: 'Sona', roles: ['sup'], archetype: 'support', color: '#0284C7', short: 'Со', avatar: '/assets/aistudio/_____6691d4fa.webp' },
  { id: 'soraka', name: 'Сорака', nameEn: 'Soraka', roles: ['sup'], archetype: 'support', color: '#0284C7', short: 'Ср', avatar: '/assets/aistudio/_______1803f381.webp' },

  // Т
  { id: 'taliyah', name: 'Талия', nameEn: 'Taliyah', roles: ['mid', 'jungle', 'sup'], archetype: 'mage', color: '#B45309', short: 'Тл', avatar: '/assets/aistudio/______f9698478.webp' },
  { id: 'talon', name: 'Талон', nameEn: 'Talon', roles: ['mid', 'jungle'], archetype: 'assassin', color: '#334155', short: 'Тлн', avatar: '/assets/aistudio/______ce9e45d6.webp' },
  { id: 'twistedfate', name: 'Твистед Фэйт', nameEn: 'Twisted Fate', roles: ['mid', 'adc'], archetype: 'mage', color: '#A16207', short: 'ТФ', avatar: '/assets/aistudio/_____________8af1708b.webp' },
  { id: 'twitch', name: 'Твитч', nameEn: 'Twitch', roles: ['adc', 'jungle', 'sup'], archetype: 'marksman', color: '#15803D', short: 'Тв', avatar: '/assets/aistudio/______24441609.webp' },
  { id: 'teemo', name: 'Тимо', nameEn: 'Teemo', roles: ['top', 'mid', 'sup'], archetype: 'mage', color: '#65A30D', short: 'Тм', avatar: '/assets/aistudio/_____b73399e1.webp' },
  { id: 'thresh', name: 'Треш', nameEn: 'Thresh', roles: ['sup'], archetype: 'support', color: '#047857', short: 'Тр', avatar: '/assets/aistudio/_____4da6bd67.webp' },
  { id: 'tryndamere', name: 'Триндамир', nameEn: 'Tryndamere', roles: ['top', 'jungle'], archetype: 'fighter', color: '#991B1B', short: 'Трн', avatar: '/assets/aistudio/__________a455992f.webp' },
  { id: 'tristana', name: 'Тристана', nameEn: 'Tristana', roles: ['adc', 'mid'], archetype: 'marksman', color: '#EA580C', short: 'Тс', avatar: '/assets/aistudio/_________22f0c8fc.webp' },

  // У
  { id: 'urgot', name: 'Ургот', nameEn: 'Urgot', roles: ['top', 'jungle'], archetype: 'fighter', color: '#3F6212', short: 'Ур', avatar: '/assets/aistudio/______2b04ef3d.webp' },

  // Ф
  { id: 'fiddlesticks', name: 'Фиддлстикс', nameEn: 'Fiddlesticks', roles: ['jungle', 'sup'], archetype: 'mage', color: '#78350F', short: 'Фд', avatar: '/assets/aistudio/___________25c94464.webp' },
  { id: 'fizz', name: 'Физз', nameEn: 'Fizz', roles: ['mid', 'jungle'], archetype: 'assassin', color: '#0284C7', short: 'Фз', avatar: '/assets/aistudio/_____fa5c3884.webp' },
  { id: 'fiora', name: 'Фиора', nameEn: 'Fiora', roles: ['top'], archetype: 'fighter', color: '#BE185D', short: 'Фи', avatar: '/assets/aistudio/______3c811cc7.webp' },

  // Х
  { id: 'hwei', name: 'Хвэй', nameEn: 'Hwei', roles: ['mid', 'sup', 'adc'], archetype: 'mage', color: '#3B82F6', short: 'Хв', avatar: '/assets/aistudio/_____7b72a6c4.webp' },
  { id: 'heimerdinger', name: 'Хеймердингер', nameEn: 'Heimerdinger', roles: ['mid', 'top', 'sup'], archetype: 'mage', color: '#CA8A04', short: 'Хм', avatar: '/assets/aistudio/_____________c4e494bf.webp' },

  // Ч
  { id: 'chogath', name: "Чо'Гат", nameEn: "Cho'Gath", roles: ['top', 'mid', 'jungle'], archetype: 'tank', color: '#9F1239', short: 'ЧГ', avatar: '/assets/aistudio/_______acbdf2e9.webp' },

  // Ш
  { id: 'xayah', name: 'Шая', nameEn: 'Xayah', roles: ['adc'], archetype: 'marksman', color: '#BE185D', short: 'Шя', avatar: '/assets/aistudio/____d4e94147.webp' },
  { id: 'shen', name: 'Шен', nameEn: 'Shen', roles: ['top', 'sup', 'jungle'], archetype: 'tank', color: '#334155', short: 'Шн', avatar: '/assets/aistudio/____a2baa67e.webp' },
  { id: 'shyvana', name: 'Шивана', nameEn: 'Shyvana', roles: ['jungle', 'top'], archetype: 'fighter', color: '#C2410C', short: 'Шв', avatar: '/assets/aistudio/_______15117c11.webp' },

  // Э
  { id: 'evelynn', name: 'Эвелинн', nameEn: 'Evelynn', roles: ['jungle'], archetype: 'assassin', color: '#A21CAF', short: 'Эв', avatar: '/assets/aistudio/________e082d45d.webp' },
  { id: 'ezreal', name: 'Эзреаль', nameEn: 'Ezreal', roles: ['adc', 'mid'], archetype: 'marksman', color: '#CA8A04', short: 'Эз', avatar: '/assets/aistudio/________474a6160.webp' },
  { id: 'ekko', name: 'Экко', nameEn: 'Ekko', roles: ['mid', 'jungle', 'top'], archetype: 'assassin', color: '#0891B2', short: 'Эк', avatar: '/assets/aistudio/_____29fdcc32.webp' },
  { id: 'annie', name: 'Энни', nameEn: 'Annie', roles: ['mid', 'sup'], archetype: 'mage', color: '#DC2626', short: 'Эн', avatar: '/assets/aistudio/_____1c22e050.webp' },
  { id: 'ashe', name: 'Эш', nameEn: 'Ashe', roles: ['adc', 'sup'], archetype: 'marksman', color: '#0284C7', short: 'Эш', avatar: '/assets/aistudio/___450f720b.webp' },

  // Ю
  { id: 'yuumi', name: 'Юми', nameEn: 'Yuumi', roles: ['sup'], archetype: 'support', color: '#DB2777', short: 'Юм', avatar: '/assets/aistudio/____be5566a9.webp' },
  { id: 'yunara', name: 'Юнара', nameEn: 'Yunara', roles: ['adc'], archetype: 'marksman', color: '#7C3AED', short: 'Юн', avatar: '/assets/aistudio/______6fcaec95.webp' },

  // Я
  { id: 'yasuo', name: 'Ясуо', nameEn: 'Yasuo', roles: ['mid', 'top', 'adc'], archetype: 'fighter', color: '#0284C7', short: 'Яс', avatar: '/assets/aistudio/_____017bd85e.webp' },
];

export const CHAMPIONS: Champion[] = [...RAW_CHAMPIONS].sort((a, b) =>
  a.name.localeCompare(b.name, 'ru')
);

export const CHAMPION_MAP: Record<string, Champion> = Object.fromEntries(
  CHAMPIONS.map((c) => [c.id, c])
);

export function getChampion(id?: string | null): Champion | undefined {
  if (!id) return undefined;
  return CHAMPION_MAP[id];
}
