import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expandUpcE, isValidGtin, fromTyped, fromScan, gtinCheckDigit } from '../js/barcode.js';

test('check digits', () => {
  assert.equal(gtinCheckDigit('01600027528'), '7'); // UPC-A 016000275287
  assert.ok(isValidGtin('016000275287'));
  assert.ok(isValidGtin('3017620422003')); // EAN-13
  assert.ok(isValidGtin('96385074')); // EAN-8
  assert.ok(!isValidGtin('016000275288'));
});

test('UPC-E expansion', () => {
  assert.equal(expandUpcE('04252614'), '042100005264');
  assert.equal(expandUpcE('01234565'), '012345000065');
  assert.equal(expandUpcE('04252615'), null); // wrong check digit
  assert.equal(expandUpcE('24252614'), null); // number system must be 0 or 1
});

test('typed codes', () => {
  assert.deepEqual(fromTyped('0 16000 27528 7').codes, ['016000275287']);
  assert.deepEqual(fromTyped('3017620422003').codes, ['3017620422003']);
  assert.equal(fromTyped('016000275288').ok, false);
  assert.equal(fromTyped('').reason, 'empty');
  assert.equal(fromTyped('12345').reason, 'length');
  assert.deepEqual(fromTyped('04252614').codes, ['042100005264']); // UPC-E (not a valid EAN-8)
  assert.deepEqual(fromTyped('96385074').codes, ['96385074']); // EAN-8
});

test('scanned codes', () => {
  assert.deepEqual(fromScan('04252614', 'upc_e').codes, ['042100005264']);
  assert.deepEqual(fromScan('016000275287', 'upc_a').codes, ['016000275287']);
  assert.deepEqual(fromScan('3017620422003', 'ean_13').codes, ['3017620422003']);
  assert.deepEqual(fromScan('96385074', 'ean_8').codes, ['96385074']);
  assert.equal(fromScan('3017620422004', 'ean_13').ok, false);
});
