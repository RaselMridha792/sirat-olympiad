import { type RGB, rgb } from 'pdf-lib';

/** A #rrggbb colour as pdf-lib's RGB. */
export function hex(value: string): RGB {
  const n = Number.parseInt(value.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

/**
 * The PDFs' colours: the values of packages/ui/src/styles/tokens.css (primary = green-600/700/50, gold-500 the
 * client's secondary, ink, ink-muted, line, warning-soft/-strong, danger-strong). A token change is copied here.
 */
export const PDF_COLORS = {
  ink: hex('#0f172a'),
  muted: hex('#475569'),
  line: hex('#e2e8f0'),
  primary: hex('#007a48'),
  primaryStrong: hex('#00623b'),
  primarySoft: hex('#eaf6f0'),
  gold: hex('#ec9d19'),
  warningSoft: hex('#fef3c7'),
  warningStrong: hex('#92400e'),
  dangerStrong: hex('#b91c1c'),
} as const;
