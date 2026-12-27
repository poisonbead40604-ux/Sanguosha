// =========================================================================
// CUSTOM OVERCOOKED! 2 GLOSSY VECTOR RECIPE ART & 18-LEVEL WORLD CATALOG
// Thick dark cartoon outlines, rich layered gradients & specular highlights!
// =========================================================================

export const WORLDS = [
  { id: 'all', name: 'All 18 Levels', icon: '🗺️' },
  { id: 'bistro', name: '1. Onion Bistro', icon: '🍲' },
  { id: 'coastal', name: '2. Coastal Harbor', icon: '🍔' },
  { id: 'dojo', name: '3. Sushi Dojo', icon: '🍣' },
  { id: 'trattoria', name: '4. Trattoria', icon: '🍝' },
  { id: 'nightmarket', name: '5. Night Market', icon: '🏮' },
  { id: 'banquet', name: '6. Royal Banquet', icon: '👑' },
];

export const KITCHEN_CATALOG = [
  // World 1: Onion Kingdom Bistro
  { id: 'bistro', code: '1-1', world: 'bistro', name: 'Onion Kingdom Bistro', desc: '3 Soup Pots + Salads • Classic open kitchen', recipePreview: 'onion_soup', s2: [180, 320, 480], s3: [240, 420, 620] },
  { id: 'soup_express', code: '1-2', world: 'bistro', name: 'Broth Street Express', desc: '4 Soup Pots • All 3 soup flavors at top speed', recipePreview: 'tomato_soup', s2: [200, 350, 520], s3: [270, 460, 680] },
  { id: 'salad_courtyard', code: '1-3', world: 'bistro', name: 'Garden Courtyard', desc: 'Central prep island • Salads & Tomato Soup', recipePreview: 'salad', s2: [190, 340, 500], s3: [260, 450, 650] },
  // World 2: Coastal Harbor
  { id: 'split_throw', code: '2-1', world: 'coastal', name: 'Throw Pass Kitchen', desc: 'Divided throw gap! 2 Pots & 2 Frying Pans', recipePreview: 'deluxe_burger', s2: [180, 320, 480], s3: [240, 430, 640] },
  { id: 'pier_grill', code: '2-2', world: 'coastal', name: 'Harbor Burger Pier', desc: '3 Sizzling Pans • Classic & Deluxe Burgers', recipePreview: 'plain_burger', s2: [200, 350, 520], s3: [270, 460, 680] },
  { id: 'twin_islands', code: '2-3', world: 'coastal', name: 'Twin Pier Islands', desc: 'Double pass counters + wide throw lanes', recipePreview: 'deluxe_burger', s2: [190, 340, 510], s3: [260, 450, 660] },
  // World 3: Kyoto Sushi Dojo
  { id: 'dojo_roll', code: '3-1', world: 'dojo', name: 'Kyoto Sushi Counter', desc: 'Boil Rice in Pots + Nori, Salmon & Cucumber!', recipePreview: 'fish_sushi', s2: [200, 360, 540], s3: [280, 480, 700] },
  { id: 'tea_house', code: '3-2', world: 'dojo', name: 'Bamboo Tea House', desc: 'Zen split throw pass • Sushi + Hot Soups', recipePreview: 'cucumber_sushi', s2: [200, 360, 540], s3: [280, 490, 720] },
  { id: 'shogun_kitchen', code: '3-3', world: 'dojo', name: "Shogun's Iron Kitchen", desc: '2 Rice Pots + 2 Grill Pans • Sushi & Burgers', recipePreview: 'fish_sushi', s2: [210, 380, 560], s3: [290, 500, 740] },
  // World 4: Italian Trattoria
  { id: 'pasta_alley', code: '4-1', world: 'trattoria', name: 'Trattoria Pasta Bar', desc: 'Boil Pasta in Pots + Sear Meat & Mushrooms!', recipePreview: 'bolognese_pasta', s2: [210, 370, 550], s3: [290, 500, 730] },
  { id: 'pizza_oven', code: '4-2', world: 'trattoria', name: 'Little Italy Courtyard', desc: 'Pasta + Garden Salads + Tomato Soup island', recipePreview: 'mushroom_pasta', s2: [210, 380, 560], s3: [290, 510, 750] },
  { id: 'vesuvio_pass', code: '4-3', world: 'trattoria', name: 'Vesuvio Throw Pass', desc: 'Throw pasta & veggies across the canyon gap!', recipePreview: 'bolognese_pasta', s2: [210, 380, 560], s3: [290, 500, 740] },
  // World 5: Neon Night Market
  { id: 'neon_alley', code: '5-1', world: 'nightmarket', name: 'Neon Wok Alley', desc: '4 Pots + 2 Pans • High-speed Soups & Pasta', recipePreview: 'mushroom_soup', s2: [220, 400, 590], s3: [310, 530, 780] },
  { id: 'street_grill', code: '5-2', world: 'nightmarket', name: 'Midnight Grill & Roll', desc: 'Sushi + Deluxe Burgers + Salads night rush', recipePreview: 'deluxe_burger', s2: [230, 410, 610], s3: [320, 550, 810] },
  { id: 'sky_bridge', code: '5-3', world: 'nightmarket', name: 'Skybridge Throwway', desc: 'Narrow center bridge + dual throw chasms', recipePreview: 'fish_sushi', s2: [210, 380, 560], s3: [290, 500, 740] },
  // World 6: Grand Royal Banquet
  { id: 'grand_rush', code: '6-1', world: 'banquet', name: 'Grand Banquet Rush', desc: '3 Pots + 2 Pans • Soups, Burgers & Salads', recipePreview: 'deluxe_burger', s2: [220, 380, 560], s3: [300, 500, 740] },
  { id: 'king_feast', code: '6-2', world: 'banquet', name: "Onion King's Feast", desc: '4 Pots + 2 Pans • Soups, Pasta & Sushi', recipePreview: 'bolognese_pasta', s2: [240, 420, 620], s3: [330, 560, 820] },
  { id: 'master_chaos', code: '6-3', world: 'banquet', name: 'Master Chef Finale', desc: '3 Pots + 3 Pans • 8-Recipe Ultimate Challenge!', recipePreview: 'mushroom_pasta', s2: [260, 460, 680], s3: [360, 620, 900] },
];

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
  pot:   { label: 'BOIL POT', color: '#f59e0b' },
  pan:   { label: 'FRY PAN',  color: '#ef4444' },
  chop:  { label: 'CHOP',     color: '#22c55e' },
  sushi: { label: 'RICE POT', color: '#0ea5e9' },
  pasta: { label: 'POT+PAN',  color: '#a855f7' },
};
