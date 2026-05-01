// CSV Export Utility for OrderTrack
class CSVExporter {
  constructor(settings = {}) {
    this.settings = {
      lineEndings: settings.csvLineEndings || 'CRLF',
      numberFormat: settings.numberFormat || 'US',
      defaultCurrency: settings.defaultCurrency || 'USD',
      ...settings
    };
  }

  generateCSV(orders, month) {
    const BOM = '\uFEFF'; // UTF-8 BOM for Excel compatibility
    const lineEnding = this.settings.lineEndings === 'CRLF' ? '\r\n' : '\n';
    
    let csv = BOM + 'Date,Website,Order ID,Item Name,Quantity,Item Price,Tax,Total' + lineEnding;
    
    let grandTotal = 0;
    let grandTax = 0;
    let totalItems = 0;

    // Sort orders by date
    const sortedOrders = orders.sort((a, b) => a.timestamp - b.timestamp);

    sortedOrders.forEach(order => {
      const date = this.formatDate(order.timestamp);
      const website = this.escapeCsvValue(order.domain || 'Unknown');
      const orderId = this.escapeCsvValue(order.orderId || 'N/A');
      const orderTotal = order.total || 0;
      const orderTax = order.tax || 0;

      if (order.items && order.items.length > 0) {
        order.items.forEach(item => {
          const itemName = this.escapeCsvValue(item.name || 'Unknown Item');
          const quantity = item.quantity || 1;
          const itemPrice = this.formatNumber(item.price || 0);
          const itemTax = this.formatNumber(item.tax || 0);
          const itemTotal = this.formatNumber((item.price || 0) + (item.tax || 0));

          // Add quantity suffix if more than 1
          const displayName = quantity > 1 ? `${itemName} (x${quantity})` : itemName;

          csv += `"${date}","${website}","${orderId}","${displayName}",${quantity},${itemPrice},${itemTax},${itemTotal}${lineEnding}`;
          totalItems += quantity;
        });
      } else {
        // Single line item for orders without itemized breakdown
        const formattedTotal = this.formatNumber(orderTotal);
        const formattedTax = this.formatNumber(orderTax);
        const formattedGrandTotal = this.formatNumber(orderTotal + orderTax);
        
        csv += `"${date}","${website}","${orderId}","Order Total",1,${formattedTotal},${formattedTax},${formattedGrandTotal}${lineEnding}`;
        totalItems += 1;
      }

      grandTotal += orderTotal;
      grandTax += orderTax;
    });

    // Add summary rows
    const monthName = this.getMonthName(month);
    csv += lineEnding;
    csv += `"SUMMARY - ${monthName}","","","","","","",""${lineEnding}`;
    csv += `"Total Orders: ${orders.length}","","","","","","",""${lineEnding}`;
    csv += `"Total Items: ${totalItems}","","","","","","",""${lineEnding}`;
    csv += `"Total Tax: ${this.formatCurrency(grandTax)}","","","","","","",""${lineEnding}`;
    csv += `"TOTAL SPENT: ${this.formatCurrency(grandTotal + grandTax)}","","","","","","",""${lineEnding}`;

    return csv;
  }

  formatDate(timestamp) {
    const date = new Date(timestamp);
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
  }

  formatNumber(value) {
    if (typeof value !== 'number') return '0.00';
    
    switch (this.settings.numberFormat) {
      case 'EU':
        return value.toFixed(2).replace('.', ',');
      case 'IN':
        return value.toLocaleString('en-IN', { 
          minimumFractionDigits: 2, 
          maximumFractionDigits: 2 
        });
      default: // US
        return value.toFixed(2);
    }
  }

  formatCurrency(amount) {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: this.settings.defaultCurrency
    }).format(amount);
  }

  getMonthName(monthString) {
    const date = new Date(monthString + '-01');
    return date.toLocaleDateString('en-US', { 
      year: 'numeric', 
      month: 'long' 
    });
  }

  escapeCsvValue(value) {
    if (typeof value !== 'string') return String(value || '');
    
    // Escape quotes and handle line breaks
    let escaped = value.replace(/"/g, '""');
    escaped = escaped.replace(/[\r\n]/g, ' ');
    
    // Wrap in quotes if contains comma, quote, or line break
    if (escaped.includes(',') || escaped.includes('"') || escaped.includes('\n') || escaped.includes('\r')) {
      return `"${escaped}"`;
    }
    
    return escaped;
  }

  downloadCSV(content, filename) {
    const blob = new Blob([content], { 
      type: 'text/csv;charset=utf-8' 
    });
    
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    URL.revokeObjectURL(url);
  }
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = CSVExporter;
}

