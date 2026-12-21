import {
  SiteConfig,
  PromotionBanner,
  SubscriptionPackage,
  InstallationService,
  Testimonial,
  CoverageArea,
  CustomerLead,
} from '../types';
import {
  initialSiteConfig,
  initialPromotions,
  initialPackages,
  initialInstallationServices,
  initialTestimonials,
  initialCoverageAreas,
  initialLeads,
} from '../data/defaultData';

export interface SaveResult<T = any> {
  ok: boolean;
  error?: string;
  data?: T;
}

/**
 * In-Memory Runtime State synced directly with the VPS / Hosting Server (db.json).
 * Data TIDAK disimpan di localStorage browser, melainkan langsung di server VPS / Hosting (db.json).
 */
interface ServerStore {
  siteConfig: SiteConfig;
  promotions: PromotionBanner[];
  packages: SubscriptionPackage[];
  services: InstallationService[];
  testimonials: Testimonial[];
  coverageAreas: CoverageArea[];
  leads: CustomerLead[];
  lastSyncTime: string | null;
  lastUpdatedAt: string | null;
  lastFingerprint: string | null;
  hasSyncedOnce: boolean;
  serverMode: 'vps_node' | 'php_hosting' | 'connecting' | 'error';
  lastError: string | null;
  pendingMutations: number;
}

const serverStore: ServerStore = {
  siteConfig: initialSiteConfig,
  promotions: initialPromotions,
  packages: initialPackages,
  services: initialInstallationServices,
  testimonials: initialTestimonials,
  coverageAreas: initialCoverageAreas,
  leads: initialLeads,
  lastSyncTime: null,
  lastUpdatedAt: null,
  lastFingerprint: null,
  hasSyncedOnce: false,
  serverMode: 'connecting',
  lastError: null,
  pendingMutations: 0,
};

// Clear any legacy localStorage keys so browser local cache never overrides VPS server data
if (typeof window !== 'undefined') {
  try {
    const legacyKeys = [
      'amg_site_config_v1',
      'amg_promotions_v1',
      'amg_packages_v1',
      'amg_services_v1',
      'amg_testimonials_v1',
      'amg_coverage_v1',
      'amg_leads_v1',
    ];
    legacyKeys.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore storage access errors
  }
}

const notifyStorageUpdate = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('amg_storage_update'));
  }
};

const computeFingerprint = (data: {
  siteConfig: SiteConfig;
  promotions: PromotionBanner[];
  packages: SubscriptionPackage[];
  services: InstallationService[];
  testimonials: Testimonial[];
  coverageAreas: CoverageArea[];
  leads: CustomerLead[];
}) => {
  try {
    return JSON.stringify(data);
  } catch {
    return null;
  }
};

const markSyncedFingerprint = (updatedAt?: string | null) => {
  serverStore.lastUpdatedAt = updatedAt || serverStore.lastUpdatedAt;
  serverStore.lastFingerprint = computeFingerprint({
    siteConfig: serverStore.siteConfig,
    promotions: serverStore.promotions,
    packages: serverStore.packages,
    services: serverStore.services,
    testimonials: serverStore.testimonials,
    coverageAreas: serverStore.coverageAreas,
    leads: serverStore.leads,
  });
};

/**
 * Helper to call either Node.js VPS endpoint (/api/...) or Shared Hosting PHP endpoint (/api.php?action=...)
 * Uses pendingMutations lock so background polling never overwrites an in-flight save!
 */
