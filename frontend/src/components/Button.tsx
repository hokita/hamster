import { forwardRef, type ButtonHTMLAttributes } from 'react'

type TextVariant = 'primary' | 'secondary' | 'danger'
type Size = 'sm' | 'md' | 'lg'

const VARIANTS: Record<TextVariant | 'icon', string> = {
  primary: 'bg-amber-700 text-white hover:bg-amber-800',
  secondary: 'border border-gray-300 bg-white text-gray-700 hover:bg-gray-50',
  danger: 'bg-red-600 text-white hover:bg-red-700',
  icon: 'text-gray-600 hover:bg-gray-100 hover:text-gray-900',
}

const SIZES: Record<Size, string> = {
  sm: 'gap-1.5 px-2 py-1 text-xs',
  md: 'gap-2 px-3 py-1.5 text-sm',
  lg: 'gap-2 px-3 py-2 text-sm',
}

const ICON_SIZE = 'h-10 min-w-10 flex-shrink-0 gap-1 px-1 text-sm'

type NativeProps = ButtonHTMLAttributes<HTMLButtonElement>

interface TextButtonProps extends NativeProps {
  variant?: TextVariant
  size?: Size
}

interface IconButtonProps extends NativeProps {
  variant: 'icon'
  size?: never
  'aria-label': string
}

type ButtonProps = TextButtonProps | IconButtonProps

const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'lg', type = 'button', className = '', ...props },
  ref
) {
  const sizing = variant === 'icon' ? ICON_SIZE : SIZES[size]
  return (
    <button
      ref={ref}
      type={type}
      className={`inline-flex items-center justify-center rounded-md font-medium cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${sizing} ${className}`}
      {...props}
    />
  )
})

export default Button
