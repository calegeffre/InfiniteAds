const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const { test } = require('node:test');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const { chromium } = require('playwright');

test('memory cards reveal before evaluation and stay visible on a mismatch', async (t) => {
    const executablePath = process.env.CHROMIUM_PATH ||
        ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync);
    const browser = await chromium.launch({ executablePath, headless: true });
    t.after(() => browser.close());

    for (const pairs of [6, 10]) {
        await t.test(`${pairs} pairs`, async () => {
            const page = await browser.newPage();
            try {
                await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
                await page.clock.install();
                await page.evaluate((pairs) => {
                    Math.random = () => pairs === 10 ? 0.1 : 0.5;
                    document.querySelectorAll('.popup-ad').forEach(el => el.remove());
                    document.body.appendChild(createMemoryMatchPopup(ERAS.earlyWeb, { text: 'Test' }));
                }, pairs);

                const cards = page.locator('.memory-card');
                const faces = await cards.locator('.memory-card-front').allTextContents();
                assert.equal(faces.length, pairs * 2);
                const first = 0;
                const second = faces.findIndex(face => face !== faces[first]);
                const third = faces.findIndex((_, i) => i !== first && i !== second);
                const click = i => cards.nth(i).evaluate(el => el.click());
                const info = () => page.locator('.memory-info').textContent();

                await click(first);
                await click(first);
                await click(second);
                await click(third);
                assert.equal(await page.locator('.memory-card.flipped').count(), 2);
                assert.equal(await page.locator('.memory-wrong').count(), 0);
                assert.match(await info(), /0\/\d+$/);
                await page.clock.runFor(350);
                assert.match(await info(), /1\/\d+$/);
                assert.equal(await page.locator('.memory-wrong').count(), 2);

                // Allow the browser's CSS flip to finish while JS timers remain paused.
                await page.waitForTimeout(450);
                for (const i of [first, second]) {
                    const face = await cards.nth(i).locator('.memory-card-inner').evaluate(el => {
                        const style = getComputedStyle(el);
                        return {
                            rotation: new DOMMatrix(style.transform).m11,
                            filter: style.filter,
                            transformStyle: style.transformStyle
                        };
                    });
                    assert.ok(face.rotation < -0.99, 'the emoji side faces the player');
                    assert.equal(face.filter, 'none', 'do not flatten the 3D card faces');
                    assert.equal(face.transformStyle, 'preserve-3d');
                }
                await click(third);
                assert.equal(await page.locator('.memory-card.flipped').count(), 2);
                await page.clock.runFor(900);
                assert.equal(await page.locator('.memory-card.flipped').count(), 0);

                const match = faces.findIndex((face, i) => i !== first && face === faces[first]);
                await click(first);
                await click(match);
                await page.clock.runFor(350);
                assert.equal(await page.locator('.memory-card.matched').count(), 2);

                // Exhaust the mismatch allowance and ensure the final reveal stays locked.
                const remaining = faces.map((face, i) => ({ face, i }))
                    .filter(card => card.i !== first && card.i !== match);
                const a = remaining[0].i;
                const b = remaining.find(card => card.face !== faces[a]).i;
                for (let misses = 1; misses < pairs + 1; misses++) {
                    await click(a);
                    await click(b);
                    await page.clock.runFor(1250);
                }
                assert.equal(await page.locator('.memory-card.flipped').count(), pairs * 2);
                await click(a);
                await click(b);
                await page.clock.runFor(350);
                assert.match(await info(), new RegExp(`${pairs + 1}/${pairs + 1}$`));
                assert.equal(await page.locator('#gameOverScreen.active').count(), 0);
                await page.clock.runFor(550);
                assert.equal(await page.locator('#gameOverScreen.active').count(), 1);
            } finally {
                await page.close();
            }
        });
    }
});
