// =========================================================================
// CUSTOM OVERCOOKED! 2 GLOSSY VECTOR RECIPE ART, 18-LEVEL WORLD CATALOG &
// BESPOKE 16:9 SCENIC CONSOLE LEVEL ILLUSTRATIONS (3D-Engine Palette Matched!)
// =========================================================================

export const WORLDS = [
  { id: 'all',         code: 'ALL', name: 'All 18 Kitchens', icon: '🗺️' },
  { id: 'bistro',      code: 'W1',  name: 'Onion Bistro',    icon: '🍲' },
  { id: 'coastal',     code: 'W2',  name: 'Coastal Harbor',  icon: '🍔' },
  { id: 'dojo',        code: 'W3',  name: 'Sushi Dojo',      icon: '🍣' },
  { id: 'trattoria',   code: 'W4',  name: 'Trattoria',       icon: '🍝' },
  { id: 'nightmarket', code: 'W5',  name: 'Night Market',    icon: '🏮' },
  { id: 'banquet',     code: 'W6',  name: 'Royal Banquet',   icon: '👑' },
];

export const KITCHEN_CATALOG = [
  // World 1: Onion Kingdom Bistro
  { id: 'bistro',          code: '1-1', world: 'bistro',      layout: 'classic',      gear: '3 POTS',          name: 'Onion Kingdom Bistro',  desc: 'Classic open bistro kitchen with 3 soup pots & crisp salads.',      recipePreview: 'onion_soup',      recipes: ['onion_soup', 'tomato_soup', 'salad'],                 s2: [180, 320, 480], s3: [240, 420, 620] },
  { id: 'soup_express',    code: '1-2', world: 'bistro',      layout: 'four_pots',    gear: '4 POTS',          name: 'Broth Street Express',  desc: 'Quad-burner soup rush — boil all 3 soup flavors at top speed.',     recipePreview: 'tomato_soup',     recipes: ['onion_soup', 'tomato_soup', 'mushroom_soup'],         s2: [200, 350, 520], s3: [270, 460, 680] },
  { id: 'salad_courtyard', code: '1-3', world: 'bistro',      layout: 'island',       gear: '2 POTS · ISLAND', name: 'Garden Courtyard',      desc: 'Central butcher-block prep island for fast salad & soup relay.',    recipePreview: 'salad',           recipes: ['salad', 'tomato_soup', 'onion_soup'],                 s2: [190, 340, 500], s3: [260, 450, 650] },
  // World 2: Coastal Harbor
  { id: 'split_throw',     code: '2-1', world: 'coastal',     layout: 'chasm',        gear: '2 POTS · 2 PANS', name: 'Throw Pass Kitchen',    desc: 'Divided harbor gap! Launch ingredients across the chasm to team.',  recipePreview: 'deluxe_burger',   recipes: ['deluxe_burger', 'plain_burger', 'onion_soup'],        s2: [180, 320, 480], s3: [240, 430, 640] },
  { id: 'pier_grill',      code: '2-2', world: 'coastal',     layout: 'grill_row',    gear: '3 FRY PANS',      name: 'Harbor Burger Pier',    desc: 'Sizzling triple-skillet dock serving Classic & Deluxe Burgers.',    recipePreview: 'plain_burger',    recipes: ['plain_burger', 'deluxe_burger', 'salad'],             s2: [200, 350, 520], s3: [270, 460, 680] },
  { id: 'twin_islands',    code: '2-3', world: 'coastal',     layout: 'twin_chasm',   gear: '2 POTS · 2 PANS', name: 'Twin Pier Islands',     desc: 'Double pass counters & wide harbor throw lanes over deep water.',   recipePreview: 'deluxe_burger',   recipes: ['deluxe_burger', 'tomato_soup', 'salad'],              s2: [190, 340, 510], s3: [260, 450, 660] },
  // World 3: Kyoto Sushi Dojo
  { id: 'dojo_roll',       code: '3-1', world: 'dojo',        layout: 'sushi_bar',    gear: '3 RICE POTS',     name: 'Kyoto Sushi Counter',   desc: 'Steam rice in pots, slice salmon & cucumber, roll crisp nori.',     recipePreview: 'fish_sushi',      recipes: ['fish_sushi', 'cucumber_sushi'],                       s2: [200, 360, 540], s3: [280, 480, 700] },
  { id: 'tea_house',       code: '3-2', world: 'dojo',        layout: 'chasm',        gear: '3 POTS · GAP',    name: 'Bamboo Tea House',      desc: 'Zen split koi-pond pass combining fresh sushi rolls & hot soups.',  recipePreview: 'cucumber_sushi',  recipes: ['cucumber_sushi', 'fish_sushi', 'mushroom_soup'],      s2: [200, 360, 540], s3: [280, 490, 720] },
  { id: 'shogun_kitchen',  code: '3-3', world: 'dojo',        layout: 'grill_row',    gear: '2 POTS · 2 PANS', name: "Shogun's Iron Kitchen", desc: 'High-heat iron dojo: twin rice boilers & twin seared burger pans.', recipePreview: 'fish_sushi',      recipes: ['fish_sushi', 'deluxe_burger', 'cucumber_sushi'],      s2: [210, 380, 560], s3: [290, 500, 740] },
  // World 4: Italian Trattoria
  { id: 'pasta_alley',     code: '4-1', world: 'trattoria',   layout: 'pasta_bar',    gear: '2 POTS · 2 PANS', name: 'Trattoria Pasta Bar',   desc: 'Boil golden pasta while searing rich Bolognese & mushroom sauces.', recipePreview: 'bolognese_pasta', recipes: ['bolognese_pasta', 'mushroom_pasta'],                  s2: [210, 370, 550], s3: [290, 500, 730] },
  { id: 'pizza_oven',      code: '4-2', world: 'trattoria',   layout: 'island',       gear: '2 POTS · 2 PANS', name: 'Little Italy Courtyard',desc: 'Tuscan courtyard island juggling pasta, crisp salads & tomato soup.',recipePreview: 'mushroom_pasta', recipes: ['mushroom_pasta', 'salad', 'tomato_soup'],             s2: [210, 380, 560], s3: [290, 510, 750] },
  { id: 'vesuvio_pass',    code: '4-3', world: 'trattoria',   layout: 'canyon',       gear: '2 POTS · 2 PANS', name: 'Vesuvio Throw Pass',    desc: 'Hurl pasta & fresh produce across a dramatic Tuscan canyon gap.',   recipePreview: 'bolognese_pasta', recipes: ['bolognese_pasta', 'mushroom_pasta', 'tomato_soup'],   s2: [210, 380, 560], s3: [290, 500, 740] },
  // World 5: Neon Night Market
  { id: 'neon_alley',      code: '5-1', world: 'nightmarket', layout: 'four_pots',    gear: '4 POTS · 2 PANS', name: 'Neon Wok Alley',        desc: 'Midnight neon hustle with 4 boiling pots & 2 sizzling sauce pans.', recipePreview: 'mushroom_soup',   recipes: ['mushroom_soup', 'bolognese_pasta', 'mushroom_pasta'], s2: [220, 400, 590], s3: [310, 530, 780] },
  { id: 'street_grill',    code: '5-2', world: 'nightmarket', layout: 'grill_row',    gear: '2 POTS · 3 PANS', name: 'Midnight Grill & Roll', desc: 'Electric late-night rush: salmon sushi, deluxe burgers & salads.',  recipePreview: 'deluxe_burger',   recipes: ['deluxe_burger', 'fish_sushi', 'salad'],               s2: [230, 410, 610], s3: [320, 550, 810] },
  { id: 'sky_bridge',      code: '5-3', world: 'nightmarket', layout: 'skybridge',    gear: '2 POTS · 2 PANS', name: 'Skybridge Throwway',    desc: 'Tight neon center catwalk flanked by twin glowing throw chasms.',   recipePreview: 'fish_sushi',      recipes: ['fish_sushi', 'cucumber_sushi', 'plain_burger'],       s2: [210, 380, 560], s3: [290, 500, 740] },
  // World 6: Grand Royal Banquet
  { id: 'grand_rush',      code: '6-1', world: 'banquet',     layout: 'banquet',      gear: '3 POTS · 2 PANS', name: 'Grand Banquet Rush',    desc: 'Royal kitchen overdrive serving soups, deluxe burgers & salads.',   recipePreview: 'deluxe_burger',   recipes: ['deluxe_burger', 'onion_soup', 'salad'],               s2: [220, 380, 560], s3: [300, 500, 740] },
  { id: 'king_feast',      code: '6-2', world: 'banquet',     layout: 'banquet',      gear: '4 POTS · 2 PANS', name: "Onion King's Feast",    desc: 'Feed the royal court: bubbling soups, fresh pasta & Kyoto sushi.',  recipePreview: 'bolognese_pasta', recipes: ['bolognese_pasta', 'fish_sushi', 'tomato_soup'],       s2: [240, 420, 620], s3: [330, 560, 820] },
  { id: 'master_chaos',    code: '6-3', world: 'banquet',     layout: 'finale',       gear: '3 POTS · 3 PANS', name: 'Master Chef Finale',    desc: 'Ultimate 8-recipe gauntlet — 6 roaring burners & maximum chaos!',   recipePreview: 'mushroom_pasta',  recipes: ['mushroom_pasta', 'deluxe_burger', 'fish_sushi'],      s2: [260, 460, 680], s3: [360, 620, 900] },
];

