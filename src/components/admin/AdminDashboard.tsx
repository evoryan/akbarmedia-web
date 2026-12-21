import React, { useState } from 'react';
import {
  SiteConfig,
  PromotionBanner,
  SubscriptionPackage,
  InstallationService,
  Testimonial,
  CoverageArea,
  CustomerLead,
} from '../../types';
import { PromoManager } from './PromoManager';
import { PackagesManager } from './PackagesManager';
import { ServicesManager } from './ServicesManager';
import { CustomerLeadsManager } from './CustomerLeadsManager';
import { TestimonialsManager } from './TestimonialsManager';
import { CoverageManager } from './CoverageManager';
import { SiteConfigManager } from './SiteConfigManager';
import { DeployGuideModal } from './DeployGuideModal';
import {
  exportAllDataAsJSON,
  importAllDataFromJSON,
  resetAllDataToDefault,
  getServerStatus,
  fetchServerData,
  SaveResult,
} from '../../utils/storage';
import {
  LayoutDashboard,
  Tag,
  Wifi,
  Wrench,
  Users,
  Star,
  MapPin,
  Settings,
  UploadCloud,
  Download,
  RotateCcw,
  LogOut,
  ExternalLink,
  ShieldCheck,
  FileJson,
  Server,
  RefreshCw,
} from 'lucide-react';

