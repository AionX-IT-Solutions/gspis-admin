import type { CSSProperties, InputHTMLAttributes, ReactNode } from 'react'

/** An editable "fill-in-the-blank" field on the paper-form replica — transparent background,
 *  bottom border only, matching the printed export's own underline convention
 *  (troopRegistrationExport.ts's drawFillLine/addTable underlineColumns). */
export function PaperInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={className ? `paper-underline-input ${className}` : 'paper-underline-input'}
    />
  )
}

/** A read-only "fill-in-the-blank" field for data that isn't editable from this form (the
 *  linked Troop's own address/tel/etc. — see RegistrationTroopInfoGrid) — same underline look
 *  as PaperInput, but plain text instead of a focusable control. */
export function PaperValue({ children, style }: { children?: ReactNode; style?: CSSProperties }) {
  return (
    <span className="paper-value-line" style={style}>
      {children || ' '}
    </span>
  )
}

interface PaperOptionProps {
  type: 'checkbox' | 'radio'
  name?: string
  label: string
  checked: boolean
  onChange?: () => void
  disabled?: boolean
}

/** One square checkbox/radio + label, styled to match the paper form's own checkbox glyphs
 *  (vector-drawn on the PDF export via drawCheckbox/drawCheckmark — no font, PDF or web,
 *  ships a checkbox character, so both are hand-drawn: CSS here, jsPDF there). Real, keyboard-
 *  operable native inputs, not styled divs. */
export function PaperOption({ type, name, label, checked, onChange, disabled }: PaperOptionProps) {
  return (
    <label className="paper-checkbox-option">
      <input
        type={type}
        name={name}
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        className={type === 'checkbox' ? 'paper-checkbox' : 'paper-radio'}
      />
      {label}
    </label>
  )
}
