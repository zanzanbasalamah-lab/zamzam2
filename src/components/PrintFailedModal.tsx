import { useEffect, useMemo, useState } from 'react';
import { Check, Download, Printer, X } from 'lucide-react';
import type { OutletConfig, TrackingResult } from '../types/tracking';
import { downloadFailedPackagesPdf } from '../utils/pdfExport';
import {
  extractOutletPhone,
  extractPickupDate,
  extractPickupOutlet,
  formatDateOnly,
  formatTimestamp,
  getDaysSinceLastScan,
  getOutletDisplayName,
  isShipmentStuck,
} from '../utils/waybill';

interface PrintFailedModalProps {
  open: boolean;
  results: TrackingResult[];
  outletConfigs: Record<string, OutletConfig>;
  stuckDaysThreshold: number;
  initialOutlet?: string;
  onClose: () => void;
  onNotify: (message: string) => void;
}

export function PrintFailedModal({
  open,
  results,
  outletConfigs,
  stuckDaysThreshold,
  initialOutlet = 'all',
  onClose,
  onNotify,
}: PrintFailedModalProps) {
  const [selectedOutlet, setSelectedOutlet] = useState(initialOutlet);
  const [includeFailed, setIncludeFailed] = useState(true);
  const [includePickedUpReturns, setIncludePickedUpReturns] = useState(false);
  const [includeStuck, setIncludeStuck] = useState(false);
  const [includeVerify, setIncludeVerify] = useState(false);
  const [includeNotFound, setIncludeNotFound] = useState(false);
  const [senderName, setSenderName] = useState('');
  const [senderPhone, setSenderPhone] = useState('');
  const [pdfSaving, setPdfSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setSelectedOutlet(initialOutlet || 'all');
    }
  }, [open, initialOutlet]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const availableOutlets = useMemo(() => {
    const codes = new Set<string>();
    for (const item of results) {
      const code = extractPickupOutlet(item);
      if (code) codes.add(code);
    }
    return Array.from(codes).sort();
  }, [results]);

  const printableItems = useMemo(() => {
    return results.filter((item) => {
      const code = extractPickupOutlet(item);
      if (selectedOutlet === '__unknown__' && code !== '') return false;
      if (selectedOutlet !== 'all' && selectedOutlet !== '__unknown__' && code !== selectedOutlet) {
        return false;
      }

      const isFailedState =
        item.state === 'returned' || item.state === 'void' || item.state === 'error';
      const isReturnedPickedUp = item.state === 'returned' && Boolean(item.returnPickedUp);
      const isStuck = isShipmentStuck(item, stuckDaysThreshold);

      if (isFailedState && includeFailed) {
        if (isReturnedPickedUp && !includePickedUpReturns) return false;
        return true;
      }
      if (isStuck && includeStuck) return true;
      if (item.state === 'verification_required' && includeVerify) return true;
      if (item.state === 'not_found' && includeNotFound) return true;
      return false;
    });
  }, [
    results,
    selectedOutlet,
    stuckDaysThreshold,
    includeFailed,
    includePickedUpReturns,
    includeStuck,
    includeVerify,
    includeNotFound,
  ]);

  if (!open) return null;

  const returnedPendingCount = printableItems.filter(
    (item) => item.state === 'returned' && !item.returnPickedUp
  ).length;
  const returnedPickedCount = printableItems.filter(
    (item) => item.state === 'returned' && item.returnPickedUp
  ).length;
  const voidOrErrorCount = printableItems.filter(
    (item) => item.state === 'void' || item.state === 'error'
  ).length;
  const stuckCount = printableItems.filter((item) =>
    isShipmentStuck(item, stuckDaysThreshold)
  ).length;

  const outletHeading =
    selectedOutlet === 'all'
      ? 'Semua Gerai Drop'
      : selectedOutlet === '__unknown__'
        ? 'Tanpa Info Gerai'
        : getOutletDisplayName(selectedOutlet, outletConfigs);

  const selectedOutletPhone =
    selectedOutlet !== 'all' && selectedOutlet !== '__unknown__'
      ? outletConfigs[selectedOutlet]?.phone ||
        printableItems.map((i) => extractOutletPhone(i)).find(Boolean) ||
        ''
      : '';

  const printedAt = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date());

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-5 print:static print:block print:p-0"
      role="dialog"
      aria-modal="true"
      aria-label="Cetak Daftar Paket Gagal Pengiriman Zamzam Cargo"
    >
      <div
        className="fixed inset-0 bg-slate-950/55 print:hidden"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl print:max-h-none print:max-w-none print:rounded-none print:border-0 print:shadow-none">
        {/* Top controls bar (hidden when printing) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5 print:hidden">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Cetak Daftar Paket Gagal / Bermasalah
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Siap dicetak (A4 Landscape) atau disimpan sebagai PDF untuk diserahkan ke petugas J&amp;T Cargo
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (printableItems.length === 0) return;
                setPdfSaving(true);
                try {
                  downloadFailedPackagesPdf({
                    items: printableItems,
                    outletConfigs,
                    outletHeading,
                    outletPhone: selectedOutletPhone,
                    senderName,
                    senderPhone,
                    stuckDaysThreshold,
                    printedAt,
                    fileNameSuffix:
                      selectedOutlet === 'all'
                        ? 'semua-gerai'
                        : selectedOutlet === '__unknown__'
                          ? 'tanpa-gerai'
                          : selectedOutlet,
                  });
                  onNotify(`PDF berisi ${printableItems.length} paket gagal berhasil diunduh.`);
                } catch {
                  onNotify('Gagal membuat file PDF. Coba lagi.');
                } finally {
                  setPdfSaving(false);
                }
              }}
              disabled={printableItems.length === 0 || pdfSaving}
              className="inline-flex min-h-[38px] items-center gap-2 whitespace-nowrap rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {pdfSaving ? 'Membuat PDF...' : `Simpan PDF (${printableItems.length})`}
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  window.print();
                } catch {
                  onNotify('Browser membatasi cetak langsung. Gunakan tombol Simpan PDF.');
                }
              }}
              disabled={printableItems.length === 0}
              className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Cetak
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
              aria-label="Tutup pratinjau cetak"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Print options (hidden when printing) */}
        <div className="grid grid-cols-1 gap-3 border-b border-slate-200 bg-white px-5 py-3.5 md:grid-cols-12 print:hidden">
          <div className="md:col-span-3">
            <label htmlFor="print-outlet-select" className="block text-[11px] font-semibold text-slate-600">
              Gerai Drop
            </label>
            <select
              id="print-outlet-select"
              value={selectedOutlet}
              onChange={(e) => setSelectedOutlet(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-brand-600 focus:outline-none"
            >
              <option value="all">Semua Gerai Drop</option>
              {availableOutlets.map((code) => (
                <option key={code} value={code}>
                  {getOutletDisplayName(code, outletConfigs)}
                </option>
              ))}
              <option value="__unknown__">Tanpa Info Gerai</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="print-sender-name" className="block text-[11px] font-semibold text-slate-600">
              Nama Pengirim (opsional)
            </label>
            <input
              id="print-sender-name"
              type="text"
              maxLength={80}
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="Contoh: Toko Maju / Budi"
              className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 focus:border-brand-600 focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="print-sender-phone" className="block text-[11px] font-semibold text-slate-600">
              No. WA Pengirim
            </label>
            <input
              id="print-sender-phone"
              type="text"
              maxLength={30}
              value={senderPhone}
              onChange={(e) => setSenderPhone(e.target.value)}
              placeholder="08xxxxxxxxxx"
              className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs text-slate-800 tabular-nums focus:border-brand-600 focus:outline-none"
            />
          </div>

          <div className="md:col-span-4">
            <span className="block text-[11px] font-semibold text-slate-600">
              Kategori yang Dicetak
            </span>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-700">
              <label className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={includeFailed}
                  onChange={(e) => setIncludeFailed(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                />
                Gagal / Retur / Batal
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={includeStuck}
                  onChange={(e) => setIncludeStuck(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                />
                Stuck ≥{stuckDaysThreshold}h
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={includeVerify}
                  onChange={(e) => setIncludeVerify(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                />
                Gagal Validasi / Verifikasi
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={includeNotFound}
                  onChange={(e) => setIncludeNotFound(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                />
                Kosong
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-slate-600">
                <input
                  type="checkbox"
                  checked={includePickedUpReturns}
                  onChange={(e) => setIncludePickedUpReturns(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                />
                Sertakan retur sudah diambil
              </label>
            </div>
          </div>
        </div>

        {/* Printable Document Preview */}
        <div className="flex-1 overflow-y-auto bg-slate-100 p-4 sm:p-6 print:overflow-visible print:bg-white print:p-0">
          <article
            id="print-failed-sheet"
            className="mx-auto max-w-[1050px] rounded-lg border border-slate-200 bg-white p-6 text-slate-900 shadow-sm print:rounded-none print:border-0 print:p-0 print:shadow-none"
          >
            {/* Document Header */}
            <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-900 pb-3">
              <div>
                <h1 className="text-lg font-bold tracking-tight text-slate-900">
                  PENGIRIMAN ZAMZAM CARGO — DAFTAR PAKET GAGAL / BERMASALAH
                </h1>
                <p className="mt-1 text-xs text-slate-700">
                  Lampiran pengecekan status pengiriman &amp; konfirmasi paket retur untuk petugas gerai J&amp;T Cargo
                </p>
              </div>
              <div className="text-right text-xs text-slate-700">
                <p className="font-semibold text-slate-900">Tanggal Cetak: {printedAt}</p>
                <p className="mt-0.5">
                  Gerai: <span className="font-semibold">{outletHeading}</span>
                  {selectedOutletPhone ? ` (${selectedOutletPhone})` : ''}
                </p>
                {senderName || senderPhone ? (
                  <p className="mt-0.5">
                    Pengirim: {[senderName, senderPhone].filter(Boolean).join(' · ')}
                  </p>
                ) : null}
              </div>
            </div>

            {/* Summary Metrics Strip */}
            <div className="mt-3 grid grid-cols-2 gap-2 border border-slate-300 bg-slate-50 px-3 py-2 text-xs sm:grid-cols-5 print:bg-white">
              <div>
                <span className="text-slate-500">Total Daftar:</span>{' '}
                <strong className="font-mono text-slate-900 tabular-nums">{printableItems.length}</strong>
              </div>
              <div>
                <span className="text-slate-500">Retur Blm Diambil:</span>{' '}
                <strong className="font-mono text-red-700 tabular-nums">{returnedPendingCount}</strong>
              </div>
              <div>
                <span className="text-slate-500">Retur Sdh Diambil:</span>{' '}
                <strong className="font-mono text-emerald-700 tabular-nums">{returnedPickedCount}</strong>
              </div>
              <div>
                <span className="text-slate-500">Batal / Gagal Cek:</span>{' '}
                <strong className="font-mono text-slate-900 tabular-nums">{voidOrErrorCount}</strong>
              </div>
              <div>
                <span className="text-slate-500">Stuck ≥{stuckDaysThreshold}h:</span>{' '}
                <strong className="font-mono text-orange-700 tabular-nums">{stuckCount}</strong>
              </div>
            </div>

            {printableItems.length === 0 ? (
              <div className="my-10 rounded-lg border border-dashed border-slate-300 px-6 py-10 text-center text-sm text-slate-500">
                Tidak ada resi yang cocok dengan filter cetak saat ini.
                <p className="mt-1 text-xs text-slate-400">
                  Coba aktifkan kategori lain (mis. Stuck ≥{stuckDaysThreshold}h, Verifikasi, atau Sertakan retur sudah diambil).
                </p>
              </div>
            ) : (
              <table className="mt-4 w-full border-collapse border border-slate-400 text-left text-[11px] leading-snug">
                <thead>
                  <tr className="bg-slate-100 text-slate-900 print:bg-slate-100">
                    <th className="w-8 border border-slate-400 px-2 py-2 text-center font-semibold">No</th>
                    <th className="w-36 border border-slate-400 px-2 py-2 font-semibold">No. Resi</th>
                    <th className="w-24 border border-slate-400 px-2 py-2 font-semibold">Gerai Drop</th>
                    <th className="w-20 border border-slate-400 px-2 py-2 font-semibold">Tgl Drop</th>
                    <th className="w-28 border border-slate-400 px-2 py-2 font-semibold">Rute</th>
                    <th className="border border-slate-400 px-2 py-2 font-semibold">
                      Status &amp; Keterangan Terakhir
                    </th>
                    <th className="w-32 border border-slate-400 px-2 py-2 font-semibold">
                      Catatan Pengirim
                    </th>
                    <th className="w-40 border border-slate-400 px-2 py-2 font-semibold">
                      Hasil Cek / Paraf J&amp;T
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {printableItems.map((item, idx) => {
                    const code = extractPickupOutlet(item);
                    const cfg = code ? outletConfigs[code] : undefined;
                    const pDate = extractPickupDate(item);
                    const days = getDaysSinceLastScan(item);
                    const isStuck = isShipmentStuck(item, stuckDaysThreshold);
                    const statusExtra =
                      item.state === 'returned'
                        ? item.returnPickedUp
                          ? `Retur sudah diambil${item.returnPickedUpAt ? ` (${formatTimestamp(item.returnPickedUpAt)})` : ''}`
                          : 'Retur BELUM diambil'
                        : isStuck && days !== null
                          ? `Stuck ${days} hari`
                          : '';

                    return (
                      <tr key={item.waybillNo}>
                        <td className="border border-slate-400 px-2 py-2 text-center font-mono tabular-nums align-top">
                          {idx + 1}
                        </td>
                        <td className="border border-slate-400 px-2 py-2 align-top">
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            {item.waybillNo}
                          </span>
                          {item.info?.packageNumber ? (
                            <span className="block text-[10px] text-slate-600">
                              {item.info.packageNumber} koli
                              {item.info.packageTotalWeight
                                ? ` · ${item.info.packageTotalWeight} kg`
                                : ''}
                            </span>
                          ) : null}
                        </td>
                        <td className="border border-slate-400 px-2 py-2 align-top">
                          <span className="font-mono font-medium">{code || '—'}</span>
                          {cfg?.alias ? (
                            <span className="block text-[10px] text-slate-600">{cfg.alias}</span>
                          ) : null}
                        </td>
                        <td className="border border-slate-400 px-2 py-2 font-mono tabular-nums align-top whitespace-nowrap">
                          {formatDateOnly(pDate)}
                        </td>
                        <td className="border border-slate-400 px-2 py-2 align-top">
                          {item.originCity || item.destinationCity
                            ? `${item.originCity || '—'} → ${item.destinationCity || '—'}`
                            : '—'}
                        </td>
                        <td className="border border-slate-400 px-2 py-2 align-top">
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                            <span className="font-semibold text-slate-900">{item.stateLabel}</span>
                            {statusExtra ? (
                              <span
                                className={`inline-flex items-center gap-0.5 text-[10px] font-semibold ${
                                  item.returnPickedUp
                                    ? 'text-emerald-700'
                                    : item.state === 'returned'
                                      ? 'text-red-700'
                                      : 'text-orange-700'
                                }`}
                              >
                                {item.returnPickedUp ? (
                                  <Check className="h-3 w-3" aria-hidden="true" />
                                ) : null}
                                ({statusExtra})
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-0.5 text-[10px] text-slate-700">
                            {item.latestTime ? `${formatTimestamp(item.latestTime)} — ` : ''}
                            {item.latestDescription || item.errorMessage || item.latestStatus || '—'}
                          </p>
                        </td>
                        <td className="border border-slate-400 px-2 py-2 align-top text-slate-800">
                          {item.note || '—'}
                        </td>
                        <td className="h-12 border border-slate-400 px-2 py-2 align-top">
                          {/* Intentionally blank for handwritten J&T Cargo staff verification */}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {/* Signature Footer */}
            <div className="mt-8 grid grid-cols-2 gap-10 text-xs text-slate-800">
              <div className="text-center">
                <p className="font-medium">Diserahkan oleh (Pengirim)</p>
                <div className="mx-auto mt-14 w-52 border-b border-slate-500" />
                <p className="mt-1 text-[11px] text-slate-600">
                  {senderName ? `Nama: ${senderName}` : 'Nama & Tanda Tangan'}
                </p>
              </div>
              <div className="text-center">
                <p className="font-medium">Diterima / Dicek oleh (Petugas J&amp;T Cargo)</p>
                <div className="mx-auto mt-14 w-52 border-b border-slate-500" />
                <p className="mt-1 text-[11px] text-slate-600">
                  Nama, Gerai &amp; Tanggal
                </p>
              </div>
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}
