import {
  Children,
  isValidElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'

export type SelectOption = {
  value: string
  label: string
  disabled?: boolean
}

export type CustomSelectChangeEvent = {
  target: { value: string; name?: string }
  currentTarget: { value: string; name?: string }
}

type CustomSelectProps = {
  id?: string
  name?: string
  value?: string | number
  defaultValue?: string | number
  onChange?: (e: CustomSelectChangeEvent) => void
  onValueChange?: (value: string) => void
  options?: SelectOption[]
  children?: ReactNode
  placeholder?: string
  disabled?: boolean
  required?: boolean
  className?: string
  title?: string
  'aria-label'?: string
  'aria-labelledby'?: string
}

function extractOptionsFromChildren(children: ReactNode): SelectOption[] {
  const result: SelectOption[] = []
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return
    if (child.type === 'option') {
      const props = child.props as { value?: string | number; disabled?: boolean; children?: ReactNode }
      const text = Children.toArray(props.children)
        .map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : ''))
        .join('')
      const val = props.value !== undefined ? String(props.value) : text
      result.push({ value: val, label: text || val, disabled: Boolean(props.disabled) })
    } else if (child.type === 'optgroup') {
      const props = child.props as { children?: ReactNode }
      result.push(...extractOptionsFromChildren(props.children))
    } else if (Array.isArray((child.props as { children?: ReactNode })?.children)) {
      result.push(...extractOptionsFromChildren((child.props as { children?: ReactNode }).children))
    }
  })
  return result
}

