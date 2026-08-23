import re
from num2words import num2words
from opik import track
from src.config.app_config import settings

# MARKDOWN PHRASES (Language-specific)
MARKDOWN_PHRASES = {
    "ar": {
        "heading": "عنوان: ",
        "table_start": "جدول يحتوي على: ",
        "row": "صف: ",
        "column_sep": "، ",
        "bullet": "نقطة: ",
        "numbered": "رقم {}: ",
        "bold": "",
        "italic": "",
        "code": "كود: ",
        "link": "{text}، رابط",
        "image": "صورة: {alt}",
    },
    "en": {
        "heading": "Heading: ",
        "table_start": "Table containing: ",
        "row": "Row: ",
        "column_sep": ", ",
        "bullet": "Bullet point: ",
        "numbered": "Number {}: ",
        "bold": "",
        "italic": "",
        "code": "Code: ",
        "link": "{text}, link",
        "image": "Image: {alt}",
    }
}

# LETTER NAMES (for single character conversion)
ARABIC_LETTER_NAMES = {
    'ا': 'ألف', 'أ': 'ألف', 'إ': 'ألف', 'آ': 'ألف',
    'ب': 'باء',
    'ت': 'تاء',
    'ث': 'ثاء',
    'ج': 'جيم',
    'ح': 'حاء',
    'خ': 'خاء',
    'د': 'دال',
    'ذ': 'ذال',
    'ر': 'راء',
    'ز': 'زاي',
    'س': 'سين',
    'ش': 'شين',
    'ص': 'صاد',
    'ض': 'ضاد',
    'ط': 'طاء',
    'ظ': 'ظاء',
    'ع': 'عين',
    'غ': 'غين',
    'ف': 'فاء',
    'ق': 'قاف',
    'ك': 'كاف',
    'ل': 'لام',
    'م': 'ميم',
    'ن': 'نون',
    'ه': 'هاء',
    'و': 'واو',
    'ي': 'ياء',
    'ى': 'ياء',
    'ة': 'تاء مربوطة',
    'ء': 'همزة',
}

ENGLISH_LETTER_NAMES = {
    'A': 'ay', 'a': 'ay',
    'B': 'bee', 'b': 'bee',
    'C': 'see', 'c': 'see',
    'D': 'dee', 'd': 'dee',
    'E': 'ee', 'e': 'ee',
    'F': 'ef', 'f': 'ef',
    'G': 'jee', 'g': 'jee',
    'H': 'aych', 'h': 'aych',
    'I': 'eye', 'i': 'eye',
    'J': 'jay', 'j': 'jay',
    'K': 'kay', 'k': 'kay',
    'L': 'el', 'l': 'el',
    'M': 'em', 'm': 'em',
    'N': 'en', 'n': 'en',
    'O': 'oh', 'o': 'oh',
    'P': 'pee', 'p': 'pee',
    'Q': 'cue', 'q': 'cue',
    'R': 'ar', 'r': 'ar',
    'S': 'es', 's': 'es',
    'T': 'tee', 't': 'tee',
    'U': 'you', 'u': 'you',
    'V': 'vee', 'v': 'vee',
    'W': 'double you', 'w': 'double you',
    'X': 'ex', 'x': 'ex',
    'Y': 'why', 'y': 'why',
    'Z': 'zee', 'z': 'zee',
}

# All Arabic letters pattern for regex
ARABIC_LETTERS_PATTERN = "ابتثجحخدذرزسشصضطظعغفقكلمنهويىةءأإآ"

# SYMBOLS FOR SPACING
MATH_SYMBOLS_LIST = ['+', '-', '*', '/', '=', '÷', '×', '(', ')', '[', ']', '{', '}', '<', '>', '^', "?", "؟", ".", "،"]

# MATH SYMBOLS MAPPING
# Format: symbol: [english_word, arabic_word]
MATH_SYMBOLS_MAP = {
    "+": [" plus ", " زائد "],
    "-": [" minus ", " ناقص "],
    "*": [" multiply ", " ضرب "],
    "×": [" multiply ", " ضرب "],
    "x": [" multiply ", " ضرب "],
    "X": [" multiply ", " ضرب "],
    "/": [" divided by ", " على "],
    "÷": [" divided by ", " على "],
    "=": [" equals ", " يساوي "],
    "%": [" percent ", " بالمئة "],
    "^": [" power ", " أس "],
    "√": [" square root of ", " الجذر التربيعي لـ "],
    "∑": [" sum of ", " مجموع "],
}

