# Unstablecraft

A free browser-based voxel sandbox built with React, Three.js, and TypeScript.

## Current project foundation

- 3D voxel world engine with procedural chunk generation across 33 biome types, including Birch/Flower forests, Ice Spikes, deep/frozen oceans, Windswept variants, Cherry Grove, Badlands, Mangrove Swamp, Mushroom Fields, Dark Forest, and Pale Garden; includes ruins, geodes, cave lava pockets, pointed dripstone, and deterministic village hamlets with cottages, farms, wells, work blocks, and capped non-hostile villager residents.
- Singleplayer worlds with IndexedDB persistence plus localStorage fallback, 30-second autosaves, saved wildlife, passive aquatic fish, fishing with timed bites and collectible drops, night-time bed sleeping with saved respawn points, farm-animal breeding and baby growth, cow/sheep grazing, sheep wool regrowth and shearing, species-aware sapling growth, bone-meal acceleration for crops/sugar cane/saplings, and difficulty-aware hunger/starvation.
- Inventory, transactional crafting, a searchable catalogue with 1,360 additional safe Java 1.21.11 recipe definitions, ordinary furnaces, food-only smokers, ore-only blast furnaces, four-slot fuel-free campfires, working composters with visible fill levels and bone-meal collection, specialised stonecutter, loom and cartography-table recipe panels, a grindstone repair panel for non-combat tools, expanded fuel progression, chests, equipment, and HUD.
- Launcher panels for worlds, skins, resource packs, mods, settings, and updates.
- UnstableSMP event lobby, named factions, local AI opponents, custom kits, and slash commands.
- Nearby torch, lantern, glow-block and lava lighting using a bounded local-light pool; mobile controls and desktop keyboard/mouse support.
- Installable web-app metadata and an offline app shell cache for previously loaded game files.
- Sword/mace hotbar quick-swap on **F** when both weapons are present.

## Controls

- **W A S D** — move
- **Mouse** — look
- **Space** — jump
- **Left click** — break blocks / attack
- **Right click** — place blocks / interact
- **E** — inventory
- **T** — commands
- **F** — quick-swap between sword and mace
- **1–9 / mouse wheel** — select hotbar slot
- **Esc** — pause

## Current limitations

- UnstableSMP is currently **Local Test Mode**. NPCs are local simulations; other real players cannot join the same world yet.
- Safe building automation now includes lever/button/pressure-plate sources, decaying redstone wire, lamps, and ordinary doors/trapdoors/fence gates. This is still partial redstone, not full Java circuit parity.
- It uses original code and original 16×16 pixel textures; it does not contain Mojang's proprietary source code or game assets.
- Fluid flow and local block lighting are bounded approximations, not the full Java simulation. Many block states, partial shapes, loot tables and entity behaviours remain simplified. Chunk height is currently 64 blocks.
- A free GitHub Pages deployment workflow is included; the repository owner must enable GitHub Pages with **GitHub Actions** as the source before the first deployment.
- No multiplayer backend is configured in this repository.

## Development milestones

1. Stabilise and test the existing voxel engine, movement, collisions, block interactions, and mobile controls.
2. Expand vanilla-inspired 1.21.11 content and mechanics in verified batches, including correct item behaviour and recipes.
3. Complete and verify the remaining world, inventory, entity, and survival systems.
4. Connect UnstableSMP to a real authoritative multiplayer backend with player identity, team state, server-side match rules, and persistence.
5. Finish launcher/mod/resource-pack workflows and performance optimisation.
6. Deploy a browser build on a free static host; separately verify the limits and cost of any multiplayer hosting tier.

## Free GitHub Pages deployment

1. Push to `main` (or run the deployment workflow manually from the Actions tab).
2. The workflow attempts to enable GitHub Pages automatically and publish the browser build at `https://bmz1-1.github.io/unstablecraft-/`.
3. If GitHub blocks automatic enablement, open repository **Settings → Pages** and set the source to **GitHub Actions**, then rerun the workflow.

The workflow runs tests, TypeScript checks, and a production build before publishing.

## Tests

Install dependencies with Bun, then run the core test suite and production build:

```sh
bun install --frozen-lockfile
bun run test
bun run lint
bun run build
```

GitHub Actions runs these checks automatically on pushes to `main` and pull requests.
