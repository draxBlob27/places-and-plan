import { distance } from './roads.js';

export const aliases = {
  'Ferozepur Jhirka': ['Firozpur Jhirka', 'Ferozpur Jhirka', 'Regarh'],
  Waknaghat: ['Wakna Ghat'],
  Mettupalayam: ['Mettupalaiyam', 'Mettuppalayam'],
  Gwalior: ['ग्वालियर'],
  Gorakhpur: ['गोरखपुर'],
  Meerut: ['मेरठ'],
  Shirdi: ['Sainagar', 'Sai Baba Shirdi'],
  Katra: ['Vaishno Devi', 'Mata Vaishno Devi'],
  Bodhgaya: ['Bodh Gaya', 'Buddha Gaya'],
  Thekkady: ['Periyar', 'Periyar National Park'],
  Kaziranga: ['Kaziranga National Park', 'Kohora'],
  Auli: ['Auli Ski Resort'],
  Kumbhalgarh: ['Kumbhalgarh Fort'],
  Wagah: ['Wagah Border', 'Attari Border'],
  Ulundurpettai: ['Ulundurpet'],
  Viluppuram: ['Villupuram'],
  Vrindavan: ['Brindavan', 'Vrindaban', 'वृंदावन'],
  Kanpur: ['Cawnpore', 'कानपुर'],
  Jaisalmer: ['Golden City', 'जैसलमेर'],
  Ujjain: ['Mahakal', 'महाकाल'],
  Srirangam: ['Sri Rangam'],
  Chug: ['Chug Valley'],
  Cherrapunji: ['Sohra', 'Cherrapunjee'],
  Rāmnagar: ['Jim Corbett', 'Corbett National Park'],
  'Sawai Madhopur': ['Ranthambore'],
  'Araku Valley': ['Araku'],
  Munsyari: ['Munsiyari'],
  'Ajanta Caves': ['Ajanta'],
  Kaza: ['Spiti', 'Spiti Valley'],
  Diskit: ['Nubra', 'Nubra Valley'],
  Hundar: ['Hunder'],
  Lonavala: ['Lonavla'],
  Gulmarg: ['Gul Marg'],
  Kovalam: ['Kovalam Beach'],
  Pattadakal: ['Pattadakallu'],
  Bhedaghat: ['Bheraghat'],
  Mandarmani: ['Mandarmoni'],
  Bandipur: ['Bandipur National Park'],
  Khajuraho: ['Khajuraho temples'],
  Delhi: ['New Delhi', 'Dilli', 'NCR', 'नई दिल्ली', 'दिल्ली'],
  Bengaluru: ['Bangalore', 'Bengalooru', 'BLR', 'ಬೆಂಗಳೂರು'],
  Mysuru: ['Mysore', 'ಮೈಸೂರು'],
  Mumbai: ['Bombay', 'मुंबई'],
  Puducherry: ['Pondicherry', 'Pondy'],
  Goa: ['Panjim', 'Panaji', 'North Goa', 'Goa Panjim'],
  Pune: ['Poona', 'पुणे'],
  Jaipur: ['Pink City', 'जयपुर'],
  Kolkata: ['Calcutta', 'কলকাতা'],
  Chennai: ['Madras', 'சென்னை'],
  Kochi: ['Cochin', 'Ernakulam', 'കൊച്ചി'],
  Gurugram: ['Gurgaon'],
  Varanasi: ['Benares', 'Kashi', 'Banaras'],
  Hyderabad: ['Secunderabad', 'హైదరాబాద్'],
  Ooty: ['Udhagamandalam', 'Ootacamund'],
  Madikeri: ['Coorg', 'Kodagu'],
  Thiruvananthapuram: ['Trivandrum'],
  Kozhikode: ['Calicut'],
  Mangaluru: ['Mangalore'],
  Alappuzha: ['Alleppey', 'Allepy', 'Alleppy'],
  Mahabalipuram: ['Mamallapuram'],
  Prayagraj: ['Allahabad'],
  Bhubaneswar: ['Bhubaneshwar'],
  Hubballi: ['Hubli'],
  Shivamogga: ['Shimoga'],
  Alibag: ['Alibaug'],
  Chikkamagaluru: ['Chikmagalur', 'Chikkamagalur'],
  Belagavi: ['Belgaum'],
  Visakhapatnam: ['Vizag', 'Vishakhapatnam'],
  Ahmedabad: ['Amdavad'],
  Vadodara: ['Baroda'],
  Guwahati: ['Gauhati'],
  'Chhatrapati Sambhajinagar': ['Aurangabad'],
  Tiruchirappalli: ['Trichy'],
  Kodaikanal: ['Kodai'],
  Kanyakumari: ['Cape Comorin'],
  Channapattana: ['Channapatna'],
  Bolpur: ['Santiniketan', 'Shantiniketan'],
  Amritsar: ['ਅੰਮ੍ਰਿਤਸਰ'],
  Nashik: ['Nasik'],
  Dehradun: ['Dehra Dun'],
  Hampi: ['Hampe'],
  Rameswaram: ['Rameshwaram'],
  Thanjavur: ['Tanjore'],
  Vijayapura: ['Bijapur Karnataka'],
  Tumakuru: ['Tumkur'],
  Biruru: ['Birur'],
  Hoskote: ['Hoskote Bengaluru', 'Hosakote'],
  Tirupati: ['Tirupathi'],
  Kanchipuram: ['Kancheepuram', 'Kancheepuram Tamil Nadu', 'Kanchi'],
  Gonikoppalu: ['Gonikoppal'],
  Kalpetta: ['Wayanad'],
  Thrissur: ['Trichur'],
  Dharamshala: ['Dharamsala', 'McLeod Ganj', 'McLeodganj'],
  Mussoorie: ['Landour', 'Mussourie'],
  Mahabaleshwar: ['Mahabaleswar'],
  Kundapura: ['Kundapur'],
  Kannur: ['Cannanore'],
  Manali: ['Old Manali', 'मनाली'],
  Nainital: ['Naini Tal'],
  Shimla: ['Simla'],
  Digha: ['Digha Beach'],
  Nagpur: ['नागपुर'],
  Udaipur: ['उदयपुर'],
  Agra: ['आगरा'],
  Gokarna: ['Gokarn'],
  Udupi: ['Udipi'],
  Guruvayur: ['Guruvayoor'],
  Mathura: ['मथुरा'],
  Rishikesh: ['Hrishikesh'],
};
export function norm(str) {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/[-.’', ]+/g, ' ');
}
export function cities({ towns, guideNames }) {
  const used = new Set(),
    guides = new Set(guideNames);
  return towns.map(([name, state, y, x, node, large]) => {
    const primary = !used.has(name);
    used.add(name);
    const names = [name, name + ' ' + state, ...(primary ? aliases[name] || [] : [])];
    return {
      id: y + '-' + x,
      name,
      state,
      pos: [y, x],
      node,
      large,
      primary,
      full: primary && guides.has(name),
      terms: names.map(norm),
    };
  });
}
export function matches(all, term, limit = 8) {
  const q = norm(term);
  const hits = [];
  for (const city of all) {
    let score = 0;
    for (const key of city.terms) {
      const n =
        key === q
          ? 50
          : key.startsWith(q)
            ? 30
            : key.includes(' ' + q)
              ? 16
              : key.includes(q)
                ? 7
                : 0;
      if (n > score) score = n;
    }
    if (score) hits.push({ city, score: score + (city.full ? 5 : 0) + (city.large ? 2 : 0) });
  }
  return hits
    .sort((a, b) => b.score - a.score || a.city.name.length - b.city.name.length)
    .slice(0, limit)
    .map((h) => h.city);
}
export function parseTrip(text) {
  const pair = text.trim().split(/\s+(?:to|से|–|—|-)\s+|\s*(?:→|->|⇒)\s*/i);
  return pair.length === 2 && pair.every(Boolean) ? pair : null;
}
export function guideFor(dest, items) {
  return dest.primary
    ? items.filter((p) => p.city === dest.name && (!p.pos || distance(p.pos, dest.pos) < 55))
    : [];
}
export function roadTime(s) {
  const mins = Math.max(5, Math.round(s / 300) * 5),
    h = Math.floor(mins / 60),
    m = mins % 60;
  return [h ? h + ' hr' : '', m ? m + ' min' : ''].filter(Boolean).join(' ');
}
export function artFor(dish) {
  const specials = [
    /saag|palak/,
    /shahi paneer|mattar paneer|matar paneer/,
    /bhujia|ganthiya|mandakki|murukku|thattai|madras mixture|thenkuzhal|seedai/,
    /chapati|khakhra/,
    /pizza/,
    /thukpa/,
    /strawberr/,
    /tiramisu/,
    /ragi mudde/,
    /paddu|paniyaram/,
    /english breakfast/,
    /caramel custard/,
    /crab/,
    /sea buckthorn/,
    /cinnamon roll/,
    /idiyappam/,
  ];
  const regional = specials.findIndex((r) => r.test(dish.toLowerCase()));
  if (regional >= 0) return 32 + regional;
  const second = [
    /kachori/,
    /phirni|kheer|basundi|rice pudding|rabdi/,
    /kulcha|naan/,
    /dal makhani/,
    /vada pav|wada pav/,
    /pakor|bhajji|bonda/,
    /jalebi/,
    /lassi|jigarthanda/,
    /tandoori murgh|chicken tangri/,
    /momo|har gau/,
    /bhatur|poori|puri bhaji/,
    /kulfi/,
    /medu vada/,
    /maddur vada/,
    /coffee|latte|espresso/,
    /misal/,
  ];
  const match = second.findIndex((r) => r.test(dish.toLowerCase()));
  if (match >= 0) return 16 + match;
  const groups = [
    /dos[aie]|pesara|uttap|appam/,
    /bir[iy]|pulao|biry|rice/,
    /curry|cafreal|gatte ki sabzi|haleem|undhiyu|chicken|murgh|maas|chana masala|rassa|korma|nihari|kofta|tikka masala|rogan|xacuti|vindaloo|chole|dal makhani|chokha|bhature/,
    /thali\b|oota|meal|baati|bisi bele|combo|dham/,
    /par[aao]|kulcha|roti|bhakri|thalipeeth|naan|porotta|rotti/,
    /samosa|kachori|pakora|bonda|vada$|pattice|aloo chop|fritter|vadai/,
    /idli|upma|sambar|vada sambar|chutney/,
    /chaat|chat |dahi|sev|bhel|panipuri|pani puri|pav bhaji roll|khaman|khandvi/,
    /kebab|kabab|tikka|tandoor|tujji|pasanda|pork|seekh/,
    /jamun|rasgulla|ras malai|rasmalai|ladoo|malpua|jalebi|rasagol/,
    /pak$|mithai|sweet|barfi|burfi|laddu|athirasam|petha|peda|halwa|churma|katli|pinni|sandesh|kalakand|chikki|poda|khaja|sutarfeni|dhokla|mishti|shrikhand|kheer|phirni|basundi|rabdi|aamras|payasam/,
    /fish|prawn|pomfret|anjal|bangda|tenga/,
    /chai|tea|coffee|latte|kulfi|lassi|falooda|jigarthanda|shikanji|biscuit/,
    /dal|khich|rasam|kadhi|rajma|avial|pongal/,
    /pav|pao|misal|bun|bhaji|cutlet|roll|bhurji/,
    /croissant|bread|toast|pastry|cheesecake|waffle|cake|pie$|sourdough|sandwich|bakery/,
  ];
  const i = groups.findIndex((r) => r.test(dish.toLowerCase()));
  return i < 0 ? null : i;
}

// Illustrated category symbols, never photographs of the actual property.
export function artForSight(name) {
  const rules = [
    [13, /railway|rail museum|terminus|train|toy train/i],
    [
      2,
      /museum|art gallery|sangrahalaya|exhibition|research (centre|foundation)|janapada loka|archeolog|institution|centre on camel/i,
    ],
    [6, /basilica|church|cathedral|chapel/i],
    [1, /\bfort\b|fortress|citadel|\bgad\b|castle|shaniwar wada/i],
    [5, /^taj mahal$/i],
    [0, /palace|mahal|rajwada|haveli/i],
    [9, /falls|cascade/i],
    [8, /beach|bay\b|lighthouse|coast|marine drive|seafront/i],
    [12, /sanctuary|biological|zoo|wildlife|national park|bird|safari|nature park/i],
    [10, /lake|dam\b|river|island|backwater|ghat\b|barrage|reservoir|pykara/i],
    [14, /cave|rock shelter|rock.cut/i],
    [3, /garden|park|estate|botanical|orchard|bagh|maidan|chashme shahi/i],
    [7, /gate|arch\b|gateway|red sandstone/i],
    [11, /himalaya|dhankar|kibber|tso |key monastery|snow|gulmarg|rohtang/i],
    [
      4,
      /meenakshi|chamundi|virupaksha|brihadisvara|vittala|shore temple|ranganathaswamy|murudeshwara|chennakeshava|hoysaleswara|omkareshwara|thiruv|kapaleesh|padmanabha|matha/i,
    ],
  ];
  return 48 + (rules.find(([, rule]) => rule.test(name))?.[0] ?? 15);
}
