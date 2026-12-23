import { Download, ExternalLink, Menu, Printer } from 'lucide-react';
import { JTCARGO_OFFICIAL_URL } from '../utils/waybill';
import { PWAInstallButton } from './PWAInstallButton';
import type { NavView } from './Sidebar';

interface TopBarProps {
  activeView: NavView;
  onOpenMobileMenu: () => void;
  canExport: boolean;
  onExportExcel: () => void;
  printFailedCount: number;
  onPrintFailed: () => void;
}

const VIEW_TITLES: Record<NavView, { section: string; title: string }> = {
  overview: { section: 'Zamzam Cargo', title: 'Ringkasan Pengiriman' },
  track: { section: 'Operasional', title: 'Cek Resi Massal' },
  outlets: { section: 'Operasional', title: 'Rekap Gerai Drop' },
  shipments: { section: 'Operasional', title: 'Semua Resi' },
  history: { section: 'Arsip', title: 'Riwayat Batch' },
  guide: { section: 'Bantuan', title: 'Panduan Penggunaan' },
};

export function TopBar({
  activeView,
  onOpenMobileMenu,
  canExport,
  onExportExcel,
  printFailedCount,
  onPrintFailed,
}: TopBarProps) {
  const meta = VIEW_TITLES[activeView];

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur-sm">
      <div className="flex h-15 items-center justify-between gap-2 px-3 sm:h-16 sm:gap-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 sm:inline-flex lg:hidden"
            aria-label="Buka menu navigasi"
          >
            <Menu className="h-5 w-5" />
          </button>

          {/* Mobile Android Brand Header */}
          <div className="flex min-w-0 items-center gap-2 lg:hidden">
            <img
              src="/icon.svg"
              alt=""
              className="h-7 w-7 shrink-0 rounded-lg"
              aria-hidden="true"
            />
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[13px] font-bold tracking-tight text-slate-900">
                Zamzam Cargo
              </p>
              <p className="truncate text-[10px] font-medium text-slate-500">{meta.title}</p>
            </div>
          </div>

          {/* Desktop Breadcrumb */}
          <div className="hidden min-w-0 items-center gap-2 text-sm lg:flex">
            <span className="whitespace-nowrap text-slate-500">{meta.section}</span>
            <span className="text-slate-300" aria-hidden="true">
              /
            </span>
            <h1 className="truncate whitespace-nowrap font-semibold tracking-tight text-slate-900">
              {meta.title}
            </h1>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          <PWAInstallButton variant="topbar" />

          <a
            href={JTCARGO_OFFICIAL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 xl:inline-flex"
          >
            <span>jtcargo.id</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>

          <button
            type="button"
            onClick={onPrintFailed}
            disabled={!canExport}
            aria-label="Cetak daftar paket gagal"
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 sm:min-h-[38px] sm:gap-2 sm:px-3.5 sm:py-2"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Cetak Gagal</span>
            {printFailedCount > 0 ? (
              <span className="font-mono text-[11px] font-semibold text-red-700 tabular-nums">
                {printFailedCount}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            onClick={onExportExcel}
            disabled={!canExport}
            aria-label="Ekspor Excel"
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-brand-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 sm:min-h-[38px] sm:gap-2 sm:px-4 sm:py-2"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Ekspor Excel</span>
          </button>
        </div>
      </div>
    </header>
  );
}
