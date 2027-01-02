# Maison Orme — Fictional Pilot Pack

> **Maison Orme is entirely fictional.** Name, people, address, menu, prices, metrics, and technology assumptions are invented for requirements, UX, seed data, and acceptance testing. Any resemblance to a real restaurant, person, or business is coincidental.
>
> **Used by:** `STEP-006` (seed), `STEP-008` (floor), `STEP-012` (menu), `STEP-028` (training/demo), `STEP-035` (shadow), `STEP-036` (go-live), `docs/acceptance-tests.md`.
> **Seed RNG:** deterministic, seed string `MAISON-ORME-2026`. Same seed → same data.

---

## 1. Venue profile

| Field               | Value                                                                                                                                  |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Name                | Maison Orme                                                                                                                            |
| Concept             | Modern Quebec bistro — wood-fired seasonal cooking, natural wine, neighbourhood hospitality                                            |
| Address (fictional) | 4218, rue Saint-Denis, Montréal (Québec) H2J 2K8                                                                                       |
| Neighbourhood       | Plateau-Mont-Royal, Montréal                                                                                                           |
| Timezone            | `America/Toronto`                                                                                                                      |
| Currency            | CAD                                                                                                                                    |
| Languages           | French (primary), English (secondary)                                                                                                  |
| Opened              | 2019 (fictional)                                                                                                                       |
| Seats               | 92 indoor across 22 tables · 8 bar-counter stools · 24 seasonal patio seats across 6 tables · private room for 12 (included in the 92) |
| Max occupancy       | 124 (indoor + bar + patio)                                                                                                             |
| Service             | Dinner Tue–Sun; brunch Sat–Sun                                                                                                         |
| Hours               | Tue–Thu 17:00–22:00 · Fri–Sat 17:00–23:00 · Sun 17:00–21:00 · brunch Sat–Sun 10:00–14:00 · closed Mon                                  |
| Average covers      | ~180/night; 215 Fri/Sat; 145 midweek; 110 per brunch service                                                                           |
| Average check       | $68 (pre-tax, dine-in, food + beverage)                                                                                                |
| Owner/GM            | Élise Bouchard                                                                                                                         |
| Chef                | Marc-Antoine Roy                                                                                                                       |
| Pilot champion      | Camille Tremblay, host                                                                                                                 |

### 1.1 Brand and guest promise

- **Promise:** _« Une table, un feu, une soirée. »_
- **Guest:** Plateau locals, couples, small groups, wine curious, 28–55, 60% francophone, 30% anglophone, 10% tourists.
- **Tone:** warm, unpretentious, precise.
- **Visual identity (fictional, for public pages):** bone paper `#F4F1EA`, ink `#191711`, ember `#C9431B`, a simple wood-grain line mark. No stock photos; venue photography only when provided.
- **Service style:** 2-hour target turn, 105 min actual; 3-course pacing; wine suggested by glass; bills split by seat on request.

### 1.2 Current stack (fictional assumptions)

| Layer             | Assumed choice                                                    | Status                                                                                                       |
| ----------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Certified SRS/POS | Lightspeed Restaurant K-Series                                    | **Assumed** certified for Quebec and API-accessible. Must be verified in reality before build depends on it. |
| Payments          | Moneris Core Restaurant · 2× V400m wireless · 1× Desk/5000 at bar | Assumed partner access and semi-integrated mode                                                              |
| Kitchen tickets   | Paper printers at hot line and pass                               | Replaced by KDS during pilot; printer fallback retained                                                      |
| Reservations      | Phone, Instagram DMs, Google Form                                 | Replaced by Vif book + public booking                                                                        |
| Waitlist          | Paper clipboard                                                   | Replaced by Vif waitlist                                                                                     |
| Guest history     | Paper notes and server memory                                     | Replaced by Vif CRM                                                                                          |
| Accounting        | QuickBooks Online                                                 | Receives daily close export                                                                                  |
| Email/SMS         | None (manual texts from host phone)                               | Twilio + Postmark                                                                                            |
| Network           | Ubiquiti Wi-Fi, 2 APs, one dead zone near back corner             | Add 1 AP + wired KDS + LTE backup                                                                            |
| Hardware          | 2 iPads (host, expo), 3 servers share 1 iPad mini; no KDS         | Add 2 iPads (server, hot line), mounts, chargers, Mac mini hub                                               |

> **Reality check for builders:** every "assumed" row is a Week 1 validation task. If Lightspeed certification or API access fails, the fallback is Auphan/Maitre'D or manual check opening in the certified POS; fiscal compliance is never compromised.

---

## 2. Floor plan

### 2.1 Floors and sections

| Floor (host tab) | Section                   | Tables             |         Seats | Notes                                                |
| ---------------- | ------------------------- | ------------------ | ------------: | ---------------------------------------------------- |
| Salle            | A — Façade (Front)        | D01–D08            |            24 | Window, banquette, 2- and 4-tops; high visibility    |
| Salle            | B — Arrière (Back)        | D09–D16            |            40 | 4-, 6-, and one 8-top; quieter; Wi-Fi dead zone here |
| Bar              | C — Bar                   | B01–B04 + comptoir | 16 + 8 stools | High-tops and counter; walk-ins                      |
| Privé            | D — Privé / volant        | P01–P02            |            12 | One 8-top, one 4-top; events                         |
| Terrasse         | C — Terrasse (saisonnier) | PAT01–PAT06        |            24 | 4-tops; May–October; weather-dependent               |

**Server sections (dinner):** A = Façade, B = Arrière, C = Bar/Terrasse, D = Privé/float.
**Brunch:** 3 sections (Façade+Bar, Arrière, Terrasse).

### 2.2 Table list

