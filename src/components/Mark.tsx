import React from 'react';

// Logomerke: et kort med NFC-buer, tegnet med samme strek som ikonene.
export default function Mark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="2.5" y="5.5" width="13" height="13" rx="2" />
      <path d="M18.5 9.5a4 4 0 0 1 0 5" />
      <path d="M20.5 7.5a7 7 0 0 1 0 9" />
    </svg>
  );
}
