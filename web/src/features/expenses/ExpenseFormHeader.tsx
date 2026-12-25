import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { HeaderWaves, ReceiptIcon } from './ExpenseFormArt';

/** The expense form's screen: soft waves, back link, illustrated heading, then the content. */
export function ExpenseFormFrame({
  title,
  description,
  back,
  children,
}: {
  title: string;
  description: string;
  back: { to: string; label: string };
  children: ReactNode;
}) {
  return (
    <div className="xf-page">
      <div className="xf">
        <HeaderWaves />
        <div className="xf-head">
          <Link to={back.to} className="xf-back">
            <ChevronLeft aria-hidden="true" />
            {back.label}
          </Link>
          <div className="xf-head-row">
            <span className="xf-tile" style={{ '--s': 77 } as React.CSSProperties}>
              <ReceiptIcon />
            </span>
            <div className="min-w-0">
              <h1>{title}</h1>
              <p>{description}</p>
            </div>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
