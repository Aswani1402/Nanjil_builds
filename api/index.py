import sys
import os

# Ensure the monorepo root is on sys.path so 'apps' and 'packages' are importable
root_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if root_dir not in sys.path:
    sys.path.insert(0, root_dir)

from apps.api.src.main import app
