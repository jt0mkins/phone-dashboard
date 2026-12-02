import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig({
  // Relative paths so the build works from any sub-path (e.g. GitHub Pages).
  base: './',
  build: { target: 'es2022' },
  // Self-signed HTTPS in dev: the phone's location (and other browser features)
  // only work in a secure context. Accept the certificate warning once on the phone.
  plugins: [basicSsl()],
});
