import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  ArrowRight,
  Calendar,
  Check,
  Copy,
  Download,
  ExternalLink,
  MessageCircle,
  PackageCheck,
  Printer,
  RefreshCw,
  Search,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { DetailDrawer } from './components/DetailDrawer';
import { GuideView } from './components/GuideView';
import { HistoryView } from './components/HistoryView';
import { MobileBottomNav } from './components/MobileBottomNav';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OutletDashboard, type DashboardStatusKey } from './components/OutletDashboard';
import { OverviewView } from './components/OverviewView';
import { PrintFailedModal } from './components/PrintFailedModal';
import { Sidebar, type NavView } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { auth } from './lib/firebase';
import {
  deleteAllUserShipments,
  deleteUserShipment,
  loadUserOutlets,
  loadUserPreferences,
  loadUserShipments,
  saveUserOutlet,
  saveUserPreferences,
  updateShipmentNote,
  updateShipmentReturnStatus,
  upsertShipmentsBatch,
} from './lib/firestoreStore';
import type {
  HistoryBatch,
  OutletConfig,
  SearchType,
  TrackingLang,
  TrackingResult,
} from './types/tracking';
import {
  CLIENT_CHUNK_SIZE,
  JTCARGO_OFFICIAL_URL,
  MAX_WAYBILLS_PER_BATCH,
  buildFollowUpMessage,
  buildSummaryText,
  buildWhatsAppUrl,
  downloadCsvFile,
  downloadExcelWorkbook,
  extractOutletPhone,
  extractPickupDate,
  extractPickupOutlet,
  formatDateOnly,
  formatTimestamp,
  getDaysSinceLastScan,
  getOutletDisplayName,
  getStateSortWeight,
  getStateToneClass,
  isShipmentStuck,
  loadHistoryBatches,
  loadLocalOutlets,
  loadLocalShipments,
  mergeWithDefaultOutlets,
  parseWaybillInput,
  saveHistoryBatches,
  saveLocalOutlets,
  saveLocalShipments,
  summarizeByOutlet,
  summarizeResults,
} from './utils/waybill';

type StatusFilter = DashboardStatusKey;
type SortOption = 'input' | 'status' | 'waybill' | 'latest' | 'outlet' | 'pickupDate';
type DatePreset = 'all' | 'today' | '7d' | '30d' | 'month' | 'custom';

const DEFAULT_VALIDATE_CODE_KEY = 'jtcargo_default_validate_code_v1';
const VALIDATE_CODES_KEY = 'jtcargo_validate_codes_v1';
const AUTO_VALIDATE_KEY = 'jtcargo_auto_validate_v1';
const STUCK_THRESHOLD_KEY = 'jtcargo_stuck_days_v1';
const FALLBACK_VALIDATE_CODES = '5452, 4775, 3479';