# ARABIC-INDIC NUMERALS TO LATIN NUMERALS
ARABIC_TO_ENGLISH_NUMERALS = {
    # Standard Arabic-Indic numerals
    '٠': '0',
    '١': '1',
    '٢': '2',
    '٣': '3',
    '٤': '4',
    '٥': '5',
    '٦': '6',
    '٧': '7',
    '٨': '8',
    '٩': '9',
    # Extended Arabic-Indic numerals (Persian, Urdu)
    '۰': '0',
    '۱': '1',
    '۲': '2',
    '۳': '3',
    '۴': '4',
    '۵': '5',
    '۶': '6',
    '۷': '7',
    '۸': '8',
    '۹': '9',
}

def clean_html_tags(text: str) -> str:
    """Remove HTML tags from text."""
    if not text:
        return ""

    pattern = re.compile(r'<[^>]+>')
    return pattern.sub('', text)

@track(name="Cleaning messy text", project_name=settings.project_name)
def clean_messy_text(text: str) -> str:
    if not text:
        return ""

    # remove punctuations
    text = re.sub(r'[^\w\s]', '', text)

    # Remove standalone page numbers (numbers alone on a line)
    text = re.sub(r'^\s*\d+\s*$', '', text, flags=re.MULTILINE)

    # Normalize multiple spaces/tabs to single space
    text = re.sub(r'[ \t]{2,}', ' ', text)

    # Limit consecutive newlines to maximum of 2
    text = re.sub(r'\n{3,}', '\n\n', text)

    # Remove empty lines and trim each line
    lines = [line.strip() for line in text.split('\n') if line.strip()]
    text = '\n'.join(lines)

    return text.strip()

@track(name="Cleaning OCR text", project_name=settings.project_name)
def clean_ocr_text(text: str) -> str:
    if not text:
        return ""

    # Decode BPE gibberish if the text is cracked (contains BPE markers but no standard Arabic characters)
    if ('Ġ' in text or 'Ċ' in text or 'Ø' in text or 'Ù' in text) and not re.search(r'[\u0600-\u06FF]', text):
        text = decode_bpe_gibberish(text)

    # Remove patterns like <|ref|>...content...</|/ref|> and <|det|>...content...</|/det|>
    text = re.sub(r'<\|[^|]+\|>[^<]*<\|/[^|]+\|>', '', text)

    # Remove any remaining standalone special tokens like <|ref|>, </|ref|>, etc.
    text = re.sub(r'<\|/?[^|]+\|>', '', text)

    # Clean up extra whitespace and newlines
    text = re.sub(r'\n\s*\n\s*\n', '\n\n', text)

    return text.strip()

@track(name="Decoding BPE gibberish", project_name=settings.project_name)
def decode_bpe_gibberish(text: str) -> str:
    if not text:
        return ""

    # Reconstruct the BPE byte-to-unicode mapping
    bs = list(range(ord("!"), ord("~")+1)) + list(range(ord("¡"), ord("¬")+1)) + list(range(ord("®"), ord("ÿ")+1))
    cs = bs[:]
    n = 0
    for b in range(2**8):
        if b not in bs:
            bs.append(b)
            cs.append(2**8 + n)
            n += 1
    cs = [chr(n) for n in cs]
    b2u = dict(zip(bs, cs))

    # Invert the mapping (unicode character -> original byte value)
    u2b = {v: k for k, v in b2u.items()}

    try:
        # Convert character strings back to bytes and decode as UTF-8
        decoded_bytes = bytes([u2b[c] for c in text if c in u2b])
        return decoded_bytes.decode('utf-8', errors='replace')
    except Exception:
        return text
    
