import React, { useState } from 'react';
import {
  AlertTriangle,
  Download,
  Droplets,
  History,
  Layers,
  Plus,
  Search,
  Syringe,
  X,
} from 'lucide-react';
import { useFarm } from '../../context/FarmContext';
import { downloadCsvReport } from '../../utils/calculations';
import { SupplierEmblem } from '../Avatars';

export const InventoryView: React.FC = () => {
  const {
    t,
    feedStock,
    medicalStock,
    disinfectants,
    purchaseOrders,
    suppliers,
    allocations,
    createPurchaseOrder,
    addSupplier,
    pushToast,
  } = useFarm();

  const [searchQuery, setSearchQuery] = useState('');
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [poSupplier, setPoSupplier] = useState(suppliers[0]?.name || 'AgriFeed Corp');
  const [poItem, setPoItem] = useState('Grower Feed (Pellets) - 50x Bags');
  const [poQty, setPoQty] = useState('2,500 kg (50 bags)');
  const [poFeedId, setPoFeedId] = useState<string>('fs-2');
  const [poAddBags, setPoAddBags] = useState<string>('50');

  const [vendorModalOpen, setVendorModalOpen] = useState(false);
  const [vendorName, setVendorName] = useState('');
  const [vendorSpec, setVendorSpec] = useState('');
  const [vendorSla, setVendorSla] = useState('24h SLA');

  const lowStockFeeds = feedStock.filter(
    (f) => Math.round((f.bagsRemaining / f.bagCapacityMax) * 100) <= f.reorderThresholdPct
  );
  const criticalFeed = lowStockFeeds[0] || null;

  const filteredMeds = medicalStock.filter(
    (m) =>
      m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.category.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredDisinfectants = disinfectants.filter(
    (d) =>
      d.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      d.concentration.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleOpenQuickReorder = (feedId: string, feedName: string) => {
    setPoFeedId(feedId);
    setPoSupplier('AgriFeed Corp');
    setPoItem(`${feedName} — Replenishment`);
    setPoAddBags('60');
    setPoQty('3,000 kg (60 bags)');
    setPoModalOpen(true);
  };

  const handleSubmitPo = (e: React.FormEvent) => {
    e.preventDefault();
    createPurchaseOrder({
      supplierName: poSupplier,
      itemSummary: poItem,
      quantityDisplay: poQty,
      restockFeedId: poFeedId || undefined,
      addBags: poAddBags ? Number(poAddBags) : undefined,
    });
    setPoModalOpen(false);
  };

  const handleAddVendor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendorName.trim()) return;
    addSupplier({
      name: vendorName.trim(),
      specialty: vendorSpec.trim() || 'Farm Supplies',
      slaNote: vendorSla.trim() || '48h SLA',
      logoType: 'feed',
    });
    setVendorName('');
    setVendorSpec('');
    setVendorModalOpen(false);
  };

  const handleExportLogs = () => {
    const headers = ['Item', 'Category/Silo', 'Quantity', 'Threshold %', 'Status'];
    const rows = [
      ...feedStock.map((f) => [
        f.name,
        f.siloName,
        `${f.bagsRemaining} bags`,
        `${f.reorderThresholdPct}%`,
        Math.round((f.bagsRemaining / f.bagCapacityMax) * 100) <= f.reorderThresholdPct
          ? 'Critical Low'
          : 'Optimal',
      ]),
      ...medicalStock.map((m) => [m.name, m.category, m.stockDisplay, 'N/A', m.status]),
    ];
    downloadCsvReport(`PoultryMitra_Inventory_${new Date().toISOString().split('T')[0]}.csv`, headers, rows);
    pushToast('Exported inventory stock CSV.');
  };

  return (
    <div className="flex flex-col gap-6 pb-8">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-on-surface tracking-tight">
            {t('inventoryTitle')}
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">{t('inventorySubtitle')}</p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleExportLogs}
            className="bg-surface-container-high text-on-surface px-4 py-2 rounded-lg text-sm font-medium hover:bg-surface-variant transition-colors flex items-center gap-2 whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-primary" />
            <span>Export Logs</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPoFeedId('fs-2');
              setPoItem('Grower Feed (Pellets) - 50x Bags');
              setPoAddBags('50');
              setPoQty('2,500 kg (50 bags)');
              setPoModalOpen(true);
            }}
            className="bg-primary text-on-primary px-4 py-2 rounded-lg text-sm font-semibold hover:bg-primary/90 transition-colors flex items-center gap-2 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New Re-Order</span>
          </button>
        </div>
      </div>

      {/* Automated Low-Stock Alert Banner */}
      {criticalFeed && (
        <div className="bg-error-container/85 text-on-error-container p-4 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border border-error/25">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-error shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-sm font-bold">
                Low Stock Alert: {criticalFeed.name} ({criticalFeed.batchTag})
              </h2>
              <p className="text-xs mt-0.5">
                Current reserves at{' '}
                <strong className="font-mono">
                  {Math.round((criticalFeed.bagsRemaining / criticalFeed.bagCapacityMax) * 100)}%
                </strong>{' '}
                capacity ({criticalFeed.bagsRemaining} bags remaining). Estimated depletion in ~36 hours based on daily flock consumption.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleOpenQuickReorder(criticalFeed.id, criticalFeed.name)}
            className="bg-error text-on-error px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap hover:bg-error/90 shrink-0"
          >
            Quick Re-Order
          </button>
        </div>
      )}

      {/* Bento Grid: Feed Stock Levels + Quick Re-Order Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Feed Stock Levels Card */}
        <div className="lg:col-span-2 bg-surface-container-lowest p-6 rounded-xl border border-outline-variant/80 flex flex-col justify-between">
          <div>
            <div className="flex justify-between items-center mb-2">
              <h3 className="font-display text-lg font-bold text-on-surface">Feed Stock Levels</h3>
              <span className="text-xs font-semibold text-primary">
                {lowStockFeeds.length > 0 ? `${lowStockFeeds.length} Silo Critical` : 'All Silos Optimal'}
              </span>
            </div>
            <p className="text-xs text-on-surface-variant mb-5">
              Granular overview of Starter, Grower, and Finisher feeds distributed across silo compartments.
            </p>

            <div className="space-y-4">
              {feedStock.map((feed) => {
                const pct = Math.min(
                  100,
                  Math.round((feed.bagsRemaining / feed.bagCapacityMax) * 100)
                );
                const isCritical = pct <= feed.reorderThresholdPct;
                return (
                  <div
                    key={feed.id}
                    className="p-4 bg-surface-container-low rounded-xl border border-outline-variant/70"
                  >
                    <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
                      <div>
                        <span className="text-sm font-bold text-on-surface">{feed.name}</span>
                        <span className="text-xs text-on-surface-variant ml-2">
                          · {feed.siloName}
                        </span>
                      </div>
                      <span
                        className={`text-xs font-mono font-bold tabular-nums ${
                          isCritical ? 'text-error' : 'text-primary'
                        }`}
                      >
                        {feed.bagsRemaining} Bags ({pct}%){isCritical ? ' — Critical' : ''}
                      </span>
                    </div>
                    <div className="w-full bg-surface-dim h-2.5 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isCritical ? 'bg-error' : 'bg-primary-container'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-outline-variant/60 flex justify-between items-center text-xs text-on-surface-variant">
            <span>Auto-reorder alert threshold configured at 20%</span>
            <span className="font-mono text-primary font-semibold">3 Active Silos</span>
          </div>
        </div>

        {/* Quick Re-Order Logs Card */}
        <div className="bg-surface-container-lowest p-6 rounded-xl border border-outline-variant/80 flex flex-col justify-between">
          <div>
            <div className="flex justify-between items-center mb-2">
              <h3 className="font-display text-lg font-bold text-on-surface">
                Quick Re-Order Logs
              </h3>
              <History className="w-4 h-4 text-primary" />
            </div>
            <p className="text-xs text-on-surface-variant mb-4">
              Recent supplier dispatches and replenishment orders.
            </p>

            <div className="space-y-3">
              {purchaseOrders.slice(0, 4).map((po) => (
                <div
                  key={po.id}
                  className="p-3.5 bg-surface-container-low rounded-xl border border-outline-variant/70"
                >
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-sm font-bold text-on-surface truncate">
                      {po.supplierName}
                    </span>
                    <span
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded shrink-0 ${
                        po.status === 'Delivered'
                          ? 'bg-surface-variant text-on-surface'
                          : 'bg-primary-fixed text-on-primary-fixed'
                      }`}
                    >
                      {po.status}
                    </span>
                  </div>
                  <p className="text-xs text-on-surface-variant mt-1">
                    {po.itemSummary} · {po.orderDate}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-outline-variant/60">
            <button
              type="button"
              onClick={() => handleOpenQuickReorder('fs-2', 'Grower Feed (Pellets)')}
              className="w-full py-2 bg-surface-container-high text-on-surface rounded-lg text-xs font-semibold hover:bg-surface-variant transition-colors"
            >
              Place New Replenishment Order
            </button>
          </div>
        </div>
      </div>

      {/* Filter Search Bar for Secondary Tables */}
      <div className="flex items-center gap-2 bg-surface-container-lowest border border-outline-variant/80 rounded-xl px-4 py-2.5 max-w-md">
        <Search className="w-4 h-4 text-on-surface-variant shrink-0" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Filter vaccines, supplements, or disinfectants..."
          className="w-full bg-transparent text-sm text-on-surface focus:outline-none"
        />
      </div>

      {/* Secondary Grid: Vaccines & Disinfectants */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Vaccines & Medicine Stock */}
        <div className="bg-surface-container-lowest p-6 rounded-xl border border-outline-variant/80">
          <div className="flex justify-between items-center mb-2">
            <h3 className="font-display text-base font-bold text-on-surface">
              Vaccines & Medicine Stock
            </h3>
            <Syringe className="w-4 h-4 text-tertiary" />
          </div>
          <p className="text-xs text-on-surface-variant mb-4">
            Cold-chain monitored medical inventory and remaining quantities.
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-outline-variant text-on-surface-variant font-semibold">
                  <th className="py-2.5 pr-2">Item Name</th>
                  <th className="py-2.5 pr-2">Category</th>
                  <th className="py-2.5 pr-2">Stock</th>
                  <th className="py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/50">
                {filteredMeds.map((med) => (
                  <tr key={med.id}>
                    <td className="py-3 pr-2 font-semibold text-on-surface">{med.name}</td>
                    <td className="py-3 pr-2 text-on-surface-variant">{med.category}</td>
                    <td className="py-3 pr-2 font-mono tabular-nums">{med.stockDisplay}</td>
                    <td className="py-3">
                      <span
                        className={`px-2 py-0.5 rounded font-semibold ${
                          med.status === 'Low Stock'
                            ? 'bg-error-container text-on-error-container'
                            : 'bg-primary-fixed text-on-primary-fixed'
                        }`}
                      >
                        {med.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Water Disinfectant Inventory */}
        <div className="bg-surface-container-lowest p-6 rounded-xl border border-outline-variant/80">
          <div className="flex justify-between items-center mb-2">
            <h3 className="font-display text-base font-bold text-on-surface">
              Water Disinfectant Inventory
            </h3>
            <Droplets className="w-4 h-4 text-primary" />
          </div>
          <p className="text-xs text-on-surface-variant mb-4">
            Sanitizers and chlorine agents for bio-security drinking pipelines.
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-outline-variant text-on-surface-variant font-semibold">
                  <th className="py-2.5 pr-2">Disinfectant Agent</th>
                  <th className="py-2.5 pr-2">Concentration</th>
                  <th className="py-2.5 pr-2">Volume</th>
                  <th className="py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/50">
                {filteredDisinfectants.map((dis) => (
                  <tr key={dis.id}>
                    <td className="py-3 pr-2 font-semibold text-on-surface">{dis.name}</td>
                    <td className="py-3 pr-2 text-on-surface-variant">{dis.concentration}</td>
                    <td className="py-3 pr-2 font-mono tabular-nums">{dis.availableVolume}</td>
                    <td className="py-3">
                      <span
                        className={`px-2 py-0.5 rounded font-semibold ${
                          dis.status === 'Re-order'
                            ? 'bg-error-container text-on-error-container'
                            : 'bg-primary-fixed text-on-primary-fixed'
                        }`}
                      >
                        {dis.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Supplier Management & Batch Allocation Tracking */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Supplier Management */}
        <div className="bg-surface-container-lowest p-6 rounded-xl border border-outline-variant/80">
          <div className="flex justify-between items-center mb-2">
            <h3 className="font-display text-base font-bold text-on-surface">
              Supplier Management
            </h3>
            <button
              type="button"
              onClick={() => setVendorModalOpen(true)}
              className="text-primary text-xs font-semibold hover:underline flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add Vendor
            </button>
          </div>
          <p className="text-xs text-on-surface-variant mb-4">
            Contracted agricultural feed and veterinary supply distributors.
          </p>

          <div className="space-y-3">
            {suppliers.map((sup) => (
              <div
                key={sup.id}
                className="p-3.5 bg-surface-container-low rounded-xl border border-outline-variant/70 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <SupplierEmblem type={sup.logoType} />
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-on-surface truncate">{sup.name}</h4>
                    <p className="text-xs text-on-surface-variant truncate">
                      {sup.specialty} · {sup.slaNote}
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 bg-primary-fixed text-on-primary-fixed rounded-md text-xs font-semibold shrink-0">
                  Verified
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Batch Allocation Tracking */}
        <div className="bg-surface-container-lowest p-6 rounded-xl border border-outline-variant/80">
          <div className="flex justify-between items-center mb-2">
            <h3 className="font-display text-base font-bold text-on-surface">
              Batch Allocation Tracking
            </h3>
            <Layers className="w-4 h-4 text-primary" />
          </div>
          <p className="text-xs text-on-surface-variant mb-4">
            Feed resource distribution mapping across active poultry houses.
          </p>

          <div className="space-y-3">
            {allocations.map((alloc) => (
              <div
                key={alloc.id}
                className="p-3.5 bg-surface-container-low rounded-xl border border-outline-variant/70 flex items-center justify-between gap-3"
              >
                <div>
                  <h4 className="text-sm font-bold text-on-surface">{alloc.houseLabel}</h4>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Assigned: {alloc.assignedFeed} ({alloc.rateNote})
                  </p>
                </div>
                <span
                  className={`text-xs font-semibold ${
                    alloc.status === 'Active' ? 'text-primary' : 'text-on-surface-variant'
                  }`}
                >
                  {alloc.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Modal: New Re-Order */}
      {poModalOpen && (
        <div className="fixed inset-0 z-50 bg-on-surface/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl max-w-md w-full shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant">
              <h3 className="font-display text-base font-bold">Submit Replenishment Order</h3>
              <button type="button" onClick={() => setPoModalOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitPo} className="p-6 space-y-4 text-sm">
              <div>
                <label className="block text-xs font-semibold mb-1">Supplier</label>
                <select
                  value={poSupplier}
                  onChange={(e) => setPoSupplier(e.target.value)}
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                  <option value="BioClean Solutions">BioClean Solutions</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Item Summary</label>
                <input
                  type="text"
                  value={poItem}
                  onChange={(e) => setPoItem(e.target.value)}
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Quantity Display</label>
                  <input
                    type="text"
                    value={poQty}
                    onChange={(e) => setPoQty(e.target.value)}
                    className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Add Bags to Silo</label>
                  <input
                    type="number"
                    min={0}
                    value={poAddBags}
                    onChange={(e) => setPoAddBags(e.target.value)}
                    className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPoModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-outline-variant text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold"
                >
                  Confirm Re-Order
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Vendor */}
      {vendorModalOpen && (
        <div className="fixed inset-0 z-50 bg-on-surface/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl max-w-md w-full shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant">
              <h3 className="font-display text-base font-bold">Add Verified Supplier</h3>
              <button type="button" onClick={() => setVendorModalOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddVendor} className="p-6 space-y-4 text-sm">
              <div>
                <label className="block text-xs font-semibold mb-1">Vendor Name</label>
                <input
                  type="text"
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="e.g. Sahyadri Agro Feeds"
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Supply Specialty</label>
                <input
                  type="text"
                  value={vendorSpec}
                  onChange={(e) => setVendorSpec(e.target.value)}
                  placeholder="e.g. Broiler Finisher & Supplements"
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Delivery SLA</label>
                <input
                  type="text"
                  value={vendorSla}
                  onChange={(e) => setVendorSla(e.target.value)}
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setVendorModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-outline-variant text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold"
                >
                  Add Supplier
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
