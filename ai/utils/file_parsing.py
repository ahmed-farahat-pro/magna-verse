import json, os, re
import numpy as np
from langchain_community.document_loaders import PyPDFLoader, Docx2txtLoader, UnstructuredPowerPointLoader
from moviepy import VideoFileClip
from typing import Tuple, Union
from opik import track

from src.config.app_logging import setup_logger
from src.exceptions.knowledge_source_exceptions import LoadSourceError
from src.exceptions.face_verification_exception import InvalidImageError
from src.utils.text_processing import clean_messy_text
from src.config.app_config import settings

import base64
import cv2
import librosa
import asyncio
import aiofiles

logger = setup_logger(__name__)

@track(name="Parsing native PDF", project_name=settings.project_name)
def parse_native_pdf(file_path: str, min_chars_per_page: int = 50, max_bad_pages: int = 2) -> dict:

    loader = PyPDFLoader(file_path)
    docs = loader.load()
    if not docs:
        return "", False

    page_results = []
    for i, doc in enumerate(docs):
        page_text = doc.page_content

        page_text = clean_messy_text(page_text)

        page_text = page_text.strip()
        n_chars = len(page_text)
        n_alpha_digits = sum(c.isalpha() or c.isdigit() for c in page_text)
        n_words = len(page_text.split())
        
        # Ratio of alphabetic and numeric chars — garbage/OCR-noise or empty text scores low
        alpha_digit_ratio = n_alpha_digits / n_chars if n_chars else 0
        
        # Average word length — real text is usually 3-8 chars/word
        avg_word_len = n_chars / n_words if n_words else 0    

        valid = (
            n_chars >= min_chars_per_page
            and alpha_digit_ratio >= 0.5
            and 2 <= avg_word_len <= 10
        )
        logger.info(f"PDF parsing: Page {i+1} - Chars: {n_chars}, Alphabetic and Numeric: {n_alpha_digits}, Ratio: {alpha_digit_ratio:.2f}, Avg Word Len: {avg_word_len:.2f} -- Valid: {valid}")

        page_results.append((page_text, valid))

    bad_pages = [i for i, (_, valid) in enumerate(page_results) if not valid]
    logger.info(f"PDF parsing: {len(bad_pages)} bad pages out of {len(page_results)} with indices: {bad_pages}")

    is_valid = len(bad_pages) <= max_bad_pages
    text = "\n".join(page_text for page_text, _ in page_results)
    return text, is_valid

@track(name="Loading Word document", project_name=settings.project_name)
def load_word(file_path: str):
    """Load text from Word document."""
    return Docx2txtLoader(file_path).load()

@track(name="Loading PowerPoint document", project_name=settings.project_name)
def load_powerpoint(file_path: str):
    """Load text from PowerPoint document."""
    return UnstructuredPowerPointLoader(file_path).load()

@track(name="Loading JSON file", project_name=settings.project_name)
def load_json(file_path: str) -> list[dict]:
    """Load and transform JSON questions into text format."""
    with open(file_path, 'r') as f:
        try:
            data = json.load(f)
            questions = data.get("questions", [])
        except json.JSONDecodeError as e:
            raise LoadSourceError(f"Invalid JSON format: {e}") from e
    
    transformed_data = []
    for i, q in enumerate(questions, 1):
        text_parts = [
            f"Question: {q['question']}",
            f"Type: {q['type']}",
            f"Requirement: {q['questionrequirement']}"
        ]
        if q.get("question_measure"):
            text_parts.append(f"Measure: {q['question_measure']}")
            
        if q.get('options'):
            text_parts.append(f"Options: {', '.join(q['options'])}")

        transformed_data.append({
            "id": f"q{i}",
            "text": " | ".join(text_parts),
        })

    return transformed_data

def load_image(image_input: Union[str, bytes]) -> np.ndarray:
    """
    Load image from:
    - file path (str)
    - raw bytes (bytes)
    - base64 string (with or without data URI prefix)

    Returns:
        np.ndarray (BGR image)
    """

    # bytes
    if isinstance(image_input, bytes):
        array = np.frombuffer(image_input, dtype=np.uint8)
        image = cv2.imdecode(array, cv2.IMREAD_COLOR)

        if image is None:
            raise InvalidImageError("Failed to decode image from bytes")

        return image

    # string (path OR base64)
    elif isinstance(image_input, str):

        b64_data = image_input.strip()

        # remove data URI prefix safely
        if b64_data.startswith("data:image"):
            parts = b64_data.split(",", 1)
            if len(parts) == 2:
                b64_data = parts[1]
            else:
                raise InvalidImageError("Invalid base64 data URI format")

        # quick heuristic: base64 usually long + has '=' or '/'
        is_likely_base64 = len(b64_data) > 100 and any(c in b64_data for c in "/+=")

        if is_likely_base64:
            try:
                decoded = base64.b64decode(b64_data)
                array = np.frombuffer(decoded, dtype=np.uint8)
                image = cv2.imdecode(array, cv2.IMREAD_COLOR)

                if image is not None:
                    return image
            except Exception:
                pass  # fallback to file path

        # fallback → file path
        image = cv2.imread(image_input)

        if image is None:
            raise InvalidImageError("Input is neither valid path nor base64 image")

        return image

    # invalid type
    else:
        raise InvalidImageError("Input must be file path, bytes, or base64 string")

@track(name="Extracting audio", capture_output=False, project_name=settings.project_name)
def extract_audio(video_path: str) -> bytes | None:
    """Extract audio from video file at 16kHz sample rate."""
    video = VideoFileClip(video_path)
    audio_clip = video.audio

    temp_path = "temp_audio.wav"
    
    try:
        audio_clip.write_audiofile(
            temp_path,
            codec='pcm_s16le',
            fps=16000,  # Set sample rate to 16kHz (required by Whisper)
            nbytes=2,   # 16-bit audio
            logger=None,  # Disable MoviePy logging
        )
        
        # Read bytes from file
        with open(temp_path, 'rb') as f:
            audio_bytes = f.read()
            if audio_bytes is None or len(audio_bytes) == 0:
                return None
            else:
                return audio_bytes

    finally:
        # Clean up temporary file
        if os.path.exists(temp_path):
            os.remove(temp_path)
        if audio_clip:
            audio_clip.close()
        if video:
            video.close()

async def load_audio_bytes(audio_bytes: bytes, target_sr: int = 16000) -> Tuple[np.ndarray, int]:
    """Load audio from bytes with specified sample rate."""
    # Use aiofiles.tempfile for async temporary file creation
    async with aiofiles.tempfile.NamedTemporaryFile(suffix='.webm', delete=False) as temp_file:
        # Async write to avoid blocking the event loop
        await temp_file.write(audio_bytes)
        await temp_file.flush()
        temp_path = temp_file.name
        
    try:
        # librosa.load() is CPU-intensive and blocking, so run it in a thread pool
        # This prevents blocking the async event loop during audio decoding
        waveform, sr = await asyncio.to_thread(librosa.load, temp_path, sr=target_sr, mono=True)
        return waveform, sr
    finally:
        # Use asyncio.to_thread for file deletion to avoid blocking
        await asyncio.to_thread(os.unlink, temp_path)