@track(name="Converting markdown to plain text", project_name=settings.project_name)
def convert_table_to_text(text: str, phrases: dict) -> str:
    """Convert markdown tables to readable text."""
    lines = text.split('\n')
    result_lines = []
    table_rows = []
    headers = []
    in_table = False
    
    for line in lines:
        # Check if line is a table row
        if '|' in line and line.strip().startswith('|'):
            # Skip separator lines (|---|---|)
            if re.match(r'^\|[\s\-:|]+\|$', line.strip()):
                continue
            
            if not in_table:
                in_table = True
                result_lines.append(phrases["table_start"])
            
            # Extract cells
            cells = [cell.strip() for cell in line.split('|')[1:-1]]
            
            if not headers:
                # First row is headers
                headers = cells
                result_lines.append(phrases["row"] + phrases["column_sep"].join(headers))
            else:
                # Data rows - pair with headers
                row_text = phrases["row"]
                cell_texts = []
                for i, cell in enumerate(cells):
                    if i < len(headers):
                        cell_texts.append(f"{headers[i]}: {cell}")
                    else:
                        cell_texts.append(cell)
                row_text += phrases["column_sep"].join(cell_texts)
                result_lines.append(row_text)
        else:
            if in_table:
                # End of table
                in_table = False
                headers = []
            result_lines.append(line)
    
    return '\n'.join(result_lines)

@track(name="Converting markdown to plain text", project_name=settings.project_name)
def convert_markdown_to_plain_text(text: str, language: str = "en") -> str:
    """Convert markdown text to plain text."""
    if not text or not text.strip():
        return text.strip() if text else text
    
    # Strip leading/trailing whitespace including newlines
    text = text.strip()
    
    lang_phrases = MARKDOWN_PHRASES.get(language, MARKDOWN_PHRASES["en"])
    result = text
    
    # Handle code blocks (remove them or announce)
    result = re.sub(r'```[\s\S]*?```', f' {lang_phrases["code"]} ', result)
    result = re.sub(r'`([^`]+)`', rf' {lang_phrases["code"]}\1 ', result)
    
    # Handle images ![alt](url)
    result = re.sub(
        r'!\[([^\]]*)\]\([^)]+\)', 
        lambda m: lang_phrases["image"].format(alt=m.group(1) or "no description"), 
        result
    )
    
    # Handle links [text](url)
    result = re.sub(
        r'\[([^\]]+)\]\([^)]+\)', 
        lambda m: lang_phrases["link"].format(text=m.group(1)), 
        result
    )
    
    # Handle headings (# to ######)
    for level in range(6, 0, -1):
        pattern = r'^#{' + str(level) + r'}\s+(.+)$'
        result = re.sub(pattern, rf'{lang_phrases["heading"]}\1', result, flags=re.MULTILINE)
    
    # Handle tables
    result = convert_table_to_text(result, lang_phrases)
    
    # Handle bullet points
    result = re.sub(r'^[\*\-]\s+(.+)$', rf'{lang_phrases["bullet"]}\1', result, flags=re.MULTILINE)
    
    # Handle numbered lists
    result = re.sub(
        r'^(\d+)\.\s+(.+)$', 
        lambda m: f'{lang_phrases["numbered"].format(m.group(1))}{m.group(2)}', 
        result, 
        flags=re.MULTILINE
    )
    
    # Handle bold **text** or __text__
    result = re.sub(r'\*\*([^*]+)\*\*', r'\1', result)
    result = re.sub(r'__([^_]+)__', r'\1', result)
    
    # Handle italic *text* or _text_
    result = re.sub(r'\*([^*]+)\*', r'\1', result)
    result = re.sub(r'_([^_]+)_', r'\1', result)
    
    # Handle horizontal rules
    result = re.sub(r'^[-*_]{3,}$', '', result, flags=re.MULTILINE)
    
    # Handle blockquotes
    result = re.sub(r'^>\s*(.+)$', r'\1', result, flags=re.MULTILINE)
    
    # Clean up extra whitespace
    result = re.sub(r'\n{3,}', '\n\n', result)
    result = re.sub(r' {2,}', ' ', result)
    
    return result.strip()

