# BeMe · Becoming Me

**What helped me study on nights I worked late?** In BeMe's sample month, dinner was already cooked on two nights when a short study session happened. It was also ready on a night spent scrolling. The exception matters. A companion that can show all three evenings can help someone make a better plan.

BeMe is a voice and text companion for Android. It uses **Relate 1.6.0 embedded on the phone** to connect conversations, decisions, reported feelings, actions, goals and evidence. Tap a chart point or a graph node to investigate what was actually said. The [presentation](website/README.md) runs offline by opening [BeMe.html](website/BeMe.html) locally.

## Inspect a real persistent graph in two commands

On Linux x86-64 or WSL with Node 22.24+, npm, JDK 21, Bash, curl and sha256sum, run from the repository root. No phone or API key is required.

```bash
(cd app && npm ci)
bash tools/inspect-month.sh
```

The script downloads checksum-pinned JVM dependencies from Maven Central, opens a native Relate database in `work/judge/graph`, imports the fictional month and queries the messages linked to **Dinner was one less decision**. Expect **224 records, 323 relationships, three dated messages**. Run again to see `already_imported`. The store stays on disk. The [fixture](app/src/domain/month.json) is synthetic and includes authored patterns and reviews for reproducible exploration. Live conversations and answers use the selected model.

## Run the Android app

Use an Android device with USB debugging or an emulator, JDK 21, Node 22.24+, Android SDK 37, build tools 37 and NDK 27.1.12297006. Set ANDROID_HOME and put platform-tools on PATH. Use the native build because Expo Go does not contain Relate.

```bash
cd app
npm ci
export EXPO_PUBLIC_BEME_MONTH=1
npx expo prebuild --platform android --no-install
npx expo run:android --variant release
```

Omit the export for an empty journal on a new installation. On first launch, enter a name, then your own **OpenRouter** key and a tool-capable model. The demo uses `meta/muse-ember-1.1:free`. Use **Finish for now** to browse locally, then add a key under Settings for chat. Speech uses `microsoft/mai-transcribe-2.5` through OpenRouter and requires credit. Provider limits can interrupt replies. Use the saved message's retry button. The Android build was tested on a physical Realme X7. iOS is unverified.

1. Open Conversations to inspect sample days from November 12 to December 11, 2026.
2. Ask **What helped me study on late workdays? Give two dated examples and one exception from the last month.** Compare November 16, November 17 and December 7.
3. Tap Menu → Memory graph. Select a node to focus its real connections. Open the original record. In Your story, examine ratings, changes, patterns and period reviews.
4. Start a new conversation, share an event, then ask about it in another conversation. Use the microphone to dictate, or type. Select a goal with /goal. Review proposed updates before accepting.

## Where Relate runs

[Android bridge](app/modules/my-module/android/src/main/java/dev/beme/graph/BemeGraphModule.kt) opens `noBackupFilesDir/beme-graph` and serializes transactions. [GraphRecordStore](app/src/domain/graph-store.ts) issues parameterized Cypher. Nodes carry timestamps, source IDs, sharing choices and typed payloads. SOURCE_OF links a report to a structured observation. ABOUT connects it to a goal. HAS_CONTEXT groups a conversation. SUPERSEDES preserves corrections. The app loads edges from the same store it writes.

```cypher
MATCH (m:BeMeRecord)-[:SOURCE_OF]->(p:BeMeRecord)
WHERE p.id = 'persona-shibu-month-v2:dinner' AND m.kind = 'Message'
RETURN m.eventAt, m.text ORDER BY m.eventAt
```

[AgentRunner](app/src/agent/runner.ts) lets the model choose search, graph traversal, memory writes, follow-up and context compaction. The app enforces source quotes, allowed relationships, sharing boundaries and bounded runs. It distinguishes self-reports from interpretations. A correlation is a clue, not proof of cause.

## Data, tests and credits

- Journal and media persist privately in the app. Approved conversation context leaves the phone through OpenRouter. Voice send uploads audio for transcription and passes the transcript to chat. The key lives in SecureStore. Notifications are local and opt-in.
- Run the graph inspection first to install the native test dependencies. Then run `npm run typecheck`, `npm run lint` and `npm test` inside app. Tests cover source links, rollback, correction, privacy, graphs, voice, reviews, points and duplicate imports.
- Built by Shibu Joseph for the Relate by Neo4j Hackathon using React Native, Expo, TypeScript, Kotlin, Relate, OpenRouter, Zod, SVG and Nunito. See the Expo template and font licenses in this repository. Microsoft FreeHand informed the model-directed tool design. OpenAI Codex and ChatGPT assisted with ideation, implementation, sample data, tests, design, documentation and demo production.
