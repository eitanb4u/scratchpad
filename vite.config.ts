import { defineConfig } from 'vite';

// Relative base: the built site works at any path (GitHub Pages serves it from /<repo>/).
export default defineConfig({
  base: './',
  build: { target: 'es2022' },
});
