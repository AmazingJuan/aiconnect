// A question over the length the chat takes, such as a pasted order email: the question box (Composer.tsx) keeps the
// text for the visitor to shorten, says why it was not sent, and sends it once it fits. The page opens no connect
// window for a question it cannot send.

import { expect, test } from '@playwright/test';

const SENTENCE = 'I ordered a book on December 3 and it arrived with a torn cover. ';
const TOO_LONG = 'This is too long to send. Shorten your question or the attached text and try again.';

for (const { module, opener } of [{ module: 'inline', opener: null }, { module: 'popup', opener: '.aic-fab' }]) {
  test(`a question too long to send stays in the ${module}'s box for the visitor to shorten`, async ({ page }) => {
    await page.goto(`/?module=${module}`);
    if (opener) {
      await page.locator(opener).click();
    }
    const field = page.locator('.aic-field-input');
    const long = SENTENCE.repeat(40);
    await field.fill(long);
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(field).toHaveValue(long);
    await expect(page.locator('.aic-composer-note')).toHaveText(TOO_LONG);
    await expect(page.locator('.aic-question')).toHaveCount(0);

    await field.fill(SENTENCE);
    await expect(page.locator('.aic-composer-note')).toHaveCount(0);
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.locator('.aic-question')).toContainText('it arrived with a torn cover.');
    await expect(field).toHaveValue('');
  });
}
