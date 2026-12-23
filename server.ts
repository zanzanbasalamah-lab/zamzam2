import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const JTCARGO_BASE_URL = 'https://office.jtcargo.co.id';
const JTCARGO_ORIGIN = 'https://www.jtcargo.id';
const MAX_BATCH_SIZE = 500;
const CONCURRENCY_LIMIT = 4;
const REQUEST_TIMEOUT_MS = 10000;
const WAYBILL_REGEX = /^[A-Za-z0-9][A-Za-z0-9\-_]{3,63}$/;
const VALIDATE_CODE_REGEX = /^\d{4}$/;

type SearchType = '1' | '2';
type TrackingLang = 'ID' | 'EN' | 'CN';
type TrackingState =
  | 'delivered'
  | 'in_transit'
  | 'returned'
  | 'void'
  | 'verification_required'
  | 'not_found'
  | 'error';

interface RawDetailItem {
  code?: number | string | null;
  status?: string | null;
  scanTime?: string | null;
  scanNetworkName?: string | null;
  customerTracking?: string | null;
  remark1?: string | null;
}

interface RawWaybillData {
  keyword?: string | null;
  details?: RawDetailItem[] | null;
  expressTypeName?: string | null;
  packageTotalWeight?: number | string | null;
  packageChargeWeight?: number | string | null;
  packageTotalVolume?: number | string | null;
  packageNumber?: number | string | null;
  collectTime?: string | null;
  dispatchTime?: string | null;
  senderName?: string | null;
  senderProvinceName?: string | null;
  senderCityName?: string | null;
  receiverName?: string | null;
  receiverProvinceName?: string | null;
  receiverCityName?: string | null;
  goodsName?: string | null;
  paidModeName?: string | null;
  pickNetworkName?: string | null;
  dispatchNetworkName?: string | null;
  dispatchStaffName?: string | null;
  collectStaffName?: string | null;
  claimFlag?: boolean | number | null;
  damageFlag?: boolean | number | null;
  lostFlag?: boolean | number | null;
  isVoid?: boolean | number | null;
}

interface UpstreamResponse<T> {
  code?: number;
  msg?: string;
  data?: T;
  succ?: boolean;
  fail?: boolean;
}

function stripHtml(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function toSafeString(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function toNullableNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function normalizeLang(input: unknown): TrackingLang {
  if (input === 'EN' || input === 'CN' || input === 'ID') return input;
  return 'ID';
}

function normalizeSearchType(input: unknown): SearchType {
  return input === '2' ? '2' : '1';
}

function sanitizeWaybill(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toUpperCase();
  if (!WAYBILL_REGEX.test(trimmed)) return null;
  return trimmed;
}

async function postJtCargo<T>(
  endpointPath:
    | '/official/waybill/trackingIsNotEmpty'
    | '/official/waybill/trackingValidate'
    | '/official/waybill/trackingCustomerByWaybillNo'
    | '/official/waybill/getMainSubBillCode',
  payload: Record<string, string>,
  lang: TrackingLang
): Promise<UpstreamResponse<T>> {
  const url = `${JTCARGO_BASE_URL}${endpointPath}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/plain, */*',
      language: lang,
      Origin: JTCARGO_ORIGIN,
      Referer: `${JTCARGO_ORIGIN}/`,
      'User-Agent':
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Server J&T Cargo merespons HTTP ${response.status}`);
  }

  return (await response.json()) as UpstreamResponse<T>;
}

function classifyState(raw: RawWaybillData): { state: TrackingState; stateLabel: string } {
  if (raw.isVoid === 1 || raw.isVoid === true) {
    return { state: 'void', stateLabel: 'Dibatalkan' };
  }

  const details = Array.isArray(raw.details) ? raw.details : [];
  if (details.length === 0) {
    return { state: 'not_found', stateLabel: 'Tidak Ditemukan' };
  }

  const latestCode = toNullableNumber(details[0]?.code);
  if (latestCode === 100) {
    return { state: 'delivered', stateLabel: 'Terkirim' };
  }
  if (latestCode === 101) {
    return { state: 'returned', stateLabel: 'Retur' };
  }

  const statusText = `${toSafeString(details[0]?.status)} ${stripHtml(details[0]?.customerTracking)}`.toLowerCase();
  if (
    statusText.includes('normal sign') ||
    statusText.includes('sudah diterima') ||
    statusText.includes('telah diterima') ||
    statusText.includes('signed') ||
    statusText.includes('terkirim')
  ) {
    return { state: 'delivered', stateLabel: 'Terkirim' };
  }
  if (statusText.includes('retur') || statusText.includes('return sign') || statusText.includes('dikembalikan')) {
    return { state: 'returned', stateLabel: 'Retur' };
  }

  return { state: 'in_transit', stateLabel: 'Dalam Perjalanan' };
}

