from PyPDF2 import PdfReader
from src.config.app_logging import setup_logger
from opik import track
from src.config.app_config import settings
logger =setup_logger(__name__)

@track(name="Validating PDF file", project_name=settings.project_name)
def is_valid_pdf(file_path: str) -> bool:
    """Check if the PDF pages are less than 200 pages."""
    try:

        with open(file_path, "rb") as f:
            reader = PdfReader(f)
            num_pages = len(reader.pages)
            logger.info(f"PDF has {num_pages} pages.")
            return num_pages <= 200
    except Exception as e:
        logger.error(f"Error validating PDF: {e}")
        return False