| ID    | Floor    | Section | Label    | Seats | Shape    | Joinable with | Notes                                        |
| ----- | -------- | ------- | -------- | ----: | -------- | ------------- | -------------------------------------------- |
| D01   | Salle    | A       | D01      |     2 | round    | —             | Window                                       |
| D02   | Salle    | A       | D02      |     2 | square   | D03           | Banquette                                    |
| D03   | Salle    | A       | D03      |     2 | square   | D02           | Banquette                                    |
| D04   | Salle    | A       | D04      |     4 | square   | —             | Window                                       |
| D05   | Salle    | A       | D05      |     4 | square   | —             | Center                                       |
| D06   | Salle    | A       | D06      |     2 | round    | —             | Near door                                    |
| D07   | Salle    | A       | D07      |     4 | square   | D08           | Banquette                                    |
| D08   | Salle    | A       | D08      |     4 | square   | D07           | Banquette                                    |
| D09   | Salle    | B       | D09      |     4 | square   | —             | Back left                                    |
| D10   | Salle    | B       | D10      |     4 | square   | D11           | Back                                         |
| D11   | Salle    | B       | D11      |     4 | square   | D10           | Back                                         |
| D12   | Salle    | B       | D12      |     4 | round    | —             | Back corner (dead zone)                      |
| D13   | Salle    | B       | D13      |     6 | rect     | —             | Back                                         |
| D14   | Salle    | B       | D14      |     6 | rect     | —             | Back                                         |
| D15   | Salle    | B       | D15      |     4 | square   | —             | Near kitchen                                 |
| D16   | Salle    | B       | D16      |     8 | rect     | —             | Large party; manager approval 8+             |
| B01   | Bar      | C       | B01      |     4 | high-top | —             | Window                                       |
| B02   | Bar      | C       | B02      |     4 | high-top | —             | Window                                       |
| B03   | Bar      | C       | B03      |     4 | high-top | —             | Near bar                                     |
| B04   | Bar      | C       | B04      |     4 | high-top | —             | Near bar                                     |
| B00   | Bar      | C       | Comptoir |     8 | bar      | —             | 8 stools; walk-ins; not counted in 22 tables |
| P01   | Privé    | D       | P01      |     8 | rect     | P02           | Private room                                 |
| P02   | Privé    | D       | P02      |     4 | square   | P01           | Private room                                 |
| PAT01 | Terrasse | C       | PAT01    |     4 | square   | PAT02         | Street side                                  |
| PAT02 | Terrasse | C       | PAT02    |     4 | square   | PAT01         | Street side                                  |
| PAT03 | Terrasse | C       | PAT03    |     4 | square   | —             | Planter side                                 |
| PAT04 | Terrasse | C       | PAT04    |     4 | square   | —             | Planter side                                 |
| PAT05 | Terrasse | C       | PAT05    |     4 | square   | PAT06         | Back patio                                   |
| PAT06 | Terrasse | C       | PAT06    |     4 | square   | PAT05         | Back patio                                   |

**Totals:** 22 tables + 1 bar counter = 23 seatable objects; 92 table seats + 8 counter stools = 100 indoor; +24 patio = 124.

**Accessibility:** D04 and D05 flagged accessible (step-free, 36-inch clearance). Host prioritizes them for guests who request accessibility; never auto-assign for a quick turn if another table fits.

### 2.3 Salle layout (canvas 1200×800, 1 unit = 1 px at 100%)

```
0        200       400       600       800      1000     1200
┌──────────────────────────────────────────────────────────────┐ 0
│  [WINDOW]                                                    │
│   (D01)  (D06)                               [BAR PASS]      │ 80
│   ┌D02┐┌D03┐   ┌D04┐   ┌D05┐                                │
│   └───┘└───┘   └───┘   └───┘          ── section A / B ──   │ 240
│   ┌D07┐┌D08┐                                                │
│   └───┘└───┘     ┌D10┐┌D11┐   ┌D13──┐   ┌D14──┐            │
│   ┌D09┐          └───┘└───┘   └─────┘   └─────┘            │ 440
│   └───┘     (D12)      ┌D15┐        ┌D16────┐              │
│                         └───┘        └───────┘              │ 600
│  [ENTRÉE]                                 [CUISINE]          │ 720
└──────────────────────────────────────────────────────────────┘ 800
```

Exact seed coordinates (x, y, w, h; rotation 0):

| Table |   x |   y |   w |   h |
| ----- | --: | --: | --: | --: |
| D01   |  70 |  90 |  96 |  72 |
| D02   |  60 | 220 |  96 |  72 |
| D03   | 170 | 220 |  96 |  72 |
| D04   | 330 | 210 | 128 |  96 |
| D05   | 520 | 210 | 128 |  96 |
| D06   | 240 |  80 |  96 |  72 |
| D07   |  60 | 340 | 128 |  96 |
| D08   | 200 | 340 | 128 |  96 |
| D09   |  60 | 480 | 128 |  96 |
| D10   | 360 | 380 | 128 |  96 |
| D11   | 500 | 380 | 128 |  96 |
| D12   | 300 | 540 | 110 | 110 |
| D13   | 660 | 360 | 160 |  96 |
| D14   | 850 | 360 | 160 |  96 |
| D15   | 660 | 520 | 128 |  96 |
| D16   | 850 | 520 | 176 | 110 |

Section boundaries: A = x 0–640, y 40–460; B = x 0–1120, y 460–760 + x 640–1120, y 300–460. Bar floor, Privé floor, and Terrasse floor each have their own 1200×800 canvas (generated by simple grids in seed; see §9).

### 2.4 Weather and patio rules

- Patio active May 1 – October 15 (date range configurable).
- On rain/forecast < 10 °C, host can *Fermer la terrasse* → tiles hidden, reservations flagged for re-seat, waitlist quotes recomputed.
- Patio tables are joinable in pairs; service uses section C.
- No patio reservations before May 15 or after September 30 without manager override.

---

## 3. Menu

### 3.1 Menu structure (published versions)

| Menu         | Active              | Categories                                             |
| ------------ | ------------------- | ------------------------------------------------------ |
| **Dîner**    | Tue–Sun 17:00–close | Pour commencer · Plats principaux · Desserts           |
| **Brunch**   | Sat–Sun 10:00–14:00 | Pour commencer · Brunch · Desserts                     |
| **Boissons** | All service         | Cocktails · Vin (80 étiquettes) · Bière et sans alcool |

Toasts, coffee, and tea are in Boissons. Kids menu: none (policy: half-portions on request, not a menu).

### 3.2 Food items (40)

Allergens use Canada's 14 priority allergens: `peanut`, `tree_nuts`, `milk`, `eggs`, `fish`, `crustaceans`, `molluscs`, `soy`, `wheat`, `sesame`, `mustard`, `sulphites`, `celery`, `lupin`. "Varies" means the chef must confirm per service; the UI shows _Demander à votre serveur_.

**Pour commencer (8)**

|   # | Item (FR)                           | EN                            |   Price | Cost | Allergens         | Class     |
| --: | ----------------------------------- | ----------------------------- | ------: | ---: | ----------------- | --------- |
|   1 | Huîtres de l'Île (6)                | Island oysters (6)            | 24,00 $ | 7,00 | molluscs          | Puzzle    |
|   2 | Tartare de bœuf                     | Beef tartare                  | 21,00 $ | 5,00 | eggs, mustard     | Puzzle    |
|   3 | Betterave et chèvre                 | Beet and goat cheese          | 17,00 $ | 5,00 | milk              | Dog       |
|   4 | Croquettes de morue                 | Cod croquettes                | 16,00 $ | 4,50 | fish, wheat, eggs | Plowhorse |
|   5 | Soupe du jour                       | Soup of the day               | 12,00 $ | 4,00 | varies            | Dog       |
|   6 | Salade de saison                    | Seasonal salad                | 15,00 $ | 4,20 | sulphites         | Plowhorse |
|   7 | Pain au levain et beurre de culture | Sourdough and cultured butter |  8,00 $ | 1,50 | wheat, milk       | Plowhorse |
|   8 | Terrine de campagne                 | Country terrine               | 16,00 $ | 4,20 | wheat, sulphites  | Puzzle    |

