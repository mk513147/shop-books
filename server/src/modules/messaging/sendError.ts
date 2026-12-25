/** A message (e-mail or WhatsApp) that could not be sent. The text is shown to the owner: no secrets. */
export class SendError extends Error {
  constructor(
    message: string,
    /** true for temporary problems where nothing was sent (rate limit, no connection); false otherwise. */
    public readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'SendError';
  }
}
