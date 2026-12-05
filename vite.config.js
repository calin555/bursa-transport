import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Pe GitHub Pages aplicația rulează sub /<nume-repo>/. Workflow-ul setează BASE_PATH.
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  plugins: [react()],
  build: { rollupOptions: { output: { manualChunks: { supabase: ['@supabase/supabase-js'], react: ['react', 'react-dom'] } } } },
});
