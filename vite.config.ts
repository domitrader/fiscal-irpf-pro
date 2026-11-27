import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/fiscal-irpf-pro/',
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