async function postToHosting(
  nodeEndpoint: string,
  phpAction: string,
  payload?: unknown
): Promise<SaveResult> {
  serverStore.pendingMutations += 1;
  serverStore.lastError = null;
  notifyStorageUpdate();

  const options: RequestInit = {
    method: 'POST',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-cache',
      Pragma: 'no-cache',
    },
    body: payload !== undefined ? JSON.stringify(payload) : undefined,
  };

  try {
    // 1. Try VPS Node.js Express Backend (/api/...)
    let shouldTryPhp = false;
    try {
      const res = await fetch(`${nodeEndpoint}?t=${Date.now()}`, options);
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const json = await res.json();
        if (res.ok && json.success !== false) {
          serverStore.serverMode = 'vps_node';
          serverStore.hasSyncedOnce = true;
          serverStore.lastSyncTime = new Date().toLocaleTimeString('id-ID');
          serverStore.lastError = null;
          markSyncedFingerprint(json.updatedAt || json.data?.updatedAt || null);
          return { ok: true, data: json };
        }
        // Surface real Node/Express API errors immediately instead of masking them with PHP fallback
        const serverErr =
          json?.error || `Server VPS mengembalikan status error (${res.status}).`;
        throw new Error(serverErr);
      }
      // If non-JSON (e.g. static hosting returning index.html or 404), try PHP fallback
      if (res.status === 404 || res.status === 405 || contentType.includes('text/html')) {
        shouldTryPhp = true;
      } else {
        throw new Error(
          `Endpoint API VPS tidak mengembalikan JSON (HTTP ${res.status}). Pastikan server.ts berjalan.`
        );
      }
    } catch (nodeErr: any) {
      if (
        !shouldTryPhp &&
        nodeErr instanceof TypeError
      ) {
        // Network failure -> attempt PHP fallback just in case
        shouldTryPhp = true;
      } else if (!shouldTryPhp) {
        throw nodeErr;
      }
    }

    // 2. Fallback to Shared Hosting PHP Backend (/api.php?action=...)
    if (shouldTryPhp) {
      const phpRes = await fetch(`/api.php?action=${phpAction}&t=${Date.now()}`, options);
      const contentType = phpRes.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const json = await phpRes.json();
        if (phpRes.ok && json.success !== false) {
          serverStore.serverMode = 'php_hosting';
          serverStore.hasSyncedOnce = true;
          serverStore.lastSyncTime = new Date().toLocaleTimeString('id-ID');
          serverStore.lastError = null;
          markSyncedFingerprint(json.updatedAt || json.data?.updatedAt || null);
          return { ok: true, data: json };
        }
        throw new Error(
          json?.error || `Server PHP hosting gagal menyimpan data (HTTP ${phpRes.status}).`
        );
      }
    }

    throw new Error(
      'Endpoint API server tidak merespon JSON. Pastikan di VPS menjalankan "npm start" (server.ts) atau api.php tersedia di hosting.'
    );
  } catch (err: any) {
    console.error('Server sync error:', err);
    const message =
      err?.message ||
      'Gagal menyimpan ke server. Pastikan backend berjalan dan folder memiliki izin tulis (chmod).';
    serverStore.serverMode = 'error';
    serverStore.lastError = message;
    return { ok: false, error: message };
  } finally {
    serverStore.pendingMutations = Math.max(0, serverStore.pendingMutations - 1);
    notifyStorageUpdate();
  }
}

export const getServerStatus = () => ({
  lastSyncTime: serverStore.lastSyncTime,
  lastUpdatedAt: serverStore.lastUpdatedAt,
  hasSyncedOnce: serverStore.hasSyncedOnce,
  serverMode: serverStore.serverMode,
  lastError: serverStore.lastError,
  isSaving: serverStore.pendingMutations > 0,
});

// Site Config
export const getSiteConfig = (): SiteConfig => serverStore.siteConfig;

export const saveSiteConfig = async (config: SiteConfig): Promise<SaveResult> => {
  const prev = serverStore.siteConfig;
  serverStore.siteConfig = config;
  notifyStorageUpdate();
  const res = await postToHosting('/api/site-config', 'site-config', config);
  if (!res.ok) {
    serverStore.siteConfig = prev;
    notifyStorageUpdate();
  }
  return res;
};

// Promotions
export const getPromotions = (): PromotionBanner[] => serverStore.promotions;

export const savePromotions = async (promos: PromotionBanner[]): Promise<SaveResult> => {
  const prev = serverStore.promotions;
  serverStore.promotions = promos;
  notifyStorageUpdate();
  const res = await postToHosting('/api/promotions', 'promotions', promos);
  if (!res.ok) {
    serverStore.promotions = prev;
    notifyStorageUpdate();
  }
  return res;
};

