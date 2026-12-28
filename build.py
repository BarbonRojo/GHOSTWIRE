"""Pack the game into one file: python build.py  ->  dist/ghostline.pyz"""
import shutil, tempfile, zipapp
from pathlib import Path

root = Path(__file__).resolve().parent
(root / "dist").mkdir(exist_ok=True)
with tempfile.TemporaryDirectory() as d:
    shutil.copytree(root / "ghostline", Path(d) / "ghostline", ignore=shutil.ignore_patterns("__pycache__"))
    (Path(d) / "__main__.py").write_text("import sys\nfrom ghostline.__main__ import main\nsys.exit(main())\n", "utf-8")
    zipapp.create_archive(d, root / "dist" / "ghostline.pyz", interpreter="/usr/bin/env python3", compressed=True)
print("dist/ghostline.pyz")
