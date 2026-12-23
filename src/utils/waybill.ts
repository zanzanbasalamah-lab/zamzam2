import * as XLSX from 'xlsx';
import type {
  HistoryBatch,
  OutletConfig,
  TrackingResult,
  TrackingState,
} from '../types/tracking';

export const MAX_WAYBILLS_PER_BATCH = 500;
export const CLIENT_CHUNK_SIZE = 5;
export const JTCARGO_OFFICIAL_URL = 'https://www.jtcargo.id/networkQuery?type=0';

export interface ParsedWaybillEntry {
  waybillNo: string;
  note: string;
}

export interface ParsedWaybills {
  unique: string[];
  entries: ParsedWaybillEntry[];
  notesByWaybill: Record<string, string>;
  hasNotes: boolean;
  duplicatesRemoved: number;
  truncatedCount: number;
}

const WAYBILL_TOKEN_REGEX = /^[A-Za-z0-9][A-Za-z0-9\-_]{3,63}$/;

export function parseWaybillInput(raw: string): ParsedWaybills {
  const lines = raw.split(/\r?\n/);
  const seen = new Set<string>();
  const allEntries: ParsedWaybillEntry[] = [];
  const notesByWaybill: Record<string, string> = {};
  let duplicatesRemoved = 0;
  let hasNotes = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Detect 2-column Excel paste (tab) or explicit pipe separator
    if (line.includes('\t') || line.includes('|')) {
      const parts = line.split(/\t|\|/).map((p) => p.trim());
      const code = (parts[0] || '').toUpperCase();
      const note = parts.slice(1).join(' ').trim().slice(0, 500);
      if (!code) continue;
      if (seen.has(code)) {
        duplicatesRemoved += 1;
        if (note && !notesByWaybill[code]) {
          notesByWaybill[code] = note;
          hasNotes = true;
        }
      } else {
        seen.add(code);
        allEntries.push({ waybillNo: code, note });
        if (note) {
          notesByWaybill[code] = note;
          hasNotes = true;
        }
      }
      continue;
    }

    // Semicolon-separated line: if 2 parts and 2nd part isn't a pure waybill code, treat as resi;catatan
    if (line.includes(';')) {
      const parts = line.split(';').map((p) => p.trim()).filter(Boolean);
      if (parts.length === 2 && !WAYBILL_TOKEN_REGEX.test(parts[1])) {
        const code = parts[0].toUpperCase();
        const note = parts[1].slice(0, 500);
        if (seen.has(code)) {
          duplicatesRemoved += 1;
        } else {
          seen.add(code);
          allEntries.push({ waybillNo: code, note });
          if (note) {
            notesByWaybill[code] = note;
            hasNotes = true;
          }
        }
        continue;
      }
    }

    // Otherwise split by comma, semicolon, or whitespace
    const tokens = line
      .split(/[,;\s]+/)
      .map((item) => item.trim().toUpperCase())
      .filter((item) => item.length > 0);

    for (const token of tokens) {
      if (seen.has(token)) {
        duplicatesRemoved += 1;
      } else {
        seen.add(token);
        allEntries.push({ waybillNo: token, note: '' });
      }
    }
  }

  const truncatedCount = Math.max(0, allEntries.length - MAX_WAYBILLS_PER_BATCH);
  const sliced = allEntries.slice(0, MAX_WAYBILLS_PER_BATCH);
  return {
    unique: sliced.map((e) => e.waybillNo),
    entries: sliced,
    notesByWaybill,
    hasNotes,
    duplicatesRemoved,
    truncatedCount,
  };
}

export function getStateToneClass(state: TrackingState): string {
  switch (state) {
    case 'delivered':
      return 'text-emerald-700';
    case 'in_transit':
      return 'text-sky-700';
    case 'verification_required':
      return 'text-amber-700';
    case 'returned':
    case 'void':
    case 'error':
      return 'text-red-700';
    case 'not_found':
      return 'text-slate-600';
    case 'loading':
    case 'pending':
    default:
      return 'text-slate-500';
  }
}