// Packages
export const getPackages = (): SubscriptionPackage[] => serverStore.packages;

export const savePackages = async (pkgs: SubscriptionPackage[]): Promise<SaveResult> => {
  const prev = serverStore.packages;
  serverStore.packages = pkgs;
  notifyStorageUpdate();
  const res = await postToHosting('/api/packages', 'packages', pkgs);
  if (!res.ok) {
    serverStore.packages = prev;
    notifyStorageUpdate();
  }
  return res;
};

// Installation Services
export const getInstallationServices = (): InstallationService[] => serverStore.services;

export const saveInstallationServices = async (
  services: InstallationService[]
): Promise<SaveResult> => {
  const prev = serverStore.services;
  serverStore.services = services;
  notifyStorageUpdate();
  const res = await postToHosting('/api/services', 'services', services);
  if (!res.ok) {
    serverStore.services = prev;
    notifyStorageUpdate();
  }
  return res;
};

// Testimonials
export const getTestimonials = (): Testimonial[] => serverStore.testimonials;

export const saveTestimonials = async (
  testimonials: Testimonial[]
): Promise<SaveResult> => {
  const prev = serverStore.testimonials;
  serverStore.testimonials = testimonials;
  notifyStorageUpdate();
  const res = await postToHosting('/api/testimonials', 'testimonials', testimonials);
  if (!res.ok) {
    serverStore.testimonials = prev;
    notifyStorageUpdate();
  }
  return res;
};

// Coverage Areas
export const getCoverageAreas = (): CoverageArea[] => serverStore.coverageAreas;

export const saveCoverageAreas = async (
  areas: CoverageArea[]
): Promise<SaveResult> => {
  const prev = serverStore.coverageAreas;
  serverStore.coverageAreas = areas;
  notifyStorageUpdate();
  const res = await postToHosting('/api/coverage', 'coverage', areas);
  if (!res.ok) {
    serverStore.coverageAreas = prev;
    notifyStorageUpdate();
  }
  return res;
};

// Customer Leads
export const getCustomerLeads = (): CustomerLead[] => serverStore.leads;

export const saveCustomerLeads = async (leads: CustomerLead[]): Promise<SaveResult> => {
  const prev = serverStore.leads;
  serverStore.leads = leads;
  notifyStorageUpdate();
  const res = await postToHosting('/api/leads', 'leads', leads);
  if (!res.ok) {
    serverStore.leads = prev;
    notifyStorageUpdate();
  }
  return res;
};

export const addCustomerLead = async (
  lead: Omit<CustomerLead, 'id' | 'createdAt' | 'status'>
): Promise<SaveResult<CustomerLead>> => {
  const newLead: CustomerLead = {
    ...lead,
    id: 'lead-' + Date.now(),
    status: 'Baru',
    createdAt: new Date().toLocaleString('id-ID', {
      dateStyle: 'short',
      timeStyle: 'short',
    }),
  };
  const prev = serverStore.leads;
  serverStore.leads = [newLead, ...serverStore.leads];
  notifyStorageUpdate();

  const res = await postToHosting('/api/leads/add', 'leads-add', lead);
  if (res.ok && res.data && Array.isArray(res.data.leads)) {
    serverStore.leads = res.data.leads;
    markSyncedFingerprint(res.data.updatedAt || null);
    notifyStorageUpdate();
    return { ok: true, data: res.data.newLead || newLead };
  }
  if (!res.ok) {
    serverStore.leads = prev;
    notifyStorageUpdate();
    return { ok: false, error: res.error };
  }
  return { ok: true, data: newLead };
};

