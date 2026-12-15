import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

const lanCertificatePath = fileURLToPath(new URL('./certs/countme-lan.pfx', import.meta.url))

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, process.cwd(), '')
  const useLanHttps = environment.COUNTME_DISABLE_HTTPS !== 'true' && existsSync(lanCertificatePath)
  const lanHttpsOptions = useLanHttps
    ? {
        pfx: readFileSync(lanCertificatePath),
        passphrase: environment.COUNTME_HTTPS_PFX_PASSPHRASE,
      }
    : undefined

  return {
    plugins: [react()],
    server: {
      host: '0.0.0.0',
      https: lanHttpsOptions,
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:8000',
          changeOrigin: true,
        },
      },
    },
  }
})
