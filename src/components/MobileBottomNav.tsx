import { Building2, LayoutDashboard, Menu, Package, Search } from 'lucide-react';
import type { NavView } from './Sidebar';

interface MobileBottomNavProps {
  activeView: NavView;
  stuckCount: number;
  onSelectView: (view: NavView) => void;
  onOpenMenu: () => void;
}

export function MobileBottomNav({
  activeView,
  stuckCount,
  onSelectView,
  onOpenMenu,
}: MobileBottomNavProps) {
  const items: { id: NavView; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
    { id: 'track', label: 'Cek Resi', icon: Search },
    { id: 'outlets', label: 'Gerai', icon: Building2 },
    { id: 'shipments', label: 'Resi', icon: Package },
  ];

  return (
    <nav
      aria-label="Navigasi bawah Android"
      className="fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden print:hidden"
    >
      <div className="grid h-16 grid-cols-5 items-stretch">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              className={`relative flex flex-col items-center justify-center gap-1 px-1 text-[10px] font-semibold transition-colors ${
                active ? 'text-brand-700' : 'text-slate-500 active:bg-slate-50'
              }`}
            >
              {active ? (
                <span
                  className="absolute top-0 h-0.5 w-8 rounded-full bg-brand-600"
                  aria-hidden="true"
                />
              ) : null}
              <span className="relative">
                <Icon className="h-5 w-5" aria-hidden="true" />
                {item.id === 'shipments' && stuckCount > 0 ? (
                  <span className="absolute -top-1.5 -right-2.5 inline-flex min-w-[16px] items-center justify-center rounded-full bg-orange-600 px-1 font-mono text-[9px] font-bold leading-[16px] text-white tabular-nums">
                    {stuckCount > 99 ? '99+' : stuckCount}
                  </span>
                ) : null}
              </span>
              <span className="truncate whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onOpenMenu}
          className="flex flex-col items-center justify-center gap-1 px-1 text-[10px] font-semibold text-slate-500 transition-colors active:bg-slate-50"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
          <span className="truncate whitespace-nowrap">Menu</span>
        </button>
      </div>
    </nav>
  );
}
