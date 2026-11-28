"""Prepare the local art packs and serve the game without a build toolchain."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from prepare_assets import prepare_assets


def main():
    parser = argparse.ArgumentParser(description="启动光之启蒙本地试玩")
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=8080)
    args = parser.parse_args()
    prepare_assets()
    directory = Path(__file__).resolve().parents[1] / 'game'
    handler = partial(SimpleHTTPRequestHandler, directory=str(directory))
    with ThreadingHTTPServer((args.host, args.port), handler) as server:
        print(f'光之启蒙 http://{args.host}:{server.server_port}/', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
