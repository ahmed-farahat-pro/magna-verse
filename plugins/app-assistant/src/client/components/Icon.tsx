interface IconProps {
  name: string
  className?: string
}

export function Icon({ name, className = '' }: IconProps) {
  return <svg className={`as-ico ${className}`} aria-hidden="true"><use href={`#${name}`} /></svg>
}