// Deduplication Utility for OrderTrack
class OrderDeduplicator {
  constructor() {
    this.hashCache = new Map();
  }

  // Create a unique hash for an order based on key identifying information
  createOrderHash(orderData, url, timestamp) {
    const hashComponents = {
      orderId: orderData.orderId || '',
      total: orderData.total || 0,
      domain: this.extractDomain(url),
      // Use date only (not full timestamp) to catch same-day duplicates
      date: new Date(timestamp).toDateString(),
      itemCount: orderData.items?.length || 0,
      // Include first few items as additional identifier
      itemSample: this.getItemSample(orderData.items)
    };

    const hashString = JSON.stringify(hashComponents);
    return this.simpleHash(hashString);
  }

  // Extract domain from URL
  extractDomain(url) {
    try {
      return new URL(url).hostname.toLowerCase();
    } catch {
      return 'unknown';
    }
  }

  // Get a sample of items for hash uniqueness
  getItemSample(items) {
    if (!items || items.length === 0) return '';
    
    return items.slice(0, 3).map(item => ({
      name: (item.name || '').substring(0, 50), // First 50 chars
      price: item.price || 0
    }));
  }

  // Simple hash function for creating order fingerprints
  simpleHash(str) {
    let hash = 0;
    if (str.length === 0) return hash.toString();
    
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    
    return Math.abs(hash).toString();
  }

  // Check if an order is a duplicate
  isDuplicate(orderData, url, timestamp, existingOrders) {
    const newHash = this.createOrderHash(orderData, url, timestamp);
    
    // Check against existing orders
    return existingOrders.some(existingOrder => {
      // Direct hash comparison
      if (existingOrder.hash === newHash) {
        return true;
      }

      // Additional fuzzy matching for edge cases
      return this.isFuzzyDuplicate(orderData, url, existingOrder);
    });
  }

  // Fuzzy duplicate detection for edge cases
  isFuzzyDuplicate(newOrder, newUrl, existingOrder) {
    const newDomain = this.extractDomain(newUrl);
    const existingDomain = this.extractDomain(existingOrder.url || '');
    
    // Same domain check
    if (newDomain !== existingDomain) return false;
    
    // Same day check
    const newDate = new Date(Date.now()).toDateString();
    const existingDate = new Date(existingOrder.timestamp).toDateString();
    if (newDate !== existingDate) return false;
    
    // Same total amount (within small tolerance for rounding)
    const newTotal = newOrder.total || 0;
    const existingTotal = existingOrder.total || 0;
    const totalDiff = Math.abs(newTotal - existingTotal);
    if (totalDiff > 0.01) return false;
    
    // Same order ID (if both have one)
    if (newOrder.orderId && existingOrder.orderId) {
      return newOrder.orderId === existingOrder.orderId;
    }
    
    // If we get here, it's likely a duplicate
    return true;
  }

  // Clean up old hashes to prevent memory bloat
  cleanupCache(maxAge = 30 * 24 * 60 * 60 * 1000) { // 30 days
    const cutoff = Date.now() - maxAge;
    
    for (const [hash, timestamp] of this.hashCache.entries()) {
      if (timestamp < cutoff) {
        this.hashCache.delete(hash);
      }
    }
  }

  // Add hash to cache
  addToCache(hash) {
    this.hashCache.set(hash, Date.now());
    
    // Periodic cleanup
    if (this.hashCache.size > 1000) {
      this.cleanupCache();
    }
  }

  // Validate order data before processing
  validateOrderData(orderData) {
    const errors = [];
    
    if (!orderData) {
      errors.push('Order data is null or undefined');
      return errors;
    }

    // Check for minimum required data
    if (!orderData.total && (!orderData.items || orderData.items.length === 0)) {
      errors.push('Order must have either a total amount or items');
    }

    // Validate total if present
    if (orderData.total !== undefined) {
      if (typeof orderData.total !== 'number' || orderData.total < 0) {
        errors.push('Order total must be a non-negative number');
      }
    }

    // Validate items if present
    if (orderData.items) {
      if (!Array.isArray(orderData.items)) {
        errors.push('Order items must be an array');
      } else {
        orderData.items.forEach((item, index) => {
          if (!item.name && !item.price) {
            errors.push(`Item ${index + 1} must have either a name or price`);
          }
          if (item.price !== undefined && (typeof item.price !== 'number' || item.price < 0)) {
            errors.push(`Item ${index + 1} price must be a non-negative number`);
          }
        });
      }
    }

    return errors;
  }

  // Get statistics about deduplication
  getStats(orders) {
    const domains = new Set();
    const dates = new Set();
    const hashes = new Set();
    
    orders.forEach(order => {
      if (order.domain) domains.add(order.domain);
      if (order.timestamp) dates.add(new Date(order.timestamp).toDateString());
      if (order.hash) hashes.add(order.hash);
    });

    return {
      totalOrders: orders.length,
      uniqueDomains: domains.size,
      uniqueDates: dates.size,
      uniqueHashes: hashes.size,
      duplicatesDetected: orders.length - hashes.size
    };
  }
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = OrderDeduplicator;
}

