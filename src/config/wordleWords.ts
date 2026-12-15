import { createHash } from 'node:crypto';

export type WordleCellState = 'green' | 'yellow' | 'gray';

const TURKISH_FIVE_LETTER_RE = /^[A-ZÇĞİÖŞÜ]{5}$/u;

/**
 * Normalizes a string to uppercase using Turkish locale rules (`i` -> `İ`, `ı` -> `I`).
 */
export function toTurkishUpper(input: string): string {
  return input.trim().toLocaleUpperCase('tr-TR');
}

/**
 * Validates that a normalized string is exactly 5 Turkish letters.
 */
export function isValidTurkishWordleGuess(input: string): boolean {
  const normalized = toTurkishUpper(input);
  return TURKISH_FIVE_LETTER_RE.test(normalized);
}

/**
 * Standard 2-pass Wordle evaluation (handles duplicate letters accurately).
 */
export function evaluateWordleGuess(guessRaw: string, secretRaw: string): WordleCellState[] {
  const guess = [...toTurkishUpper(guessRaw)];
  const secret = [...toTurkishUpper(secretRaw)];
  const result: WordleCellState[] = Array.from({ length: secret.length }, () => 'gray');
  const remainingCounts = new Map<string, number>();

  for (let i = 0; i < secret.length; i += 1) {
    const s = secret[i]!;
    const g = guess[i];
    if (g === s) {
      result[i] = 'green';
    } else {
      remainingCounts.set(s, (remainingCounts.get(s) ?? 0) + 1);
    }
  }

  for (let i = 0; i < secret.length; i += 1) {
    if (result[i] === 'green') continue;
    const g = guess[i];
    if (!g) continue;
    const count = remainingCounts.get(g) ?? 0;
    if (count > 0) {
      result[i] = 'yellow';
      remainingCounts.set(g, count - 1);
    }
  }

  return result;
}

export function formatWordleEmojiRow(states: WordleCellState[]): string {
  return states.map((s) => (s === 'green' ? '🟩' : s === 'yellow' ? '🟨' : '⬛')).join('');
}

/**
 * Curated bank of recognizable, everyday 5-letter Turkish words (filtered at load time for exact 5-letter safety).
 */
