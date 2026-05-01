// OrderTrack Content Script - Detection Engine
class OrderTrackDetector {
  constructor() {
    this.isEnabled = false;
    this.detectionWeights = {
      url: 30,
      heading: 25,
      orderId: 20,
      jsonLd: 15,
      dataLayer: 10
    };
    this.mutationObserver = null;
    this.processedPages = new Set();
    
    this.init();
  }

  async init() {
    try {
      // Check if auto-capture is enabled
      const result = await chrome.storage.local.get(['settings']);
      const settings = result.settings || {};
      this.isEnabled = settings.autoCapture !== false;
      
      if (!this.isEnabled) return;
      
      // Check site permissions
      if (!(await this.isSiteAllowed())) return;
      
      // Start detection
      this.startDetection();
      
    } catch (error) {
      console.error('OrderTrack: Content script initialization failed:', error);
    }
  }

  async isSiteAllowed() {
    try {
      const result = await chrome.storage.local.get(['settings']);
      const settings = result.settings || {};
      const hostname = window.location.hostname;
      
      // Check blocked sites
      if (settings.blockedSites?.includes(hostname)) return false;
      
      // If in allowlist mode, only allow listed sites
      if (settings.siteControlMode === 'allowlist') {
        return settings.allowedSites?.includes(hostname) || false;
      }
      
      // If disabled mode
      if (settings.siteControlMode === 'disabled') return false;
      
      return true;
    } catch (error) {
      console.error('OrderTrack: Site permission check failed:', error);
      return false;
    }
  }