**Plats principaux (12)**

|   # | Item (FR)               | EN                 |   Price |  Cost | Allergens                 | Class     |
| --: | ----------------------- | ------------------ | ------: | ----: | ------------------------- | --------- |
|   9 | Saumon grillé           | Grilled salmon     | 34,00 $ | 11,00 | fish                      | Star      |
|  10 | Poulet rôti             | Roast chicken      | 32,00 $ |  9,00 | milk                      | Star      |
|  11 | Bœuf braisé             | Braised beef       | 36,00 $ | 13,00 | celery, sulphites         | Star      |
|  12 | Burger Maison Orme      | Maison Orme burger | 24,00 $ |  6,50 | wheat, eggs, milk, sesame | Plowhorse |
|  13 | Risotto aux champignons | Mushroom risotto   | 28,00 $ |  7,00 | milk                      | Plowhorse |
|  14 | Pâtes fraîches          | Fresh pasta        | 27,00 $ |  6,00 | wheat, eggs, milk         | Plowhorse |
|  15 | Canard confit           | Duck confit        | 35,00 $ | 11,50 | sulphites                 | Star      |
|  16 | Truite meunière         | Trout meunière     | 33,00 $ | 10,50 | fish, wheat, milk         | Puzzle    |
|  17 | Épaule d'agneau         | Lamb shoulder      | 38,00 $ | 14,00 | —                         | Puzzle    |
|  18 | Curry de légumes        | Vegetable curry    | 26,00 $ |  6,00 | mustard, sulphites        | Dog       |
|  19 | Boudin noir             | Blood sausage      | 29,00 $ |  8,50 | wheat, eggs, milk         | Puzzle    |
|  20 | Flétan du Groenland     | Greenland halibut  | 39,00 $ | 15,00 | fish                      | Puzzle    |

> Items 19–20 are seasonal specials; analyze in their own "Suggestions" category so they do not distort the 10-item main threshold.

**Desserts (6)**

|   # | Item (FR)            | EN                |   Price | Cost | Allergens                    | Class     |
| --: | -------------------- | ----------------- | ------: | ---: | ---------------------------- | --------- |
|  21 | Tarte au sucre       | Sugar pie         | 12,00 $ | 4,50 | wheat, milk, eggs            | Dog       |
|  22 | Crème brûlée         | Crème brûlée      | 11,00 $ | 3,20 | milk, eggs                   | Star      |
|  23 | Gâteau au chocolat   | Chocolate cake    | 13,00 $ | 4,00 | wheat, eggs, milk, sulphites | Plowhorse |
|  24 | Sorbet du jour       | Sorbet of the day |  9,00 $ | 2,00 | varies                       | Puzzle    |
|  25 | Pudding chômeur      | Pudding chômeur   | 12,00 $ | 3,80 | wheat, milk, eggs            | Plowhorse |
|  26 | Assiette de fromages | Cheese plate      | 16,00 $ | 6,50 | milk                         | Puzzle    |

**Brunch (6)** — available Sat–Sun 10:00–14:00 only

|   # | Item (FR)            | EN                  |   Price | Cost | Allergens                    | Class     |
| --: | -------------------- | ------------------- | ------: | ---: | ---------------------------- | --------- |
|  27 | Œufs bénédictine     | Eggs Benedict       | 19,00 $ | 5,50 | eggs, wheat, milk, sulphites | Star      |
|  28 | Pancakes au babeurre | Buttermilk pancakes | 16,00 $ | 4,00 | wheat, eggs, milk            | Plowhorse |
|  29 | Rôties à l'avocat    | Avocado toast       | 17,00 $ | 5,00 | wheat, sesame                | Puzzle    |
|  30 | Omelette du marché   | Market omelette     | 18,00 $ | 5,20 | eggs, milk                   | Star      |
|  31 | Pain perdu           | French toast        | 17,00 $ | 4,50 | wheat, eggs, milk            | Plowhorse |
|  32 | Assiette brunch      | Brunch plate        | 22,00 $ | 7,00 | eggs, wheat, milk, sulphites | Plowhorse |

**Bar snacks (4)**

|   # | Item (FR)                | EN                |   Price | Cost | Allergens                | Class     |
| --: | ------------------------ | ----------------- | ------: | ---: | ------------------------ | --------- |
|  33 | Frites maison            | House fries       |  9,00 $ | 2,00 | sulphites                | Plowhorse |
|  34 | Olives marinées          | Marinated olives  |  6,00 $ | 1,50 | sulphites                | Dog       |
|  35 | Amandes fumées           | Smoked almonds    |  7,00 $ | 2,00 | tree_nuts                | Puzzle    |
|  36 | Croustilles de betterave | Beet chips        |  8,00 $ | 2,20 | —                        | Dog       |
|  37 | Planche de charcuteries  | Charcuterie board | 24,00 $ | 8,00 | sulphites, mustard, milk | Star      |
|  38 | Planche de fromages      | Cheese board      | 22,00 $ | 8,50 | milk                     | Plowhorse |
|  39 | Salade César             | Caesar salad      | 18,00 $ | 4,80 | fish, eggs, milk, wheat  | Plowhorse |
|  40 | Rillettes de canard      | Duck rillettes    | 15,00 $ | 4,20 | wheat, sulphites         | Puzzle    |

> Bar snacks 37–40 appear on both Dîner (as shareables) and Boissons (bar). Class labels above are illustrative; the real report computes from data.

### 3.3 Modifier groups (representative)

| Item                   | Group    | Required  | Options (price delta)                                                       |
| ---------------------- | -------- | --------- | --------------------------------------------------------------------------- |
| Burger Maison Orme     | Cuisson  | yes, 1    | Saignant · À point · Bien cuit (0)                                          |
| Burger Maison Orme     | Ajouts   | no, max 2 | Bacon (+3,00) · Cheddar vieilli (+2,00) · Œuf (+2,00) · Champignons (+2,00) |
| Burger Maison Orme     | Retraits | no, max 4 | Sans oignon · Sans cornichon · Sans sauce (0)                               |
| Pâtes fraîches         | Sauce    | yes, 1    | Beurre et sauge · Tomate et basilic · Crème et parmesan (+2,00)             |
| Pâtes fraîches         | Protéine | no, max 1 | Poulet (+5,00) · Crevettes (+8,00)                                          |
| Saumon grillé          | Cuisson  | yes, 1    | Mi-cuit · À point · Bien cuit                                               |
| Steak frites (special) | Cuisson  | yes, 1    | Bleu · Saignant · À point · Bien cuit                                       |
| Salade César           | Protéine | no, max 1 | Poulet (+5,00) · Saumon (+8,00)                                             |
| Café                   | Lait     | no, max 1 | Aucun · Lait · Crème · Avoine (+0,75)                                       |
| Tous les plats         | Note     | no        | Texte libre 120 caractères                                                  |

