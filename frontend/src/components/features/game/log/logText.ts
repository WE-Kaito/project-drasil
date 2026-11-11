/**
 * Words of a structured log entry (divergence #67): moved to shared (`shared/src/log/logText.ts`,
 * ADR-084) so the report transcript writes the same lines; re-exported for the log view.
 */
export {
  MARKER_ZONE_LABEL,
  fromLabel,
  modifierChanges,
  modifierValues,
  plainText,
  toLabel,
} from '@drasil/shared';
