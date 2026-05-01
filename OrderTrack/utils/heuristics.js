// Heuristic Detection Engine for OrderTrack
class OrderDetectionHeuristics {
  constructor(settings = {}) {
    this.sensitivity = settings.detectionSensitivity || 'balanced';
    this.weights = this.getWeights();
    this.thresholds = this.getThresholds();
  }

  getWeights() {
    const baseWeights = {
      url: 30,
      heading: 25,
      orderId: 20,
      jsonLd: 15,
      dataLayer: 10,
      content: 15,
      structure: 10
    };

    // Adjust weights based on sensitivity
    switch (this.sensitivity) {
      case 'strict':
        return {
          ...baseWeights,
          url: 35,
          heading: 30,
          orderId: 25
        };
      case 'lenient':
        return {
          ...baseWeights,
          url: 25,
          heading: 20,
          content: 20,
          structure: 15
        };
      default: // balanced
        return baseWeights;
    }
  }

  getThresholds() {
    switch (this.sensitivity) {
      case 'strict':
        return { confirmation: 70, purchase: 60 };
      case 'lenient':
        return { confirmation: 40, purchase: 30 };
      default: // balanced
        return { confirmation: 50, purchase: 40 };
    }
  }

  // Main scoring function
  calculateConfirmationScore(document, url) {
    let totalScore = 0;
    const signals = {};

    // URL Analysis
    const urlScore = this.analyzeURL(url);
    totalScore += urlScore;
    signals.url = { score: urlScore, weight: this.weights.url };

    // Heading Analysis
    const headingScore = this.analyzeHeadings(document);
    totalScore += headingScore;
    signals.heading = { score: headingScore, weight: this.weights.heading };

    // Order ID Detection
    const orderIdScore = this.detectOrderId(document);
    totalScore += orderIdScore;
    signals.orderId = { score: orderIdScore, weight: this.weights.orderId };

    // Structured Data Analysis
    const jsonLdScore = this.analyzeStructuredData(document);
    totalScore += jsonLdScore;
    signals.jsonLd = { score: jsonLdScore, weight: this.weights.jsonLd };

    // Data Layer Analysis
    const dataLayerScore = this.analyzeDataLayer();
    totalScore += dataLayerScore;
    signals.dataLayer = { score: dataLayerScore, weight: this.weights.dataLayer };

    // Content Analysis
    const contentScore = this.analyzeContent(document);
    totalScore += contentScore;
    signals.content = { score: contentScore, weight: this.weights.content };

    // Page Structure Analysis
    const structureScore = this.analyzePageStructure(document);
    totalScore += structureScore;
    signals.structure = { score: structureScore, weight: this.weights.structure };

    return {
      totalScore,
      signals,
      isConfirmation: totalScore >= this.thresholds.confirmation,
      isPurchase: totalScore >= this.thresholds.purchase
    };
  }

  analyzeURL(url) {
    const urlLower = url.toLowerCase();
    
    const confirmationPatterns = [
      'thank-you', 'thankyou', 'thank_you',
      'confirmation', 'confirmed', 'confirm',
      'receipt', 'order-complete', 'order_complete',
      'success', 'complete', 'checkout-success',
      'purchase-complete', 'payment-success',
      'order-confirmation', 'order_confirmation'
    ];

    const strongPatterns = [
      'thank-you', 'confirmation', 'receipt', 'order-complete'
    ];

    let score = 0;
    let strongMatch = false;

    confirmationPatterns.forEach(pattern => {
      if (urlLower.includes(pattern)) {
        if (strongPatterns.includes(pattern)) {
          score = this.weights.url;
          strongMatch = true;
        } else if (!strongMatch) {
          score = Math.max(score, this.weights.url * 0.7);
        }
      }
    });

    // Negative signals (reduce score)
    const negativePatterns = ['cart', 'checkout', 'payment', 'billing', 'shipping'];
    negativePatterns.forEach(pattern => {
      if (urlLower.includes(pattern) && !urlLower.includes('success') && !urlLower.includes('complete')) {
        score *= 0.5;
      }
    });

    return score;
  }

  analyzeHeadings(document) {
    const headingSelectors = [
      'h1', 'h2', 'h3', 'h4',
      '.title', '.heading', '.page-title',
      '[class*="title"]', '[class*="heading"]',
      '[class*="confirm"]', '[class*="success"]'
    ];

    const headings = document.querySelectorAll(headingSelectors.join(', '));
    
    const confirmationPatterns = [
      /order\s+(complete|confirmed|successful|placed)/i,
      /thank\s+you/i,
      /payment\s+(successful|complete|confirmed|received)/i,
      /purchase\s+(complete|confirmed|successful)/i,
      /receipt/i,
      /confirmation/i,
      /order\s+received/i,
      /success/i
    ];

    let maxScore = 0;

    for (const heading of headings) {
      const text = heading.textContent.trim();
      
      confirmationPatterns.forEach(pattern => {
        if (pattern.test(text)) {
          // Give higher score to h1 and h2 elements
          const tagWeight = heading.tagName === 'H1' ? 1.0 : 
                           heading.tagName === 'H2' ? 0.9 : 0.7;
          maxScore = Math.max(maxScore, this.weights.heading * tagWeight);
        }
      });
    }

    return maxScore;
  }

