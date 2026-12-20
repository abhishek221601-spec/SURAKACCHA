import { defineConfig } from 'vite'
import { createPairApi, isPairRequest } from './server/pairApi'

export default defineConfig({
  plugins: [{
    name: 'surakaccha-pair-demo',
    configureServer(server) {
      const api = createPairApi()
      server.middlewares.use((request, response, next) => {
        if (isPairRequest(request.url)) void api(request, response)
        else next()
      })
    },
  }],
})
