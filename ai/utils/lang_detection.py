from langdetect import detect, LangDetectException
from opik import track

from src.config.enums import Language
from src.config.app_config import settings
from src.config.app_logging import setup_logger
logger = setup_logger(__name__)

@track(name="Detecting language", project_name=settings.project_name)
def detect_language(text: str) -> str:
    """Detects if the provided text is primarily in Arabic or English."""
    # Case 1: text is None or empty
    if not text or not text.strip():
        logger.warning("Empty text, defaulting to English")
        return Language.ENGLISH.value

    # Case 2: text is too short
    if len(text.strip()) < 5:
        logger.warning("Text too short for reliable language detection")
        try:
            lang = detect(text)
            return Language.ARABIC.value if lang == "ar" else Language.ENGLISH.value
        except Exception:
            return Language.ENGLISH.value

    try:
        samples = []
        text_length = len(text)

        sample_size = min(500, max(50, text_length // 10))
        for i in range(0, min(text_length, 5 * sample_size), sample_size):
            sample = text[i:i + sample_size]
            if sample.strip():
                samples.append(sample)

        results = {"ar": 0, "en": 0}
        for sample in samples:
            try:
                lang = detect(sample)
                results["ar" if lang == "ar" else "en"] += 1
            except LangDetectException:
                continue

        return Language.ARABIC.value if results["ar"] > results["en"] else Language.ENGLISH.value

    except Exception as e:
        logger.error(f"Error detecting language: {e}. Defaulting to English")
        return Language.ENGLISH.value


def is_arabic_char(ch: str) -> bool:
    """Return True if the character belongs to Arabic Unicode ranges."""
    cp = ord(ch)
    return (
        0x0600 <= cp <= 0x06FF or  # Arabic
        0x0750 <= cp <= 0x077F or  # Arabic Supplement
        0x08A0 <= cp <= 0x08FF or  # Arabic Extended-A
        0xFB50 <= cp <= 0xFDFF or  # Arabic Presentation Forms-A
        0xFE70 <= cp <= 0xFEFF     # Arabic Presentation Forms-B
    )

def is_english_char(ch: str) -> bool:
    """Return True if the character is an English (ASCII) letter."""
    return ('A' <= ch <= 'Z') or ('a' <= ch <= 'z')

@track(name="Classifying language", project_name=settings.project_name)
def classify_language(text: str) -> str:
    """Classify text as 'ar' (Arabic) or 'en' (English)."""
    if not text or not text.strip():
        raise ValueError("text must be a non-empty string")
    
    # Check if any Arabic characters exist in the text
    for ch in text:
        if is_arabic_char(ch):
            return "ar"
    
    return "en"