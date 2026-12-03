"""Local server for the hangout invite. Standard library only, no installs needed.

Run:  python server.py
Open: http://localhost:8000
"""
import http.server
import socketserver
import os

PORT = int(os.environ.get("PORT", 8000))
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "public")


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        # Avoid stale copies while you are editing files
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("127.0.0.1", PORT), Handler) as httpd:
        print(f"Serving on http://localhost:{PORT}  (Ctrl+C to stop)")
        httpd.serve_forever()
