/** Drawings of the expense form. Decoration only: hidden from screen readers, coloured by theme tokens. */
const hidden = { 'aria-hidden': true, focusable: false } as const;

/** Soft waves behind the page heading, top right (622 x 180). */
export function HeaderWaves() {
  return (
    <svg {...hidden} className="xf-backdrop" viewBox="0 0 622 180">
      <defs>
        <linearGradient id="xf-w1" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.25" stopColor="var(--xf-wave-a)" stopOpacity="0.6" />
          <stop offset="0.55" stopColor="var(--xf-wave-a)" stopOpacity="0.75" />
          <stop offset="1" stopColor="var(--xf-page)" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="xf-w2" x1="0.2" y1="0.9" x2="0.7" y2="0">
          <stop offset="0" stopColor="var(--xf-wave-a)" stopOpacity="0" />
          <stop offset="0.45" stopColor="var(--xf-wave-a)" stopOpacity="0.55" />
          <stop offset="1" stopColor="var(--xf-wave-a)" stopOpacity="0.85" />
        </linearGradient>
      </defs>
      <path d="M0 140C115 130 190 49 290 49C390 49 430 126 535 126C580 126 605 108 622 91V180H0Z" fill="url(#xf-w1)" />
      <path d="M230 105C400 130 440 60 515 0H622V91C605 108 580 126 535 126C480 126 440 104 403 88C360 108 300 116 230 105Z" fill="url(#xf-w2)" />
    </svg>
  );
}

/** Receipt with a torn edge, for the heading tile. */
export function ReceiptIcon() {
  return (
    <svg {...hidden} viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M28.5 4.5V34l-3.6 2-3.4-3.4-3.6 3.4-3.5-3.4-3.4 3.4-3.5-1.5a2 2 0 0 1-1.2-1.8V7.5a3 3 0 0 1 3-3h25.2a3 3 0 0 1 3 3v27.5h-8" transform="translate(-1.5 0)" />
      <path d="M11.5 14h10M11.5 20.5h12M11.5 27h6.5" />
    </svg>
  );
}

/** Wave and tilted receipt behind "Total expense amount". */
export function AmountArt() {
  return (
    <>
      <svg {...hidden} className="xf-amount-wave" viewBox="0 0 514 217">
        <defs>
          <linearGradient id="xf-a1" x1="1" y1="0" x2="0.45" y2="1">
            <stop offset="0" stopColor="var(--xf-wave-b)" />
            <stop offset="0.75" stopColor="var(--xf-wave-a)" stopOpacity="0.6" />
            <stop offset="1" stopColor="var(--xf-wave-a)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d="M200 38C250 55 325 60 365 30C385 14 395 6 410 0H514V217H120Z" fill="url(#xf-a1)" />
      </svg>
      <svg {...hidden} className="xf-amount-art" viewBox="0 0 78 80">
        <path d="M60 10c7-1 13 4 13 17l-9-1z" fill="var(--xf-art-3)" />
        <path
          d="M17 4.5 63 11.5Q67 12.5 66 16L55 69q-1 5-5 3.5l-4-2-6 2.5-5-4-6 2-5-4-6 2-5-3.5q-3 1-6-1.5T4.5 58L12 8q1-4 5-3.5Z"
          fill="var(--xf-paper)"
          stroke="var(--xf-art-3)"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <g transform="rotate(9 36 36)" strokeLinecap="round">
          <path d="M22 18h10M22 22.5h10M24 18c8 0 8 9 0 9h-2l8 8" fill="none" stroke="var(--xf-icon)" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M37 19h16M37 26h13M21 42h31M21 50.5h17" stroke="var(--xf-art-3)" strokeWidth="3" />
        </g>
      </svg>
    </>
  );
}

/** Shopping bag, parcels and a plant on a soft hill (380 x 125). */
export function ShopArt() {
  return (
    <svg {...hidden} className="xf-mid-art" viewBox="0 0 380 125">
      <defs>
        <linearGradient id="xf-s1" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--xf-wave-a)" stopOpacity="0.25" />
          <stop offset="1" stopColor="var(--xf-wave-a)" />
        </linearGradient>
        <linearGradient id="xf-s2" x1="0" y1="0" x2="1" y2="0.6">
          <stop offset="0" stopColor="var(--xf-art-3)" />
          <stop offset="1" stopColor="var(--xf-art-2)" />
        </linearGradient>
        <linearGradient id="xf-s3" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--xf-art-1)" />
          <stop offset="1" stopColor="var(--xf-wave-a)" />
        </linearGradient>
      </defs>
      <path d="M0 125C40 95 82 74 130 76C185 78 205 102 262 104C312 106 350 96 380 84V125Z" fill="url(#xf-s1)" />
      <path d="M185 61h48v26h-48zM169 87h64v25h-64z" fill="url(#xf-s2)" />
      <path d="M212 61h20v26h-20zM207 87h26v25h-26z" fill="var(--xf-art-3)" />
      <path d="M169 87h64M202 62v8h-4M189 89v6M185 97.5h6" fill="none" stroke="var(--xf-art-4)" strokeWidth="1.4" opacity="0.7" />
      <path d="M255 40V28a17 17 0 0 1 31 0v12" fill="none" stroke="var(--xf-art-4)" strokeWidth="2.6" opacity="0.8" />
      <path d="M294 39h7q2 0 2.5 2l8 71h-20z" fill="var(--xf-art-3)" />
      <path d="M294 112l8-9 9.5 9zM301 39l1 64" fill="var(--xf-art-4)" stroke="var(--xf-art-4)" strokeWidth="0.8" opacity="0.75" />
      <path d="M233 39h61l-2 73h-68q-2 0-1.5-2.5L230 42q.5-3 3-3Z" fill="url(#xf-s3)" />
      <path d="M246 48V31c0-22 31-22 31 0v17" fill="none" stroke="var(--xf-art-4)" strokeWidth="2.8" />
      <circle cx="246" cy="49" r="2.4" fill="var(--xf-art-4)" />
      <circle cx="277" cy="49" r="2.4" fill="var(--xf-art-4)" />
      <path d="M322 92c4-18 10-30 20-44" fill="none" stroke="var(--xf-art-4)" strokeWidth="1.8" />
      <g fill="var(--xf-art-3)">
        <path d="M341 46c-3-14 6-26 18-26 4 12-4 25-18 26Z" />
        <path d="M333 61c-14-5-16-19-8-28 9 5 12 17 8 28Z" />
        <path d="M334 62c7-10 18-10 25-6-3 10-15 12-25 6Z" />
        <path d="M327 79c4-10 13-12 21-9-2 10-11 13-21 9Z" />
        <path d="M322 82c-11-5-15-16-12-26 9 4 14 15 12 26Z" opacity="0.6" />
      </g>
      <path d="M309 91h31v21h-29z" fill="var(--xf-art-3)" />
      <path d="M145 112.5h219" stroke="var(--xf-art-4)" strokeWidth="1.4" strokeLinecap="round" opacity="0.8" />
    </svg>
  );
}

/** Rising bars, for the summary tile. */
export function BarsIcon() {
  return (
    <svg {...hidden} viewBox="0 0 40 40">
      <path d="M4 36.5h32" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M4.5 27q0-2.5 2.5-2.5h3q2.5 0 2.5 2.5v9.5h-8zM16.5 17.5q0-2.5 2.5-2.5h3q2.5 0 2.5 2.5v19h-8zM28.5 6.5Q28.5 4 31 4h2.5Q36 4 36 6.5v30h-7.5z" fill="currentColor" opacity="0.88" />
    </svg>
  );
}