  detectOrderId(document) {
    const text = document.body.innerText;
    
    const orderIdPatterns = [
      /order\s+(number|id|#)\s*:?\s*([A-Z0-9-]{3,})/i,
      /confirmation\s+(number|id|#)\s*:?\s*([A-Z0-9-]{3,})/i,
      /transaction\s+(id|#)\s*:?\s*([A-Z0-9-]{3,})/i,
      /receipt\s+(number|id|#)\s*:?\s*([A-Z0-9-]{3,})/i,
      /reference\s+(number|id|#)\s*:?\s*([A-Z0-9-]{3,})/i
    ];

    for (const pattern of orderIdPatterns) {
      const match = text.match(pattern);
      if (match && match[2] && match[2].length >= 3) {
        return this.weights.orderId;
      }
    }

    // Look for order ID in specific elements
    const orderElements = document.querySelectorAll(
      '[class*="order"], [class*="confirmation"], [class*="receipt"], [id*="order"]'
    );

    for (const element of orderElements) {
      const elementText = element.textContent;
      for (const pattern of orderIdPatterns) {
        if (pattern.test(elementText)) {
          return this.weights.orderId * 0.8;
        }
      }
    }

    return 0;
  }

  analyzeStructuredData(document) {
    const scripts = document.querySelectorAll('script[type="application/ld+json"]');
    
    for (const script of scripts) {
      try {
        const data = JSON.parse(script.textContent);
        
        // Check for Order schema
        if (this.checkSchemaType(data, 'Order')) {
          return this.weights.jsonLd;
        }
        
        // Check for Invoice schema
        if (this.checkSchemaType(data, 'Invoice')) {
          return this.weights.jsonLd * 0.8;
        }
        
        // Check for purchase-related properties
        if (data.orderStatus || data.orderNumber || data.confirmationNumber) {
          return this.weights.jsonLd * 0.7;
        }
        
      } catch (e) {
        // Ignore parsing errors
      }
    }

    // Check for microdata
    const microdataElements = document.querySelectorAll('[itemtype*="Order"], [itemtype*="Invoice"]');
    if (microdataElements.length > 0) {
      return this.weights.jsonLd * 0.6;
    }

    return 0;
  }

  checkSchemaType(data, type) {
    if (Array.isArray(data)) {
      return data.some(item => this.checkSchemaType(item, type));
    }
    
    if (typeof data === 'object' && data !== null) {
      if (data['@type'] === type) return true;
      if (data['@type'] && Array.isArray(data['@type']) && data['@type'].includes(type)) return true;
      
      // Recursively check nested objects
      for (const value of Object.values(data)) {
        if (this.checkSchemaType(value, type)) return true;
      }
    }
    
    return false;
  }

  analyzeDataLayer() {
    if (typeof window === 'undefined' || typeof window.dataLayer === 'undefined') {
      return 0;
    }

    const recentEvents = window.dataLayer.slice(-15); // Check recent events
    
    const purchaseEvents = [
      'purchase', 'transaction', 'order_complete',
      'checkout_complete', 'payment_complete'
    ];

    for (const event of recentEvents) {
      if (event.event && purchaseEvents.includes(event.event.toLowerCase())) {
        return this.weights.dataLayer;
      }
      
      // Check for ecommerce data
      if (event.ecommerce && (event.ecommerce.purchase || event.ecommerce.transaction)) {
        return this.weights.dataLayer * 0.9;
      }
    }

    return 0;
  }

  analyzeContent(document) {
    const bodyText = document.body.innerText.toLowerCase();
    
    const confirmationPhrases = [
      'order has been placed',
      'order is confirmed',
      'payment was successful',
      'purchase complete',
      'order received',
      'confirmation email',
      'receipt has been sent',
      'order summary',
      'billing information',
      'shipping address'
    ];

    let score = 0;
    let phraseCount = 0;

    confirmationPhrases.forEach(phrase => {
      if (bodyText.includes(phrase)) {
        phraseCount++;
      }
    });

    // Score based on number of confirmation phrases found
    if (phraseCount >= 3) {
      score = this.weights.content;
    } else if (phraseCount >= 2) {
      score = this.weights.content * 0.7;
    } else if (phraseCount >= 1) {
      score = this.weights.content * 0.4;
    }

    return score;
  }

  analyzePageStructure(document) {
    let score = 0;

    // Look for order summary tables or lists
    const summaryElements = document.querySelectorAll(
      'table[class*="order"], table[class*="summary"], ' +
      '.order-summary, .purchase-summary, .receipt-summary, ' +
      '[class*="order-details"], [class*="purchase-details"]'
    );

    if (summaryElements.length > 0) {
      score += this.weights.structure * 0.6;
    }

    // Look for price/total elements
    const priceElements = document.querySelectorAll(
      '[class*="total"], [class*="price"], [class*="amount"], ' +
      '[class*="cost"], [id*="total"], [id*="price"]'
    );

    if (priceElements.length >= 2) {
      score += this.weights.structure * 0.4;
    }

    // Look for confirmation-specific elements
    const confirmationElements = document.querySelectorAll(
      '[class*="confirmation"], [class*="success"], [class*="complete"], ' +
      '[id*="confirmation"], [id*="success"], [id*="complete"]'
    );

    if (confirmationElements.length > 0) {
      score += this.weights.structure * 0.5;
    }

    return Math.min(score, this.weights.structure);
  }

  // Utility method to check if page should be excluded
  shouldExcludePage(document, url) {
    const urlLower = url.toLowerCase();
    
    // Exclude obvious non-confirmation pages
    const excludePatterns = [
      'cart', 'basket', 'checkout/step', 'payment/step',
      'billing', 'shipping', 'review-order', 'place-order'
    ];

    for (const pattern of excludePatterns) {
      if (urlLower.includes(pattern)) {
        return true;
      }
    }

    // Check for cart/checkout indicators in content
    const title = document.title.toLowerCase();
    const cartIndicators = ['shopping cart', 'checkout', 'place order', 'review order'];
    
    for (const indicator of cartIndicators) {
      if (title.includes(indicator)) {
        return true;
      }
    }

    return false;
  }
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = OrderDetectionHeuristics;
}

