"""A very small WebSocket server for one page on this computer: nothing to install, and it never waits, so Live is never held up.
It listens on this computer only (127.0.0.1) and answers only the studio's own pages."""
import base64
import hashlib
import json
import re
import socket
import struct

GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
ALLOWED = re.compile(r"^(https://7h78hch9n5-hash\.github\.io|http://(localhost|127\.0\.0\.1)(:\d+)?)$")
MOST = 8 * 1024 * 1024      # a page that stops reading is let go


class Client(object):
    def __init__(self, sock):
        self.sock, self.inp, self.out, self.open, self.gone = sock, b"", b"", False, False
        self.closing = False


class Server(object):
    def __init__(self, port, on_open, on_message, on_close=None):
        self.on_open, self.on_message, self.on_close, self.clients = on_open, on_message, on_close, []
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self.sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self.sock.bind(("127.0.0.1", port))
        self.sock.listen(4)
        self.sock.setblocking(False)

    def close(self):
        for c in self.clients:
            c.sock.close()
        self.clients = []
        self.sock.close()

    def send(self, data, client=None):
        """to one page, or to every page that is connected"""
        text = json.dumps(data, separators=(",", ":")).encode("utf-8")
        n = len(text)
        head = b"\x81" + (struct.pack("!B", n) if n < 126 else struct.pack("!BH", 126, n) if n < 65536 else struct.pack("!BQ", 127, n))
        for c in ([client] if client else self.clients):
            if c.open and not c.gone:
                c.out += head + text
                if len(c.out) > MOST:
                    c.gone = True

    def poll(self):
        """what came in and what still has to go out; returns at once"""
        while True:
            try:
                s = self.sock.accept()[0]
            except (BlockingIOError, OSError):
                break
            s.setblocking(False)
            self.clients.append(Client(s))
        for c in list(self.clients):
            self._read(c)
        self.flush()
        for c in [c for c in self.clients if c.gone]:
            self.clients.remove(c)
            c.sock.close()
            if c.open and self.on_close:
                self.on_close(c)

    def flush(self):
        for c in self.clients:
            while c.out and not c.gone:
                try:
                    n = c.sock.send(c.out[:65536])
                    c.out = c.out[n:]
                except BlockingIOError:
                    break
                except OSError:
                    c.gone = True
            if c.closing and not c.out:
                c.gone = True

    def _read(self, c):
        for _ in range(16):
            try:
                d = c.sock.recv(65536)
            except BlockingIOError:
                break
            except OSError:
                c.gone = True
                return
            if not d:
                c.gone = True
                return
            c.inp += d
        if len(c.inp) > 1024 * 1024:
            c.gone = True
            return
        if not c.open:
            self._hello(c)
        while c.open and not c.closing and self._frame(c):
            pass

    def _hello(self, c):
        i = c.inp.find(b"\r\n\r\n")
        if i < 0 or c.closing:
            return
        lines = c.inp[:i].decode("latin-1").split("\r\n")
        c.inp = c.inp[i + 4:]
        head = dict((k.strip().lower(), v.strip()) for k, _, v in (x.partition(":") for x in lines[1:]))
        key = head.get("sec-websocket-key")
        if not key or not ALLOWED.match(head.get("origin", "")):
            c.out += b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
            c.closing = True
            return
        accept = base64.b64encode(hashlib.sha1((key + GUID).encode("ascii")).digest())
        c.out += b"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + b"\r\n\r\n"
        c.open = True
        self.on_open(c)

    def _frame(self, c):
        b = c.inp
        if len(b) < 2:
            return False
        op, n, at = b[0] & 15, b[1] & 127, 2
        if not b[1] & 128:          # a page always masks what it sends
            c.gone = True
            return False
        if n == 126:
            if len(b) < 4:
                return False
            n, at = struct.unpack("!H", b[2:4])[0], 4
        elif n == 127:
            c.gone = True           # nothing the studio sends is that long
            return False
        if len(b) < at + 4 + n:
            return False
        mask, body = b[at:at + 4], bytearray(b[at + 4:at + 4 + n])
        c.inp = b[at + 4 + n:]
        for i in range(n):
            body[i] ^= mask[i & 3]
        if op == 8:
            c.out += b"\x88\x00"
            c.closing = True
        elif op == 9 and n < 126:
            c.out += b"\x8a" + struct.pack("!B", n) + bytes(body)
        elif op == 1 and b[0] & 128:
            try:
                self.on_message(c, json.loads(bytes(body).decode("utf-8")))
            except ValueError:
                pass
        return True
