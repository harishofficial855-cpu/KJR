import assert from 'node:assert/strict'
import test from 'node:test'
import { initializeMsg91Widget } from './msg91Widget.js'

test('loads the MSG91 fallback script and initializes the widget once', async () => {
  const originalWindow = globalThis.window
  const originalDocument = globalThis.document
  const requestedScripts = []
  let initializedWith
  const instance = { destroy() {} }

  globalThis.window = {}
  globalThis.document = {
    createElement: () => ({ remove() {} }),
    head: {
      appendChild(script) {
        requestedScripts.push(script.src)
        queueMicrotask(() => {
          if (requestedScripts.length === 1) {
            script.onerror()
            return
          }
          globalThis.window.initSendOTP = (configuration) => {
            initializedWith = configuration
            return instance
          }
          script.onload()
        })
      }
    }
  }

  try {
    const configuration = { widgetId: 'test-widget', tokenAuth: 'test' }
    const widget = await initializeMsg91Widget(configuration)
    assert.equal(widget, instance)
    assert.deepEqual(requestedScripts, [
      'https://verify.msg91.com/otp-provider.js',
      'https://verify.phone91.com/otp-provider.js'
    ])
    assert.equal(initializedWith, configuration)
  } finally {
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
    if (originalDocument === undefined) delete globalThis.document
    else globalThis.document = originalDocument
  }
})
