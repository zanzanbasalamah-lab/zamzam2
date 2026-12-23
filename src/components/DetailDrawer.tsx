import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  MessageCircle,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { OutletConfig, TrackingResult } from '../types/tracking';
import {
  JTCARGO_OFFICIAL_URL,
  buildFollowUpMessage,
  buildWhatsAppUrl,
  extractOutletPhone,
  extractPickupCourierPhone,
  extractPickupDate,
  extractPickupOutlet,
  formatDateOnly,
  formatTimestamp,
  formatVolume,
  formatWeight,
  getDaysSinceLastScan,
  getOutletDisplayName,
  getStateToneClass,
  isShipmentStuck,
} from '../utils/waybill';

interface DetailDrawerProps {
  item: TrackingResult | null;
  defaultValidateCode: string;
  outletConfigs: Record<string, OutletConfig>;
  stuckDaysThreshold: number;
  onClose: () => void;
  onRecheck: (waybillNo: string) => void;
  onSaveNote: (waybillNo: string, note: string) => Promise<void> | void;
  onToggleReturnPickedUp: (waybillNo: string, pickedUp: boolean) => Promise<void> | void;
  onDelete?: (waybillNo: string) => void;
  onValidate: (waybillNo: string, code: string) => Promise<{ ok: boolean; error?: string }>;
  onCheckSubWaybill: (subWaybillNo: string) => void;
}

