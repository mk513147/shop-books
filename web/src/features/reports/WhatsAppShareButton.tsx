import { useMutation } from '@tanstack/react-query';
import { ExternalLink, MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { errorMessage } from '@/components/states';
import { Button, buttonVariants } from '@/components/ui/button';
import { Dialog, DialogActions } from '@/components/ui/dialog';
import { apiRequest } from '@/lib/api-client';
import type { MonthlySummary } from './reports-api';
import { monthlyReportText, whatsappShareUrl } from './whatsapp-share';

/**
 * "Share on WhatsApp" for one month: loads fresh figures, shows the message, then opens WhatsApp with
 * it. Opening is a plain link in the dialog, because browsers block windows opened after a request.
 */
export function WhatsAppShareButton({ year, month, className }: { year: number; month: number; className?: string }) {
  const [text, setText] = useState<string | null>(null);
  const load = useMutation({
    mutationFn: () => apiRequest<{ summary: MonthlySummary }>(`/reports/monthly?year=${year}&month=${month}`).then((r) => monthlyReportText(r.summary)),
    onSuccess: setText,
  });
  const close = () => setText(null);
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button size="sm" variant="outline" className={className} loading={load.isPending} onClick={() => load.mutate()}>
        {!load.isPending && <MessageCircle aria-hidden="true" />} {load.isPending ? 'Preparing…' : 'Share on WhatsApp'}
      </Button>
      {load.isError && (
        <span role="alert" className="max-w-64 text-xs font-medium text-destructive">
          {errorMessage(load.error)}
        </span>
      )}
      <Dialog
        open={text !== null}
        title="Share on WhatsApp"
        onClose={close}
        size="md"
        footer={
          <DialogActions>
            <Button variant="outline" onClick={close}>
              Cancel
            </Button>
            <a href={whatsappShareUrl(text ?? '')} target="_blank" rel="noreferrer" className={buttonVariants({})} onClick={close}>
              <ExternalLink aria-hidden="true" /> Open WhatsApp
            </a>
          </DialogActions>
        }
      >
        <p className="text-sm">WhatsApp opens with this message ready. Choose the person or group, then press send.</p>
        <pre className="mt-3 max-h-[45dvh] overflow-y-auto rounded-lg border bg-surface-muted p-3 font-sans text-sm break-words whitespace-pre-wrap" data-testid="whatsapp-message">
          {text?.split('\n').map((line, i) => {
            // Shown as WhatsApp will show it: *bold* and _italic_ lines without their markers.
            const [, marker, inner] = /^([*_])(.*)\1$/.exec(line) ?? [];
            const Tag = marker === '*' ? 'strong' : marker === '_' ? 'em' : 'span';
            return (
              <Tag key={i}>
                {inner ?? line}
                {'\n'}
              </Tag>
            );
          })}
        </pre>
      </Dialog>
    </span>
  );
}
