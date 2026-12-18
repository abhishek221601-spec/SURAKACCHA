/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_STORE?: 'memory' | 'cloud'
}