// Fetch all data directly from the VPS / Hosting Server
export const fetchServerData = async (force = false): Promise<boolean> => {
  // Skip background poll if a save request is currently in-flight to prevent race conditions!
  if (serverStore.pendingMutations > 0) {
    return false;
  }

  let data: any = null;
  let detectedMode: 'vps_node' | 'php_hosting' | null = null;

  // 1. Try VPS Node.js Express Backend (/api/data)
  try {
    const res = await fetch(`/api/data?t=${Date.now()}`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      data = await res.json();
      detectedMode = 'vps_node';
    }
  } catch {
    // Fallback to PHP endpoint
  }

  // 2. Try Shared Hosting PHP Backend (/api.php?action=data)
  if (!data) {
    try {
      const phpRes = await fetch(`/api.php?action=data&t=${Date.now()}`, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache',
          Pragma: 'no-cache',
        },
      });
      const contentType = phpRes.headers.get('content-type') || '';
      if (phpRes.ok && contentType.includes('application/json')) {
        data = await phpRes.json();
        detectedMode = 'php_hosting';
      }
    } catch {
      // Server unreachable
    }
  }

  // Re-check pendingMutations after network roundtrip before applying fetched state
  if (serverStore.pendingMutations > 0) {
    return false;
  }

  if (!data || !detectedMode) {
    serverStore.serverMode = 'error';
    serverStore.lastError =
      'Tidak dapat terhubung ke API server (/api/data atau /api.php). Pastikan backend aktif.';
    notifyStorageUpdate();
    return false;
  }

  const prevMode = serverStore.serverMode;
  const hadError = Boolean(serverStore.lastError);
  serverStore.serverMode = detectedMode;
  serverStore.lastError = null;
  serverStore.hasSyncedOnce = true;

  // Only seed missing fields so a partial save on fresh PHP hosting never wipes existing keys
  const missingFields: Record<string, unknown> = {};
  if (!data.siteConfig) missingFields.siteConfig = serverStore.siteConfig || initialSiteConfig;
  if (!Array.isArray(data.promotions)) {
    missingFields.promotions = serverStore.promotions || initialPromotions;
  }
  if (!Array.isArray(data.packages)) {
    missingFields.packages = serverStore.packages || initialPackages;
  }
  if (!Array.isArray(data.services)) {
    missingFields.services = serverStore.services || initialInstallationServices;
  }
  if (!Array.isArray(data.testimonials)) {
    missingFields.testimonials = serverStore.testimonials || initialTestimonials;
  }
  if (!Array.isArray(data.coverageAreas)) {
    missingFields.coverageAreas = serverStore.coverageAreas || initialCoverageAreas;
  }
  if (!Array.isArray(data.leads)) {
    missingFields.leads = serverStore.leads || initialLeads;
  }

  const nextSnapshot = {
    siteConfig: data.siteConfig || (missingFields.siteConfig as SiteConfig),
    promotions: Array.isArray(data.promotions)
      ? data.promotions
      : (missingFields.promotions as PromotionBanner[]),
    packages: Array.isArray(data.packages)
      ? data.packages
      : (missingFields.packages as SubscriptionPackage[]),
    services: Array.isArray(data.services)
      ? data.services
      : (missingFields.services as InstallationService[]),
    testimonials: Array.isArray(data.testimonials)
      ? data.testimonials
      : (missingFields.testimonials as Testimonial[]),
    coverageAreas: Array.isArray(data.coverageAreas)
      ? data.coverageAreas
      : (missingFields.coverageAreas as CoverageArea[]),
    leads: Array.isArray(data.leads)
      ? data.leads
      : (missingFields.leads as CustomerLead[]),
  };

  if (Object.keys(missingFields).length > 0) {
    await postToHosting('/api/import', 'import', missingFields);
  }

  const nextFingerprint = computeFingerprint(nextSnapshot);
  const incomingUpdatedAt = typeof data.updatedAt === 'string' ? data.updatedAt : null;

  const hasDataChanged =
    force ||
    (incomingUpdatedAt !== null && incomingUpdatedAt !== serverStore.lastUpdatedAt) ||
    (nextFingerprint !== null && nextFingerprint !== serverStore.lastFingerprint);

  if (hasDataChanged) {
    serverStore.siteConfig = nextSnapshot.siteConfig;
    serverStore.promotions = nextSnapshot.promotions;
    serverStore.packages = nextSnapshot.packages;
    serverStore.services = nextSnapshot.services;
    serverStore.testimonials = nextSnapshot.testimonials;
    serverStore.coverageAreas = nextSnapshot.coverageAreas;
    serverStore.leads = nextSnapshot.leads;
    serverStore.lastUpdatedAt = incomingUpdatedAt;
    serverStore.lastFingerprint = nextFingerprint;
    serverStore.lastSyncTime = new Date().toLocaleTimeString('id-ID');
    notifyStorageUpdate();
    return true;
  }

  // Avoid creating new object references or re-rendering forms when nothing changed
  if (prevMode !== detectedMode || hadError || !serverStore.lastSyncTime) {
    serverStore.lastSyncTime = new Date().toLocaleTimeString('id-ID');
    notifyStorageUpdate();
  }
  return true;
};

