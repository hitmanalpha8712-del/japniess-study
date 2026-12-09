import { useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { Plus, RotateCw, CheckCircle2, Circle, Trash2, Layers } from 'lucide-react';
import type { Flashcard } from '../types/study';
import {
  createFlashcard,
  deleteFlashcard,
  toggleFlashcardMastered,
} from '../lib/firestoreActions';

interface FlashcardsPanelProps {
  roomId: string;
  user: User;
  cards: Flashcard[];
  isHost: boolean;
}

export function FlashcardsPanel({ roomId, user, cards, isHost }: FlashcardsPanelProps) {
  const [practiceMode, setPracticeMode] = useState(false);
  const [practiceIdx, setPracticeIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [adding, setAdding] = useState(false);

  const masteredCount = cards.filter((c) => c.mastered).length;
  const activeCard = cards[practiceIdx % Math.max(1, cards.length)] || null;

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!front.trim() || !back.trim()) return;
    setAdding(true);
    try {
      await createFlashcard(user, roomId, front, back);
      setFront('');
      setBack('');
    } finally {
      setAdding(false);
    }
  };

  const handleNextCard = () => {
    setFlipped(false);
    setPracticeIdx((prev) => (cards.length > 0 ? (prev + 1) % cards.length : 0));
  };

  return (
    <div className="p-5 flex flex-col gap-5 h-full overflow-y-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Room Flashcard Deck
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {cards.length} cards · {masteredCount} mastered
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setPracticeMode(false)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              !practiceMode
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Deck ({cards.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setPracticeMode(true);
              setPracticeIdx(0);
              setFlipped(false);
            }}
            disabled={cards.length === 0}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap disabled:opacity-50 ${
              practiceMode
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Quiz Mode
          </button>
        </div>
      </div>

      {practiceMode && activeCard ? (
        <div className="flex-1 flex flex-col items-center justify-center py-4">
          <div className="w-full max-w-lg">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-3 tabular-nums">
              <span>
                Card {(practiceIdx % cards.length) + 1} of {cards.length}
              </span>
              <span>{activeCard.mastered ? 'Mastered' : 'Still Practicing'}</span>
            </div>

            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              className="w-full min-h-[220px] p-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-left flex flex-col justify-between hover:border-sky-400 dark:hover:border-sky-600 transition-colors"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-400">
                <span>{flipped ? 'Answer' : 'Question / Prompt'}</span>
                <span className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400">
                  <RotateCw className="w-3.5 h-3.5" />
                  Click to flip
                </span>
              </div>
              <p className="font-display text-lg font-medium text-slate-900 dark:text-slate-100 my-4 whitespace-pre-wrap">
                {flipped ? activeCard.back : activeCard.front}
              </p>
              <span className="text-xs text-slate-400">
                {flipped ? 'Tap to show question' : 'Tap to reveal answer'}
              </span>
            </button>

            <div className="mt-4 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() =>
                  void toggleFlashcardMastered(roomId, activeCard.id, !activeCard.mastered)
                }
                className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border transition-colors ${
                  activeCard.mastered
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {activeCard.mastered ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <Circle className="w-4 h-4" />
                )}
                <span>{activeCard.mastered ? 'Mastered' : 'Mark Mastered'}</span>
              </button>

              <button
                type="button"
                onClick={handleNextCard}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-700 text-white transition-colors"
              >
                Next Card
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <form
            onSubmit={(e) => void handleAdd(e)}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pb-4 border-b border-slate-200 dark:border-slate-800"
          >
            <input
              type="text"
              value={front}
              onChange={(e) => setFront(e.target.value)}
              maxLength={500}
              placeholder="Front: Question or term..."
              aria-label="Flashcard question"
              className="sm:col-span-5 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            <input
              type="text"
              value={back}
              onChange={(e) => setBack(e.target.value)}
              maxLength={1000}
              placeholder="Back: Answer or definition..."
              aria-label="Flashcard answer"
              className="sm:col-span-5 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            <button
              type="submit"
              disabled={adding || !front.trim() || !back.trim()}
              className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Card
            </button>
          </form>

          {cards.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-10 text-center">
              <Layers className="w-8 h-8 text-slate-300 dark:text-slate-700 mb-2" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No flashcards in this room yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Add key definitions above to test yourself and your study partners.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {cards.map((card) => (
                <div
                  key={card.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1.5">
                      {card.front}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {card.back}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => void toggleFlashcardMastered(roomId, card.id, !card.mastered)}
                      className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                        card.mastered
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {card.mastered ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <Circle className="w-3.5 h-3.5" />
                      )}
                      <span>{card.mastered ? 'Mastered' : 'Mark mastered'}</span>
                    </button>

                    {(card.authorId === user.uid || isHost) && (
                      <button
                        type="button"
                        onClick={() => void deleteFlashcard(roomId, card.id)}
                        aria-label="Delete flashcard"
                        className="p-1 text-slate-400 hover:text-red-600 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
