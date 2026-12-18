import { useCallback, useEffect, useRef, useState } from 'react';
import {
  OfflineCoreVerification,
  requestPersistentBrowserStorage,
  StorageEstimateSnapshot,
  verifyOfflineCoreCache,
  getStorageEstimateSnapshot,
} from '../pwa/offlineManager';
import {
  activateWaitingServiceWorker,
  registerEarthQuestServiceWorker,
  ServiceWorkerSupportState,
} from '../pwa/registerServiceWorker';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type OfflineReadinessBadge =
  | 'Preparing offline access'
  | 'Ready offline'
  | 'Offline access unavailable'
  | 'Update available';

export interface OfflineStatusState {
  isOnline: boolean;
  readinessLabel: OfflineReadinessBadge;
  swState: ServiceWorkerSupportState;
  coreVerification: OfflineCoreVerification;
  storageEstimate: StorageEstimateSnapshot;
  storageTemporary: boolean;
  updateAvailable: boolean;
  updateDismissed: boolean;
  installPromptAvailable: boolean;
  isStandalone: boolean;
  isIosBrowser: boolean;
  triggerInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  applyUpdateNow: () => void;
  dismissUpdateNotice: () => void;
  requestPersistence: () => Promise<'granted' | 'denied' | 'unsupported'>;
  refreshStatus: () => Promise<void>;
}

function detectStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const mq = typeof window.matchMedia === 'function'
    ? window.matchMedia('(display-mode: standalone)').matches
    : false;
  const navStandalone = Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return mq || navStandalone;
}

function detectIosBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function useOfflineStatus(): OfflineStatusState {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [swState, setSwState] = useState<ServiceWorkerSupportState>('registering');
  const [coreVerification, setCoreVerification] = useState<OfflineCoreVerification>({
    supported: false,
    ready: false,
    cacheName: null,
    cachedCount: 0,
    expectedCount: 0,
    missingAssets: [],
  });
  const [storageEstimate, setStorageEstimate] = useState<StorageEstimateSnapshot>({
    supported: false,
    usageBytes: null,
    quotaBytes: null,
    persisted: null,
  });
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [installPromptAvailable, setInstallPromptAvailable] = useState(false);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => detectStandaloneMode());

  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const waitingWorkerRef = useRef<ServiceWorker | null>(null);
  const installEventRef = useRef<BeforeInstallPromptEvent | null>(null);

  const refreshStatus = useCallback(async () => {
    const [core, est] = await Promise.all([
      verifyOfflineCoreCache(registrationRef.current),
      getStorageEstimateSnapshot(),
    ]);
    setCoreVerification(core);
    setStorageEstimate(est);
    setIsStandalone(detectStandaloneMode());
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      installEventRef.current = e as BeforeInstallPromptEvent;
      setInstallPromptAvailable(true);
    };

    const handleAppInstalled = () => {
      installEventRef.current = null;
      setInstallPromptAvailable(false);
      setIsStandalone(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    const cleanupSw = registerEarthQuestServiceWorker({
      onStateChange: (nextState, reg) => {
        registrationRef.current = reg;
        setSwState(nextState);
        if (nextState === 'update-available') {
          setUpdateAvailable(true);
        }
        void refreshStatus();
      },
      onUpdateReady: (waiting, reg) => {
        registrationRef.current = reg;
        waitingWorkerRef.current = waiting;
        setUpdateAvailable(true);
        setUpdateDismissed(false);
      },
    });

    void refreshStatus();

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
      cleanupSw();
    };
  }, [refreshStatus]);

  const triggerInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const promptEvent = installEventRef.current;
    if (!promptEvent) return 'unavailable';
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === 'accepted') {
        installEventRef.current = null;
        setInstallPromptAvailable(false);
        return 'accepted';
      }
      return 'dismissed';
    } catch {
      return 'unavailable';
    }
  }, []);

  const applyUpdateNow = useCallback(() => {
    const target = waitingWorkerRef.current ?? registrationRef.current?.waiting ?? null;
    if (target) {
      activateWaitingServiceWorker(target);
    }
  }, []);

  const dismissUpdateNotice = useCallback(() => {
    setUpdateDismissed(true);
  }, []);

  const requestPersistence = useCallback(async () => {
    const outcome = await requestPersistentBrowserStorage();
    await refreshStatus();
    return outcome;
  }, [refreshStatus]);

  let readinessLabel: OfflineReadinessBadge = 'Preparing offline access';
  if (updateAvailable) {
    readinessLabel = 'Update available';
  } else if (swState === 'unsupported' || swState === 'dev-skipped' || swState === 'failed') {
    readinessLabel = 'Offline access unavailable';
  } else if (coreVerification.ready) {
    readinessLabel = 'Ready offline';
  } else if (swState === 'ready' && !coreVerification.ready) {
    readinessLabel = 'Preparing offline access';
  }

  return {
    isOnline,
    readinessLabel,
    swState,
    coreVerification,
    storageEstimate,
    storageTemporary: storageEstimate.persisted === false,
    updateAvailable,
    updateDismissed,
    installPromptAvailable,
    isStandalone,
    isIosBrowser: detectIosBrowser(),
    triggerInstall,
    applyUpdateNow,
    dismissUpdateNotice,
    requestPersistence,
    refreshStatus,
  };
}
