import re
from difflib import SequenceMatcher
from typing import Optional
from camel_tools.utils.dediac import dediac_ar

from .aligned_words import get_aligned_words

from src.config.app_config import settings
from src.config.app_logging import setup_logger
from opik import track
logger = setup_logger(__name__)

import nltk
nltk.download('stopwords')

from nltk.corpus import stopwords
arabic_stopwords = stopwords.words('arabic')





@track(name="get_word_differences", project_name=settings.project_name)
def get_differences(ref_word: str, stu_word: str):
    """Compare two words letter by letter and return the differences."""
    report = {}

    ratio = SequenceMatcher(None, ref_word, stu_word).ratio()
    difference_ratio = round(1-ratio, 2)

    report["difference_ratio"] = difference_ratio
    report["char_differences"] = []

    matcher = SequenceMatcher(None, ref_word, stu_word)
    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            continue  # correct letters, ignore
        elif tag == "replace":
            # letters replaced
            for k in range(max(i2 - i1, j2 - j1)):
                ref_char = ref_word[i1 + k] if i1 + k < i2 else ""
                stu_char = stu_word[j1 + k] if j1 + k < j2 else ""
                report["char_differences"].append({
                    "student_char": stu_char,
                    "reference_char": ref_char,
                })
        elif tag == "delete":
            for k in range(i1, i2):
                report["char_differences"].append({
                    "student_char": "",
                    "reference_char": ref_word[k],
                })
        elif tag == "insert":
            for k in range(j1, j2):
                report["char_differences"].append({
                    "student_char": stu_word[k],
                    "reference_char": "",
                })
    return report

@track(name="get_words_report", project_name=settings.project_name)
def get_words_report(student_base_text: str, reference_base_text: str):
    student_words = student_base_text.split()
    reference_words = reference_base_text.split()

    student_aligned_words, align_res = get_aligned_words(student_words, reference_words)

    report = {
        "equal": [],
        "replace": [],
        "delete": [],
        "insert": []
    }

    matcher = SequenceMatcher(None, reference_words, student_aligned_words)

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():

        if tag == "equal":
            for k in range(i2 - i1):
                report["equal"].append({
                    "student_base_word": student_aligned_words[j1 + k],
                    "reference_base_word": reference_words[i1 + k],
                    "student_position": j1 + k,
                    "reference_position": i1 + k
                })

        elif tag == "replace":
            ref_slice = reference_words[i1:i2]
            stu_slice = student_aligned_words[j1:j2]

            used_ref_indices = set()

            for stu_offset, stu_word in enumerate(stu_slice):
                best_ref_word = None
                best_ref_offset = None
                best_score = 0.0

                # Find best matching reference word
                for ref_offset, ref_word in enumerate(ref_slice):
                    if ref_offset in used_ref_indices:
                        continue

                    score = SequenceMatcher(None, stu_word, ref_word).ratio()
                    if score > best_score:
                        best_score = score
                        best_ref_word = ref_word
                        best_ref_offset = ref_offset

                # Good enough match → replace
                if best_ref_word and best_score >= 0.55:
                    used_ref_indices.add(best_ref_offset)

                    differences = get_differences(best_ref_word, stu_word)
                    report["replace"].append({
                        "student_base_word": stu_word,
                        "reference_base_word": best_ref_word,
                        "student_position": j1 + stu_offset,
                        "reference_position": i1 + best_ref_offset,
                        "difference_ratio": differences["difference_ratio"],
                        "char_differences": differences["char_differences"]
                    })

                # No good match → insertion
                else:
                    report["insert"].append({
                        "student_base_word": stu_word,
                        "reference_base_word": "",
                        "student_position": j1 + stu_offset
                    })

            # Remaining reference words → deletions
            for ref_offset, ref_word in enumerate(ref_slice):
                if ref_offset not in used_ref_indices:
                    report["delete"].append({
                        "student_base_word": "",
                        "reference_base_word": ref_word,
                        "reference_position": i1 + ref_offset
                    })

        elif tag == "delete":
            for ref_idx in range(i1, i2):
                report["delete"].append({
                    "student_base_word": "",
                    "reference_base_word": reference_words[ref_idx],
                    "reference_position": i1 + ref_idx
                })

        elif tag == "insert":
            for stu_idx in range(j1, j2):
                report["insert"].append({
                    "student_base_word": student_aligned_words[stu_idx],
                    "reference_base_word": "",
                    "student_position": stu_idx
                })

    return report


@track(name="get_wrong_words", project_name=settings.project_name)
def get_wrong_words(words_report: dict):
    wrong_words = []
    # replace
    for item in words_report.get("replace", []):
        wrong_words.append({
            "wrong_word": item["student_base_word"],
            "correct_word": item["reference_base_word"],
            "type": "replace",
            "student_position": item["student_position"],
            "reference_position": item["reference_position"],
        })

    # delete
    for item in words_report.get("delete", []):
        wrong_words.append({
            "wrong_word": item["student_base_word"],
            "correct_word": item["reference_base_word"],
            "type": "delete",
            "reference_position": item["reference_position"]
        })

    # insert
    for item in words_report.get("insert", []):
        wrong_words.append({
            "wrong_word": item["student_base_word"],
            "correct_word": item["reference_base_word"],
            "type": "insert",
            "student_position": item["student_position"]
        })

    return wrong_words

# Example usage:
if __name__ == "__main__":
        
    student_text = "لشَّمْسُ ساطِعَةٌ وَحَقِيبَةُ الطَّالِبِ سَقِيلَةٌ"
    reference_text = "الشَّمسُ ساطِعَةٌ وحَقِيبَةُ الطَّالِبِ ثَقِيلَةٌ"
    
    report = get_words_report(student_base_text=student_text, reference_base_text=reference_text)
    difficult_words = get_difficult_words(reference_text)

    print("Difficult words:")
    for item in difficult_words:
        print(f"  - {item['word']} (score: {item['score']}, reasons: {', '.join(item['reasons'])})")
    
    print("Equal words:", len(report['equal']))
    for item in report['equal']:
        print(f"  - {item['student_base_word']} at student position {item['student_position']} and {item['reference_base_word']} at reference position {item['reference_position']}")
    
    print(f"\nReplaced words: {len(report['replace'])}")
    for item in report['replace']:
        print(f"  - '{item['student_base_word']}' → '{item['reference_base_word']}' "
              f"(diff: {item['difference_ratio']})"
              f" at student position {item['student_position']} and reference position {item['reference_position']}")
    
    print(f"\nDeleted words: {len(report['delete'])}")
    for item in report['delete']:
        print(f"  - '{item['reference_base_word']}' (expected at reference position {item['reference_position']})")
    
    print(f"\nInserted words: {len(report['insert'])}")
    for item in report['insert']:
        print(f"  - '{item['student_base_word']}' at student position {item['student_position']}")

    print("="*50)
    print(f"\nWords report: {report}")
    print("="*50)