// Export & Import Helpers
export const exportAllDataAsJSON = () => {
  const exportData = {
    siteConfig: getSiteConfig(),
    promotions: getPromotions(),
    packages: getPackages(),
    services: getInstallationServices(),
    testimonials: getTestimonials(),
    coverage: getCoverageAreas(),
    leads: getCustomerLeads(),
    exportedAt: new Date().toISOString(),
  };

  const blob = new Blob([JSON.stringify(exportData, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `akbar-media-group-backup-${new Date()
    .toISOString()
    .slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const importAllDataFromJSON = async (jsonString: string): Promise<SaveResult> => {
  let data: any;
  try {
    data = JSON.parse(jsonString);
    if (!data || typeof data !== 'object') {
      return { ok: false, error: 'Format file JSON tidak valid.' };
    }
  } catch {
    return { ok: false, error: 'Gagal membaca file backup. Pastikan format JSON valid.' };
  }

  const prev = {
    siteConfig: serverStore.siteConfig,
    promotions: serverStore.promotions,
    packages: serverStore.packages,
    services: serverStore.services,
    testimonials: serverStore.testimonials,
    coverageAreas: serverStore.coverageAreas,
    leads: serverStore.leads,
  };

  if (data.siteConfig) serverStore.siteConfig = data.siteConfig;
  if (Array.isArray(data.promotions)) serverStore.promotions = data.promotions;
  if (Array.isArray(data.packages)) serverStore.packages = data.packages;
  if (Array.isArray(data.services)) serverStore.services = data.services;
  if (Array.isArray(data.testimonials)) serverStore.testimonials = data.testimonials;
  if (Array.isArray(data.coverage || data.coverageAreas)) {
    serverStore.coverageAreas = data.coverage || data.coverageAreas;
  }
  if (Array.isArray(data.leads)) serverStore.leads = data.leads;
  notifyStorageUpdate();

  const res = await postToHosting('/api/import', 'import', data);
  if (!res.ok) {
    Object.assign(serverStore, prev);
    notifyStorageUpdate();
  }
  return res;
};

export const resetAllDataToDefault = async (): Promise<SaveResult> => {
  const prev = {
    siteConfig: serverStore.siteConfig,
    promotions: serverStore.promotions,
    packages: serverStore.packages,
    services: serverStore.services,
    testimonials: serverStore.testimonials,
    coverageAreas: serverStore.coverageAreas,
    leads: serverStore.leads,
  };

  serverStore.siteConfig = initialSiteConfig;
  serverStore.promotions = initialPromotions;
  serverStore.packages = initialPackages;
  serverStore.services = initialInstallationServices;
  serverStore.testimonials = initialTestimonials;
  serverStore.coverageAreas = initialCoverageAreas;
  serverStore.leads = initialLeads;
  notifyStorageUpdate();

  const res = await postToHosting('/api/reset', 'reset');
  if (!res.ok) {
    Object.assign(serverStore, prev);
    notifyStorageUpdate();
  }
  return res;
};

// WhatsApp Link Generator Utility
export const generateWhatsAppLink = (
  phone: string,
  message: string
): string => {
  const cleanPhone = phone.replace(/[^0-9]/g, '');
  const formattedPhone = cleanPhone.startsWith('0')
    ? '62' + cleanPhone.slice(1)
    : cleanPhone;
  return `https://wa.me/${formattedPhone}?text=${encodeURIComponent(message)}`;
};
