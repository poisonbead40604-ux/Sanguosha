// Real clubs for Divisions 1 & 2 across 5 major European leagues + generated Division 3 clubs
// Plus National Teams for FIFA World Cup and European competition definitions.

export const COMPETITIONS = {
  UCL: {
    id: 'UCL',
    name: 'UEFA Champions League',
    short: 'UCL',
    accent: '#1d4ed8',
    secondary: '#93c5fd',
    timeOfDay: 'night',
    badge: '★ UCL',
  },
  UEL: {
    id: 'UEL',
    name: 'UEFA Europa League',
    short: 'UEL',
    accent: '#ea580c',
    secondary: '#fed7aa',
    timeOfDay: 'night',
    badge: '◆ UEL',
  },
  UECL: {
    id: 'UECL',
    name: 'UEFA Conference League',
    short: 'UECL',
    accent: '#16a34a',
    secondary: '#bbf7d0',
    timeOfDay: 'night',
    badge: '● UECL',
  },
  WC: {
    id: 'WC',
    name: 'FIFA World Cup',
    short: 'World Cup',
    accent: '#ca8a04',
    secondary: '#fef08a',
    timeOfDay: 'sunset',
    badge: '🏆 WC',
  },
};

function makeClub(id, name, short, primary, secondary, shorts, rating, pattern = 'solid', leagueId = '', division = 1) {
  return {
    id,
    name,
    short,
    primary,
    secondary,
    shorts,
    rating, // 55 - 92
    pattern, // 'solid' | 'stripes' | 'hoops' | 'sash' | 'halves' | 'sleeves'
    leagueId,
    division,
  };
}

