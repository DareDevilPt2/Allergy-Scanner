// Barcode helpers: check digits, UPC-E expansion, and turning a scan or a typed
// number into the code(s) to look up. Pure functions, tested in Node.

export function onlyDigits(s) {
  return String(s || '').replace(/\D/g, '');
}

// GTIN check digit for the digits before the check digit (EAN-8, UPC-A, EAN-13).
export function gtinCheckDigit(body) {
  let sum = 0;
  const digits = body.split('').reverse();
  for (let i = 0; i < digits.length; i++) {
    sum += Number(digits[i]) * (i % 2 === 0 ? 3 : 1);
  }
  return String((10 - (sum % 10)) % 10);
}

export function isValidGtin(code) {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
  return gtinCheckDigit(code.slice(0, -1)) === code.slice(-1);
}

// Expand an 8-digit UPC-E (number system + 6 digits + check digit) to UPC-A.
// Also accepts 6 digits (number system 0 assumed) or 7 digits (no check digit).
// Returns null if it isn't a valid UPC-E.
export function expandUpcE(code) {
  let c = onlyDigits(code);
  let check = null;
  if (c.length === 6) c = `0${c}`;
  if (c.length === 8) {
    check = c[7];
    c = c.slice(0, 7);
  }
  if (c.length !== 7) return null;
  const ns = c[0];
  if (ns !== '0' && ns !== '1') return null;
  const d = c.slice(1);
  const last = d[5];
  let body;
  if (last === '0' || last === '1' || last === '2') body = `${d[0]}${d[1]}${last}0000${d[2]}${d[3]}${d[4]}`;
  else if (last === '3') body = `${d[0]}${d[1]}${d[2]}00000${d[3]}${d[4]}`;
  else if (last === '4') body = `${d[0]}${d[1]}${d[2]}${d[3]}00000${d[4]}`;
  else body = `${d[0]}${d[1]}${d[2]}${d[3]}${d[4]}0000${last}`;
  const upcA11 = ns + body;
  const computed = gtinCheckDigit(upcA11);
  if (check !== null && check !== computed) return null;
  return upcA11 + computed;
}

// From a camera scan. `format` is the BarcodeDetector format string.
// Returns { ok, codes: [codes to try in order], display } or { ok: false, reason }.
export function fromScan(rawValue, format) {
  const v = onlyDigits(rawValue);
  if (format === 'upc_e') {
    const a = expandUpcE(v);
    return a ? { ok: true, codes: [a], display: v } : { ok: false, reason: 'invalid' };
  }
  if (format === 'upc_a' && v.length === 12 && isValidGtin(v)) return { ok: true, codes: [v], display: v };
  if (format === 'ean_13' && v.length === 13 && isValidGtin(v)) return { ok: true, codes: [v], display: v };
  if (format === 'ean_8' && v.length === 8 && isValidGtin(v)) return { ok: true, codes: [v], display: v };
  // Some decoders report UPC-A as a 13-digit EAN or vice versa: fall back to length.
  return fromTyped(v);
}

// From a number the user typed. Spaces and dashes are ignored.
export function fromTyped(input) {
  const v = onlyDigits(input);
  if (!v) return { ok: false, reason: 'empty' };
  if (v.length === 6 || v.length === 7) {
    const a = expandUpcE(v);
    return a ? { ok: true, codes: [a], display: v } : { ok: false, reason: 'invalid' };
  }
  if (v.length === 8) {
    // 8 digits can be EAN-8 or UPC-E. Try every valid reading.
    const codes = [];
    if (isValidGtin(v)) codes.push(v);
    const a = expandUpcE(v);
    if (a) codes.push(a);
    return codes.length ? { ok: true, codes, display: v } : { ok: false, reason: 'invalid' };
  }
  if (v.length === 12 || v.length === 13) {
    return isValidGtin(v) ? { ok: true, codes: [v], display: v } : { ok: false, reason: 'invalid' };
  }
  if (v.length === 14) {
    if (!isValidGtin(v)) return { ok: false, reason: 'invalid' };
    return { ok: true, codes: [v.startsWith('0') ? v.slice(1) : v], display: v };
  }
  return { ok: false, reason: 'length' };
}
