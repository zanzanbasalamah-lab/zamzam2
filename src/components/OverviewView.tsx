import { ArrowRight, MessageCircle, Printer, Search } from 'lucide-react';
import type { OutletConfig, TrackingResult } from '../types/tracking';
import {
  buildFollowUpMessage,
  buildWhatsAppUrl,
  extractOutletPhone,
  extractPickupDate,
  extractPickupOutlet,
  getDaysSinceLastScan,
  getOutletDisplayName,
  isShipmentStuck,
  type OutletSummary,
} from '../utils/waybill';
import type { DashboardStatusKey } from './OutletDashboard';

interface OverviewViewProps {
  results: TrackingResult[];
  outlets: OutletSummary[];
  outletConfigs: Record<string, OutletConfig>;
  stuckDaysThreshold: number;
  onGoToTrack: () => void;
  onGoToOutlets: () => void;
  onPrintFailed: () => void;
  onFilterShipments: (outletCode: string, status: DashboardStatusKey) => void;
  onSelectWaybill: (waybillNo: string) => void;
}

function getLast7DaysSeries(results: TrackingResult[]) {
  const days: { iso: string; label: string; count: number }[] = [];
  const formatter = new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric' });
  const counts = new Map<string, number>();

  for (const item of results) {
    const dt = extractPickupDate(item);
    if (dt) counts.set(dt, (counts.get(dt) || 0) + 1);
  }

  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const iso = `${y}-${m}-${day}`;
    days.push({
      iso,
      label: formatter.format(d),
      count: counts.get(iso) || 0,
    });
  }
  return days;
}