function buildErrorResult(
  waybillNo: string,
  searchType: SearchType,
  state: TrackingState,
  stateLabel: string,
  errorMessage: string,
  requiresVerification = false
) {
  return {
    waybillNo,
    keyword: waybillNo,
    searchType,
    state,
    stateLabel,
    latestStatus: stateLabel,
    latestTime: '',
    latestDescription: '',
    latestNetwork: '',
    originCity: '',
    destinationCity: '',
    requiresVerification,
    verified: false,
    errorMessage,
    checkedAt: new Date().toISOString(),
    info: null,
    events: [],
    subWaybills: [],
  };
}

function mapRawWaybill(
  waybillNo: string,
  searchType: SearchType,
  raw: RawWaybillData | undefined,
  subWaybills: string[],
  verified: boolean
) {
  if (!raw) {
    return buildErrorResult(
      waybillNo,
      searchType,
      'not_found',
      'Tidak Ditemukan',
      'Nomor resi belum memiliki riwayat pengiriman di J&T Cargo.'
    );
  }

  const { state, stateLabel } = classifyState(raw);
  const events = Array.isArray(raw.details)
    ? raw.details.map((item) => ({
        code: toNullableNumber(item.code),
        status: toSafeString(item.status),
        scanTime: toSafeString(item.scanTime),
        scanNetworkName: toSafeString(item.scanNetworkName),
        description: stripHtml(item.customerTracking),
        remark: stripHtml(item.remark1),
      }))
    : [];

  const latest = events[0];
  const originCity = toSafeString(raw.senderCityName);
  const destinationCity = toSafeString(raw.receiverCityName);

  const hasAnyInfo = Boolean(
    events.length > 0 ||
      originCity ||
      destinationCity ||
      raw.expressTypeName ||
      raw.collectTime ||
      raw.isVoid === 1 ||
      raw.isVoid === true
  );

  if (!hasAnyInfo) {
    return buildErrorResult(
      waybillNo,
      searchType,
      'not_found',
      'Tidak Ditemukan',
      'Data resi tidak ditemukan atau belum tercatat di sistem J&T Cargo.'
    );
  }

  return {
    waybillNo,
    keyword: toSafeString(raw.keyword) || waybillNo,
    searchType,
    state,
    stateLabel,
    latestStatus: latest?.status || stateLabel,
    latestTime: latest?.scanTime || '',
    latestDescription: latest?.description || '',
    latestNetwork: latest?.scanNetworkName || '',
    originCity,
    destinationCity,
    requiresVerification: false,
    verified,
    errorMessage: '',
    checkedAt: new Date().toISOString(),
    info: {
      expressTypeName: toSafeString(raw.expressTypeName),
      senderCityName: originCity,
      senderProvinceName: toSafeString(raw.senderProvinceName),
      receiverCityName: destinationCity,
      receiverProvinceName: toSafeString(raw.receiverProvinceName),
      senderName: toSafeString(raw.senderName),
      receiverName: toSafeString(raw.receiverName),
      packageNumber: toNullableNumber(raw.packageNumber),
      packageTotalWeight: toNullableNumber(raw.packageTotalWeight),
      packageChargeWeight: toNullableNumber(raw.packageChargeWeight),
      packageTotalVolume: toNullableNumber(raw.packageTotalVolume),
      goodsName: toSafeString(raw.goodsName),
      collectTime: toSafeString(raw.collectTime),
      dispatchTime: toSafeString(raw.dispatchTime),
      pickNetworkName: toSafeString(raw.pickNetworkName),
      dispatchNetworkName: toSafeString(raw.dispatchNetworkName),
      dispatchStaffName: toSafeString(raw.dispatchStaffName),
      collectStaffName: toSafeString(raw.collectStaffName),
      paidModeName: toSafeString(raw.paidModeName),
      claimFlag: raw.claimFlag === 1 || raw.claimFlag === true,
      damageFlag: raw.damageFlag === 1 || raw.damageFlag === true,
      lostFlag: raw.lostFlag === 1 || raw.lostFlag === true,
      isVoid: raw.isVoid === 1 || raw.isVoid === true,
    },
    events,
    subWaybills,
  };
}