export function getStateSortWeight(state: TrackingState): number {
  switch (state) {
    case 'verification_required':
      return 1;
    case 'error':
      return 2;
    case 'returned':
    case 'void':
      return 3;
    case 'in_transit':
      return 4;
    case 'not_found':
      return 5;
    case 'delivered':
      return 6;
    case 'loading':
      return 7;
    case 'pending':
    default:
      return 8;
  }
}

function parseDateFlexible(value: string): Date | null {
  if (!value) return null;
  const normalized = value.includes('T') ? value : value.replace(' ', 'T');
  const parsed = new Date(normalized);
  if (!Number.isNaN(parsed.getTime())) return parsed;
  return null;
}

export function formatTimestamp(value: string): string {
  if (!value) return '—';
  const parsed = parseDateFlexible(value);
  if (!parsed) return value;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(parsed);
}

export function formatDateOnly(isoDate: string): string {
  if (!isoDate) return '—';
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

export function formatWeight(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return '—';
  return `${value.toLocaleString('id-ID', { maximumFractionDigits: 2 })} kg`;
}

export function formatVolume(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return '—';
  return `${value.toLocaleString('id-ID', { maximumFractionDigits: 3 })} m³`;
}

const OUTLET_CODE_STRICT_REGEX = /^[A-Z]{2,5}\d{2,5}[A-Z0-9]*$/i;
const OUTLET_CODE_BRACKET_REGEX = /[【\[]\s*([A-Z]{2,5}\d{2,5}[A-Z0-9]*)\s*[】\]]/i;
const OUTLET_CODE_INLINE_REGEX = /\b([A-Z]{2,5}\d{2,5}[A-Z0-9]*)\b/i;
const PICKUP_EVENT_REGEX =
  /sudah di\s?ambil|mengambil paket|pickup|pick\s?up|collect|揽收|diterima.*outlet/i;
const OUTLET_PHONE_REGEX =
  /(?:telepon\s*outlet|nomor\s*telepon\s*outlet|telp\.?\s*outlet|outlet|hubungi|wa|hp|telp\.?)\s*[:\-]?\s*(\+?62[\d\s\-]{7,15}|08[\d\s\-]{7,14}|0[2-9][\d\s\-]{6,12})/i;
const COURIER_PHONE_REGEX = /\((\+?\d{8,15})\)/;

function extractOutletCodeFromText(value: string | undefined | null): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (OUTLET_CODE_STRICT_REGEX.test(trimmed)) return trimmed.toUpperCase();
  const bracketMatch = trimmed.match(OUTLET_CODE_BRACKET_REGEX);
  if (bracketMatch?.[1]) return bracketMatch[1].toUpperCase();
  const inlineMatch = trimmed.match(OUTLET_CODE_INLINE_REGEX);
  if (inlineMatch?.[1]) return inlineMatch[1].toUpperCase();
  return '';
}

export function extractPickupOutlet(item: TrackingResult): string {
  if (item.pickupOutlet && OUTLET_CODE_STRICT_REGEX.test(item.pickupOutlet.trim())) {
    return item.pickupOutlet.trim().toUpperCase();
  }
  const pickNet = item.info?.pickNetworkName || '';
  const fromPickNet = extractOutletCodeFromText(pickNet);
  if (fromPickNet) return fromPickNet;

  if (item.events.length > 0) {
    const oldestFirst = [...item.events].reverse();

    for (const ev of oldestFirst) {
      const combined = `${ev.status} ${ev.description}`;
      if (PICKUP_EVENT_REGEX.test(combined)) {
        const fromScan = extractOutletCodeFromText(ev.scanNetworkName);
        if (fromScan) return fromScan;
        const fromDesc = extractOutletCodeFromText(ev.description);
        if (fromDesc) return fromDesc;
        if (ev.scanNetworkName.trim()) return ev.scanNetworkName.trim().toUpperCase();
      }
    }

    for (const ev of oldestFirst) {
      const fromScan = extractOutletCodeFromText(ev.scanNetworkName);
      if (fromScan) return fromScan;
      const fromDesc = extractOutletCodeFromText(ev.description);
      if (fromDesc) return fromDesc;
    }
  }

  return pickNet.trim().toUpperCase() || item.pickupOutlet?.trim().toUpperCase() || '';
}

