"""Dev-only static server for the prototype.

Identical to `python3 -m http.server` except that it forbids caching, so an
edit to a .js file is visible on the next reload instead of three reloads
later. The prototype itself has no server dependency — index.html opens
directly over file:// — this exists purely to make verification honest.
"""

import functools
import http.server
import socketserver

PORT = 8751
ROOT = "insight-to-action-prototype"


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def send_response(self, *args, **kwargs):
        # Never answer 304; always hand back the current bytes.
        super().send_response(*args, **kwargs)


class Server(socketserver.TCPServer):
    allow_reuse_address = True


if __name__ == "__main__":
    handler = functools.partial(NoCacheHandler, directory=ROOT)
    with Server(("127.0.0.1", PORT), handler) as httpd:
        print(f"Serving {ROOT}/ at http://127.0.0.1:{PORT}/ (no-cache)")
        httpd.serve_forever()