const RAW_WORDLE_WORDS: readonly string[] = [
  'KALEM',
  'KİTAP',
  'MASAJ',
  'DENİZ',
  'GÜNEŞ',
  'BULUT',
  'YAĞIZ',
  'YILDIZ', // filtered out automatically if != 5
  'ÇİÇEK',
  'BAHÇE',
  'ORMAN',
  'NEHİR',
  'DAĞCI',
  'KÖPRÜ',
  'SOKAK',
  'CADDE',
  'ŞEHİR',
  'ÜLKE', // filtered
  'DÜNYA',
  'EVREN',
  'ZAMAN',
  'SABAH',
  'AKŞAM',
  'GECE', // filtered
  'YARIN',
  'BUGÜN',
  'HAFTA',
  'AYLIK',
  'MEVSİM', // filtered
  'BAHAR',
  'SOĞUK',
  'SICAK',
  'SERİN',
  'RÜZGAR', // filtered
  'FIRTINA', // filtered
  'ŞİMŞEK', // filtered
  'KARLI',
  'SİSLİ',
  'KUMSAL', // filtered
  'DALGA',
  'YELKEN', // filtered
  'GEMİ', // filtered
  'VAPUR',
  'TREN', // filtered
  'METRO',
  'UÇAK', // filtered
  'ROKET',
  'RADAR',
  'LAZER',
  'ROBOT',
  'EKRAN',
  'KLAVYE', // filtered
  'FARELER', // filtered
  'OYUN', // filtered
  'KUPON',
  'ÖDÜL', // filtered
  'PUAN', // filtered
  'TAKIM',
  'KADRO',
  'KAPTAN', // filtered
  'KALE', // filtered
  'GOLCÜ',
  'SAHA', // filtered
  'HAKEM',
  'DERBİ',
  'TURNUVA', // filtered
  'FİNAL',
  'ZAFER',
  'REKOR',
  'HAMLE',
  'STRATEJİ', // filtered
  'SAVAŞ',
  'BARIŞ',
  'KALKAN', // filtered
  'KILIÇ',
  'BIÇAK',
  'OKÇU', // filtered
  'NİŞAN',
  'HEDEF',
  'BOMBA',
  'MAYIN',
  'SİPER',
  'KAHVE',
  'ÇAYCI',
  'SÜTLÜ',
  'ŞEKER',
  'TUZLU',
  'EKMEK',
  'SİMİT',
  'BÖREK',
  'ÇÖREK',
  'PASTA',
  'KEBAP',
  'DÖNER',
  'KÖFTE',
  'PİLAV',
  'ÇORBA',
  'SALATA', // filtered
  'MEYVE',
  'SEBZE',
  'ELMA', // filtered
  'ARMUT',
  'KİRAZ',
  'VİŞNE',
  'ÇİLEK',
  'KAVUN',
  'ÜZÜM', // filtered
  'İNCİR',
  'LİMON',
  'HURMA',
  'CEVİZ',
  'BADEM',
  'FISTIK', // filtered
  'FINDIK', // filtered
  'ZEYTİN', // filtered
  'PEYNİR', // filtered
  'REÇEL',
  'TEREYAĞ', // filtered
  'BALIK',
  'TAVUK',
  'ASLAN',
  'KAPLAN', // filtered
  'KARTAL', // filtered
  'ŞAHİN',
  'SERÇE',
  'KUMRU',
  'TURNA',
  'HOROZ',
  'ÖRDEK',
  'YUNUS',
  'KÖPEK',
  'TİLKİ',
  'ÇAKAL',
  'GEYİK',
  'ZEBRA',
  'PANDA',
  'KOALA',
  'YILAN',
  'AKREP',
  'BÖCEK',
  'SİNEK',
  'ARICI',
  'MÜZİK',
  'ŞARKI',
  'TÜRKÜ',
  'RİTİM',
  'BESTE',
  'GİTAR',
  'KEMAN',
  'DAVUL',
  'KAVAL',
  'ZURNA',
  'SAHNE',
  'KONSER', // filtered
  'ALBÜM',
  'VİDEO',
  'KANAL',
  'YAYIN',
  'SESLİ',
  'RADYO',
  'SİNEMA', // filtered
  'ROMAN',
  'HİKAYE', // filtered
  'MASAL',
  'ŞİİR', // filtered
  'YAZAR',
  'ŞAİR', // filtered
  'RESİM',
  'TABLO',
  'BOYA', // filtered
  'FIRÇA',
  'HEYKEL', // filtered
  'SANAT',
  'KÜLTÜR', // filtered
  'TARİH',
  'BİLİM',
  'FİZİK',
  'KİMYA',
  'MANTIK', // filtered
  'TEORİ',
  'DENEY',
  'KURAL',
  'YASA', // filtered
  'HAKLI',
  'SUÇLU',
  'KARAR',
  'DAVA', // filtered
  'AVUKAT', // filtered
  'DOKTOR', // filtered
  'HEMŞİRE', // filtered
  'PİLOT',
  'ŞOFÖR',
  'AŞÇI', // filtered
  'BERBER', // filtered
  'TERZİ',
  'MANAV',
  'KASAP',
  'BAKKAL', // filtered
  'ESNAF',
  'TÜCCAR', // filtered
  'MEMUR',
  'MÜDÜR',
  'LİDER',
  'ÜSTAT',
  'ÇIRAK',
  'KALFA',
  'ÖĞRENCİ', // filtered
  'SINIF',
  'SINAV',
  'KARNE',
  'TAHTA',
  'TEBEŞİR', // filtered
  'DEFTER', // filtered
  'SİLGİ',
  'ÇANTA',
  'DOLAP',
  'SEHPA',
  'KOLTUK', // filtered
  'YATAK',
  'YASTIK', // filtered
  'PERDE',
  'LAMBA',
  'AMPUL',
  'AYNA', // filtered
  'TARAK',
  'SABUN',
  'HAVLU',
  'ÇORAP',
  'KEMER',
  'CEKET',
  'PALTO',
  'KAZAK',
  'TİŞÖRT', // filtered
  'ŞAPKA',
  'BERE', // filtered
  'ATKI', // filtered
  'ÇİZME',
  'TERLİK', // filtered
  'YÜZÜK',
  'KOLYE',
  'KÜPE', // filtered
  'SAAT', // filtered
  'ALTIN',
  'GÜMÜŞ',
  'BAKIR',
  'DEMİR',
  'ÇELİK',
  'ELMAS',
  'YAKUT',
  'ZÜMRÜT', // filtered
  'MERCAN', // filtered
  'SEDİR',
  'ÇINAR',
  'KAVAK',
  'SÖĞÜT',
  'LADİN',
  'MEŞE', // filtered
  'PALMİYE', // filtered
  'BİTKİ',
  'TOHUM',
  'YAPRAK', // filtered
  'GÖVDE',
  'KABUK',
  'SALKIM', // filtered
  'DEMET',
  'BUKET',
  'BEYAZ',
  'SİYAH',
  'YEŞİL',
  'PEMBE',
  'BORDO',
  'LİLA', // filtered
  'KREM', // filtered
  'GÜZEL',
  'ÇİRKİN', // filtered
  'BÜYÜK',
  'KÜÇÜK',
  'GENİŞ',
  'UZUN', // filtered
  'KISA', // filtered
  'DERİN',
  'YÜKSEK', // filtered
  'ALÇAK',
  'HIZLI',
  'YAVAŞ',
  'GÜÇLÜ',
  'ZAYIF',
  'SAĞLAM', // filtered
  'TEMİZ',
  'KİRLİ',
  'PARLAK', // filtered
  'SÖNÜK',
  'CANLI',
  'SAKİN',
  'MUTLU',
  'ÜZGÜN',
  'KIZGIN', // filtered
  'CESUR',
  'KORKAK', // filtered
  'DÜRÜST', // filtered
  'CÖMERT', // filtered
  'NAZİK',
  'KİBAR',
  'AKILLI', // filtered
  'ZEVKLİ', // filtered
  'NEŞELİ', // filtered
  'ŞANSLI', // filtered
  'SEVGİ',
  'SAYGI',
  'GÜVEN',
  'DOSTLUK', // filtered
  'KANKA',
  'ORTAK',
  'KOMŞU',
  'KONUK',
  'AİLE', // filtered
  'KARDEŞ', // filtered
  'KUZEN',
  'YEĞEN',
  'GELİN',
  'DAMAT',
  'DÜĞÜN',
  'BAYRAM', // filtered
  'TATİL',
  'GEZİ', // filtered
  'TURİST', // filtered
  'OTEL', // filtered
  'PANSİYON', // filtered
  'ÇADIR',
  'KAMP', // filtered
  'ATEŞ', // filtered
  'KÖZ', // filtered
  'DUMAN',
  'KIVILCIM', // filtered
  'BUHAR',
  'YAĞMUR', // filtered
  'DOLU', // filtered
  'BUZUL',
  'KUTUP',
  'ÇÖL', // filtered
  'VAHA', // filtered
  'OVASI',
  'YAYLA',
  'TEPE', // filtered
  'ZİRVE',
  'KRATER', // filtered
  'VOLKAN', // filtered
  'DEPREM', // filtered
  'HEYELAN', // filtered
  'TAŞKIN', // filtered
  'MADEN',
  'PETROL', // filtered
  'KÖMÜR',
  'ENERJİ', // filtered
  'GÜNEŞ',
  'AYDIN',
  'GÖLGE',
  'BUZLU',
  'KURU', // filtered
  'ISLAK',
  'NEMLİ',
  'BOŞLUK', // filtered
  'DOLMA',
  'SARMA',
  'BÜTÜN',
  'YARIM',
  'ÇEYREK', // filtered
  'TEKİL',
  'ÇOĞUL',
  'ÇİFTE',
  'SIRA', // filtered
  'DİZİN',
  'LİSTE',
  'TABAN',
  'TAVAN',
  'DUVAR',
  'TUGLA',
  'TUĞLA',
  'BETON',
  'AHŞAP',
  'CAMCI',
  'KAPI', // filtered
  'KİLİT',
  'ANAHTAR', // filtered
  'ZİNCİR', // filtered
  'HALAT',
  'DÜĞÜM',
  'İPLİK',
  'KUMAŞ',
  'KETEN',
  'PAMUK',
  'YÜNLÜ',
  'ATLAS',
  'KADİFE', // filtered
  'DERİ', // filtered
  'SÜET', // filtered
  'KUTU', // filtered
  'PAKET',
  'TORBA',
  'KESE', // filtered
  'SEPET',
  'KASA', // filtered
  'SANDIK', // filtered
  'VALİZ',
  'BAVUL',
  'BİLET',
  'PASAPORT', // filtered
  'HARİTA', // filtered
  'PUSULA', // filtered
  'DÜRBÜN', // filtered
  'FENER',
  'MEŞALE', // filtered
  'MUM', // filtered
  'KİBRİT', // filtered
  'ÇAKMAK', // filtered
  'BIÇAK',
  'ÇATAL',
  'KAŞIK',
  'TABAK',
  'BARDAK', // filtered
  'FİNCAN', // filtered
  'KADEH',
  'SÜRAHİ', // filtered
  'TAVA', // filtered
  'KAZAN',
  'KEPÇE',
  'RENDE',
  'SÜZGEÇ', // filtered
  'TEPSİ',
  'FIRIN',
  'OCAK', // filtered
  'SOBACI', // filtered
  'KÜREK',
  'ÇAPA', // filtered
  'ORAK', // filtered
  'BALTA',
  'ÇEKİÇ',
  'PENSE',
  'VİDA', // filtered
  'ÇİVİ', // filtered
  'SOMUN',
  'CİVATA', // filtered
  'MATKAP', // filtered
  'TESTERE', // filtered
  'CETVEL', // filtered
  'PERGEL', // filtered
  'İLETKİ', // filtered
  'TERAZİ', // filtered
  'KANTAR', // filtered
  'METRE',
  'LİTRE',
  'GRAM', // filtered
  'KİLO', // filtered
  'TONAJ',
  'HACİM',
  'KÜTLE',
  'BASINÇ', // filtered
  'İVME', // filtered
  'KUVVET', // filtered
  'DİRENÇ', // filtered
  'AKIM', // filtered
  'VOLTAJ', // filtered
  'DEVRE',
  'KABLO',
  'PİL', // filtered
  'BATARYA', // filtered
  'MOTOR',
  'VİTES',
  'FREN', // filtered
  'DEBRİYAJ', // filtered
  'PEDAL',
  'JANT', // filtered
  'LASTİK', // filtered
  'EGZOZ',
  'FAR', // filtered
  'KORNA',
  'BAGAJ',
  'KAPUT',
  'TAMPON', // filtered
  'VİRAJ',
  'KAVŞAK', // filtered
  'TÜNEL',
  'GEÇİT',
  'DURAK',
  'LİMAN',
  'İSKELE', // filtered
  'RIHTIM', // filtered
  'PİST', // filtered
  'HANGAR', // filtered
  'KULE', // filtered
  'KUBBE',
  'KEMER',
  'SÜTUN',
  'AVLU', // filtered
  'TERAS',
  'BALKON', // filtered
  'GARAJ',
  'KİLER',
  'BODRUM', // filtered
  'ÇATI', // filtered
  'BACA', // filtered
  'OLUK', // filtered
  'BORU', // filtered
  'MUSLUK', // filtered
  'VANA', // filtered
  'POMPA',
  'KAZAN',
  'RADYATÖR', // filtered
  'KLİMA',
  'SOBA', // filtered
  'ŞÖMİNE', // filtered
  'HALI', // filtered
  'KİLİM',
  'PASPA', // filtered
  'KÜP', // filtered
  'VAZO', // filtered
  'SAKSI',
  'ÇERÇEVE', // filtered
  'ALBÜM',
  'POSTER', // filtered
  'AFİŞ', // filtered
  'BROŞÜR', // filtered
  'DERGİ',
  'GAZETE', // filtered
  'BÜLTEN', // filtered
  'HABER',
  'MANŞET', // filtered
  'KÖŞE', // filtered
  'YORUM',
  'MESAJ',
  'YANIT',
  'SOHBET', // filtered
  'MUHABBET', // filtered
  'ŞAKA', // filtered
  'ESPRİ',
  'MİZAH',
  'KAHKAHA', // filtered
  'GÜLÜŞ',
  'TEBESSÜM', // filtered
  'BAKIŞ',
  'DURUŞ',
  'YÜRÜYÜŞ', // filtered
  'KOŞU', // filtered
  'YARIŞ',
  'BİTİŞ',
  'ÇIKIŞ',
  'GİRİŞ',
  'DÖNÜŞ',
  'VARIŞ',
  'KALKIŞ', // filtered
  'İNİŞ', // filtered
  'UÇUŞ', // filtered
  'DALIŞ',
  'YÜZÜŞ',
  'ATIŞ', // filtered
  'VURUŞ',
  'TUTUŞ',
  'ÇEKİŞ',
  'İTİŞ', // filtered
  'BÜKÜŞ',
  'KIRIŞ',
  'ÇİZİŞ',
  'YAZIŞ',
  'OKUMA',
  'YAZMA',
  'ÇİZME',
  'BOYAMA', // filtered
  'KESME',
  'DELME',
  'DİKME',
  'ÖRME', // filtered
  'DOKUMA', // filtered
  'PİŞME',
  'YANMA',
  'DONMA',
  'ERİME',
  'AKMA', // filtered
  'SIZMA',
  'TAŞMA',
  'BATMA',
  'ÇIKMA',
  'DÜŞME',
  'KALKMA', // filtered
  'DURMA',
  'GEZME',
  'TOZMA',
  'SEÇME',
  'GEÇME',
  'AÇMA', // filtered
  'KAPAMA', // filtered
  'SATMA',
  'ALMA', // filtered
  'VERME',
  'BULMA',
  'KURMA',
  'BOZMA',
  'YAPMA',
  'ETME', // filtered
  'GÖRME',
  'DUYMA',
  'BİLME',
  'SEVME',
  'GÜLME',
  'AĞLAMA', // filtered
  'UYUMA',
  'UYANMA', // filtered
  'DOYMA',
  'İÇME', // filtered
  'YEME', // filtered
  'GİYME',
  'SOYMA',
  'YIKMA',
  'YAKMA',
  'DÖKME',
  'SERME',
  'SARMA',
  'SÜRME',
  'ÜZME', // filtered
  'KIZMA',
  'KÜSME',
  'BARIŞ',
  'ANLAM',
  'KAVRAM', // filtered
  'TERİM',
  'DEYİM',
  'ATASÖZÜ', // filtered
  'CÜMLE',
  'KELİME', // filtered
  'HECE', // filtered
  'HARF', // filtered
  'NOKTA',
  'VİRGÜL', // filtered
  'TİRE', // filtered
  'AYRAÇ',
  'PARAGRAF', // filtered
  'SATIR',
  'SAYFA',
  'BÖLÜM',
  'KISIM',
  'ÖNSÖZ',
  'ÖZET', // filtered
  'SONUÇ',
  'SEBEP',
  'NEDEN',
  'AMAÇ', // filtered
  'GAYE', // filtered
  'ÜLKÜ', // filtered
  'HAYAL',
  'RÜYA', // filtered
  'DÜŞÜN',
  'FİKİR',
  'GÖRÜŞ',
  'İNANÇ',
  'UMUT', // filtered
  'ÜMIT', // filtered
  'NEŞE', // filtered
  'KEYİF',
  'HUZUR',
  'RAHAT',
  'KONFOR', // filtered
  'LÜKS', // filtered
  'MODA', // filtered
  'TARZ', // filtered
  'STİL', // filtered
  'MARKA',
  'MODEL',
  'SERİ', // filtered
  'TİP', // filtered
  'ÇEŞİT',
  'TÜREV',
  'ÖRNEK',
  'NUMUNE', // filtered
  'KALIP',
  'ŞABLON', // filtered
  'TASARIM', // filtered
  'PROJE',
  'PLAN', // filtered
  'PROGRAM', // filtered
  'SİSTEM', // filtered
  'DÜZEN',
  'TERTİP', // filtered
  'KURAL',
  'İLKE', // filtered
  'DEĞER',
  'ÖNEM', // filtered
  'FAYDA',
  'YARAR',
  'ZARAR',
  'ZİYAN',
  'KAYIP',
  'KAZANÇ', // filtered
  'GELİR',
  'GİDER',
  'BÜTÇE',
  'FİYAT',
  'ÜCRET',
  'BEDEL',
  'TUTAR',
  'MİKTAR', // filtered
  'ADET', // filtered
  'SAYI', // filtered
  'RAKAM',
  'ORAN', // filtered
  'YÜZDE',
  'ÇARPIM', // filtered
  'TOPLAM', // filtered
  'FARK', // filtered
  'BÖLEN',
  'KALAN',
  'KESİR',
  'ÜS', // filtered
  'KÖK', // filtered
  'AÇI', // filtered
  'KENAR',
  'KÖŞE', // filtered
  'ÇEVRE',
  'ALAN', // filtered
  'ÇAP', // filtered
  'YARIÇAP', // filtered
  'DAİRE',
  'ÇEMBER', // filtered
  'KARE', // filtered
  'ÜÇGEN',
  'KÜRE', // filtered
  'KONİ', // filtered
  'PRİZMA', // filtered
  'PİRAMİT', // filtered
  'EKSEN',
  'DÜZLEM', // filtered
  'NOKTA',
  'DOĞRU',
  'EĞRİ', // filtered
  'KAVİS',
  'SARMAL', // filtered
  'YÖRÜNGE', // filtered
  'GEZEGEN', // filtered
  'UYDU', // filtered
  'GALAKSİ', // filtered
  'UZAY', // filtered
  'EVREN',
  'GÖK', // filtered
  'BURÇ', // filtered
  'FALCI',
  'BÜYÜ', // filtered
  'TILSıM', // filtered
  'MUSKA',
  'NAZAR',
  'BONCUK', // filtered
  'DİLEK',
  'DUA', // filtered
  'ŞÜKÜR',
  'SABIR',
  'AZİM', // filtered
  'GAYRET', // filtered
  'ÇABA', // filtered
  'EMEK', // filtered
  'ALIN', // filtered
  'TER', // filtered
  'BAŞARI', // filtered
  'ONUR', // filtered
  'GURUR',
  'ŞEREF',
  'NAMUS',
  'VİCDAN', // filtered
  'AHLAK',
  'ERDEM',
  'ADALET', // filtered
  'EŞİTLİK', // filtered
  'ÖZGÜR',
  'BAĞIMSIZ', // filtered
  'VATAN',
  'MİLLET', // filtered
  'BAYRAK', // filtered
  'SANCAK', // filtered
  'MARŞ', // filtered
  'DESTAN', // filtered
  'KAHRAMAN', // filtered
  'GAZİ', // filtered
  'ŞEHİT',
  'ASKER',
  'ORDU', // filtered
  'DONANMA', // filtered
  'BÖLÜK',
  'TABUR',
  'ALAY', // filtered
  'TUGAY',
  'TÜMEN',
  'KOLORDU', // filtered
  'NÖBET',
  'DEVRİYE', // filtered
  'KEŞİF',
  'BASKIN', // filtered
  'PUSU', // filtered
  'TUZAK',
  'KAPAN',
  'SIĞINAK', // filtered
  'KALE', // filtered
  'SUR', // filtered
  'BURÇ', // filtered
  'HENDEK', // filtered
  'SARAY',
  'KASIR',
  'KÖŞK', // filtered
  'KONAK',
  'YALI', // filtered
  'VİLLA',
  'KULÜBE', // filtered
  'OBASI',
  'KÖY', // filtered
  'KASABA', // filtered
  'İLÇE', // filtered
  'SEMT', // filtered
  'MAHALLE', // filtered
  'MEYDAN', // filtered
  'PARK', // filtered
  'PAZAR',
  'ÇARŞI',
  'HAN', // filtered
  'HAMAM',
  'CAMİ', // filtered
  'MİNARE', // filtered
  'TÜRBE',
  'MÜZE', // filtered
  'KÜTÜPHANE', // filtered
  'OKUL', // filtered
  'LİSE', // filtered
  'FAKÜLTE', // filtered
  'KAMPÜS', // filtered
  'YURT', // filtered
  'KANTİN', // filtered
  'KAFE', // filtered
  'LOKANTA', // filtered
  'FIRIN',
  'PASTANE', // filtered
  'ECZANE', // filtered
  'KLİNİK', // filtered
  'HASTANE', // filtered
  'BANKA',
  'BORSA',
  'ŞİRKET', // filtered
  'OFİS', // filtered
  'PLAZA',
  'FABRİKA', // filtered
  'ATÖLYE', // filtered
  'DEPO', // filtered
  'STOK', // filtered
  'KARGO',
  'POSTA',
  'ZARF', // filtered
  'PUL', // filtered
  'DAMGA',
  'MÜHÜR',
  'İMZA', // filtered
  'BELGE',
  'EVRAK',
  'DOSYA',
  'KLASÖR', // filtered
  'ARŞİV',
  'KAYIT',
  'RAPOR',
  'TUTANAK', // filtered
  'FORM', // filtered
  'ANKET',
  'OYLAMA', // filtered
  'SEÇİM',
  'SANDIK', // filtered
  'MECLİS', // filtered
  'KURUL',
  'HEYET',
  'KOMİTE', // filtered
  'DERNEK', // filtered
  'VAKIF',
  'KULÜP',
  'TOPLULUK', // filtered
  'GRUP', // filtered
  'EKİP', // filtered
  'TAYFA',
  'ÇETE', // filtered
  'KAFİLE', // filtered
  'KERVAN', // filtered
  'KONVOY', // filtered
  'FİLO', // filtered
  'SÜRÜ', // filtered
  'KÜME', // filtered
  'YIGIN',
  'YIĞIN',
  'TOPLU',
  'TENHA',
  'ISSIZ',
  'SESSİZ', // filtered
  'GÜRÜLTÜ', // filtered
  'YANKI',
  'TINI', // filtered
  'TON', // filtered
  'NOTA', // filtered
  'AKOR', // filtered
  'GAM', // filtered
  'SOLO', // filtered
  'DÜET', // filtered
  'KORO', // filtered
  'BANDO',
  'ORKESTRA', // filtered
  'ŞEF', // filtered
  'SOLİST', // filtered
  'VOKAL',
  'BASÇI',
  'PİYANO', // filtered
  'FLÜT', // filtered
  'ARP', // filtered
  'UD', // filtered
  'NEY', // filtered
  'BAĞLAMA', // filtered
  'SAZ', // filtered
  'TEF', // filtered
  'ZİL', // filtered
  'ÇAN', // filtered
  'GONG', // filtered
];

export const WORDLE_WORDS: readonly string[] = Array.from(
  new Set(
    RAW_WORDLE_WORDS.map((w) => toTurkishUpper(w)).filter((w) => TURKISH_FIVE_LETTER_RE.test(w)),
  ),
);

/**
 * Deterministically picks the daily 5-letter Turkish secret word for `(guildId, dayKey)`.
 */
export function getDailyWordleSecret(guildId: string, dayKey: string): string {
  const hash = createHash('sha256').update(`${guildId}:${dayKey}:visobot-wordle-v1`).digest();
  const num = hash.readUInt32BE(0);
  return WORDLE_WORDS[num % WORDLE_WORDS.length]!;
}

/**
 * Computes a sequential Wordle puzzle number since 2026-01-01.
 */
export function getWordlePuzzleNumber(dayKey: string): number {
  const [y, m, d] = dayKey.split('-').map(Number);
  const currentUtc = Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1);
  const epochUtc = Date.UTC(2026, 0, 1);
  return Math.max(1, Math.floor((currentUtc - epochUtc) / 86_400_000) + 1);
}
