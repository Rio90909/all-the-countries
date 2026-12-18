import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { OfflineStatusState } from '../hooks/useOfflineStatus';
import { formatBytesCompact } from '../pwa/offlineManager';

interface OfflineStatusProps {
  offline: OfflineStatusState;
}

export function OfflineStatus({ offline }: OfflineStatusProps) {
  const [persistFeedback, setPersistFeedback] = useState<string | null>(null);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);

  const handlePersistClick = async () => {
    const result = await offline.requestPersistence();
    if (result === 'granted') {
      setPersistFeedback('Browser marked EarthQuest storage as persistent.');
    } else if (result === 'denied') {
      setPersistFeedback('Browser kept storage temporary. Use Export Progress regularly.');
    } else {
      setPersistFeedback('Persistent storage API is not supported on this browser.');
    }
  };

  const handleInstallClick = async () => {
    if (offline.installPromptAvailable) {
      await offline.triggerInstall();
    } else {
      setInstallGuideOpen((v) => !v);
    }
  };

  return (
    <section
      aria-label="Offline and Storage"
      data-testid="offline-storage-section"
      className="rounded-2xl border border-slate-800/90 bg-[#0A1125] p-3.5"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-bold text-white">Offline &amp; Storage</h3>
          <p className="text-[11px] text-slate-400">
            Cache readiness, install support, and local site usage.
          </p>
        </div>

        <span
          data-testid="network-state-badge"
          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold shrink-0 ${
            offline.isOnline
              ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
              : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
          }`}
        >
          {offline.isOnline ? (
            <>
              <Wifi className="h-3 w-3" aria-hidden="true" />
              <span>Online</span>
            </>
          ) : (
            <>
              <WifiOff className="h-3 w-3" aria-hidden="true" />
              <span>Offline</span>
            </>
          )}
        </span>
      </div>

      {/* Readiness & Storage Status Rows */}
      <dl className="mt-2.5 space-y-1.5 rounded-xl border border-slate-800/80 bg-[#080E20] p-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <dt className="text-slate-400">Offline cache</dt>
          <dd
            data-testid="offline-readiness-label"
            className={`font-semibold text-right ${
              offline.readinessLabel === 'Ready offline'
                ? 'text-emerald-300'
                : offline.readinessLabel === 'Update available'
                  ? 'text-sky-300'
                  : offline.readinessLabel === 'Preparing offline access'
                    ? 'text-sky-200'
                    : 'text-slate-300'
            }`}
          >
            {offline.readinessLabel}
            {offline.coreVerification.ready && offline.coreVerification.cachedCount > 0 && (
              <span className="ml-1 font-mono text-[11px] text-slate-400">
                ({offline.coreVerification.cachedCount} files)
              </span>
            )}
          </dd>
        </div>

        <div className="flex items-center justify-between gap-2">
          <dt className="flex items-center gap-1 text-slate-400">
            <HardDrive className="h-3 w-3" aria-hidden="true" />
            <span>Site storage used</span>
          </dt>
          <dd className="font-mono text-slate-200 tabular-nums">
            {offline.storageEstimate.supported
              ? formatBytesCompact(offline.storageEstimate.usageBytes)
              : 'Estimate unavailable'}
          </dd>
        </div>

        {offline.storageEstimate.persisted !== null && (
          <div className="flex items-center justify-between gap-2">
            <dt className="text-slate-400">Storage mode</dt>
            <dd
              className={
                offline.storageTemporary ? 'text-amber-300 font-medium' : 'text-emerald-300 font-medium'
              }
            >
              {offline.storageTemporary ? 'Storage may be temporary' : 'Persistent'}
            </dd>
          </div>
        )}
      </dl>

      {offline.swState === 'dev-skipped' && (
        <p className="mt-2 text-[11px] text-slate-400 leading-relaxed">
          Preview runs in live development mode. Offline worker caches automatically in the production build.
        </p>
      )}

      {/* Update Available Card */}
      {offline.updateAvailable && (
        <div
          data-testid="sw-update-card"
          className="mt-2.5 flex flex-col gap-2 rounded-xl border border-sky-500/40 bg-sky-500/12 p-2.5 text-xs"
        >
          <div className="flex items-center gap-1.5 font-semibold text-sky-200">
            <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>EarthQuest update available</span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={offline.applyUpdateNow}
              data-testid="sw-update-apply"
              className="flex-1 min-h-[38px] rounded-lg bg-sky-400 px-3 text-xs font-bold text-slate-950 hover:bg-sky-300"
            >
              Update when ready
            </button>
            {!offline.updateDismissed && (
              <button
                type="button"
                onClick={offline.dismissUpdateNotice}
                className="min-h-[38px] rounded-lg border border-slate-700 bg-slate-900/70 px-3 text-xs font-semibold text-slate-200 hover:bg-slate-800"
              >
                Later
              </button>
            )}
          </div>
        </div>
      )}

      {/* Action Buttons: Install & Persist */}
      <div className="mt-2.5 flex flex-wrap gap-2">
        {offline.isStandalone ? (
          <div className="flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Installed App Mode</span>
          </div>
        ) : (
          (offline.installPromptAvailable || offline.isIosBrowser || offline.coreVerification.ready) && (
            <button
              type="button"
              onClick={handleInstallClick}
              data-testid="install-earthquest-btn"
              className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-sky-500/45 bg-sky-500/15 px-3 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
            >
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Install EarthQuest</span>
            </button>
          )
        )}

        {offline.storageTemporary && (
          <button
            type="button"
            onClick={handlePersistClick}
            data-testid="request-persistent-storage-btn"
            className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-[#0D1631] px-3 text-xs font-semibold text-slate-200 hover:border-sky-400/50 hover:bg-slate-800"
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
            <span>Keep Offline Data</span>
          </button>
        )}
      </div>

      {installGuideOpen && !offline.isStandalone && (
        <p className="mt-2 rounded-xl border border-slate-800 bg-[#080E20] px-2.5 py-2 text-[11px] leading-relaxed text-slate-300">
          {offline.isIosBrowser
            ? 'In Safari, tap the Share button and choose "Add to Home Screen" to use EarthQuest offline like an app.'
            : 'In Chrome or Edge on Android, open the browser menu (⋮) and tap "Install app" or "Add to Home screen".'}
        </p>
      )}

      {persistFeedback && (
        <p className="mt-2 text-[11px] text-sky-200">{persistFeedback}</p>
      )}

      <p className="mt-2 text-[11px] text-slate-400 leading-relaxed">
        Deleting browser site data can erase local progress—use Export Progress above to keep a file copy.
      </p>
    </section>
  );
}
