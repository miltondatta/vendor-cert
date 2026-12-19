#!/usr/bin/env bash
# sync-all.sh — assemble every build. Unified prototype: http://localhost:5199/  ·  a single milestone build: http://localhost:5199/?b=m14
set -e; cd "$(dirname "$0")"; root="$(cd .. && pwd)"
B="app p01 p02 p03 p04 p05 p06 p07 p08 m2 m3 m4 m5 m6 m7 m8 m9 m10 m11 m12 m13 m14"
(cd "$root" && ./assemble.sh $B)
rm -rf src; mkdir -p src/settings src/builds
for b in $B; do cp -r "$root/build/$b/src/components/generated" "src/builds/$b"; done
cp "$root/shared/index.css" src/index.css
# src/ is git-ignored and Tailwind v4 skips git-ignored files when it scans automatically,
# so register the synced components as an explicit source (otherwise no utility classes are generated).
sed -i "s#^@import 'tailwindcss';#@import 'tailwindcss';\\n@source './builds';#" src/index.css
printf "export type Theme = 'light' | 'dark';\n" > src/settings/types.ts
cat > src/main.tsx <<'EOF'
import { createRoot } from 'react-dom/client';
import './index.css';
const mods = import.meta.glob('./builds/*/GeneratedComponent.tsx');
// Default: the unified VCS Interactive Prototype. ?b=<build> opens one milestone build on its own.
const b = new URLSearchParams(location.search).get('b') ?? 'app';
const load = mods[`./builds/${b}/GeneratedComponent.tsx`];
if (load) load().then((m: any) => { const C = m.GeneratedComponent ?? m.default; createRoot(document.getElementById('root')!).render(<C />); });
else document.getElementById('root')!.textContent = `Unknown build ${b}`;
EOF
echo "synced: $B"
