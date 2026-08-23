import { useCallback, useEffect, useRef, useState } from 'react'
import type { QuestionAnswer, UserQuestion } from '../types'
import { Icon } from './Icon'

interface QuestionCardProps {
  questions: UserQuestion[]
  onAnswer(answers: QuestionAnswer[]): void
  onSkip(): void
}

/**
 * The agent's mid-turn question, answered in the thread rather than in a modal.
 * Every question is offered free text too: an options-only card would leave a
 * free-form question unanswerable.
 */
export function QuestionCard({ questions, onAnswer, onSkip }: QuestionCardProps) {
  const [picked, setPicked] = useState<Record<string, string[]>>({})
  const [custom, setCustom] = useState<Record<string, string>>({})
  const [sent, setSent] = useState(false)
  const firstInput = useRef<HTMLInputElement>(null)

  useEffect(() => { firstInput.current?.focus() }, [])

  const toggle = useCallback((question: UserQuestion, label: string) => {
    setPicked((current) => {
      const chosen = current[question.id] || []
      if (!question.multiSelect) return { ...current, [question.id]: chosen[0] === label ? [] : [label] }
      return { ...current, [question.id]: chosen.includes(label) ? chosen.filter((item) => item !== label) : [...chosen, label] }
    })
  }, [])

  const submit = useCallback(() => {
    if (sent) return
    setSent(true)
    onAnswer(questions.map((question) => {
      const answer: QuestionAnswer = { id: question.id, selected: picked[question.id] || [] }
      const written = (custom[question.id] || '').trim()
      if (written) answer.custom = written
      return answer
    }))
  }, [custom, onAnswer, picked, questions, sent])

  const skip = useCallback(() => {
    if (sent) return
    setSent(true)
    onSkip()
  }, [onSkip, sent])

  const answered = questions.every((question) => (picked[question.id] || []).length > 0 || (custom[question.id] || '').trim())

  return <div className="as-ask" role="group" aria-label="The agent is asking">
    <div className="as-ask-head">
      <span className="as-ask-kind"><Icon name="as-i-ask" />Quick pick</span>
      <button type="button" className="as-ask-dismiss" aria-label="Skip this question" onClick={skip}><Icon name="i-x" /></button>
    </div>
    {questions.map((question, index) => <div className="as-ask-item" key={question.id}>
      {questions.length > 1 && <span className="as-ask-step">Question {index + 1} of {questions.length}</span>}
      <p className="as-ask-q">{question.question}</p>
      {question.detail && <p className="as-ask-detail">{question.detail}</p>}
      {(question.options || []).map((option, position) => {
        const chosen = (picked[question.id] || []).includes(option.label)
        return <button
          type="button"
          key={option.label}
          className="as-ask-option"
          aria-pressed={chosen}
          onClick={() => toggle(question, option.label)}
        >
          <span className="as-ask-index" aria-hidden="true">{position + 1}</span>
          <span className="as-ask-label">{option.label}</span>
          {option.description && <span className="as-ask-desc">{option.description}</span>}
        </button>
      })}
      <div className="as-ask-write">
        <Icon name="as-i-pencil" />
        <input
          ref={index === 0 ? firstInput : undefined}
          type="text"
          value={custom[question.id] || ''}
          placeholder={(question.options || []).length ? 'Or answer in your own words' : 'Type your answer'}
          aria-label={question.question || 'Your answer'}
          onChange={(event) => setCustom((current) => ({ ...current, [question.id]: event.target.value }))}
          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); submit() } }}
        />
      </div>
    </div>)}
    <div className="as-ask-foot">
      <button type="button" className="as-ask-skip" onClick={skip} disabled={sent}>Skip this question</button>
      <button type="button" className="as-ask-send" onClick={submit} disabled={sent || !answered}>Submit</button>
    </div>
  </div>
}
