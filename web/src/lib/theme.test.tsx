import { readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { ThemeSwitch } from '@/components/ui/theme-switch';
import { setupUser } from '@/test/user-event';
import { currentTheme, setTheme, THEME_COLOR, THEME_KEY } from './theme';

const reset = () => {
  setTheme('light');
  localStorage.removeItem(THEME_KEY);
};
beforeEach(reset);
afterEach(reset);

test('light is the default; the switch turns dark mode on and off and remembers it', async () => {
  const user = setupUser();
  render(<ThemeSwitch />);
  const control = screen.getByRole('switch', { name: 'Dark mode' });
  expect(control).toHaveAttribute('aria-checked', 'false');

  await user.click(control);
  expect(control).toHaveAttribute('aria-checked', 'true');
  expect(document.documentElement).toHaveClass('dark');
  expect(localStorage.getItem(THEME_KEY)).toBe('dark');

  await user.click(control);
  expect(control).toHaveAttribute('aria-checked', 'false');
  expect(document.documentElement).not.toHaveClass('dark');
  expect(localStorage.getItem(THEME_KEY)).toBe('light');
});

test('every switch on screen, and other tabs, follow a change', async () => {
  const user = setupUser();
  render(
    <>
      <ThemeSwitch />
      <ThemeSwitch />
    </>,
  );
  const [first, second] = screen.getAllByRole('switch');
  await user.click(first!);
  expect(second).toHaveAttribute('aria-checked', 'true');

  window.dispatchEvent(new StorageEvent('storage', { key: THEME_KEY, newValue: 'light' }));
  expect(currentTheme()).toBe('light');
});

test('the script in index.html uses the same key and colours', () => {
  const html = readFileSync('index.html', 'utf8');
  expect(html).toContain(`localStorage.getItem('${THEME_KEY}') === 'dark'`);
  expect(html).toContain(`content="${THEME_COLOR.light}"`);
  expect(html).toContain(`setAttribute('content', '${THEME_COLOR.dark}')`);
});
