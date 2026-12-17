import {defineConfig,devices} from '@playwright/test'
export default defineConfig({
  testDir:'./tests/browser',
  fullyParallel:true,
  use:{baseURL:'http://localhost:4173',actionTimeout:8000,...(process.env.ORLEU_BROWSER?{launchOptions:{executablePath:process.env.ORLEU_BROWSER}}:{})},
  projects:[{name:'chromium',use:{...devices['Desktop Chrome']}}],
  webServer:{command:'npm run dev -- --host localhost --port 4173 --strictPort',url:'http://localhost:4173',reuseExistingServer:false,env:{VITE_PORTAL_MODE:'demo'}},
})
