import type { DepartmentId, PullPriority, PullStatus } from './types';

export interface DepartmentMeta {
  id: DepartmentId;
  name: string;
  shortName: string;
  accentHex: string;
  badgeBg: string;
  badgeText: string;
  borderClass: string;
  ringClass: string;
  headerGradient: string;
  barBg: string;
  dotBg: string;
  defaultKeywords: string[];
}

export const DEPARTMENTS: DepartmentMeta[] = [
  {
    id: 'audio',
    name: 'Audio',
    shortName: 'AUDIO',
    accentHex: '#38BDF8',
    badgeBg: 'bg-sky-500/20 border-sky-400/40',
    badgeText: 'text-sky-300',
    borderClass: 'border-sky-500/50',
    ringClass: 'ring-sky-400/50',
    headerGradient: 'from-sky-500/25 via-sky-950/60 to-slate-950',
    barBg: 'bg-sky-400',
    dotBg: 'bg-sky-400',
    defaultKeywords: ['audio', 'sound', 'pa', 'speaker', 'console', 'mic', 'rf', 'wireless', 'monitor', 'sub'],
  },
  {
    id: 'lighting',
    name: 'Lighting',
    shortName: 'LIGHTING',
    accentHex: '#F59E0B',
    badgeBg: 'bg-amber-500/20 border-amber-400/40',
    badgeText: 'text-amber-300',
    borderClass: 'border-amber-500/50',
    ringClass: 'ring-amber-400/50',
    headerGradient: 'from-amber-500/25 via-amber-950/60 to-slate-950',
    barBg: 'bg-amber-400',
    dotBg: 'bg-amber-400',
    defaultKeywords: ['light', 'lighting', 'fixture', 'moving', 'wash', 'spot', 'beam', 'ma3', 'haze', 'strobe', 'uplight', 'chauvet', 'adj', 'ellipsoidal'],
  },
  {
    id: 'video',
    name: 'Video',
    shortName: 'VIDEO',
    accentHex: '#A855F7',
    badgeBg: 'bg-purple-500/20 border-purple-400/40',
    badgeText: 'text-purple-300',
    borderClass: 'border-purple-500/50',
    ringClass: 'ring-purple-400/50',
    headerGradient: 'from-purple-500/25 via-purple-950/60 to-slate-950',
    barBg: 'bg-purple-400',
    dotBg: 'bg-purple-400',
    defaultKeywords: ['video', 'led', 'wall', 'projector', 'screen', 'camera', 'switcher', 'sdi', 'novastar', 'tv', 'display'],
  },
  {
    id: 'staging-rigging',
    name: 'Staging / Rigging',
    shortName: 'STAGING / RIGGING',
    accentHex: '#F97316',
    badgeBg: 'bg-orange-500/20 border-orange-400/40',
    badgeText: 'text-orange-300',
    borderClass: 'border-orange-500/50',
    ringClass: 'ring-orange-400/50',
    headerGradient: 'from-orange-500/25 via-orange-950/60 to-slate-950',
    barBg: 'bg-orange-400',
    dotBg: 'bg-orange-400',
    defaultKeywords: ['stage', 'staging', 'rigging', 'truss', 'motor', 'hoist', 'chain', 'deck', 'riser', 'pipe', 'drape', 'shackle', 'span'],
  },
  {
    id: 'power-cable',
    name: 'Power / Cable',
    shortName: 'POWER / CABLE',
    accentHex: '#10B981',
    badgeBg: 'bg-emerald-500/20 border-emerald-400/40',
    badgeText: 'text-emerald-300',
    borderClass: 'border-emerald-500/50',
    ringClass: 'ring-emerald-400/50',
    headerGradient: 'from-emerald-500/25 via-emerald-950/60 to-slate-950',
    barBg: 'bg-emerald-400',
    dotBg: 'bg-emerald-400',
    defaultKeywords: ['power', 'cable', 'distro', 'feeder', 'camlock', 'socapex', 'soca', 'edison', 'dmx', '5 pin', '3 pin', 'true1', 'jumper', 'xlr', 'cat6', 'fiber', 'quad', 'ramp'],
  },
  {
    id: 'backline',
    name: 'Backline',
    shortName: 'BACKLINE',
    accentHex: '#EC4899',
    badgeBg: 'bg-pink-500/20 border-pink-400/40',
    badgeText: 'text-pink-300',
    borderClass: 'border-pink-500/50',
    ringClass: 'ring-pink-400/50',
    headerGradient: 'from-pink-500/25 via-pink-950/60 to-slate-950',
    barBg: 'bg-pink-400',
    dotBg: 'bg-pink-400',
    defaultKeywords: [
      'backline',
      'drum',
      'snare',
      'cymbal',
      'hi-hat',
      'throne',
      'ludwig',
      'zildjian',
      'sabian',
      'ampeg',
      'fender',
      'marshall',
      'vox',
      'mesa',
      'svt',
      'guitar',
      'bass',
      'keyboard',
      'nord',
      'piano',
      'synth',
      'hammond',
      'roland',
      'korg',
      'conga',
      'percussion',
      'cdj',
      'pioneer',
      'turntable',
      'dj',
    ],
  },
  {
    id: 'trucking',
    name: 'Trucking',
    shortName: 'TRUCKING',
    accentHex: '#F43F5E',
    badgeBg: 'bg-rose-500/20 border-rose-400/40',
    badgeText: 'text-rose-300',
    borderClass: 'border-rose-500/50',
    ringClass: 'ring-rose-400/50',
    headerGradient: 'from-rose-500/25 via-rose-950/60 to-slate-950',
    barBg: 'bg-rose-400',
    dotBg: 'bg-rose-400',
    defaultKeywords: ['truck', 'trucking', 'transport', 'freight', 'dock', 'strap', 'load', 'van', 'sprinter', 'box truck', 'semi', 'ramp'],
  },
];

