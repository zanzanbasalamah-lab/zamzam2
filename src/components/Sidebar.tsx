import type { User } from 'firebase/auth';
import {
  BookOpen,
  Building2,
  Cloud,
  History,
  LayoutDashboard,
  LogIn,
  LogOut,
  Package,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

export type NavView = 'overview' | 'track' | 'outlets' | 'shipments' | 'history' | 'guide';

interface SidebarProps {
  activeView: NavView;
  onSelectView: (view: NavView) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  shipmentCount: number;
  outletCount: number;
  stuckCount: number;
  historyCount: number;
  authReady: boolean;
  user: User | null;
  cloudLoading: boolean;
  pendingLocalUploadCount: number;
  onSignIn: () => void;
  onSignOut: () => void;
  onUploadLocal: () => void;
  onClearAllData: () => void;
}

export function Sidebar({
  activeView,
  onSelectView,
  mobileOpen,
  onCloseMobile,
  shipmentCount,
  outletCount,
  stuckCount,
  historyCount,
  authReady,
  user,
  cloudLoading,
  pendingLocalUploadCount,
  onSignIn,
  onSignOut,
  onUploadLocal,
  onClearAllData,
}: SidebarProps) {
  const navItems: {
    id: NavView;
    label: string;
    icon: typeof LayoutDashboard;
    count?: number;
    alert?: boolean;
  }[] = [
    { id: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
    { id: 'track', label: 'Cek Resi Massal', icon: Search },
    { id: 'outlets', label: 'Rekap Gerai', icon: Building2, count: outletCount || undefined },
    {
      id: 'shipments',
      label: 'Semua Resi',
      icon: Package,
      count: shipmentCount || undefined,
      alert: stuckCount > 0,
    },
    { id: 'history', label: 'Riwayat Batch', icon: History, count: historyCount || undefined },
    { id: 'guide', label: 'Panduan', icon: BookOpen },
  ];

  function handleNav(view: NavView) {
    onSelectView(view);
    onCloseMobile();
  }

  const content = (
    <div className="flex h-full flex-col bg-[#0F172A] text-slate-200">
      {/* Brand Lockup */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-5">
        <button
          type="button"
          onClick={() => handleNav('overview')}
          className="flex min-w-0 items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
        >
          <img
            src="/icon.svg"
            alt=""
            className="h-8 w-8 shrink-0 rounded-lg"
            aria-hidden="true"
          />
          <span className="min-w-0">
            <span className="block truncate text-[14px] font-bold leading-tight tracking-tight text-white">
              Zamzam Cargo
            </span>
            <span className="block truncate text-[10px] font-medium leading-tight text-emerald-300/90">
              Pengiriman &amp; Rekap
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
          aria-label="Tutup menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Primary Navigation */}
      <nav aria-label="Menu dashboard" className="flex-1 overflow-y-auto px-3 py-4">
        <p className="px-3 pb-2 text-[11px] font-semibold tracking-wider text-slate-400/90">
          Operasional
        </p>
        <ul className="space-y-1">
          {navItems.slice(0, 4).map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => handleNav(item.id)}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-brand-600 text-white'
                      : 'text-slate-300 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.count !== undefined ? (
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        active
                          ? 'text-emerald-100'
                          : item.alert
                            ? 'text-orange-300'
                            : 'text-slate-400'
                      }`}
                    >
                      {item.count}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>

        <p className="px-3 pt-6 pb-2 text-[11px] font-semibold tracking-wider text-slate-400/90">
          Lainnya
        </p>
        <ul className="space-y-1">
          {navItems.slice(4).map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => handleNav(item.id)}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-brand-600 text-white'
                      : 'text-slate-300 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.count !== undefined ? (
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        active ? 'text-emerald-100' : 'text-slate-400'
                      }`}
                    >
                      {item.count}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>

        {stuckCount > 0 ? (
          <div className="mt-6 rounded-lg border border-orange-400/25 bg-orange-500/10 p-3">
            <p className="text-xs font-semibold text-orange-200 tabular-nums">
              {stuckCount} resi perlu follow-up
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-orange-100/80">
              Ada kiriman dalam perjalanan yang belum mendapat pembaruan scan.
            </p>
          </div>
        ) : null}
      </nav>

      {/* Bottom Cloud Account Dock */}
      <div className="shrink-0 space-y-2 border-t border-white/10 p-3">
        <PWAInstallButton variant="sidebar" onAfterAction={onCloseMobile} />
        <div className="rounded-lg bg-white/5 p-3">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
            <Cloud className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
            <span className="truncate">
              {!authReady
                ? 'Memeriksa akun...'
                : user
                  ? cloudLoading
                    ? 'Menyinkronkan...'
                    : 'Cloud tersinkron'
                  : 'Mode lokal'}
            </span>
          </div>

          {user ? (
            <>
              <p className="mt-1 truncate text-[11px] text-slate-400">{user.email}</p>
              {pendingLocalUploadCount > 0 ? (
                <button
                  type="button"
                  onClick={onUploadLocal}
                  disabled={cloudLoading}
                  className="mt-2.5 w-full rounded-md bg-brand-600 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-brand-700 disabled:opacity-50"
                >
                  Unggah {pendingLocalUploadCount} resi lokal
                </button>
              ) : null}
              <button
                type="button"
                onClick={onSignOut}
                className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-white/15 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Keluar
              </button>
            </>
          ) : (
            <>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                Masuk Google agar rekap &amp; alias tersimpan lintas perangkat.
              </p>
              <button
                type="button"
                onClick={onSignIn}
                disabled={!authReady}
                className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-100 disabled:opacity-50"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                Masuk Google
              </button>
            </>
          )}
        </div>

        {shipmentCount > 0 || historyCount > 0 ? (
          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onClearAllData();
            }}
            className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium text-slate-400 transition-colors hover:bg-red-500/15 hover:text-red-300"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Hapus semua data
          </button>
        ) : null}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop fixed sidebar */}
      <aside className="hidden w-64 shrink-0 lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block">
        {content}
      </aside>

      {/* Mobile slide-over sidebar */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Menu navigasi">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] shadow-2xl">
            {content}
          </aside>
        </div>
      ) : null}
    </>
  );
}
