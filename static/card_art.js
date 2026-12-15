// High-DPI crisp SVG Sanguosha card emblems (replaces generic emojis)

window.CARD_ART = {
  strike: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M48 10L24 34L20 30L16 34L22 40L14 48L18 52L26 44L32 50L36 46L32 42L54 16L54 10H48Z" fill="#1e293b"/>
      <path d="M49 12L26 35" stroke="#94a3b8" stroke-width="2" stroke-linecap="round"/>
      <circle cx="16" cy="50" r="2.2" fill="#dc2626"/>
    </svg>`,
  fire_strike: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M34 8C34 18 46 22 46 34C46 43 39 50 30 50C21 50 16 44 16 36C16 29 21 25 24 21C24 27 28 28 28 28C26 20 31 14 34 8Z" fill="#dc2626"/>
      <path d="M32 24C34 30 39 32 39 38C39 43 35 46 31 46C27 46 24 43 24 39C24 35 28 33 32 24Z" fill="#fbbf24"/>
      <path d="M16 52L48 16" stroke="#1e293b" stroke-width="3.2" stroke-linecap="round"/>
    </svg>`,
  dodge: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 22H42C47 22 50 18 47 14C44 11 39 13 39 17" stroke="#0284c7" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M10 34H48C53 34 55 39 51 43C48 46 43 44 43 40" stroke="#0369a1" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M18 46H36" stroke="#38bdf8" stroke-width="3.5" stroke-linecap="round"/>
    </svg>`,
  peach: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M32 16C22 14 14 23 16 34C18 45 27 51 32 54C37 51 46 45 48 34C50 23 42 14 32 16Z" fill="#fb7185"/>
      <path d="M32 16C37 16 44 22 44 33C44 42 37 49 32 52" fill="#e11d48" opacity="0.45"/>
      <path d="M32 16C35 10 43 8 47 12C43 16 37 17 32 16Z" fill="#16a34a"/>
      <path d="M32 16C28 11 22 10 19 13C23 16 28 17 32 16Z" fill="#22c55e"/>
    </svg>`,
  wine: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M25 12H39L37 22C44 26 47 34 45 44C43 50 38 54 32 54C26 54 21 50 19 44C17 34 20 26 27 22L25 12Z" fill="#78350f"/>
      <rect x="23" y="10" width="18" height="4" rx="1" fill="#b45309"/>
      <rect x="24" y="31" width="16" height="14" rx="2" fill="#fef3c7"/>
      <text x="32" y="42" text-anchor="middle" font-size="11" font-weight="900" fill="#991b1b">酒</text>
    </svg>`,
  duel: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M14 14L46 46M46 14L14 46" stroke="#1e293b" stroke-width="4" stroke-linecap="round"/>
      <path d="M12 40L24 52M52 40L40 52" stroke="#b91c1c" stroke-width="3.5" stroke-linecap="round"/>
      <circle cx="30" cy="30" r="4" fill="#d97706"/>
    </svg>`,
  draw_two: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="14" y="16" width="24" height="32" rx="3" fill="#fff" stroke="#1d4ed8" stroke-width="2.5"/>
      <rect x="26" y="12" width="24" height="32" rx="3" fill="#dbeafe" stroke="#1d4ed8" stroke-width="2.5"/>
      <path d="M33 24H43M33 30H43M38 19V35" stroke="#1e40af" stroke-width="2.5" stroke-linecap="round"/>
    </svg>`,
  dismantle: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M10 40C18 32 24 32 28 36" stroke="#78350f" stroke-width="4" stroke-linecap="round"/>
      <path d="M54 40C46 32 40 32 36 36" stroke="#78350f" stroke-width="4" stroke-linecap="round"/>
      <path d="M32 14L29 28M36 18L34 26" stroke="#dc2626" stroke-width="3" stroke-linecap="round"/>
      <path d="M10 48Q21 44 32 48T54 48" stroke="#0284c7" stroke-width="3" stroke-linecap="round"/>
    </svg>`,
  steal: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="32" cy="32" r="16" stroke="#b45309" stroke-width="3.5" fill="#fef3c7"/>
      <path d="M22 32C22 24 27 20 32 20C37 20 42 24 42 32" stroke="#92400e" stroke-width="2.5"/>
      <path d="M24 36L32 26L40 36" stroke="#b45309" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  barbarian: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M16 44V26C16 18 23 14 32 14C41 14 48 18 48 26V36C48 40 52 42 52 38" stroke="#1e293b" stroke-width="3.5" stroke-linecap="round" fill="#475569"/>
      <path d="M22 44V52M38 44V52" stroke="#1e293b" stroke-width="4" stroke-linecap="round"/>
      <path d="M44 34L54 28" stroke="#fef3c7" stroke-width="3.5" stroke-linecap="round"/>
    </svg>`,
  archery: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M14 48L44 18M24 52L50 26M12 36L36 12" stroke="#1e293b" stroke-width="3" stroke-linecap="round"/>
      <path d="M38 18H44V24M44 26H50V32M30 12H36V18" stroke="#dc2626" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  peach_garden: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="32" cy="24" r="8" fill="#fb7185"/>
      <circle cx="22" cy="34" r="8" fill="#f43f5e"/>
      <circle cx="42" cy="34" r="8" fill="#fda4af"/>
      <circle cx="32" cy="34" r="5" fill="#fef08a"/>
      <path d="M32 42V54" stroke="#15803d" stroke-width="3.5" stroke-linecap="round"/>
    </svg>`,
  nullification: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M32 10L50 18V32C50 43 42 51 32 55C22 51 14 43 14 32V18L32 10Z" fill="#1e3a8a" stroke="#93c5fd" stroke-width="2.5"/>
      <path d="M24 32L30 38L41 25" stroke="#fef08a" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  indulgence: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="32" cy="40" rx="14" ry="12" fill="#991b1b" stroke="#fde68a" stroke-width="2"/>
      <rect x="29" y="12" width="6" height="20" rx="2" fill="#78350f"/>
      <circle cx="32" cy="40" r="4" fill="#fde68a"/>
    </svg>`,
  crossbow: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M14 28C22 16 42 16 50 28" stroke="#92400e" stroke-width="4" stroke-linecap="round"/>
      <path d="M14 28L32 36L50 28" stroke="#475569" stroke-width="2"/>
      <path d="M32 12V52" stroke="#1e293b" stroke-width="4" stroke-linecap="round"/>
      <path d="M27 16L32 10L37 16" stroke="#dc2626" stroke-width="2.5" stroke-linecap="round"/>
    </svg>`,
  blade: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M18 54L40 24" stroke="#78350f" stroke-width="4" stroke-linecap="round"/>
      <path d="M36 28C42 16 50 12 52 14C54 18 48 30 38 34Z" fill="#0f766e" stroke="#134e4a" stroke-width="2"/>
    </svg>`,
  halberd: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M32 10V54" stroke="#1e293b" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M32 10L28 22H36L32 10Z" fill="#b91c1c"/>
      <path d="M32 20C22 18 16 24 18 32C22 28 27 27 32 28" fill="#64748b"/>
      <path d="M32 20C42 18 48 24 46 32C42 28 37 27 32 28" fill="#64748b"/>
    </svg>`,
  bagua: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="32" cy="32" r="20" fill="#fff" stroke="#0f172a" stroke-width="3"/>
      <path d="M32 12A20 20 0 0 1 32 52A10 10 0 0 1 32 32A10 10 0 0 0 32 12Z" fill="#0f172a"/>
      <circle cx="32" cy="22" r="3" fill="#fff"/>
      <circle cx="32" cy="42" r="3" fill="#0f172a"/>
    </svg>`,
  silver_lion: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M18 42V26C18 16 24 12 32 12C40 12 46 16 46 26V42L32 52L18 42Z" fill="#cbd5e1" stroke="#475569" stroke-width="2.5"/>
      <path d="M24 28H29M35 28H40M28 38H36" stroke="#1e293b" stroke-width="3" stroke-linecap="round"/>
    </svg>`,
  plus_horse: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M18 46L24 28L36 18L46 22L42 30L46 46" stroke="#0f766e" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="16" y="24" font-size="15" font-weight="900" fill="#0f766e">+1</text>
    </svg>`,
  minus_horse: `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M18 46L24 28L36 18L46 22L42 30L46 46" stroke="#b91c1c" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="16" y="24" font-size="15" font-weight="900" fill="#b91c1c">-1</text>
    </svg>`,
};
