import { DEPARTMENTS } from '../shared/departments.ts';
import type { DepartmentId } from '../shared/types.ts';
import { getStoredSettings } from './db.ts';

// Built-in fallback patterns used ONLY when none of the user's Settings -> Auto-Split Rules match.
const FALLBACK_PATTERNS: Array<{ dept: DepartmentId; regex: RegExp }> = [
  {
    dept: 'power-cable',
    regex:
      /\b(true1|true\s*1|powercon|jumper|5[\s-]*pin|3[\s-]*pin|dmx\s*cable|xlr|edison|camlock|cam[\s-]*lock|feeder|socapex|soca\b|distro|quad\s*box|l21|nl4|nl8|subsnake|snake|cat5|cat6|ethercon|fiber\s*cable|sdi\s*cable|hdmi\s*cable|cable\s*ramp|yellow\s*jacket|extension\s*cord|ac\s*cord|breakout|break[\s-]*in|tail|whip|stinger)\b/i,
  },
  {
    dept: 'staging-rigging',
    regex:
      /\b(stage\s*deck|stage\s*leg|skirting|skirt|pipe\s*(and|&|with)\s*(drape|base|floor)|floor\s*base|base\s*plate|upright|crossbar|drape|velour|truss|chain\s*hoist|motor|lodestar|rigging|riser|stage\s*stair|handrail|shackle|spanset|span\s*set|bridle|beam\s*clamp|cheeseborough|gacflex|deck\b)\b/i,
  },
  {
    dept: 'lighting',
    regex:
      /\b(mac\s*ultra|astera|titan\s*tube|chauvet|reve\b|robe\b|martin\b|adj\b|source\s*four|leko|ellipsoidal|moving\s*head|wash\b|beam\b|spot\b|uplight|pinspot|strobe|blinder|haze|hazer|mdg\b|grandma|ma3|ma2|hog\b|chamsys|gobo|crmx|par\b|fixture|lighting|\b(19|26|36|50)\s*deg)\b/i,
  },
  {
    dept: 'video',
    regex:
      /\b(led\s*wall|led\s*panel|led\s*tile|roe\b|novastar|brompton|projector|fast[\s-]*fold|projection\s*screen|barco|e2\b|s3\b|atem|switcher|camera|fx6|ptz|tripod|confidence\s*monitor|decimator|video\s*wall|tv\s*cart|rolling\s*cart|75"|65"|55"|85"|(projector|camera|zoom)\s*lens|short\s*throw|standard\s*throw)\b/i,
  },
  {
    dept: 'backline',
    regex:
      /\b(backline|drum\s*kit|drums?\b|snare|kick\s*drum|tom\b|cymbal|hi[\s-]*hat|dw\s*collector|ludwig|pearl\s*drum|zildjian|sabian|drum\s*throne|ampeg|svt|fender\s*(twin|deluxe|hot\s*rod|bass)|marshall|vox\s*ac|mesa\s*boogie|guitar\s*(amp|cab|stand)|bass\s*(amp|cab)|keyboard\s*(amp|stand)|nord\s*(stage|electro|piano)|motif|montage|hammond|leslie|roland\s*(rd|jc|fp)|korg\s*(kronos|nautilus)|digital\s*piano|synth|conga|bongo|timbale|percussion|music\s*stand|cdj[\s-]*\d+|djm[\s-]*\d+|pioneer\s*dj|technics|turntable|dj\s*booth)\b/i,
  },
  {
    dept: 'audio',
    regex:
      /\b(l[\s-]*acoustics|qsc\b|k12|k10|ks118|kara|ks28|sb18|la[\s-]*rak|yamaha|rivage|cl5|ql5|midas|m32|x32|allen\s*(&|and)\s*heath|sq[\s-]*5|sq[\s-]*6|shure|axient|ulxd|qlxd|sennheiser|dpa\b|ksm9|sm58|sm57|beta\s*58|handheld|earset|lavalier|lav\b|podium\s*mic|microphone|mic\b|speaker|subwoofer|subs\b|monitor\s*wedge|amp\s*rack|radial|di\s*box|mixer|console|rf\b|wireless|audio|pa\b)\b/i,
  },
  {
    dept: 'trucking',
    regex:
      /\b(box\s*truck|semi|sprinter|cargo\s*van|van\s*#|truck\s*#|ratchet\s*strap|e[\s-]*track|load\s*bar|moving\s*blanket|dock\s*plate|pallet\s*jack|forklift|bol\b|packing\s*slip|pre[\s-]*trip|freight)\b/i,
  },
];

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function keywordMatches(haystack: string, keyword: string): boolean {
  const kw = keyword.trim();
  if (!kw) return false;

  // All-digit model codes (e.g., "4099", "3000"): allow letter-to-digit boundaries ("DPA4099", "4099-DC")
  if (/^\d+$/.test(kw)) {
    const re = new RegExp(`(^|[^0-9])${escapeRegex(kw)}($|[^0-9])`, 'i');
    return re.test(haystack);
  }

  // Short alpha-only keywords (<= 3 chars like "pa", "rf", "tv", "mic", "dpa", "xlr", "dmx"):
  // require non-letter boundaries so "dpa" matches "DPA4099" & "DPA 4099",
  // while "pa" still won't false-match inside "panel" or "spanset".
  if (kw.length <= 3 && /^[a-z]+$/i.test(kw)) {
    const re = new RegExp(`(^|[^a-z])${escapeRegex(kw)}($|[^a-z])`, 'i');
    return re.test(haystack);
  }

  return haystack.toLowerCase().includes(kw.toLowerCase());
}

// Specific cable/connector terms that unambiguously belong to Power / Cable
// even when paired with words like "mic", "light", or "video" (e.g., "XLR Mic package", "SDI Video cable").
const CABLE_PRIORITY_TERMS = new Set([
  'xlr',
  'dmx',
  'sdi',
  'true1',
  'powercon',
  'edison',
  'camlock',
  'socapex',
  'soca',
  'feeder',
  'distro',
  'cable',
  'jumper',
  'snake',
  'subsnake',
  'cat6',
  'cat5',
  'fiber',
  'ethercon',
  'nl4',
  'nl8',
  'quad',
]);

export function classifyItemDepartment(
  itemName: string,
  fallback: DepartmentId = 'staging-rigging',
  customKeywords?: Record<DepartmentId, string[]>
): DepartmentId {
  const clean = itemName.replace(/\t+/g, ' ').trim();
  if (!clean) return fallback;

  // 1. User's Settings -> Auto-Split Rules ALWAYS take priority!
  // Score each department by matched keywords (more matches & longer specific words win).
  const keywords = customKeywords || getStoredSettings().rentman.departmentKeywords;
  let bestDept: DepartmentId | null = null;
  let bestScore = 0;

  // Built-in protection: DMX cables (e.g. "25' 5 pin DMX", "50' DMX cable") belong to Power / Cable
  // even if an older saved Lighting rule still lists "dmx" (unless it's a wireless DMX transmitter/console/node).
  const isDmxCable =
    /\bdmx\b/i.test(clean) &&
    !/\b(wireless\s*dmx|crmx|transmitter|receiver|console|controller|node|gateway|splitter|opto)\b/i.test(
      clean
    );

  for (const dept of DEPARTMENTS) {
    const words = keywords[dept.id] || dept.defaultKeywords;
    let score = 0;
    for (const kw of words) {
      const kwLower = kw.trim().toLowerCase();
      if (isDmxCable && dept.id === 'lighting' && kwLower === 'dmx') {
        continue;
      }
      if (keywordMatches(clean, kw)) {
        let weight = kw.trim().length + 3;
        if (dept.id === 'power-cable' && CABLE_PRIORITY_TERMS.has(kwLower)) {
          weight += 6;
        }
        score += weight;
      }
    }
    if (isDmxCable && dept.id === 'power-cable') {
      score += 12;
    }
    if (score > bestScore) {
      bestScore = score;
      bestDept = dept.id;
    }
  }

  if (bestDept) {
    return bestDept;
  }

  // 2. Fallback built-in AV production patterns if no Settings keyword matched
  for (const rule of FALLBACK_PATTERNS) {
    if (rule.regex.test(clean)) {
      return rule.dept;
    }
  }

  return fallback;
}