// =========================================================================
// BESPOKE 16:9 SCENIC CONSOLE LEVEL PREVIEW ARTWORK (Matches 3D Engine!)
// Each level renders its own themed walls, sunset/neon windows, glossy
// checkered floor with live reflection shimmer, kitchen layout & chefs!
// =========================================================================
const THEME_PALETTES = {
  bistro:      { wall: '#462b18', wallDark: '#26150a', tileA: '#c9ae88', tileB: '#7d5638', skyTop: '#3b2454', skyBot: '#f59e0b', accent: '#f59e0b', glow: '#fbbf24' },
  coastal:     { wall: '#173c4a', wallDark: '#0b222b', tileA: '#b6d7d4', tileB: '#4e7e82', skyTop: '#0c4a6e', skyBot: '#38bdf8', accent: '#38bdf8', glow: '#7dd3fc' },
  dojo:        { wall: '#591919', wallDark: '#2b0a0a', tileA: '#cbb584', tileB: '#7e6036', skyTop: '#450a0a', skyBot: '#fb923c', accent: '#ef4444', glow: '#fca5a5' },
  trattoria:   { wall: '#3c4a2a', wallDark: '#1e2614', tileA: '#cfab8c', tileB: '#8e482e', skyTop: '#431407', skyBot: '#f59e0b', accent: '#ea580c', glow: '#fdba74' },
  nightmarket: { wall: '#221736', wallDark: '#110a1f', tileA: '#7e8fa3', tileB: '#334155', skyTop: '#0f172a', skyBot: '#c026d3', accent: '#e879f9', glow: '#38bdf8' },
  banquet:     { wall: '#4a1821', wallDark: '#24090e', tileA: '#d2ba8a', tileB: '#6d2e39', skyTop: '#31102f', skyBot: '#eab308', accent: '#facc15', glow: '#fef08a' },
};

