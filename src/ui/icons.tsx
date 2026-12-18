/**
 * Phosphor icons, as the Nocturne readme requires ("Use Phosphor icons throughout")
 * and as the design canvas draws every screen. `ICONS` keys are what gets stored in
 * `Activity.icon`; `UI` holds the interface glyphs the design names per screen.
 * Weight follows the design: regular everywhere, fill for an active nav tab.
 *
 * Each glyph is imported from its own file: the package root pulls in all ~1,500 icons
 * in every weight, about 6 MB of bundle (TR-78). Types still come from the root, as
 * type-only imports. tsconfig.json maps these paths to the package's .d.ts files so
 * tsc does not type-check Phosphor's sources. src/release/bundleSize.test.ts guards it.
 */
import { ArrowBendUpRightIcon } from 'phosphor-react-native/src/icons/ArrowBendUpRight';
import { ArrowsClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowsClockwise';
import { BarbellIcon } from 'phosphor-react-native/src/icons/Barbell';
import { BedIcon } from 'phosphor-react-native/src/icons/Bed';
import { BellIcon } from 'phosphor-react-native/src/icons/Bell';
import { BicycleIcon } from 'phosphor-react-native/src/icons/Bicycle';
import { BookOpenIcon } from 'phosphor-react-native/src/icons/BookOpen';
import { BrainIcon } from 'phosphor-react-native/src/icons/Brain';
import { BroomIcon } from 'phosphor-react-native/src/icons/Broom';
import { CalendarDotsIcon } from 'phosphor-react-native/src/icons/CalendarDots';
import { CaretLeftIcon } from 'phosphor-react-native/src/icons/CaretLeft';
import { CaretRightIcon } from 'phosphor-react-native/src/icons/CaretRight';
import { ChatCircleIcon } from 'phosphor-react-native/src/icons/ChatCircle';
import { ChartLineUpIcon } from 'phosphor-react-native/src/icons/ChartLineUp';
import { CheckCircleIcon } from 'phosphor-react-native/src/icons/CheckCircle';
import { CheckIcon } from 'phosphor-react-native/src/icons/Check';
import { DownloadSimpleIcon } from 'phosphor-react-native/src/icons/DownloadSimple';
import { DropIcon } from 'phosphor-react-native/src/icons/Drop';
import { FlowerLotusIcon } from 'phosphor-react-native/src/icons/FlowerLotus';
import { ForkKnifeIcon } from 'phosphor-react-native/src/icons/ForkKnife';
import { GearIcon } from 'phosphor-react-native/src/icons/Gear';
import { GlobeIcon } from 'phosphor-react-native/src/icons/Globe';
import { GraduationCapIcon } from 'phosphor-react-native/src/icons/GraduationCap';
import { GuitarIcon } from 'phosphor-react-native/src/icons/Guitar';
import { HandTapIcon } from 'phosphor-react-native/src/icons/HandTap';
import { HeartIcon } from 'phosphor-react-native/src/icons/Heart';
import { InfoIcon } from 'phosphor-react-native/src/icons/Info';
import { ListNumbersIcon } from 'phosphor-react-native/src/icons/ListNumbers';
import { MicrophoneIcon } from 'phosphor-react-native/src/icons/Microphone';
import { MoonIcon } from 'phosphor-react-native/src/icons/Moon';
import { PaintBrushIcon } from 'phosphor-react-native/src/icons/PaintBrush';
import { PauseIcon } from 'phosphor-react-native/src/icons/Pause';
import { PawPrintIcon } from 'phosphor-react-native/src/icons/PawPrint';
import { PencilIcon } from 'phosphor-react-native/src/icons/Pencil';
import { PersonSimpleRunIcon } from 'phosphor-react-native/src/icons/PersonSimpleRun';
import { PhoneIcon } from 'phosphor-react-native/src/icons/Phone';
import { PillIcon } from 'phosphor-react-native/src/icons/Pill';
import { PlantIcon } from 'phosphor-react-native/src/icons/Plant';
import { PlayIcon } from 'phosphor-react-native/src/icons/Play';
import { TimerIcon } from 'phosphor-react-native/src/icons/Timer';
import { PlusIcon } from 'phosphor-react-native/src/icons/Plus';
import { RepeatIcon } from 'phosphor-react-native/src/icons/Repeat';
import { ShareNetworkIcon } from 'phosphor-react-native/src/icons/ShareNetwork';
import { ShieldCheckIcon } from 'phosphor-react-native/src/icons/ShieldCheck';
import { ShuffleIcon } from 'phosphor-react-native/src/icons/Shuffle';
import { SmileyIcon } from 'phosphor-react-native/src/icons/Smiley';
import { SmileyMehIcon } from 'phosphor-react-native/src/icons/SmileyMeh';
import { SmileySadIcon } from 'phosphor-react-native/src/icons/SmileySad';
import { SmileyWinkIcon } from 'phosphor-react-native/src/icons/SmileyWink';
import { SmileyXEyesIcon } from 'phosphor-react-native/src/icons/SmileyXEyes';
import { SquaresFourIcon } from 'phosphor-react-native/src/icons/SquaresFour';
import { StarIcon } from 'phosphor-react-native/src/icons/Star';
import { TranslateIcon } from 'phosphor-react-native/src/icons/Translate';
import { TrashIcon } from 'phosphor-react-native/src/icons/Trash';
import { XIcon } from 'phosphor-react-native/src/icons/X';
import type { Icon, IconWeight } from 'phosphor-react-native';
import type { ColorValue } from 'react-native';

/** Activity icons. The first eight are the design's editor picker, in its order. */
export const ICONS = {
  paint: PaintBrushIcon,
  barbell: BarbellIcon,
  book: BookOpenIcon,
  meditate: FlowerLotusIcon,
  water: DropIcon,
  pill: PillIcon,
  plant: PlantIcon,
  guitar: GuitarIcon,
  run: PersonSimpleRunIcon,
  write: PencilIcon,
  dog: PawPrintIcon,
  phone: PhoneIcon,
  food: ForkKnifeIcon,
  sleep: BedIcon,
  clean: BroomIcon,
  study: GraduationCapIcon,
  language: TranslateIcon,
  bike: BicycleIcon,
  brain: BrainIcon,
  star: StarIcon,
  heart: HeartIcon,
} as const satisfies Record<string, Icon>;

export type IconKey = keyof typeof ICONS;
export const ICON_KEYS = Object.keys(ICONS) as IconKey[];

/** Interface glyphs, named as the design uses them. */
export const UI = {
  today: CheckCircleIcon,
  month: SquaresFourIcon,
  stats: ChartLineUpIcon,
  settings: GearIcon,
  plus: PlusIcon,
  check: CheckIcon,
  share: ShareNetworkIcon,
  back: CaretLeftIcon,
  forward: CaretRightIcon,
  globe: GlobeIcon,
  theme: MoonIcon,
  bell: BellIcon,
  download: DownloadSimpleIcon,
  trash: TrashIcon,
  tap: HandTapIcon,
  info: InfoIcon,
  skip: ArrowBendUpRightIcon,
  repeat: RepeatIcon,
  calendar: CalendarDotsIcon,
  shuffle: ShuffleIcon,
  cycle: ArrowsClockwiseIcon,
  close: XIcon,
  chat: ChatCircleIcon,
  privacy: ShieldCheckIcon,
  /** Settings → Appearance → Colors: the brush the editor's first icon already ships. */
  paint: PaintBrushIcon,
  // "Mood and sleep" (TR-95): its row in Settings and in Month, and the five faces, from the lowest mood to the highest.
  mood: SmileyIcon,
  mood1: SmileyXEyesIcon,
  mood2: SmileySadIcon,
  mood3: SmileyMehIcon,
  mood4: SmileyIcon,
  mood5: SmileyWinkIcon,
  // Routines (TR-94), which the canvas does not draw: steps in order, for their row in Settings, and the start of a run.
  routine: ListNumbersIcon,
  play: PlayIcon,
  timer: TimerIcon,
  /** Pauses (TR-167): their row in Settings and the card on Today. */
  pause: PauseIcon,
  /** Siri and Shortcuts (TR-172): their row in Settings on iOS. */
  microphone: MicrophoneIcon,
} as const satisfies Record<string, Icon>;

export type UIIconKey = keyof typeof UI;

export function ActivityIcon({ name, color, size = 22, weight = 'regular' }: { name: string; color: ColorValue; size?: number; weight?: IconWeight }) {
  const Glyph = ICONS[(name in ICONS ? name : 'star') as IconKey];
  return <Glyph color={color as string} size={size} weight={weight} />;
}

export function UIIcon({ name, color, size = 18, weight = 'regular' }: { name: UIIconKey; color: ColorValue; size?: number; weight?: IconWeight }) {
  const Glyph = UI[name];
  return <Glyph color={color as string} size={size} weight={weight} />;
}
