"""Prepare the local art packs and serve the game without a build toolchain."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
import re

from prepare_assets import prepare_assets, release_profile


class PreviewHandler(SimpleHTTPRequestHandler):
    def send_head(self):
        path = Path(self.translate_path(self.path))
        if path.suffix.lower() != '.mp3' or not path.is_file():
            return super().send_head()
        self._serving_audio = True
        interval = re.fullmatch(r'bytes=(\d{0,20})-(\d{0,20})', self.headers.get('Range', ''))
        if not interval or not any(interval.groups()):
            return super().send_head()
        with path.open('rb') as stream:
            size = stream.seek(0, 2)
            modified = self.date_time_string(path.stat().st_mtime)
            if self.headers.get('If-Range', modified) != modified:
                return super().send_head()
            first, last = interval.groups()
            start = int(first) if first else max(0, size - int(last))
            end = min(int(last), size - 1) if first and last else size - 1
            if start > end:
                self.send_response(416)
                self.send_header('Content-Range', f'bytes */{size}')
                self.send_header('Content-Length', '0')
                self.end_headers()
                return None
            self.send_response(206)
            self.send_header('Content-Type', 'audio/mpeg')
            self.send_header('Last-Modified', modified)
            self.send_header('Content-Length', str(end - start + 1))
            self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
            self.end_headers()
            stream.seek(start)
            return BytesIO(stream.read(end - start + 1) if self.command != 'HEAD' else b'')

    def end_headers(self):
        if getattr(self, '_serving_audio', False):
            self.send_header('Accept-Ranges', 'bytes')
            self._serving_audio = False
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()


def main():
    name = release_profile()['application']['appName']
    parser = argparse.ArgumentParser(description=f'启动{name}本地试玩')
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=8080)
    args = parser.parse_args()
    prepare_assets()
    directory = Path(__file__).resolve().parents[1] / 'game'
    handler = partial(PreviewHandler, directory=str(directory))
    with ThreadingHTTPServer((args.host, args.port), handler) as server:
        print(f'{name} http://{args.host}:{server.server_port}/', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
