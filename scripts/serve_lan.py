"""Serve the built site (dist/) to phones on the same Wi-Fi, with the right file types.

    npm run build && python scripts/serve_lan.py

Then open http://<this PC's Wi-Fi address>:4322 on the phone.
"""

import functools
import sys
import http.server
import mimetypes
from pathlib import Path

for ext, kind in {'.webp': 'image/webp', '.woff2': 'font/woff2', '.mjs': 'text/javascript', '.js': 'text/javascript', '.svg': 'image/svg+xml'}.items():
    mimetypes.add_type(kind, ext)

DIST = Path(__file__).resolve().parent.parent / 'dist'
Handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(DIST))
Handler.func.extensions_map.update({'.webp': 'image/webp', '.woff2': 'font/woff2', '.js': 'text/javascript'})

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 4322
with http.server.ThreadingHTTPServer(('0.0.0.0', PORT), Handler) as server:
    print(f'Serving dist/ on port {PORT}')
    server.serve_forever()