async function fetchSubWaybills(
  waybillNo: string,
  searchType: SearchType,
  lang: TrackingLang
): Promise<string[]> {
  try {
    const res = await postJtCargo<unknown>(
      '/official/waybill/getMainSubBillCode',
      {
        waybillNo,
        langType: lang,
        searchWaybillOrCustomerOrderId: searchType,
      },
      lang
    );

    if (!res?.succ || !res.data) return [];
    if (Array.isArray(res.data)) {
      return res.data
        .map((item) => {
          if (typeof item === 'string') return item.trim();
          if (item && typeof item === 'object') {
            const obj = item as Record<string, unknown>;
            return toSafeString(obj.waybillNo || obj.billCode || obj.subBillCode || obj.code);
          }
          return '';
        })
        .filter((code) => Boolean(code) && code !== waybillNo);
    }
    if (typeof res.data === 'object') {
      const obj = res.data as Record<string, unknown>;
      const list = obj.subBillCodes || obj.subWaybillList || obj.list;
      if (Array.isArray(list)) {
        return list
          .map((item) => (typeof item === 'string' ? item.trim() : ''))
          .filter((code) => Boolean(code) && code !== waybillNo);
      }
    }
    return [];
  } catch {
    return [];
  }
}

async function trackSingleWaybill(
  waybillNo: string,
  searchType: SearchType,
  lang: TrackingLang,
  skipVerifyCheck: boolean,
  verified: boolean,
  validateCodes: string[] = []
) {
  try {
    if (!skipVerifyCheck) {
      const checkRes = await postJtCargo<boolean>(
        '/official/waybill/trackingIsNotEmpty',
        {
          waybillNo,
          langType: lang,
          searchWaybillOrCustomerOrderId: searchType,
        },
        lang
      );

      if (checkRes?.succ && checkRes.data === true) {
        if (validateCodes.length > 0) {
          let matched = false;
          const tried: string[] = [];

          for (const code of validateCodes) {
            if (!VALIDATE_CODE_REGEX.test(code)) continue;
            tried.push(code);
            const validateRes = await postJtCargo<boolean>(
              '/official/waybill/trackingValidate',
              {
                waybillNo,
                validateCode: code,
                searchWaybillOrCustomerOrderId: searchType,
              },
              lang
            );
            if (validateRes?.succ && validateRes.data === true) {
              matched = true;
              verified = true;
              break;
            }
          }

          if (!matched) {
            const triedText = tried.length > 0 ? tried.join(', ') : '-';
            return buildErrorResult(
              waybillNo,
              searchType,
              'verification_required',
              'Gagal Validasi',
              `Gagal validasi (sudah dicoba: ${triedText}). Klik Verifikasi untuk memasukkan 4 digit terakhir nomor pengirim/penerima lainnya.`,
              true
            );
          }
        } else {
          return buildErrorResult(
            waybillNo,
            searchType,
            'verification_required',
            'Perlu Verifikasi',
            'Resi ini memerlukan 4 digit terakhir nomor telepon pengirim/penerima untuk melihat riwayat.',
            true
          );
        }
      }
    }

    const trackRes = await postJtCargo<RawWaybillData[]>(
      '/official/waybill/trackingCustomerByWaybillNo',
      {
        waybillNo,
        langType: lang,
        searchWaybillOrCustomerOrderId: searchType,
      },
      lang
    );

    if (!trackRes?.succ) {
      return buildErrorResult(
        waybillNo,
        searchType,
        'error',
        'Gagal Cek',
        stripHtml(trackRes?.msg) || 'Gagal mengambil data dari J&T Cargo.'
      );
    }

    const raw = Array.isArray(trackRes.data) ? trackRes.data[0] : undefined;
    const hasDetails = Boolean(raw && Array.isArray(raw.details) && raw.details.length > 0);
    const subWaybills = hasDetails ? await fetchSubWaybills(waybillNo, searchType, lang) : [];

    return mapRawWaybill(waybillNo, searchType, raw, subWaybills, verified);
  } catch (err) {
    const message =
      err instanceof Error && err.name === 'TimeoutError'
        ? 'Waktu koneksi habis saat menghubungi server J&T Cargo.'
        : err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat menghubungi server J&T Cargo.';
    return buildErrorResult(waybillNo, searchType, 'error', 'Gagal Cek', message);
  }
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (nextIndex < items.length) {
      const current = nextIndex;
      nextIndex += 1;
      results[current] = await worker(items[current]);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => runWorker());
  await Promise.all(workers);
  return results;
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '128kb' }));

