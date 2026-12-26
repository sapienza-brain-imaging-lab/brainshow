import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// That of @brainshow/bids, started by turbo together with the app
const server = process.env.BIDS_SERVER ?? 'http://localhost:3030'

export default defineConfig({
  // Relative to the <base> of the page
  base: './',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 2000 },
  server: {
    port: 4175,
    proxy: { '/api': server, '/auth': server }
  }
})
