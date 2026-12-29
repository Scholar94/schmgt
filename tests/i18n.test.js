import test from 'node:test';
import assert from 'node:assert/strict';
import { SUPPORTED_LOCALES, DICTIONARIES, localeDirection, t, formatNumber } from '../core/i18n.js';

test('supported locales include English, French, and RTL Arabic', () => {
  const codes = SUPPORTED_LOCALES.map(l => l.code);
  assert.ok(codes.includes('en-NG'));
  assert.ok(codes.includes('fr'));
  assert.ok(codes.includes('ar'));
  assert.equal(localeDirection('ar'), 'rtl');
  assert.equal(localeDirection('ar-SA'), 'rtl');
  assert.equal(localeDirection('fr'), 'ltr');
  assert.equal(localeDirection('en-NG'), 'ltr');
});

test('translations resolve French, Arabic, and fall back to English or key', () => {
  assert.equal(t('nav.dashboard', 'fr'), 'Tableau de bord');
  assert.equal(t('nav.dashboard', 'ar'), 'لوحة التحكم');
  assert.equal(t('nav.dashboard', 'xx-YY'), 'Dashboard');
  assert.equal(t('missing.key', 'fr', 'Custom fallback'), 'Custom fallback');
  assert.equal(t('missing.key', 'fr'), 'missing.key');
  assert.ok(Object.keys(DICTIONARIES.fr).length >= 25);
  assert.ok(Object.keys(DICTIONARIES.ar).length >= 25);
});

test('formatNumber formats numbers safely even for invalid locale tags', () => {
  assert.equal(formatNumber(1250, 'en-US'), '1,250');
  assert.ok(typeof formatNumber(42, 'not_a_locale!') === 'string');
});
