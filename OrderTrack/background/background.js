// OrderTrack — Background Service Worker (MV3) — compatible + live updates

// ===== Config
const STORAGE_KEY = 'orders';
const BADGE_BG = '#ef4444';

// ===== Utils
const pad2 = (n) => String(n).padStart(2, '0');
const ymKey = (ts) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`; // YYYY-MM
};
const hostFrom = (url) => {
  try { return new URL(url).hostname; } catch { return undefined; }
};

function normalizeOrder(raw) {
  if (!raw || typeof raw !== 'object') raw = {};
  const ts = Number(raw.timestamp || Date.now());
  const domain = raw.domain || hostFrom(raw.url) || 'unknown';
  const total = Number(raw.total || 0);
  const orderId = raw.orderId || raw.id || null;

  return {
    ...raw,
    timestamp: ts,
    domain,
    total,
    orderId,
    month: raw.month || ymKey(ts),
  };
}

// simple dedupe: prefer newest by (domain + orderId) if orderId exists,
// otherwise allow multiple but avoid exact duplicates (domain+total+day)
function mergeOrders(incoming, existing) {
  const list = Array.isArray(existing) ? existing.slice() : [];
  const o = normalizeOrder(incoming);

  // If there's an orderId, replace any older matching entry
  if (o.orderId) {
    const idx = list.findIndex(x => x.orderId === o.orderId && x.domain === o.domain);
    if (idx >= 0) {
      // keep the newest fields
      list[idx] = (o.timestamp >= list[idx].timestamp) ? o : list[idx];
    } else {
      list.unshift(o);
    }
  } else {
    // No orderId: avoid exact dup (same domain + same rounded total + same day)
    const sameDay = new Date(o.timestamp).toDateString();
    const idx = list.findIndex(x =>
      x.domain === o.domain &&
      Math.abs(Number(x.total || 0) - o.total) < 0.005 &&
      new Date(x.timestamp).toDateString() === sameDay
    );
    if (idx === -1) list.unshift(o);
    else if (o.timestamp > list[idx].timestamp) list[idx] = o;
  }

  // sort newest first
  list.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  return list;
}

// ===== Storage
async function getOrders() {
  const r = await chrome.storage.local.get(STORAGE_KEY);
  const orders = Array.isArray(r[STORAGE_KEY]) ? r[STORAGE_KEY] : [];
  return orders;
}
async function setOrders(orders) {
  await chrome.storage.local.set({ [STORAGE_KEY]: orders });
}

// ===== Badge
async function updateBadge() {
  try {
    const orders = await getOrders();
    const nowKey = ymKey(Date.now());
    const count = orders.filter(o => o.month === nowKey).length;
    await chrome.action.setBadgeBackgroundColor({ color: BADGE_BG });
    await chrome.action.setBadgeText({ text: count ? String(count) : '' });
  } catch {}
}

// ===== Core save + notify
async function saveOrderAndNotify(orderLike) {
  const existing = await getOrders();
  const next = mergeOrders(orderLike, existing);
  await setOrders(next);
  await updateBadge();

  // notify any open popups so UI refreshes immediately
  chrome.runtime.sendMessage({ type: 'ORDER_ADDED' }).catch(() => {});
  return { ok: true, saved: true };
}

// ===== Message router (very tolerant to different message shapes)
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      if (!msg || typeof msg !== 'object') {
        sendResponse({ ok: false, error: 'Bad message' });
        return;
      }

      // Common payload keys we’ll accept from any content script variant
      const payload =
        msg.order ||
        msg.purchase ||
        msg.data ||
        msg.payload;

      // Handle explicit save message types
      const saveTypes = new Set([
        'SAVE_ORDER',
        'ORDER_SAVED',
        'ORDER_CAPTURED',
        'CAPTURE_RESULT',
        'CAPTURE_COMPLETE',
        'SAVE_PURCHASE',
        'PURCHASE_FOUND',
        'RECEIPT_FOUND',
        'SAVE_DATA'
      ]);

      if (saveTypes.has(msg.type) || payload?.total || payload?.orderId || payload?.items || payload?.url) {
        if (payload) {
          const res = await saveOrderAndNotify(payload);
          sendResponse(res);
          return;
        }
      }

      // Popup/Options requests
      if (msg.type === 'UPDATE_BADGE') {
        await updateBadge();
        sendResponse({ ok: true });
        return;
      }
      if (msg.type === 'PING') {
        sendResponse({ ok: true, pong: true });
        return;
      }

      // Fallback: no-op
      sendResponse({ ok: false, error: 'Unhandled message' });
    } catch (e) {
      console.error('OrderTrack background error:', e);
      try { sendResponse({ ok: false, error: String(e) }); } catch {}
    }
  })();

  // keep channel open for async sendResponse
  return true;
});

// Keep badge in sync if anything else mutates orders
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[STORAGE_KEY]) updateBadge();
});

// Boot badge on install/activate
chrome.runtime.onInstalled.addListener(() => updateBadge());
updateBadge().catch(() => {});
