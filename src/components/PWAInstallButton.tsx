import { useState } from 'react';
import { MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'topbar' | 'sidebar';
  onAfterAction?: () => void;
}

export function PWAInstallButton({
  variant = 'topbar',
  onAfterAction,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  async function handleClick() {
    if (isInstallable) {
      await install();
      onAfterAction?.();
      return;
    }
    setShowGuide(true);
  }

  const buttonClass =
    variant === 'sidebar'
      ? 'inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-2.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500'
      : 'inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 sm:min-h-[38px] sm:px-3 sm:py-2';

  return (
    <>
      <button type="button" onClick={() => void handleClick()} className={buttonClass}>
        <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {variant === 'sidebar' ? (
          <span>Pasang Aplikasi (Android)</span>
        ) : (
          <>
            <span className="sm:hidden">Install</span>
            <span className="hidden sm:inline">Install App</span>
          </>
        )}
      </button>

      {showGuide ? (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Panduan pasang aplikasi Zamzam Cargo"
        >
          <div
            className="fixed inset-0 bg-slate-950/55"
            onClick={() => setShowGuide(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md rounded-t-2xl border border-slate-200 bg-white p-6 shadow-2xl sm:rounded-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Pasang Pengiriman Zamzam Cargo
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Akses langsung dari layar utama HP seperti aplikasi Android native
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                aria-label="Tutup panduan"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 font-mono text-[10px] font-semibold text-white">
                    1
                  </span>
                  <span>
                    Buka halaman ini di <strong>Safari</strong>, lalu ketuk ikon{' '}
                    <Share className="inline h-3.5 w-3.5 align-text-bottom text-slate-900" aria-hidden="true" />{' '}
                    <strong>Bagikan (Share)</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 font-mono text-[10px] font-semibold text-white">
                    2
                  </span>
                  <span>
                    Pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>, lalu ketuk{' '}
                    <strong>Tambah</strong>.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-700 font-mono text-[10px] font-semibold text-white">
                    1
                  </span>
                  <span>
                    Pastikan halaman dibuka di <strong>Google Chrome</strong>{' '}
                    {isAndroid ? 'Android' : 'di HP Android / desktop'}.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-700 font-mono text-[10px] font-semibold text-white">
                    2
                  </span>
                  <span>
                    Ketuk ikon menu titik tiga{' '}
                    <MoreVertical className="inline h-3.5 w-3.5 align-text-bottom text-slate-900" aria-hidden="true" />{' '}
                    di pojok kanan atas Chrome.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-700 font-mono text-[10px] font-semibold text-white">
                    3
                  </span>
                  <span>
                    Pilih <strong>Tambahkan ke layar utama</strong> atau{' '}
                    <strong>Instal aplikasi</strong>, lalu konfirmasi <strong>Instal</strong>.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 min-h-[42px] w-full rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800"
            >
              Mengerti
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
