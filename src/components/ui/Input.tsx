import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

interface FieldText {
  label?: string;
  error?: string;
  hint?: string;
}

function Field({ id, label, error, hint, children }: FieldText & { id: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      {label && <label htmlFor={id} className="block text-sm font-semibold">{label}</label>}
      {children}
      {error && <p id={id + '-error'} className="text-xs font-medium text-error-700">{error}</p>}
      {hint && <p id={id + '-hint'} className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

function descriptionIds(id: string, error?: string, hint?: string, describedBy?: string) {
  return [describedBy, error && id + '-error', hint && id + '-hint'].filter(Boolean).join(' ') || undefined;
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & FieldText>(
  ({ label, error, hint, className, id, ...props }, ref) => {
    const generatedId = useId();
    const fieldId = id ?? generatedId;
    return (
      <Field id={fieldId} label={label} error={error} hint={hint}>
        <input
          {...props}
          ref={ref}
          id={fieldId}
          aria-invalid={error ? true : props['aria-invalid']}
          aria-describedby={descriptionIds(fieldId, error, hint, props['aria-describedby'])}
          className={cn('field-control h-10 px-3', className)}
        />
      </Field>
    );
  },
);
Input.displayName = 'Input';

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & FieldText>(
  ({ label, error, hint, className, id, children, ...props }, ref) => {
    const generatedId = useId();
    const fieldId = id ?? generatedId;
    return (
      <Field id={fieldId} label={label} error={error} hint={hint}>
        <select
          {...props}
          ref={ref}
          id={fieldId}
          aria-invalid={error ? true : props['aria-invalid']}
          aria-describedby={descriptionIds(fieldId, error, hint, props['aria-describedby'])}
          className={cn('field-control h-10 px-2.5', className)}
        >
          {children}
        </select>
      </Field>
    );
  },
);
Select.displayName = 'Select';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & FieldText>(
  ({ label, error, hint, className, id, ...props }, ref) => {
    const generatedId = useId();
    const fieldId = id ?? generatedId;
    return (
      <Field id={fieldId} label={label} error={error} hint={hint}>
        <textarea
          {...props}
          ref={ref}
          id={fieldId}
          aria-invalid={error ? true : props['aria-invalid']}
          aria-describedby={descriptionIds(fieldId, error, hint, props['aria-describedby'])}
          className={cn('field-control min-h-20 resize-y px-3 py-2', className)}
        />
      </Field>
    );
  },
);
Textarea.displayName = 'Textarea';
