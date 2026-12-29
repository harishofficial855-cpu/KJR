const MSG91_WIDGET_SCRIPTS = [
  'https://verify.msg91.com/otp-provider.js',
  'https://verify.phone91.com/otp-provider.js'
]

let scriptLoadPromise

function loadScript(url) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = url
    script.async = true
    script.onload = () => {
      if (typeof window.initSendOTP === 'function') {
        resolve()
      } else {
        script.remove()
        reject(new Error('MSG91 OTP widget did not initialize.'))
      }
    }
    script.onerror = () => {
      script.remove()
      reject(new Error('Unable to load MSG91 OTP widget.'))
    }
    document.head.appendChild(script)
  })
}

export async function initializeMsg91Widget(configuration) {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('MSG91 OTP widget is only available in a browser.')
  }

  if (typeof window.initSendOTP !== 'function') {
    if (!scriptLoadPromise) {
      scriptLoadPromise = (async () => {
        let lastError
        for (const url of MSG91_WIDGET_SCRIPTS) {
          try {
            await loadScript(url)
            return
          } catch (error) {
            lastError = error
          }
        }
        throw lastError || new Error('Unable to load MSG91 OTP widget.')
      })().catch((error) => {
        scriptLoadPromise = undefined
        throw error
      })
    }
    await scriptLoadPromise
  }

  const widget = window.initSendOTP(configuration)
  if (!widget) throw new Error('MSG91 OTP widget failed to initialize.')
  return widget
}
