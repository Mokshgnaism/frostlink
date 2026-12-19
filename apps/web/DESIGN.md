# FrostLink web: design plan

Read this before changing anything visual in `apps/web`. It extends design document §9.

## What the product is, for whom, and the one job

- **Subject:** winter nights on a north-Indian campus and the town around it (pilot: IIT (ISM) Dhanbad). Dense fog, cold waves, power cuts, people sleeping out, lanes blocked by stalled trucks.
- **People:**
  - someone outside in the cold, asking for blankets or reporting a blocked road
  - student volunteers on duty
  - the managers who met and approved them
- **Primary job:** send a report in under 60 seconds, at night, with cold fingers, on a cheap phone. Then trust that someone is coming.

## Concept: sodium lamp in fog

At night the town is not black. It's a deep blue haze, and the only things you can make out are lit: streetlamps and windows. The app works the same way.

**The page is fog. Only what you can press is lit.** Amber is the colour of a sodium streetlamp and a lit window, and nothing decorative uses it. The volunteer network appears as windows lighting up, which is the same image as the Warm Street (design §9.1).

## Tokens

| Name | Hex | Role |
| --- | --- | --- |
| `night` | `#0F1B2D` | Page. A blue night, not black |
| `fog` | `#172740` | Raised surfaces: groups, sheets, the dock |
| `mist` | `#243A5E` | Inputs, separators, pressed states |
| `frost` | `#E9EFF7` | Text |
| `haze` | `#9DB0CB` | Secondary text (7.6:1 on `night`) |
| `lamp` | `#F5B041` | Every action, and lit windows. Text on it is `night` |
| `ember` | `#FF8A73` | Danger: disasters, Call 112, refusals (always with an icon and a word) |
| `ice` | `#8FD3F4` | Verified / approved (always with an icon and a word) |

Status is never colour alone (QUA-3): every badge has a pictogram and a word.

## Type

- **Atkinson Hyperlegible Next** (Braille Institute) for everything you read. It's built so characters can't be confused in glare and at low vision; body is 17 px for gloves and cold.
- **Overpass**, a descendant of the US highway sign face, for signage only: screen titles, the three report-type plates, and numbers you act on (`±12 m`, `0:42`). Road blocks are a road-sign problem, so the signage voice belongs to the subject.
- Scale (≈ major third): 14 · 17 · 21 · 27 · 34 · 56. Body line-height 1.5, titles 1.1, tight tracking (-0.01em) on Overpass titles.
- No all-caps labels, no eyebrow labels, no monospace.

## Layout

Single column, left-aligned, max 28 rem, centred on wide screens. A slim top bar holds the lit-window mark, the screen title and the account. **One primary action per screen**, in a dock at the bottom within thumb reach. Manager and admin screens use a list | detail split at ≥ 1024 px.

```
┌ ▣ FrostLink ─────────── Asha ┐   Home: three report plates first, then the
│ What's happening?            │   user's own state (home alerts, volunteer).
│ ┌──────────────────────────┐ │
│ │ ▣  Someone needs help     │ │   Plates are road-sign shaped: a pictogram
│ ├──────────────────────────┤ │   square, then the name. Plates have a larger
│ │ ⛔ Road blocked            │ │   radius than rows, and rows larger than chips:
│ ├──────────────────────────┤ │   radius follows hierarchy.
│ │ ⚠  Disaster               │ │
│ └──────────────────────────┘ │
│ Alerts near home    Off  ›  │
│ Volunteer       Apply  ›    │
└──────────────────────────────┘

┌ ‹ Where is it? ──────────────┐   Report, location step. The location fix
│        .  ·  ·  .            │   instrument is the one bold element: rings
│     ·  ( ◉ )  ·              │   at 10/50/100 m, the accuracy disc tightening
│        ·  ·  ·               │   live as GPS settles, and the accuracy in
│     ±12 m   Good fix         │   signage numerals.
│ Landmark ___________________ │
├──────────────────────────────┤
│ [    Use this location     ] │ ← lamp dock
└──────────────────────────────┘
```

## 20 Dec: the social layer

The app now opens on **Nearby**, not on a form. A tab bar (Nearby, Missions, Help someone, Me) holds the four places. "Help someone" is the lit control in the middle, so reporting stays one tap away.

The **Warm Street** (`components/warm-street.tsx`) joins the location dial as the app's signature:
- a seeded row of houses per mission
- one window per share of the goal, lit only by confirmed pledges
- when the goal is met, the ground turns lamp-amber

There are no likes, avatars or rankings. Commitments are "I'd join" and pledges, and people appear by first name. The reasons are in [docs/plans/social-and-warmth-missions.md](../../docs/plans/social-and-warmth-missions.md) §2.

## Principles

1. **Only what you can press is lit.** Amber means "you can act". Never use it for decoration, headings or charts.
2. **One bold thing:** the location fix instrument. Everything else stays quiet: fog surfaces, no gradients, no glows except on the lit button. Once there is a fix, the dial shrinks and a dark map (Amazon Location, Standard style, Dark scheme, land recoloured to `night`) shows the same accuracy circle in the quality colour. The pin is the only amber thing on the map, because moving it is the action.
3. **Gloves first:** 48 px targets, 17 px body, the primary action at the bottom.
4. **Say what happens.** Buttons name their result ("Send code", "Save home", "Approve Asha"), and the toast repeats it ("Home saved"). Errors say what to do next, never sorry.
5. **Motion only answers the person:** the accuracy disc tightening, a sheet opening. There's one orchestrated moment, on sign-in: the windows of the street light once. `prefers-reduced-motion` turns it off.
6. **Privacy shows:** wherever a location is saved, the screen says how rounded it is ("saved to about 100 m").

## Checked against the generic defaults

- Not near-black with a neon accent: the base is blue haze, and amber is a working colour with one meaning.
- Not the SaaS card kit: groups are single surfaces with inner separators; radius follows hierarchy; no shadows, only the lamp glow on the primary button.
- Not cream/terracotta, not broadsheet, no mono labels, no `→` on buttons, no middle-dot meta strings.
- Icons are drawn for this app (signage pictograms), not an icon library.
