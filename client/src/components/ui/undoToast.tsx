import toast from 'react-hot-toast';

/**
 * "Expense deleted · Undo" — used instead of an "Are you sure?" pop-up for
 * actions the server can reverse (soft deletes, archives).
 */
export function undoToast(message: string, onUndo: () => Promise<unknown>) {
  toast(
    (t) => (
      <span className="flex items-center gap-3 text-sm" data-testid="undo-toast">
        {message}
        <button
          className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
          onClick={async () => {
            toast.dismiss(t.id);
            try {
              await onUndo();
              toast.success('Restored');
            } catch {
              toast.error("Couldn't undo");
            }
          }}
        >
          Undo
        </button>
      </span>
    ),
    { duration: 6000 }
  );
}
