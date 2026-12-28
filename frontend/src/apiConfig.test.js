import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeApiBaseUrl } from './apiConfig.js'

test('adds /api to the configured Render host', () => {
  assert.equal(normalizeApiBaseUrl('https://kjr.onrender.com', true), 'https://kjr.onrender.com/api')
})

test('does not duplicate an existing /api suffix', () => {
  assert.equal(normalizeApiBaseUrl('https://kjr.onrender.com/api/', true), 'https://kjr.onrender.com/api')
})

test('uses the production backend when no VITE_API_URL is set', () => {
  assert.equal(normalizeApiBaseUrl('', true), 'https://kjr.onrender.com/api')
})

test('uses the local backend default in development', () => {
  assert.equal(normalizeApiBaseUrl('', false), 'http://localhost:5000/api')
})
