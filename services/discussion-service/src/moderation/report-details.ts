import { ReportReason } from '../domain/moderation.constants';
import { isOneOf, valuesOf } from '../domain/enum.util';

/** Định dạng duy nhất của ContentReport.details: "[reason] mô tả của người báo cáo". */
const PATTERN = /^\[([a-z_]+)\]\s?([\s\S]*)$/;

export function formatReportDetails(reason: ReportReason, details = ''): string {
  return `[${reason}] ${details.trim()}`.trim();
}

export function parseReportDetails(value: string): { reason: ReportReason; details: string } {
  const match = PATTERN.exec(value);
  if (match && isOneOf(valuesOf(ReportReason), match[1])) return { reason: match[1], details: match[2] };
  return { reason: ReportReason.OTHER, details: value };
}

/** Điều kiện LIKE để lọc báo cáo theo lý do. */
export function reportReasonPrefix(reason: ReportReason): string {
  return `[${reason}]%`;
}
