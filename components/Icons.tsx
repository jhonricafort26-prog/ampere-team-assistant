export function Bolt({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M13.2 2 4 13.2h6.2L8.8 22 20 10.2h-6.4L13.2 2z" />
    </svg>
  );
}

export function Book({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M5 4.5A2.5 2.5 0 0 1 7.5 2H20v16H7.5A2.5 2.5 0 0 0 5 20.5V4.5zm2.5-.5a.5.5 0 0 0-.5.5V18a3.5 3.5 0 0 1 .5-.04V4zm11.5 12V4H9v12h10z" />
    </svg>
  );
}

export function Tag({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M3 12.5 12.5 3H21v8.5L11.5 21 3 12.5zm12.2-4.2a1.4 1.4 0 1 0 0-2.8 1.4 1.4 0 0 0 0 2.8z" />
    </svg>
  );
}
