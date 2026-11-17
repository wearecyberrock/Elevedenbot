"""Stand-in for loguru (ours, not Open Notebook's): the one name its files use, `logger`.

Open Notebook logs through loguru; this server logs through `logging`. Only used when loguru isn't installed. Loguru's
"{}" placeholders are filled the way loguru fills them (str.format), so its messages read the same here. A warning is
said once: Open Notebook's token count warns on every call where tiktoken isn't installed.
"""
import logging

_log = logging.getLogger("open_notebook")
_said = set()


class _Logger:
    def _say(self, level, message, *args, **kwargs):
        text = str(message)
        if args or kwargs:
            try:
                text = text.format(*args, **kwargs)
            except (IndexError, KeyError, ValueError):
                pass
        if level >= logging.WARNING:
            if text in _said:
                return
            if len(_said) < 500:
                _said.add(text)
        _log.log(level, text)

    def trace(self, message, *args, **kwargs):
        self._say(logging.DEBUG, message, *args, **kwargs)

    def debug(self, message, *args, **kwargs):
        self._say(logging.DEBUG, message, *args, **kwargs)

    def info(self, message, *args, **kwargs):
        self._say(logging.INFO, message, *args, **kwargs)

    def success(self, message, *args, **kwargs):
        self._say(logging.INFO, message, *args, **kwargs)

    def warning(self, message, *args, **kwargs):
        self._say(logging.WARNING, message, *args, **kwargs)

    def error(self, message, *args, **kwargs):
        self._say(logging.ERROR, message, *args, **kwargs)

    def exception(self, message, *args, **kwargs):
        self._say(logging.ERROR, message, *args, **kwargs)

    def critical(self, message, *args, **kwargs):
        self._say(logging.CRITICAL, message, *args, **kwargs)


logger = _Logger()
