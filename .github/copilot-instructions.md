# Copilot instructions
Type Definitions: “Search the types folder for Horizon definitions.”
ES5 Target: “Horizon uses ES5. “
Context: “Distinguish between Local (Client) and Default (Server) scripts.”
Persistence: “Player and World Persistent Storages only work in Default scripts.”
Events: 
Methods for communicating between scripts on the same host are LocalEvent, LocalBroadcastEvent, or Entity.getComponent.
For communicating between scripts on different host are NetworkEvent and NetworkBroadcastEvent.
CodeblockEvents are broadcast by the server for gizmos and other server related events.

## Project overview
- This is a TypeScript script for Horizon worlds that uses the Horizon SDK types from `types/` and runtime APIs from `horizon/*` imports.
- The primary entry point is `ModTool.ts`, which defines a `hz.Component` and registers it via `hz.Component.register`.

## Architecture and data flow
- Components derive from `hz.Component` and wire gameplay/UI behavior through Horizon events, e.g. `connectCodeBlockEvent` for `hz.CodeBlockEvents.OnPlayerEnterWorld` in [ModTool.ts](ModTool.ts).
- UI is driven by a Noesis data context; event handlers are provided as `events` on the data context, and UI uses string booleans ("True"/"False") for selection flags. See `updateUI()` in [ModTool.ts](ModTool.ts).
- Player state is tracked by an in-memory list plus a `Map` of player id to `hz.Player` objects, which is the source of truth for actions (teleport, VOIP, scale).

## Types and SDK integration
- TypeScript types for the Horizon SDK are declared in `types/` and wired via `typeRoots` in [tsconfig.json](tsconfig.json). Use these types when adding new API calls.
- Core engine APIs are accessed via `import * as hz from 'horizon/core'` and UI via `import { NoesisGizmo } from 'horizon/noesis'` in [ModTool.ts](ModTool.ts).

## Build and tooling
- This repo only declares `typescript` as a dev dependency in [package.json](package.json); there are no npm scripts.
- Compile with `npx tsc -p tsconfig.json` (or `tsc -p tsconfig.json` if installed globally).

## Local conventions
- Keep data-bound UI flags as "True"/"False" strings rather than booleans to match existing Noesis bindings (see `isSelected` and `isVoiceTabSelected` in [ModTool.ts](ModTool.ts)).
- Prefer small, single-responsibility private methods for UI actions (voice/teleport/scale) and map them into the UI `events` object.
