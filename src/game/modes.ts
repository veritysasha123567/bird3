export type ModeId = 'free' | 'survival' | 'rings' | 'seeds' | 'nectar' | 'delivery' | 'escape' | 'race' | 'boss';
export interface ModeDef { id: ModeId; name: string; brief: string; time: number; goal: number; reward: number }

export const MODES: Record<ModeId, ModeDef> = {
  free: { id: 'free', name: 'Свободный полёт', brief: 'Исследуй мир, собирай семена, червяков, рыбу, ключи и кольца.', time: 0, goal: 0, reward: 0 },
  survival: { id: 'survival', name: 'Выживание', brief: 'Ешь, чтобы не ослабеть. Не разбейся. Ястреб прилетит скоро.', time: 0, goal: 0, reward: 0 },
  rings: { id: 'rings', name: 'Небесные кольца', brief: 'Пролети 12 колец по порядку.', time: 110, goal: 12, reward: 300 },
  seeds: { id: 'seeds', name: 'Запас на зиму', brief: 'Собери 15 семян.', time: 100, goal: 15, reward: 250 },
  nectar: { id: 'nectar', name: 'Нектарный круг', brief: 'Собери нектар с 10 цветов. Колибри получает вдвое больше очков.', time: 120, goal: 10, reward: 300 },
  delivery: { id: 'delivery', name: 'Крылатая почта', brief: 'Забери письмо и отнеси адресату. Дважды.', time: 140, goal: 2, reward: 350 },
  escape: { id: 'escape', name: 'Тень ястреба', brief: 'Продержись 60 секунд. E вблизи отгоняет хищника.', time: 60, goal: 60, reward: 300 },
  race: { id: 'race', name: 'Гонка', brief: 'Обгони стрижа на кольцевой трассе.', time: 150, goal: 12, reward: 400 },
  boss: { id: 'boss', name: 'Чёрный коршун', brief: 'Нанеси коршуну 9 урона: подлети и жми E.', time: 150, goal: 9, reward: 500 },
};
export const MODE_IDS = Object.keys(MODES) as ModeId[];
