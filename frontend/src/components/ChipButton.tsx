import type { ButtonHTMLAttributes } from 'react'

interface ChipButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-pressed'> {
  pressed: boolean
}

export default function ChipButton({ pressed, type = 'button', ...props }: ChipButtonProps) {
  return (
    <button
      type={type}
      aria-pressed={pressed}
      className={`rounded-full border px-3 py-1 text-sm cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
        pressed
          ? 'border-gray-900 text-gray-900'
          : 'border-transparent text-gray-500 hover:bg-gray-50 hover:text-gray-700'
      }`}
      {...props}
    />
  )
}