Allergen-bearing modifiers: Croutons (wheat), Parmesan (milk), Beurre (milk), Crème (milk), Avoine (may contain wheat), Bacon (sulphites — assumed), Crevettes (crustaceans), Sauce César (fish, eggs, milk).

### 3.4 Cocktails (10)

|   # | Name                 |   Price | Cost | Notes                                   |
| --: | -------------------- | ------: | ---: | --------------------------------------- |
|   1 | Orme Spritz          | 16,00 $ | 4,20 | Aperol, crémant, soda, orange           |
|   2 | Vieux Carré          | 17,00 $ | 5,10 | Rye, cognac, vermouth, Bénédictine      |
|   3 | Negroni de la Maison | 16,00 $ | 4,50 | Gin, Campari, vermouth rouge            |
|   4 | Érable vieilli       | 18,00 $ | 5,40 | Canadian whisky, maple, bitters, orange |
|   5 | Pisco Sour           | 15,00 $ | 4,00 | Pisco, citron, sirop, blanc d'œuf       |
|   6 | Espresso Martini     | 16,00 $ | 4,30 | Vodka, espresso, liqueur café           |
|   7 | Gin Tonic du Plateau | 15,00 $ | 3,60 | Gin, tonic, concombre, poivre           |
|   8 | Limonade au sureau   |  8,00 $ | 1,40 | Sans alcool                             |
|   9 | Bloody Caesar        | 15,00 $ | 4,20 | Vodka, Clamato, épices                  |
|  10 | Spritz sans alcool   |  9,00 $ | 1,60 | Sans alcool                             |

### 3.5 Wine list (80 labels — generation rules)

- 80 labels: 32 by-the-glass (also bottle), 48 bottle-only.
- Regions: Québec 8, France 28, Italy 14, Spain 6, Canada (ON/BC) 6, natural/low-intervention 18 (spread across regions).
- Types: red 38, white 26, sparkling 10, rosé 4, orange/skin-contact 2.
- Glass price $11–$22; bottle price $48–$180; bottle cost 28–38% of bottle price; glass cost = bottle cost ÷ 5.
- Each label: name, producer, vintage (2018–2024), region, appellation, type, glass/bottle, price, cost, tasting note FR (≤ 90 chars), tasting note EN, stock (not tracked in MVP), 86 flag (rare).
- Seed picks 5 "by the glass" defaults for the menu: a crémant, a Chablis, a Loire sauvignon, a Pinot Noir, a Languedoc red.
- Allergen note on wine list: _Contient des sulphites_ (default; enforced in QR menu).

### 3.6 Beer, cider, and non-alcoholic (8)

| Item                             |   Price | Cost |
| -------------------------------- | ------: | ---: |
| Boréale rousse (pinte)           |  9,00 $ | 2,80 |
| Microbrasserie locale (rotation) | 10,00 $ | 3,20 |
| Cidre de glace (2 oz)            |  9,00 $ | 2,60 |
| Cidre pétillant                  | 11,00 $ | 3,40 |
| Lager importée                   |  8,00 $ | 2,20 |
| Kombucha locale                  |  7,00 $ | 2,00 |
| Eau pétillante                   |  5,00 $ | 0,80 |
| Café filtre                      |  4,00 $ | 0,60 |

### 3.7 Tax, service, and tips

- Tax profile: GST 5% + QST 9.975% on all prepared food, beverages, and service. No exemptions in the pilot except documented comps.
- No automatic service charge for regular parties. For private events and parties of 8+: mandatory 18% service charge, clearly disclosed on the reservation and menu; treated as a tip under Quebec rules.
- Tip presets in Vif: 15% / 18% / 20% / Autre — equal weight, none preselected, calculated on pre-tax amount.
- Card tips entered on the Moneris terminal or in Vif, always pre-tax.
- Prices displayed before tax with _plus taxes_ on menus and public booking.

---

## 4. People and roles

| Name (fictional) | Position             | Vif role            | Section default | Notes                                  |
| ---------------- | -------------------- | ------------------- | --------------- | -------------------------------------- |
| Élise Bouchard   | Owner / GM           | `owner`             | —               | MFA required; billing; final decisions |
| Marc-Antoine Roy | Chef                 | `kitchen_manager`   | —               | Menu, 86, stations, allergens          |
| Nadia Cherif     | Sous-chef            | `kitchen`           | —               | 86, KDS expo                           |
| Lucas Beaulieu   | Cook                 | `kitchen`           | —               | Hot line                               |
| Théo Gagnon      | Cook                 | `kitchen`           | —               | Garde-manger                           |
| Awa Diallo       | Cook                 | `kitchen`           | —               | Grill                                  |
| Samuel Osei      | Cook                 | `kitchen`           | —               | Brunch                                 |
| Diego Ramírez    | Dishwasher           | `kitchen` (limited) | —               | No KDS bump; no 86                     |
| Kevin Nguyen     | Dishwasher           | `kitchen` (limited) | —               | No KDS bump; no 86                     |
| Camille Tremblay | Host                 | `host`              | —               | **Pilot champion**; super-user         |
| Julien Fortin    | Server               | `server`            | A               | 5 years; skeptical of tablets          |
| Sophie Lavoie    | Server               | `server`            | A               | Wine service lead                      |
| Marcus Bell      | Server               | `server`            | B               | Bilingual; trains new staff            |
| Léa Morin        | Server               | `server`            | B               | Brunch lead                            |
| Émile Côté       | Server               | `server`            | C               | Bar/patio                              |
| Anaïs Tremblay   | Server               | `server`            | D               | Private events; float                  |
| William Paré     | Bartender            | `bartender`         | C               | 4 years                                |
| Jade Liu         | Bartender            | `bartender`         | C               | Cocktail program                       |
| Olivier Massé    | Bartender            | `bartender`         | C               | Weekend                                |
| Diane Pelletier  | Bookkeeper (0.5 FTE) | `accountant`        | —               | QuickBooks; read-only reports          |

**Training champions:** Camille (host), Marcus (servers), Nadia (kitchen).

---

## 5. Service patterns

### 5.1 Dinner service skeleton (Tue–Thu, Fri–Sat slightly later)

| Time        | Event                                                                  |
| ----------- | ---------------------------------------------------------------------- |
| 14:00       | Manager opens; dashboards                                              |
| 14:30       | Deliveries, 86 updates                                                 |
| 16:00       | Staff meal; host prepares book                                         |
| 16:30       | Pre-shift huddle (10 min): covers, VIPs, allergies, 86s, large parties |
| 16:45       | Sections assigned; devices on; KDS logged in                           |
| 17:00       | Doors; first seating                                                   |
| 17:00–18:00 | 1st turn: 2-tops, pre-theatre                                          |
| 18:00–20:15 | Peak: full room; waitlist builds 18:15–20:00                           |
| 20:15–21:15 | 2nd turn; last seating 21:15 (Fri–Sat 21:45)                           |
| 21:30–22:30 | Desserts, digestifs, checks                                            |
| 22:30–23:30 | Close: reconcile, cash count, EOD, 86 reset review                     |

