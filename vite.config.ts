import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
export default defineConfig({
  plugins:[react(),tailwind()],
  build:{rollupOptions:{output:{
    manualChunks(id){
      if(/\/node_modules\/(?:react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) return 'framework'
    },
  }}},
})