export function OverviewView({
  results,
  outlets,
  outletConfigs,
  stuckDaysThreshold,
  onGoToTrack,
  onGoToOutlets,
  onPrintFailed,
  onFilterShipments,
  onSelectWaybill,
}: OverviewViewProps) {
  const total = results.length;
  const delivered = results.filter((r) => r.state === 'delivered').length;
  const inTransit = results.filter((r) => r.state === 'in_transit').length;
  const stuckItems = results.filter((r) => isShipmentStuck(r, stuckDaysThreshold));
  const failed = results.filter(
    (r) => r.state === 'returned' || r.state === 'void' || r.state === 'error'
  ).length;
  const returnPending = results.filter(
    (r) => r.state === 'returned' && !r.returnPickedUp
  ).length;
  const returnPickedUp = results.filter(
    (r) => r.state === 'returned' && r.returnPickedUp
  ).length;
  const verifyCount = results.filter((r) => r.state === 'verification_required').length;
  const totalWeight =
    Math.round(
      results.reduce(
        (sum, item) =>
          sum + (item.info?.packageTotalWeight && item.info.packageTotalWeight > 0 ? item.info.packageTotalWeight : 0),
        0
      ) * 100
    ) / 100;
  const completionPct = total > 0 ? Math.round((delivered / total) * 100) : 0;

  const series = getLast7DaysSeries(results);
  const maxBar = Math.max(1, ...series.map((d) => d.count));

  const topOutlets = outlets.slice(0, 6);
  const actionQueue = stuckItems.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Executive KPI Row */}
      <section aria-label="Metrik utama pengiriman" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <button
          type="button"
          onClick={() => onFilterShipments('all', 'all')}
          className="rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-slate-300"
        >
          <p className="text-xs font-medium text-slate-500">Total Resi Tersimpan</p>
          <p className="mt-2 font-mono text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {total}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {outlets.filter((o) => !o.isUnknown).length} gerai drop
            {totalWeight > 0 ? ` · ${totalWeight.toLocaleString('id-ID')} kg` : ''}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onFilterShipments('all', 'delivered')}
          className="rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-emerald-300"
        >
          <p className="text-xs font-medium text-slate-500">Terkirim</p>
          <p className="mt-2 font-mono text-3xl font-semibold tracking-tight text-emerald-700 tabular-nums">
            {delivered}
          </p>
          <div className="mt-2 flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full bg-emerald-600 transition-[width] duration-300"
                style={{ width: `${completionPct}%` }}
              />
            </div>
            <span className="font-mono text-xs font-medium text-slate-600 tabular-nums">
              {completionPct}%
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onFilterShipments('all', stuckItems.length > 0 ? 'stuck' : 'in_transit')}
          className="rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-sky-300"
        >
          <p className="text-xs font-medium text-slate-500">Dalam Perjalanan</p>
          <p className="mt-2 font-mono text-3xl font-semibold tracking-tight text-sky-700 tabular-nums">
            {inTransit}
          </p>
          <p className={`mt-1.5 text-xs tabular-nums ${stuckItems.length > 0 ? 'font-medium text-orange-700' : 'text-slate-500'}`}>
            {stuckItems.length > 0
              ? `${stuckItems.length} stuck ≥${stuckDaysThreshold} hari`
              : 'Semua paket bergerak normal'}
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            onFilterShipments(
              'all',
              returnPending > 0
                ? 'returned_pending'
                : failed > 0
                  ? 'issue'
                  : 'verification_required'
            )
          }
          className="rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-red-200"
        >
          <p className="text-xs font-medium text-slate-500">Perlu Tindakan</p>
          <p className={`mt-2 font-mono text-3xl font-semibold tracking-tight tabular-nums ${failed + verifyCount > 0 ? 'text-red-700' : 'text-slate-900'}`}>
            {failed + verifyCount}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            Gagal/Retur {failed} · Verifikasi {verifyCount}
          </p>
          {returnPending > 0 || returnPickedUp > 0 ? (
            <p className={`mt-1 text-[11px] font-medium tabular-nums ${returnPending > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
              {returnPending > 0
                ? `${returnPending} retur belum diambil`
                : `${returnPickedUp} retur sudah diambil`}
            </p>
          ) : null}
        </button>
      </section>

      {/* Main 2-Column Executive Split */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
        {/* Left: Per-Gerai Performance */}
        <section className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-7">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Performa per Gerai Drop</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Ringkasan pengiriman berdasarkan kode gerai asal
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToOutlets}
              className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-brand-700 hover:text-brand-800"
            >
              Kelola gerai
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {topOutlets.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-900">Belum ada data gerai</p>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500">
                Setelah Anda menjalankan pengecekan resi, perbandingan jumlah resi, terkirim, perjalanan, dan paket stuck per gerai otomatis muncul di sini.
              </p>
              <button
                type="button"
                onClick={onGoToTrack}
                className="mt-4 inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-700"
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                Mulai Cek Resi
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                    <th className="px-5 py-2.5">Gerai Drop</th>
                    <th className="w-32 px-3 py-2.5">Distribusi</th>
                    <th className="w-16 px-2.5 py-2.5 text-right">Total</th>
                    <th className="w-16 px-2.5 py-2.5 text-right">Terkirim</th>
                    <th className="w-16 px-2.5 py-2.5 text-right">Proses</th>
                    <th className="w-16 px-5 py-2.5 text-right">Selesai</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {topOutlets.map((row) => {
                    const pctD = row.total > 0 ? (row.delivered / row.total) * 100 : 0;
                    const pctT = row.total > 0 ? (Math.max(0, row.inTransit - row.stuck) / row.total) * 100 : 0;
                    const pctS = row.total > 0 ? (row.stuck / row.total) * 100 : 0;
                    const pctF = row.total > 0 ? (row.failed / row.total) * 100 : 0;
                    return (
                      <tr
                        key={row.code}
                        onClick={() => onFilterShipments(row.code, 'all')}
                        className="cursor-pointer transition-colors hover:bg-slate-50/80"
                      >
                        <td className="px-5 py-3">
                          <span className={row.isUnknown ? 'text-xs font-medium text-slate-600' : 'font-mono text-xs font-semibold text-slate-900'}>
                            {row.label}
                          </span>
                          {row.alias ? (
                            <span className="ml-1.5 text-xs text-slate-500">{row.alias}</span>
                          ) : null}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            {pctD > 0 ? <div className="h-full bg-emerald-600" style={{ width: `${pctD}%` }} /> : null}
                            {pctT > 0 ? <div className="h-full bg-sky-500" style={{ width: `${pctT}%` }} /> : null}
                            {pctS > 0 ? <div className="h-full bg-orange-500" style={{ width: `${pctS}%` }} /> : null}
                            {pctF > 0 ? <div className="h-full bg-red-500" style={{ width: `${pctF}%` }} /> : null}
                          </div>
                        </td>
                        <td className="px-2.5 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {row.total}
                        </td>
                        <td className="px-2.5 py-3 text-right font-mono text-xs text-emerald-700 tabular-nums">
                          {row.delivered}
                        </td>
                        <td className="px-2.5 py-3 text-right font-mono text-xs text-sky-700 tabular-nums">
                          {row.inTransit}
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {row.deliveredPercent}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Right: 7-Day Drop Activity Chart */}
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-5">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-sm font-semibold text-slate-900">Volume Drop 7 Hari Terakhir</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Jumlah resi berdasarkan tanggal pickup terdeteksi
            </p>
          </div>
          <div className="flex flex-1 flex-col justify-end px-5 py-5">
            <div className="grid h-44 grid-cols-7 gap-2.5">
              {series.map((day) => {
                const heightPct = day.count > 0 ? Math.max(10, Math.round((day.count / maxBar) * 100)) : 4;
                return (
                  <div key={day.iso} className="flex h-full flex-col items-center gap-1.5">
                    <span className="h-4 font-mono text-[11px] font-medium leading-4 text-slate-600 tabular-nums">
                      {day.count > 0 ? day.count : ''}
                    </span>
                    <div className="flex w-full flex-1 items-end">
                      <div
                        className={`w-full rounded-t-md transition-all ${
                          day.count > 0 ? 'bg-brand-600' : 'bg-slate-100'
                        }`}
                        style={{ height: `${heightPct}%` }}
                        title={`${day.label}: ${day.count} resi`}
                      />
                    </div>
                    <span className="truncate text-[10px] text-slate-500 whitespace-nowrap">
                      {day.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* Bottom Row: Follow-Up Queue or Getting Started Steps */}
      {actionQueue.length > 0 ? (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Antrean Follow-Up (Stuck ≥ {stuckDaysThreshold} Hari)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Kirim pesan WhatsApp ke gerai asal untuk meminta pembaruan pengiriman
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onPrintFailed}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                Cetak Gagal
              </button>
              <button
                type="button"
                onClick={() => onFilterShipments('all', 'stuck')}
                className="whitespace-nowrap text-xs font-semibold text-orange-700 hover:underline"
              >
                Lihat semua ({stuckItems.length})
              </button>
            </div>
          </div>
          <ul className="divide-y divide-slate-100">
            {actionQueue.map((item) => {
              const code = extractPickupOutlet(item);
              const cfg = code ? outletConfigs[code] : undefined;
              const phone = cfg?.phone || extractOutletPhone(item);
              const days = getDaysSinceLastScan(item);
              const waUrl = phone
                ? buildWhatsAppUrl(
                    phone,
                    buildFollowUpMessage(
                      item,
                      getOutletDisplayName(code, outletConfigs),
                      days
                    )
                  )
                : '';
              return (
                <li
                  key={item.waybillNo}
                  onClick={() => onSelectWaybill(item.waybillNo)}
                  className="flex cursor-pointer flex-wrap items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {item.waybillNo}
                      </span>
                      {code ? (
                        <span className="font-mono text-slate-500">
                          · {getOutletDisplayName(code, outletConfigs)}
                        </span>
                      ) : null}
                      {item.note ? (
                        <span className="text-slate-600">· {item.note}</span>
                      ) : null}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {item.latestStatus || item.latestDescription || 'Menunggu pembaruan scan'}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    <span className="font-mono text-xs font-semibold text-orange-700 tabular-nums whitespace-nowrap">
                      {days ?? 0} hari
                    </span>
                    {waUrl ? (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-100 whitespace-nowrap"
                      >
                        <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        Follow-Up WA
                      </a>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white px-5 py-5 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Alur Rekap Harian Cepat</h2>
              <p className="mt-1 text-xs text-slate-600">
                01. Tempel hingga 500 resi atau 2 kolom Excel · 02. Auto-verifikasi kode 4 digit · 03. Pantau per gerai &amp; ekspor file Excel (.xlsx).
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToTrack}
              className="inline-flex min-h-[38px] items-center gap-2 whitespace-nowrap rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-700"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              Buka Cek Resi Massal
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