### 5.2 Reservation patterns

| Pattern               |                                                  Baseline | Notes                                      |
| --------------------- | --------------------------------------------------------: | ------------------------------------------ |
| Reservations per week |                                                       350 | 2,100 over 6 weeks                         |
| Channels              | phone 55%, Instagram DM 20%, Google Form 15%, walk-in 10% | Target: online 40% by live week 2          |
| Party mix             |             2-tops 42%, 3–4 tops 40%, 5–6 tops 12%, 7+ 6% | 7+ requires manager approval               |
| Booking lead time     |                             60% within 48 h; 25% same day | Reminder 24 h before                       |
| Seating punctuality   |   65% on time; 25% ≤ 15 min late; 10% > 15 min or no-show | Grace period 15 min                        |
| No-show rate          |                                                       12% | Target 7%                                  |
| Average duration      |                                                   105 min | Target 95 min; 2-top 80, 4-top 105, 6+ 130 |
| Peak times            |                               19:00–20:00 (35% of covers) | Pacing limits per 15 min                   |
| Cancellations         |                                   68 same-day per 6 weeks | Waitlist promotion trigger                 |

**Reservation book sample — Friday 2027-03-26 (fictional live-week date)**

| Time  | Guest              | Party | Table    | Source      | Notes                                                   |
| ----- | ------------------ | ----: | -------- | ----------- | ------------------------------------------------------- |
| 17:00 | Sophie & Marc L.   |     2 | D01      | Web         | Anniversary                                             |
| 17:15 | Jean-François R.   |     4 | D04      | Phone       | —                                                       |
| 17:30 | Ana P.             |     6 | D13      | Phone       | One gluten allergy                                      |
| 17:45 | David & Sarah K.   |     2 | D02      | Web         | First visit                                             |
| 18:00 | Famille Bouchard   |     8 | D16      | Phone       | Manager approved; 18% service charge; shellfish allergy |
| 18:00 | Lucie M.           |     4 | D07      | Web         | —                                                       |
| 18:15 | TABLE 12 VIP       |     2 | D05      | Phone       | VIP; likes table near window                            |
| 18:30 | Marc-André T.      |     4 | D10      | Google Form | —                                                       |
| 18:45 | Priya S.           |     4 | PAT02    | Web         | Patio requested                                         |
| 19:00 | —                  |     4 | D05      | Web         | —                                                       |
| 19:15 | Emily & Tom W.     |     2 | D06      | Web         | English                                                 |
| 19:30 | Nadia & Karim B.   |     4 | D14? (6) | Phone       | High chair                                              |
| 20:00 | Étienne G.         |     4 | D08      | Web         | —                                                       |
| 20:15 | Marie-Ève & Paul   |     2 | D03      | Web         | —                                                       |
| 20:45 | Roberto M.         |     4 | D12      | Phone       | —                                                       |
| 21:15 | Last seating       |     4 | D11      | Web         | —                                                       |
| 21:45 | Last seating (Fri) |     2 | D01      | Web         | —                                                       |

**Waitlist sample — Friday 19:10**

|   # | Party | Name   | Added | Quoted    | Elapsed | Status     |
| --: | ----: | ------ | ----- | --------- | ------- | ---------- |
|   1 |     3 | Alex   | 18:42 | 20–30 min | 28 min  | Ready soon |
|   2 |     2 | Kim    | 18:55 | 15–25 min | 15 min  | Waiting    |
|   3 |     4 | Sam    | 19:02 | 25–35 min | 8 min   | Waiting    |
|   4 |     2 | Jess   | 19:05 | 20–30 min | 5 min   | Waiting    |
|   5 |     5 | Jordan | 19:06 | 35–45 min | 4 min   | Waiting    |
|   6 |     2 | Pat    | 19:08 | 20–30 min | 2 min   | Waiting    |

### 5.3 86 patterns

| Time (typical) | Item                | Reason                   | Baseline detection delay |
| -------------- | ------------------- | ------------------------ | -----------------------: |
| 18:40          | Huîtres de l'Île    | Shellfish delivery short |                   10 min |
| 19:50          | Bœuf braisé         | Sold out                 |                   15 min |
| 20:30          | Tarte au sucre      | Sold out                 |                   12 min |
| 21:00          | Flétan du Groenland | Sold out                 |                    8 min |

Baseline propagation to servers: 15 min (verbal). Target with Vif: < 2 min across ordering, KDS, QR, POS.

---

## 6. Baseline metrics and dataset

### 6.1 Six-week baseline (fictional, before Vif)

| Metric               |                       Baseline | Pilot target | Measurement                        |
| -------------------- | -----------------------------: | -----------: | ---------------------------------- |
| Covers per night     | 180 (215 Fri/Sat; 145 midweek) |            — | Sessions closed                    |
| Check average        |                         $68.00 |       $70.00 | Net sales ÷ covers                 |
| Turn time            |                        105 min |       95 min | Session close − open               |
| Turns per night      |                            2.2 |          2.4 | Sessions ÷ tables in service       |
| RevPASH              |                         $26.60 |       $29.00 | Net revenue ÷ (seats × open hours) |
| No-show rate         |                            12% |           7% | No-shows ÷ reservations            |
| Wait quote error     |                        ±20 min |      ±10 min | Actual − quoted midpoint           |
| Waitlist conversion  |                            18% |          24% | Seated ÷ waitlist entries          |
| Check close time     |                         11 min |        8 min | Bill requested → paid              |
| 86 propagation       |                         15 min |        2 min | 86 entered → all channels          |
| Split bill time      |                          6 min |        3 min | Split start → all paid             |
| Online booking share |                             0% |          40% | Web reservations ÷ all             |
| Guest profiles       |                      0 (paper) |        1,200 | Guest table                        |
| Food cost            |                            31% |        29.5% | Cost ÷ net food sales              |
| Prime cost           |                            65% |          62% | (Labor + food) ÷ net sales         |
| Staff adoption       |                              — |          80% | Weekly active staff ÷ scheduled    |
| Guest rating         |                              — |        4.5/5 | Post-visit 2-question survey       |

### 6.2 Dataset totals (6 weeks, 36 dinner services + 12 brunch services)

