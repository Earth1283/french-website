import { useId, useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { EASE_OUT, EASE_IN, DURATION, FADE } from '../../utils/motion';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose?: () => void;
  children: React.ReactNode;
  title?: string;
  label?: string;
  closeable?: boolean;
}

// Mobile: iOS sheet sliding up from the bottom with a grabber.
// Desktop (sm+): centered card with a spring scale-in.
export function Modal({ open, onClose, children, title, label, closeable = true }: ModalProps) {
  const dialog = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    if (!open) return;
    const previous = document.activeElement;
    const root = document.getElementById('root');
    const wasInert = root?.inert;
    const panel = dialog.current;
    if (root) root.inert = true;
    if (panel) {
      panel.inert = false;
      panel.focus();
    }
    return () => {
      if (panel) panel.inert = true;
      if (root) root.inert = wasInert ?? false;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [open]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && closeable && onClose) {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = Array.from(dialog.current?.querySelectorAll<HTMLElement>(
      'a[href], button, input, select, textarea, [tabindex], [contenteditable="true"]',
    ) ?? []).filter(element => element.tabIndex >= 0 && !element.matches(':disabled') && element.getClientRects().length);
    const focusedIndex = focusable.indexOf(document.activeElement as HTMLElement);
    if (focusedIndex < 0 || (event.shiftKey ? focusedIndex === 0 : focusedIndex === focusable.length - 1)) {
      event.preventDefault();
      const next = event.shiftKey ? focusable[focusable.length - 1] : focusable[0];
      (next ?? dialog.current)?.focus();
    }
  }

  const isMobile = typeof window !== 'undefined' && window.innerWidth < 640;
  const hidden = isMobile ? { y: '100%' } : { y: 8, scale: 0.98, opacity: 0 };

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
          {...FADE}
        >
          <motion.div
            className="absolute inset-0 bg-black/40"
            style={{ backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', zIndex: 0 }}
            onClick={closeable ? onClose : undefined}
          />
          <motion.div
            ref={dialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : undefined}
            aria-label={title ? undefined : label}
            tabIndex={-1}
            onKeyDown={handleKeyDown}
            className="relative z-10 w-full sm:max-w-md max-h-[90dvh] overflow-y-auto p-6 sm:p-6 rounded-t-[26px] rounded-b-none sm:rounded-[26px]"
            style={{
              backgroundColor: 'var(--bg-card)',
              boxShadow: 'var(--shadow-3)',
              border: '0.5px solid var(--hairline)',
              paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom))',
            }}
            initial={hidden}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={{ ...hidden, transition: { duration: DURATION.fast, ease: EASE_IN } }}
            transition={{ duration: isMobile ? DURATION.slow : DURATION.base, ease: EASE_OUT }}
          >
            {/* Sheet grabber — mobile only */}
            <div
              className="sm:hidden mx-auto mb-4 rounded-full"
              style={{ width: 36, height: 5, backgroundColor: 'var(--hairline)' }}
            />
            {(title || closeable) && (
              <div className="flex items-center justify-between mb-4">
                {title && <h2 id={titleId} className="text-xl font-bold text-primary">{title}</h2>}
                {closeable && onClose && (
                  <button
                    onClick={onClose}
                    aria-label="Close"
                    className="ml-auto p-1.5 rounded-full ios-press cursor-pointer"
                    style={{ color: 'var(--text-muted)', backgroundColor: 'var(--bg-inset)', border: 'none' }}
                  >
                    <X size={16} strokeWidth={2.5} />
                  </button>
                )}
              </div>
            )}
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
