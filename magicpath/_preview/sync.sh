#!/usr/bin/env bash
# sync.sh <page> — copy an assembled build into the preview harness
set -e; cd "$(dirname "$0")"; rm -rf src; mkdir -p src/settings
cp -r ../build/$1/src/. src/
printf "export type Theme = 'light' | 'dark';\n" > src/settings/types.ts
printf "import { createRoot } from 'react-dom/client';\nimport './index.css';\nimport { GeneratedComponent } from './components/generated/GeneratedComponent';\ncreateRoot(document.getElementById('root')!).render(<GeneratedComponent />);\n" > src/main.tsx
