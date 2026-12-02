import type { DepartmentId } from '../shared/types.ts';
import { classifyItemDepartment } from './classifier.ts';

export interface ParsedKeepItem {
  name: string;
  quantity: number;
  pulled: boolean;
  department: DepartmentId;
  notes?: string;
}

export interface ParsedKeepNote {
  suggestedJobName?: string;
  suggestedJobNumber?: string;
  suggestedDockBay?: string;
  suggestedAssignedTo?: string;
  suggestedNotes?: string;
  items: ParsedKeepItem[];
}

function parseItemLine(
  raw: string,
  customKeywords?: Record<DepartmentId, string[]>
): ParsedKeepItem | null {
  let line = raw.trim();
  if (!line) return null;

  let pulled = false;

  // Checked markers
  if (/^(\[x\]|\[X\]|☑|✅|✓|✔)\s*/.test(line)) {
    pulled = true;
    line = line.replace(/^(\[x\]|\[X\]|☑|✅|✓|✔)\s*/, '').trim();
  } else if (/^(\[\s*\]|☐|⬜|-|\*|•|–|—)\s*/.test(line)) {
    line = line.replace(/^(\[\s*\]|☐|⬜|-|\*|•|–|—)\s*/, '').trim();
  }

  if (!line) return null;

  let quantity = 1;
  let name = line;
  let notes: string | undefined;

  // Split inline note after " // " or " -- "
  const noteSplit = name.split(/\s+(?:\/\/|--)\s+/);
  if (noteSplit.length > 1) {
    name = noteSplit[0].trim();
    notes = noteSplit.slice(1).join(' — ').trim();
  }

  // Leading quantity: "4x Item", "4 x Item", "2.00\tItem", "(4) Item", "4 - Item"
  const leadingQty = name.match(/^\(?(\d+(?:\.\d+)?)\)?\s*(?:x|X|×|-)?[\s\t]+(.+)$/);
  if (leadingQty) {
    const parsedQty = Math.round(Number.parseFloat(leadingQty[1]));
    // Avoid mistaking model numbers like "2026 Show" as qty 2026
    if (parsedQty > 0 && parsedQty <= 500) {
      quantity = parsedQty;
      name = leadingQty[2].replace(/\t+/g, ' ').trim();
    }
  } else {
    // Trailing quantity: "Item x4", "Item × 4", "Item (4)", "Item - 4"
    const trailingQty = name.match(/^(.+?)\s*(?:x|X|×)\s*(\d+)$/);
    const trailingParen = name.match(/^(.+?)\s*\((\d+)\)$/);
    if (trailingQty) {
      const parsedQty = Number.parseInt(trailingQty[2], 10);
      if (parsedQty > 0 && parsedQty <= 500) {
        name = trailingQty[1].trim();
        quantity = parsedQty;
      }
    } else if (trailingParen) {
      const parsedQty = Number.parseInt(trailingParen[2], 10);
      if (parsedQty > 0 && parsedQty <= 500) {
        name = trailingParen[1].trim();
        quantity = parsedQty;
      }
    }
  }

  if (!name) return null;

  return {
    name,
    quantity,
    pulled,
    department: classifyItemDepartment(name, 'staging-rigging', customKeywords),
    ...(notes ? { notes } : {}),
  };
}

export function parseKeepText(
  rawText: string,
  customKeywords?: Record<DepartmentId, string[]>,
  options?: { hasExplicitTitle?: boolean; explicitTitle?: string }
): ParsedKeepNote {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim());

  let suggestedJobName: string | undefined;
  let suggestedJobNumber: string | undefined;
  let suggestedDockBay: string | undefined;
  let suggestedAssignedTo: string | undefined;
  const noteParts: string[] = [];
  const items: ParsedKeepItem[] = [];
  const normalizedExplicitTitle = (options?.explicitTitle || '').trim().toLowerCase();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;

    // If Google Keep -> Google Docs duplicated the Doc title on line 1, skip it
    if (
      i === 0 &&
      normalizedExplicitTitle &&
      line.toLowerCase() === normalizedExplicitTitle
    ) {
      suggestedJobName = line;
      continue;
    }

    // Metadata key:value lines
    const metaMatch = line.match(
      /^(job\s*name|show|event|title|job\s*#|job\s*number|dock|bay|truck|lead|tech|assigned|puller|note|notes)\s*:\s*(.+)$/i
    );
    if (metaMatch) {
      const key = metaMatch[1].toLowerCase().replace(/\s+/g, '');
      const val = metaMatch[2].trim();
      if (key === 'jobname' || key === 'show' || key === 'event' || key === 'title') {
        suggestedJobName = val;
      } else if (key === 'job#' || key === 'jobnumber') {
        suggestedJobNumber = val;
      } else if (key === 'dock' || key === 'bay' || key === 'truck') {
        suggestedDockBay = val;
      } else if (key === 'lead' || key === 'tech' || key === 'assigned' || key === 'puller') {
        suggestedAssignedTo = val;
      } else if (key === 'note' || key === 'notes') {
        noteParts.push(val);
      }
      continue;
    }

    // If first non-empty line has no checkbox/bullet and no leading quantity,
    // and there are multiple lines following it, treat it as a candidate job name
    // (skip this heuristic when an explicit file/doc title is already provided)
    const looksLikeChecklist =
      /^(\[x\]|\[X\]|\[\s*\]|☑|✅|✓|✔|☐|⬜|-|\*|•|–|—|\(?\d+\)?\s*(?:x|X|×|-)?\s+)/.test(line);

    if (
      !options?.hasExplicitTitle &&
      i === 0 &&
      !suggestedJobName &&
      !looksLikeChecklist &&
      lines.filter(Boolean).length >= 3 &&
      !/\s*(?:x|X|×)\s*\d+$/.test(line)
    ) {
      suggestedJobName = line;
      continue;
    }

    const parsed = parseItemLine(line, customKeywords);
    if (parsed) {
      items.push(parsed);
    }
  }

  return {
    suggestedJobName,
    suggestedJobNumber,
    suggestedDockBay,
    suggestedAssignedTo,
    suggestedNotes: noteParts.length > 0 ? noteParts.join(' • ') : undefined,
    items,
  };
}
