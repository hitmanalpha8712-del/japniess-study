import { useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { Plus, CheckSquare, Square, Trash2, ListTodo } from 'lucide-react';
import type { StudyTask } from '../types/study';
import { createStudyTask, deleteStudyTask, toggleStudyTask } from '../lib/firestoreActions';

interface TasksPanelProps {
  roomId: string;
  user: User;
  tasks: StudyTask[];
  isHost: boolean;
}

export function TasksPanel({ roomId, user, tasks, isHost }: TasksPanelProps) {
  const [title, setTitle] = useState('');
  const [adding, setAdding] = useState(false);

  const completedCount = tasks.filter((t) => t.completed).length;
  const progressPct = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

  const sortedTasks = [...tasks].sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    return (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0);
  });

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setAdding(true);
    try {
      await createStudyTask(user, roomId, title);
      setTitle('');
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="p-5 flex flex-col gap-5 h-full overflow-y-auto">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Shared Study Checklist
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {completedCount} of {tasks.length} goals completed ({progressPct}%)
          </p>
        </div>
      </div>

      <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
        <div
          className="h-full bg-emerald-600 transition-all duration-200"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <form onSubmit={(e) => void handleAdd(e)} className="flex gap-2">
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={200}
          placeholder="Add a study task (e.g., Solve Chapter 4 problems 1–10)..."
          aria-label="New study task"
          className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
        />
        <button
          type="submit"
          disabled={adding || !title.trim()}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white transition-colors whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Task
        </button>
      </form>

      {sortedTasks.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center py-10 text-center">
          <ListTodo className="w-8 h-8 text-slate-300 dark:text-slate-700 mb-2" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No study goals added yet
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Track chapters, problem sets, or revision topics together.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900">
          {sortedTasks.map((task) => (
            <li
              key={task.id}
              className="px-4 py-3 flex items-center justify-between gap-3"
            >
              <button
                type="button"
                onClick={() => void toggleStudyTask(user, roomId, task.id, !task.completed)}
                className="flex items-start gap-3 text-left flex-1 min-w-0"
              >
                {task.completed ? (
                  <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p
                    className={`text-sm ${
                      task.completed
                        ? 'line-through text-slate-400 dark:text-slate-500'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {task.title}
                  </p>
                  {task.completed && task.completedBy && (
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                      Completed by {task.completedBy}
                    </p>
                  )}
                </div>
              </button>

              {(task.authorId === user.uid || isHost) && (
                <button
                  type="button"
                  onClick={() => void deleteStudyTask(roomId, task.id)}
                  aria-label="Delete task"
                  className="p-1.5 text-slate-400 hover:text-red-600 transition-colors shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
