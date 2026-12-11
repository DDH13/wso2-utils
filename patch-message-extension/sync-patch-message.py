#!/usr/bin/env python3
"""Regenerate patch-message-extension/patch-message.js from ../patch-message/patch-message.js.

The extension reuses the bookmarklet's message builder without changing it.
This copies the script and adds one line before its auto-run part, so that
when the extension sets window.__patchMessageNoAutoRun the script only
defines window.buildPatchMessage and doesn't copy or show its toast.

Run after changing ../patch-message/patch-message.js, then reload the
extension in chrome://extensions: python3 sync-patch-message.py
"""
import os

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(HERE, '..', 'patch-message', 'patch-message.js')
TARGET = os.path.join(HERE, 'patch-message.js')

ANCHOR = '    const message = buildPatchMessage();\n'
GUARD = (
    '    // Added by patch-message-extension/sync-patch-message.py: the extension\n'
    '    // only needs window.buildPatchMessage, not the copy below.\n'
    '    if (window.__patchMessageNoAutoRun) return;\n'
    '\n'
)
HEADER = (
    '// GENERATED from ../patch-message/patch-message.js by sync-patch-message.py.\n'
    '// Do not edit: change the original and re-run the script.\n'
)

with open(SOURCE) as f:
    source = f.read()

if source.count(ANCHOR) != 1:
    raise SystemExit(f'Expected exactly one {ANCHOR.strip()!r} in {SOURCE}; update ANCHOR in this script.')
if 'window.buildPatchMessage = buildPatchMessage' not in source:
    raise SystemExit(f'{SOURCE} no longer exposes window.buildPatchMessage; the extension depends on it.')

with open(TARGET, 'w') as f:
    f.write(HEADER + source.replace(ANCHOR, GUARD + ANCHOR))
print(f'Wrote {os.path.relpath(TARGET)}')
