import sys
import os

# Ensure monorepo root is on sys.path
root_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if root_dir not in sys.path:
    sys.path.insert(0, root_dir)

from apps.api.src.main import app

__all__ = ["app"]
