import type { InputHTMLAttributes, SelectHTMLAttributes, ReactNode } from 'react';
import './Input.css';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  leftIcon?: ReactNode;
  mono?: boolean;
}

export function Input({
  label,
  leftIcon,
  mono = false,
  className = '',
  id,
  ...props
}: InputProps) {
  return (
    <div className={`af-field ${className}`.trim()}>
      {label && (
        <label className="af-field__label" htmlFor={id}>
          {label}
        </label>
      )}
      <div className="af-input-wrap">
        {leftIcon && <span className="af-input__icon">{leftIcon}</span>}
        <input
          id={id}
          className={`af-input ${leftIcon ? 'af-input--with-icon' : ''} ${
            mono ? 'mono' : ''
          }`.trim()}
          {...props}
        />
      </div>
    </div>
  );
}

interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options: SelectOption[];
  mono?: boolean;
}

export function Select({
  label,
  options,
  mono = false,
  className = '',
  id,
  ...props
}: SelectProps) {
  return (
    <div className={`af-field ${className}`.trim()}>
      {label && (
        <label className="af-field__label" htmlFor={id}>
          {label}
        </label>
      )}
      <select
        id={id}
        className={`af-select ${mono ? 'mono' : ''}`.trim()}
        {...props}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
