import { Bell } from 'lucide-react';

export function Brand({ className = '' }: { className?: string }) {
  return (
    <div className={`brand ${className}`.trim()} aria-label="Relay">
      <span className="brand-mark" aria-hidden="true">
        <Bell size={18} strokeWidth={2.4} />
      </span>
      <span className="brand-word">relay</span>
    </div>
  );
}