| Entity               |                                         Count | Generation rule                                                                                                                                                       |
| -------------------- | --------------------------------------------: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Covers               |                                         7,560 | Dinner: Tue 135, Wed 145, Thu 165, Fri 215, Sat 215, Sun 155 = 1,030/week; brunch: 110 × 2 = 220/week; total 1,250/week × 6 = 7,500 + 60 private-event covers = 7,560 |
| Sales (net, pre-tax) |                                      $514,080 | 7,560 × $68.00 average                                                                                                                                                |
| Reservations         |                                         2,100 | 350/week; 2-tops 42%, 3–4 40%, 5–6 12%, 7+ 6%                                                                                                                         |
| Lost bookings        |                                           320 | 252 no-shows (12%) + 68 same-day cancellations                                                                                                                        |
| Waitlist parties     |                                         1,260 | 210/week; 18% converted = 227 seated                                                                                                                                  |
| Order items          |                                        18,000 | 7,560 covers × 2.38 items                                                                                                                                             |
| Split checks         |                                         1,100 | 14.5% of checks; 2–8 ways                                                                                                                                             |
| Voids/comps          |                                           380 | 2.1% of items; void 65%, comp 25%, discount 10%                                                                                                                       |
| Guests               |                                         1,200 | 45% repeat; 240 with ≥ 1 allergy; 80 VIP                                                                                                                              |
| Menu items           | 40 food + 10 cocktails + 80 wines + 8 beer/NA | §3                                                                                                                                                                    |
| Staff                |                                  19 + 0.5 FTE | §4                                                                                                                                                                    |
| Tables               |                        22 + counter + 6 patio | §2                                                                                                                                                                    |
| 86 events            |                                           144 | 4 per dinner service; 2 per brunch                                                                                                                                    |

### 6.3 Deterministic seed rules