@track(name="Converting single characters to words", project_name=settings.project_name)
def convert_single_chars_to_words(text: str, language: str = "en") -> str:
    """
    Convert standalone single characters to their spoken names.
    
    Examples:
        Arabic: "ص ق" -> "صاد قاف"
        English: "A B C" -> "ay bee see"
    """
    if not text or not text.strip():
        return text
    
    # Select the appropriate letter map
    letter_names = ARABIC_LETTER_NAMES if language == "ar" else ENGLISH_LETTER_NAMES
    
    # Pattern to match standalone single letters (surrounded by spaces, start/end of string, or punctuation)
    # For Arabic: match single Arabic letters
    # For English: match single English letters
    
    if language == "ar":
        # Match single Arabic letter surrounded by word boundaries
        pattern = rf'(?<![^\s\.\,\?\!])([{ARABIC_LETTERS_PATTERN}])(?![^\s\.\,\?\!])'
    else:
        # Match single English letter surrounded by word boundaries
        pattern = r'(?<![a-zA-Z])([a-zA-Z])(?![a-zA-Z])'
    
    def replace_letter(match):
        letter = match.group(1)
        spoken_name = letter_names.get(letter, letter)
        return spoken_name + ","
    
    result = re.sub(pattern, replace_letter, text)
    
    return result

@track(name="Clean text for TTS: Replacing punctuation and formatting", project_name=settings.project_name)
def replace_punctuation(text: str, language: str = "en") -> str:
        """
        Clean and normalize text for TTS processing.
        
        - Keep only: letters (Arabic or English), numbers
        - Convert: @ to "at", $NUMBER to "NUMBER dollar", % to "percentage"
        - Convert: dots between words to "dot" (e.g., example.com)
        - Convert: Arabic comma "،" to "."
        - Convert: "!" and ":" to "."
        - Convert: remaining special chars to spaces
        - Collapse: multiple spaces to single space
        - Collapse: multiple newlines to single newline
        
        Args:
            text: Input text to clean
            language: Language code ('ar' or 'en')
            
        Returns:
            Cleaned text suitable for TTS
        """
        if not text or not text.strip():
            return text
        
        # Handle $ with number - move currency word AFTER the number
        if language == "ar":
            # $100 -> 100 دولار
            text = re.sub(r'\$\s*(\d+(?:\.\d+)?)', r'\1 دولار ', text)
        else:
            # $100 -> 100 dollar
            text = re.sub(r'\$\s*(\d+(?:\.\d+)?)', r'\1 dollar ', text)
        
        # Handle dots between words (like example.com) - convert to "dot"
        # Pattern: word.word (no spaces around the dot)
        if language == "ar":
            text = re.sub(r'(\w)\.(\w)', r'\1 دوت \2', text)
        else:
            text = re.sub(r'(\w)\.(\w)', r'\1 dot \2', text)
        
        # Symbol conversions (language-specific)
        if language == "ar":
            symbol_replacements = {
                '@': ' at ',
                '%': ' بالمئة ',
                '،': ',',  # Arabic comma to dot
                '!': ',',
                ':': ',',
                '؟': ',',  # Arabic question mark to dot
                '?': ',',
            }
        else:
            symbol_replacements = {
                '@': ' at ',
                '%': ' percentage ',
                '!': ',',
                ':': ',',
                '?': ',',
            }
        
        # Apply symbol replacements
        for symbol, replacement in symbol_replacements.items():
            text = text.replace(symbol, replacement)
        
        # Build allowed characters set
        # Arabic Unicode ranges
        def is_allowed_char(ch: str) -> bool:
            if ch.isalnum():  # Letters and numbers
                return True
            if ch in '.\n, ':  # Keep dots, newlines, spaces, commas
                return True
            # Arabic Unicode ranges
            cp = ord(ch)
            if (0x0600 <= cp <= 0x06FF or  # Arabic
                0x0750 <= cp <= 0x077F or  # Arabic Supplement
                0x08A0 <= cp <= 0x08FF or  # Arabic Extended-A
                0xFB50 <= cp <= 0xFDFF or  # Arabic Presentation Forms-A
                0xFE70 <= cp <= 0xFEFF):   # Arabic Presentation Forms-B
                return True
            return False
        
        # Replace non-allowed characters with spaces
        result = []
        for ch in text:
            if is_allowed_char(ch):
                result.append(ch)
            else:
                result.append(' ')
        text = ''.join(result)
        
        # Collapse multiple spaces to single space
        text = re.sub(r' +', ' ', text)
        
        # Collapse multiple newlines to single newline
        text = re.sub(r'\n+', '\n', text)
        
        # Clean up spaces around dots
        text = re.sub(r'\s+\.', '.', text)
        text = re.sub(r'\.\s+', '. ', text)
        
        return text.strip()

