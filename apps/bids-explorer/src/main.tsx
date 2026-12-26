import '@mantine/core/styles.css'
import {
  BidsProvider,
  createBidsBrainshowClient,
  createBidsClient,
  getBasePath
} from '@brainshow/bids/client'
import { LoginGate } from '@brainshow/bids/ui'
import { spmHook } from '@brainshow/spm'
import { createTheme, MantineProvider } from '@mantine/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { App } from './App'

const theme = createTheme({ cursorType: 'pointer' })
const queryClient = new QueryClient()
const bidsClient = createBidsClient()
const brainshowClient = createBidsBrainshowClient(bidsClient, {
  imageLoadHooks: [spmHook]
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MantineProvider theme={theme} defaultColorScheme="dark">
      <QueryClientProvider client={queryClient}>
        <BidsProvider client={bidsClient} brainshowClient={brainshowClient}>
          <LoginGate title="BIDS explorer">
            <BrowserRouter basename={getBasePath() || '/'}>
              <App />
            </BrowserRouter>
          </LoginGate>
        </BidsProvider>
      </QueryClientProvider>
    </MantineProvider>
  </StrictMode>
)
