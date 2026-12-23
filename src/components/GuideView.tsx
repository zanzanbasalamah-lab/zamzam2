import { ExternalLink } from 'lucide-react';
import { JTCARGO_OFFICIAL_URL, MAX_WAYBILLS_PER_BATCH } from '../utils/waybill';

interface GuideViewProps {
  onGoToTracking: () => void;
}

export function GuideView({ onGoToTracking }: GuideViewProps) {
  return (
    <article className="mx-auto max-w-3xl space-y-7 rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
      <header className="border-b border-slate-200 pb-6">
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">
          Panduan Pengiriman Zamzam Cargo
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Aplikasi ini terhubung langsung ke sistem pelacakan publik J&amp;T Cargo Indonesia dan mendukung hingga{' '}
          <span className="font-mono font-medium text-slate-900 tabular-nums">
            {MAX_WAYBILLS_PER_BATCH}
          </span>{' '}
          nomor resi dalam satu kali cek.
        </p>
      </header>

      <section className="space-y-2.5">
        <h2 className="text-sm font-semibold text-slate-900">
          01. Simpan Permanen &amp; Sinkron Lintas Perangkat
        </h2>
        <p className="text-sm leading-relaxed text-slate-600">
          Klik <strong className="font-semibold text-slate-900">Masuk Google</strong> di halaman Pelacakan agar seluruh daftar resi, catatan pribadi, alias nama gerai, nomor WhatsApp outlet, serta pengaturan batas *stuck* dan kode 4 digit tersimpan aman di cloud dan bisa diakses dari HP maupun laptop.
        </p>
      </section>

      <section className="space-y-2.5 border-t border-slate-100 pt-5">
        <h2 className="text-sm font-semibold text-slate-900">
          02. Paste 1 Kolom atau 2 Kolom dari Excel
        </h2>
        <p className="text-sm leading-relaxed text-slate-600">
          Anda bisa menempel nomor resi biasa (dipisah baris baru, koma, atau spasi), maupun langsung menyalin <strong className="font-semibold text-slate-900">2 kolom dari Excel / Google Sheets</strong> (<span className="font-mono text-xs text-slate-800">No. Resi [TAB] Catatan</span>) atau format <span className="font-mono text-xs text-slate-800">No. Resi | Catatan</span>.
        </p>
      </section>

      <section className="space-y-2.5 border-t border-slate-100 pt-5">
        <h2 className="text-sm font-semibold text-slate-900">
          03. Alias Gerai &amp; Kontak WhatsApp Otomatis
        </h2>
        <p className="text-sm leading-relaxed text-slate-600">
          Kode gerai drop seperti <span className="font-mono text-xs text-slate-800">SUB060A</span> dan nomor telepon outlet otomatis terbaca dari riwayat *pickup*. Klik tombol <strong className="font-semibold text-slate-900">Alias</strong> pada Dashboard Rekap Gerai untuk memberi nama yang mudah diingat (mis. <em>Margorejo</em>).
        </p>
      </section>

      <section className="space-y-2.5 border-t border-slate-100 pt-5">
        <h2 className="text-sm font-semibold text-slate-900">
          04. Deteksi Paket Stuck &amp; Follow-Up WA
        </h2>
        <p className="text-sm leading-relaxed text-slate-600">
          Resi berstatus <em>Dalam Perjalanan</em> yang belum mendapat scan baru melewati batas hari pilihan Anda (2 / 3 / 5 / 7 hari) otomatis ditandai <strong className="font-semibold text-orange-700">Stuck</strong>. Klik <strong className="font-semibold text-slate-900">Follow-Up WA</strong> untuk membuka WhatsApp dengan pesan lengkap berisi nomor resi dan update terakhir.
        </p>
      </section>

      <section className="space-y-2.5 border-t border-slate-100 pt-5">
        <h2 className="text-sm font-semibold text-slate-900">
          05. Filter Tanggal Drop &amp; Ekspor Excel (.xlsx)
        </h2>
        <p className="text-sm leading-relaxed text-slate-600">
          Gunakan filter tanggal (Hari Ini, 7 Hari, 30 Hari, Bulan Ini, atau rentang tanggal khusus) untuk rekap berkala. Tombol <strong className="font-semibold text-slate-900">Ekspor Excel</strong> mengunduh 1 file <span className="font-mono text-xs text-slate-800">.xlsx</span> berisi 2 sheet sekaligus: <strong>Rekap Gerai</strong> dan <strong>Detail Resi</strong>.
        </p>
      </section>

      <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-6">
        <button
          type="button"
          onClick={onGoToTracking}
          className="inline-flex min-h-[40px] items-center rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
        >
          Kembali ke Pelacakan
        </button>
        <a
          href={JTCARGO_OFFICIAL_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
        >
          Buka jtcargo.id
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
        </a>
      </div>
    </article>
  );
}