export const LEAGUES = {
  england: {
    id: 'england',
    country: 'England',
    flag: 'EN',
    divisions: [
      {
        tier: 1,
        name: 'Premier League',
        clubs: [
          makeClub('eng-mci', 'Manchester City', 'MCI', '#6cabdd', '#ffffff', '#ffffff', 91, 'solid', 'england', 1),
          makeClub('eng-ars', 'Arsenal', 'ARS', '#ef0107', '#ffffff', '#ffffff', 90, 'sleeves', 'england', 1),
          makeClub('eng-liv', 'Liverpool', 'LIV', '#c8102e', '#ffffff', '#c8102e', 90, 'solid', 'england', 1),
          makeClub('eng-che', 'Chelsea', 'CHE', '#034694', '#ffffff', '#034694', 86, 'solid', 'england', 1),
          makeClub('eng-mun', 'Manchester United', 'MUN', '#da291c', '#ffffff', '#ffffff', 85, 'solid', 'england', 1),
          makeClub('eng-tot', 'Tottenham Hotspur', 'TOT', '#f8fafc', '#132257', '#132257', 85, 'solid', 'england', 1),
          makeClub('eng-new', 'Newcastle United', 'NEW', '#111827', '#ffffff', '#111827', 84, 'stripes', 'england', 1),
          makeClub('eng-avl', 'Aston Villa', 'AVL', '#670e36', '#95bfe5', '#ffffff', 84, 'sleeves', 'england', 1),
          makeClub('eng-bha', 'Brighton & Hove Albion', 'BHA', '#0057b8', '#ffffff', '#0057b8', 81, 'stripes', 'england', 1),
          makeClub('eng-whu', 'West Ham United', 'WHU', '#7a263a', '#1bb1e7', '#ffffff', 80, 'sleeves', 'england', 1),
        ],
      },
      {
        tier: 2,
        name: 'EFL Championship',
        clubs: [
          makeClub('eng-lee', 'Leeds United', 'LEE', '#f8fafc', '#ffcd00', '#f8fafc', 77, 'solid', 'england', 2),
          makeClub('eng-bur', 'Burnley', 'BUR', '#6c1d45', '#99d6ea', '#ffffff', 76, 'sleeves', 'england', 2),
          makeClub('eng-shu', 'Sheffield United', 'SHU', '#ee2737', '#ffffff', '#111827', 76, 'stripes', 'england', 2),
          makeClub('eng-sun', 'Sunderland', 'SUN', '#eb172b', '#ffffff', '#111827', 75, 'stripes', 'england', 2),
          makeClub('eng-mid', 'Middlesbrough', 'MID', '#e11d24', '#ffffff', '#e11d24', 74, 'hoops', 'england', 2),
          makeClub('eng-wba', 'West Bromwich Albion', 'WBA', '#122f67', '#ffffff', '#ffffff', 74, 'stripes', 'england', 2),
          makeClub('eng-nor', 'Norwich City', 'NOR', '#fff200', '#00a650', '#00a650', 73, 'solid', 'england', 2),
          makeClub('eng-cov', 'Coventry City', 'COV', '#59b2e8', '#ffffff', '#59b2e8', 73, 'stripes', 'england', 2),
          makeClub('eng-bla', 'Blackburn Rovers', 'BLB', '#009ee0', '#ffffff', '#ffffff', 72, 'halves', 'england', 2),
          makeClub('eng-bri', 'Bristol City', 'BRC', '#e21a22', '#ffffff', '#ffffff', 71, 'solid', 'england', 2),
        ],
      },
      {
        tier: 3,
        name: 'English League One',
        clubs: [
          makeClub('eng-d3-1', 'Westbrook Town', 'WBT', '#1e40af', '#facc15', '#1e3a8a', 66, 'solid', 'england', 3),
          makeClub('eng-d3-2', 'Northvale Athletic', 'NVA', '#b91c1c', '#ffffff', '#111827', 65, 'stripes', 'england', 3),
          makeClub('eng-d3-3', 'Kingsbridge Wanderers', 'KBW', '#f8fafc', '#1e3a8a', '#1e3a8a', 65, 'sash', 'england', 3),
          makeClub('eng-d3-4', 'Redford Rovers', 'RFR', '#15803d', '#ffffff', '#14532d', 64, 'hoops', 'england', 3),
          makeClub('eng-d3-5', 'Ashford Albion', 'ASA', '#ea580c', '#111827', '#111827', 64, 'solid', 'england', 3),
          makeClub('eng-d3-6', 'Portmouth Harbor FC', 'PMH', '#0369a1', '#ffffff', '#ffffff', 63, 'sleeves', 'england', 3),
          makeClub('eng-d3-7', 'Thamesfield City', 'TFC', '#7e22ce', '#f8fafc', '#1e1b4b', 63, 'solid', 'england', 3),
          makeClub('eng-d3-8', 'Ironbridge United', 'IRU', '#991b1b', '#fbbf24', '#111827', 62, 'halves', 'england', 3),
          makeClub('eng-d3-9', 'Oakham County', 'OKC', '#0f766e', '#ffffff', '#0f766e', 61, 'stripes', 'england', 3),
          makeClub('eng-d3-10', 'Moorland Rangers', 'MLR', '#ca8a04', '#111827', '#111827', 60, 'solid', 'england', 3),
        ],
      },
    ],
  },
  spain: {
    id: 'spain',
    country: 'Spain',
    flag: 'ES',
    divisions: [
      {
        tier: 1,
        name: 'La Liga',
        clubs: [
          makeClub('esp-rma', 'Real Madrid', 'RMA', '#f8fafc', '#d4af37', '#f8fafc', 92, 'solid', 'spain', 1),
          makeClub('esp-bar', 'FC Barcelona', 'BAR', '#a50044', '#004d98', '#004d98', 90, 'stripes', 'spain', 1),
          makeClub('esp-atm', 'Atlético Madrid', 'ATM', '#cb3524', '#ffffff', '#1b365d', 87, 'stripes', 'spain', 1),
          makeClub('esp-ath', 'Athletic Club', 'ATH', '#ee2523', '#ffffff', '#111827', 84, 'stripes', 'spain', 1),
          makeClub('esp-rso', 'Real Sociedad', 'RSO', '#0067b1', '#ffffff', '#ffffff', 83, 'stripes', 'spain', 1),
          makeClub('esp-vil', 'Villarreal', 'VIL', '#ffe667', '#005187', '#ffe667', 83, 'solid', 'spain', 1),
          makeClub('esp-bet', 'Real Betis', 'BET', '#0bb363', '#ffffff', '#ffffff', 82, 'stripes', 'spain', 1),
          makeClub('esp-sev', 'Sevilla', 'SEV', '#f8fafc', '#d41b2c', '#f8fafc', 81, 'solid', 'spain', 1),
          makeClub('esp-val', 'Valencia', 'VAL', '#f8fafc', '#ff6900', '#111827', 80, 'solid', 'spain', 1),
          makeClub('esp-gir', 'Girona', 'GIR', '#cd2534', '#ffffff', '#1d4ed8', 81, 'stripes', 'spain', 1),
        ],
      },
      {
        tier: 2,
        name: 'Segunda División',
        clubs: [
          makeClub('esp-alm', 'UD Almería', 'ALM', '#ee1c25', '#ffffff', '#ee1c25', 76, 'stripes', 'spain', 2),
          makeClub('esp-gra', 'Granada CF', 'GRA', '#d71920', '#ffffff', '#1d4ed8', 75, 'hoops', 'spain', 2),
          makeClub('esp-lev', 'Levante UD', 'LEV', '#004d98', '#a50044', '#004d98', 75, 'stripes', 'spain', 2),
          makeClub('esp-rac', 'Racing Santander', 'RAC', '#008c45', '#ffffff', '#111827', 74, 'solid', 'spain', 2),
          makeClub('esp-zar', 'Real Zaragoza', 'ZAR', '#f8fafc', '#0055a5', '#0055a5', 74, 'solid', 'spain', 2),
          makeClub('esp-spg', 'Sporting Gijón', 'SPG', '#e41e26', '#ffffff', '#0055a5', 73, 'stripes', 'spain', 2),
          makeClub('esp-cad', 'Cádiz CF', 'CAD', '#facc15', '#1d4ed8', '#1d4ed8', 73, 'solid', 'spain', 2),
          makeClub('esp-ovi', 'Real Oviedo', 'OVI', '#004b93', '#ffffff', '#ffffff', 73, 'solid', 'spain', 2),
          makeClub('esp-elc', 'Elche CF', 'ELC', '#f8fafc', '#00843d', '#f8fafc', 72, 'hoops', 'spain', 2),
          makeClub('esp-mal', 'Málaga CF', 'MAL', '#38bdf8', '#ffffff', '#38bdf8', 72, 'stripes', 'spain', 2),
        ],
      },
      {
        tier: 3,
        name: 'Primera Federación',
        clubs: [
          makeClub('esp-d3-1', 'CD Solares', 'SOL', '#d97706', '#ffffff', '#111827', 66, 'solid', 'spain', 3),
          makeClub('esp-d3-2', 'Real Valdemor', 'RVM', '#1d4ed8', '#f8fafc', '#1e3a8a', 65, 'sash', 'spain', 3),
          makeClub('esp-d3-3', 'Atlético Costa', 'ATC', '#dc2626', '#facc15', '#dc2626', 65, 'stripes', 'spain', 3),
          makeClub('esp-d3-4', 'UD Monteblanco', 'UMB', '#f8fafc', '#16a34a', '#16a34a', 64, 'solid', 'spain', 3),
          makeClub('esp-d3-5', 'CF Puerto Nuevo', 'CPN', '#0284c7', '#ffffff', '#0c4a6e', 64, 'halves', 'spain', 3),
          makeClub('esp-d3-6', 'Deportivo Sierra', 'DSI', '#15803d', '#ffffff', '#ffffff', 63, 'stripes', 'spain', 3),
          makeClub('esp-d3-7', 'Unión Alcázar', 'UAL', '#7c3aed', '#ffffff', '#4c1d95', 63, 'solid', 'spain', 3),
          makeClub('esp-d3-8', 'CD Mirador', 'MIR', '#b91c1c', '#111827', '#111827', 62, 'hoops', 'spain', 3),
          makeClub('esp-d3-9', 'Sporting Navarra', 'SNA', '#be123c', '#ffffff', '#1e3a8a', 61, 'solid', 'spain', 3),
          makeClub('esp-d3-10', 'Recreativo Brisa', 'RBR', '#0d9488', '#ffffff', '#ffffff', 60, 'sleeves', 'spain', 3),
        ],
      },
    ],
  },
  italy: {
    id: 'italy',
    country: 'Italy',
    flag: 'IT',
    divisions: [
      {
        tier: 1,
        name: 'Serie A',
        clubs: [
          makeClub('ita-int', 'Inter Milan', 'INT', '#010e80', '#111827', '#111827', 89, 'stripes', 'italy', 1),
          makeClub('ita-acm', 'AC Milan', 'ACM', '#fb090b', '#111827', '#ffffff', 87, 'stripes', 'italy', 1),
          makeClub('ita-juv', 'Juventus', 'JUV', '#f8fafc', '#111827', '#111827', 87, 'stripes', 'italy', 1),
          makeClub('ita-nap', 'Napoli', 'NAP', '#12a0d7', '#ffffff', '#ffffff', 86, 'solid', 'italy', 1),
          makeClub('ita-ata', 'Atalanta', 'ATA', '#1e71b8', '#111827', '#111827', 85, 'stripes', 'italy', 1),
          makeClub('ita-rom', 'AS Roma', 'ROM', '#8e1f2f', '#f0bc42', '#8e1f2f', 84, 'solid', 'italy', 1),
          makeClub('ita-laz', 'Lazio', 'LAZ', '#87d8f7', '#ffffff', '#ffffff', 83, 'solid', 'italy', 1),
          makeClub('ita-fio', 'Fiorentina', 'FIO', '#482e92', '#ffffff', '#482e92', 82, 'solid', 'italy', 1),
          makeClub('ita-bol', 'Bologna', 'BOL', '#9f1d35', '#1a2f48', '#ffffff', 81, 'stripes', 'italy', 1),
          makeClub('ita-tor', 'Torino', 'TOR', '#8a1e03', '#ffffff', '#ffffff', 79, 'solid', 'italy', 1),
        ],
      },
      {
        tier: 2,
        name: 'Serie B',
        clubs: [
          makeClub('ita-sas', 'Sassuolo', 'SAS', '#00a752', '#111827', '#111827', 76, 'stripes', 'italy', 2),
          makeClub('ita-pal', 'Palermo', 'PAL', '#f472b6', '#111827', '#111827', 74, 'solid', 'italy', 2),
          makeClub('ita-sam', 'Sampdoria', 'SAM', '#0056a4', '#ffffff', '#ffffff', 74, 'hoops', 'italy', 2),
          makeClub('ita-pis', 'Pisa', 'PIS', '#0047ab', '#111827', '#111827', 74, 'stripes', 'italy', 2),
          makeClub('ita-cre', 'Cremonese', 'CRE', '#9ca3af', '#dc2626', '#dc2626', 74, 'stripes', 'italy', 2),
          makeClub('ita-spe', 'Spezia', 'SPE', '#f8fafc', '#111827', '#111827', 73, 'solid', 'italy', 2),
          makeClub('ita-bar', 'Bari', 'BRI', '#f8fafc', '#dc2626', '#dc2626', 73, 'solid', 'italy', 2),
          makeClub('ita-bre', 'Brescia', 'BRE', '#00509e', '#ffffff', '#00509e', 72, 'sash', 'italy', 2),
          makeClub('ita-fro', 'Frosinone', 'FRO', '#facc15', '#1d4ed8', '#1d4ed8', 72, 'solid', 'italy', 2),
          makeClub('ita-sal', 'Salernitana', 'SAL', '#7f1d1d', '#ffffff', '#111827', 72, 'solid', 'italy', 2),
        ],
      },
      {
        tier: 3,
        name: 'Serie C',
        clubs: [
          makeClub('ita-d3-1', 'AC Bellavista', 'BLV', '#2563eb', '#ffffff', '#1e3a8a', 66, 'solid', 'italy', 3),
          makeClub('ita-d3-2', 'US Monteverde', 'MTV', '#16a34a', '#ffffff', '#14532d', 65, 'stripes', 'italy', 3),
          makeClub('ita-d3-3', 'Calcio Rocca', 'ROC', '#b91c1c', '#facc15', '#111827', 65, 'halves', 'italy', 3),
          makeClub('ita-d3-4', 'Virtus Riviera', 'VRV', '#0ea5e9', '#111827', '#0c4a6e', 64, 'solid', 'italy', 3),
          makeClub('ita-d3-5', 'AS Valledoro', 'VLD', '#ca8a04', '#111827', '#111827', 64, 'stripes', 'italy', 3),
          makeClub('ita-d3-6', 'FC San Marco', 'SMA', '#7f1d1d', '#ffffff', '#ffffff', 63, 'sash', 'italy', 3),
          makeClub('ita-d3-7', 'Pro Litorale', 'PLI', '#f8fafc', '#0284c7', '#0284c7', 63, 'hoops', 'italy', 3),
          makeClub('ita-d3-8', 'Aurora Calcio', 'AUR', '#9333ea', '#ffffff', '#3b0764', 62, 'solid', 'italy', 3),
          makeClub('ita-d3-9', 'SS Castelforte', 'CSF', '#ea580c', '#111827', '#111827', 61, 'sleeves', 'italy', 3),
          makeClub('ita-d3-10', 'Sporting Umbria', 'UMB', '#0f766e', '#facc15', '#134e4a', 60, 'solid', 'italy', 3),
        ],
      },
    ],
  },
  germany: {
    id: 'germany',
    country: 'Germany',
    flag: 'DE',
    divisions: [
      {
        tier: 1,
        name: 'Bundesliga',
        clubs: [
          makeClub('ger-bay', 'Bayern Munich', 'BAY', '#dc052d', '#ffffff', '#dc052d', 91, 'solid', 'germany', 1),
          makeClub('ger-lev', 'Bayer Leverkusen', 'B04', '#e32221', '#111827', '#111827', 88, 'solid', 'germany', 1),
          makeClub('ger-bvb', 'Borussia Dortmund', 'BVB', '#fde100', '#111827', '#111827', 87, 'solid', 'germany', 1),
          makeClub('ger-rbl', 'RB Leipzig', 'RBL', '#f8fafc', '#dd0741', '#dd0741', 85, 'solid', 'germany', 1),
          makeClub('ger-vfb', 'VfB Stuttgart', 'VFB', '#f8fafc', '#e32219', '#f8fafc', 84, 'hoops', 'germany', 1),
          makeClub('ger-sge', 'Eintracht Frankfurt', 'SGE', '#e1000f', '#111827', '#111827', 83, 'stripes', 'germany', 1),
          makeClub('ger-scf', 'SC Freiburg', 'SCF', '#e30613', '#111827', '#111827', 81, 'solid', 'germany', 1),
          makeClub('ger-wob', 'VfL Wolfsburg', 'WOB', '#65b32e', '#ffffff', '#65b32e', 80, 'solid', 'germany', 1),
          makeClub('ger-bmg', 'Borussia Mönchengladbach', 'BMG', '#f8fafc', '#111827', '#111827', 80, 'solid', 'germany', 1),
          makeClub('ger-svw', 'Werder Bremen', 'SVW', '#1d9053', '#ffffff', '#ffffff', 79, 'solid', 'germany', 1),
        ],
      },
      {
        tier: 2,
        name: '2. Bundesliga',
        clubs: [
          makeClub('ger-hsv', 'Hamburger SV', 'HSV', '#f8fafc', '#005b9a', '#e30613', 76, 'solid', 'germany', 2),
          makeClub('ger-koe', '1. FC Köln', 'KOE', '#f8fafc', '#ed1c24', '#f8fafc', 76, 'solid', 'germany', 2),
          makeClub('ger-s04', 'Schalke 04', 'S04', '#004d9d', '#ffffff', '#ffffff', 75, 'solid', 'germany', 2),
          makeClub('ger-bsc', 'Hertha BSC', 'BSC', '#005ca9', '#ffffff', '#005ca9', 75, 'stripes', 'germany', 2),
          makeClub('ger-h96', 'Hannover 96', 'H96', '#d40000', '#111827', '#111827', 74, 'solid', 'germany', 2),
          makeClub('ger-f95', 'Fortuna Düsseldorf', 'F95', '#e2001a', '#ffffff', '#e2001a', 74, 'solid', 'germany', 2),
          makeClub('ger-fck', '1. FC Kaiserslautern', 'FCK', '#c8102e', '#ffffff', '#c8102e', 73, 'solid', 'germany', 2),
          makeClub('ger-ksc', 'Karlsruher SC', 'KSC', '#0055a5', '#ffffff', '#0055a5', 73, 'solid', 'germany', 2),
          makeClub('ger-fcn', '1. FC Nürnberg', 'FCN', '#8a1538', '#ffffff', '#111827', 72, 'solid', 'germany', 2),
          makeClub('ger-scp', 'SC Paderborn', 'SCP', '#005ca9', '#111827', '#111827', 72, 'stripes', 'germany', 2),
        ],
      },
      {
        tier: 3,
        name: '3. Liga',
        clubs: [
          makeClub('ger-d3-1', 'SV Nordstern', 'SVN', '#1d4ed8', '#ffffff', '#111827', 66, 'solid', 'germany', 3),
          makeClub('ger-d3-2', 'FC Eisenbach', 'FCE', '#b91c1c', '#111827', '#111827', 65, 'stripes', 'germany', 3),
          makeClub('ger-d3-3', 'VfR Waldhof Süd', 'VWS', '#15803d', '#ffffff', '#14532d', 65, 'solid', 'germany', 3),
          makeClub('ger-d3-4', 'SpVgg Rheintal', 'SPR', '#f8fafc', '#dc2626', '#dc2626', 64, 'sash', 'germany', 3),
          makeClub('ger-d3-5', 'TSV Bergstadt', 'TSB', '#facc15', '#1e3a8a', '#1e3a8a', 64, 'halves', 'germany', 3),
          makeClub('ger-d3-6', '1. FC Osthaven', 'FCO', '#0284c7', '#ffffff', '#ffffff', 63, 'hoops', 'germany', 3),
          makeClub('ger-d3-7', 'Rot-Weiß Kronberg', 'RWK', '#dc2626', '#ffffff', '#dc2626', 63, 'sleeves', 'germany', 3),
          makeClub('ger-d3-8', 'SG Adlerhorst', 'SGA', '#111827', '#f59e0b', '#111827', 62, 'solid', 'germany', 3),
          makeClub('ger-d3-9', 'VfB Lindenau', 'VBL', '#0d9488', '#ffffff', '#115e59', 61, 'stripes', 'germany', 3),
          makeClub('ger-d3-10', 'TuS Falkenberg', 'TUF', '#7e22ce', '#ffffff', '#111827', 60, 'solid', 'germany', 3),
        ],
      },
    ],
  },
  france: {
    id: 'france',
    country: 'France',
    flag: 'FR',
    divisions: [
      {
        tier: 1,
        name: 'Ligue 1',
        clubs: [
          makeClub('fra-psg', 'Paris Saint-Germain', 'PSG', '#004170', '#da291c', '#004170', 90, 'stripes', 'france', 1),
          makeClub('fra-om', 'Olympique de Marseille', 'OM', '#f8fafc', '#2faee0', '#f8fafc', 84, 'solid', 'france', 1),
          makeClub('fra-asm', 'AS Monaco', 'ASM', '#e51b22', '#ffffff', '#ffffff', 84, 'sash', 'france', 1),
          makeClub('fra-lil', 'Lille OSC', 'LIL', '#e01e13', '#1d2d5c', '#1d2d5c', 83, 'solid', 'france', 1),
          makeClub('fra-ol', 'Olympique Lyonnais', 'OL', '#f8fafc', '#1d4ed8', '#f8fafc', 82, 'sash', 'france', 1),
          makeClub('fra-nic', 'OGC Nice', 'NIC', '#e30613', '#111827', '#111827', 81, 'stripes', 'france', 1),
          makeClub('fra-len', 'RC Lens', 'LEN', '#facc15', '#dc2626', '#dc2626', 80, 'stripes', 'france', 1),
          makeClub('fra-ren', 'Stade Rennais', 'REN', '#e41b17', '#111827', '#111827', 80, 'solid', 'france', 1),
          makeClub('fra-str', 'RC Strasbourg', 'STR', '#009fe3', '#ffffff', '#ffffff', 78, 'solid', 'france', 1),
          makeClub('fra-bre', 'Stade Brestois', 'SB29', '#e30613', '#ffffff', '#ffffff', 79, 'solid', 'france', 1),
        ],
      },
      {
        tier: 2,
        name: 'Ligue 2',
        clubs: [
          makeClub('fra-pfc', 'Paris FC', 'PFC', '#1e3a8a', '#ffffff', '#1e3a8a', 75, 'solid', 'france', 2),
          makeClub('fra-lor', 'FC Lorient', 'LOR', '#f97316', '#111827', '#111827', 75, 'solid', 'france', 2),
          makeClub('fra-met', 'FC Metz', 'MET', '#7f1d1d', '#ffffff', '#7f1d1d', 74, 'solid', 'france', 2),
          makeClub('fra-eag', 'EA Guingamp', 'EAG', '#dc2626', '#111827', '#111827', 73, 'solid', 'france', 2),
          makeClub('fra-dun', 'USL Dunkerque', 'DUN', '#38bdf8', '#ffffff', '#ffffff', 72, 'solid', 'france', 2),
          makeClub('fra-ann', 'FC Annecy', 'ANN', '#e11d48', '#ffffff', '#e11d48', 72, 'solid', 'france', 2),
          makeClub('fra-cae', 'SM Caen', 'CAE', '#1d4ed8', '#dc2626', '#1d4ed8', 72, 'stripes', 'france', 2),
          makeClub('fra-gre', 'Grenoble Foot 38', 'GF38', '#0284c7', '#ffffff', '#0284c7', 71, 'solid', 'france', 2),
          makeClub('fra-bas', 'SC Bastia', 'SCB', '#2563eb', '#ffffff', '#ffffff', 71, 'solid', 'france', 2),
          makeClub('fra-ami', 'Amiens SC', 'ASC', '#f8fafc', '#111827', '#111827', 71, 'solid', 'france', 2),
        ],
      },
      {
        tier: 3,
        name: 'Championnat National',
        clubs: [
          makeClub('fra-d3-1', 'AS Clairmont', 'ACL', '#1e40af', '#facc15', '#1e3a8a', 66, 'solid', 'france', 3),
          makeClub('fra-d3-2', 'Stade Belvedere', 'SBL', '#dc2626', '#ffffff', '#111827', 65, 'stripes', 'france', 3),
          makeClub('fra-d3-3', 'US Valois', 'USV', '#16a34a', '#ffffff', '#14532d', 64, 'solid', 'france', 3),
          makeClub('fra-d3-4', 'Olympique Loire', 'OLO', '#f8fafc', '#0284c7', '#0284c7', 64, 'sash', 'france', 3),
          makeClub('fra-d3-5', 'FC Rochefort', 'FCR', '#991b1b', '#f8fafc', '#111827', 63, 'halves', 'france', 3),
          makeClub('fra-d3-6', 'ES Saint-Aubin', 'SSA', '#ca8a04', '#111827', '#111827', 63, 'hoops', 'france', 3),
          makeClub('fra-d3-7', 'Racing Provence', 'RPR', '#7c3aed', '#ffffff', '#4c1d95', 62, 'solid', 'france', 3),
          makeClub('fra-d3-8', 'AS Pont-Neuf', 'APN', '#0d9488', '#ffffff', '#134e4a', 62, 'sleeves', 'france', 3),
          makeClub('fra-d3-9', 'CS Montclair', 'CSM', '#ea580c', '#ffffff', '#111827', 61, 'solid', 'france', 3),
          makeClub('fra-d3-10', 'FC Meribel', 'FCM', '#0369a1', '#facc15', '#0c4a6e', 60, 'stripes', 'france', 3),
        ],
      },
    ],
  },
};

