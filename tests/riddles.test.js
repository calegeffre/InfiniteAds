const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const { test } = require('node:test');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const { chromium } = require('playwright');

test('regular and power-up riddles share questions and award points only once', async (t) => {
    const executablePath = process.env.CHROMIUM_PATH ||
        ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync);
    const browser = await chromium.launch({ executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);

    for (const mechanism of ['riddleChoice', 'riddlePowerUp']) {
        for (const index of [0, 1, 2, 3]) {
            const result = await page.evaluate(({ mechanism, index }) => {
                points = 0;
                gameActive = false;
                document.querySelectorAll('.popup-ad').forEach(el => el.remove());
                document.getElementById('gameOverScreen').classList.remove('active');
                const pool = [...ERAS.earlyWeb.riddles, ...SHARED_RIDDLES];
                Math.random = () => (index + 0.1) / pool.length;
                const other = document.createElement('div');
                other.className = 'popup-ad era-popup';
                document.body.appendChild(other);
                const popup = createAd(ERAS.earlyWeb, mechanism, { text: 'Ad' });
                document.body.appendChild(popup);
                const buttons = [...popup.querySelectorAll('button')];
                const question = popup.textContent.includes(pool[index].text.replace(/<br>/g, ''));
                const label = popup.querySelector('.riddle-power-up-label')?.textContent;
                const correct = buttons.find(btn => btn.textContent === pool[index].safeButtons[0]);
                correct.click();
                correct.click();
                buttons.find(btn => btn !== correct).click();
                return {
                    points, question, label,
                    choices: buttons.map(btn => btn.textContent),
                    closed: !popup.isConnected,
                    otherRemains: other.isConnected,
                    gameOver: document.getElementById('gameOverScreen').classList.contains('active')
                };
            }, { mechanism, index });
            assert.equal(result.points, mechanism === 'riddlePowerUp' ? 25 : 10);
            assert.ok(result.question);
            assert.equal(new Set(result.choices).size, 4);
            if (mechanism === 'riddlePowerUp') assert.match(result.label, /25 points \(\+15 bonus\)/);
            else assert.equal(result.label, undefined);
            assert.ok(result.closed);
            assert.ok(result.otherRemains);
            assert.equal(result.gameOver, false);
        }
    }

    for (const mechanism of ['riddleChoice', 'riddlePowerUp']) {
        for (const answer of ['🔵💀', '🔴🔥', '🟡⚡', '🟢👻']) {
            const result = await page.evaluate(({ mechanism, answer }) => {
                points = 0;
                Math.random = () => 0;
                document.getElementById('gameOverScreen').classList.remove('active');
                const popup = createAd(ERAS.windows95, mechanism, { text: 'Ad' });
                document.body.appendChild(popup);
                const buttons = [...popup.querySelectorAll('button')];
                const question = popup.querySelector('.popup-ad-content > p:last-of-type').textContent;
                const choices = buttons.map(btn => btn.textContent);
                buttons.find(btn => btn.textContent === answer).click();
                return {
                    points, question, choices,
                    closed: !popup.isConnected,
                    gameOver: document.getElementById('gameOverScreen').classList.contains('active')
                };
            }, { mechanism, answer });
            assert.match(result.question, /Windows hits a fatal error/);
            assert.match(result.question, /Which emoji pair/);
            assert.deepEqual(result.choices.sort(), ['🔵💀', '🔴🔥', '🟡⚡', '🟢👻'].sort());
            assert.equal(result.closed, true);
            assert.equal(result.gameOver, answer !== '🔵💀');
            assert.equal(result.points, answer === '🔵💀' ? (mechanism === 'riddlePowerUp' ? 25 : 10) : 0);
        }

        for (const isVirus of [false, true]) {
            const result = await page.evaluate(({ mechanism, isVirus }) => {
                points = 0;
                Math.random = () => 0;
                document.getElementById('gameOverScreen').classList.remove('active');
                const popup = createAd(ERAS.earlyWeb, mechanism, { text: 'Virus warning' }, isVirus);
                document.body.appendChild(popup);
                const labeled = Boolean(popup.querySelector('.riddle-power-up-label'));
                // A zero-valued shuffle places an incorrect answer first.
                popup.querySelector('button').click();
                return {
                    points, labeled,
                    gameOver: document.getElementById('gameOverScreen').classList.contains('active')
                };
            }, { mechanism, isVirus });
            assert.equal(result.points, 0);
            assert.equal(result.labeled, mechanism === 'riddlePowerUp' && !isVirus);
            assert.equal(result.gameOver, true);
        }
    }
});
