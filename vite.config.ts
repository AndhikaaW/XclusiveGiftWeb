import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

// Set base to your GitHub Pages repo path, e.g. '/xclusive-gift-web/'
// Change this to match your GitHub repository name
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  base: '/',
})
