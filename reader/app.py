"""BudgetBudie receipt reader.

A small HTTP service that turns a receipt photo or PDF into lines of text.
It runs entirely on this machine: nothing is sent anywhere.

  POST /ocr     body = image (JPEG, PNG, WebP, HEIC) or PDF bytes
  GET  /health
"""

import io
import json
import os
import subprocess
import tempfile
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np
from PIL import Image, ImageOps
from pillow_heif import register_heif_opener
from rapidocr import LangRec, ModelType, OCRVersion, RapidOCR

register_heif_opener()

THREADS = int(os.environ.get("READER_THREADS", "2"))
MAX_BYTES = 25 * 1024 * 1024
# Receipts are tall and narrow; this keeps small print readable while staying fast.
MAX_SIDE = int(os.environ.get("READER_MAX_SIDE", "2000"))

# PP-OCRv5 with the English recogniser keeps the spaces between words, which
# the default Chinese recogniser drops. It reads Bahasa Melayu fine too.
engine = RapidOCR(
    params={
        "Global.log_level": "warning",
        "Rec.ocr_version": OCRVersion.PPOCRV5,
        "Rec.lang_type": LangRec.EN,
        "Rec.model_type": ModelType.MOBILE,
        "EngineConfig.onnxruntime.intra_op_num_threads": THREADS,
        "EngineConfig.onnxruntime.inter_op_num_threads": 1,
    }
)


def prepare_image(data: bytes) -> np.ndarray:
    img = Image.open(io.BytesIO(data))
    img = ImageOps.exif_transpose(img).convert("RGB")
    if max(img.size) > MAX_SIDE:
        img.thumbnail((MAX_SIDE, MAX_SIDE), Image.LANCZOS)
    # Faded thermal paper: stretch the contrast a little.
    img = ImageOps.autocontrast(img, cutoff=1)
    return np.array(img)


def group_rows(result):
    """Joins text boxes that sit on the same line, left to right, so an item
    name and its price end up on one row."""
    boxes = []
    if result.boxes is None:
        return []
    for box, text, score in zip(result.boxes, result.txts, result.scores):
        xs = [float(p[0]) for p in box]
        ys = [float(p[1]) for p in box]
        text = text.strip()
        if text:
            boxes.append({"x0": min(xs), "y0": min(ys), "y1": max(ys), "text": text, "score": float(score)})
    boxes.sort(key=lambda b: (b["y0"] + b["y1"]) / 2)

    rows = []
    for b in boxes:
        cy = (b["y0"] + b["y1"]) / 2
        h = b["y1"] - b["y0"]
        for r in reversed(rows[-3:]):
            if abs(r["cy"] - cy) < max(r["h"], h) * 0.55:
                r["items"].append(b)
                r["cy"] = sum((i["y0"] + i["y1"]) / 2 for i in r["items"]) / len(r["items"])
                r["h"] = max(r["h"], h)
                break
        else:
            rows.append({"cy": cy, "h": h, "items": [b]})

    lines = []
    for r in sorted(rows, key=lambda r: r["cy"]):
        items = sorted(r["items"], key=lambda i: i["x0"])
        lines.append({"text": "  ".join(i["text"] for i in items), "score": round(min(i["score"] for i in items), 3)})
    return lines


def ocr_image(data: bytes):
    arr = prepare_image(data)
    return group_rows(engine(arr)), {"width": int(arr.shape[1]), "height": int(arr.shape[0])}


def read_pdf(data: bytes):
    """E-receipts usually carry real text, so use it when it's there.
    Otherwise render the first page and read it like a photo."""
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "receipt.pdf")
        with open(path, "wb") as f:
            f.write(data)
        text = subprocess.run(
            ["pdftotext", "-layout", "-l", "2", path, "-"], capture_output=True, text=True, timeout=60
        ).stdout
        lines = [l.strip() for l in text.splitlines() if l.strip()]
        if sum(any(c.isdigit() for c in l) for l in lines) >= 3:
            return [{"text": " ".join(l.split("  ")).strip(), "score": 1.0} for l in lines], {"source": "pdf-text"}
        subprocess.run(
            ["pdftoppm", "-r", "200", "-png", "-f", "1", "-l", "1", "-singlefile", path, os.path.join(tmp, "page")],
            check=True,
            timeout=120,
        )
        with open(os.path.join(tmp, "page.png"), "rb") as f:
            lines, meta = ocr_image(f.read())
        return lines, {**meta, "source": "pdf-ocr"}


class Handler(BaseHTTPRequestHandler):
    server_version = "BudgetBudieReader/1"

    def _json(self, status, payload):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/health":
            self._json(200, {"ok": True})
        else:
            self._json(404, {"error": "not found"})

    def do_POST(self):
        if self.path != "/ocr":
            return self._json(404, {"error": "not found"})
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > MAX_BYTES:
            return self._json(413, {"error": "File is empty or too large."})
        data = self.rfile.read(length)
        started = time.monotonic()
        try:
            if data[:5] == b"%PDF-":
                lines, meta = read_pdf(data)
            else:
                lines, meta = ocr_image(data)
                meta["source"] = "ocr"
        except Exception as exc:  # noqa: BLE001 - report any failure to the app
            return self._json(422, {"error": f"Couldn't read this file: {exc}"})
        self._json(200, {"lines": lines, "ms": int((time.monotonic() - started) * 1000), **meta})

    def log_message(self, fmt, *args):
        print(f"[reader] {self.address_string()} {fmt % args}", flush=True)


def warm_up():
    """Reads a tiny generated image so every model is downloaded and loaded."""
    from PIL import ImageDraw, ImageFont

    img = Image.new("RGB", (480, 80), "white")
    ImageDraw.Draw(img).text((10, 20), "JUMLAH 12.30", fill="black", font=ImageFont.load_default(size=32))
    print("[reader] warm-up read:", [l["text"] for l in group_rows(engine(np.array(img)))], flush=True)


if __name__ == "__main__":
    import sys

    if "--warm-up" in sys.argv:
        warm_up()
        sys.exit(0)
    port = int(os.environ.get("PORT", "8000"))
    print(f"[reader] listening on :{port} with {THREADS} threads", flush=True)
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()
