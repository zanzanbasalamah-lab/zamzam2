import { Download, RotateCcw, Trash2 } from 'lucide-react';
import type { HistoryBatch } from '../types/tracking';
import { downloadCsvFile, formatTimestamp } from '../utils/waybill';

interface HistoryViewProps {
  batches: HistoryBatch[];
  onRestoreBatch: (batch: HistoryBatch) => void;
  onRecheckBatch: (batch: HistoryBatch) => void;
  onDeleteBatch: (id: string) => void;
  onClearAll: () => void;
  onGoToTracking: () => void;
}

export function HistoryView({
  batches,
  onRestoreBatch,
  onRecheckBatch,
  onDeleteBatch,
  onClearAll,
  onGoToTracking,
}: HistoryViewProps) {
  if (batches.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
        <h2 className="text-base font-semibold text-slate-900">Belum ada riwayat pengecekan</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
          Setiap sesi cek resi massal yang selesai akan tersimpan otomatis di browser ini agar bisa dibuka ulang, dicek ulang, atau diekspor kembali ke CSV.
        </p>
        <button
          type="button"
          onClick={onGoToTracking}
          className="mt-6 inline-flex min-h-[40px] items-center rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
        >
          Mulai Cek Resi
        </button>
      </div>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Riwayat Pengecekan
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Menampilkan {batches.length} sesi terakhir yang tersimpan di perangkat ini.
          </p>
        </div>

        <button
          type="button"
          onClick={onClearAll}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Hapus Semua
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[760px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
              <th className="px-4 py-3">Waktu Cek</th>
              <th className="px-4 py-3">Tipe</th>
              <th className="px-4 py-3">Contoh Resi</th>
              <th className="px-4 py-3 text-right">Total</th>
              <th className="px-4 py-3 text-right">Terkirim</th>
              <th className="px-4 py-3 text-right">Proses</th>
              <th className="px-4 py-3 text-right">Verifikasi</th>
              <th className="px-4 py-3 text-right">Kosong</th>
              <th className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {batches.map((batch) => {
              const preview = batch.waybillNos.slice(0, 2).join(', ');
              const moreCount = Math.max(0, batch.waybillNos.length - 2);

              return (
                <tr key={batch.id} className="transition-colors hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                    {formatTimestamp(batch.createdAt)}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                    {batch.searchType === '2' ? 'ID Pesanan' : 'Nomor Resi'}
                  </td>
                  <td className="max-w-[240px] truncate px-4 py-3 font-mono text-xs text-slate-800 tabular-nums">
                    {preview}
                    {moreCount > 0 ? (
                      <span className="ml-1 font-sans text-slate-500">+{moreCount} lainnya</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-medium text-slate-900 tabular-nums">
                    {batch.totalCount}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-emerald-700 tabular-nums">
                    {batch.deliveredCount}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-sky-700 tabular-nums">
                    {batch.inTransitCount}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-amber-700 tabular-nums">
                    {batch.verificationCount}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                    {batch.notFoundCount}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onRestoreBatch(batch)}
                        className="rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap"
                      >
                        Lihat
                      </button>
                      <button
                        type="button"
                        onClick={() => onRecheckBatch(batch)}
                        className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-brand-700 transition-colors hover:bg-brand-50 whitespace-nowrap"
                        title="Cek ulang semua resi di sesi ini"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        Cek Ulang
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadCsvFile(batch.results)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                        title="Unduh CSV"
                        aria-label="Unduh CSV sesi ini"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteBatch(batch.id)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-red-50 hover:text-red-700"
                        title="Hapus sesi"
                        aria-label="Hapus sesi ini"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