@track(name="Converting large numbers to words", project_name=settings.project_name)
def convert_large_numbers_to_words(text: str, language: str = "en") -> str:
    """
    Convert numbers in text to words based on language using num2words library.
    Handles all numbers including small ones (0-999) and large ones.
    
    Args:
        text: Input text that may contain numbers
        language: Language code ('ar' or 'en')
        
    Returns:
        Text with numbers converted to words
    """
    if not text or not text.strip():
        return text
    
    def number_to_words_wrapper(num_str: str, lang: str) -> str:
        """
        Convert a number string to words using num2words library.
        
        Args:
            num_str: String representation of the number
            lang: Language code ('ar' or 'en')
            
        Returns:
            Number in words
        """
        try:
            num = int(num_str.replace(',', ''))
            return num2words(num, lang=lang)
        except (ValueError, NotImplementedError) as e:
            return num_str
    
    # Find all numbers in the text (including those with commas)
    # Pattern matches numbers like: 0, 10, 100, 1000, 1,000, etc.
    pattern = r'\b\d{1,3}(?:,?\d{3})*\b'
    
    def replace_number(match):
        num_str = match.group(0)
        return number_to_words_wrapper(num_str, language)
    
    result = re.sub(pattern, replace_number, text)
    
    return result

@track(name="Converting math symbols to words", project_name=settings.project_name)
def convert_math_symbols_to_words(text: str, language: str = "en") -> str:
    """
    Replace mathematical symbols between numbers with appropriate words based on language.
    Handles +, -, *, /, ×, ÷, =, % and other common math symbols.
    
    Args:
        text: Input text that may contain mathematical expressions
        language: Language code ('ar' or 'en')
        
    Returns:
        Processed text with mathematical symbols replaced by words
    """
    if not text or not text.strip():
        return text
    
    # Select the language index for replacements (0 for English, 1 for Arabic)
    lang_idx = 1 if language == "ar" else 0
    
    processed_text = text
    
    # Pattern: digit (with possible decimal) + optional space + math symbol + optional space + digit (with possible decimal)
    for symbol, replacements in MATH_SYMBOLS_MAP.items():
        # Handle special characters in regex by escaping them
        if symbol in "^*+?.|()[]{}":
            escaped_symbol = f"\\{symbol}"
        else:
            escaped_symbol = symbol
            
        pattern = rf'(\d+(?:\.\d+)?)\s*{escaped_symbol}\s*(\d+(?:\.\d+)?)'
        replacement = rf'\1{replacements[lang_idx]}\2'
        processed_text = re.sub(pattern, replacement, processed_text)
    
    return processed_text

@track(name="Adding spaces around math symbols", project_name=settings.project_name)
def add_spaces_around_symbols(text):
    for symbol in MATH_SYMBOLS_LIST:
        text = text.replace(symbol, f' {symbol} ')
    return ' '.join(text.split())

@track(name="Converting Arabic numerals to English", project_name=settings.project_name)
def convert_arabic_numerals_to_english(text: str) -> str:
    """
    Convert Arabic-Indic numerals (٠١٢٣٤٥٦٧٨٩) to English/Latin numerals (0123456789).
    This improves TTS handling of numbers in Arabic text.

    Args:
        text: Input text that may contain Arabic-Indic numerals
        
    Returns:
        Text with all Arabic-Indic numerals converted to English numerals
    """
    if not text or not text.strip():
        return text

    result = ""
    for char in text:
        if char in ARABIC_TO_ENGLISH_NUMERALS:
            result += ARABIC_TO_ENGLISH_NUMERALS[char]
        else:
            result += char
        
    return result