  startDetection() {
    // Initial page scan
    setTimeout(() => this.scanPage(), 1000);
    
    // Setup mutation observer for SPAs
    this.setupMutationObserver();
    
    // Listen for manual capture requests
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.type === 'MANUAL_CAPTURE') {
        this.manualCapture();
        sendResponse({ success: true });
      }
    });
  }

  setupMutationObserver() {
    if (this.mutationObserver) return;
    
    this.mutationObserver = new MutationObserver((mutations) => {
      let shouldScan = false;
      
      mutations.forEach((mutation) => {
        if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
          // Check if significant content was added
          for (const node of mutation.addedNodes) {
            if (node.nodeType === Node.ELEMENT_NODE && 
                (node.tagName === 'DIV' || node.tagName === 'SECTION' || node.tagName === 'MAIN')) {
              shouldScan = true;
              break;
            }
          }
        }
      });
      
      if (shouldScan) {
        setTimeout(() => this.scanPage(), 500);
      }
    });
    
    this.mutationObserver.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  scanPage() {
    const pageHash = this.getPageHash();
    if (this.processedPages.has(pageHash)) return;
    
    const score = this.calculateConfirmationScore();
    console.log('OrderTrack: Page scan score:', score);
    
    if (score >= 50) { // Threshold for confirmation page
      this.processedPages.add(pageHash);
      this.extractOrderData();
    }
  }

  getPageHash() {
    return window.location.href + document.title + document.body.innerText.slice(0, 500);
  }

  calculateConfirmationScore() {
    let score = 0;
    
    // URL pattern analysis
    score += this.analyzeURL();
    
    // Heading analysis
    score += this.analyzeHeadings();
    
    // Order ID detection
    score += this.detectOrderId();
    
    // Structured data analysis
    score += this.analyzeStructuredData();
    
    // Data layer analysis
    score += this.analyzeDataLayer();
    
    return score;
  }

  analyzeURL() {
    const url = window.location.href.toLowerCase();
    const patterns = [
      'thank-you', 'thankyou', 'confirmation', 'confirmed', 'receipt', 
      'success', 'complete', 'order-complete', 'checkout-success',
      'purchase-complete', 'payment-success', 'order-confirmation'
    ];
    
    const matches = patterns.filter(pattern => url.includes(pattern));
    return matches.length > 0 ? this.detectionWeights.url : 0;
  }

  analyzeHeadings() {
    const headings = document.querySelectorAll('h1, h2, h3, .title, .heading, [class*="title"], [class*="heading"]');
    const patterns = [
      /order\s+(complete|confirmed|successful)/i,
      /thank\s+you/i,
      /payment\s+(successful|complete|confirmed)/i,
      /purchase\s+(complete|confirmed)/i,
      /receipt/i,
      /confirmation/i
    ];
    
    for (const heading of headings) {
      const text = heading.textContent.trim();
      if (patterns.some(pattern => pattern.test(text))) {
        return this.detectionWeights.heading;
      }
    }
    
    return 0;
  }

  detectOrderId() {
    const text = document.body.innerText;
    const patterns = [
      /order\s+(number|id|#)\s*:?\s*([A-Z0-9-]+)/i,
      /confirmation\s+(number|id|#)\s*:?\s*([A-Z0-9-]+)/i,
      /transaction\s+(id|#)\s*:?\s*([A-Z0-9-]+)/i,
      /receipt\s+(number|id|#)\s*:?\s*([A-Z0-9-]+)/i
    ];
    
    for (const pattern of patterns) {
      if (pattern.test(text)) {
        return this.detectionWeights.orderId;
      }
    }
    
    return 0;
  }

  analyzeStructuredData() {
    const scripts = document.querySelectorAll('script[type="application/ld+json"]');
    
    for (const script of scripts) {
      try {
        const data = JSON.parse(script.textContent);
        if (data['@type'] === 'Order' || data.orderStatus || data['@type'] === 'Invoice') {
          return this.detectionWeights.jsonLd;
        }
      } catch (e) {
        // Ignore parsing errors
      }
    }
    
    return 0;
  }

  analyzeDataLayer() {
    if (typeof window.dataLayer !== 'undefined') {
      const recentEvents = window.dataLayer.slice(-10); // Check recent events
      
      for (const event of recentEvents) {
        if (event.event === 'purchase' || 
            event.event === 'transaction' || 
            event.event === 'order_complete') {
          return this.detectionWeights.dataLayer;
        }
      }
    }
    
    return 0;
  }

  extractOrderData() {
    const orderData = {
      orderId: this.extractOrderId(),
      total: this.extractTotal(),
      currency: this.extractCurrency(),
      tax: this.extractTax(),
      items: this.extractItems()
    };
    
    console.log('OrderTrack: Extracted order data:', orderData);
    
    // Send to background script
    chrome.runtime.sendMessage({
      type: 'CAPTURE_ORDER',
      data: orderData
    });
  }

  extractOrderId() {
    const text = document.body.innerText;
    const patterns = [
      /order\s+(number|id|#)\s*:?\s*([A-Z0-9-]+)/i,
      /confirmation\s+(number|id|#)\s*:?\s*([A-Z0-9-]+)/i,
      /transaction\s+(id|#)\s*:?\s*([A-Z0-9-]+)/i,
      /receipt\s+(number|id|#)\s*:?\s*([A-Z0-9-]+)/i
    ];
    
    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match) return match[2];
    }
    
    return null;
  }

  extractTotal() {
    // Look for total amounts in various formats
    const patterns = [
      /total\s*:?\s*\$?([0-9,]+\.?[0-9]*)/i,
      /amount\s*:?\s*\$?([0-9,]+\.?[0-9]*)/i,
      /\$([0-9,]+\.?[0-9]*)\s*(total|charged|paid)/i,
      /grand\s+total\s*:?\s*\$?([0-9,]+\.?[0-9]*)/i
    ];
    
    const text = document.body.innerText;
    
    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match) {
        return parseFloat(match[1].replace(/,/g, ''));
      }
    }
    
    return 0;
  }

  extractCurrency() {
    const text = document.body.innerText;
    
    // Look for currency symbols and codes
    if (text.includes('$')) return 'USD';
    if (text.includes('€')) return 'EUR';
    if (text.includes('£')) return 'GBP';
    if (text.includes('¥')) return 'JPY';
    
    const currencyPattern = /\b([A-Z]{3})\b/;
    const match = text.match(currencyPattern);
    return match ? match[1] : 'USD';
  }

  extractTax() {
    const patterns = [
      /tax\s*:?\s*\$?([0-9,]+\.?[0-9]*)/i,
      /vat\s*:?\s*\$?([0-9,]+\.?[0-9]*)/i,
      /sales\s+tax\s*:?\s*\$?([0-9,]+\.?[0-9]*)/i
    ];
    
    const text = document.body.innerText;
    
    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match) {
        return parseFloat(match[1].replace(/,/g, ''));
      }
    }
    
    return 0;
  }

  extractItems() {
    const items = [];
    
    // Try to find itemized lists in tables
    const tables = document.querySelectorAll('table');
    
    for (const table of tables) {
      const rows = table.querySelectorAll('tr');
      
      for (const row of rows) {
        const cells = row.querySelectorAll('td, th');
        if (cells.length >= 2) {
          const nameCell = cells[0];
          const priceCell = cells[cells.length - 1];
          
          const name = nameCell.textContent.trim();
          const priceText = priceCell.textContent.trim();
          const priceMatch = priceText.match(/\$?([0-9,]+\.?[0-9]*)/);
          
          if (name && priceMatch && 
              !name.toLowerCase().includes('total') && 
              !name.toLowerCase().includes('tax') &&
              !name.toLowerCase().includes('shipping')) {
            
            // Try to extract quantity
            const qtyMatch = name.match(/\(x(\d+)\)|\bx\s*(\d+)\b|qty:\s*(\d+)/i);
            const quantity = qtyMatch ? parseInt(qtyMatch[1] || qtyMatch[2] || qtyMatch[3]) : 1;
            
            items.push({
              name: name.replace(/\(x\d+\)|\bx\s*\d+\b|qty:\s*\d+/i, '').trim(),
              quantity,
              price: parseFloat(priceMatch[1].replace(/,/g, '')),
              tax: 0
            });
          }
        }
      }
    }
    
    // Try to find items in lists
    if (items.length === 0) {
      const lists = document.querySelectorAll('ul, ol, .item-list, [class*="item"], [class*="product"]');
      
      for (const list of lists) {
        const listItems = list.querySelectorAll('li, .item, [class*="product"]');
        
        for (const item of listItems) {
          const text = item.textContent.trim();
          const priceMatch = text.match(/\$([0-9,]+\.?[0-9]*)/);
          
          if (priceMatch && text.length < 200) { // Reasonable item description length
            const name = text.replace(/\$[0-9,]+\.?[0-9]*/, '').trim();
            
            if (name && name.length > 0) {
              items.push({
                name,
                quantity: 1,
                price: parseFloat(priceMatch[1].replace(/,/g, '')),
                tax: 0
              });
            }
          }
        }
      }
    }
    
    return items;
  }

  manualCapture() {
    console.log('OrderTrack: Manual capture triggered');
    this.extractOrderData();
  }
}

// Initialize detector when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => new OrderTrackDetector());
} else {
  new OrderTrackDetector();
}

