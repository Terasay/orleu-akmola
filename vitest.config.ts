import {defineConfig} from 'vitest/config'
export default defineConfig({resolve:{alias:{'npm:zod@4':'zod'}},test:{include:['tests/**/*.test.ts'],testTimeout:20000,hookTimeout:25000}})
