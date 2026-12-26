# Quick Quip

A shared-screen party game about big bids and quick thinking. Add at least two players, bid on how many answers you can name, then prove it before the timer runs out. The highest bidder earns one point for meeting their bid; passing without a bid ends the round without a point.

Before each round, choose a random built-in prompt or enter a custom category with optional rules and aliases. Built-in prompts won't repeat during a game until the pool is exhausted; use **Skip prompt** before anyone bids or passes to draw another. Set the challenge time to any whole number from 10 to 600 seconds (60 by default). Your selections stay in the setup screen for the next round until changed or the page is reloaded.

## Run locally

Install dependencies with `npm install`, then start the app with `npm start`. Open the URL printed in the terminal. `npm run build` creates a static production build; `npm test -- --watchAll=false` runs the tests. No game server or account is required.

## Answer challenges

Tap **Start speaking** during the challenge and grant microphone access, or type answers separated by commas. Speech recognition uses the browser's Web Speech API; support varies by browser, usually requires HTTPS or localhost, and may send audio to the browser provider's speech service. Recognition can end automatically; tap the microphone again to resume. Say answers one at a time with pauses for best results. The microphone is stopped when the challenge ends. The referee can accept, reject, correct, or remove answers; exact duplicates are flagged automatically.

Human verification is the default. To optionally use Gemini, open **Answer verification** before starting a round, select Gemini AI, and enter a Gemini API key. The browser sends the category, rules, aliases, answer, and previously accepted answers directly to Google's Gemini API. A free-tier key is subject to Google's availability, quotas and terms. AI can make mistakes; answers it cannot validate remain for human review. The key stays in the current tab's memory, but it is visible to anyone with access to the browser and is transmitted to Google. Use a restricted key and do not use a privileged production key. No key is required for manual play.

## MVP limitations

The game is designed for one shared screen: there are no separate player devices, rooms, server, or real-time network synchronization. Game state, prompt history, and scores are held in memory and disappear when the page is reloaded or closed. The timer continues to run while the tab is backgrounded; pending answers need to be accepted before time expires.
