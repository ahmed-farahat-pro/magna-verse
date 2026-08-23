from app.services.ingestion.text_quality import assess_page

GOOD_ENGLISH = (
    "The quarterly report shows strong revenue growth across all major "
    "product lines and continued expansion into new regional markets, with "
    "management expecting the trend to continue into the next fiscal year."
)

GOOD_ARABIC = (
    "ارتفعت الإيرادات خلال الربع الثالث بشكل ملحوظ مقارنة بالعام الماضي، "
    "مدفوعة بالطلب القوي على المنتجات الرئيسية والتوسع في أسواق جديدة."
)

GOOD_ARABIC_WITH_TASHKEEL = (
    "إِنَّ الْحَمْدَ لِلَّهِ نَحْمَدُهُ وَنَسْتَعِينُهُ وَنَسْتَغْفِرُهُ "
    "وَنَعُوذُ بِاللَّهِ مِنْ شُرُورِ أَنْفُسِنَا وَمِنْ سَيِّئَاتِ أَعْمَالِنَا"
)


def test_good_english_passes():
    q = assess_page(GOOD_ENGLISH)
    assert q.valid
    assert q.script == "en"


def test_good_arabic_passes():
    q = assess_page(GOOD_ARABIC)
    assert q.valid
    assert q.script == "ar"


def test_tashkeel_heavy_arabic_still_passes():
    # The likeliest false-negative source: without the NFKC+tashkeel fold,
    # even clean vocalised Arabic misses the frequency list.
    q = assess_page(GOOD_ARABIC_WITH_TASHKEEL)
    assert q.valid, q.reason


def test_empty_page_rejected():
    q = assess_page("")
    assert not q.valid
    assert q.reason == "empty_page"


def test_cid_glyph_run_rejected():
    text = " ".join(f"(cid:{i})" for i in range(40)) * 2
    q = assess_page(text)
    assert not q.valid
    assert q.reason == "cid_glyphs"


def test_private_use_area_rejected():
    text = ("\uE001\uE002\uE003 " * 60) + GOOD_ENGLISH
    q = assess_page(text)
    assert not q.valid
    assert q.reason in ("private_use_area_glyphs", "low_alpha_digit_ratio")


def test_no_space_ligature_extraction_rejected():
    text = "Q3revenuewasup8percentcomparedtolastyearacrossallregions" * 3
    q = assess_page(text)
    assert not q.valid
    assert q.reason == "bad_avg_word_len"


def test_reversed_arabic_rejected():
    # Presentation-form Arabic returned in reversed (visual) order — passes
    # every structural test, must still be caught by the visual-order check.
    presentation_form_text = GOOD_ARABIC[::-1]
    q = assess_page(presentation_form_text)
    assert not q.valid


def test_garbage_english_rejected():
    q = assess_page("xqz vbn qwrt zxcvb mnbvc plkjh gfdsa jklpo iuytr asdfg hjklz")
    assert not q.valid
    assert q.reason == "low_known_word_ratio"