function parseValidateCodesList(raw: string): string[] {
  const seen = new Set<string>();
  const matches = raw.match(/\d{4}/g) || [];
  const out: string[] = [];
  for (const m of matches) {
    if (!seen.has(m)) {
      seen.add(m);
      out.push(m);
    }
    if (out.length >= 10) break;
  }
  return out;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDaysAgoIso(daysAgo: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() - daysAgo);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getMonthStartIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

function createPendingResult(
  waybillNo: string,
  searchType: SearchType,
  note = ''
): TrackingResult {
  return {
    waybillNo,
    keyword: waybillNo,
    searchType,
    state: 'pending',
    stateLabel: 'Menunggu',
    latestStatus: '',
    latestTime: '',
    latestDescription: '',
    latestNetwork: '',
    originCity: '',
    destinationCity: '',
    pickupOutlet: '',
    pickupDate: '',
    outletPhone: '',
    note,
    requiresVerification: false,
    verified: false,
    errorMessage: '',
    checkedAt: new Date().toISOString(),
    info: null,
    events: [],
    subWaybills: [],
  };
}

function deriveShipmentMeta(item: TrackingResult) {
  return {
    pickupOutlet: extractPickupOutlet(item),
    pickupDate: extractPickupDate(item),
    outletPhone: extractOutletPhone(item),
  };
}

export default function App() {
  const [activeView, setActiveView] = useState<NavView>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [rawInput, setRawInput] = useState('');
  const [searchType, setSearchType] = useState<SearchType>('1');
  const [lang, setLang] = useState<TrackingLang>('ID');
  const [mergeIntoRecap, setMergeIntoRecap] = useState(true);

  const [autoValidate, setAutoValidate] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(AUTO_VALIDATE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [validateCodesInput, setValidateCodesInput] = useState<string>(() => {
    try {
      const savedList = window.localStorage.getItem(VALIDATE_CODES_KEY);
      if (savedList !== null && parseValidateCodesList(savedList).length > 0) {
        return savedList;
      }
      const savedSingle = window.localStorage.getItem(DEFAULT_VALIDATE_CODE_KEY);
      if (savedSingle && /^\d{4}$/.test(savedSingle) && savedSingle !== '5452') {
        return `${savedSingle}, 5452, 4775, 3479`;
      }
    } catch {
      // Ignore storage error
    }
    return FALLBACK_VALIDATE_CODES;
  });
  const parsedValidateCodes = useMemo(
    () => parseValidateCodesList(validateCodesInput),
    [validateCodesInput]
  );
  const defaultValidateCode = parsedValidateCodes[0] || '5452';
  const [stuckDaysThreshold, setStuckDaysThreshold] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem(STUCK_THRESHOLD_KEY));
      if (Number.isFinite(saved) && saved >= 1 && saved <= 30) return Math.round(saved);
    } catch {
      // Ignore storage error
    }
    return 3;
  });

  const [results, setResults] = useState<TrackingResult[]>(() => loadLocalShipments());
  const [outletConfigs, setOutletConfigs] = useState<Record<string, OutletConfig>>(() =>
    loadLocalOutlets()
  );
  const [history, setHistory] = useState<HistoryBatch[]>(() => loadHistoryBatches());

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState('');
  const [pendingLocalUploadCount, setPendingLocalUploadCount] = useState(0);
  const syncedDocIdsRef = useRef<Set<string>>(new Set());

  const [isTracking, setIsTracking] = useState(false);
  const [progressDone, setProgressDone] = useState(0);
  const [progressTotal, setProgressTotal] = useState(0);
  const [requestError, setRequestError] = useState('');
  const [notice, setNotice] = useState('');

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [outletFilter, setOutletFilter] = useState<string>('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [printInitialOutlet, setPrintInitialOutlet] = useState('all');
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('input');
  const [selectedWaybill, setSelectedWaybill] = useState<string | null>(null);
  const [copiedWaybill, setCopiedWaybill] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  function showNotice(message: string) {
    setNotice(message);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(''), 3200);
  }

  useEffect(() => {
    saveHistoryBatches(history);
  }, [history]);

  useEffect(() => {
    saveLocalOutlets(outletConfigs);
  }, [outletConfigs]);

  useEffect(() => {
    if (!isTracking) {
      saveLocalShipments(
        results.filter((item) => item.state !== 'pending' && item.state !== 'loading')
      );
    }
  }, [results, isTracking]);

  useEffect(() => {
    try {
      window.localStorage.setItem(AUTO_VALIDATE_KEY, String(autoValidate));
    } catch {
      // Ignore storage error
    }
  }, [autoValidate]);

  useEffect(() => {
    try {
      window.localStorage.setItem(VALIDATE_CODES_KEY, validateCodesInput);
      const first = parseValidateCodesList(validateCodesInput)[0];
      if (first) {
        window.localStorage.setItem(DEFAULT_VALIDATE_CODE_KEY, first);
      }
    } catch {
      // Ignore storage error
    }
  }, [validateCodesInput]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STUCK_THRESHOLD_KEY, String(stuckDaysThreshold));
    } catch {
      // Ignore storage error
    }
  }, [stuckDaysThreshold]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      setCloudError('');

      if (!nextUser) {
        syncedDocIdsRef.current = new Set();
        setPendingLocalUploadCount(0);
        return;
      }

      setCloudLoading(true);
      void (async () => {
        try {
          const [remoteShipments, remoteOutlets, remotePrefs] = await Promise.all([
            loadUserShipments(nextUser.uid),
            loadUserOutlets(nextUser.uid),
            loadUserPreferences(nextUser.uid),
          ]);

          syncedDocIdsRef.current = new Set(remoteShipments.map((item) => item.waybillNo));

          if (remoteShipments.length > 0) {
            const localSnapshot = loadLocalShipments();
            const unsynced = localSnapshot.filter(
              (localItem) =>
                !syncedDocIdsRef.current.has(localItem.waybillNo) &&
                localItem.state !== 'pending' &&
                localItem.state !== 'loading'
            );
            setPendingLocalUploadCount(unsynced.length);
            setResults(
              remoteShipments.sort((a, b) => (b.checkedAt || '').localeCompare(a.checkedAt || ''))
            );
          } else {
            const localSnapshot = loadLocalShipments().filter(
              (item) => item.state !== 'pending' && item.state !== 'loading'
            );
            setPendingLocalUploadCount(localSnapshot.length);
          }

          if (Object.keys(remoteOutlets).length > 0) {
            setOutletConfigs((prev) => mergeWithDefaultOutlets({ ...prev, ...remoteOutlets }));
          }

          if (remotePrefs) {
            if (remotePrefs.validateCodes) {
              const formatted = parseValidateCodesList(remotePrefs.validateCodes).join(', ');
              if (formatted) setValidateCodesInput(formatted);
            } else if (/^\d{4}$/.test(remotePrefs.defaultValidateCode)) {
              const merged = parseValidateCodesList(
                `${remotePrefs.defaultValidateCode}, ${FALLBACK_VALIDATE_CODES}`
              ).join(', ');
              setValidateCodesInput(merged);
            }
            setAutoValidate(remotePrefs.autoValidate);
            setStuckDaysThreshold(remotePrefs.stuckDaysThreshold);
            setLang(remotePrefs.lang);
          }
        } catch {
          setCloudError('Gagal memuat data cloud. Data lokal tetap dapat digunakan.');
        } finally {
          setCloudLoading(false);
        }
      })();
    });

    return () => {
      unsubscribe();
      abortControllerRef.current?.abort();
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  async function handleGoogleSignIn() {
    setCloudError('');
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
      showNotice('Berhasil masuk. Data rekap kini tersinkron ke cloud.');
    } catch {
      setCloudError('Login Google dibatalkan atau gagal. Mode lokal tetap aktif.');
    }
  }

  async function handleGoogleSignOut() {
    try {
      await signOut(auth);
      showNotice('Keluar dari akun Google. Mode lokal aktif.');
    } catch {
      setCloudError('Gagal keluar dari akun.');
    }
  }

  async function handleUploadLocalToCloud() {
    if (!user) return;
    const localItems = loadLocalShipments().filter(
      (item) =>
        item.state !== 'pending' &&
        item.state !== 'loading' &&
        !syncedDocIdsRef.current.has(item.waybillNo)
    );
    if (localItems.length === 0) {
      setPendingLocalUploadCount(0);
      return;
    }
    setCloudLoading(true);
    try {
      await upsertShipmentsBatch(
        user.uid,
        localItems,
        syncedDocIdsRef.current,
        deriveShipmentMeta
      );
      const localOutlets = Object.values(loadLocalOutlets());
      for (const cfg of localOutlets) {
        await saveUserOutlet(user.uid, cfg);
      }
      const refreshed = await loadUserShipments(user.uid);
      syncedDocIdsRef.current = new Set(refreshed.map((item) => item.waybillNo));
      setResults(refreshed.sort((a, b) => (b.checkedAt || '').localeCompare(a.checkedAt || '')));
      setPendingLocalUploadCount(0);
      showNotice(`${localItems.length} resi lokal berhasil disinkronkan ke cloud.`);
    } catch {
      setCloudError('Gagal mengunggah data lokal ke cloud.');
    } finally {
      setCloudLoading(false);
    }
  }

  async function persistPrefsIfSignedIn(next: {
    defaultValidateCode?: string;
    validateCodes?: string;
    autoValidate?: boolean;
    stuckDaysThreshold?: number;
    lang?: TrackingLang;
  }) {
    if (!user) return;
    try {
      const csv = next.validateCodes ?? parsedValidateCodes.join(',');
      await saveUserPreferences(user.uid, {
        defaultValidateCode: next.defaultValidateCode ?? defaultValidateCode,
        validateCodes: csv,
        autoValidate: next.autoValidate ?? autoValidate,
        stuckDaysThreshold: next.stuckDaysThreshold ?? stuckDaysThreshold,
        lang: next.lang ?? lang,
      });
    } catch {
      // Non-fatal preference sync error
    }
  }

  const parsedInput = useMemo(() => parseWaybillInput(rawInput), [rawInput]);

  const outletByWaybill = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of results) {
      map.set(item.waybillNo, extractPickupOutlet(item));
    }
    return map;
  }, [results]);

  const pickupDateByWaybill = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of results) {
      map.set(item.waybillNo, extractPickupDate(item));
    }
    return map;
  }, [results]);

  const allOutletSummaries = useMemo(
    () => summarizeByOutlet(results, outletByWaybill, outletConfigs, stuckDaysThreshold),
    [results, outletByWaybill, outletConfigs, stuckDaysThreshold]
  );

  const globalStuckCount = useMemo(
    () => results.filter((item) => isShipmentStuck(item, stuckDaysThreshold)).length,
    [results, stuckDaysThreshold]
  );

  const effectiveDateRange = useMemo(() => {
    if (datePreset === 'all') return { from: '', to: '' };
    if (datePreset === 'today') {
      const today = getTodayIso();
      return { from: today, to: today };
    }
    if (datePreset === '7d') return { from: getDaysAgoIso(6), to: getTodayIso() };
    if (datePreset === '30d') return { from: getDaysAgoIso(29), to: getTodayIso() };
    if (datePreset === 'month') return { from: getMonthStartIso(), to: getTodayIso() };
    return { from: dateFrom, to: dateTo };
  }, [datePreset, dateFrom, dateTo]);

  const dateFilteredResults = useMemo(() => {
    if (!effectiveDateRange.from && !effectiveDateRange.to) return results;
    return results.filter((item) => {
      const pDate = pickupDateByWaybill.get(item.waybillNo) || '';
      if (!pDate) return false;
      if (effectiveDateRange.from && pDate < effectiveDateRange.from) return false;
      if (effectiveDateRange.to && pDate > effectiveDateRange.to) return false;
      return true;
    });
  }, [results, pickupDateByWaybill, effectiveDateRange]);

  const outletSummaries = useMemo(
    () =>
      summarizeByOutlet(
        dateFilteredResults,
        outletByWaybill,
        outletConfigs,
        stuckDaysThreshold
      ),
    [dateFilteredResults, outletByWaybill, outletConfigs, stuckDaysThreshold]
  );

  const outletCounts = useMemo(() => {
    const items = outletSummaries
      .filter((entry) => !entry.isUnknown)
      .map((entry) => ({
        code: entry.code,
        alias: entry.alias,
        count: entry.total,
      }));
    const unknownEntry = outletSummaries.find((entry) => entry.isUnknown);
    return { items, unknownCount: unknownEntry?.total || 0 };
  }, [outletSummaries]);

  const activeOutletResults = useMemo(() => {
    if (outletFilter === 'all') return dateFilteredResults;
    return dateFilteredResults.filter((item) => {
      const code = outletByWaybill.get(item.waybillNo) || '';
      if (outletFilter === '__unknown__') return code === '';
      return code === outletFilter;
    });
  }, [dateFilteredResults, outletByWaybill, outletFilter]);

  const summary = useMemo(
    () => summarizeResults(activeOutletResults, stuckDaysThreshold),
    [activeOutletResults, stuckDaysThreshold]
  );

  const selectedItem = useMemo(
    () => results.find((item) => item.waybillNo === selectedWaybill) || null,
    [results, selectedWaybill]
  );

  const filteredResults = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = dateFilteredResults
      .map((item, originalIndex) => {
        const outlet = outletByWaybill.get(item.waybillNo) || '';
        const alias = outlet ? outletConfigs[outlet]?.alias || '' : '';
        const pickupDate = pickupDateByWaybill.get(item.waybillNo) || '';
        return { item, originalIndex, outlet, alias, pickupDate };
      })
      .filter(({ item, outlet, alias }) => {
        if (statusFilter === 'delivered' && item.state !== 'delivered') return false;
        if (statusFilter === 'in_transit' && item.state !== 'in_transit') return false;
        if (statusFilter === 'stuck' && !isShipmentStuck(item, stuckDaysThreshold)) return false;
        if (statusFilter === 'verification_required' && item.state !== 'verification_required') {
          return false;
        }
        if (statusFilter === 'not_found' && item.state !== 'not_found') return false;
        if (
          statusFilter === 'issue' &&
          item.state !== 'returned' &&
          item.state !== 'void' &&
          item.state !== 'error'
        ) {
          return false;
        }
        if (statusFilter === 'returned' && item.state !== 'returned') {
          return false;
        }
        if (
          statusFilter === 'returned_pending' &&
          (item.state !== 'returned' || item.returnPickedUp)
        ) {
          return false;
        }
        if (outletFilter === '__unknown__' && outlet !== '') return false;
        if (outletFilter !== 'all' && outletFilter !== '__unknown__' && outlet !== outletFilter) {
          return false;
        }
        if (!query) return true;
        const haystack = [
          item.waybillNo,
          item.note || '',
          outlet,
          alias,
          item.originCity,
          item.destinationCity,
          item.stateLabel,
          item.latestStatus,
          item.latestDescription,
          item.latestNetwork,
          item.errorMessage,
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(query);
      });

    if (sortBy === 'status') {
      list.sort((a, b) => {
        const diff = getStateSortWeight(a.item.state) - getStateSortWeight(b.item.state);
        return diff !== 0 ? diff : a.originalIndex - b.originalIndex;
      });
    } else if (sortBy === 'waybill') {
      list.sort((a, b) => a.item.waybillNo.localeCompare(b.item.waybillNo));
    } else if (sortBy === 'outlet') {
      list.sort((a, b) => {
        const oa = a.outlet || 'ZZZZZZ';
        const ob = b.outlet || 'ZZZZZZ';
        const diff = oa.localeCompare(ob);
        return diff !== 0 ? diff : a.originalIndex - b.originalIndex;
      });
    } else if (sortBy === 'pickupDate') {
      list.sort((a, b) => (b.pickupDate || '').localeCompare(a.pickupDate || ''));
    } else if (sortBy === 'latest') {
      list.sort((a, b) => {
        const ta = a.item.latestTime ? Date.parse(a.item.latestTime.replace(' ', 'T')) || 0 : 0;
        const tb = b.item.latestTime ? Date.parse(b.item.latestTime.replace(' ', 'T')) || 0 : 0;
        return tb - ta;
      });
    }

    return list.map((entry) => entry.item);
  }, [
    dateFilteredResults,
    outletByWaybill,
    pickupDateByWaybill,
    outletConfigs,
    statusFilter,
    outletFilter,
    stuckDaysThreshold,
    searchQuery,
    sortBy,
  ]);

  function saveBatchToHistory(
    batchResults: TrackingResult[],
    batchType: SearchType,
    batchLang: TrackingLang
  ) {
    if (batchResults.length === 0) return;
    const stats = summarizeResults(batchResults, stuckDaysThreshold);
    const entry: HistoryBatch = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
      searchType: batchType,
      lang: batchLang,
      ...stats,
      waybillNos: batchResults.map((item) => item.waybillNo),
      results: batchResults,
    };
    setHistory((prev) => [entry, ...prev].slice(0, 20));
  }

  async function runBulkTracking(
    waybillNos: string[],
    targetSearchType: SearchType,
    targetLang: TrackingLang,
    options?: {
      mergeIntoExisting?: boolean;
      recordHistory?: boolean;
      notesByWaybill?: Record<string, string>;
    }
  ) {
    if (waybillNos.length === 0) return;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setRequestError('');
    setIsTracking(true);
    setProgressDone(0);
    setProgressTotal(waybillNos.length);

    const existingMap = new Map(results.map((item) => [item.waybillNo, item]));
    const incomingNotes = options?.notesByWaybill || {};
    const merge = Boolean(options?.mergeIntoExisting);

    let workingMap = new Map<string, TrackingResult>();
    if (merge) {
      workingMap = new Map(existingMap);
    } else {
      setStatusFilter('all');
      setOutletFilter('all');
      setDatePreset('all');
      setSearchQuery('');
      setSelectedWaybill(null);
    }

    for (const code of waybillNos) {
      const prior = existingMap.get(code);
      const preservedNote = incomingNotes[code] || prior?.note || '';
      workingMap.set(
        code,
        prior
          ? {
              ...prior,
              note: preservedNote,
              state: 'pending',
              stateLabel: 'Menunggu',
              errorMessage: '',
            }
          : createPendingResult(code, targetSearchType, preservedNote)
      );
    }

    setResults(Array.from(workingMap.values()));

    let completed = 0;
    const touchedItems: TrackingResult[] = [];

    try {
      for (let i = 0; i < waybillNos.length; i += CLIENT_CHUNK_SIZE) {
        if (controller.signal.aborted) break;

        const chunk = waybillNos.slice(i, i + CLIENT_CHUNK_SIZE);
        for (const code of chunk) {
          const current = workingMap.get(code);
          if (current) {
            workingMap.set(code, {
              ...current,
              state: 'loading',
              stateLabel: 'Mengecek...',
            });
          }
        }
        setResults(Array.from(workingMap.values()));

        const response = await fetch('/api/jtcargo/track', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            waybillNos: chunk,
            searchType: targetSearchType,
            lang: targetLang,
            defaultValidateCode:
              autoValidate && defaultValidateCode ? defaultValidateCode : undefined,
            defaultValidateCodes:
              autoValidate && parsedValidateCodes.length > 0
                ? parsedValidateCodes
                : undefined,
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          const errPayload = (await response.json().catch(() => null)) as {
            error?: string;
          } | null;
          const message = errPayload?.error || `Permintaan gagal (HTTP ${response.status}).`;
          for (const code of chunk) {
            const existing = workingMap.get(code) || createPendingResult(code, targetSearchType);
            const updated: TrackingResult = {
              ...existing,
              state: 'error',
              stateLabel: 'Gagal Cek',
              errorMessage: message,
              checkedAt: new Date().toISOString(),
            };
            workingMap.set(code, updated);
            touchedItems.push(updated);
          }
          setRequestError(message);
        } else {
          const data = (await response.json()) as { results?: TrackingResult[] };
          const returned = Array.isArray(data.results) ? data.results : [];
          for (const item of returned) {
            const prior = workingMap.get(item.waybillNo);
            const enriched: TrackingResult = {
              ...item,
              note: incomingNotes[item.waybillNo] || prior?.note || '',
              returnPickedUp: prior?.returnPickedUp || false,
              returnPickedUpAt: prior?.returnPickedUpAt || '',
              pickupOutlet: extractPickupOutlet(item),
              pickupDate: extractPickupDate(item),
              outletPhone: extractOutletPhone(item),
            };
            workingMap.set(item.waybillNo, enriched);
            touchedItems.push(enriched);
          }
          for (const code of chunk) {
            const current = workingMap.get(code);
            if (current && current.state === 'loading') {
              const fallback: TrackingResult = {
                ...current,
                state: 'not_found',
                stateLabel: 'Tidak Ditemukan',
                errorMessage: 'Tidak ada data yang dikembalikan oleh server J&T Cargo.',
                checkedAt: new Date().toISOString(),
              };
              workingMap.set(code, fallback);
              touchedItems.push(fallback);
            }
          }
        }

        completed += chunk.length;
        setProgressDone(completed);
        setResults(Array.from(workingMap.values()));
      }

      if (!controller.signal.aborted) {
        if (options?.recordHistory !== false) {
          saveBatchToHistory(touchedItems, targetSearchType, targetLang);
        }
        if (user && touchedItems.length > 0) {
          void upsertShipmentsBatch(
            user.uid,
            touchedItems,
            syncedDocIdsRef.current,
            deriveShipmentMeta
          ).catch(() => {
            setCloudError('Sebagian data belum tersimpan ke cloud.');
          });
        }
        showNotice(`Selesai mengecek ${touchedItems.length} resi.`);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        const snapshot = Array.from(workingMap.values()).map((item) =>
          item.state === 'loading' || item.state === 'pending'
            ? {
                ...item,
                state: 'error' as const,
                stateLabel: 'Dihentikan',
                errorMessage: 'Pengecekan dihentikan oleh pengguna.',
              }
            : item
        );
        setResults(snapshot);
        showNotice('Pengecekan dihentikan.');
      } else {
        setRequestError(
          err instanceof Error ? err.message : 'Tidak dapat terhubung ke server pelacakan.'
        );
      }
    } finally {
      setIsTracking(false);
      abortControllerRef.current = null;
    }
  }

  function handleStartTracking() {
    if (parsedInput.unique.length === 0) {
      setRequestError('Tempel atau masukkan minimal 1 nomor resi terlebih dahulu.');
      return;
    }
    void runBulkTracking(parsedInput.unique, searchType, lang, {
      mergeIntoExisting: mergeIntoRecap && results.length > 0,
      recordHistory: true,
      notesByWaybill: parsedInput.notesByWaybill,
    });
  }

  function handleStopTracking() {
    abortControllerRef.current?.abort();
  }

  function handleFileImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      if (!content.trim()) return;
      const nextRaw = rawInput.trim() ? `${rawInput.trim()}\n${content}` : content;
      setRawInput(nextRaw);
      const parsed = parseWaybillInput(nextRaw);
      showNotice(`File dimuat. Total ${parsed.unique.length} resi unik siap dicek.`);
    };
    reader.readAsText(file);
    event.target.value = '';
  }

  function handleClearInput() {
    setRawInput('');
    setRequestError('');
  }

  function handleRecheckSingle(waybillNo: string) {
    void runBulkTracking([waybillNo], searchType, lang, {
      mergeIntoExisting: true,
      recordHistory: false,
    });
  }

  function handleRecheckUnfinished() {
    const targets = activeOutletResults
      .filter((item) => item.state !== 'delivered')
      .map((item) => item.waybillNo);
    if (targets.length === 0) return;
    void runBulkTracking(targets, searchType, lang, {
      mergeIntoExisting: true,
      recordHistory: true,
    });
  }

  function handleCheckSubWaybill(subWaybillNo: string) {
    const exists = results.some((item) => item.waybillNo === subWaybillNo);
    setSelectedWaybill(subWaybillNo);
    if (!exists) {
      void runBulkTracking([subWaybillNo], '1', lang, {
        mergeIntoExisting: true,
        recordHistory: false,
      });
    }
  }

  async function handleSaveNote(waybillNo: string, note: string) {
    setResults((prev) =>
      prev.map((item) => (item.waybillNo === waybillNo ? { ...item, note } : item))
    );
    if (user && syncedDocIdsRef.current.has(waybillNo)) {
      try {
        await updateShipmentNote(user.uid, waybillNo, note);
      } catch {
        setCloudError('Gagal menyimpan catatan ke cloud.');
      }
    }
  }

  async function handleToggleReturnPickedUp(waybillNo: string, pickedUp: boolean) {
    const pickedUpAt = pickedUp ? new Date().toISOString() : '';
    setResults((prev) =>
      prev.map((item) =>
        item.waybillNo === waybillNo
          ? { ...item, returnPickedUp: pickedUp, returnPickedUpAt: pickedUpAt }
          : item
      )
    );
    if (user && syncedDocIdsRef.current.has(waybillNo)) {
      try {
        await updateShipmentReturnStatus(user.uid, waybillNo, pickedUp, pickedUpAt);
      } catch {
        setCloudError('Gagal menyimpan status pengambilan retur ke cloud.');
      }
    }
    showNotice(
      pickedUp
        ? `Resi ${waybillNo} ditandai retur sudah diambil.`
        : `Tanda retur sudah diambil dibatalkan untuk ${waybillNo}.`
    );
  }

  function openPrintFailed(outletCode = 'all') {
    setPrintInitialOutlet(outletCode || 'all');
    setPrintModalOpen(true);
  }

  async function handleDeleteShipment(waybillNo: string) {
    setResults((prev) => prev.filter((item) => item.waybillNo !== waybillNo));
    if (selectedWaybill === waybillNo) setSelectedWaybill(null);
    if (user && syncedDocIdsRef.current.has(waybillNo)) {
      try {
        await deleteUserShipment(user.uid, waybillNo);
        syncedDocIdsRef.current.delete(waybillNo);
      } catch {
        setCloudError('Gagal menghapus resi dari cloud.');
      }
    }
    showNotice(`Resi ${waybillNo} dihapus dari rekap.`);
  }

  async function handleClearAllData() {
    setClearingAll(true);
    setCloudError('');
    try {
      abortControllerRef.current?.abort();
      setIsTracking(false);
      if (user) {
        await deleteAllUserShipments(user.uid);
        syncedDocIdsRef.current.clear();
      }
      setResults([]);
      setHistory([]);
      setRawInput('');
      setPendingLocalUploadCount(0);
      setStatusFilter('all');
      setOutletFilter('all');
      setDatePreset('all');
      setDateFrom('');
      setDateTo('');
      setSearchQuery('');
      setSelectedWaybill(null);
      setPrintModalOpen(false);
      try {
        window.localStorage.removeItem('jtcargo_saved_shipments_v1');
        window.localStorage.removeItem('jtcargo_bulk_history_v1');
      } catch {
        // Ignore storage errors
      }
      setClearConfirmOpen(false);
      showNotice(
        user
          ? 'Semua data resi dan riwayat (lokal & cloud) berhasil dihapus. Alias gerai dan kode validasi tetap tersimpan.'
          : 'Semua data resi dan riwayat lokal berhasil dihapus. Alias gerai dan kode validasi tetap tersimpan.'
      );
    } catch {
      setCloudError('Sebagian data di cloud gagal dihapus. Coba lagi.');
    } finally {
      setClearingAll(false);
    }
  }

  async function handleSaveOutletConfig(config: OutletConfig) {
    const code = config.code.toUpperCase();
    const normalized: OutletConfig = { ...config, code };
    setOutletConfigs((prev) => ({ ...prev, [code]: normalized }));
    if (user) {
      try {
        await saveUserOutlet(user.uid, normalized);
      } catch {
        setCloudError('Gagal menyimpan alias gerai ke cloud.');
      }
    }
  }

  async function handleValidateWaybill(
    waybillNo: string,
    code: string
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      const response = await fetch('/api/jtcargo/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          waybillNo,
          validateCode: code,
          searchType,
          lang,
        }),
      });
      const payload = (await response.json().catch(() => null)) as {
        verified?: boolean;
        result?: TrackingResult;
        error?: string;
      } | null;

      if (!response.ok || !payload?.verified || !payload.result) {
        return {
          ok: false,
          error: payload?.error || 'Kode verifikasi tidak valid.',
        };
      }

      const prior = results.find((item) => item.waybillNo === waybillNo);
      const enriched: TrackingResult = {
        ...payload.result,
        note: prior?.note || '',
        returnPickedUp: prior?.returnPickedUp || false,
        returnPickedUpAt: prior?.returnPickedUpAt || '',
        pickupOutlet: extractPickupOutlet(payload.result),
        pickupDate: extractPickupDate(payload.result),
        outletPhone: extractOutletPhone(payload.result),
      };

      setResults((prev) =>
        prev.map((item) => (item.waybillNo === waybillNo ? enriched : item))
      );

      if (user) {
        void upsertShipmentsBatch(
          user.uid,
          [enriched],
          syncedDocIdsRef.current,
          deriveShipmentMeta
        ).catch(() => {});
      }

      showNotice(`Verifikasi berhasil untuk resi ${waybillNo}.`);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Gagal menghubungi server verifikasi.' };
    }
  }

  async function handleCopyWaybill(waybillNo: string) {
    try {
      await navigator.clipboard.writeText(waybillNo);
      setCopiedWaybill(waybillNo);
      window.setTimeout(() => setCopiedWaybill(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  }

  async function handleCopySummary() {
    if (filteredResults.length === 0) return;
    try {
      await navigator.clipboard.writeText(
        buildSummaryText(filteredResults, outletConfigs, stuckDaysThreshold)
      );
      setCopiedSummary(true);
      showNotice(`Ringkasan ${filteredResults.length} resi disalin.`);
      window.setTimeout(() => setCopiedSummary(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  }

  function handleExportCsv() {
    const target = filteredResults.length > 0 ? filteredResults : dateFilteredResults;
    if (target.length === 0) return;
    const prefix =
      outletFilter !== 'all' && outletFilter !== '__unknown__'
        ? `cek-resi-zamzam-cargo-${outletFilter.toLowerCase()}`
        : 'cek-resi-zamzam-cargo';
    downloadCsvFile(target, prefix, outletConfigs, stuckDaysThreshold);
    showNotice(`Mengunduh CSV berisi ${target.length} resi.`);
  }

  function handleExportExcel() {
    const target = filteredResults.length > 0 ? filteredResults : dateFilteredResults;
    if (target.length === 0) return;
    const targetOutlets = summarizeByOutlet(
      target,
      outletByWaybill,
      outletConfigs,
      stuckDaysThreshold
    );
    const prefix =
      outletFilter !== 'all' && outletFilter !== '__unknown__'
        ? `rekap-zamzam-cargo-${outletFilter.toLowerCase()}`
        : 'rekap-zamzam-cargo';
    downloadExcelWorkbook(target, targetOutlets, outletConfigs, stuckDaysThreshold, prefix);
    showNotice(`Mengunduh Excel (.xlsx) berisi 2 sheet (${target.length} resi).`);
  }

  function handleRestoreBatch(batch: HistoryBatch) {
    setSearchType(batch.searchType);
    setLang(batch.lang);
    setRawInput(batch.waybillNos.join('\n'));
    setResults(batch.results);
    setStatusFilter('all');
    setOutletFilter('all');
    setDatePreset('all');
    setSearchQuery('');
    setSelectedWaybill(null);
    setActiveView('shipments');
    showNotice(`Menampilkan riwayat ${batch.totalCount} resi.`);
  }

  function handleRecheckBatch(batch: HistoryBatch) {
    setSearchType(batch.searchType);
    setLang(batch.lang);
    setRawInput(batch.waybillNos.join('\n'));
    setActiveView('track');
    void runBulkTracking(batch.waybillNos, batch.searchType, batch.lang, {
      mergeIntoExisting: mergeIntoRecap,
      recordHistory: true,
    });
  }

  function handleDeleteBatch(id: string) {
    setHistory((prev) => prev.filter((item) => item.id !== id));
  }

  function handleClearHistory() {
    setHistory([]);
    showNotice('Semua riwayat lokal dihapus.');
  }

  const progressPercent =
    progressTotal > 0 ? Math.min(100, Math.round((progressDone / progressTotal) * 100)) : 0;
  const unfinishedCount = activeOutletResults.filter((item) => item.state !== 'delivered').length;

  const printFailedCount = useMemo(
    () =>
      dateFilteredResults.filter(
        (item) =>
          item.state === 'void' ||
          item.state === 'error' ||
          (item.state === 'returned' && !item.returnPickedUp)
      ).length,
    [dateFilteredResults]
  );

  const summaryMetrics: { key: StatusFilter; label: string; value: number; tone: string }[] = [
    { key: 'all', label: 'Total Resi', value: summary.totalCount, tone: 'text-slate-900' },
    { key: 'delivered', label: 'Terkirim', value: summary.deliveredCount, tone: 'text-emerald-700' },
    { key: 'in_transit', label: 'Perjalanan', value: summary.inTransitCount, tone: 'text-sky-700' },
    { key: 'stuck', label: `Stuck ≥${stuckDaysThreshold}h`, value: summary.stuckCount, tone: 'text-orange-700' },
    { key: 'issue', label: 'Gagal / Retur', value: summary.issueCount, tone: 'text-red-700' },
    { key: 'verification_required', label: 'Verifikasi', value: summary.verificationCount, tone: 'text-amber-700' },
    { key: 'not_found', label: 'Kosong', value: summary.notFoundCount, tone: 'text-slate-600' },
  ];

  const filterButtons: { key: StatusFilter; label: string }[] = [
    { key: 'all', label: 'Semua' },
    { key: 'delivered', label: 'Terkirim' },
    { key: 'in_transit', label: 'Proses' },
    { key: 'stuck', label: 'Stuck' },
    { key: 'issue', label: 'Gagal' },
    { key: 'returned', label: 'Retur' },
    { key: 'returned_pending', label: 'Retur Blm Diambil' },
    { key: 'verification_required', label: 'Verifikasi' },
    { key: 'not_found', label: 'Kosong' },
  ];

  const datePresetButtons: { key: DatePreset; label: string }[] = [
    { key: 'all', label: 'Semua Tanggal' },
    { key: 'today', label: 'Hari Ini' },
    { key: '7d', label: '7 Hari' },
    { key: '30d', label: '30 Hari' },
    { key: 'month', label: 'Bulan Ini' },
    { key: 'custom', label: 'Pilih Rentang' },
  ];

  function renderDateFilterBar() {
    if (results.length === 0) return null;
    return (
      <section
        aria-label="Filter tanggal drop"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 sm:px-5"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
            <Calendar className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            Tanggal drop:
          </span>
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {datePresetButtons.map((btn) => (
              <button
                key={btn.key}
                type="button"
                onClick={() => setDatePreset(btn.key)}
                className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  datePreset === btn.key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        {datePreset === 'custom' ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Tanggal mulai"
              className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-800 focus:border-brand-600 focus:outline-none"
            />
            <span className="text-slate-400">s/d</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Tanggal akhir"
              className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-800 focus:border-brand-600 focus:outline-none"
            />
          </div>
        ) : (
          <span className="text-xs text-slate-500 tabular-nums">
            {dateFilteredResults.length} dari {results.length} resi
          </span>
        )}
      </section>
    );
  }

  function renderBulkInputCard() {
    return (
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Input Nomor Resi Massal</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Mendukung hingga {MAX_WAYBILLS_PER_BATCH} resi atau tempel 2 kolom Excel{' '}
              <span className="whitespace-nowrap font-mono text-[11px] text-slate-700">
                (Resi [TAB] Catatan)
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div
              role="group"
              aria-label="Mode pencarian"
              className="inline-flex rounded-lg bg-slate-100 p-1"
            >
              <button
                type="button"
                onClick={() => setSearchType('1')}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  searchType === '1'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Nomor Resi
              </button>
              <button
                type="button"
                onClick={() => setSearchType('2')}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  searchType === '2'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ID Pesanan
              </button>
            </div>

            <label className="sr-only" htmlFor="lang-select">
              Bahasa status pelacakan
            </label>
            <select
              id="lang-select"
              value={lang}
              onChange={(e) => {
                const nextLang = e.target.value as TrackingLang;
                setLang(nextLang);
                void persistPrefsIfSignedIn({ lang: nextLang });
              }}
              className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20"
            >
              <option value="ID">Bahasa: ID</option>
              <option value="EN">Bahasa: EN</option>
              <option value="CN">Bahasa: CN</option>
            </select>

            <div className="inline-flex min-h-[36px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={autoValidate}
                  onChange={(e) => {
                    setAutoValidate(e.target.checked);
                    void persistPrefsIfSignedIn({ autoValidate: e.target.checked });
                  }}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                />
                Auto 4-digit
              </label>
              <input
                type="text"
                inputMode="text"
                maxLength={64}
                value={validateCodesInput}
                disabled={!autoValidate}
                onChange={(e) => {
                  const clean = e.target.value.replace(/[^\d,\s]/g, '');
                  setValidateCodesInput(clean);
                }}
                onBlur={() => {
                  const list = parseValidateCodesList(validateCodesInput);
                  const normalized = list.join(', ');
                  setValidateCodesInput(normalized);
                  void persistPrefsIfSignedIn({
                    defaultValidateCode: list[0] || '',
                    validateCodes: list.join(','),
                  });
                }}
                placeholder="5452, 4775, 3479"
                title="Urutan kode 4 digit yang dicoba otomatis (pisahkan dengan koma)"
                aria-label="Daftar kode verifikasi 4 digit otomatis"
                className="w-40 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-semibold tracking-wider text-slate-900 tabular-nums focus:border-brand-600 focus:bg-white focus:outline-none disabled:opacity-45"
              />
            </div>
          </div>
        </div>

        <div className="p-5">
          <label htmlFor="bulk-waybill-input" className="sr-only">
            Daftar nomor resi J&amp;T Cargo
          </label>
          <textarea
            id="bulk-waybill-input"
            value={rawInput}
            onChange={(e) => {
              setRawInput(e.target.value);
              if (requestError) setRequestError('');
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !isTracking) {
                e.preventDefault();
                handleStartTracking();
              }
            }}
            rows={6}
            placeholder={
              searchType === '1'
                ? 'Tempel daftar nomor resi (satu per baris, koma, spasi, atau 2 kolom dari Excel)...\n200123456789\tToko Maju - INV 01\n200987654321\tPak Budi'
                : 'Tempel daftar ID pesanan pelanggan...'
            }
            className="w-full resize-y rounded-lg border border-slate-300 bg-slate-50/50 px-4 py-3 font-mono text-sm leading-relaxed text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/20"
          />

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
              <span className="font-semibold text-slate-900 tabular-nums">
                {parsedInput.unique.length} resi unik terdeteksi
              </span>
              {parsedInput.hasNotes ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-brand-700">Catatan 2-kolom aktif</span>
                </>
              ) : null}
              <span aria-hidden="true">·</span>
              <span>Maks. {MAX_WAYBILLS_PER_BATCH} / batch</span>
              {parsedInput.duplicatesRemoved > 0 ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {parsedInput.duplicatesRemoved} duplikat dibuang
                  </span>
                </>
              ) : null}
              {results.length > 0 ? (
                <>
                  <span aria-hidden="true">·</span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={mergeIntoRecap}
                      onChange={(e) => setMergeIntoRecap(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                    />
                    Gabung ke rekap ({results.length})
                  </label>
                </>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.csv,text/plain,text/csv"
                onChange={handleFileImport}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isTracking}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                Impor TXT/CSV
              </button>

              {rawInput ? (
                <button
                  type="button"
                  onClick={handleClearInput}
                  disabled={isTracking}
                  className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Bersihkan
                </button>
              ) : null}

              {isTracking ? (
                <button
                  type="button"
                  onClick={handleStopTracking}
                  className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-slate-900 px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800"
                >
                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  Hentikan
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStartTracking}
                  disabled={parsedInput.unique.length === 0}
                  className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-brand-600 px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                >
                  <Search className="h-4 w-4" aria-hidden="true" />
                  Cek Semua Resi
                  {parsedInput.unique.length > 0 ? (
                    <span className="font-mono tabular-nums">({parsedInput.unique.length})</span>
                  ) : null}
                </button>
              )}
            </div>
          </div>

          {requestError ? (
            <p role="alert" className="mt-3 text-xs font-medium text-red-700">
              {requestError}
            </p>
          ) : null}

          {isTracking ? (
            <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-4">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Memeriksa status pelacakan dari J&amp;T Cargo...</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {progressDone} / {progressTotal} ({progressPercent}%)
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full bg-brand-600 transition-[width] duration-200 ease-out"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          ) : null}
        </div>
      </section>
    );
  }

  function renderShipmentsTable() {
    if (results.length === 0) {
      return (
        <section className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
          <h2 className="text-sm font-semibold text-slate-900">Belum ada data resi tersimpan</h2>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
            Mulai dengan menempel nomor resi pada menu Cek Resi Massal untuk membangun daftar pengiriman dan rekap per gerai Anda.
          </p>
          <button
            type="button"
            onClick={() => setActiveView('track')}
            className="mt-4 inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-700"
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            Buka Cek Resi Massal
          </button>
        </section>
      );
    }

    return (
      <div className="space-y-4">
        <section
          aria-label="Ringkasan status pelacakan"
          className="grid grid-cols-2 divide-x divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-4 lg:grid-cols-7 lg:divide-y-0"
        >
          {summaryMetrics.map((metric) => {
            const isActive = statusFilter === metric.key;
            return (
              <button
                key={metric.key}
                type="button"
                onClick={() => setStatusFilter(metric.key)}
                className={`px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-brand-600 ${
                  isActive ? 'bg-slate-50' : 'hover:bg-slate-50/70'
                }`}
              >
                <p className="truncate text-xs font-medium text-slate-500">
                  {metric.label}
                  {outletFilter !== 'all' ? (
                    <span className="ml-1 font-mono text-[11px] text-slate-400">
                      · {outletFilter === '__unknown__' ? 'Tanpa' : outletFilter}
                    </span>
                  ) : null}
                </p>
                <p className={`mt-1 font-mono text-xl font-semibold tabular-nums ${metric.tone}`}>
                  {metric.value}
                </p>
              </button>
            );
          })}
        </section>

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          {outletCounts.items.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50/60 px-4 py-2.5 sm:px-5">
              <span className="mr-1 text-xs font-medium text-slate-500 whitespace-nowrap">
                Filter gerai:
              </span>
              <button
                type="button"
                onClick={() => setOutletFilter('all')}
                className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  outletFilter === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                Semua ({dateFilteredResults.length})
              </button>
              {outletCounts.items.map(({ code, alias, count }) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setOutletFilter((prev) => (prev === code ? 'all' : code))}
                  className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    outletFilter === code
                      ? 'bg-brand-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-800 hover:border-brand-600 hover:text-brand-700'
                  }`}
                >
                  <span className="font-mono">{code}</span>
                  {alias ? <span className="ml-1 opacity-85">{alias}</span> : null}
                  <span className="ml-1 font-mono tabular-nums opacity-75">({count})</span>
                </button>
              ))}
              {outletCounts.unknownCount > 0 ? (
                <button
                  type="button"
                  onClick={() =>
                    setOutletFilter((prev) => (prev === '__unknown__' ? 'all' : '__unknown__'))
                  }
                  className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    outletFilter === '__unknown__'
                      ? 'bg-slate-700 text-white'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Tanpa Gerai{' '}
                  <span className="ml-0.5 font-mono tabular-nums opacity-80">
                    ({outletCounts.unknownCount})
                  </span>
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari resi, catatan, gerai, kota..."
                  className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50/60 py-1.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/20 sm:w-64"
                />
              </div>

              <div
                role="group"
                aria-label="Filter status hasil"
                className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1"
              >
                {filterButtons.map((btn) => (
                  <button
                    key={btn.key}
                    type="button"
                    onClick={() => setStatusFilter(btn.key)}
                    className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      statusFilter === btn.key
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="sort-select">
                Urutkan hasil
              </label>
              <select
                id="sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-brand-600 focus:outline-none"
              >
                <option value="input">Urutkan: Input</option>
                <option value="outlet">Urutkan: Gerai Drop</option>
                <option value="pickupDate">Urutkan: Tanggal Drop</option>
                <option value="status">Urutkan: Status</option>
                <option value="latest">Urutkan: Scan Terbaru</option>
                <option value="waybill">Urutkan: No. Resi</option>
              </select>

              {unfinishedCount > 0 && !isTracking ? (
                <button
                  type="button"
                  onClick={handleRecheckUnfinished}
                  className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Cek Ulang ({unfinishedCount})
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => void handleCopySummary()}
                className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                {copiedSummary ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {copiedSummary ? 'Tersalin' : 'Salin'}
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                CSV
              </button>

              <button
                type="button"
                onClick={() => openPrintFailed(outletFilter)}
                className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                Cetak Gagal
              </button>

              {results.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setClearConfirmOpen(true)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Hapus Semua
                </button>
              ) : null}
            </div>
          </div>

          {/* Mobile Android card list */}
          <div className="divide-y divide-slate-100 md:hidden">
            {filteredResults.length === 0 ? (
              <div className="px-4 py-12 text-center text-sm text-slate-500">
                Tidak ada hasil yang cocok dengan filter saat ini.
              </div>
            ) : (
              filteredResults.map((item, idx) => {
                const isLoading = item.state === 'loading';
                const isPending = item.state === 'pending';
                const outletCode = outletByWaybill.get(item.waybillNo) || '';
                const outletCfg = outletCode ? outletConfigs[outletCode] : undefined;
                const pDate = pickupDateByWaybill.get(item.waybillNo) || '';
                const stuck = isShipmentStuck(item, stuckDaysThreshold);
                const daysSince = getDaysSinceLastScan(item);
                const phone = outletCfg?.phone || extractOutletPhone(item);
                const waUrl =
                  stuck && phone
                    ? buildWhatsAppUrl(
                        phone,
                        buildFollowUpMessage(
                          item,
                          getOutletDisplayName(outletCode, outletConfigs),
                          daysSince
                        )
                      )
                    : '';

                return (
                  <div
                    key={item.waybillNo}
                    onClick={() => {
                      if (!isPending) setSelectedWaybill(item.waybillNo);
                    }}
                    className={`p-4 transition-colors ${
                      isPending
                        ? 'text-slate-400'
                        : stuck
                          ? 'bg-orange-50/40 active:bg-orange-50'
                          : 'bg-white active:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                            #{idx + 1}
                          </span>
                          <span className="truncate font-mono text-sm font-bold text-slate-900 tabular-nums">
                            {item.waybillNo}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleCopyWaybill(item.waybillNo);
                            }}
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 active:bg-slate-200 active:text-slate-800"
                            aria-label={`Salin ${item.waybillNo}`}
                          >
                            {copiedWaybill === item.waybillNo ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                        {item.note ? (
                          <p className="mt-0.5 truncate text-xs font-medium text-slate-700">
                            {item.note}
                          </p>
                        ) : null}
                      </div>

                      <div className="shrink-0 text-right">
                        {isLoading ? (
                          <span className="inline-block h-4 w-16 animate-pulse rounded bg-slate-200" />
                        ) : (
                          <>
                            <span className={`text-xs font-semibold ${getStateToneClass(item.state)}`}>
                              {item.stateLabel}
                            </span>
                            {stuck && daysSince !== null ? (
                              <p className="mt-0.5 text-[10px] font-semibold text-orange-700 tabular-nums">
                                Stuck {daysSince}h
                              </p>
                            ) : null}
                          </>
                        )}
                      </div>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                      {outletCode ? (
                        <span className="font-medium text-slate-800">
                          <span className="font-mono">{outletCode}</span>
                          {outletCfg?.alias ? (
                            <span className="ml-1 font-normal text-slate-500">
                              {outletCfg.alias}
                            </span>
                          ) : null}
                        </span>
                      ) : null}
                      {pDate ? (
                        <span className="font-mono text-slate-500 tabular-nums">
                          {formatDateOnly(pDate)}
                        </span>
                      ) : null}
                      {item.originCity || item.destinationCity ? (
                        <span className="inline-flex items-center gap-1">
                          <span>{item.originCity || '—'}</span>
                          <ArrowRight className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                          <span>{item.destinationCity || '—'}</span>
                        </span>
                      ) : null}
                    </div>

                    {!isLoading ? (
                      <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600">
                        {item.latestDescription ||
                          item.errorMessage ||
                          item.latestNetwork ||
                          (isPending ? 'Menunggu antrean pelacakan' : '—')}
                      </p>
                    ) : null}

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.state === 'returned' || item.returnPickedUp ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleToggleReturnPickedUp(
                                item.waybillNo,
                                !item.returnPickedUp
                              );
                            }}
                            className={`inline-flex min-h-[32px] items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                              item.returnPickedUp
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : 'border-red-200 bg-red-50 text-red-700'
                            }`}
                          >
                            <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            {item.returnPickedUp ? 'Retur diambil' : 'Tandai diambil'}
                          </button>
                        ) : null}
                        {waUrl ? (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800"
                          >
                            <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            Follow-Up WA
                          </a>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-2">
                        {item.latestTime && !isLoading ? (
                          <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                            {formatTimestamp(item.latestTime)}
                          </span>
                        ) : null}
                        <button
                          type="button"
                          disabled={isPending || isLoading}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedWaybill(item.waybillNo);
                          }}
                          className={`min-h-[32px] whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold disabled:opacity-40 ${
                            item.state === 'verification_required'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-brand-50 text-brand-700'
                          }`}
                        >
                          {item.state === 'verification_required' ? 'Verifikasi' : 'Detail'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop & tablet table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[1040px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                  <th className="w-11 px-3 py-3 text-right">No</th>
                  <th className="px-4 py-3">Nomor Resi &amp; Catatan</th>
                  <th className="w-36 px-3 py-3">Gerai Drop</th>
                  <th className="w-28 px-3 py-3">Tgl Drop</th>
                  <th className="px-3 py-3">Rute</th>
                  <th className="w-36 px-3 py-3">Status</th>
                  <th className="w-36 px-3 py-3">Waktu Scan</th>
                  <th className="px-3 py-3">Detail Terakhir</th>
                  <th className="w-28 px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredResults.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-12 text-center text-sm text-slate-500">
                      Tidak ada hasil yang cocok dengan filter saat ini.
                    </td>
                  </tr>
                ) : (
                  filteredResults.map((item, idx) => {
                    const isLoading = item.state === 'loading';
                    const isPending = item.state === 'pending';
                    const outletCode = outletByWaybill.get(item.waybillNo) || '';
                    const outletCfg = outletCode ? outletConfigs[outletCode] : undefined;
                    const pDate = pickupDateByWaybill.get(item.waybillNo) || '';
                    const stuck = isShipmentStuck(item, stuckDaysThreshold);
                    const daysSince = getDaysSinceLastScan(item);
                    const phone = outletCfg?.phone || extractOutletPhone(item);
                    const waUrl =
                      stuck && phone
                        ? buildWhatsAppUrl(
                            phone,
                            buildFollowUpMessage(
                              item,
                              getOutletDisplayName(outletCode, outletConfigs),
                              daysSince
                            )
                          )
                        : '';

                    return (
                      <tr
                        key={item.waybillNo}
                        onClick={() => {
                          if (!isPending) setSelectedWaybill(item.waybillNo);
                        }}
                        className={`transition-colors ${
                          isPending
                            ? 'text-slate-400'
                            : stuck
                              ? 'cursor-pointer bg-orange-50/35 hover:bg-orange-50/70'
                              : 'cursor-pointer hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="px-3 py-3 text-right font-mono text-xs text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>

                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                              {item.waybillNo}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleCopyWaybill(item.waybillNo);
                              }}
                              className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-800"
                              aria-label={`Salin ${item.waybillNo}`}
                              title="Salin nomor resi"
                            >
                              {copiedWaybill === item.waybillNo ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                          {item.note ? (
                            <p className="mt-0.5 max-w-[230px] truncate text-xs font-medium text-slate-700">
                              {item.note}
                            </p>
                          ) : item.subWaybills.length > 0 ? (
                            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                              {item.subWaybills.length} sub-resi
                            </p>
                          ) : item.info?.expressTypeName ? (
                            <p className="mt-0.5 text-xs text-slate-500">
                              {item.info.expressTypeName}
                              {item.info.packageTotalWeight
                                ? ` · ${item.info.packageTotalWeight} kg`
                                : ''}
                            </p>
                          ) : null}
                        </td>

                        <td className="px-3 py-3 text-xs">
                          {isLoading ? (
                            <span className="inline-block h-3.5 w-16 animate-pulse rounded bg-slate-200" />
                          ) : outletCode ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOutletFilter((prev) =>
                                  prev === outletCode ? 'all' : outletCode
                                );
                              }}
                              className="text-left transition-colors hover:text-brand-700"
                            >
                              <span className="block font-mono font-medium text-slate-900">
                                {outletCode}
                              </span>
                              {outletCfg?.alias ? (
                                <span className="block max-w-[130px] truncate text-[11px] text-slate-500">
                                  {outletCfg.alias}
                                </span>
                              ) : null}
                            </button>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>

                        <td className="px-3 py-3 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {isLoading ? (
                            <span className="inline-block h-3.5 w-16 animate-pulse rounded bg-slate-200" />
                          ) : (
                            formatDateOnly(pDate)
                          )}
                        </td>

                        <td className="px-3 py-3 text-xs text-slate-700">
                          {isLoading ? (
                            <span className="inline-block h-3.5 w-24 animate-pulse rounded bg-slate-200" />
                          ) : item.originCity || item.destinationCity ? (
                            <span className="inline-flex items-center gap-1 whitespace-nowrap">
                              <span>{item.originCity || '—'}</span>
                              <ArrowRight className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                              <span>{item.destinationCity || '—'}</span>
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>

                        <td className="px-3 py-3">
                          {isLoading ? (
                            <span className="inline-block h-3.5 w-20 animate-pulse rounded bg-slate-200" />
                          ) : (
                            <div>
                              <span className={`text-xs font-semibold ${getStateToneClass(item.state)}`}>
                                {item.stateLabel}
                              </span>
                              {item.state === 'returned' || item.returnPickedUp ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleToggleReturnPickedUp(
                                      item.waybillNo,
                                      !item.returnPickedUp
                                    );
                                  }}
                                  className={`mt-1 inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-colors whitespace-nowrap ${
                                    item.returnPickedUp
                                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                      : 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                                  }`}
                                  title={
                                    item.returnPickedUp
                                      ? 'Klik untuk membatalkan tanda retur diambil'
                                      : 'Klik untuk menandai retur sudah diambil'
                                  }
                                >
                                  <PackageCheck className="h-3 w-3" aria-hidden="true" />
                                  {item.returnPickedUp ? 'Retur diambil' : 'Tandai diambil'}
                                </button>
                              ) : null}
                              {stuck && daysSince !== null ? (
                                <p className="mt-0.5 text-[11px] font-semibold text-orange-700 tabular-nums">
                                  Stuck {daysSince} hari
                                </p>
                              ) : null}
                            </div>
                          )}
                        </td>

                        <td className="px-3 py-3 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {isLoading ? (
                            <span className="inline-block h-3.5 w-24 animate-pulse rounded bg-slate-200" />
                          ) : (
                            formatTimestamp(item.latestTime)
                          )}
                        </td>

                        <td className="max-w-[280px] px-3 py-3 text-xs leading-relaxed text-slate-600">
                          {isLoading ? (
                            <span className="inline-block h-3.5 w-44 animate-pulse rounded bg-slate-200" />
                          ) : (
                            <p className="line-clamp-2">
                              {item.latestDescription ||
                                item.errorMessage ||
                                item.latestNetwork ||
                                (isPending ? 'Menunggu antrean pelacakan' : '—')}
                            </p>
                          )}
                        </td>

                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            {waUrl ? (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                title="Follow-up via WhatsApp"
                                aria-label={`Follow-up WA ${item.waybillNo}`}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-emerald-700 transition-colors hover:bg-emerald-50"
                              >
                                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              </a>
                            ) : null}
                            <button
                              type="button"
                              disabled={isPending || isLoading}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedWaybill(item.waybillNo);
                              }}
                              className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-40 ${
                                item.state === 'verification_required'
                                  ? 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                                  : 'text-brand-700 hover:bg-brand-50'
                              }`}
                            >
                              {item.state === 'verification_required' ? 'Verifikasi' : 'Detail'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F1F5F9] text-slate-900">
      <Sidebar
        activeView={activeView}
        onSelectView={setActiveView}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        shipmentCount={results.length}
        outletCount={allOutletSummaries.filter((o) => !o.isUnknown).length}
        stuckCount={globalStuckCount}
        historyCount={history.length}
        authReady={authReady}
        user={user}
        cloudLoading={cloudLoading}
        pendingLocalUploadCount={pendingLocalUploadCount}
        onSignIn={() => void handleGoogleSignIn()}
        onSignOut={() => void handleGoogleSignOut()}
        onUploadLocal={() => void handleUploadLocalToCloud()}
        onClearAllData={() => setClearConfirmOpen(true)}
      />

      <div className="flex min-h-screen flex-col pb-20 lg:pb-0 lg:pl-64">
        <TopBar
          activeView={activeView}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          canExport={results.length > 0}
          onExportExcel={handleExportExcel}
          printFailedCount={printFailedCount}
          onPrintFailed={() => openPrintFailed(outletFilter)}
        />

        <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {cloudError ? (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800"
            >
              {cloudError}
            </div>
          ) : null}

          {notice ? (
            <div
              role="status"
              className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900"
            >
              {notice}
            </div>
          ) : null}

          {activeView === 'overview' ? (
            <OverviewView
              results={dateFilteredResults}
              outlets={outletSummaries}
              outletConfigs={outletConfigs}
              stuckDaysThreshold={stuckDaysThreshold}
              onGoToTrack={() => setActiveView('track')}
              onGoToOutlets={() => setActiveView('outlets')}
              onPrintFailed={() => openPrintFailed('all')}
              onFilterShipments={(outletCode, status) => {
                setOutletFilter(outletCode);
                setStatusFilter(status);
                setActiveView('shipments');
              }}
              onSelectWaybill={(wb) => setSelectedWaybill(wb)}
            />
          ) : activeView === 'track' ? (
            <div className="space-y-5">
              {renderBulkInputCard()}
              {results.length > 0 ? (
                <>
                  {renderDateFilterBar()}
                  <OutletDashboard
                    outlets={outletSummaries}
                    outletConfigs={outletConfigs}
                    stuckDaysThreshold={stuckDaysThreshold}
                    activeOutlet={outletFilter}
                    activeStatus={statusFilter}
                    onSelectFilter={(outletCode, status) => {
                      setOutletFilter(outletCode);
                      setStatusFilter(status);
                    }}
                    onChangeStuckThreshold={(days) => {
                      setStuckDaysThreshold(days);
                      void persistPrefsIfSignedIn({ stuckDaysThreshold: days });
                    }}
                    onSaveOutletConfig={handleSaveOutletConfig}
                    onExportExcel={handleExportExcel}
                    onPrintFailed={(code) => openPrintFailed(code || 'all')}
                    onNotify={showNotice}
                  />
                  {renderShipmentsTable()}
                </>
              ) : null}
            </div>
          ) : activeView === 'outlets' ? (
            <div className="space-y-5">
              {renderDateFilterBar()}
              {outletSummaries.length === 0 ? (
                <section className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Belum ada gerai yang tercatat
                  </h2>
                  <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
                    Kode gerai seperti <span className="font-mono text-slate-800">SUB060A</span> dan nomor telepon outlet otomatis terdeteksi setelah Anda mengecek resi.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveView('track')}
                    className="mt-4 inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-700"
                  >
                    <Search className="h-3.5 w-3.5" aria-hidden="true" />
                    Cek Resi Sekarang
                  </button>
                </section>
              ) : (
                <>
                  <OutletDashboard
                    outlets={outletSummaries}
                    outletConfigs={outletConfigs}
                    stuckDaysThreshold={stuckDaysThreshold}
                    activeOutlet={outletFilter}
                    activeStatus={statusFilter}
                    onSelectFilter={(outletCode, status) => {
                      setOutletFilter(outletCode);
                      setStatusFilter(status);
                    }}
                    onChangeStuckThreshold={(days) => {
                      setStuckDaysThreshold(days);
                      void persistPrefsIfSignedIn({ stuckDaysThreshold: days });
                    }}
                    onSaveOutletConfig={handleSaveOutletConfig}
                    onExportExcel={handleExportExcel}
                    onPrintFailed={(code) => openPrintFailed(code || 'all')}
                    onNotify={showNotice}
                  />
                  {renderShipmentsTable()}
                </>
              )}
            </div>
          ) : activeView === 'shipments' ? (
            <div className="space-y-5">
              {renderDateFilterBar()}
              {renderShipmentsTable()}
            </div>
          ) : activeView === 'history' ? (
            <HistoryView
              batches={history}
              onRestoreBatch={handleRestoreBatch}
              onRecheckBatch={handleRecheckBatch}
              onDeleteBatch={handleDeleteBatch}
              onClearAll={handleClearHistory}
              onGoToTracking={() => setActiveView('track')}
            />
          ) : (
            <GuideView onGoToTracking={() => setActiveView('track')} />
          )}
        </main>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-4 text-xs text-slate-500 sm:px-6 lg:px-8">
          <span>Pengiriman Zamzam Cargo · Data pelacakan dari layanan publik J&amp;T Cargo Indonesia.</span>
          <a
            href={JTCARGO_OFFICIAL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 hover:text-slate-800 hover:underline"
          >
            jtcargo.id/networkQuery
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </footer>
      </div>

      <MobileBottomNav
        activeView={activeView}
        stuckCount={globalStuckCount}
        onSelectView={setActiveView}
        onOpenMenu={() => setMobileMenuOpen(true)}
      />
      <OfflineIndicator />

      <DetailDrawer
        item={selectedItem}
        defaultValidateCode={defaultValidateCode}
        outletConfigs={outletConfigs}
        stuckDaysThreshold={stuckDaysThreshold}
        onClose={() => setSelectedWaybill(null)}
        onRecheck={handleRecheckSingle}
        onSaveNote={handleSaveNote}
        onToggleReturnPickedUp={handleToggleReturnPickedUp}
        onDelete={handleDeleteShipment}
        onValidate={handleValidateWaybill}
        onCheckSubWaybill={handleCheckSubWaybill}
      />

      <PrintFailedModal
        open={printModalOpen}
        results={dateFilteredResults}
        outletConfigs={outletConfigs}
        stuckDaysThreshold={stuckDaysThreshold}
        initialOutlet={printInitialOutlet}
        onClose={() => setPrintModalOpen(false)}
        onNotify={showNotice}
      />

      {clearConfirmOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi hapus semua data"
        >
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => {
              if (!clearingAll) setClearConfirmOpen(false);
            }}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">Hapus Semua Data?</h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Tindakan ini akan menghapus seluruh{' '}
              <strong className="font-mono text-slate-900">{results.length}</strong> resi tersimpan
              dan <strong className="font-mono text-slate-900">{history.length}</strong> riwayat
              batch{user ? ' di perangkat ini maupun di cloud Google Anda' : ' di perangkat ini'}.
              Daftar 6 alias gerai dan kode validasi (<span className="font-mono">5452, 4775, 3479</span>) tetap dipertahankan.
            </p>
            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={clearingAll}
                onClick={() => setClearConfirmOpen(false)}
                className="min-h-[38px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={clearingAll}
                onClick={() => void handleClearAllData()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                {clearingAll ? 'Menghapus...' : 'Ya, Hapus Semua'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
