import { BookOpen, HelpCircle } from 'lucide-react';
import type { QuestionBankItem } from '../types';
import { splitPassageAndQuestion } from '../lib/engine';

interface QuestionContentBlockProps {
  question: Pick<QuestionBankItem, 'passage' | 'prompt'>;
  variant?: 'default' | 'exam' | 'compact' | 'arena';
  className?: string;
}

/**
 * Renders a question's reading passage (if present) in a dedicated, clearly labeled
 * reading frame separate from the question prompt frame so students & teachers can
 * distinguish the passage from the question at a glance.
 */
export function QuestionContentBlock({
  question,
  variant = 'default',
  className = '',
}: QuestionContentBlockProps) {
  const { passage, questionPrompt } = splitPassageAndQuestion(question);

  if (!passage) {
    if (variant === 'exam') {
      return (
        <p className={`text-sm font-bold leading-relaxed text-slate-900 dark:text-white ${className}`}>
          {questionPrompt}
        </p>
      );
    }
    if (variant === 'arena') {
      return (
        <div className={`rounded-xl bg-slate-50 p-6 text-center dark:bg-slate-900/70 ${className}`}>
          <h2 className="text-lg font-extrabold leading-relaxed text-slate-900 sm:text-xl dark:text-white">
            {questionPrompt}
          </h2>
        </div>
      );
    }
    if (variant === 'compact') {
      return (
        <p className={`text-xs font-semibold text-slate-800 dark:text-slate-200 ${className}`}>
          {questionPrompt}
        </p>
      );
    }
    return (
      <h3 className={`text-sm font-bold leading-relaxed text-slate-900 dark:text-white ${className}`}>
        {questionPrompt}
      </h3>
    );
  }

  const isCompact = variant === 'compact';
  const isExam = variant === 'exam';

  return (
    <div className={`${isCompact ? 'space-y-1.5' : 'space-y-2.5'} ${className}`}>
      {/* Khung 1: Đoạn văn đọc hiểu */}
      <div
        data-testid="question-passage-box"
        className={`rounded-xl border border-amber-200/90 border-l-4 border-l-amber-500 bg-amber-50/55 dark:border-amber-900/60 dark:border-l-amber-400 dark:bg-amber-950/25 ${
          isCompact ? 'px-2.5 py-2' : isExam ? 'p-4' : 'px-3.5 py-3'
        }`}
      >
        <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
          <BookOpen className="h-3.5 w-3.5 shrink-0" />
          <span>{isCompact ? 'Đoạn văn' : 'Đoạn văn đọc hiểu'}</span>
        </div>
        <p
          className={`mt-1 whitespace-pre-line font-normal text-slate-800 dark:text-slate-100 ${
            isCompact
              ? 'line-clamp-3 text-xs leading-relaxed'
              : isExam
                ? 'text-sm leading-7 sm:text-[15px]'
                : 'text-sm leading-6'
          }`}
        >
          {passage}
        </p>
      </div>

      {/* Khung 2: Câu hỏi / Yêu cầu */}
      <div
        data-testid="question-prompt-box"
        className={`rounded-xl border border-blue-200/80 border-l-4 border-l-blue-600 bg-blue-50/40 dark:border-blue-900/60 dark:border-l-blue-400 dark:bg-blue-950/20 ${
          isCompact ? 'px-2.5 py-1.5' : isExam ? 'px-4 py-3' : 'px-3.5 py-2.5'
        }`}
      >
        <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-blue-700 dark:text-blue-300">
          <HelpCircle className="h-3.5 w-3.5 shrink-0" />
          <span>Câu hỏi</span>
        </div>
        <p
          className={`mt-1 font-bold text-slate-900 dark:text-white ${
            isCompact
              ? 'text-xs leading-relaxed'
              : isExam
                ? 'text-sm leading-relaxed sm:text-[15px]'
                : 'text-sm leading-relaxed'
          }`}
        >
          {questionPrompt}
        </p>
      </div>
    </div>
  );
}