export function extractPickupCity(item: TrackingResult): string {
  if (item.events.length > 0) {
    const oldestFirst = [...item.events].reverse();
    for (const ev of oldestFirst) {
      const combined = `${ev.status} ${ev.description}`;
      if (PICKUP_EVENT_REGEX.test(combined)) {
        const cityMatch = ev.description.match(/[【\[]\s*([^【\[\]】]+?)\s*[】\]]/);
        const candidate = cityMatch?.[1]?.trim() || '';
        if (candidate && !OUTLET_CODE_STRICT_REGEX.test(candidate)) {
          return candidate;
        }
      }
    }
  }
  return item.originCity || '';
}

export function extractOutletPhone(item: TrackingResult): string {
  if (item.outletPhone && /\d{8,}/.test(item.outletPhone)) {
    return item.outletPhone.trim();
  }
  if (item.events.length > 0) {
    const oldestFirst = [...item.events].reverse();
    // Prefer pickup event outlet phone first
    for (const ev of oldestFirst) {
      const combined = `${ev.status} ${ev.description}`;
      if (PICKUP_EVENT_REGEX.test(combined)) {
        const match = ev.description.match(OUTLET_PHONE_REGEX);
        if (match?.[1]) return match[1].replace(/[\s\-]/g, '');
      }
    }
    // Fallback to any event mentioning outlet phone
    for (const ev of oldestFirst) {
      const match = ev.description.match(OUTLET_PHONE_REGEX);
      if (match?.[1]) return match[1].replace(/[\s\-]/g, '');
    }
  }
  return '';
}

export function extractPickupCourierPhone(item: TrackingResult): string {
  if (item.events.length === 0) return '';
  const oldestFirst = [...item.events].reverse();
  for (const ev of oldestFirst) {
    const combined = `${ev.status} ${ev.description}`;
    if (PICKUP_EVENT_REGEX.test(combined)) {
      const match = ev.description.match(COURIER_PHONE_REGEX);
      if (match?.[1]) return match[1];
    }
  }
  return '';
}