interface AdminDashboardProps {
  siteConfig: SiteConfig;
  promotions: PromotionBanner[];
  packages: SubscriptionPackage[];
  services: InstallationService[];
  testimonials: Testimonial[];
  coverageAreas: CoverageArea[];
  leads: CustomerLead[];
  onUpdateSiteConfig: (config: SiteConfig) => Promise<SaveResult> | void;
  onUpdatePromotions: (promos: PromotionBanner[]) => Promise<SaveResult> | void;
  onUpdatePackages: (pkgs: SubscriptionPackage[]) => Promise<SaveResult> | void;
  onUpdateServices: (services: InstallationService[]) => Promise<SaveResult> | void;
  onUpdateTestimonials: (testimonials: Testimonial[]) => Promise<SaveResult> | void;
  onUpdateCoverage: (areas: CoverageArea[]) => Promise<SaveResult> | void;
  onUpdateLeads: (leads: CustomerLead[]) => Promise<SaveResult> | void;
  onRefreshAllData: () => void;
  onExitAdmin: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  siteConfig,
  promotions,
  packages,
  services,
  testimonials,
  coverageAreas,
  leads,
  onUpdateSiteConfig,
  onUpdatePromotions,
  onUpdatePackages,
  onUpdateServices,
  onUpdateTestimonials,
  onUpdateCoverage,
  onUpdateLeads,
  onRefreshAllData,
  onExitAdmin,
}) => {
  const [activeTab, setActiveTab] = useState<
    'leads' | 'promos' | 'packages' | 'services' | 'testimonials' | 'coverage' | 'settings'
  >('leads');

  const [isDeployGuideOpen, setIsDeployGuideOpen] = useState(false);
  const [isManualSyncing, setIsManualSyncing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const serverStatus = getServerStatus();

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setStatusMessage({ text, type });
    setTimeout(() => setStatusMessage(null), 4500);
  };

  const handleManualSync = async () => {
    setIsManualSyncing(true);
    const ok = await fetchServerData(true);
    setIsManualSyncing(false);
    if (ok) {
      onRefreshAllData();
      showToast('Data berhasil disinkronkan dari server.');
    } else {
      showToast('Gagal menyinkronkan data dari server. Periksa koneksi API.', 'error');
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const content = event.target?.result as string;
      if (content) {
        const res = await importAllDataFromJSON(content);
        if (res.ok) {
          showToast('Berhasil mengimpor data backup JSON ke Server!');
          onRefreshAllData();
        } else {
          showToast(res.error || 'Gagal mengimpor file backup. Format JSON tidak valid.', 'error');
        }
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleResetData = async () => {
    const res = await resetAllDataToDefault();
    onRefreshAllData();
    if (res.ok) {
      showToast('Seluruh data di Server telah direset ke pengaturan awal.');
    } else {
      showToast(res.error || 'Gagal mereset data di server.', 'error');
    }
  };

  const newLeadsCount = leads.filter((l) => l.status === 'Baru').length;

  const engineLabel =
    serverStatus.serverMode === 'php_hosting'
      ? 'PHP Hosting (db.json)'
      : 'VPS Node (db.json)';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-['Plus_Jakarta_Sans',sans-serif] pb-20">
      {/* Top Header Bar */}
      <header className="bg-slate-900 border-b border-slate-800 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-20">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-base font-black text-white">
                    {siteConfig.companyName}
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-amber-500 text-slate-950">
                    CMS ADMIN
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-md text-[10px] font-bold border flex items-center gap-1.5 ${
                      serverStatus.serverMode === 'error'
                        ? 'bg-red-500/15 text-red-400 border-red-500/30'
                        : serverStatus.isSaving
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                        : serverStatus.serverMode === 'connecting' || !serverStatus.hasSyncedOnce
                        ? 'bg-slate-800 text-slate-300 border-slate-700'
                        : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                    }`}
                  >
                    <Server className="w-3 h-3" />
                    <span>
                      {serverStatus.isSaving
                        ? `Menyimpan ke ${engineLabel}...`
                        : serverStatus.serverMode === 'error'
                        ? 'Gagal Terhubung ke API Server'
                        : serverStatus.serverMode === 'connecting' || !serverStatus.hasSyncedOnce
                        ? 'Menghubungkan ke server...'
                        : `Tersimpan di ${engineLabel}${
                            serverStatus.lastSyncTime ? ` • Sync ${serverStatus.lastSyncTime}` : ''
                          }`}
                    </span>
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  Data tersimpan di server ({engineLabel}) & sinkron otomatis pada domain yang sama
                </p>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="flex items-center gap-2">
              <button
                onClick={handleManualSync}
                disabled={isManualSyncing}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white rounded-xl text-xs font-bold border border-slate-700 flex items-center gap-1.5 disabled:opacity-60"
                title="Ambil data terbaru dari server"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${isManualSyncing ? 'animate-spin' : ''}`} />
                <span className="hidden md:inline">Sync</span>
              </button>

              <button
                onClick={() => setIsDeployGuideOpen(true)}
                className="px-3.5 py-2 bg-red-600/20 hover:bg-red-600 text-red-300 hover:text-white rounded-xl text-xs font-bold transition-all border border-red-500/30 flex items-center gap-1.5"
              >
                <UploadCloud className="w-4 h-4" />
                <span className="hidden sm:inline">Panduan Deploy VPS</span>
              </button>

              <button
                onClick={exportAllDataAsJSON}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700"
                title="Unduh Backup Data JSON"
              >
                <Download className="w-4 h-4" />
              </button>

              <label
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 cursor-pointer"
                title="Import Backup Data JSON"
              >
                <FileJson className="w-4 h-4 text-emerald-400" />
                <input
                  type="file"
                  accept=".json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </label>

              <button
                onClick={handleResetData}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-red-400 border border-slate-700"
                title="Reset Data ke Default"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <button
                onClick={onExitAdmin}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white rounded-xl text-xs font-bold border border-slate-700 flex items-center gap-1.5"
              >
                <LogOut className="w-4 h-4 text-amber-400" />
                <span>Ke Website</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        {serverStatus.lastError && (
          <div className="mb-6 p-4 rounded-2xl bg-red-500/20 border border-red-500/40 text-red-300 text-xs font-bold flex items-center justify-between">
            <span>{serverStatus.lastError}</span>
          </div>
        )}

        {statusMessage && (
          <div
            className={`mb-6 p-4 rounded-2xl border text-xs font-bold flex items-center justify-between ${
              statusMessage.type === 'error'
                ? 'bg-red-500/20 border-red-500/40 text-red-300'
                : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
            }`}
          >
            <span>{statusMessage.text}</span>
            <button
              onClick={() => setStatusMessage(null)}
              className={
                statusMessage.type === 'error'
                  ? 'text-red-400 hover:text-white ml-4'
                  : 'text-emerald-400 hover:text-white ml-4'
              }
            >
              ✕
            </button>
          </div>
        )}

        {/* Metric Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Lead Pendaftaran Baru
              </span>
              <div className="text-2xl font-black text-white mt-1">
                {newLeadsCount} <span className="text-xs text-slate-400 font-normal">/ {leads.length} Total</span>
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-red-600/10 text-red-500 border border-red-500/20">
              <Users className="w-6 h-6" />
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Promo Aktif
              </span>
              <div className="text-2xl font-black text-white mt-1">
                {promotions.filter((p) => p.isActive).length} <span className="text-xs text-slate-400 font-normal">Banner</span>
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-blue-600/10 text-blue-400 border border-blue-500/20">
              <Tag className="w-6 h-6" />
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Paket Langganan
              </span>
              <div className="text-2xl font-black text-white mt-1">
                {packages.length} <span className="text-xs text-slate-400 font-normal">Paket</span>
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-600/10 text-emerald-400 border border-emerald-500/20">
              <Wifi className="w-6 h-6" />
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Testimoni
              </span>
              <div className="text-2xl font-black text-white mt-1">
                {testimonials.filter((t) => t.isApproved).length} <span className="text-xs text-slate-400 font-normal">Disetujui</span>
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-amber-600/10 text-amber-400 border border-amber-500/20">
              <Star className="w-6 h-6" />
            </div>
          </div>
        </div>

        {/* Tab Navigation Menu */}
        <div className="flex items-center gap-2 overflow-x-auto pb-3 mb-8 border-b border-slate-800 scrollbar-none">
          <button
            onClick={() => setActiveTab('leads')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'leads'
                ? 'bg-red-600 text-white shadow-lg'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Data Pelanggan ({leads.length})</span>
            {newLeadsCount > 0 && (
              <span className="w-2 h-2 rounded-full bg-white animate-pulse"></span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('promos')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'promos'
                ? 'bg-red-600 text-white shadow-lg'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
            }`}
          >
            <Tag className="w-4 h-4" />
            <span>Konten Promosi ({promotions.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('packages')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'packages'
                ? 'bg-red-600 text-white shadow-lg'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
            }`}
          >
            <Wifi className="w-4 h-4" />
            <span>Paket Langganan ({packages.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('services')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'services'
                ? 'bg-red-600 text-white shadow-lg'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
            }`}
          >
            <Wrench className="w-4 h-4" />
            <span>Layanan Instalasi ({services.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('testimonials')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'testimonials'
                ? 'bg-red-600 text-white shadow-lg'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
            }`}
          >
            <Star className="w-4 h-4" />
            <span>Testimoni ({testimonials.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('coverage')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'coverage'
                ? 'bg-red-600 text-white shadow-lg'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
            }`}
          >
            <MapPin className="w-4 h-4" />
            <span>Area Jangkauan ({coverageAreas.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('settings')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'settings'
                ? 'bg-red-600 text-white shadow-lg'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
            }`}
          >
            <Settings className="w-4 h-4" />
            <span>Pengaturan & PIN</span>
          </button>
        </div>

        {/* Tab Content Display */}
        <div className="bg-slate-900/80 rounded-3xl border border-slate-800 p-6 sm:p-8 shadow-xl">
          {activeTab === 'leads' && (
            <CustomerLeadsManager
              leads={leads}
              onSaveLeads={onUpdateLeads}
              whatsappNumber={siteConfig.whatsappNumber}
            />
          )}

          {activeTab === 'promos' && (
            <PromoManager
              promotions={promotions}
              onSavePromotions={onUpdatePromotions}
            />
          )}

          {activeTab === 'packages' && (
            <PackagesManager
              packages={packages}
              onSavePackages={onUpdatePackages}
            />
          )}

          {activeTab === 'services' && (
            <ServicesManager
              services={services}
              onSaveServices={onUpdateServices}
            />
          )}

          {activeTab === 'testimonials' && (
            <TestimonialsManager
              testimonials={testimonials}
              onSaveTestimonials={onUpdateTestimonials}
            />
          )}

          {activeTab === 'coverage' && (
            <CoverageManager
              coverageAreas={coverageAreas}
              onSaveCoverage={onUpdateCoverage}
            />
          )}

          {activeTab === 'settings' && (
            <SiteConfigManager
              siteConfig={siteConfig}
              onSaveSiteConfig={onUpdateSiteConfig}
            />
          )}
        </div>
      </main>

      {/* Deploy Guide Modal */}
      <DeployGuideModal
        isOpen={isDeployGuideOpen}
        onClose={() => setIsDeployGuideOpen(false)}
        onExportBackup={exportAllDataAsJSON}
      />
    </div>
  );
};
