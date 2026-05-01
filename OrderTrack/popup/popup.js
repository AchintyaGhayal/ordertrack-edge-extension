// OrderTrack Popup — working version + live refresh on capture
class OrderTrackPopup {
  constructor() {
    const now = new Date();
    this.currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`; // YYYY-MM
    this.selectedMonth = this.currentMonth;
    this.orders = [];
    this.settings = {};

    // bind handlers so we can remove if needed
    this.onStorageChanged = this.onStorageChanged.bind(this);
    this.onRuntimeMessage = this.onRuntimeMessage.bind(this);

    document.addEventListener('DOMContentLoaded', () => this.init());
  }

  async init() {
    try {
      await this.loadData();
      this.cacheEls();
      this.wireEvents();
      this.listenForLiveChanges();              // <— NEW: live updates
      this.populateMonthDropdown();             // build months (current -> +11)
      this.updateStatsForMonth(this.selectedMonth);
      this.updateRecentOrders();
    } catch (e) {
      console.error('OrderTrack: init error', e);
    }
  }

  async loadData() {
    const { orders = [], settings = {} } = await chrome.storage.local.get(['orders', 'settings']);
    this.orders = orders;
    this.settings = { autoCapture: true, ...settings };
  }

  cacheEls() {
    this.el = {
      monthlyTotal: document.getElementById('monthlyTotal'),
      orderCount: document.getElementById('orderCount'),
      avgOrder: document.getElementById('avgOrder'),
      monthSelect: document.getElementById('monthSelect'),
      exportBtn: document.getElementById('exportCsvBtn'),
      manualBtn: document.getElementById('manualCaptureBtn'),
      optionsBtn: document.getElementById('optionsBtn'),
      privacyBtn: document.getElementById('privacyBtn'),
      toggle: document.getElementById('autoCaptureToggle'),
      recentBox: document.getElementById('recentOrders')
    };
  }

  wireEvents() {
    // Auto-capture toggle
    if (this.el.toggle) {
      this.el.toggle.checked = this.settings.autoCapture !== false;
      this.el.toggle.addEventListener('change', async (e) => {
        this.settings.autoCapture = e.target.checked;
        await chrome.storage.local.set({ settings: this.settings });
      });
    }

    // Manual capture
    if (this.el.manualBtn) {
      this.el.manualBtn.addEventListener('click', async () => {
        try {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          // Ask content script to capture
          await chrome.tabs.sendMessage(tab.id, { type: 'MANUAL_CAPTURE' });

        // UI feedback while background saves
          const t = this.el.manualBtn.textContent;
          this.el.manualBtn.textContent = 'Capturing…';
          this.el.manualBtn.disabled = true;

          // If the background sends a message OR storage changes, we'll refresh below.
          // Fallback: after 1.5s, re-pull storage in case no event fires.
          setTimeout(() => this.refreshFromStorage().catch(() => {}), 1500);

          // Restore button text a bit later
          setTimeout(() => {
            this.el.manualBtn.textContent = t;
            this.el.manualBtn.disabled = false;
          }, 2200);
        } catch (e) {
          console.error('OrderTrack: manual capture failed', e);
          alert('Could not capture this page. Make sure you are on a receipt/confirmation page.');
        }
      });
    }

    // Export CSV (always uses selectedMonth)
    if (this.el.exportBtn) {
      this.el.exportBtn.addEventListener('click', () => {
        this.exportCsv(this.selectedMonth);
      });
    }

    // Options & Privacy
    if (this.el.optionsBtn) this.el.optionsBtn.addEventListener('click', () => chrome.runtime.openOptionsPage());
    if (this.el.privacyBtn) this.el.privacyBtn.addEventListener('click', () => this.openPrivacy());

    // Month dropdown change
    if (this.el.monthSelect) {
      this.el.monthSelect.addEventListener('change', (e) => {
        this.selectedMonth = e.target.value;      // single source of truth
        this.updateStatsForMonth(this.selectedMonth);
      });
    }
  }

  // Listen for live changes so popup updates without reload
  listenForLiveChanges() {
    // Fires whenever background updates chrome.storage.local
    chrome.storage.onChanged.addListener(this.onStorageChanged);

    // Optional: if your background broadcasts after saving an order
    // chrome.runtime.sendMessage({ type: 'ORDER_ADDED' })
    chrome.runtime.onMessage.addListener(this.onRuntimeMessage);
  }

  async onRuntimeMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'ORDER_ADDED' || msg.type === 'CAPTURE_COMPLETE') {
      await this.refreshFromStorage();
    }
  }

  async onStorageChanged(changes, area) {
    if (area !== 'local') return;
    if (changes.orders) {
      this.orders = changes.orders.newValue || [];
      // Keep the user's current dropdown choice
      this.updateStatsForMonth(this.selectedMonth);
      this.updateRecentOrders();
    }
  }

  async refreshFromStorage() {
    await this.loadData();
    this.updateStatsForMonth(this.selectedMonth);
    this.updateRecentOrders();
  }

  // Build dropdown: current month -> next 11 months (12 total)
  populateMonthDropdown() {
    if (!this.el.monthSelect) return;

    const now = new Date();
    const opts = [];
    for (let i = 0; i < 12; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; // YYYY-MM
      const label = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      opts.push({ value: ym, label });
    }

    this.el.monthSelect.innerHTML = opts.map(o => `<option value="${o.value}">${o.label}</option>`).join('');
    this.selectedMonth = this.currentMonth;
    this.el.monthSelect.value = this.selectedMonth;
  }

  updateStatsForMonth(month) {
    const list = this.orders.filter(o => o.month === month);
    const count = list.length;
    const total = list.reduce((s, o) => s + (o.total || 0), 0);
    const avg = count ? total / count : 0;

    this.setText(this.el.monthlyTotal, this.money(total));
    this.setText(this.el.orderCount, count);
    this.setText(this.el.avgOrder, this.money(avg));
  }

  updateRecentOrders() {
    const box = this.el.recentBox;
    if (!box) return;
    const recent = this.orders.slice().sort((a, b) => b.timestamp - a.timestamp).slice(0, 3);
    if (!recent.length) {
      box.innerHTML = '<div class="empty-state">No orders captured yet</div>';
      return;
    }
    box.innerHTML = recent.map(o => {
      const date = new Date(o.timestamp).toLocaleDateString();
      const domain = o.domain || 'Unknown';
      const amount = this.money(o.total || 0);
      return `
        <div class="recent-order" role="listitem">
          <div class="order-info">
            <div class="order-domain">${this.escapeHtml(domain)}</div>
            <div class="order-date">${date}</div>
          </div>
          <div class="order-amount">${amount}</div>
        </div>`;
    }).join('');
  }

  exportCsv(month) {
    const list = this.orders.filter(o => o.month === month);
    if (!list.length) {
      alert(`No orders found for ${this.monthLabelFromYM(month)}.`);
      return;
    }
    const csv = this.generateCsvContent(list, month);         // pass selected month
    this.downloadCsv(csv, `OrderTrack_${month}.csv`);         // filename matches selection
  }

  // === CSV (trimmed columns) ===
  // Columns: Date, Website, Order ID, Item Price, Total
  generateCsvContent(orders, selectedMonth) {
    const BOM = '\uFEFF';
    let csv = BOM + 'Date,Website,Order ID,Item Price,Total\r\n';
    let grandTotal = 0;

    orders.forEach(order => {
      const date = new Date(order.timestamp).toLocaleDateString();
      const website = this.websiteFromOrder(order); // <-- use helper to name the website
      const orderId = order.orderId || 'N/A';
      const orderTotal = Number(order.total || 0);

      // Single row per order (no item/qty/tax columns)
      const itemPrice = orderTotal; // mirrors total to keep 2 value columns
      csv += `"${date}","${website}","${orderId}",${itemPrice.toFixed(2)},${orderTotal.toFixed(2)}\r\n`;

      grandTotal += orderTotal;
    });

    // Footer reflects the SELECTED month
    const label = this.monthLabelFromYM(selectedMonth);
    csv += `\r\n"TOTAL SPENT - ${label}","","","",${grandTotal.toFixed(2)}\r\n`;
    return csv;
  }

  // Helpers
  setText(el, val) { if (el) el.textContent = val; }
  money(n, c = 'USD') { return new Intl.NumberFormat('en-US', { style: 'currency', currency: c }).format(n || 0); }
  escapeHtml(t) { const d = document.createElement('div'); d.textContent = t; return d.innerHTML; }

  // NEW: reliably name the website for CSV
  websiteFromOrder(order) {
    // Prefer explicit domain if provided and not "unknown"
    const d = (order?.domain || '').trim();
    if (d && !/^unknown$/i.test(d)) {
      return d.replace(/^www\./, ''); // pretty-print
    }
    // Fall back to any URL fields and extract hostname
    const u = order?.url || order?.pageUrl || order?.sourceUrl || order?.href;
    if (typeof u === 'string' && u) {
      try {
        const host = new URL(u).hostname;
        return host.replace(/^www\./, '');
      } catch { /* ignore parse errors */ }
    }
    // Final fallback
    return 'Unknown';
  }

  monthLabelFromYM(ym) {
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1, 1));
    return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  }
  downloadCsv(content, filename) {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = filename; a.style.display = 'none';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
  openPrivacy() {
    try {
      const url = chrome.runtime.getURL('privacy/privacy.html');
      chrome.tabs.create({ url });
    } catch (e) { console.error('OrderTrack: privacy page error', e); }
  }
}

// Boot
new OrderTrackPopup();