export default function CustomSelect({
  id,
  name,
  value,
  defaultValue,
  onChange,
  onValueChange,
  options: optionsProp,
  children,
  placeholder = 'Select an option',
  disabled = false,
  required = false,
  className = '',
  title,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
}: CustomSelectProps) {
  const options = useMemo(
    () => (optionsProp ? optionsProp : extractOptionsFromChildren(children)),
    [optionsProp, children],
  )

  const isControlled = value !== undefined
  const [internalVal, setInternalVal] = useState<string>(() => {
    if (defaultValue !== undefined) return String(defaultValue)
    return options[0]?.value ?? ''
  })

  const currentValue = isControlled ? String(value) : internalVal

  useEffect(() => {
    if (!isControlled && defaultValue === undefined && !options.some((o) => o.value === internalVal) && options[0]) {
      setInternalVal(options[0].value)
    }
  }, [isControlled, defaultValue, options, internalVal])

  const selectedOption = useMemo(
    () => options.find((o) => o.value === currentValue),
    [options, currentValue],
  )

  const [open, setOpen] = useState(false)
  const [highlighted, setHighlighted] = useState(0)
  const [panelStyle, setPanelStyle] = useState<{
    top: number
    left: number
    width: number
    maxHeight: number
    openUp: boolean
  }>({ top: 0, left: 0, width: 200, maxHeight: 280, openUp: false })
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null)

  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const updatePosition = useCallback(() => {
    const el = triggerRef.current
    if (!el) return
    const dialogParent = el.closest('dialog')
    setPortalTarget(dialogParent ?? document.body)

    const rect = el.getBoundingClientRect()
    const vpH = window.innerHeight
    const vpW = window.innerWidth
    const spaceBelow = vpH - rect.bottom - 12
    const spaceAbove = rect.top - 12
    const desiredHeight = Math.min(288, Math.max(52, options.length * 42 + 12))
    const openUp = spaceBelow < Math.min(desiredHeight, 180) && spaceAbove > spaceBelow
    const maxHeight = Math.max(120, Math.min(288, openUp ? spaceAbove : spaceBelow))
    const panelWidth = Math.max(rect.width, Math.min(280, vpW - 24))

    let left = rect.left
    if (left + panelWidth > vpW - 12) {
      left = Math.max(12, vpW - panelWidth - 12)
    }

    setPanelStyle({
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      left,
      width: panelWidth,
      maxHeight,
      openUp,
    })
  }, [options.length])

  useLayoutEffect(() => {
    if (!open) return
    updatePosition()
    const idx = options.findIndex((o) => o.value === currentValue && !o.disabled)
    setHighlighted(idx >= 0 ? idx : Math.max(0, options.findIndex((o) => !o.disabled)))
  }, [open, updatePosition, options, currentValue])

  useEffect(() => {
    if (!open) return
    const onResize = () => updatePosition()
    const onScroll = (e: Event) => {
      if (listRef.current && listRef.current.contains(e.target as Node)) return
      updatePosition()
    }
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (triggerRef.current?.contains(target)) return
      if (listRef.current?.contains(target)) return
      setOpen(false)
    }
    window.addEventListener('resize', onResize)
    window.addEventListener('scroll', onScroll, true)
    document.addEventListener('mousedown', onPointerDown)
    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('scroll', onScroll, true)
      document.removeEventListener('mousedown', onPointerDown)
    }
  }, [open, updatePosition])

  useEffect(() => {
    if (!open || !listRef.current) return
    const item = listRef.current.querySelector<HTMLElement>(`[data-opt-idx="${highlighted}"]`)
    item?.scrollIntoView({ block: 'nearest' })
  }, [open, highlighted])

  const commit = (val: string) => {
    if (!isControlled) setInternalVal(val)
    onValueChange?.(val)
    onChange?.({
      target: { value: val, name },
      currentTarget: { value: val, name },
    })
    setOpen(false)
    triggerRef.current?.focus()
  }

  const moveHighlight = (delta: 1 | -1) => {
    if (options.length === 0) return
    let idx = highlighted
    for (let i = 0; i < options.length; i++) {
      idx = (idx + delta + options.length) % options.length
      if (!options[idx].disabled) {
        setHighlighted(idx)
        return
      }
    }
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return
    if (e.key === 'Escape') {
      if (open) {
        e.preventDefault()
        e.stopPropagation()
        setOpen(false)
      }
      return
    }
    if (e.key === 'Tab') {
      if (open) setOpen(false)
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!open) setOpen(true)
      else moveHighlight(1)
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) setOpen(true)
      else moveHighlight(-1)
      return
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (!open) {
        setOpen(true)
      } else {
        const opt = options[highlighted]
        if (opt && !opt.disabled) commit(opt.value)
      }
    }
  }

  const isCompact = /\bmin-h-8\b|\bmin-h-9\b|\bpy-1\b|\btext-xs\b/.test(className)
  const isFullWidth = /\bw-full\b/.test(className)
  const widthOverride = className
    .split(/\s+/)
    .filter((c) => /^(?:sm:|md:|lg:|xl:)?(?:min-w-|max-w-|w-)/.test(c) && c !== 'w-auto' && c !== 'w-full')
    .join(' ')

  return (
    <div className={`relative ${isFullWidth ? 'w-full' : 'inline-block max-w-full'} ${widthOverride}`}>
      {name && <input type="hidden" name={name} value={currentValue} required={required} />}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        title={title}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((v) => !v)}
        onKeyDown={handleKeyDown}
        className={`mm-select-trigger group inline-flex items-center justify-between gap-2.5 rounded-[11px] border bg-white text-left font-medium text-[#1E293B] transition-all duration-150 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400 disabled:opacity-70 ${
          isFullWidth ? 'w-full' : 'w-full min-w-[144px]'
        } ${isCompact ? 'min-h-[38px] px-3 py-1.5 text-xs' : 'min-h-[44px] px-3.5 py-2 text-sm'} ${
          open
            ? 'border-[#2563EB] shadow-[0_1px_3px_rgba(37,99,235,0.12)] ring-2 ring-[#2563EB]/15'
            : 'border-[#E2E8F0] shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-blue-300 hover:bg-[#F8FAFC]'
        }`}
      >
        <span className={`truncate ${selectedOption && selectedOption.value !== '' ? 'text-[#1E293B]' : 'text-[#64748B]'}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          size={isCompact ? 15 : 16}
          className={`shrink-0 transition-transform duration-200 ${
            open ? 'rotate-180 text-[#2563EB]' : 'text-[#64748B] group-hover:text-[#2563EB]'
          }`}
        />
      </button>

      {open &&
        portalTarget &&
        createPortal(
          <div
            ref={listRef}
            role="listbox"
            aria-label={ariaLabel || placeholder}
            style={{
              position: 'fixed',
              top: panelStyle.top,
              left: panelStyle.left,
              width: panelStyle.width,
              maxHeight: panelStyle.maxHeight,
              transform: panelStyle.openUp ? 'translateY(-100%)' : 'none',
            }}
            className="mm-select-panel z-[9999] overflow-y-auto rounded-[12px] border border-[#E2E8F0] bg-white p-1.5 shadow-[0_14px_34px_rgba(15,23,42,0.12),0_3px_8px_rgba(15,23,42,0.05)]"
          >
            {options.length === 0 ? (
              <div className="px-3 py-2.5 text-center text-xs font-medium text-[#64748B]">No options available</div>
            ) : (
              options.map((opt, idx) => {
                const isSelected = opt.value === currentValue
                const isHl = idx === highlighted
                return (
                  <button
                    key={`${opt.value}-${idx}`}
                    type="button"
                    role="option"
                    data-opt-idx={idx}
                    disabled={opt.disabled}
                    aria-selected={isSelected}
                    onMouseEnter={() => !opt.disabled && setHighlighted(idx)}
                    onClick={() => !opt.disabled && commit(opt.value)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left transition-colors duration-100 ${
                      isCompact ? 'text-xs' : 'text-sm'
                    } ${
                      opt.disabled
                        ? 'cursor-not-allowed text-slate-300'
                        : isSelected
                          ? 'bg-[#EFF6FF] font-semibold text-[#2563EB]'
                          : isHl
                            ? 'bg-[#EFF6FF]/70 font-medium text-[#1E293B]'
                            : 'font-normal text-[#1E293B] hover:bg-[#EFF6FF]/70 hover:text-[#1D4ED8]'
                    }`}
                  >
                    <span className="truncate">{opt.label}</span>
                    {isSelected && <Check size={15} className="shrink-0 text-[#2563EB]" />}
                  </button>
                )
              })
            )}
          </div>,
          portalTarget,
        )}
    </div>
  )
}
