"""Milestone 2 migration: copy the MagicPath prototype sources into src/ and rewrite imports to the @/ alias.

The MagicPath build assembles every module as a sibling folder (generated/<module>/<file>), so sources import each
other with assembly-relative paths ('../vcs/ui', './data'). This script resolves each relative import against that
assembled layout, maps it to the new location and writes the file unchanged apart from the import specifiers.
magicpath/ is only read, never modified. Re-running overwrites the migrated copies.

Usage (repository root):  python scripts/migrate-magicpath.py
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MP = os.path.join(ROOT, 'magicpath')
SRC = os.path.join(ROOT, 'src')

# assembled-namespace folder -> (source folder, target folder under src/)
MODULES = {
    'market': ('pages/m2/market', 'features/marketplace/market'),
    'auth': ('pages/m3/auth', 'features/authentication'),
    'admin': ('pages/m4/admin', 'features/admin/core'),
    'ops': ('pages/m5/ops', 'features/admin/operations'),
    'fin': ('pages/m6/fin', 'features/admin/finance'),
    'vp': ('pages/m7/vp', 'features/vendor/organization'),
    'qm': ('pages/m8/qm', 'features/vendor/questions'),
    'em': ('pages/m9/em', 'features/vendor/examinations'),
    'mk': ('pages/m10/mk', 'features/vendor/commerce'),
    'fa': ('pages/m11/fa', 'features/vendor/finance'),
    'cp': ('pages/m12/cp', 'features/candidate/portal'),
    'ex': ('pages/m13/ex', 'features/examination'),
    'co': ('pages/m14/co', 'features/corporate/portal'),
    'app': ('pages/app/app', 'app'),
}
# individual files whose target differs from "<module target>/<same name>"
OVERRIDES = {
    'vcs/ui': ('shared/vcs/ui.tsx', 'components/ui/index.tsx'),
    'vcs/icons': ('shared/vcs/icons.tsx', 'components/icons/index.tsx'),
    'vcs/shell': ('shared/vcs/shell.tsx', 'layouts/AppShell.tsx'),
    'vcs/embed': ('shared/vcs/embed.tsx', 'app/unified/embed.tsx'),
    'pub/host': ('pages/m3/pub/host.tsx', 'features/marketplace/PublicWorkspace.tsx'),
    'adm/host': ('pages/m6/adm/host.tsx', 'features/admin/AdminWorkspace.tsx'),
    'ven/host': ('pages/m11/ven/host.tsx', 'features/vendor/VendorWorkspace.tsx'),
    'cand/host': ('pages/m13/cand/host.tsx', 'features/candidate/CandidateWorkspace.tsx'),
    'corp/host': ('pages/m14/corp/host.tsx', 'features/corporate/CorporateWorkspace.tsx'),
    'market/data': (None, 'data/seed/marketplace.ts'),
    'auth/identity': (None, 'data/seed/authentication.ts'),
    'admin/data': (None, 'data/seed/admin.ts'),
    'ops/data': (None, 'data/seed/adminOperations.ts'),
    'fin/data': (None, 'data/seed/platformFinance.ts'),
    'vp/data': (None, 'data/seed/vendorIdentity.ts'),
    'qm/data': (None, 'data/seed/vendorQuestions.ts'),
    'em/data': (None, 'data/seed/vendorExaminations.ts'),
    'mk/data': (None, 'data/seed/vendorCommerce.ts'),
    'fa/data': (None, 'data/seed/vendorFinance.ts'),
    'cp/data': (None, 'data/seed/candidate.ts'),
    'ex/data': (None, 'data/seed/examProfiles.ts'),
    'co/data': (None, 'data/seed/corporate.ts'),
    'app/personas': (None, 'data/seed/personas.ts'),
    'app/store': (None, 'services/demoStore.ts'),
    'app/bridge': (None, 'services/bridge.ts'),
}
# M1 design-system reference pages (assembled at the namespace root)
for i in range(1, 9):
    OVERRIDES[f'ref/p0{i}'] = (f'pages/p0{i}/GeneratedComponent.tsx', f'app/reference/p0{i}.tsx')

def build_table():
    """namespace key ('qm/editor') -> (absolute source file, target path relative to src/, namespace dir)"""
    table = {}
    for ns, (sdir, tdir) in MODULES.items():
        for name in sorted(os.listdir(os.path.join(MP, sdir))):
            if not name.endswith(('.ts', '.tsx')):
                continue
            base = name.rsplit('.', 1)[0]
            table[f'{ns}/{base}'] = (os.path.join(MP, sdir, name), f'{tdir}/{name}', ns)
    for key, (src, tgt) in OVERRIDES.items():
        ns = key.split('/')[0]
        if src is None:
            src_abs = table[key][0]
        else:
            src_abs = os.path.join(MP, src)
        table[key] = (src_abs, tgt, '' if ns == 'ref' else ns)
    return table

SPEC = re.compile(r"""((?:\bfrom|\bimport)\s*\(?\s*)'(\.{1,2}/[^']+)'""")

def alias_for(target):
    p = target.rsplit('.', 1)[0]
    if p.endswith('/index'):
        p = p[: -len('/index')]
    return '@/' + p

def resolve(ns_dir, spec):
    parts = (ns_dir.split('/') if ns_dir else []) + spec.split('/')
    out = []
    for part in parts:
        if part in ('', '.'):
            continue
        if part == '..':
            if out:
                out.pop()
            continue
        out.append(part)
    return '/'.join(out)

def main():
    table = build_table()
    problems = []
    for key, (src_abs, tgt, ns_dir) in sorted(table.items()):
        text = open(src_abs, encoding='utf-8').read()

        def repl(m):
            resolved = resolve(ns_dir, m.group(2))
            if resolved not in table:
                problems.append(f'{key}: cannot resolve {m.group(2)!r} -> {resolved!r}')
                return m.group(0)
            return f"{m.group(1)}'{alias_for(table[resolved][1])}'"

        out = SPEC.sub(repl, text)
        dest = os.path.join(SRC, tgt)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, 'w', encoding='utf-8', newline='\n') as f:
            f.write(out.replace('\r\n', '\n'))
    print(f'migrated {len(table)} files')
    if problems:
        print('\n'.join(problems))
        sys.exit(1)

if __name__ == '__main__':
    main()
