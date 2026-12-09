import { randomInt } from 'node:crypto';

export interface ScrambleWordEntry {
  word: string;
  category: string;
}

export interface TriviaQuestionEntry {
  question: string;
  category: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
}

export interface MathChallengeEntry {
  expression: string;
  answer: number;
}

export const SCRAMBLE_WORDS: readonly ScrambleWordEntry[] = [
  { word: 'Efsane', category: 'Genel' },
  { word: 'Gökyüzü', category: 'Doğa' },
  { word: 'Yıldırım', category: 'Doğa' },
  { word: 'Kahraman', category: 'Genel' },
  { word: 'Macera', category: 'Genel' },
  { word: 'Fırtına', category: 'Doğa' },
  { word: 'Pusula', category: 'Keşif' },
  { word: 'Şampiyon', category: 'Oyun' },
  { word: 'Ejderha', category: 'Fantastik' },
  { word: 'Zümrüt', category: 'Değerli Taş' },
  { word: 'Kütüphane', category: 'Mekan' },
  { word: 'Strateji', category: 'Oyun' },
  { word: 'Gezegen', category: 'Uzay' },
  { word: 'Teleskop', category: 'Bilim' },
  { word: 'Galaksi', category: 'Uzay' },
  { word: 'Kıvılcım', category: 'Doğa' },
  { word: 'Sürpriz', category: 'Genel' },
  { word: 'Hazine', category: 'Keşif' },
  { word: 'Takım', category: 'Oyun' },
  { word: 'Komutan', category: 'Oyun' },
  { word: 'Kale', category: 'Oyun' },
  { word: 'Gizemli', category: 'Genel' },
  { word: 'Mücadele', category: 'Oyun' },
  { word: 'Arkadaş', category: 'Sosyal' },
  { word: 'Karanlık', category: 'Doğa' },
  { word: 'Bilgelik', category: 'Genel' },
  { word: 'Okyanus', category: 'Doğa' },
  { word: 'Yanardağ', category: 'Doğa' },
  { word: 'Denizaltı', category: 'Araç' },
  { word: 'Helikopter', category: 'Araç' },
  { word: 'Klakson', category: 'Günlük' },
  { word: 'Pencere', category: 'Günlük' },
  { word: 'Merdiven', category: 'Günlük' },
  { word: 'Çikolata', category: 'Yiyecek' },
  { word: 'Kahve', category: 'İçecek' },
  { word: 'Portakal', category: 'Meyve' },
  { word: 'Kelebek', category: 'Hayvan' },
  { word: 'Kaplan', category: 'Hayvan' },
  { word: 'Yunus', category: 'Hayvan' },
  { word: 'Şelale', category: 'Doğa' },
];

