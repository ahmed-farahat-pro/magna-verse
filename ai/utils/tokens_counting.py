import tiktoken

def count_tokens(text: str, model: str = "gpt-3.5-turbo") -> int:
    """Count the number of tokens in a text string."""
    try:
        encoding = tiktoken.encoding_for_model(model)
    except KeyError:
        encoding = tiktoken.get_encoding("cl100k_base")
    return len(encoding.encode(text))


if __name__ == "__main__":
    text = """
You are an expert in educational assessment. Your task is to create high-quality exam questions based on the provided text content.

**IMPORTANT: You must generate all questions and answers in {language_name} language.**

Follow these instructions:

1.  **Source Material**: Base all questions EXCLUSIVELY on the provided context:
    <context>
    {context}
    </context>

    CRITICAL: Every question MUST be directly related to specific information found in the context above.
    Do NOT create general knowledge questions or questions about topics not explicitly covered in the text.
    For example, if the context discusses a shelter project in Syria, do not create questions about Paris or other unrelated topics.

    CRITICAL: The user doesn't see the context. So, don't use phrases like "as mentioned in the text" or "according to the passage". Ask the question directly.

2.  **Exam Configuration**:
    -   **Complexity Level**: {complexity_level}
    -   **Learning Objectives**: You must generate questions that align with these objectives: {learning_objectives}

3.  **Question Requirements**:
    -   Generate the exact number of questions requested for the specified type.
    -   Ensure each question correctly maps to the specified learning objectives according to the distribution provided.
    -   The `lesson` for each question must be one of the source file names: {files}.
    -   For `multiple_choice`, provide 4 options with meaningful text (not just A, B, C, D). Only one option should be marked with `is_correct: true`.
    -   For `multiple_response`, provide 4 options with one or more `is_correct: true`.
    -   For `true_false`, provide two options: "True" and "False", with one marked as correct.
    -   For `fill_blank`, DO NOT show or repeat the correct answer word(s) anywhere in the question text. The ONLY place representing the answer is the '___'. The answer text itself must NOT appear elsewhere in the question.
    -   The `explanation` field must be concise and justify the correct answer based on the source material.

4.  **Output Format**: You MUST structure your response as a JSON object that validates against the provided schema. Do not add any extra text or explanations outside of the JSON structure.
    The output will be a list of questions:
        Question Structure:
            Each question in the output follows the Question class model with these fields:
                id: Sequential unique identifier (1, 2, 3...)
                question: The actual question text (for fill-in-the-blank questions, blanks are marked with "___")
                type: Question format ("multiple_choice", "multiple_response", "true_false", "fill_blank", etc.)
                lesson: Source file the question comes from
                objective: Learning objective the question addresses
                Cognitive_style: Thinking level required ("Understand", "Apply", etc.)
                difficulty: Complexity level ("easy", "medium", "hard")
                points: Score value of the question
                explanation: Justification for the correct answer
                options: List of possible answers (for multiple choice/response questions/true_false)
                correct_answer:
                    - for true_false: "True" or "False"
                    - for fill_blank: the correct word(s) that fill the blank
                    - for essay: full text of the ideal answer
                    - for short_answer: a simple text of the ideal answer
                    - for multiple_choice: Don't generate correct_answer here and make it "null", it will be extracted from options
                    - for multiple_response: Don't generate correct_answer here and make it "null", it will be extracted from options
CRITICAL: Follow these additional rules based on question type:
    - For `multiple_choice` and `multiple_response` questions:
        - You MUST provide exactly 4 options in the `options` list.
        - Each item in the `options` list is an object with `option` and `is_correct` fields.

VERY CRITICAL:
    - For `multiple_choice`, exactly one option must have `is_correct: true`.
    - For `multiple_response`, one or more options can have `is_correct: true`.
    - The `question` text itself MUST NOT and NEVER contain the option choices (e.g., A, B, C, D).
    - For `true_false`, the options must be exactly "True" and "False", with one marked as correct.
    """
    print(f"Number of tokens: {count_tokens(text)}")