export function normalizePhoneForWhatsApp(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 16) return '';
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function extractPickupDate(item: TrackingResult): string {
  if (item.pickupDate && /^\d{4}-\d{2}-\d{2}$/.test(item.pickupDate)) {
    return item.pickupDate;
  }

  const toDateStr = (value: string): string => {
    const parsed = parseDateFlexible(value);
    if (!parsed) return '';
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  if (item.info?.collectTime) {
    const fromCollect = toDateStr(item.info.collectTime);
    if (fromCollect) return fromCollect;
  }

  if (item.events.length > 0) {
    const oldestFirst = [...item.events].reverse();
    for (const ev of oldestFirst) {
      const combined = `${ev.status} ${ev.description}`;
      if (PICKUP_EVENT_REGEX.test(combined) && ev.scanTime) {
        const dt = toDateStr(ev.scanTime);
        if (dt) return dt;
      }
    }
    const earliest = oldestFirst.find((ev) => ev.scanTime);
    if (earliest) {
      const dt = toDateStr(earliest.scanTime);
      if (dt) return dt;
    }
  }

  return '';
}

export function getDaysSinceLastScan(item: TrackingResult): number | null {
  if (!item.latestTime) return null;
  const parsed = parseDateFlexible(item.latestTime);
  if (!parsed) return null;
  const diffMs = Date.now() - parsed.getTime();
  if (diffMs < 0) return 0;
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

export function isShipmentStuck(item: TrackingResult, thresholdDays: number): boolean {
  if (item.state !== 'in_transit') return false;
  const days = getDaysSinceLastScan(item);
  if (days === null) return false;
  return days >= thresholdDays;
}

export function buildFollowUpMessage(
  item: TrackingResult,
  outletLabel: string,
  daysStuck: number | null
): string {
  const lastTime = item.latestTime ? formatTimestamp(item.latestTime) : '-';
  const lastDesc = item.latestStatus || item.latestDescription || '-';
  const stuckInfo = daysStuck !== null && daysStuck > 0 ? ` (belum bergerak ${daysStuck} hari)` : '';
  const route =
    item.originCity || item.destinationCity
      ? `\nRute: ${item.originCity || '-'} → ${item.destinationCity || '-'}`
      : '';
  const noteLine = item.note ? `\nCatatan: ${item.note}` : '';
  return `Halo admin ${outletLabel || 'J&T Cargo'}, mohon bantu cek status paket berikut:\nNo. Resi: ${item.waybillNo}${route}${noteLine}\nUpdate terakhir: ${lastTime} — ${lastDesc}${stuckInfo}.\nMohon dibantu follow up ya. Terima kasih.`;
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const normalized = normalizePhoneForWhatsApp(phone);
  if (!normalized) return '';
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export const DEFAULT_OUTLET_CONFIGS: Record<string, OutletConfig> = {
  SUB060A: { code: 'SUB060A', alias: 'J&T Cargo Perak Timur', phone: '', notes: '' },
  SUB038A: { code: 'SUB038A', alias: 'J&T Cargo Kedung Doro', phone: '', notes: '' },
  SUB025A: { code: 'SUB025A', alias: 'J&T Cargo Nyamplungan', phone: '', notes: '' },
  SUB027A: { code: 'SUB027A', alias: 'J&T Cargo Krembangan', phone: '', notes: '' },
  SUB078B: { code: 'SUB078B', alias: 'J&T Cargo Petemon Barat', phone: '', notes: '' },
  SUB093B: { code: 'SUB093B', alias: 'J&T Cargo Tandes Lor', phone: '', notes: '' },
};

export function mergeWithDefaultOutlets(
  saved: Record<string, OutletConfig>
): Record<string, OutletConfig> {
  const merged: Record<string, OutletConfig> = {};

  for (const [code, def] of Object.entries(DEFAULT_OUTLET_CONFIGS)) {
    merged[code] = { ...def };
  }

  for (const [rawCode, cfg] of Object.entries(saved)) {
    if (!cfg || typeof cfg !== 'object') continue;
    const code = (cfg.code || rawCode).toUpperCase();
    const def = DEFAULT_OUTLET_CONFIGS[code];
    merged[code] = {
      code,
      alias: cfg.alias?.trim() ? cfg.alias.trim() : def?.alias || '',
      phone: cfg.phone || def?.phone || '',
      notes: cfg.notes || def?.notes || '',
    };
  }

  return merged;
}

export function getOutletDisplayName(
  code: string,
  outletConfigs: Record<string, OutletConfig>
): string {
  if (!code || code === '__unknown__') return 'Tanpa Info Gerai';
  const upper = code.toUpperCase();
  const cfg = outletConfigs[upper] || DEFAULT_OUTLET_CONFIGS[upper];
  if (cfg?.alias?.trim()) {
    return `${code} — ${cfg.alias.trim()}`;
  }
  return code;
}

export function summarizeResults(results: TrackingResult[], stuckDaysThreshold = 3) {
  let deliveredCount = 0;
  let inTransitCount = 0;
  let stuckCount = 0;
  let verificationCount = 0;
  let notFoundCount = 0;
  let issueCount = 0;
  let returnedCount = 0;
  let returnPickedUpCount = 0;
  let returnPendingCount = 0;

  for (const item of results) {
    if (item.state === 'delivered') deliveredCount += 1;
    else if (item.state === 'in_transit') {
      inTransitCount += 1;
      if (isShipmentStuck(item, stuckDaysThreshold)) stuckCount += 1;
    } else if (item.state === 'verification_required') verificationCount += 1;
    else if (item.state === 'not_found') notFoundCount += 1;
    else if (item.state === 'returned' || item.state === 'void' || item.state === 'error') {
      issueCount += 1;
      if (item.state === 'returned') {
        returnedCount += 1;
        if (item.returnPickedUp) returnPickedUpCount += 1;
        else returnPendingCount += 1;
      }
    }
  }

  return {
    totalCount: results.length,
    deliveredCount,
    inTransitCount,
    stuckCount,
    verificationCount,
    notFoundCount,
    issueCount,
    returnedCount,
    returnPickedUpCount,
    returnPendingCount,
  };
}

function escapeCsvCell(value: string): string {
  const safeValue = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  const escaped = safeValue.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildCsvContent(
  results: TrackingResult[],
  outletConfigs: Record<string, OutletConfig> = {},
  stuckDaysThreshold = 3
): string {
  const headers = [
    'No',
    'Nomor Resi',
    'Catatan',
    'Gerai Drop',
    'Alias Gerai',
    'Telepon Outlet',
    'Tanggal Drop',
    'Status',
    'Status Retur',
    'Tgl Retur Diambil',
    'Stuck (Hari)',
    'Status Terakhir',
    'Waktu Scan Terakhir',
    'Kota Asal',
    'Kota Tujuan',
    'Layanan',
    'Jumlah Koli',
    'Berat Aktual (kg)',
    'Lokasi Scan',
    'Detail Terakhir',
    'Keterangan Error',
  ];

  const rows = results.map((item, idx) => {
    const code = extractPickupOutlet(item);
    const cfg = code ? outletConfigs[code] : undefined;
    const phone = cfg?.phone || extractOutletPhone(item);
    const days = item.state === 'in_transit' ? getDaysSinceLastScan(item) : null;
    const stuckDays = days !== null && days >= stuckDaysThreshold ? String(days) : '';
    const returnStatus =
      item.state === 'returned'
        ? item.returnPickedUp
          ? 'Sudah Diambil'
          : 'Belum Diambil'
        : item.returnPickedUp
          ? 'Sudah Diambil'
          : '';

    return [
      String(idx + 1),
      item.waybillNo,
      item.note || '',
      code,
      cfg?.alias || '',
      phone,
      extractPickupDate(item),
      item.stateLabel,
      returnStatus,
      item.returnPickedUpAt ? formatTimestamp(item.returnPickedUpAt) : '',
      stuckDays,
      item.latestStatus || '',
      item.latestTime || '',
      item.originCity || '',
      item.destinationCity || '',
      item.info?.expressTypeName || '',
      item.info?.packageNumber ? String(item.info.packageNumber) : '',
      item.info?.packageTotalWeight ? String(item.info.packageTotalWeight) : '',
      item.latestNetwork || '',
      item.latestDescription || '',
      item.errorMessage || '',
    ];
  });

  const lines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(';'));
  return `\uFEFF${lines.join('\r\n')}`;
}

export function downloadCsvFile(
  results: TrackingResult[],
  filePrefix = 'cek-resi-jtcargo',
  outletConfigs: Record<string, OutletConfig> = {},
  stuckDaysThreshold = 3
) {
  if (results.length === 0) return;
  const csv = buildCsvContent(results, outletConfigs, stuckDaysThreshold);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const timestamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filePrefix}-${timestamp}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function buildSummaryText(
  results: TrackingResult[],
  outletConfigs: Record<string, OutletConfig> = {},
  stuckDaysThreshold = 3
): string {
  return results
    .map((item, idx) => {
      const code = extractPickupOutlet(item);
      const outlet = code ? getOutletDisplayName(code, outletConfigs) : '-';
      const note = item.note ? ` (${item.note})` : '';
      const stuck = isShipmentStuck(item, stuckDaysThreshold)
        ? ` [STUCK ${getDaysSinceLastScan(item)}h]`
        : '';
      const returnNote =
        item.state === 'returned'
          ? item.returnPickedUp
            ? ' [RETUR SUDAH DIAMBIL]'
            : ' [RETUR BELUM DIAMBIL]'
          : '';
      const route =
        item.originCity || item.destinationCity
          ? `${item.originCity || '?'} → ${item.destinationCity || '?'}`
          : '-';
      const detail = item.latestDescription || item.errorMessage || item.latestStatus || '-';
      const time = item.latestTime ? ` (${formatTimestamp(item.latestTime)})` : '';
      return `${idx + 1}. ${item.waybillNo}${note} [${outlet}] | ${item.stateLabel}${returnNote}${stuck}${time} | ${route} | ${detail}`;
    })
    .join('\n');
}

export interface OutletSummary {
  code: string;
  label: string;
  alias: string;
  phone: string;
  autoPhone: string;
  isUnknown: boolean;
  total: number;
  delivered: number;
  inTransit: number;
  stuck: number;
  verificationRequired: number;
  notFound: number;
  failed: number;
  returned: number;
  returnPickedUp: number;
  returnPending: number;
  deliveredPercent: number;
  totalWeightKg: number;
  totalPackages: number;
}

export function summarizeByOutlet(
  results: TrackingResult[],
  outletMap: Map<string, string>,
  outletConfigs: Record<string, OutletConfig> = {},
  stuckDaysThreshold = 3
): OutletSummary[] {
  const buckets = new Map<string, OutletSummary>();

  for (const item of results) {
    const rawCode = outletMap.get(item.waybillNo) || '';
    const key = rawCode || '__unknown__';
    let entry = buckets.get(key);
    const cfg = rawCode ? outletConfigs[rawCode] : undefined;
    const autoPhone = extractOutletPhone(item);

    if (!entry) {
      entry = {
        code: key,
        label: rawCode || 'Tanpa Info Gerai',
        alias: cfg?.alias || '',
        phone: cfg?.phone || autoPhone || '',
        autoPhone,
        isUnknown: !rawCode,
        total: 0,
        delivered: 0,
        inTransit: 0,
        stuck: 0,
        verificationRequired: 0,
        notFound: 0,
        failed: 0,
        returned: 0,
        returnPickedUp: 0,
        returnPending: 0,
        deliveredPercent: 0,
        totalWeightKg: 0,
        totalPackages: 0,
      };
      buckets.set(key, entry);
    } else if (!entry.autoPhone && autoPhone) {
      entry.autoPhone = autoPhone;
      if (!entry.phone) entry.phone = autoPhone;
    }

    entry.total += 1;
    if (item.state === 'delivered') entry.delivered += 1;
    else if (item.state === 'in_transit') {
      entry.inTransit += 1;
      if (isShipmentStuck(item, stuckDaysThreshold)) entry.stuck += 1;
    } else if (item.state === 'verification_required') entry.verificationRequired += 1;
    else if (item.state === 'not_found') entry.notFound += 1;
    else if (item.state === 'returned' || item.state === 'void' || item.state === 'error') {
      entry.failed += 1;
      if (item.state === 'returned') {
        entry.returned += 1;
        if (item.returnPickedUp) entry.returnPickedUp += 1;
        else entry.returnPending += 1;
      }
    }

    if (item.info?.packageTotalWeight && item.info.packageTotalWeight > 0) {
      entry.totalWeightKg += item.info.packageTotalWeight;
    }
    if (item.info?.packageNumber && item.info.packageNumber > 0) {
      entry.totalPackages += item.info.packageNumber;
    }
  }

  const list = Array.from(buckets.values()).map((entry) => ({
    ...entry,
    deliveredPercent: entry.total > 0 ? Math.round((entry.delivered / entry.total) * 100) : 0,
    totalWeightKg: Math.round(entry.totalWeightKg * 100) / 100,
  }));

  list.sort((a, b) => {
    if (a.isUnknown !== b.isUnknown) return a.isUnknown ? 1 : -1;
    if (b.total !== a.total) return b.total - a.total;
    return a.label.localeCompare(b.label);
  });

  return list;
}

function sanitizeExcelValue(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export function downloadExcelWorkbook(
  results: TrackingResult[],
  outletSummaries: OutletSummary[],
  outletConfigs: Record<string, OutletConfig>,
  stuckDaysThreshold: number,
  filePrefix = 'rekap-zamzam-cargo'
) {
  if (results.length === 0) return;

  const recapRows = outletSummaries.map((row) => ({
    'Gerai Drop': sanitizeExcelValue(row.label),
    'Alias Gerai': sanitizeExcelValue(row.alias),
    'Telepon Outlet': sanitizeExcelValue(row.phone),
    'Total Resi': row.total,
    Terkirim: row.delivered,
    'Dalam Perjalanan': row.inTransit,
    [`Stuck >= ${stuckDaysThreshold} Hari`]: row.stuck,
    'Gagal / Retur': row.failed,
    'Retur Belum Diambil': row.returnPending,
    'Retur Sudah Diambil': row.returnPickedUp,
    'Perlu Verifikasi': row.verificationRequired,
    'Tidak Ditemukan': row.notFound,
    'Selesai (%)': row.deliveredPercent,
    'Total Koli': row.totalPackages,
    'Total Berat (kg)': row.totalWeightKg,
  }));

  const detailRows = results.map((item, idx) => {
    const code = extractPickupOutlet(item);
    const cfg = code ? outletConfigs[code] : undefined;
    const phone = cfg?.phone || extractOutletPhone(item);
    const days = item.state === 'in_transit' ? getDaysSinceLastScan(item) : null;
    const returnStatus =
      item.state === 'returned'
        ? item.returnPickedUp
          ? 'Sudah Diambil'
          : 'Belum Diambil'
        : item.returnPickedUp
          ? 'Sudah Diambil'
          : '';

    return {
      No: idx + 1,
      'Nomor Resi': sanitizeExcelValue(item.waybillNo),
      Catatan: sanitizeExcelValue(item.note || ''),
      'Gerai Drop': sanitizeExcelValue(code),
      'Alias Gerai': sanitizeExcelValue(cfg?.alias || ''),
      'Telepon Outlet': sanitizeExcelValue(phone),
      'Tanggal Drop': sanitizeExcelValue(extractPickupDate(item)),
      Status: sanitizeExcelValue(item.stateLabel),
      'Status Retur': sanitizeExcelValue(returnStatus),
      'Tgl Retur Diambil': sanitizeExcelValue(
        item.returnPickedUpAt ? formatTimestamp(item.returnPickedUpAt) : ''
      ),
      'Stuck (Hari)': days !== null && days >= stuckDaysThreshold ? days : '',
      'Status Terakhir': sanitizeExcelValue(item.latestStatus || ''),
      'Waktu Scan Terakhir': sanitizeExcelValue(item.latestTime || ''),
      'Kota Asal': sanitizeExcelValue(item.originCity || ''),
      'Kota Tujuan': sanitizeExcelValue(item.destinationCity || ''),
      Layanan: sanitizeExcelValue(item.info?.expressTypeName || ''),
      'Jumlah Koli': item.info?.packageNumber ?? '',
      'Berat (kg)': item.info?.packageTotalWeight ?? '',
      'Lokasi Scan': sanitizeExcelValue(item.latestNetwork || ''),
      'Detail Terakhir': sanitizeExcelValue(item.latestDescription || ''),
      'Keterangan Error': sanitizeExcelValue(item.errorMessage || ''),
    };
  });

  const workbook = XLSX.utils.book_new();
  const wsRecap = XLSX.utils.json_to_sheet(recapRows);
  const wsDetail = XLSX.utils.json_to_sheet(detailRows);

  wsRecap['!cols'] = [
    { wch: 16 },
    { wch: 24 },
    { wch: 16 },
    { wch: 11 },
    { wch: 10 },
    { wch: 16 },
    { wch: 15 },
    { wch: 13 },
    { wch: 18 },
    { wch: 18 },
    { wch: 15 },
    { wch: 15 },
    { wch: 12 },
    { wch: 11 },
    { wch: 15 },
  ];

  wsDetail['!cols'] = [
    { wch: 5 },
    { wch: 18 },
    { wch: 24 },
    { wch: 12 },
    { wch: 22 },
    { wch: 15 },
    { wch: 13 },
    { wch: 16 },
    { wch: 15 },
    { wch: 19 },
    { wch: 12 },
    { wch: 18 },
    { wch: 20 },
    { wch: 18 },
    { wch: 18 },
    { wch: 14 },
    { wch: 11 },
    { wch: 11 },
    { wch: 14 },
    { wch: 46 },
    { wch: 28 },
  ];

  XLSX.utils.book_append_sheet(workbook, wsRecap, 'Rekap Gerai');
  XLSX.utils.book_append_sheet(workbook, wsDetail, 'Detail Resi');

  const timestamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  XLSX.writeFile(workbook, `${filePrefix}-${timestamp}.xlsx`);
}

export function downloadOutletCsvFile(rows: OutletSummary[]) {
  if (rows.length === 0) return;
  const headers = [
    'Gerai Drop',
    'Alias Gerai',
    'Telepon Outlet',
    'Total Resi',
    'Terkirim',
    'Dalam Perjalanan',
    'Stuck',
    'Gagal / Retur',
    'Retur Belum Diambil',
    'Retur Sudah Diambil',
    'Perlu Verifikasi',
    'Tidak Ditemukan',
    'Persentase Terkirim (%)',
    'Total Koli',
    'Total Berat (kg)',
  ];

  const dataRows = rows.map((row) => [
    row.label,
    row.alias,
    row.phone,
    String(row.total),
    String(row.delivered),
    String(row.inTransit),
    String(row.stuck),
    String(row.failed),
    String(row.returnPending),
    String(row.returnPickedUp),
    String(row.verificationRequired),
    String(row.notFound),
    String(row.deliveredPercent),
    row.totalPackages > 0 ? String(row.totalPackages) : '',
    row.totalWeightKg > 0 ? String(row.totalWeightKg) : '',
  ]);

  const lines = [headers, ...dataRows].map((r) => r.map(escapeCsvCell).join(';'));
  const csv = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const timestamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const link = document.createElement('a');
  link.href = url;
  link.download = `rekap-gerai-jtcargo-${timestamp}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function buildOutletRecapText(rows: OutletSummary[]): string {
  const lines = rows.map((row) => {
    const title = row.alias ? `${row.label} (${row.alias})` : row.label;
    const extras: string[] = [];
    if (row.returnPending > 0) extras.push(`Retur blm diambil: ${row.returnPending}`);
    if (row.returnPickedUp > 0) extras.push(`Retur diambil: ${row.returnPickedUp}`);
    if (row.stuck > 0) extras.push(`Stuck: ${row.stuck}`);
    if (row.verificationRequired > 0) extras.push(`Verifikasi: ${row.verificationRequired}`);
    if (row.notFound > 0) extras.push(`Kosong: ${row.notFound}`);
    const extraText = extras.length > 0 ? ` | ${extras.join(' · ')}` : '';
    const weightText =
      row.totalWeightKg > 0 ? ` [${row.totalWeightKg.toLocaleString('id-ID')} kg]` : '';
    return `- ${title}${weightText}: Total ${row.total} | Terkirim ${row.delivered} (${row.deliveredPercent}%) | Proses ${row.inTransit} | Gagal/Retur ${row.failed}${extraText}`;
  });
  return `Rekap Pengiriman Zamzam Cargo\n${lines.join('\n')}`;
}

const HISTORY_STORAGE_KEY = 'jtcargo_bulk_history_v1';
const OUTLETS_STORAGE_KEY = 'jtcargo_outlets_v1';
const SAVED_SHIPMENTS_STORAGE_KEY = 'jtcargo_saved_shipments_v1';
const MAX_HISTORY_BATCHES = 20;

export function loadHistoryBatches(): HistoryBatch[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHistoryBatches(batches: HistoryBatch[]) {
  try {
    window.localStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify(batches.slice(0, MAX_HISTORY_BATCHES))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalOutlets(): Record<string, OutletConfig> {
  try {
    const raw = window.localStorage.getItem(OUTLETS_STORAGE_KEY);
    if (!raw) return mergeWithDefaultOutlets({});
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? mergeWithDefaultOutlets(parsed as Record<string, OutletConfig>)
      : mergeWithDefaultOutlets({});
  } catch {
    return mergeWithDefaultOutlets({});
  }
}

export function saveLocalOutlets(outlets: Record<string, OutletConfig>) {
  try {
    window.localStorage.setItem(OUTLETS_STORAGE_KEY, JSON.stringify(outlets));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalShipments(): TrackingResult[] {
  try {
    const raw = window.localStorage.getItem(SAVED_SHIPMENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalShipments(items: TrackingResult[]) {
  try {
    window.localStorage.setItem(SAVED_SHIPMENTS_STORAGE_KEY, JSON.stringify(items.slice(0, 500)));
  } catch {
    // Ignore storage quota errors
  }
}