export function levelSceneSVG(k) {
  const p = THEME_PALETTES[k.world] || THEME_PALETTES.bistro;
  const uid = `lvl_${k.id}`;

  // Perspective checkered floor tiles + mirror sheen overlay
  let floorTiles = '';
  const rows = 4, cols = 8;
  for (let r = 0; r < rows; r++) {
    const y0 = 104 + r * 22;
    const h = 22;
    for (let c = 0; c < cols; c++) {
      const col = (r + c) % 2 === 0 ? p.tileA : p.tileB;
      floorTiles += `<rect x="${c * 43}" y="${y0}" width="43" height="${h}" fill="${col}" stroke="rgba(18,10,5,0.45)" stroke-width="1"/>`;
    }
  }

  // World-specific back-wall details (windows, lanterns, neon signs, chandeliers!)
  let wallDecor = '';
  if (k.world === 'nightmarket') {
    wallDecor = `
      <rect x="28" y="16" width="84" height="44" fill="#160f29" stroke="#e879f9" stroke-width="2.5"/>
      <text x="70" y="45" text-anchor="middle" fill="#f0abfc" font-size="16" font-weight="800" font-family="sans-serif">WOK 24H</text>
      <rect x="228" y="16" width="84" height="44" fill="#0d1b2e" stroke="#38bdf8" stroke-width="2.5"/>
      <text x="270" y="45" text-anchor="middle" fill="#7dd3fc" font-size="16" font-weight="800" font-family="sans-serif">RAMEN</text>
      <circle cx="170" cy="24" r="12" fill="#f43f5e" stroke="#1e1b4b" stroke-width="2"/>
      <line x1="170" y1="0" x2="170" y2="12" stroke="#94a3b8" stroke-width="2"/>
    `;
  } else if (k.world === 'dojo') {
    wallDecor = `
      <rect x="34" y="16" width="76" height="50" fill="#fef3c7" stroke="#3b0d0d" stroke-width="3"/>
      <line x1="72" y1="16" x2="72" y2="66" stroke="#3b0d0d" stroke-width="2"/>
      <line x1="34" y1="41" x2="110" y2="41" stroke="#3b0d0d" stroke-width="2"/>
      <rect x="230" y="16" width="76" height="50" fill="#fef3c7" stroke="#3b0d0d" stroke-width="3"/>
      <line x1="268" y1="16" x2="268" y2="66" stroke="#3b0d0d" stroke-width="2"/>
      <line x1="230" y1="41" x2="306" y2="41" stroke="#3b0d0d" stroke-width="2"/>
      <ellipse cx="145" cy="30" rx="11" ry="15" fill="#dc2626" stroke="#290909" stroke-width="2"/>
      <ellipse cx="195" cy="30" rx="11" ry="15" fill="#dc2626" stroke="#290909" stroke-width="2"/>
    `;
  } else if (k.world === 'banquet') {
    wallDecor = `
      <rect x="36" y="14" width="68" height="54" fill="url(#${uid}_sky)" stroke="#facc15" stroke-width="3"/>
      <rect x="236" y="14" width="68" height="54" fill="url(#${uid}_sky)" stroke="#facc15" stroke-width="3"/>
      <line x1="170" y1="0" x2="170" y2="26" stroke="#facc15" stroke-width="3"/>
      <path d="M132 30 Q170 46 208 30" fill="none" stroke="#facc15" stroke-width="3.5"/>
      <circle cx="136" cy="27" r="6" fill="#fef08a"/><circle cx="170" cy="34" r="7" fill="#fef08a"/><circle cx="204" cy="27" r="6" fill="#fef08a"/>
    `;
  } else {
    // Bistro / Coastal / Trattoria: Sunset windows + hanging copper pans + range hood!
    wallDecor = `
      <rect x="32" y="14" width="78" height="48" fill="url(#${uid}_sky)" stroke="#5c3416" stroke-width="3.5"/>
      <line x1="71" y1="14" x2="71" y2="62" stroke="#5c3416" stroke-width="2.2"/>
      <line x1="32" y1="38" x2="110" y2="38" stroke="#5c3416" stroke-width="2.2"/>
      <rect x="230" y="14" width="78" height="48" fill="url(#${uid}_sky)" stroke="#5c3416" stroke-width="3.5"/>
      <line x1="269" y1="14" x2="269" y2="62" stroke="#5c3416" stroke-width="2.2"/>
      <line x1="230" y1="38" x2="308" y2="38" stroke="#5c3416" stroke-width="2.2"/>
      <polygon points="134,34 206,34 192,10 148,10" fill="#cbd5e1" stroke="#334155" stroke-width="2.2"/>
      <rect x="138" y="34" width="64" height="4" fill="#fde68a"/>
      <line x1="20" y1="74" x2="320" y2="74" stroke="#d97706" stroke-width="2.5"/>
      <circle cx="48" cy="84" r="7" fill="#d97706" stroke="#3b1d0b" stroke-width="1.6"/>
      <circle cx="292" cy="84" r="7" fill="#d97706" stroke="#3b1d0b" stroke-width="1.6"/>
    `;
  }

  // Level-specific layout centerpiece (Chasms, Islands, 4 Pots, Grill Row, Skybridge, Finale!)
  let layoutArt = '';
  const drawPot = (x, y, broth = '#f59e0b') => `
    <rect x="${x - 13}" y="${y - 11}" width="26" height="17" fill="#cbd5e1" stroke="#1e293b" stroke-width="2"/>
    <ellipse cx="${x}" cy="${y - 11}" rx="13" ry="4.5" fill="${broth}" stroke="#1e293b" stroke-width="1.8"/>
    <path d="M${x - 4} ${y - 18} Q${x - 6} ${y - 25} ${x - 2} ${y - 29} M${x + 4} ${y - 17} Q${x + 2} ${y - 24} ${x + 6} ${y - 28}" fill="none" stroke="#fff" stroke-width="1.8" opacity="0.7" stroke-linecap="round"/>
  `;
  const drawPan = (x, y) => `
    <ellipse cx="${x}" cy="${y - 2}" rx="15" ry="6" fill="#1e293b" stroke="#0f172a" stroke-width="2"/>
    <ellipse cx="${x}" cy="${y - 3}" rx="8.5" ry="3.8" fill="#7c2d12"/>
    <line x1="${x + 14}" y1="${y - 2}" x2="${x + 25}" y2="${y + 2}" stroke="#78350f" stroke-width="3.5" stroke-linecap="round"/>
  `;
  const drawChef = (x, y, color) => `
    <ellipse cx="${x}" cy="${y + 24}" rx="13" ry="4.5" fill="rgba(0,0,0,0.45)"/>
    <ellipse cx="${x}" cy="${y + 23}" rx="12" ry="4" fill="none" stroke="${color}" stroke-width="2.2"/>
    <rect x="${x - 9}" y="${y + 4}" width="18" height="18" fill="#f1f5f9" stroke="#1e293b" stroke-width="2"/>
    <rect x="${x - 9}" y="${y + 12}" width="18" height="9" fill="${color}"/>
    <circle cx="${x}" cy="${y - 2}" r="9" fill="#f3c198" stroke="#1e293b" stroke-width="2"/>
    <circle cx="${x - 3}" cy="${y - 3}" r="1.4" fill="#0f172a"/><circle cx="${x + 3}" cy="${y - 3}" r="1.4" fill="#0f172a"/>
    <path d="M${x - 9} ${y - 10} C${x - 12} ${y - 21} ${x + 12} ${y - 21} ${x + 9} ${y - 10} Z" fill="#ffffff" stroke="#1e293b" stroke-width="2"/>
    <rect x="${x - 9}" y="${y - 11}" width="18" height="3.5" fill="${color}"/>
  `;

  if (k.layout === 'chasm' || k.layout === 'canyon' || k.layout === 'twin_chasm') {
    const gapColor = k.layout === 'canyon' ? '#7c2d12' : '#081526';
    const rimColor = k.layout === 'canyon' ? '#f97316' : '#facc15';
    layoutArt = `
      <rect x="148" y="102" width="44" height="90" fill="${gapColor}"/>
      <rect x="148" y="102" width="5" height="90" fill="${rimColor}" opacity="0.8"/>
      <rect x="187" y="102" width="5" height="90" fill="${rimColor}" opacity="0.8"/>
      <rect x="16" y="88" width="124" height="24" fill="#a8703b" stroke="#2a1a0e" stroke-width="2.2"/>
      <rect x="200" y="88" width="124" height="24" fill="#334155" stroke="#0f172a" stroke-width="2.2"/>
      ${drawPot(235, 92, '#f59e0b')}${drawPan(285, 93)}
      <path d="M98 134 Q170 76 242 128" fill="none" stroke="#fde047" stroke-width="3" stroke-dasharray="6,5"/>
      <circle cx="170" cy="100" r="7" fill="#ef4444" stroke="#2a1a0e" stroke-width="2"/>
      ${drawChef(88, 134, '#38bdf8')}${drawChef(252, 134, '#fb7185')}
    `;
  } else if (k.layout === 'skybridge') {
    layoutArt = `
      <rect x="92" y="102" width="38" height="90" fill="#090d1a"/>
      <rect x="210" y="102" width="38" height="90" fill="#090d1a"/>
      <rect x="130" y="114" width="80" height="28" fill="#475569" stroke="#38bdf8" stroke-width="2.5"/>
      <rect x="16" y="88" width="76" height="24" fill="#334155" stroke="#e879f9" stroke-width="2"/>
      <rect x="248" y="88" width="76" height="24" fill="#334155" stroke="#38bdf8" stroke-width="2"/>
      ${drawPot(54, 92, '#e879f9')}${drawPan(286, 93)}
      <path d="M62 128 Q112 88 158 124" fill="none" stroke="#38bdf8" stroke-width="2.8" stroke-dasharray="5,4"/>
      ${drawChef(52, 134, '#38bdf8')}${drawChef(170, 132, '#4ade80')}${drawChef(286, 134, '#fb7185')}
    `;
  } else if (k.layout === 'island') {
    layoutArt = `
      <rect x="24" y="86" width="292" height="22" fill="#334155" stroke="#0f172a" stroke-width="2.2"/>
      ${drawPot(85, 90, '#dc2626')}${drawPot(255, 90, '#f59e0b')}
      <rect x="108" y="124" width="124" height="32" fill="#b57e46" stroke="#2a1a0e" stroke-width="2.5"/>
      <rect x="128" y="128" width="32" height="16" fill="#fde68a" stroke="#78350f" stroke-width="1.5"/>
      <circle cx="195" cy="136" r="8" fill="#22c55e" stroke="#14532d" stroke-width="1.8"/>
      ${drawChef(68, 132, '#38bdf8')}${drawChef(274, 132, '#fb7185')}
    `;
  } else if (k.layout === 'four_pots' || k.layout === 'finale') {
    layoutArt = `
      <rect x="20" y="86" width="300" height="24" fill="#334155" stroke="#0f172a" stroke-width="2.2"/>
      <rect x="44" y="102" width="252" height="5" fill="#f97316" opacity="0.85"/>
      ${drawPot(70, 90, '#f59e0b')}${drawPot(135, 90, '#dc2626')}${drawPot(205, 90, '#a88360')}
      ${k.layout === 'finale' ? drawPan(270, 93) : drawPot(270, 90, '#fde047')}
      ${drawChef(104, 136, '#38bdf8')}${drawChef(170, 142, '#4ade80')}${drawChef(236, 136, '#fb7185')}
    `;
  } else if (k.layout === 'grill_row') {
    layoutArt = `
      <rect x="24" y="86" width="292" height="24" fill="#334155" stroke="#0f172a" stroke-width="2.2"/>
      <rect x="60" y="102" width="220" height="5" fill="#ef4444" opacity="0.85"/>
      ${drawPan(92, 92)}${drawPan(170, 92)}${drawPan(248, 92)}
      ${drawChef(118, 136, '#38bdf8')}${drawChef(224, 136, '#fb7185')}
    `;
  } else {
    // Classic / Sushi Bar / Pasta Bar / Banquet
    layoutArt = `
      <rect x="22" y="86" width="296" height="24" fill="#a8703b" stroke="#2a1a0e" stroke-width="2.2"/>
      <rect x="92" y="86" width="156" height="24" fill="#334155" stroke="#0f172a" stroke-width="2.2"/>
      ${drawPot(126, 90, p.accent)}${drawPot(170, 90, '#f59e0b')}${k.layout === 'pasta_bar' || k.layout === 'banquet' ? drawPan(218, 92) : drawPot(214, 90, '#dc2626')}
      ${drawChef(108, 136, '#38bdf8')}${drawChef(232, 136, '#fb7185')}
    `;
  }

  return `<svg class="level-art-svg" viewBox="0 0 340 190" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id="${uid}_wall" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${p.wallDark}"/>
        <stop offset="100%" stop-color="${p.wall}"/>
      </linearGradient>
      <linearGradient id="${uid}_sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${p.skyTop}"/>
        <stop offset="100%" stop-color="${p.skyBot}"/>
      </linearGradient>
      <linearGradient id="${uid}_refl" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${p.glow}" stop-opacity="0.28"/>
        <stop offset="55%" stop-color="#000000" stop-opacity="0.06"/>
        <stop offset="100%" stop-color="#000000" stop-opacity="0.48"/>
      </linearGradient>
      <radialGradient id="${uid}_spot" cx="50%" cy="35%" r="65%">
        <stop offset="0%" stop-color="${p.glow}" stop-opacity="0.18"/>
        <stop offset="100%" stop-color="#000000" stop-opacity="0.45"/>
      </radialGradient>
    </defs>

    <!-- Back Wall + Dado Rail -->
    <rect x="0" y="0" width="340" height="106" fill="url(#${uid}_wall)"/>
    <rect x="0" y="96" width="340" height="9" fill="#3a200e"/>
    ${wallDecor}

    <!-- Glossy Checkered Ceramic Floor + Live Reflection Sheen -->
    ${floorTiles}
    <rect x="0" y="104" width="340" height="86" fill="url(#${uid}_refl)"/>

    <!-- Level-Specific Kitchen Layout, Cookware & Chefs -->
    ${layoutArt}

    <!-- Cinematic Vignette Spotlight -->
    <rect x="0" y="0" width="340" height="190" fill="url(#${uid}_spot)"/>
  </svg>`;
}

