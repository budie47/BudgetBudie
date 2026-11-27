FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
# libgl/glib for OpenCV, poppler for PDF receipts.
RUN apt-get update \
 && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 poppler-utils \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py .
# Download the OCR models into the image at build time, so the reader never
# needs the internet at runtime. This also fails the build if they don't load.
RUN python app.py --warm-up \
 && chmod -R a+rX /usr/local/lib/python3.12/site-packages/rapidocr
USER nobody
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health')"
CMD ["python", "app.py"]
