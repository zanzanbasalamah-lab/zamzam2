import { useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Download,
  MessageCircle,
  Pencil,
  Printer,
  X,
} from 'lucide-react';
import type { OutletConfig } from '../types/tracking';
import {
  buildOutletRecapText,
  buildWhatsAppUrl,
  downloadOutletCsvFile,
  type OutletSummary,
} from '../utils/waybill';

export type DashboardStatusKey =
  | 'all'
  | 'delivered'
  | 'in_transit'
  | 'stuck'
  | 'issue'
  | 'returned'
  | 'returned_pending'
  | 'verification_required'
  | 'not_found';

interface OutletDashboardProps {
  outlets: OutletSummary[];
  outletConfigs: Record<string, OutletConfig>;
  stuckDaysThreshold: number;
  activeOutlet: string;
  activeStatus: DashboardStatusKey;
  onSelectFilter: (outletCode: string, status: DashboardStatusKey) => void;
  onChangeStuckThreshold: (days: number) => void;
  onSaveOutletConfig: (config: OutletConfig) => Promise<void> | void;
  onExportExcel: () => void;
  onPrintFailed: (outletCode?: string) => void;
  onNotify: (message: string) => void;
}

export function OutletDashboard({
  outlets,
  outletConfigs,
  stuckDaysThreshold,
  activeOutlet,
  activeStatus,
  onSelectFilter,
  onChangeStuckThreshold,
  onSaveOutletConfig,
  onExportExcel,
  onPrintFailed,
  onNotify,
}: OutletDashboardProps) {
  const [copied, setCopied] = useState(false);
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [draftAlias, setDraftAlias] = useState('');
  const [draftPhone, setDraftPhone] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [saving, setSaving] = useState(false);

  if (outlets.length === 0) return null;

  const grandTotal = outlets.reduce((acc, o) => acc + o.total, 0);
  const grandDelivered = outlets.reduce((acc, o) => acc + o.delivered, 0);
  const grandInTransit = outlets.reduce((acc, o) => acc + o.inTransit, 0);
  const grandStuck = outlets.reduce((acc, o) => acc + o.stuck, 0);
  const grandFailed = outlets.reduce((acc, o) => acc + o.failed, 0);
  const grandReturnPending = outlets.reduce((acc, o) => acc + o.returnPending, 0);
  const grandVerification = outlets.reduce((acc, o) => acc + o.verificationRequired, 0);
  const grandNotFound = outlets.reduce((acc, o) => acc + o.notFound, 0);
  const grandWeight = Math.round(outlets.reduce((acc, o) => acc + o.totalWeightKg, 0) * 100) / 100;
  const grandPercent = grandTotal > 0 ? Math.round((grandDelivered / grandTotal) * 100) : 0;

  const knownOutletCount = outlets.filter((o) => !o.isUnknown).length;

  function openEditor(row: OutletSummary) {
    const existing = outletConfigs[row.code];
    setEditingCode(row.code);
    setDraftAlias(existing?.alias || row.alias || '');
    setDraftPhone(existing?.phone || row.autoPhone || row.phone || '');
    setDraftNotes(existing?.notes || '');
  }

  async function handleSaveEditor(event: FormEvent) {
    event.preventDefault();
    if (!editingCode) return;
    setSaving(true);
    try {
      await onSaveOutletConfig({
        code: editingCode,
        alias: draftAlias.trim(),
        phone: draftPhone.trim(),
        notes: draftNotes.trim(),
      });
      setEditingCode(null);
      onNotify(`Data gerai ${editingCode} disimpan.`);
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyRecap() {
    try {
      await navigator.clipboard.writeText(buildOutletRecapText(outlets));
      setCopied(true);
      onNotify(`Rekap ${outlets.length} gerai disalin.`);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  }

  function renderCountCell(
    outletCode: string,
    status: DashboardStatusKey,
    count: number,
    toneClass: string
  ) {
    const isActive = activeOutlet === outletCode && activeStatus === status;
    if (count === 0) {
      return <span className="font-mono text-xs text-slate-300 tabular-nums">0</span>;
    }
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onSelectFilter(outletCode, isActive ? 'all' : status);
        }}
        className={`inline-flex min-w-[28px] items-center justify-center rounded px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums transition-colors ${toneClass} ${
          isActive ? 'bg-slate-900 text-white' : 'hover:bg-slate-100'
        }`}
        title={`Tampilkan resi ${outletCode === '__unknown__' ? 'tanpa gerai' : outletCode}`}
      >
        {count}
      </button>
    );
  }

  return (
    <section
      aria-label="Dashboard perhitungan per gerai drop"
      className="overflow-hidden rounded-xl border border-slate-200 bg-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Dashboard Rekap Gerai Drop
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {knownOutletCount > 0 ? `${knownOutletCount} gerai terdeteksi` : 'Menunggu data gerai'}
            <span className="mx-1.5" aria-hidden="true">·</span>
            Klik angka untuk memfilter daftar resi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
            <span>Batas stuck:</span>
            <select
              value={stuckDaysThreshold}
              onChange={(e) => onChangeStuckThreshold(Number(e.target.value))}
              aria-label="Batas hari paket stuck"
              className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-800 focus:border-brand-600 focus:outline-none"
            >
              <option value={2}>≥ 2 hari</option>
              <option value={3}>≥ 3 hari</option>
              <option value={5}>≥ 5 hari</option>
              <option value={7}>≥ 7 hari</option>
            </select>
          </label>

          {activeOutlet !== 'all' || activeStatus !== 'all' ? (
            <button
              type="button"
              onClick={() => onSelectFilter('all', 'all')}
              className="whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              Reset Filter
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => void handleCopyRecap()}
            className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {copied ? 'Tersalin' : 'Salin Rekap'}
          </button>

          <button
            type="button"
            onClick={() => {
              downloadOutletCsvFile(outlets);
              onNotify('Mengunduh rekap perhitungan per gerai (CSV).');
            }}
            className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            CSV Rekap
          </button>

          <button
            type="button"
            onClick={() => onPrintFailed(activeOutlet !== 'all' ? activeOutlet : 'all')}
            className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Cetak Gagal
          </button>

          <button
            type="button"
            onClick={onExportExcel}
            className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-brand-600/30 bg-brand-50 px-3 py-1.5 text-xs font-medium text-brand-700 transition-colors hover:bg-brand-100"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Excel (.xlsx)
          </button>
        </div>
      </div>

      {/* Mobile Android card list */}
      <div className="divide-y divide-slate-100 md:hidden">
        {outlets.map((row) => {
          const isSelectedRow = activeOutlet === row.code;
          const pctDelivered = row.total > 0 ? (row.delivered / row.total) * 100 : 0;
          const pctStuck = row.total > 0 ? (row.stuck / row.total) * 100 : 0;
          const pctTransitClean =
            row.total > 0 ? (Math.max(0, row.inTransit - row.stuck) / row.total) * 100 : 0;
          const pctFailed = row.total > 0 ? (row.failed / row.total) * 100 : 0;
          const pctVerify = row.total > 0 ? (row.verificationRequired / row.total) * 100 : 0;
          const pctEmpty = row.total > 0 ? (row.notFound / row.total) * 100 : 0;
          const waUrl = row.phone
            ? buildWhatsAppUrl(
                row.phone,
                `Halo admin ${row.alias || row.label}, saya ingin menanyakan status beberapa kiriman Pengiriman Zamzam Cargo / J&T Cargo (total ${row.total} resi, masih dalam perjalanan ${row.inTransit}${row.stuck > 0 ? `, belum bergerak ≥${stuckDaysThreshold} hari: ${row.stuck}` : ''}). Terima kasih.`
              )
            : '';

          const metricTiles: {
            key: DashboardStatusKey;
            label: string;
            value: number;
            tone: string;
            sub?: string;
          }[] = [
            { key: 'all', label: 'Total', value: row.total, tone: 'text-slate-900' },
            { key: 'delivered', label: 'Terkirim', value: row.delivered, tone: 'text-emerald-700' },
            { key: 'in_transit', label: 'Proses', value: row.inTransit, tone: 'text-sky-700' },
            { key: 'stuck', label: 'Stuck', value: row.stuck, tone: 'text-orange-700' },
            {
              key: 'issue',
              label: 'Gagal/Retur',
              value: row.failed,
              tone: 'text-red-700',
              sub:
                row.returnPending > 0
                  ? `${row.returnPending} blm diambil`
                  : row.returned > 0 && row.returnPickedUp === row.returned
                    ? 'Sudah diambil'
                    : undefined,
            },
            {
              key: 'verification_required',
              label: 'Verifikasi',
              value: row.verificationRequired,
              tone: 'text-amber-700',
            },
          ];

          return (
            <div
              key={row.code}
              className={`p-4 transition-colors ${isSelectedRow ? 'bg-brand-50/50' : 'bg-white'}`}
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onSelectFilter(
                      isSelectedRow && activeStatus === 'all' ? 'all' : row.code,
                      'all'
                    )
                  }
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span
                      className={`text-sm font-semibold ${
                        row.isUnknown ? 'text-slate-600' : 'font-mono text-slate-900'
                      }`}
                    >
                      {row.label}
                    </span>
                    {row.totalWeightKg > 0 ? (
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {row.totalWeightKg.toLocaleString('id-ID')} kg
                      </span>
                    ) : null}
                  </div>
                  {row.alias ? (
                    <p className="mt-0.5 truncate text-xs font-medium text-slate-700">
                      {row.alias}
                    </p>
                  ) : null}
                  {row.phone ? (
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                      Telp: {row.phone}
                    </p>
                  ) : null}
                </button>
                <div className="shrink-0 text-right">
                  <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                    {row.deliveredPercent}%
                  </p>
                  <p className="text-[10px] font-medium text-slate-500">selesai</p>
                </div>
              </div>

              <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
                {pctDelivered > 0 ? (
                  <div className="h-full bg-emerald-600" style={{ width: `${pctDelivered}%` }} />
                ) : null}
                {pctTransitClean > 0 ? (
                  <div className="h-full bg-sky-500" style={{ width: `${pctTransitClean}%` }} />
                ) : null}
                {pctStuck > 0 ? (
                  <div className="h-full bg-orange-500" style={{ width: `${pctStuck}%` }} />
                ) : null}
                {pctVerify > 0 ? (
                  <div className="h-full bg-amber-400" style={{ width: `${pctVerify}%` }} />
                ) : null}
                {pctEmpty > 0 ? (
                  <div className="h-full bg-slate-300" style={{ width: `${pctEmpty}%` }} />
                ) : null}
                {pctFailed > 0 ? (
                  <div className="h-full bg-red-500" style={{ width: `${pctFailed}%` }} />
                ) : null}
              </div>

              <div className="mt-3 grid grid-cols-3 gap-1.5">
                {metricTiles.map((tile) => {
                  const isActive = activeOutlet === row.code && activeStatus === tile.key;
                  return (
                    <button
                      key={tile.key}
                      type="button"
                      disabled={tile.value === 0}
                      onClick={() =>
                        onSelectFilter(row.code, isActive ? 'all' : tile.key)
                      }
                      className={`rounded-lg border px-2.5 py-2 text-left transition-colors disabled:opacity-60 ${
                        isActive
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-slate-50/70 active:bg-slate-100'
                      }`}
                    >
                      <span
                        className={`block text-[10px] font-medium ${
                          isActive ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {tile.label}
                      </span>
                      <span
                        className={`mt-0.5 block font-mono text-sm font-semibold tabular-nums ${
                          isActive ? 'text-white' : tile.value === 0 ? 'text-slate-300' : tile.tone
                        }`}
                      >
                        {tile.value}
                      </span>
                      {tile.sub ? (
                        <span
                          className={`block truncate text-[9px] font-medium ${
                            isActive
                              ? 'text-emerald-200'
                              : row.returnPending > 0
                                ? 'text-red-700'
                                : 'text-emerald-700'
                          }`}
                        >
                          {tile.sub}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {row.failed > 0 || row.stuck > 0 ? (
                  <button
                    type="button"
                    onClick={() => onPrintFailed(row.code)}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 active:bg-slate-50"
                  >
                    <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                    Cetak Gagal
                  </button>
                ) : null}
                {waUrl ? (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 active:bg-emerald-100"
                  >
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    WA
                  </a>
                ) : null}
                {!row.isUnknown ? (
                  <button
                    type="button"
                    onClick={() => openEditor(row)}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 active:bg-slate-50"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    Alias
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}

        {outlets.length > 1 ? (
          <div className="bg-slate-50/80 px-4 py-3 text-xs">
            <div className="flex items-center justify-between font-semibold text-slate-900">
              <span>Total Semua Gerai</span>
              <span className="font-mono tabular-nums">
                {grandTotal} resi · {grandPercent}% selesai
              </span>
            </div>
            <p className="mt-1 font-mono text-[11px] text-slate-600 tabular-nums">
              Terkirim {grandDelivered} · Proses {grandInTransit} · Stuck {grandStuck} · Gagal/Retur{' '}
              {grandFailed}
              {grandReturnPending > 0 ? ` (${grandReturnPending} blm diambil)` : ''}
            </p>
          </div>
        ) : null}
      </div>

      {/* Desktop & tablet table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[960px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
              <th className="px-4 py-2.5 sm:px-5">Gerai Drop &amp; Alias</th>
              <th className="w-40 px-3 py-2.5">Distribusi Status</th>
              <th className="w-16 px-2.5 py-2.5 text-right">Total</th>
              <th className="w-20 px-2.5 py-2.5 text-right text-emerald-800">Terkirim</th>
              <th className="w-24 px-2.5 py-2.5 text-right text-sky-800">Perjalanan</th>
              <th className="w-20 px-2.5 py-2.5 text-right text-orange-800">Stuck</th>
              <th className="w-24 px-2.5 py-2.5 text-right text-red-800">Gagal/Retur</th>
              <th className="w-20 px-2.5 py-2.5 text-right text-amber-800">Verifikasi</th>
              <th className="w-16 px-2.5 py-2.5 text-right text-slate-600">Kosong</th>
              <th className="w-16 px-3 py-2.5 text-right">Selesai</th>
              <th className="w-28 px-4 py-2.5 text-right sm:px-5">Kontak</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100">
            {outlets.map((row) => {
              const isSelectedRow = activeOutlet === row.code;
              const pctDelivered = row.total > 0 ? (row.delivered / row.total) * 100 : 0;
              const pctStuck = row.total > 0 ? (row.stuck / row.total) * 100 : 0;
              const pctTransitClean =
                row.total > 0 ? (Math.max(0, row.inTransit - row.stuck) / row.total) * 100 : 0;
              const pctFailed = row.total > 0 ? (row.failed / row.total) * 100 : 0;
              const pctVerify = row.total > 0 ? (row.verificationRequired / row.total) * 100 : 0;
              const pctEmpty = row.total > 0 ? (row.notFound / row.total) * 100 : 0;

              const waUrl = row.phone
                ? buildWhatsAppUrl(
                    row.phone,
                    `Halo admin ${row.alias || row.label}, saya ingin menanyakan status beberapa kiriman Pengiriman Zamzam Cargo / J&T Cargo (total ${row.total} resi, masih dalam perjalanan ${row.inTransit}${row.stuck > 0 ? `, belum bergerak ≥${stuckDaysThreshold} hari: ${row.stuck}` : ''}). Terima kasih.`
                  )
                : '';

              return (
                <tr
                  key={row.code}
                  onClick={() =>
                    onSelectFilter(
                      isSelectedRow && activeStatus === 'all' ? 'all' : row.code,
                      'all'
                    )
                  }
                  className={`cursor-pointer transition-colors ${
                    isSelectedRow ? 'bg-brand-50/50' : 'hover:bg-slate-50/80'
                  }`}
                >
                  <td className="px-4 py-3 sm:px-5">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span
                        className={`text-sm font-semibold ${
                          row.isUnknown ? 'text-slate-600' : 'font-mono text-slate-900'
                        }`}
                      >
                        {row.label}
                      </span>
                      {row.alias ? (
                        <span className="text-xs font-medium text-slate-700">{row.alias}</span>
                      ) : null}
                      {row.totalWeightKg > 0 ? (
                        <span className="font-mono text-xs text-slate-500 tabular-nums">
                          · {row.totalWeightKg.toLocaleString('id-ID')} kg
                        </span>
                      ) : null}
                    </div>
                    {row.phone ? (
                      <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                        Telp: {row.phone}
                      </p>
                    ) : null}
                  </td>

                  <td className="px-3 py-3">
                    <div
                      className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
                      aria-label={`Terkirim ${row.delivered}, Dalam perjalanan ${row.inTransit}, Stuck ${row.stuck}, Gagal/Retur ${row.failed}, Verifikasi ${row.verificationRequired}, Kosong ${row.notFound}`}
                    >
                      {pctDelivered > 0 ? (
                        <div className="h-full bg-emerald-600" style={{ width: `${pctDelivered}%` }} />
                      ) : null}
                      {pctTransitClean > 0 ? (
                        <div className="h-full bg-sky-500" style={{ width: `${pctTransitClean}%` }} />
                      ) : null}
                      {pctStuck > 0 ? (
                        <div className="h-full bg-orange-500" style={{ width: `${pctStuck}%` }} />
                      ) : null}
                      {pctVerify > 0 ? (
                        <div className="h-full bg-amber-400" style={{ width: `${pctVerify}%` }} />
                      ) : null}
                      {pctEmpty > 0 ? (
                        <div className="h-full bg-slate-300" style={{ width: `${pctEmpty}%` }} />
                      ) : null}
                      {pctFailed > 0 ? (
                        <div className="h-full bg-red-500" style={{ width: `${pctFailed}%` }} />
                      ) : null}
                    </div>
                  </td>

                  <td className="px-2.5 py-3 text-right">
                    {renderCountCell(row.code, 'all', row.total, 'text-slate-900')}
                  </td>
                  <td className="px-2.5 py-3 text-right">
                    {renderCountCell(row.code, 'delivered', row.delivered, 'text-emerald-700')}
                  </td>
                  <td className="px-2.5 py-3 text-right">
                    {renderCountCell(row.code, 'in_transit', row.inTransit, 'text-sky-700')}
                  </td>
                  <td className="px-2.5 py-3 text-right">
                    {renderCountCell(row.code, 'stuck', row.stuck, 'text-orange-700')}
                  </td>
                  <td className="px-2.5 py-3 text-right">
                    <div className="flex flex-col items-end">
                      {renderCountCell(row.code, 'issue', row.failed, 'text-red-700')}
                      {row.returnPending > 0 ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectFilter(row.code, 'returned_pending');
                          }}
                          className="mt-0.5 text-[10px] font-medium text-red-700 hover:underline whitespace-nowrap"
                          title="Filter retur yang belum diambil"
                        >
                          {row.returnPending} blm diambil
                        </button>
                      ) : row.returned > 0 && row.returnPickedUp === row.returned ? (
                        <span className="mt-0.5 text-[10px] font-medium text-emerald-700 whitespace-nowrap">
                          Retur diambil
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-2.5 py-3 text-right">
                    {renderCountCell(
                      row.code,
                      'verification_required',
                      row.verificationRequired,
                      'text-amber-700'
                    )}
                  </td>
                  <td className="px-2.5 py-3 text-right">
                    {renderCountCell(row.code, 'not_found', row.notFound, 'text-slate-600')}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                    {row.deliveredPercent}%
                  </td>
                  <td className="px-4 py-3 text-right sm:px-5">
                    <div className="inline-flex items-center justify-end gap-1">
                      {row.failed > 0 || row.stuck > 0 ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onPrintFailed(row.code);
                          }}
                          title="Cetak daftar paket gagal gerai ini"
                          aria-label={`Cetak paket gagal ${row.label}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Printer className="h-4 w-4" aria-hidden="true" />
                        </button>
                      ) : null}
                      {waUrl ? (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          title="Hubungi gerai via WhatsApp"
                          aria-label={`Hubungi ${row.label} via WhatsApp`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-emerald-700 transition-colors hover:bg-emerald-50"
                        >
                          <MessageCircle className="h-4 w-4" aria-hidden="true" />
                        </a>
                      ) : null}
                      {!row.isUnknown ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditor(row);
                          }}
                          title="Atur alias dan nomor WA gerai"
                          aria-label={`Atur alias ${row.label}`}
                          className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          Alias
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>

          {outlets.length > 1 ? (
            <tfoot>
              <tr className="border-t border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-900">
                <td className="px-4 py-2.5 sm:px-5">
                  Total Semua Gerai
                  {grandWeight > 0 ? (
                    <span className="ml-2 font-mono font-normal text-slate-500 tabular-nums">
                      · {grandWeight.toLocaleString('id-ID')} kg
                    </span>
                  ) : null}
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-normal text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-sm bg-emerald-600" aria-hidden="true" />
                      Terkirim
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-sm bg-sky-500" aria-hidden="true" />
                      Proses
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-sm bg-orange-500" aria-hidden="true" />
                      Stuck
                    </span>
                  </div>
                </td>
                <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">{grandTotal}</td>
                <td className="px-2.5 py-2.5 text-right font-mono text-emerald-700 tabular-nums">
                  {grandDelivered}
                </td>
                <td className="px-2.5 py-2.5 text-right font-mono text-sky-700 tabular-nums">
                  {grandInTransit}
                </td>
                <td className="px-2.5 py-2.5 text-right font-mono text-orange-700 tabular-nums">
                  {grandStuck}
                </td>
                <td className="px-2.5 py-2.5 text-right font-mono text-red-700 tabular-nums">
                  <span>{grandFailed}</span>
                  {grandReturnPending > 0 ? (
                    <span className="block font-sans text-[10px] font-medium text-red-700 whitespace-nowrap">
                      {grandReturnPending} blm diambil
                    </span>
                  ) : null}
                </td>
                <td className="px-2.5 py-2.5 text-right font-mono text-amber-700 tabular-nums">
                  {grandVerification}
                </td>
                <td className="px-2.5 py-2.5 text-right font-mono text-slate-600 tabular-nums">
                  {grandNotFound}
                </td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums">{grandPercent}%</td>
                <td className="px-4 py-2.5 sm:px-5" />
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>

      {editingCode ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Atur gerai ${editingCode}`}
        >
          <div
            className="fixed inset-0 bg-slate-900/35"
            onClick={() => setEditingCode(null)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleSaveEditor}
            className="relative z-10 w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Atur Gerai <span className="font-mono">{editingCode}</span>
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Berikan nama alias agar mudah dikenali di rekap &amp; file Excel.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingCode(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                aria-label="Tutup dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="outlet-alias-input"
                  className="block text-xs font-medium text-slate-700"
                >
                  Alias / Nama Gerai
                </label>
                <input
                  id="outlet-alias-input"
                  type="text"
                  maxLength={100}
                  value={draftAlias}
                  onChange={(e) => setDraftAlias(e.target.value)}
                  placeholder="Contoh: J&T Cargo Margorejo"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20"
                />
              </div>

              <div>
                <label
                  htmlFor="outlet-phone-input"
                  className="block text-xs font-medium text-slate-700"
                >
                  Nomor Telepon / WhatsApp Outlet
                </label>
                <input
                  id="outlet-phone-input"
                  type="text"
                  maxLength={32}
                  value={draftPhone}
                  onChange={(e) => setDraftPhone(e.target.value)}
                  placeholder="Contoh: 0816562999"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20"
                />
              </div>

              <div>
                <label
                  htmlFor="outlet-notes-input"
                  className="block text-xs font-medium text-slate-700"
                >
                  Catatan Gerai (opsional)
                </label>
                <input
                  id="outlet-notes-input"
                  type="text"
                  maxLength={300}
                  value={draftNotes}
                  onChange={(e) => setDraftNotes(e.target.value)}
                  placeholder="Contoh: Admin Pak Budi, jam drop sampai 18.00"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20"
                />
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingCode(null)}
                className="min-h-[38px] rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[38px] rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700 disabled:opacity-50"
              >
                {saving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </section>
  );
}
