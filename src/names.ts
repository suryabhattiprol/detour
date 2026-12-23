// Bridge records write names and limits in capitals with their own codes. These make them readable.
import { postedTons, type Bridge } from './engine.ts';

export function title(text: string): string {
  return text.toLowerCase().replace(/(^|[\s\-/(])([a-z])/g, (_, gap, c) => gap + c.toUpperCase())
    .replace(/\b(cth|sth|ush|fm|cr|ih|us|sr|sh|rm|nb|sb|eb|wb)\b/gi, (s) => s.toUpperCase());
}

export function bridgeName(b: Bridge): string {
  return title(b.on.replace(/\s*\(DEAD END\)/i, '').trim()) || `Bridge ${b.id}`;
}

export function bridgeLimit(b: Bridge): string {
  if (b.posting === null) return 'Limit for emergency vehicles';
  if (b.posting.includes('CLOSED')) return 'Closed';
  const tons = postedTons(b.posting);
  if (tons === null) return b.posting;
  return b.estimated ? `About ${tons} ton limit` : `${tons} ton limit`;
}

/** The short label on a bridge marker. */
export function bridgeBadge(b: Bridge): string {
  if (b.posting?.includes('CLOSED')) return '×';
  const tons = b.posting === null ? null : postedTons(b.posting);
  return tons === null ? '!' : `${tons}t`;
}
