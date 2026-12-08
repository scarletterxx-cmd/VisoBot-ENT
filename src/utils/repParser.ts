export interface ParsedRepTrigger {
  explicit: boolean;
  reason?: string;
}

const EXPLICIT_REP_RE = /(?:^|[\s.,!?'"():;])(?:\+rep|rep\+|\+1)(?=$|[\s.,!?'"():;])/i;
const THANKS_PHRASES = [
  'teşekkür ederim',
  'tesekkur ederim',
  'teşekkürler',
  'tesekkurler',
  'teşekkür',
  'tesekkur',
  'sağ olun',
  'sağolun',
  'sağ ol',
  'sag ol',
  'sağol',
  'sagol',
  'eyvallah',
  'eyw',
  'thank you',
  'thanks',
  'ty',
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const THANKS_RE = new RegExp(
  `(?:^|[\\s.,!?'"():;])(?:${THANKS_PHRASES.map(escapeRegex).join('|')})(?=$|[\\s.,!?'"():;])`,
  'i',
);

/**
 * Detects whether a reply message expresses rep/gratitude (`+1`, `+rep`, `rep+`, or thanks) and extracts an optional reason.
 */
export function parseRepReply(content: string): ParsedRepTrigger | null {
  const trimmed = content.trim();
  if (!trimmed) return null;

  const normalized = trimmed.toLocaleLowerCase('tr-TR');

  const explicitMatch = EXPLICIT_REP_RE.exec(normalized);
  if (explicitMatch) {
    const afterToken = trimmed.slice(explicitMatch.index + explicitMatch[0].length).trim();
    const cleanedReason = afterToken.replace(/^[-–—:,\s]+/, '').trim();
    return {
      explicit: true,
      ...(cleanedReason.length > 0 ? { reason: cleanedReason } : {}),
    };
  }

  if (THANKS_RE.test(normalized)) {
    return {
      explicit: false,
      reason: 'Sohbette teşekkür edildi',
    };
  }

  return null;
}
