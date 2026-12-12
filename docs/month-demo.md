# BeMe • 30-day demo

The demo is fictional. It covers 12 November through 11 December 2026 in Asia/Kolkata. It includes 30 conversation threads, 90 messages, 30 mood and energy check-ins, 30 study outcomes, 30 claims, one goal, two habits, one next step, three patterns and seven reviews. The 224 records share 323 graph links. No speech recordings, sensor evidence or reward credits were fabricated.

## Quick walkthrough

1. Ask “What helped me study on late workdays? Give two dated examples and one exception from the last month.”
2. Look for the November 16 and December 7 sessions, plus November 17 when a ready meal was followed by scrolling.
3. Open Your story & reviews → Moods → Month. Tap a dot for the source. Open Patterns, then Reviews.
4. Open Goals, habits & rewards to see the study goal and weekend food prep.
5. In Memory graph, search for “Dinner was one less decision” and focus the result to see the linked conversations.
6. In Conversations, open “Being honest with myself” for the December 11 correction to December 10.

## Reproduction

Run `python3 tools/month-demo.py` from the project root to regenerate the included JSON. Build with `EXPO_PUBLIC_BEME_MONTH=1 bash tools/build-android.sh` to enable the one-time import. The import marker is checked on each launch. A normal build without that flag skips import. Existing records, secure storage and preferences are preserved during an in-place update. Clearing all data disables automatic reimport.

The live integration test uses its own local Relate database. It retries temporary 429 responses for the test only. If the free model is busy in the app, use the saved message's retry control after waiting.