- Nightly covers distributed across sessions: 2-tops 42% of parties, 3–4 tops 40%, 5–6 12%, 7+ 6%; average party size ≈ 2.7.
- Check average per party: 2-top $120–$160; 4-top $240–$320; 6+ $400–$620; log-normal noise ±15%, clamped.
- Item popularity weights by category (e.g., mains: Saumon 20%, Poulet 16%, Burger 18%, Bœuf braisé 12%, Risotto 9%, Pâtes 8%, Canard 7%, Truite 4%, Agneau 3%, Curry 3%).
- Item prices and costs from §3; taxes computed 5% + 9.975% on discounted subtotal.
- Tips: 82% card, 18% cash; card tip mean 17.5% (σ 2.5, clamped 0–25%), pre-tax.
- Split checks correlated with party size ≥ 4 and Friday/Saturday.
- Voids/comps: void reasons (_erreur de saisie_ 50%, _client a changé d'avis_ 30%, _plat froid/retard_ 20%); comps require manager and reason.
- No-show probability higher for phone reservations (14%) than web (6%) — baseline web is small; do not leak this into pilot targets.
- All timestamps generated in `America/Toronto`, stored UTC. Seed window: **Mon 2027-02-08 – Sun 2027-03-21** (6 weeks, ending the day before live week). Includes the DST transition on Sunday 2027-03-14 → verify service-day boundaries and the 23-hour day.
- RNG: `mulberry32(hash("MAISON-ORME-2026"))`; no `Math.random()`.

### 6.4 Report expectations from seed (for tests)

- Daily summary totals equal summed checks within $0.01.
- Menu engineering classes for the 3 illustrative stars (Saumon, Poulet, Bœuf braisé) are `Star`; Burger is `Plowhorse`; Tarte au sucre is `Dog`.
- Waitlist conversion = 18.0% ± 0.5 pp.
- No-show rate = 12.0% ± 0.5 pp.
- RevPASH computed over available seat-hours (exclude closed sections and patio closed dates).
- Tax totals: GST = 5% of net taxable, QST = 9.975% of net taxable (largest-remainder at check level).

---

## 7. A Friday night at Maison Orme (target state)

**Date:** Friday 2027-03-26 · 142 reservations · 14 staff on · patio open · 86: none at open.

| Time  | What happens             | Vif does                                                                                                                              | Surfaces                     |
| ----- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| 14:00 | Élise opens              | Dashboard: 142 reservations, 2 pre-marked 86s pending, 14 staff, weather 14 °C patio open; prep list for tomorrow                     | Manager web                  |
| 16:30 | Host huddle              | Sections auto-assigned A–D; pre-shift notes: 1 VIP, 2 allergies, 1 8-top, 3 birthdays                                                 | Host iPad, manager web       |
| 17:00 | Doors                    | Camille seats D01 from reservation; timer starts; tile turns ember                                                                    | Host iPad                    |
| 17:02 | Julien opens order       | Seats 2; adds 2× Orme Spritz, 1× Huîtres, 1× Tartare seat 1, 1× Croquettes seat 2; sends                                              | Server iPhone                |
| 17:02 | Kitchen                  | 2 tickets (bar, garde-manger) appear < 1 s; chime; bars start timers                                                                  | KDS bar, KDS line            |
| 18:15 | Peak                     | Waitlist 6 parties; quotes 20–35 min; suggestion: D02+D03 for party of 4 in 8 min                                                     | Host iPad                    |
| 18:42 | 8-top seated             | Famille Bouchard, D16; shellfish allergy flag on guest, order header, KDS; server confirms with guest; KDS prints allergy banner      | Host, server, KDS            |
| 19:10 | Party of 3 from waitlist | Alex seated at B01; actual wait 28 min vs quoted 20–30 → quote accuracy recorded                                                      | Host                         |
| 19:50 | Bœuf braisé 86           | Chef taps 86 on KDS/manager → all channels disabled in < 30 s; servers see *Épuisé* and substitution *(Canard confit)*                | KDS, server, QR, POS         |
| 20:40 | Mains fired              | Expo fires course 2 for D16; KDS shows 8 covers, allergy banner persists                                                              | KDS expo                     |
| 21:10 | 8-top splits by seat     | Camille opens split; server drags shared boards; 8 checks; tax to the cent; 5 card + 3 cash                                           | Server, Moneris terminals    |
| 21:25 | Moneris payment          | D16 seat 1–5 paid on V400m; each result < 5 s; Vif shows *Paiement enregistré*; official bills from Lightspeed                        | Server, terminal, Lightspeed |
| 21:40 | WAN outage (drill)       | Hub keeps tablets/KDS/printers on LAN; orders continue; SyncPill _Hors ligne_; queue grows                                            | Hub, all                     |
| 21:52 | WAN restored             | Sync completes in < 60 s; zero duplicates; SyncPill *En ligne*                                                                        | Hub, cloud                   |
| 22:30 | Last seating             | Checks close; split tender complete                                                                                                   | Server                       |
| 23:30 | Close                    | Cash count, card batch readback, variance $0.00; EOD locked; QuickBooks export queued; tomorrow's prep forecast from 6-week sales mix | Manager web                  |
| 23:45 | Élise reviews            | Shift summary: covers 214, RevPASH $28.10, turn 98 min, 86 propagation 38 s, zero lost orders; 3 insights                             | Manager web                  |

---

## 8. 15-minute demo script (for training, QA, and stakeholder demos)

> Runs in **training mode** at Maison Orme. All data is fictional. Reset before each run.

|   Min | Step             | Actor  | Action                                                                                                                   | Expected                                                                    |
| ----: | ---------------- | ------ | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
|   0–1 | Open             | Host   | Open host board on iPad                                                                                                  | Room visible, 22 tables + patio, ribbon with today's book, sync green       |
|   1–3 | Seat reservation | Host   | Tap 19:00 reservation → _Installer_ → D05 → confirm                                                                      | Tile turns ember; timer starts; audit event                                 |
|   3–5 | Take order       | Server | Open D05 → seat 1 → add Huîtres (quick add) → seat 2 → add Tartare → modifiers _sans œuf_ → note allergy egg → _Envoyer_ | Allergen confirmation appears; KDS ticket in < 1 s; cart clears; toast undo |
|   5–6 | KDS              | Cook   | Bump bar ticket; recall it; bump again                                                                                   | Age rail, sound, undo toast                                                 |
|   6–8 | 86               | Chef   | Mark _Bœuf braisé_ 86 with reason _Rupture_                                                                              | Server item disabled; QR shows _Épuisé_; propagation panel all green        |
|   8–9 | Seat walk-in     | Host   | Add party of 3 to waitlist; see quote range; seat at B01                                                                 | Quote range, actual wait recorded                                           |
|  9–11 | Split            | Server | Open check → _Diviser_ → _Par siège_ → drag shared item → 3 ways                                                         | Totals balance to $0.00; tax to the cent                                    |
| 11–13 | Pay              | Server | _Encaisser_ → tip 18% (pre-tax) → send to terminal (test mode) → approve                                                 | Tip $X.XX on pre-tax; confirmation marked non-fiscal; check closes at zero  |
| 13–14 | Dashboard        | Owner  | Open dashboard                                                                                                           | Covers, check average, turn, RevPASH update; 86 impact; CSV export          |
| 14–15 | Offline          | Host   | Toggle hub WAN off, seat a walk-in, restore                                                                              | SyncPill offline → syncing → online; no duplicate                           |

**Demo acceptance:** completes in ≤ 15 min without touching a terminal emulator's code, no console errors, French by default, EN toggle works mid-flow without losing state.

---

## 9. Seed data specification

### 9.1 Tenants, venues, users

- 1 tenant: **Groupe Orme** (`ten_orme`), plan `pilot`, region `ca-central-1`.
- 2 venues:
  - **Maison Orme** (`ven_maison_orme`) — live/training target, timezone `America/Toronto`.
  - **Maison Orme — Formation** (`ven_maison_orme_training`) — cloned config, isolated data, used by training mode.
- 1 extra demo venue in another tenant **Bistro Test** (`ten_demo`, `ven_bistro_demo`) for tenant-isolation tests only.
- Users: 20 staff from §4 + 1 owner of Bistro Test. Local dev credentials are generated by the seed script and printed once to the console; never committed. Emails use `@maison-orme.example` (reserved `.example` TLD).
- Roles per §4. MFA: enabled for Élise only in seed; TOTP secret generated for local testing.

### 9.2 Floors

- Salle: sections A (Façade) and B (Arrière), 16 tables per §2.3, coordinates above.
- Bar: section C, B01–B04 (high-top, 4 each) + B00 counter (bar, 8) in a 2×2 grid + counter along the top.
- Privé: section D, P01 (8) and P02 (4) joined by a joinable relation.
- Terrasse: section C, PAT01–PAT06 (4 each) in 2 rows of 3, joinable pairs PAT01↔PAT02, PAT05↔PAT06.
- Floor versions: v1 published for all; Salle also has a v2 draft with D16 moved 40 px right (for editor tests).

### 9.3 Menus

- 3 menus (Dîner, Brunch, Boissons), version 1 published, version 2 draft for Dîner with one price change (Saumon 34 → 36) to test drafts.
- 40 food items, 10 cocktails, 80 wines, 8 beer/NA per §3.
- 10 modifier groups, 29 options (per §3.3).
- Allergen matrix complete for all 40 food items; 2 items intentionally marked _varies_ (Soupe du jour, Sorbet du jour) to test the "ask your server" state.
- Stations: `bar`, `garde-manger` (cold), `chaud` (hot line), `grill`, `pâtisserie`, `pass` (expo).
- Station routing: entrées cold → garde-manger; soups/risotto/pâtes → chaud; meats/fish → grill; desserts → pâtisserie; drinks → bar.

### 9.4 Guests and reservations

- 1,200 guest profiles: 240 with allergy (shellfish 35, gluten/wheat 60, dairy 45, nuts 30, egg 25, soy 15, other 30; some overlap), 80 VIP, 540 repeat, 60 with consent for marketing (email 40, SMS 20), 12 with no consent.
- 12 named recurring guests for demos, including:
  - **Camille & Luc Bertrand** — VIP, 14 visits, shellfish (severe), prefers D05/D04, anniversary in April.
  - **Priya Sharma** — 3 visits, vegetarian, patio lover.
  - **David & Sarah Kim** — first visit via web.
  - **Famille Bouchard** — 8-top, shellfish (mild), 18% service charge, prefers D16.
- Reservation history: 2,100 over 6 weeks; today's book: 142 covers across 38 reservations (see §5.2 sample + generated remainder).
- Waitlist history: 1,260; today live: 6 parties per §5.2 (seeded at 19:10 state).
- No-show history: 252; late cancels: 68.

### 9.5 Orders, checks, payments, KDS, 86, audit

- 18,000 historical order items across 6 weeks; 1,100 split checks; 380 voids/comps with reasons; 144 86 events.
- Payments: 82% card (Moneris sandbox references), 18% cash; tips pre-tax; settlement batches daily.
- Fiscal documents: 7,560 (one per closed check) referenced to the certified POS with payload hashes; **seed placeholders only** — no real fiscal numbers.
- KDS tickets: last 30 days retained for demo; today's board empty at open.
- Audit events: seeded for role changes, price changes, voids, comps, 86s, settings.
- Integrations: Lightspeed `connected` (sandbox), Moneris `connected` (sandbox), Twilio/Postmark `connected` in staging only, QuickBooks `connected`.
- Feature flags: `training_mode` on for training venue, `public_booking` on, `moneris_direct` off, `google_reserve` off, `delivery` off.

### 9.6 Reset behavior

The fictional Maison Orme demo seed is opt-in (`pnpm db:reset:demo` / `pnpm db:seed:demo`; plain `pnpm db:reset`/`pnpm db:seed` apply only the safe baseline). `pnpm db:seed:demo` is idempotent by natural keys; `pnpm db:reset:demo` rebuilds and seeds the demo dataset, including the training venue's book + live waitlist + open checks (5 open tables D04, D07, D13, PAT02, B01) so a demo can start mid-service.

---

## 10. Pilot rollout at Maison Orme (fictional)

| Phase                | Dates                             | What happens                                                                                     | Exit                                          |
| -------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------- |
| Validation           | Dec 14–25, 2026 (W1–2)            | Lightspeed/Moneris verification, staff interviews, menu costing workshop, allergen matrix review | Signed integration feasibility + menu costs   |
| Build                | Dec 28, 2026–Feb 26, 2027 (W3–11) | Steps 008–027                                                                                    | All internal acceptance passes                |
| Hardening + Training | Mar 1–12, 2027 (W12–13)           | Steps 028–033; Camille/Marcus/Nadia train; 2 sessions; runbooks                                  | Staff can complete flows in < 30 min          |
| Shadow               | Mar 15–19, 2027 (W14)             | Vif runs alongside paper/POS for 3 services (Tue, Fri, Sat); no guest-facing dependency          | 3 shadow services, variance < $0.01, no P0/P1 |
| Go-live              | Tue Mar 23, 2027 (W15)            | On-site support first 3 services                                                                 | 5 consecutive services, zero lost orders      |
| Live                 | Mar 23–Apr 4, 2027                | 2 weeks; daily standup; weekly review                                                            | 10 services; targets measured                 |
| Evaluate             | Apr 5–9, 2027 (W17)               | Report, staff/guest feedback, scale decision                                                     | Go/no-go for 3–5 venues                       |

**Go-live hardware checklist**

- [ ] Mac mini hub in office, wired to router, UPS, LTE backup modem.
- [ ] 3 iPads: host (10.9), server (mini), KDS hot line (10.9); 4th iPad for expo/backup.
- [ ] Mounts, chargers, cables, spare receipt paper.
- [ ] Moneris: 2× V400m + 1× Desk/5000 paired; spare battery; standalone fallback trained.
- [ ] Lightspeed K-Series: menu, tax, tables mapped; certified SRS bill printing confirmed.
- [ ] Printers: Epson TM-m30III at pass, Star TSP143 at hot line as fallback.
- [ ] Additional AP near back corner; VLAN for POS/payments; Wi-Fi survey.
- [ ] Training mode reset; production seeded with real menu/floor/staff (not historical demo data).

---

## 11. Service scripts (French-first)

### 11.1 Allergy confirmation (server)

> _« Bonsoir, je vois que vous avez une allergie aux crustacés. Je vais confirmer avec la cuisine que votre plat n'en contient pas et qu'il n'y a pas de contact croisé. »_
> Then check the KDS note, inform the pass, and confirm back: _« C'est confirmé, votre assiette sera préparée sans crustacés et avec les précautions nécessaires. »_

### 11.2 Wait quote (host)

> _« Pour un party de trois, je peux vous installer dans environ 20 à 30 minutes. Je vous envoie un texto dès que votre table est prête. »_
> If the wait exceeds 45 minutes: _« L'attente est plus longue que prévu. Je peux vous proposer le bar tout de suite, ou vous écrire dès qu'une table se libère. »_

### 11.3 86 substitution (server)

> _« Je suis désolé, le bœuf braisé vient de partir. Le canard confit est dans le même esprit — ou je peux vous suggérer l'épaule d'agneau. »_

### 11.4 Split check (server)

> _« Je peux séparer l'addition par personne. Voulez-vous que je répartisse les plats partagés également ? »_

### 11.5 Payment (server)

> _« Je vais envoyer le montant au terminal. Les pourboires suggérés sont calculés avant les taxes, et vous pouvez entrer un montant personnalisé. »_
> After payment: _« C'est payé. La facture officielle est émise par notre système de caisse. »_

### 11.6 No-show call (host, after 15 min)

> _« Bonsoir, ici Camille de Maison Orme. Nous avons une réservation pour 19 h 30 et votre table est prête. Est-ce que vous serez avec nous bientôt ? »_

---

## 12. Test scenarios tied to acceptance

|   # | Scenario                         | Key assertions                                           | Acceptance area      |
| --: | -------------------------------- | -------------------------------------------------------- | -------------------- |
|   1 | Friday dinner service end-to-end | 214 covers simulated; zero lost orders; totals reconcile | E2E, reports         |
|   2 | Seat reservation + walk-in       | No duplicate sessions; waitlist actual recorded          | Floor, waitlist      |
|   3 | Order by seat + course           | Items routed to correct stations; seat preserved         | Ordering, KDS        |
|   4 | Allergy from profile to KDS      | Banner persists until bump; confirmation required        | CRM, KDS             |
|   5 | 86 propagation                   | All channels < 2 min; existing orders unaffected         | 86                   |
|   6 | Split 8-top by seat              | Sum equals total to the cent; tax largest-remainder      | Checks               |
|   7 | Split tender (2 cards + cash)    | Balance reaches zero; no double-charge on retry          | Payments             |
|   8 | Tip neutrality                   | No preset selected; pre-tax basis shown                  | Payments, compliance |
|   9 | 30-min WAN outage                | Orders continue; sync no duplicates                      | Offline, hub         |
|  10 | Hub restart mid-service          | Local state recovers; tablets reconnect                  | Reliability          |
|  11 | Printer failure                  | Fallback to KDS; alert raised                            | Printing             |
|  12 | Terminal offline/timeout         | No blind retry; status check path                        | Payments             |
|  13 | No-show + waitlist promotion     | Grace period; SMS; metrics update                        | Reservations         |
|  14 | Guest merge                      | History and consent preserved                            | CRM                  |
|  15 | Public booking FR/EN             | Confirmation, double-booking prevented                   | Public               |
|  16 | Menu publish                     | FR/EN validation; POS/QR update                          | Menu                 |
|  17 | Void/comp approval               | Manager PIN + reason + audit                             | RBAC, checks         |
|  18 | Tenant isolation                 | Bistro Test cannot read Orme data                        | Security             |
|  19 | French typography                | Prices `24,00 $`, `17 h 30`, +30% layout                 | i18n, a11y           |
|  20 | Training reset                   | Demo state restored; no real SMS/payments                | Training             |

---

## 13. Pilot risks specific to Maison Orme

| Risk                                            | Mitigation                                                                                                             |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Lightspeed API access/certification not granted | Validate Week 1; fallback Auphan/Maitre'D; manual check opening last resort                                            |
| Moneris terminal firmware or pairing issues     | Test cloud and direct; spare terminal; standalone fallback runbook                                                     |
| Back-corner Wi-Fi dead zone                     | Extra AP, wired KDS, hub, LTE backup                                                                                   |
| Staff resistance (Julien, long-tenured)         | Champion Camille; shadow mode; French UI; on-site support; show personal benefit (fewer trips, bigger tips visibility) |
| Menu/allergen data quality                      | Chef validation workshop; 14-allergen matrix review; _varies_ items flagged                                            |
| Small kitchen, no KDS history                   | Station routing defaults; printer fallback; expo training                                                              |
| Patio weather volatility                        | One-tap weather close; waitlist recompute; re-seat suggestions                                                         |
| 8-top split bottleneck                          | Pre-split during dessert; Moneris multiple terminals; target < 3 min                                                   |
| No-show policy pushback                         | Reminders + deposits only for 8+ in V1; measure before expanding                                                       |
| Data privacy (Law 25)                           | PIA before go-live; minimization; consent; Canadian region                                                             |

---

_Maison Orme is a sandbox. If a detail conflicts with `PLAN.md` or `DESIGN.md`, those files win; update this file to match._
