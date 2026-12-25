import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { cleanAmountText } from '@/lib/money';
import { Input } from './input';

function Amount({ start = '' }: { start?: string }) {
  const [value, setValue] = useState(start);
  return (
    <>
      <Input money aria-label="Amount" value={value} onChange={(e) => setValue(e.target.value)} />
      <output>{value}</output>
    </>
  );
}

describe('amount fields', () => {
  it.each([
    ['ddassda', ''],
    ['12a5', '125'],
    ['₹1,250.50', '1250.50'],
    ['Rs. 500', '500'],
    ['1250/-', '1250'],
    ['.5', '0.5'],
    ['1.2.3', '1.23'],
    ['10.999', '10.99'],
  ])('%s is kept as "%s"', (typed, kept) => expect(cleanAmountText(typed)).toBe(kept));

  it('ignores letters while typing and pasting, and keeps the cursor where it was', async () => {
    const user = userEvent.setup();
    render(<Amount start="1250" />);
    const field = screen.getByLabelText<HTMLInputElement>('Amount');
    expect(field).toHaveAttribute('inputmode', 'decimal');
    await user.type(field, 'abc', { initialSelectionStart: 2, initialSelectionEnd: 2 });
    expect(field).toHaveValue('1250');
    await user.type(field, 'x9', { initialSelectionStart: 2, initialSelectionEnd: 2 });
    expect(field).toHaveValue('12950');
    expect(field.selectionStart).toBe(3);
    await user.clear(field);
    await user.paste('₹ 2,000.75');
    expect(field).toHaveValue('2000.75');
    expect(screen.getByRole('status')).toHaveTextContent('2000.75');
  });
});
