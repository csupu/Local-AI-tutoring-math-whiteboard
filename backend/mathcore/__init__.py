"""Pure-Python mathematics engine shared by the local app and the website.

The local edition calls `call()` in a worker process; the hosted edition runs
these same files in the browser through Pyodide.
"""

from .api import call  # noqa: F401