export const TRIVIA_QUESTIONS: readonly TriviaQuestionEntry[] = [
  {
    category: 'Coğrafya',
    question: 'Türkiye’nin yüzölçümü bakımından en büyük ili hangisidir?',
    options: ['Ankara', 'Konya', 'Sivas', 'Erzurum'],
    correctIndex: 1,
  },
  {
    category: 'Coğrafya',
    question: 'Dünyanın en uzun nehri olarak bilinen akarsu hangisidir?',
    options: ['Nil', 'Fırat', 'Tuna', 'Ren'],
    correctIndex: 0,
  },
  {
    category: 'Coğrafya',
    question: 'Japonya’nın başkenti hangi şehirdir?',
    options: ['Osaka', 'Kyoto', 'Tokyo', 'Nagoya'],
    correctIndex: 2,
  },
  {
    category: 'Bilim',
    question: 'Güneş sistemindeki en büyük gezegen hangisidir?',
    options: ['Satürn', 'Mars', 'Jüpiter', 'Neptün'],
    correctIndex: 2,
  },
  {
    category: 'Bilim',
    question: 'Su deniz seviyesinde kaç santigrat derecede kaynar?',
    options: ['90°C', '100°C', '110°C', '80°C'],
    correctIndex: 1,
  },
  {
    category: 'Bilim',
    question: 'Periyodik tabloda "Au" sembolü hangi elementi temsil eder?',
    options: ['Gümüş', 'Bakır', 'Alüminyum', 'Altın'],
    correctIndex: 3,
  },
  {
    category: 'Bilim',
    question: 'Işık hızına en yakın olan nedir?',
    options: ['Ses dalgası', 'Elektromanyetik dalga', 'Rüzgar', 'Deprem dalgası'],
    correctIndex: 1,
  },
  {
    category: 'Tarih',
    question: 'İstanbul kaç yılında fethedilmiştir?',
    options: ['1453', '1071', '1299', '1517'],
    correctIndex: 0,
  },
  {
    category: 'Tarih',
    question: 'Türkiye Cumhuriyeti hangi yılda ilan edilmiştir?',
    options: ['1919', '1920', '1923', '1924'],
    correctIndex: 2,
  },
  {
    category: 'Tarih',
    question: 'İlk kez Ay’a ayak basan astronot kimdir?',
    options: ['Yuri Gagarin', 'Buzz Aldrin', 'Neil Armstrong', 'Michael Collins'],
    correctIndex: 2,
  },
  {
    category: 'Teknoloji',
    question: 'HTTP kısaltmasının açılımında ilk "H" neyi ifade eder?',
    options: ['Host', 'Hypertext', 'Hardware', 'Hybrid'],
    correctIndex: 1,
  },
  {
    category: 'Teknoloji',
    question: 'Bir bayt (Byte) kaç bitten oluşur?',
    options: ['4', '8', '16', '32'],
    correctIndex: 1,
  },
  {
    category: 'Oyun',
    question: 'Minecraft oyunundaki yeşil patlayan yaratığın adı nedir?',
    options: ['Enderman', 'Zombie', 'Creeper', 'Ghast'],
    correctIndex: 2,
  },
  {
    category: 'Oyun',
    question: 'Satranç oyununda bir oyuncunun başlangıçta kaç taşı vardır?',
    options: ['12', '14', '16', '18'],
    correctIndex: 2,
  },
  {
    category: 'Kültür',
    question: 'İstiklal Marşı’nın yazarı kimdir?',
    options: ['Namık Kemal', 'Mehmet Akif Ersoy', 'Ziya Gökalp', 'Tevfik Fikret'],
    correctIndex: 1,
  },
  {
    category: 'Kültür',
    question: 'Mona Lisa tablosu hangi ressama aittir?',
    options: ['Michelangelo', 'Vincent van Gogh', 'Pablo Picasso', 'Leonardo da Vinci'],
    correctIndex: 3,
  },
  {
    category: 'Genel',
    question:
      'Bir futbol maçında aynı anda sahada iki takımdan toplam kaç oyuncu bulunur (kırmızı kart yoksa)?',
    options: ['20', '22', '24', '18'],
    correctIndex: 1,
  },
  {
    category: 'Genel',
    question: 'Bir haftada kaç saat vardır?',
    options: ['144', '168', '172', '196'],
    correctIndex: 1,
  },
  {
    category: 'Coğrafya',
    question: 'Avrupa ve Asya kıtalarını birbirine bağlayan boğazlardan biri hangisidir?',
    options: ['Cebelitarık', 'İstanbul Boğazı', 'Hürmüz', 'Bering'],
    correctIndex: 1,
  },
  {
    category: 'Bilim',
    question: 'İnsan vücudundaki en büyük iç organ hangisidir?',
    options: ['Böbrek', 'Mide', 'Karaciğer', 'Kalp'],
    correctIndex: 2,
  },
];

export function normalizeTurkishText(input: string): string {
  return input.trim().toLocaleLowerCase('tr-TR');
}

export function scrambleWord(
  word: string,
  picker: (maxExclusive: number) => number = randomInt,
): string {
  const letters = Array.from(word.toLocaleUpperCase('tr-TR'));
  if (letters.length <= 1) return letters.join('');

  const original = letters.join('');
  for (let attempt = 0; attempt < 8; attempt++) {
    const copy = [...letters];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = picker(i + 1);
      [copy[i], copy[j]] = [copy[j]!, copy[i]!];
    }
    const candidate = copy.join('');
    if (candidate !== original) {
      return candidate;
    }
  }

  return `${letters.slice(1).join('')}${letters[0]}`;
}

export function generateMathChallenge(
  picker: (min: number, maxInclusive: number) => number = (min, max) => randomInt(min, max + 1),
): MathChallengeEntry {
  const variant = picker(0, 3);

  if (variant === 0) {
    const a = picker(12, 45);
    const b = picker(3, 9);
    const c = picker(4, 15);
    return {
      expression: `${a} + ${b} × ${c}`,
      answer: a + b * c,
    };
  }

  if (variant === 1) {
    const a = picker(8, 22);
    const b = picker(6, 18);
    const c = picker(2, 6);
    return {
      expression: `(${a} + ${b}) × ${c}`,
      answer: (a + b) * c,
    };
  }

  if (variant === 2) {
    const a = picker(11, 24);
    const b = picker(4, 9);
    const c = picker(5, 25);
    return {
      expression: `${a} × ${b} - ${c}`,
      answer: a * b - c,
    };
  }

  const divisor = picker(3, 12);
  const quotient = picker(6, 20);
  const dividend = divisor * quotient;
  const extra = picker(5, 30);
  return {
    expression: `${dividend} ÷ ${divisor} + ${extra}`,
    answer: quotient + extra,
  };
}
