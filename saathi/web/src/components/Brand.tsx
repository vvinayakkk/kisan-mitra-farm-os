export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 21c-.3 0-.6-.1-.8-.3C6.7 17 3 13.8 3 9.6 3 6.5 5.4 4 8.4 4c1.5 0 2.8.6 3.6 1.7C12.8 4.6 14.1 4 15.6 4 18.6 4 21 6.5 21 9.6c0 4.2-3.7 7.4-8.2 11.1-.2.2-.5.3-.8.3Z"
        fill="#52734D"
      />
      <path d="M12 8.5c1.8 1.2 2.6 3 2.4 5.6-2.6.1-4.3-.8-5-2.8 1-.2 1.9-.3 2.6-.1-.2-.9-.2-1.8 0-2.7Z" fill="#E9EFDF" />
    </svg>
  )
}

export function Wordmark() {
  return <span className="brand-wordmark">Kisan Mitra</span>
}
