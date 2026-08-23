from difflib import SequenceMatcher
from src.config.app_config import settings
from src.config.app_logging import setup_logger
from opik import track
logger = setup_logger(__name__)


def similarity_ratio(a: str, b: str) -> float:
    """Calculate similarity ratio between two strings."""
    return SequenceMatcher(None, a, b).ratio()

@track(name="is_valid_merge", project_name=settings.project_name)
def is_valid_merge(student_tokens_subset: list, reference_token: str, merged: str) -> bool:
    """
    Validate if merging student tokens makes semantic sense.
    
    A merge is valid if:
    1. Each student token appears to be a substring/part of the reference token
    2. The merged result closely matches the reference (not just contains it)
    3. No student token looks like a complete standalone word being incorrectly merged
    
    Args:
        student_tokens_subset: List of student tokens being merged
        reference_token: The reference token we're trying to match
        merged: The result of concatenating student tokens
    
    Returns:
        True if merge is semantically valid, False otherwise
    """
    # Rule 1: If only merging 1 token, always allow (it's a 1:1 match)
    if len(student_tokens_subset) == 1:
        return True
    
    # Rule 2: Merged result should be very close to reference in length. If merged is much longer than reference, likely contains extra words
    length_ratio = len(merged) / len(reference_token) if len(reference_token) > 0 else float('inf')
    if length_ratio > 1.3:  # More than 30% longer
        return False
    
    # Rule 3: Check if each token looks like a fragment (substring of reference)
    # A fragment typically shares significant prefix/suffix with reference
    for token in student_tokens_subset:
        # Skip very short tokens (likely fragments)
        if len(token) <= 2:
            continue
        
        # Check if token is a substring of reference
        if token in reference_token:
            continue
        
        # Check if token shares prefix with reference (at least 50% of token)
        prefix_match = False
        suffix_match = False
        min_overlap = max(2, len(token) // 2)
        
        for i in range(min_overlap, len(token) + 1):
            if reference_token.startswith(token[:i]) or token.startswith(reference_token[:i]):
                prefix_match = True
                break
        
        for i in range(min_overlap, len(token) + 1):
            if reference_token.endswith(token[-i:]) or token.endswith(reference_token[-i:]):
                suffix_match = True
                break
        
        # If token doesn't share significant overlap, it's likely a separate word
        if not (prefix_match or suffix_match):
            return False
    
    # Rule 4: The merged result should have high similarity with reference (Not just "contains" it, but actually matches it well)
    similarity = similarity_ratio(merged, reference_token)
    if similarity < 0.7:  # Need at least 70% similarity for multi-token merges
        return False
    
    # Rule 5: Check if reference is a substring of merged (bad sign - extra content)
    if reference_token in merged and len(reference_token) < len(merged) * 0.8:
        # Reference is contained but merged has 20%+ extra content
        return False
    
    return True

@track(name="get_aligned_words", project_name=settings.project_name)
def get_aligned_words(
    student_tokens: list,
    reference_tokens: list,
    max_merge_size: int = 3,
    mismatch_penalty: float = -0.8,
    gap_penalty: float = -1,
):
    """
    Full Needleman-Wunsch implementation with detailed alignment information.
    Returns both the merged result and alignment details.
    
    Args:
        student_text: The student's text
        reference_text: The reference text
        max_merge_size: Maximum number of student tokens to merge
        mismatch_penalty: Penalty for poor matches
        gap_penalty: Penalty for gaps
    
    Returns:
        Tuple of (merged_tokens, alignment_info)
    """
    if not student_tokens:
        return [], {"score": 0, "alignment": []}
    if not reference_tokens:
        return student_tokens, {"score": gap_penalty * len(student_tokens), "alignment": []}
    
    n = len(student_tokens)
    m = len(reference_tokens)
    
    # Scoring and traceback matrices
    score = [[float('-inf')] * (m + 1) for _ in range(n + 1)]
    traceback = [[None] * (m + 1) for _ in range(n + 1)]
    
    # Initialize
    score[0][0] = 0
    traceback[0][0] = ('start', None)
    
    for j in range(1, m + 1):
        score[0][j] = gap_penalty * j
        traceback[0][j] = ('gap_ref', 0, j-1)
    
    for i in range(1, n + 1):
        score[i][0] = gap_penalty * i
        traceback[i][0] = ('gap_student', i-1, 0)
    
    # Fill matrix
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            # Try merging k tokens
            for k in range(1, min(max_merge_size + 1, i + 1)):
                merged = "".join(student_tokens[i-k:i])
                similarity = similarity_ratio(merged, reference_tokens[j-1])
                
                # Validate merge semantically
                if k > 1:
                    if not is_valid_merge(student_tokens[i-k:i], reference_tokens[j-1], merged):
                        #logger.debug(f"Invalid merge: {student_tokens[i-k:i]} -> '{merged}' vs '{reference_tokens[j-1]}' with similarity {similarity:.2f}")
                        continue
                    #logger.debug(f"Valid merge: {student_tokens[i-k:i]} -> '{merged}' vs '{reference_tokens[j-1]}' with similarity {similarity:.2f}")

                # Calculate score based on similarity
                if similarity >= 0.8:
                    align_score = 2.0 * similarity  # Strong reward for good matches
                elif similarity >= 0.65:
                    align_score = 1.0 * similarity  # Medium reward
                elif similarity >= 0.5:
                    align_score = 0.3 * similarity  # Small reward
                else:
                    align_score = mismatch_penalty  # Penalty for poor matches
                
                candidate = score[i-k][j-1] + align_score
                
                if candidate > score[i][j]:
                    score[i][j] = candidate
                    traceback[i][j] = ('match', i-k, j-1, k, merged, similarity)
            
            # Gap in reference
            candidate = score[i][j-1] + gap_penalty
            if candidate > score[i][j]:
                score[i][j] = candidate
                traceback[i][j] = ('gap_ref', i, j-1)
            
            # Gap in student
            candidate = score[i-1][j] + gap_penalty
            if candidate > score[i][j]:
                score[i][j] = candidate
                traceback[i][j] = ('gap_student', i-1, j)
    
    # Traceback
    result = []
    alignment_info = []
    i, j = n, m
    
    while i > 0 or j > 0:
        if traceback[i][j] is None or traceback[i][j][0] == 'start':
            break
        
        move = traceback[i][j]
        
        if move[0] == 'match':
            _, prev_i, prev_j, k, merged_token, sim = move
            result.append(merged_token)
            alignment_info.append({
                'type': 'match',
                'student_tokens': student_tokens[i-k:i],
                'reference_token': reference_tokens[j-1],
                'merged': merged_token,
                'similarity': sim,
                'num_merged': k
            })
            i, j = prev_i, prev_j
            
        elif move[0] == 'gap_ref':
            _, prev_i, prev_j = move
            alignment_info.append({
                'type': 'gap_reference',
                'reference_token': reference_tokens[j-1],
                'note': 'Reference token skipped'
            })
            i, j = prev_i, prev_j
            
        elif move[0] == 'gap_student':
            _, prev_i, prev_j = move
            result.append(student_tokens[i-1])
            alignment_info.append({
                'type': 'gap_student',
                'student_token': student_tokens[i-1],
                'note': 'Unmatched student token (inserted or extra word)'
            })
            i, j = prev_i, prev_j
    
    result.reverse()
    alignment_info.reverse()
    
    return result, {
        "final_score": score[n][m],
        "alignment": alignment_info,
        "num_student_tokens": n,
        "num_reference_tokens": m,
        "num_result_tokens": len(result)
    }


if __name__ == "__main__":
    student_text = "يحب المسا بر ون اللغة جدا العر بية"
    reference_text = "يحب الطلاب المثابرون المجتهدون اللغة العربية"

    student_tokens = student_text.split()
    reference_tokens = reference_text.split()

    merged_tokens, align_info = get_aligned_words(student_tokens, reference_tokens)

    print("Merged Tokens:", merged_tokens)
    print("Alignment Info:")
    for item in align_info['alignment']:
        print(item)
