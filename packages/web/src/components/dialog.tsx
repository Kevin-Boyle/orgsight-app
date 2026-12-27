import * as Dialog from '@radix-ui/react-dialog';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { ApiError } from '../lib.ts';
import { useSave, wordsFor } from './save.tsx';

export function Modal({ title, intro, onClose, wide, children }: { title: string; intro?: ReactNode; onClose: () => void; wide?: boolean; children: ReactNode }) {
  return (
    <Dialog.Root open onOpenChange={(o) => { if (!o) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[rgb(16_20_27/0.45)]" />
        <Dialog.Content {...(intro ? {} : { 'aria-describedby': undefined })} className={`fixed top-[6vh] left-1/2 z-40 flex max-h-[88vh] w-[calc(100vw-24px)] -translate-x-1/2 flex-col gap-3.5 overflow-y-auto rounded-[12px] border border-line-strong bg-surface p-5 text-body ${wide ? 'max-w-[860px]' : 'max-w-[520px]'}`}>
          <div className="flex items-start gap-3">
            <Dialog.Title className="flex-1 text-[19px] leading-[1.3]">{title}</Dialog.Title>
            <Dialog.Close aria-label="Close" className="-mt-1.5 -mr-1.5 flex size-9 items-center justify-center rounded-[8px] text-muted hover:bg-field"><svg aria-hidden width="14" height="14" viewBox="0 0 14 14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M2.5 2.5l9 9M11.5 2.5l-9 9" /></svg></Dialog.Close>
          </div>
          {intro && <Dialog.Description className="-mt-2 text-ink-2">{intro}</Dialog.Description>}
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const box = 'w-full rounded-[8px] border border-line-strong bg-surface px-3 text-body hover:border-connector focus:border-accent';
const Wrap = ({ id, label, hint, children, className = '' }: { id: string; label: string; hint?: string | undefined; children: ReactNode; className?: string | undefined }) => (
  <div className={`flex min-w-0 flex-col gap-1 ${className}`}><label htmlFor={id} className="text-control font-semibold">{label}</label>{children}{hint && <span id={`${id}-hint`} className="text-caption text-muted">{hint}</span>}</div>
);
interface FieldProps { name: string; label: string; hint?: string; className?: string }
export function Text({ name, label, hint, className, list, ...rest }: FieldProps & { value?: string | null; list?: string[]; required?: boolean; autoFocus?: boolean; placeholder?: string; type?: string }) {
  const id = useId(), { value, ...more } = rest;
  return <Wrap id={id} label={label} hint={hint} className={className}><input id={id} name={name} defaultValue={value ?? ''} autoComplete="off" className={`${box} min-h-10`} {...(hint ? { 'aria-describedby': `${id}-hint` } : {})} {...(list ? { list: `${id}-list` } : {})} {...more} />{list && <datalist id={`${id}-list`}>{list.map((x) => <option key={x} value={x} />)}</datalist>}</Wrap>;
}
export function Area({ name, label, hint, className, value, rows = 3, autoFocus }: FieldProps & { value?: string | null; rows?: number; autoFocus?: boolean }) {
  const id = useId();
  return <Wrap id={id} label={label} hint={hint} className={className}><textarea id={id} name={name} rows={rows} defaultValue={value ?? ''} autoFocus={autoFocus} className={`${box} py-2`} /></Wrap>;
}
export function Pick({ name, label, hint, className, value, options, onChange }: FieldProps & { value?: string | null; options: readonly (readonly [string, string])[]; onChange?: (v: string) => void }) {
  const id = useId();
  return <Wrap id={id} label={label} hint={hint} className={className}><select id={id} name={name} defaultValue={value ?? ''} onChange={(e) => onChange?.(e.target.value)} className={`${box} min-h-10`}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Wrap>;
}
export { box as inputBox };
export const Pair = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-3">{children}</div>;
export const Problem = ({ children }: { children: ReactNode }) => <p role="alert" className="rounded-[8px] bg-risk-chip px-3 py-2 text-risk-text">{children}</p>;

/** A form that sends one change. A refusal stays on the form with what the user typed. */
export function SaveForm({ children, submit, action, onDone, danger, extra }: {
  children?: ReactNode; submit: string; danger?: boolean; extra?: ReactNode;
  action: (v: Record<string, string>, again: boolean) => Parameters<ReturnType<typeof useSave>['save']>;
  onDone: (r: Awaited<ReturnType<ReturnType<typeof useSave>['save']>>) => void;
}) {
  const { save, busy } = useSave();
  const [problem, setProblem] = useState<{ text: string; canRepeat: boolean } | null>(null);
  const run = async (form: HTMLFormElement, again: boolean) => {
    const values = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v)]));
    try { onDone(await save(...action(values, again))); } catch (e) { setProblem({ text: wordsFor(e), canRepeat: e instanceof ApiError && ['same_name', 'deleted_before'].includes(e.code ?? '') }); }
  };
  return (
    <form className="flex flex-col gap-3.5" onSubmit={(e: FormEvent<HTMLFormElement>) => { e.preventDefault(); e.stopPropagation(); void run(e.currentTarget, false); }}>
      {children}
      {problem && <Problem>{problem.text}</Problem>}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button type="submit" disabled={busy} className={`btn min-h-11 px-5 ${danger ? 'btn-danger' : 'btn-primary'}`}>{busy ? 'Saving…' : submit}</button>
        {problem?.canRepeat && <button type="button" disabled={busy} className="btn min-h-11" onClick={(e) => void run(e.currentTarget.form!, true)}>Add anyway</button>}
        {extra}
      </div>
    </form>
  );
}
