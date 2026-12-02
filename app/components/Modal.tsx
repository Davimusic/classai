"use client";

import { createContext, useContext, useState, useCallback, useEffect, ReactNode } from "react";

type ModalVariant = "default" | "danger" | "warning";

type AlertOptions = {
  title: string;
  message: string;
  confirmText?: string;
  variant?: ModalVariant;
};

type ConfirmOptions = AlertOptions & {
  cancelText?: string;
};

// CORRECCIÓN: PromptOptions es independiente, 'message' es opcional
type PromptOptions = {
  title: string;
  message?: string;
  label?: string;
  defaultValue?: string;
  placeholder?: string;
  confirmText?: string;
  cancelText?: string;
  variant?: ModalVariant;
};

type ModalState =
  | { type: "alert"; options: AlertOptions; resolve: (value: boolean) => void }
  | { type: "confirm"; options: ConfirmOptions; resolve: (value: boolean) => void }
  | { type: "prompt"; options: PromptOptions; resolve: (value: string | null) => void }
  | null;

type ModalContextType = {
  alert: (options: AlertOptions) => Promise<boolean>;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  prompt: (options: PromptOptions) => Promise<string | null>;
};

const ModalContext = createContext<ModalContextType | null>(null);

export function ModalProvider({ children }: { children: ReactNode }) {
  const [modal, setModal] = useState<ModalState>(null);

  const alert = useCallback((options: AlertOptions): Promise<boolean> => {
    return new Promise<boolean>((resolve) => setModal({ type: "alert", options, resolve }));
  }, []);

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise<boolean>((resolve) => setModal({ type: "confirm", options, resolve }));
  }, []);

  const prompt = useCallback((options: PromptOptions): Promise<string | null> => {
    return new Promise<string | null>((resolve) => setModal({ type: "prompt", options, resolve }));
  }, []);

  // CORRECCIÓN: Type assertions para evitar errores de TS en el resolve
  const handleClose = useCallback((value: boolean | string | null) => {
    if (!modal) return;
    
    if (modal.type === "prompt") {
      const resolve = modal.resolve as (v: string | null) => void;
      if (value === true) {
        const input = document.getElementById("modal-prompt-input") as HTMLInputElement;
        resolve(input?.value.trim() || modal.options.defaultValue || null);
      } else {
        resolve(value as string | null);
      }
    } else {
      const resolve = modal.resolve as (v: boolean) => void;
      resolve(Boolean(value));
    }
    setModal(null);
  }, [modal]);

  return (
    <ModalContext.Provider value={{ alert, confirm, prompt }}>
      {children}
      {modal && <ModalRenderer modal={modal} onClose={handleClose} />}
    </ModalContext.Provider>
  );
}

export function useModal() {
  const context = useContext(ModalContext);
  if (!context) throw new Error("useModal debe usarse dentro de ModalProvider");
  return context;
}

function ModalRenderer({ modal, onClose }: { modal: NonNullable<ModalState>; onClose: (value: boolean | string | null) => void }) {
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (modal.type === "alert") onClose(true);
        else if (modal.type === "confirm") onClose(false);
        else if (modal.type === "prompt") onClose(null);
      }
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [modal, onClose]);

  const variantStyles: Record<ModalVariant, { button: string }> = {
    default: { button: "bg-violet-600 hover:bg-violet-700 text-white" },
    danger: { button: "bg-red-600 hover:bg-red-700 text-white" },
    warning: { button: "bg-amber-600 hover:bg-amber-700 text-white" },
  };

  const style = variantStyles[modal.options.variant || "default"];

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-zinc-900" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <h3 id="modal-title" className="text-lg font-semibold text-zinc-900 dark:text-zinc-100 mb-2">{modal.options.title}</h3>
        {modal.options.message && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mb-4 whitespace-pre-wrap">{modal.options.message}</p>
        )}
        {modal.type === "prompt" && (
          <div className="mb-4">
            {modal.options.label && <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">{modal.options.label}</label>}
            <input
              type="text"
              autoFocus
              defaultValue={modal.options.defaultValue || ""}
              placeholder={modal.options.placeholder || ""}
              id="modal-prompt-input"
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              onKeyDown={(e) => { if (e.key === "Enter") onClose((e.target as HTMLInputElement).value.trim() || null); }}
            />
          </div>
        )}
        <div className="flex gap-2 justify-end mt-6">
          {modal.type !== "alert" && (
            <button onClick={() => onClose(modal.type === "prompt" ? null : false)} className="flex-1 rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700">
              {modal.options.cancelText || "Cancelar"}
            </button>
          )}
          <button
            onClick={() => {
              if (modal.type === "prompt") {
                const input = document.getElementById("modal-prompt-input") as HTMLInputElement;
                onClose(input?.value.trim() || modal.options.defaultValue || null);
              } else {
                onClose(true);
              }
            }}
            autoFocus={modal.type !== "prompt"}
            className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-semibold transition ${style.button}`}
          >
            {modal.options.confirmText || (modal.type === "alert" ? "Entendido" : "Confirmar")}
          </button>
        </div>
      </div>
    </div>
  );
}