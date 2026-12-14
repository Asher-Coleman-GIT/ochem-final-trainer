"""Render every page of source/*.pdf at 150 dpi to build/pages/<stem>/p-NN.png."""
import re
import sys
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "source"
OUT = ROOT / "build" / "pages"


def stem_dir(name: str) -> str:
    return re.sub(r"[ ()]", "_", name)


def main() -> int:
    for pdf in sorted(SRC.glob("*.pdf")):
        d = OUT / stem_dir(pdf.stem)
        d.mkdir(parents=True, exist_ok=True)
        with pymupdf.open(pdf) as doc:
            for i, page in enumerate(doc, start=1):
                page.get_pixmap(dpi=150).save(d / f"p-{i:02d}.png")
            print(f"{pdf.name}: {doc.page_count} pages -> {d.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