export function DetailDrawer({
  item,
  defaultValidateCode,
  outletConfigs,
  stuckDaysThreshold,
  onClose,
  onRecheck,
  onSaveNote,
  onToggleReturnPickedUp,
  onDelete,
  onValidate,
  onCheckSubWaybill,
}: DetailDrawerProps) {
  const [copiedKey, setCopiedKey] = useState<'resi' | 'timeline' | 'wa' | null>(null);
  const [verifyCode, setVerifyCode] = useState(defaultValidateCode);
  const [verifyError, setVerifyError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [draftNote, setDraftNote] = useState(item?.note || '');
  const [noteSaved, setNoteSaved] = useState(false);

  useEffect(() => {
    setVerifyCode(defaultValidateCode);
    setVerifyError('');
    setCopiedKey(null);
    setDraftNote(item?.note || '');
    setNoteSaved(false);
  }, [item?.waybillNo, item?.note, defaultValidateCode]);

  useEffect(() => {
    if (!item) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const pickupOutlet = extractPickupOutlet(item);
  const outletCfg = pickupOutlet ? outletConfigs[pickupOutlet] : undefined;
  const outletDisplay = pickupOutlet
    ? getOutletDisplayName(pickupOutlet, outletConfigs)
    : '';
  const outletPhone = outletCfg?.phone || extractOutletPhone(item);
  const courierPhone = extractPickupCourierPhone(item);
  const pickupDate = extractPickupDate(item);
  const daysSinceScan = getDaysSinceLastScan(item);
  const stuck = isShipmentStuck(item, stuckDaysThreshold);
  const followUpText = buildFollowUpMessage(item, outletDisplay, daysSinceScan);
  const waUrl = outletPhone ? buildWhatsAppUrl(outletPhone, followUpText) : '';

  async function handleCopy(kind: 'resi' | 'timeline' | 'wa', text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(kind);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Clipboard API unavailable
    }
  }

  async function handleVerifySubmit(event: FormEvent) {
    event.preventDefault();
    if (!item) return;
    const cleaned = verifyCode.replace(/\D/g, '').slice(0, 4);
    if (cleaned.length !== 4) {
      setVerifyError('Masukkan tepat 4 digit angka terakhir nomor telepon.');
      return;
    }
    setVerifying(true);
    setVerifyError('');
    const response = await onValidate(item.waybillNo, cleaned);
    setVerifying(false);
    if (!response.ok) {
      setVerifyError(
        response.error ||
          'Kode verifikasi tidak cocok. Periksa 4 digit terakhir nomor pengirim/penerima.'
      );
    }
  }

  async function commitNote() {
    if (!item) return;
    const cleaned = draftNote.trim().slice(0, 500);
    if (cleaned === (item.note || '')) return;
    await onSaveNote(item.waybillNo, cleaned);
    setNoteSaved(true);
    window.setTimeout(() => setNoteSaved(false), 1600);
  }

  const timelineCopyText = item.events
    .map(
      (ev) =>
        `${formatTimestamp(ev.scanTime)} — ${ev.status}: ${ev.description || ev.scanNetworkName || '-'}`
    )
    .join('\n');

  const routeText =
    item.originCity || item.destinationCity
      ? `${item.originCity || '—'} → ${item.destinationCity || '—'}`
      : '';

  const info = item.info;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`Detail resi ${item.waybillNo}`}
    >
      <div
        className="fixed inset-0 bg-slate-900/35 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-4 pt-[max(1rem,env(safe-area-inset-top))] sm:gap-4 sm:px-6 sm:py-5">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">
              {item.searchType === '2' ? 'ID Pesanan Pelanggan' : 'Nomor Resi J&T Cargo'}
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className={getStateToneClass(item.state)}>{item.stateLabel}</span>
              {item.state === 'returned' ? (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span
                    className={
                      item.returnPickedUp
                        ? 'font-semibold text-emerald-700'
                        : 'font-semibold text-red-700'
                    }
                  >
                    {item.returnPickedUp ? 'Retur sudah diambil' : 'Retur belum diambil'}
                  </span>
                </>
              ) : null}
              {stuck && daysSinceScan !== null ? (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span className="font-semibold text-orange-700">
                    Stuck {daysSinceScan} hari
                  </span>
                </>
              ) : null}
              {pickupOutlet ? (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span className="font-mono text-slate-700">{pickupOutlet}</span>
                </>
              ) : null}
            </p>
            <div className="mt-1 flex items-center gap-2">
              <h2 className="truncate font-mono text-xl font-semibold tracking-tight text-slate-900 tabular-nums">
                {item.waybillNo}
              </h2>
              <button
                type="button"
                onClick={() => handleCopy('resi', item.waybillNo)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-brand-600"
                title="Salin nomor resi"
                aria-label="Salin nomor resi"
              >
                {copiedKey === 'resi' ? (
                  <Check className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </button>
            </div>
            {routeText ? (
              <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
                <span>{item.originCity || '—'}</span>
                <ArrowRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>{item.destinationCity || '—'}</span>
              </p>
            ) : null}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-brand-600"
            aria-label="Tutup panel detail"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => onRecheck(item.waybillNo)}
            disabled={item.state === 'loading'}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${item.state === 'loading' ? 'animate-spin' : ''}`} />
            Cek Ulang
          </button>

          {waUrl ? (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-100"
            >
              <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Follow-Up WA
            </a>
          ) : null}

          <button
            type="button"
            onClick={() => handleCopy('wa', followUpText)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
          >
            {copiedKey === 'wa' ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                Pesan WA Tersalin
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Salin Pesan WA
              </>
            )}
          </button>

          {item.events.length > 0 ? (
            <button
              type="button"
              onClick={() => handleCopy('timeline', timelineCopyText)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
            >
              {copiedKey === 'timeline' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  Tersalin
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Salin Timeline
                </>
              )}
            </button>
          ) : null}

          <a
            href={JTCARGO_OFFICIAL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="ml-auto inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            jtcargo.id
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6">
          <section className="mb-6">
            <div className="flex items-center justify-between">
              <label htmlFor="shipment-note-input" className="text-xs font-semibold text-slate-500">
                Catatan Pribadi / Nama Penerima / Invoice
              </label>
              {noteSaved ? (
                <span className="text-xs font-medium text-emerald-700">Tersimpan</span>
              ) : null}
            </div>
            <div className="mt-2 flex gap-2">
              <input
                id="shipment-note-input"
                type="text"
                maxLength={500}
                value={draftNote}
                onChange={(e) => setDraftNote(e.target.value)}
                onBlur={() => void commitNote()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void commitNote();
                  }
                }}
                placeholder="Contoh: Toko Maju · INV-2026-12"
                className="flex-1 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/20"
              />
              <button
                type="button"
                onClick={() => void commitNote()}
                className="shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                Simpan
              </button>
            </div>
          </section>

          {item.state === 'returned' || item.returnPickedUp ? (
            <section
              className={`mb-6 rounded-lg border p-4 ${
                item.returnPickedUp
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : 'border-red-200 bg-red-50/60'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <PackageCheck
                    className={`mt-0.5 h-5 w-5 shrink-0 ${
                      item.returnPickedUp ? 'text-emerald-700' : 'text-red-700'
                    }`}
                    aria-hidden="true"
                  />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      {item.returnPickedUp
                        ? 'Paket Retur Sudah Diambil'
                        : 'Paket Retur Belum Diambil'}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {item.returnPickedUp && item.returnPickedUpAt
                        ? `Ditandai diambil pada ${formatTimestamp(item.returnPickedUpAt)}`
                        : 'Tandai jika fisik paket retur sudah Anda terima kembali dari gerai J&T Cargo.'}
                    </p>
                  </div>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={Boolean(item.returnPickedUp)}
                    onChange={(e) =>
                      void onToggleReturnPickedUp(item.waybillNo, e.target.checked)
                    }
                    className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                  />
                  <span>Retur sudah diambil</span>
                </label>
              </div>
            </section>
          ) : null}

          {item.state === 'verification_required' ? (
            <form
              onSubmit={handleVerifySubmit}
              className="mb-6 rounded-lg border border-amber-200 bg-amber-50/70 p-4"
            >
              <div className="flex items-start gap-3">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {item.stateLabel === 'Gagal Validasi'
                      ? 'Gagal Validasi Otomatis'
                      : 'Verifikasi Diperlukan'}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-700">
                    {item.errorMessage ||
                      'J&T Cargo meminta 4 digit terakhir nomor telepon pengirim atau penerima untuk menampilkan detail pengiriman resi ini.'}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={verifyCode}
                      onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="Contoh: 5452"
                      aria-label="4 digit terakhir nomor telepon"
                      className="w-36 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tracking-widest text-slate-900 tabular-nums focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20"
                    />
                    <button
                      type="submit"
                      disabled={verifying || verifyCode.length !== 4}
                      className="min-h-[40px] whitespace-nowrap rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                    >
                      {verifying ? 'Memverifikasi...' : 'Verifikasi'}
                    </button>
                  </div>
                  {verifyError ? (
                    <p className="mt-2 text-xs font-medium text-red-700">{verifyError}</p>
                  ) : null}
                </div>
              </div>
            </form>
          ) : null}

          {info &&
          (info.expressTypeName ||
            info.packageTotalWeight ||
            info.packageNumber ||
            info.goodsName ||
            info.collectTime ||
            pickupOutlet ||
            pickupDate) ? (
            <section className="mb-7">
              <h3 className="text-xs font-semibold text-slate-500">Informasi Pengiriman</h3>
              <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-slate-200 pt-3 text-sm">
                {pickupOutlet ? (
                  <div>
                    <dt className="text-xs text-slate-500">Gerai Drop / Pickup</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">
                      <span className="font-mono">{pickupOutlet}</span>
                      {outletCfg?.alias ? (
                        <span className="block text-xs font-normal text-slate-600">
                          {outletCfg.alias}
                        </span>
                      ) : null}
                    </dd>
                  </div>
                ) : null}
                {pickupDate ? (
                  <div>
                    <dt className="text-xs text-slate-500">Tanggal Drop</dt>
                    <dd className="mt-0.5 font-mono text-xs text-slate-900 tabular-nums">
                      {formatDateOnly(pickupDate)}
                    </dd>
                  </div>
                ) : null}
                {outletPhone ? (
                  <div>
                    <dt className="text-xs text-slate-500">Telepon Outlet</dt>
                    <dd className="mt-0.5 font-mono text-xs text-slate-900 tabular-nums">
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-brand-700 hover:underline"
                      >
                        {outletPhone}
                      </a>
                    </dd>
                  </div>
                ) : null}
                {courierPhone ? (
                  <div>
                    <dt className="text-xs text-slate-500">Telp. Kurir Pickup</dt>
                    <dd className="mt-0.5 font-mono text-xs text-slate-900 tabular-nums">
                      {courierPhone}
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt className="text-xs text-slate-500">Layanan</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {info.expressTypeName || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Jumlah Koli</dt>
                  <dd className="mt-0.5 font-mono text-slate-900 tabular-nums">
                    {info.packageNumber ? `${info.packageNumber} koli` : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Berat Aktual</dt>
                  <dd className="mt-0.5 font-mono text-slate-900 tabular-nums">
                    {formatWeight(info.packageTotalWeight)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Volume</dt>
                  <dd className="mt-0.5 font-mono text-slate-900 tabular-nums">
                    {formatVolume(info.packageTotalVolume)}
                  </dd>
                </div>
                {info.goodsName ? (
                  <div>
                    <dt className="text-xs text-slate-500">Isi Paket</dt>
                    <dd className="mt-0.5 text-slate-900">{info.goodsName}</dd>
                  </div>
                ) : null}
                {info.paidModeName ? (
                  <div>
                    <dt className="text-xs text-slate-500">Pembayaran</dt>
                    <dd className="mt-0.5 text-slate-900">{info.paidModeName}</dd>
                  </div>
                ) : null}
                {info.dispatchNetworkName ? (
                  <div>
                    <dt className="text-xs text-slate-500">Cabang Antar</dt>
                    <dd className="mt-0.5 text-slate-900">{info.dispatchNetworkName}</dd>
                  </div>
                ) : null}
                {info.dispatchStaffName ? (
                  <div>
                    <dt className="text-xs text-slate-500">Kurir Antar</dt>
                    <dd className="mt-0.5 text-slate-900">{info.dispatchStaffName}</dd>
                  </div>
                ) : null}
              </dl>

              {info.damageFlag || info.lostFlag || info.claimFlag ? (
                <p className="mt-3 text-xs font-medium text-red-700">
                  Catatan khusus:{' '}
                  {[
                    info.damageFlag ? 'Indikasi kerusakan' : '',
                    info.lostFlag ? 'Indikasi kehilangan' : '',
                    info.claimFlag ? 'Dalam proses klaim' : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              ) : null}
            </section>
          ) : null}

          {item.subWaybills.length > 0 ? (
            <section className="mb-7">
              <h3 className="text-xs font-semibold text-slate-500">
                Sub-Resi / Multi Koli ({item.subWaybills.length})
              </h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {item.subWaybills.map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => onCheckSubWaybill(sub)}
                    className="rounded-md border border-slate-200 px-2.5 py-1 font-mono text-xs text-slate-700 transition-colors hover:border-brand-600 hover:text-brand-700 tabular-nums"
                  >
                    {sub}
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          <section>
            <h3 className="text-xs font-semibold text-slate-500">Riwayat Perjalanan</h3>

            {item.events.length === 0 ? (
              <div className="mt-3 border-t border-slate-200 pt-4 text-sm text-slate-600">
                {item.errorMessage || 'Belum ada riwayat scan untuk nomor resi ini.'}
              </div>
            ) : (
              <ol className="mt-3 border-t border-slate-200 pt-4">
                {item.events.map((ev, index) => {
                  const isLatest = index === 0;
                  return (
                    <li
                      key={`${ev.scanTime}-${ev.status}-${index}`}
                      className="relative flex gap-4 pb-6 last:pb-0"
                    >
                      {index < item.events.length - 1 ? (
                        <span
                          className="absolute left-[5px] top-4 bottom-0 w-px bg-slate-200"
                          aria-hidden="true"
                        />
                      ) : null}
                      <span
                        className={`relative mt-1.5 h-[11px] w-[11px] shrink-0 rounded-full border-2 ${
                          isLatest
                            ? item.state === 'delivered'
                              ? 'border-emerald-600 bg-emerald-600'
                              : item.state === 'returned' || item.state === 'void'
                                ? 'border-red-600 bg-red-600'
                                : stuck
                                  ? 'border-orange-500 bg-orange-500'
                                  : 'border-brand-600 bg-brand-600'
                            : 'border-slate-300 bg-white'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                          <p
                            className={`text-sm ${
                              isLatest
                                ? 'font-semibold text-slate-900'
                                : 'font-medium text-slate-800'
                            }`}
                          >
                            {ev.status || 'Pembaruan Status'}
                          </p>
                          <time className="font-mono text-xs text-slate-500 tabular-nums">
                            {formatTimestamp(ev.scanTime)}
                          </time>
                        </div>
                        {ev.description ? (
                          <p className="mt-1 text-sm leading-relaxed text-slate-600">
                            {ev.description}
                          </p>
                        ) : null}
                        {ev.remark || ev.scanNetworkName ? (
                          <p className="mt-1 text-xs text-slate-500">
                            {[ev.scanNetworkName, ev.remark].filter(Boolean).join(' · ')}
                          </p>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-xs text-slate-500 sm:px-6">
          <span>
            Dicek pada{' '}
            <span className="font-mono tabular-nums">{formatTimestamp(item.checkedAt)}</span>
          </span>
          {onDelete ? (
            <button
              type="button"
              onClick={() => onDelete(item.waybillNo)}
              className="inline-flex items-center gap-1 rounded px-2 py-1 font-medium text-slate-500 transition-colors hover:bg-red-50 hover:text-red-700"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Hapus
            </button>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