app.post('/api/jtcargo/track', async (req, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawList = body.waybillNos;
    if (!Array.isArray(rawList) || rawList.length === 0) {
      res.status(400).json({ error: 'Masukkan minimal 1 nomor resi yang valid.' });
      return;
    }

    const seen = new Set<string>();
    const validNos: string[] = [];
    const invalidNos: string[] = [];

    for (const item of rawList.slice(0, MAX_BATCH_SIZE)) {
      const cleaned = sanitizeWaybill(item);
      if (!cleaned) {
        const fallback = toSafeString(item);
        if (fallback && !seen.has(fallback)) {
          seen.add(fallback);
          invalidNos.push(fallback);
        }
        continue;
      }
      if (!seen.has(cleaned)) {
        seen.add(cleaned);
        validNos.push(cleaned);
      }
    }

    if (validNos.length === 0 && invalidNos.length === 0) {
      res.status(400).json({ error: 'Tidak ada format nomor resi yang valid.' });
      return;
    }

    const searchType = normalizeSearchType(body.searchType);
    const lang = normalizeLang(body.lang);
    const skipVerifyCheck = Boolean(body.skipVerifyCheck);
    const validateCodes: string[] = [];
    const seenCodes = new Set<string>();
    if (Array.isArray(body.defaultValidateCodes)) {
      for (const rawCode of body.defaultValidateCodes.slice(0, 10)) {
        const cleaned = toSafeString(rawCode);
        if (VALIDATE_CODE_REGEX.test(cleaned) && !seenCodes.has(cleaned)) {
          seenCodes.add(cleaned);
          validateCodes.push(cleaned);
        }
      }
    }
    const singleCandidate = toSafeString(body.defaultValidateCode);
    if (VALIDATE_CODE_REGEX.test(singleCandidate) && !seenCodes.has(singleCandidate)) {
      seenCodes.add(singleCandidate);
      validateCodes.unshift(singleCandidate);
    }

    const fetched = await mapWithConcurrency(validNos, CONCURRENCY_LIMIT, (waybillNo) =>
      trackSingleWaybill(waybillNo, searchType, lang, skipVerifyCheck, false, validateCodes)
    );

    const invalidResults = invalidNos.map((code) =>
      buildErrorResult(
        code,
        searchType,
        'error',
        'Format Tidak Valid',
        'Format nomor resi hanya boleh berisi huruf, angka, tanda hubung (-), atau garis bawah (_) dengan panjang 4–64 karakter.'
      )
    );

    res.json({
      results: [...fetched, ...invalidResults],
      meta: {
        requested: validNos.length + invalidNos.length,
        source: JTCARGO_ORIGIN,
        checkedAt: new Date().toISOString(),
      },
    });
  } catch {
    res.status(500).json({ error: 'Terjadi kesalahan internal saat memproses pelacakan.' });
  }
});

app.post('/api/jtcargo/validate', async (req, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const waybillNo = sanitizeWaybill(body.waybillNo);
    const validateCode = toSafeString(body.validateCode);
    const searchType = normalizeSearchType(body.searchType);
    const lang = normalizeLang(body.lang);

    if (!waybillNo) {
      res.status(400).json({ error: 'Nomor resi tidak valid.' });
      return;
    }
    if (!VALIDATE_CODE_REGEX.test(validateCode)) {
      res.status(400).json({ error: 'Kode verifikasi harus berupa 4 digit angka.' });
      return;
    }

    const validateRes = await postJtCargo<boolean>(
      '/official/waybill/trackingValidate',
      {
        waybillNo,
        validateCode,
        searchWaybillOrCustomerOrderId: searchType,
      },
      lang
    );

    if (!validateRes?.succ || validateRes.data !== true) {
      res.status(422).json({
        verified: false,
        error: `Gagal validasi: kode ${validateCode} tidak cocok. Periksa 4 digit terakhir nomor telepon pengirim atau penerima.`,
      });
      return;
    }

    const result = await trackSingleWaybill(waybillNo, searchType, lang, true, true);
    res.json({ verified: true, result });
  } catch {
    res.status(500).json({ error: 'Gagal memverifikasi kode ke server J&T Cargo.' });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

async function startServer() {
  const port = Number(process.env.PORT) || 3000;
  const distPath = path.resolve(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distPath);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server Pengiriman Zamzam Cargo berjalan di http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Gagal menjalankan server:', err);
  process.exit(1);
});