export const NATIONAL_TEAMS = [
  makeClub('nat-eng', 'England', 'ENG', '#f8fafc', '#1d4ed8', '#1d4ed8', 88, 'solid', 'world', 1),
  makeClub('nat-esp', 'Spain', 'ESP', '#dc2626', '#facc15', '#1d4ed8', 90, 'solid', 'world', 1),
  makeClub('nat-fra', 'France', 'FRA', '#1e3a8a', '#ffffff', '#ffffff', 91, 'solid', 'world', 1),
  makeClub('nat-ger', 'Germany', 'GER', '#f8fafc', '#111827', '#111827', 87, 'solid', 'world', 1),
  makeClub('nat-ita', 'Italy', 'ITA', '#1d4ed8', '#ffffff', '#ffffff', 85, 'solid', 'world', 1),
  makeClub('nat-bra', 'Brazil', 'BRA', '#facc15', '#16a34a', '#1d4ed8', 89, 'solid', 'world', 1),
  makeClub('nat-arg', 'Argentina', 'ARG', '#7dd3fc', '#ffffff', '#111827', 91, 'stripes', 'world', 1),
  makeClub('nat-por', 'Portugal', 'POR', '#b91c1c', '#15803d', '#15803d', 88, 'solid', 'world', 1),
  makeClub('nat-ned', 'Netherlands', 'NED', '#f97316', '#111827', '#111827', 86, 'solid', 'world', 1),
  makeClub('nat-usa', 'United States', 'USA', '#f8fafc', '#1d4ed8', '#dc2626', 80, 'hoops', 'world', 1),
  makeClub('nat-jpn', 'Japan', 'JPN', '#1e40af', '#ffffff', '#1e40af', 82, 'solid', 'world', 1),
  makeClub('nat-mar', 'Morocco', 'MAR', '#b91c1c', '#15803d', '#15803d', 83, 'solid', 'world', 1),
];

export function getAllClubs() {
  const list = [];
  for (const league of Object.values(LEAGUES)) {
    for (const div of league.divisions) {
      for (const club of div.clubs) {
        list.push(club);
      }
    }
  }
  return list;
}

export function getClubById(id) {
  return getAllClubs().find((c) => c.id === id) || NATIONAL_TEAMS.find((c) => c.id === id) || null;
}

export function getDivision(leagueId, tier) {
  const league = LEAGUES[leagueId];
  if (!league) return null;
  return league.divisions.find((d) => d.tier === tier) || null;
}
