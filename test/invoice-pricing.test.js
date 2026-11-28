'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const pricing = require('../lib/pricing');
const invoice = require('../lib/invoice');
const reports = require('../lib/reports');

function orderFor(items, coupon, totals) {
  return {
    id: 1001,
    date: '01/01/2026',
    customer: 'In-memory customer',
    paymentMode: 'cash',
    status: 'completed',
    items,
    coupon: coupon || '',
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total
  };
}

test('invoice matches billed HSN GST and total for an uncouponed mixed-slab order', () => {
  const items = [
    { id: 8, name: 'Assam CTC Masala Chai 250g', sku: 'BEV-001', hsn: '0902', price: 140, qty: 2 },
    { id: 2, name: 'Unpolished Toor Dal 1kg', sku: 'GRN-002', hsn: '0713', price: 165, qty: 2 }
  ];
  const billed = pricing.computeTotals(items, '');
  const order = orderFor(items, '', billed);
  const figures = invoice.computeInvoiceFigures(order);

  assert.equal(billed.tax, 66.9);
  assert.equal(billed.total, 676.9);
  assert.equal(figures.tax, billed.tax);
  assert.equal(figures.total, billed.total);
  assert.deepEqual(figures.rows.map(row => row.gstPercent), [18, 5]);
  assert.deepEqual(figures.rows.map(row => row.lineTax), [50.4, 16.5]);
});

test('order pricing uses the HSN slab and taxes the discounted line value', () => {
  const items = [{ id: 1, name: 'Rice', sku: 'R-1', hsn: '1006', price: 100, qty: 1 }];
  const totals = pricing.computeTotals(items, '');

  assert.deepEqual(totals, {
    subtotal: 100,
    discount: 0,
    taxable: 100,
    tax: 5,
    cgst: 2.5,
    sgst: 2.5,
    total: 105,
    lines: [{
      id: 1, name: 'Rice', hsn: '1006', gstPercent: 5,
      gross: 100, discount: 0, taxable: 100, tax: 5, net: 105
    }]
  });
});

test('invoice uses the same HSN slab as billed order pricing', () => {
  const items = [{ id: 1, name: 'Rice', sku: 'R-1', hsn: '1006', price: 100, qty: 1 }];
  const totals = pricing.computeTotals(items, '');
  const order = orderFor(items, '', totals);
  const figures = invoice.computeInvoiceFigures(order);

  assert.equal(totals.tax, 5);
  assert.equal(totals.total, 105);
  assert.equal(figures.rows[0].gstPercent, 5);
  assert.equal(figures.rows[0].lineTax, 5);
  assert.equal(figures.tax, 5);
  assert.equal(figures.cgst, 2.5);
  assert.equal(figures.sgst, 2.5);
  assert.equal(figures.total, 105);
});

test('invoice applies the billed coupon cap and calculates tax after the prorated discount', () => {
  const items = [{ id: 1, name: 'Rice', sku: 'R-1', hsn: '1006', price: 2000, qty: 1 }];
  const totals = pricing.computeTotals(items, 'SAVE10');
  const order = orderFor(items, 'SAVE10', totals);
  const figures = invoice.computeInvoiceFigures(order);

  assert.equal(totals.discount, 150);
  assert.equal(totals.tax, 92.5);
  assert.equal(totals.total, 1942.5);
  assert.equal(figures.rows[0].gstPercent, 5);
  assert.equal(figures.rows[0].lineTax, 92.5);
  assert.equal(figures.tax, totals.tax);
  assert.equal(figures.discount, totals.discount);
  assert.equal(figures.total, totals.total);
});

test('GST reconciliation matches the invoice figures to the billed ledger figures', () => {
  const items = [{ id: 1, name: 'Rice', sku: 'R-1', hsn: '1006', price: 100, qty: 1 }];
  const totals = pricing.computeTotals(items, '');
  const order = orderFor(items, '', totals);
  const result = reports.getGstReconciliation({
    orders: [order],
    products: [],
    customers: []
  });

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.totalDelta, 0);
  assert.equal(result.rows[0].ledgerTax, 5);
  assert.equal(result.rows[0].invoiceTax, 5);
  assert.equal(result.rows[0].ledgerTotal, 105);
  assert.equal(result.rows[0].invoiceTotal, 105);
  assert.equal(result.rows[0].delta, 0);
  assert.equal(result.rows[0].matched, true);
});
