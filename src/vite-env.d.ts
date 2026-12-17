/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CAPTCHA_FIXED?: string;
  readonly VITE_DUPLICATE_APPLICATION_NO?: string;
  readonly VITE_JOIN_API_BASE?: string;
  readonly VITE_DEMO_SEED?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

