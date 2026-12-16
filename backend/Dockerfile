FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

# System dependencies:
# - ffmpeg, libsndfile1: audio processing & Faster Whisper / Librosa
# - default-jre-headless: LanguageTool local grammar checker
# - libopus-dev, libvpx-dev, pkg-config, build-essential: aiortc / PyAV / webrtcvad fallback
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    libsndfile1 \
    default-jre-headless \
    build-essential \
    pkg-config \
    libopus-dev \
    libvpx-dev \
    curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
RUN pip install --upgrade pip && pip install -r requirements.txt

# Pre-download NLTK punkt/averaged_perceptron_tagger data at build time
RUN python -c "import nltk; nltk.download('punkt', quiet=True); nltk.download('punkt_tab', quiet=True); nltk.download('stopwords', quiet=True)"

COPY . .

RUN mkdir -p /app/data /app/recordings

EXPOSE 8000

CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8000"]
