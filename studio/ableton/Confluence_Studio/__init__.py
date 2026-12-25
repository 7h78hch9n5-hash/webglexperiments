"""Confluence Studio: tells the studio in the browser which tracks this Live set has, what they play and how loud they are.
It only reads the set. Put this folder in  Music / Ableton / User Library / Remote Scripts , then in Live's settings, under
Link, Tempo & MIDI, pick Confluence_Studio as a Control Surface (its input and output stay on None)."""
import Live
from _Framework.ControlSurface import ControlSurface

from .feed import Feed
from .server import Server

PORT = 17613


class ConfluenceStudio(ControlSurface):
    def __init__(self, c_instance):
        ControlSurface.__init__(self, c_instance)
        self._server = self._timer = self._feed = None
        app = Live.Application.get_application()
        version = "%d.%d" % (app.get_major_version(), app.get_minor_version())
        self._feed = Feed(self.song, lambda data, client=None: self._server.send(data, client), version)
        try:
            self._server = Server(PORT, self._feed.opened, self._feed.message, self._feed.closed)
        except OSError as e:
            self.log_message("Confluence Studio: port %d is taken (%s)" % (PORT, e))
            return
        try:
            self._timer = Live.Base.Timer(callback=self._tick, interval=20, repeat=True)
            self._timer.start()
        except Exception:                 # without it: ten times a second, from update_display
            self._timer = None
        self.show_message("Confluence Studio is ready: press Connect in the studio")

    def update_display(self):
        ControlSurface.update_display(self)
        if self._timer is None:
            self._tick()

    def _tick(self):
        if self._server is None:
            return
        try:
            self._server.poll()
            if any(c.open for c in self._server.clients):
                self._feed.tick()
                self._server.flush()
        except Exception as e:            # a set that is just being loaded or closed: try again on the next tick
            if str(e) != getattr(self, "_said", None):
                self._said = str(e)
                self.log_message("Confluence Studio: %s" % e)

    def disconnect(self):
        if self._timer is not None:
            self._timer.stop()
            self._timer = None
        if self._server is not None:
            self._server.close()
            self._server = None
        ControlSurface.disconnect(self)


def create_instance(c_instance):
    return ConfluenceStudio(c_instance)
