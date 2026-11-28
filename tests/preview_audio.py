"""Verify the byte probes mobile media players send to the LAN preview."""
from functools import partial
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from threading import Thread
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
from play import PreviewHandler


class AudioRangeTest(unittest.TestCase):
    def test_media_requests(self):
        with TemporaryDirectory() as directory:
            (Path(directory) / 'page.mp3').write_bytes(b'0123456789')
            handler = partial(PreviewHandler, directory=directory)
            with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
                thread = Thread(target=server.serve_forever)
                thread.start()
                try:
                    for method, interval, status, content_range, body, size in [
                        ('GET', None, 200, None, b'0123456789', 10),
                        ('GET', 'bytes=0-1', 206, 'bytes 0-1/10', b'01', 2),
                        ('GET', 'bytes=-2', 206, 'bytes 8-9/10', b'89', 2),
                        ('GET', 'bytes=7-', 206, 'bytes 7-9/10', b'789', 3),
                        ('HEAD', 'bytes=0-1', 206, 'bytes 0-1/10', b'', 2),
                        ('GET', 'bytes=10-', 416, 'bytes */10', b'', 0),
                    ]:
                        with self.subTest(method=method, interval=interval):
                            connection = HTTPConnection(*server.server_address, timeout=5)
                            try:
                                connection.request(method, '/page.mp3', headers={'Range': interval} if interval else {})
                                response = connection.getresponse()
                                self.assertEqual(response.status, status)
                                self.assertEqual(response.getheader('Accept-Ranges'), 'bytes')
                                self.assertEqual(response.getheader('Content-Range'), content_range)
                                self.assertEqual(response.getheader('Content-Length'), str(size))
                                self.assertEqual(response.read(), body)
                            finally:
                                connection.close()
                finally:
                    server.shutdown()
                    thread.join()


if __name__ == '__main__':
    unittest.main()