// Thick-outlined glossy cartoon SVG illustrations for all 10 Recipes!
export function dishSVG(recipeId, size = 54) {
  const s = `width="${size}" height="${size}" viewBox="0 0 64 64"`;
  switch (recipeId) {
    case 'onion_soup':
      return `<svg ${s}>
        <ellipse cx="32" cy="40" rx="25" ry="15" fill="#f8fafc" stroke="#2a1a0e" stroke-width="3.5"/>
        <path d="M10 38 C10 54 54 54 54 38 Z" fill="#e2e8f0" stroke="#2a1a0e" stroke-width="3.5"/>
        <ellipse cx="32" cy="36" rx="20" ry="10.5" fill="#f59e0b" stroke="#92400e" stroke-width="2.5"/>
        <ellipse cx="26" cy="35" rx="6" ry="3.2" fill="none" stroke="#fef3c7" stroke-width="2.4"/>
        <ellipse cx="38" cy="37" rx="5.5" ry="2.8" fill="none" stroke="#fef08a" stroke-width="2.2"/>
        <circle cx="32" cy="33" r="3" fill="#22c55e" stroke="#14532d" stroke-width="1.5"/>
        <path d="M23 19 Q20 13 24 8 M33 17 Q30 11 34 6 M42 20 Q40 14 43 9" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity="0.85"/>
      </svg>`;

    case 'tomato_soup':
      return `<svg ${s}>
        <ellipse cx="32" cy="40" rx="25" ry="15" fill="#f8fafc" stroke="#2a1a0e" stroke-width="3.5"/>
        <path d="M10 38 C10 54 54 54 54 38 Z" fill="#e2e8f0" stroke="#2a1a0e" stroke-width="3.5"/>
        <ellipse cx="32" cy="36" rx="20" ry="10.5" fill="#dc2626" stroke="#7f1d1d" stroke-width="2.5"/>
        <path d="M22 36 C25 31 38 31 41 36 C37 40 27 40 26 35" fill="none" stroke="#fef3c7" stroke-width="2.8" stroke-linecap="round"/>
        <ellipse cx="34" cy="33" rx="4.5" ry="2.4" fill="#22c55e" stroke="#14532d" stroke-width="1.6" transform="rotate(-18 34 33)"/>
        <path d="M24 18 Q21 12 25 7 M38 18 Q35 12 39 7" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity="0.85"/>
      </svg>`;

    case 'mushroom_soup':
      return `<svg ${s}>
        <ellipse cx="32" cy="40" rx="25" ry="15" fill="#f8fafc" stroke="#2a1a0e" stroke-width="3.5"/>
        <path d="M10 38 C10 54 54 54 54 38 Z" fill="#e2e8f0" stroke="#2a1a0e" stroke-width="3.5"/>
        <ellipse cx="32" cy="36" rx="20" ry="10.5" fill="#c2a385" stroke="#5c4028" stroke-width="2.5"/>
        <path d="M21 36 A5 4 0 0 1 31 36 Z" fill="#78533a" stroke="#2a1a0e" stroke-width="1.8"/>
        <path d="M35 38 A5 4 0 0 1 45 38 Z" fill="#78533a" stroke="#2a1a0e" stroke-width="1.8"/>
        <circle cx="29" cy="33" r="2.2" fill="#22c55e"/>
        <path d="M25 18 Q22 12 26 7 M37 18 Q34 12 38 7" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity="0.85"/>
      </svg>`;

    case 'salad':
      return `<svg ${s}>
        <ellipse cx="32" cy="43" rx="24" ry="13" fill="#f8fafc" stroke="#2a1a0e" stroke-width="3.5"/>
        <circle cx="22" cy="35" r="10" fill="#22c55e" stroke="#14532d" stroke-width="2.8"/>
        <circle cx="41" cy="35" r="10" fill="#16a34a" stroke="#14532d" stroke-width="2.8"/>
        <circle cx="32" cy="30" r="11" fill="#4ade80" stroke="#14532d" stroke-width="2.8"/>
        <circle cx="24" cy="36" r="5.5" fill="#ef4444" stroke="#7f1d1d" stroke-width="2.2"/>
        <circle cx="40" cy="37" r="5.5" fill="#ef4444" stroke="#7f1d1d" stroke-width="2.2"/>
        <circle cx="33" cy="29" r="4.5" fill="#bbf7d0" stroke="#15803d" stroke-width="2"/>
      </svg>`;

    case 'plain_burger':
      return `<svg ${s}>
        <ellipse cx="32" cy="49" rx="22" ry="7" fill="#e2e8f0" stroke="#2a1a0e" stroke-width="3"/>
        <rect x="13" y="40" width="38" height="9" rx="4.5" fill="#e59a3c" stroke="#2a1a0e" stroke-width="3"/>
        <rect x="11" y="32" width="42" height="10" rx="5" fill="#7c3f1d" stroke="#2a1a0e" stroke-width="3"/>
        <polygon points="15,32 49,32 45,38 32,35 19,38" fill="#facc15" stroke="#a16207" stroke-width="1.8"/>
        <path d="M12 32 C12 14 52 14 52 32 Z" fill="#f59e0b" stroke="#2a1a0e" stroke-width="3.2"/>
        <ellipse cx="24" cy="22" rx="2.3" ry="1.2" fill="#fef3c7" transform="rotate(-18 24 22)"/>
        <ellipse cx="34" cy="20" rx="2.3" ry="1.2" fill="#fef3c7" transform="rotate(8 34 20)"/>
        <ellipse cx="42" cy="24" rx="2.3" ry="1.2" fill="#fef3c7" transform="rotate(20 42 24)"/>
      </svg>`;

    case 'deluxe_burger':
      return `<svg ${s}>
        <ellipse cx="32" cy="52" rx="23" ry="6.5" fill="#e2e8f0" stroke="#2a1a0e" stroke-width="3"/>
        <rect x="13" y="44" width="38" height="8" rx="4" fill="#e59a3c" stroke="#2a1a0e" stroke-width="3"/>
        <rect x="11" y="36" width="42" height="9" rx="4.5" fill="#7c3f1d" stroke="#2a1a0e" stroke-width="3"/>
        <path d="M10 35 Q16 30 22 35 Q28 30 34 35 Q40 30 46 35 Q51 31 54 35 L52 39 L12 39 Z" fill="#22c55e" stroke="#14532d" stroke-width="2.2"/>
        <rect x="13" y="29" width="38" height="6" rx="3" fill="#ef4444" stroke="#7f1d1d" stroke-width="2.2"/>
        <path d="M12 29 C12 11 52 11 52 29 Z" fill="#f59e0b" stroke="#2a1a0e" stroke-width="3.2"/>
        <ellipse cx="24" cy="19" rx="2.3" ry="1.2" fill="#fef3c7" transform="rotate(-18 24 19)"/>
        <ellipse cx="34" cy="17" rx="2.3" ry="1.2" fill="#fef3c7"/>
        <ellipse cx="42" cy="21" rx="2.3" ry="1.2" fill="#fef3c7" transform="rotate(20 42 21)"/>
      </svg>`;

    case 'fish_sushi':
      return `<svg ${s}>
        <ellipse cx="32" cy="47" rx="24" ry="9" fill="#f8fafc" stroke="#2a1a0e" stroke-width="3.2"/>
        <g transform="translate(-8, 2)">
          <rect x="16" y="22" width="22" height="20" rx="5" fill="#1e293b" stroke="#0f172a" stroke-width="2.8"/>
          <ellipse cx="27" cy="23" rx="11" ry="6.5" fill="#1e293b" stroke="#0f172a" stroke-width="2.8"/>
          <ellipse cx="27" cy="23" rx="8.5" ry="4.5" fill="#ffffff"/>
          <ellipse cx="27" cy="23" rx="4.5" ry="2.6" fill="#fb7185"/>
        </g>
        <g transform="translate(11, 5)">
          <rect x="16" y="22" width="22" height="20" rx="5" fill="#1e293b" stroke="#0f172a" stroke-width="2.8"/>
          <ellipse cx="27" cy="23" rx="11" ry="6.5" fill="#1e293b" stroke="#0f172a" stroke-width="2.8"/>
          <ellipse cx="27" cy="23" rx="8.5" ry="4.5" fill="#ffffff"/>
          <ellipse cx="27" cy="23" rx="4.5" ry="2.6" fill="#fb923c"/>
        </g>
      </svg>`;

    case 'cucumber_sushi':
      return `<svg ${s}>
        <ellipse cx="32" cy="47" rx="24" ry="9" fill="#f8fafc" stroke="#2a1a0e" stroke-width="3.2"/>
        <g transform="translate(-8, 2)">
          <rect x="16" y="22" width="22" height="20" rx="5" fill="#1e293b" stroke="#0f172a" stroke-width="2.8"/>
          <ellipse cx="27" cy="23" rx="11" ry="6.5" fill="#1e293b" stroke="#0f172a" stroke-width="2.8"/>
          <ellipse cx="27" cy="23" rx="8.5" ry="4.5" fill="#ffffff"/>
          <ellipse cx="27" cy="23" rx="4.5" ry="2.6" fill="#22c55e"/>
        </g>
        <g transform="translate(11, 5)">
          <rect x="16" y="22" width="22" height="20" rx="5" fill="#1e293b" stroke="#0f172a" stroke-width="2.8"/>
          <ellipse cx="27" cy="23" rx="11" ry="6.5" fill="#1e293b" stroke="#0f172a" stroke-width="2.8"/>
          <ellipse cx="27" cy="23" rx="8.5" ry="4.5" fill="#ffffff"/>
          <ellipse cx="27" cy="23" rx="4.5" ry="2.6" fill="#4ade80"/>
        </g>
      </svg>`;

    case 'bolognese_pasta':
      return `<svg ${s}>
        <ellipse cx="32" cy="43" rx="25" ry="13" fill="#f8fafc" stroke="#2a1a0e" stroke-width="3.5"/>
        <ellipse cx="32" cy="36" rx="19" ry="11" fill="#fde047" stroke="#ca8a04" stroke-width="2.8"/>
        <path d="M16 36 Q24 28 32 36 Q40 43 48 35 M18 32 Q28 40 38 31 Q44 28 47 33" fill="none" stroke="#eab308" stroke-width="2.6" stroke-linecap="round"/>
        <ellipse cx="32" cy="33" rx="11" ry="6.5" fill="#dc2626" stroke="#7f1d1d" stroke-width="2.2"/>
        <circle cx="28" cy="32" r="2.6" fill="#7c2d12"/>
        <circle cx="36" cy="34" r="2.6" fill="#7c2d12"/>
        <ellipse cx="32" cy="28" rx="4.5" ry="2.3" fill="#22c55e" stroke="#14532d" stroke-width="1.5"/>
      </svg>`;

    case 'mushroom_pasta':
      return `<svg ${s}>
        <ellipse cx="32" cy="43" rx="25" ry="13" fill="#f8fafc" stroke="#2a1a0e" stroke-width="3.5"/>
        <ellipse cx="32" cy="36" rx="19" ry="11" fill="#fde047" stroke="#ca8a04" stroke-width="2.8"/>
        <path d="M16 36 Q24 28 32 36 Q40 43 48 35 M18 32 Q28 40 38 31 Q44 28 47 33" fill="none" stroke="#eab308" stroke-width="2.6" stroke-linecap="round"/>
        <ellipse cx="32" cy="34" rx="11" ry="6" fill="#fef3c7" stroke="#a16207" stroke-width="1.8"/>
        <path d="M23 35 A5 4 0 0 1 33 35 Z" fill="#78533a" stroke="#2a1a0e" stroke-width="1.8"/>
        <path d="M33 36 A5 4 0 0 1 43 36 Z" fill="#78533a" stroke="#2a1a0e" stroke-width="1.8"/>
        <circle cx="32" cy="30" r="2.2" fill="#22c55e"/>
      </svg>`;

    default:
      return `<svg ${s}><circle cx="32" cy="32" r="22" fill="#fde047" stroke="#2a1a0e" stroke-width="3"/></svg>`;
  }
}