export const DEPARTMENT_MAP: Record<DepartmentId, DepartmentMeta> = Object.fromEntries(
  DEPARTMENTS.map((d) => [d.id, d])
) as Record<DepartmentId, DepartmentMeta>;

export interface StatusMeta {
  id: PullStatus;
  label: string;
  shortLabel: string;
  pillClass: string;
  dotClass: string;
}

export const STATUSES: StatusMeta[] = [
  {
    id: 'to_pull',
    label: 'To Pull',
    shortLabel: 'TO PULL',
    pillClass: 'bg-slate-700/80 text-slate-200 border-slate-500/50',
    dotClass: 'bg-slate-400',
  },
  {
    id: 'pulling',
    label: 'Pulling',
    shortLabel: 'PULLING',
    pillClass: 'bg-sky-500/25 text-sky-200 border-sky-400/50',
    dotClass: 'bg-sky-400',
  },
  {
    id: 'prepped',
    label: 'QC / Prepped',
    shortLabel: 'PREPPED',
    pillClass: 'bg-emerald-500/25 text-emerald-200 border-emerald-400/50',
    dotClass: 'bg-emerald-400',
  },
  {
    id: 'loaded',
    label: 'Loaded',
    shortLabel: 'LOADED',
    pillClass: 'bg-violet-500/25 text-violet-200 border-violet-400/50',
    dotClass: 'bg-violet-400',
  },
];

export const STATUS_MAP: Record<PullStatus, StatusMeta> = Object.fromEntries(
  STATUSES.map((s) => [s.id, s])
) as Record<PullStatus, StatusMeta>;

export const PRIORITY_MAP: Record<
  PullPriority,
  { label: string; className: string }
> = {
  normal: { label: 'Normal', className: 'bg-slate-800 text-slate-300 border-slate-700' },
  high: { label: 'High Priority', className: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
  urgent: { label: 'URGENT', className: 'bg-rose-500/25 text-rose-200 border-rose-500/60' },
};