// Compact high-contrast cartoon ingredient icons for Order Ticket sub-badges & world bubbles!
export function ingredientSVG(token, size = 22) {
  const s = `width="${size}" height="${size}" viewBox="0 0 32 32" class="ing-svg"`;
  const base = token.replace('_chopped', '');
  switch (base) {
    case 'onion':
      return `<svg ${s}><circle cx="16" cy="18" r="10" fill="#f5c542" stroke="#2a1a0e" stroke-width="2.5"/><path d="M16 8 L13 3 M16 8 L19 3" stroke="#16a34a" stroke-width="2.5" stroke-linecap="round"/><path d="M13 13 Q11 18 13 24 M19 13 Q21 18 19 24" fill="none" stroke="#b45309" stroke-width="1.5"/></svg>`;
    case 'tomato':
      return `<svg ${s}><circle cx="16" cy="18" r="10" fill="#ef4444" stroke="#2a1a0e" stroke-width="2.5"/><path d="M12 10 L16 6 L20 10 L16 12 Z" fill="#22c55e" stroke="#14532d" stroke-width="1.5"/><circle cx="12" cy="15" r="2" fill="#fca5a5"/></svg>`;
    case 'mushroom':
      return `<svg ${s}><rect x="12" y="18" width="8" height="9" rx="3" fill="#fef3c7" stroke="#2a1a0e" stroke-width="2.4"/><path d="M6 19 C6 8 26 8 26 19 Z" fill="#8d6e63" stroke="#2a1a0e" stroke-width="2.5"/></svg>`;
    case 'mushroom_fried':
      return `<svg ${s}><rect x="12" y="18" width="8" height="9" rx="3" fill="#fde68a" stroke="#2a1a0e" stroke-width="2.4"/><path d="M6 19 C6 8 26 8 26 19 Z" fill="#5c3a21" stroke="#2a1a0e" stroke-width="2.5"/><circle cx="24" cy="9" r="4" fill="#f97316" stroke="#2a1a0e" stroke-width="1.6"/></svg>`;
    case 'lettuce':
      return `<svg ${s}><circle cx="12" cy="17" r="7" fill="#22c55e" stroke="#14532d" stroke-width="2.2"/><circle cx="20" cy="17" r="7" fill="#16a34a" stroke="#14532d" stroke-width="2.2"/><circle cx="16" cy="13" r="7" fill="#4ade80" stroke="#14532d" stroke-width="2.2"/></svg>`;
    case 'bun':
      return `<svg ${s}><path d="M5 21 C5 10 27 10 27 21 Z" fill="#f59e0b" stroke="#2a1a0e" stroke-width="2.5"/><rect x="5" y="21" width="22" height="5" rx="2.5" fill="#e59a3c" stroke="#2a1a0e" stroke-width="2.3"/><circle cx="13" cy="15" r="1.2" fill="#fef3c7"/><circle cx="19" cy="15" r="1.2" fill="#fef3c7"/></svg>`;
    case 'meat':
      return `<svg ${s}><ellipse cx="16" cy="17" rx="11" ry="8" fill="#e11d48" stroke="#2a1a0e" stroke-width="2.5"/><ellipse cx="14" cy="16" rx="4" ry="2.2" fill="#fda4af"/></svg>`;
    case 'meat_cooked':
      return `<svg ${s}><ellipse cx="16" cy="17" rx="11" ry="8" fill="#7c3f1d" stroke="#2a1a0e" stroke-width="2.5"/><path d="M10 15 L14 20 M16 14 L20 19" stroke="#3b1d0b" stroke-width="2.2" stroke-linecap="round"/></svg>`;
    case 'rice':
    case 'rice_cooked':
      return `<svg ${s}><path d="M5 17 C5 27 27 27 27 17 Z" fill="#38bdf8" stroke="#2a1a0e" stroke-width="2.4"/><path d="M7 17 C7 8 25 8 25 17 Z" fill="#ffffff" stroke="#2a1a0e" stroke-width="2.4"/></svg>`;
    case 'nori':
      return `<svg ${s}><rect x="6" y="7" width="20" height="18" rx="3" fill="#14532d" stroke="#0f172a" stroke-width="2.5"/><path d="M10 13 L22 13 M10 19 L22 19" stroke="#22c55e" stroke-width="1.6" opacity="0.5"/></svg>`;
    case 'fish':
      return `<svg ${s}><path d="M6 16 Q16 7 25 16 Q16 25 6 16 Z" fill="#fb923c" stroke="#2a1a0e" stroke-width="2.4"/><polygon points="24,16 30,11 30,21" fill="#f97316" stroke="#2a1a0e" stroke-width="2"/><circle cx="11" cy="15" r="1.6" fill="#0f172a"/></svg>`;
    case 'cucumber':
      return `<svg ${s}><circle cx="16" cy="16" r="10" fill="#16a34a" stroke="#14532d" stroke-width="2.5"/><circle cx="16" cy="16" r="7" fill="#bbf7d0"/><circle cx="14" cy="15" r="1.2" fill="#15803d"/><circle cx="18" cy="15" r="1.2" fill="#15803d"/><circle cx="16" cy="18" r="1.2" fill="#15803d"/></svg>`;
    case 'pasta':
    case 'pasta_cooked':
      return `<svg ${s}><ellipse cx="16" cy="18" rx="11" ry="8" fill="#fde047" stroke="#2a1a0e" stroke-width="2.4"/><path d="M8 18 Q13 13 18 18 Q22 22 25 17" fill="none" stroke="#ca8a04" stroke-width="2.2" stroke-linecap="round"/></svg>`;
    case 'onion_soup_cooked': return dishSVG('onion_soup', size);
    case 'tomato_soup_cooked': return dishSVG('tomato_soup', size);
    case 'mushroom_soup_cooked': return dishSVG('mushroom_soup', size);
    default:
      return `<svg ${s}><circle cx="16" cy="16" r="9" fill="#e2e8f0" stroke="#2a1a0e" stroke-width="2.2"/></svg>`;
  }
}

export const METHOD_META = {
  pot:   { label: 'BOIL POT', color: '#d97706' },
  pan:   { label: 'FRY PAN',  color: '#dc2626' },
  chop:  { label: 'CHOP',     color: '#16a34a' },
  sushi: { label: 'RICE POT', color: '#0284c7' },
  pasta: { label: 'POT+PAN',  color: '#9333ea' },
};
