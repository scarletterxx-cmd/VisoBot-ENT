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
  // Doğa & Coğrafya
  { word: 'Gökyüzü', category: 'Doğa' },
  { word: 'Yıldırım', category: 'Doğa' },
  { word: 'Fırtına', category: 'Doğa' },
  { word: 'Kıvılcım', category: 'Doğa' },
  { word: 'Karanlık', category: 'Doğa' },
  { word: 'Okyanus', category: 'Doğa' },
  { word: 'Yanardağ', category: 'Doğa' },
  { word: 'Şelale', category: 'Doğa' },
  { word: 'Gökkuşağı', category: 'Doğa' },
  { word: 'Kasırga', category: 'Doğa' },
  { word: 'Buzdağı', category: 'Doğa' },
  { word: 'Çığlık', category: 'Doğa' },
  { word: 'İlkbahar', category: 'Doğa' },
  { word: 'Sonbahar', category: 'Doğa' },
  { word: 'Yağmur', category: 'Doğa' },
  { word: 'Papatya', category: 'Doğa' },
  { word: 'Karanfil', category: 'Doğa' },
  { word: 'Orkide', category: 'Doğa' },
  { word: 'Kanyon', category: 'Doğa' },
  { word: 'Bozkır', category: 'Doğa' },
  { word: 'Yarımada', category: 'Coğrafya' },
  { word: 'Takımada', category: 'Coğrafya' },
  { word: 'Ekvator', category: 'Coğrafya' },
  { word: 'Kutup', category: 'Coğrafya' },

  // Uzay & Bilim
  { word: 'Gezegen', category: 'Uzay' },
  { word: 'Teleskop', category: 'Bilim' },
  { word: 'Galaksi', category: 'Uzay' },
  { word: 'Astronot', category: 'Uzay' },
  { word: 'Göktaşı', category: 'Uzay' },
  { word: 'Kuyruklu', category: 'Uzay' },
  { word: 'Karadelik', category: 'Uzay' },
  { word: 'Yörünge', category: 'Uzay' },
  { word: 'Atmosfer', category: 'Bilim' },
  { word: 'Mikroskop', category: 'Bilim' },
  { word: 'Molekül', category: 'Bilim' },
  { word: 'Elektron', category: 'Bilim' },
  { word: 'Yerçekimi', category: 'Bilim' },
  { word: 'Mıknatıs', category: 'Bilim' },
  { word: 'Laboratuvar', category: 'Bilim' },
  { word: 'Oksijen', category: 'Bilim' },
  { word: 'Hidrojen', category: 'Bilim' },
  { word: 'Fotosentez', category: 'Bilim' },
  { word: 'Evrim', category: 'Bilim' },
  { word: 'Enerji', category: 'Bilim' },

  // Oyun & Fantastik
  { word: 'Şampiyon', category: 'Oyun' },
  { word: 'Ejderha', category: 'Fantastik' },
  { word: 'Strateji', category: 'Oyun' },
  { word: 'Komutan', category: 'Oyun' },
  { word: 'Mücadele', category: 'Oyun' },
  { word: 'Zindan', category: 'Fantastik' },
  { word: 'Büyücü', category: 'Fantastik' },
  { word: 'Şövalye', category: 'Fantastik' },
  { word: 'Kalkan', category: 'Oyun' },
  { word: 'Mızrak', category: 'Oyun' },
  { word: 'Kılıç', category: 'Oyun' },
  { word: 'Efsane', category: 'Oyun' },
  { word: 'Turnuva', category: 'Oyun' },
  { word: 'Seviye', category: 'Oyun' },
  { word: 'Karakter', category: 'Oyun' },
  { word: 'Envanter', category: 'Oyun' },
  { word: 'İksir', category: 'Fantastik' },
  { word: 'Tılsım', category: 'Fantastik' },
  { word: 'Labirent', category: 'Fantastik' },
  { word: 'Gölge', category: 'Fantastik' },
  { word: 'Korsan', category: 'Macera' },
  { word: 'Hazine', category: 'Macera' },
  { word: 'Pusula', category: 'Keşif' },
  { word: 'Kahraman', category: 'Genel' },

  // Teknoloji & İnternet
  { word: 'Klavye', category: 'Teknoloji' },
  { word: 'Monitör', category: 'Teknoloji' },
  { word: 'İşlemci', category: 'Teknoloji' },
  { word: 'Yazılım', category: 'Teknoloji' },
  { word: 'Donanım', category: 'Teknoloji' },
  { word: 'Algoritma', category: 'Teknoloji' },
  { word: 'İnternet', category: 'Teknoloji' },
  { word: 'Sunucu', category: 'Teknoloji' },
  { word: 'Şifreleme', category: 'Teknoloji' },
  { word: 'Kulaklık', category: 'Teknoloji' },
  { word: 'Mikrofon', category: 'Teknoloji' },
  { word: 'Batarya', category: 'Teknoloji' },
  { word: 'Kablosuz', category: 'Teknoloji' },
  { word: 'Veritabanı', category: 'Teknoloji' },
  { word: 'Tarayıcı', category: 'Teknoloji' },
  { word: 'Uygulama', category: 'Teknoloji' },

  // Hayvanlar
  { word: 'Kelebek', category: 'Hayvan' },
  { word: 'Kaplan', category: 'Hayvan' },
  { word: 'Yunus', category: 'Hayvan' },
  { word: 'Penguen', category: 'Hayvan' },
  { word: 'Zürafa', category: 'Hayvan' },
  { word: 'Kanguru', category: 'Hayvan' },
  { word: 'Baykuş', category: 'Hayvan' },
  { word: 'Kartal', category: 'Hayvan' },
  { word: 'Ahtapot', category: 'Hayvan' },
  { word: 'Kertenkele', category: 'Hayvan' },
  { word: 'Flamingo', category: 'Hayvan' },
  { word: 'Bukalemun', category: 'Hayvan' },
  { word: 'Sincap', category: 'Hayvan' },
  { word: 'Kirpi', category: 'Hayvan' },
  { word: 'Timsah', category: 'Hayvan' },
  { word: 'Balina', category: 'Hayvan' },

  // Yiyecek & İçecek
  { word: 'Çikolata', category: 'Yiyecek' },
  { word: 'Kahve', category: 'İçecek' },
  { word: 'Portakal', category: 'Meyve' },
  { word: 'Baklava', category: 'Tatlı' },
  { word: 'Dondurma', category: 'Tatlı' },
  { word: 'Limonata', category: 'İçecek' },
  { word: 'Makarna', category: 'Yiyecek' },
  { word: 'Peynir', category: 'Yiyecek' },
  { word: 'Karpuz', category: 'Meyve' },
  { word: 'Çilek', category: 'Meyve' },
  { word: 'Fındık', category: 'Yiyecek' },
  { word: 'Badem', category: 'Yiyecek' },
  { word: 'Kurabiye', category: 'Tatlı' },
  { word: 'Kestane', category: 'Yiyecek' },
  { word: 'Avokado', category: 'Meyve' },
  { word: 'Mandalina', category: 'Meyve' },

  // Spor & Müzik & Kültür
  { word: 'Basketbol', category: 'Spor' },
  { word: 'Voleybol', category: 'Spor' },
  { word: 'Hentbol', category: 'Spor' },
  { word: 'Okçuluk', category: 'Spor' },
  { word: 'Yüzücü', category: 'Spor' },
  { word: 'Hakem', category: 'Spor' },
  { word: 'Stadyum', category: 'Spor' },
  { word: 'Madalya', category: 'Spor' },
  { word: 'Piyano', category: 'Müzik' },
  { word: 'Keman', category: 'Müzik' },
  { word: 'Bateri', category: 'Müzik' },
  { word: 'Melodi', category: 'Müzik' },
  { word: 'Orkestra', category: 'Müzik' },
  { word: 'Tiyatro', category: 'Sanat' },
  { word: 'Sinema', category: 'Sanat' },
  { word: 'Heykel', category: 'Sanat' },

  // Araç, Mekan, Meslek & Günlük
  { word: 'Denizaltı', category: 'Araç' },
  { word: 'Helikopter', category: 'Araç' },
  { word: 'Klakson', category: 'Günlük' },
  { word: 'Pencere', category: 'Günlük' },
  { word: 'Merdiven', category: 'Günlük' },
  { word: 'Kütüphane', category: 'Mekan' },
  { word: 'Zümrüt', category: 'Değerli Taş' },
  { word: 'Pırlanta', category: 'Değerli Taş' },
  { word: 'Sürpriz', category: 'Genel' },
  { word: 'Gizemli', category: 'Genel' },
  { word: 'Arkadaş', category: 'Sosyal' },
  { word: 'Bilgelik', category: 'Genel' },
  { word: 'Macera', category: 'Genel' },
  { word: 'Mimar', category: 'Meslek' },
  { word: 'Mühendis', category: 'Meslek' },
  { word: 'Avukat', category: 'Meslek' },
  { word: 'Kaptan', category: 'Meslek' },
  { word: 'Gökdelen', category: 'Mekan' },
  { word: 'Havalimanı', category: 'Mekan' },
  { word: 'İstasyon', category: 'Mekan' },
  { word: 'Tramvay', category: 'Araç' },
  { word: 'Bisiklet', category: 'Araç' },
  { word: 'Motosiklet', category: 'Araç' },
  { word: 'Şemsiye', category: 'Günlük' },
  { word: 'Battaniye', category: 'Günlük' },
  { word: 'Sandalye', category: 'Günlük' },
  { word: 'Anahtar', category: 'Günlük' },
  { word: 'Gözlük', category: 'Günlük' },
  { word: 'Defter', category: 'Günlük' },
  { word: 'Takvim', category: 'Günlük' },
  { word: 'Bavul', category: 'Günlük' },
  { word: 'Fener', category: 'Günlük' },
];

export const TRIVIA_QUESTIONS: readonly TriviaQuestionEntry[] = [
  // ==================== COĞRAFYA (22) ====================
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
    category: 'Coğrafya',
    question: 'Avrupa ve Asya kıtalarını birbirine bağlayan boğazlardan biri hangisidir?',
    options: ['Cebelitarık', 'İstanbul Boğazı', 'Hürmüz', 'Bering'],
    correctIndex: 1,
  },
  {
    category: 'Coğrafya',
    question: 'Türkiye’nin en yüksek dağı hangisidir?',
    options: ['Erciyes Dağı', 'Kaçkar Dağı', 'Ağrı Dağı', 'Uludağ'],
    correctIndex: 2,
  },
  {
    category: 'Coğrafya',
    question: 'Avustralya’nın başkenti hangi şehirdir?',
    options: ['Sidney', 'Melbourne', 'Canberra', 'Brisbane'],
    correctIndex: 2,
  },
  {
    category: 'Coğrafya',
    question: 'Dünyanın yüzölçümü bakımından en büyük ülkesi hangisidir?',
    options: ['Kanada', 'Çin', 'ABD', 'Rusya'],
    correctIndex: 3,
  },
  {
    category: 'Coğrafya',
    question: 'Türkiye’nin en büyük gölü hangisidir?',
    options: ['Tuz Gölü', 'Van Gölü', 'Beyşehir Gölü', 'Eğirdir Gölü'],
    correctIndex: 1,
  },
  {
    category: 'Coğrafya',
    question: 'Kanada’nın başkenti hangi şehirdir?',
    options: ['Toronto', 'Vancouver', 'Montreal', 'Ottawa'],
    correctIndex: 3,
  },
  {
    category: 'Coğrafya',
    question: 'Dünyanın en yüksek dağı Everest hangi sıradağlarda yer alır?',
    options: ['Alpler', 'And Dağları', 'Himalayalar', 'Kayalık Dağları'],
    correctIndex: 2,
  },
  {
    category: 'Coğrafya',
    question: 'Güney Kore’nin başkenti hangisidir?',
    options: ['Busan', 'Seul', 'Incheon', 'Daegu'],
    correctIndex: 1,
  },
  {
    category: 'Coğrafya',
    question: 'Hangi kıtada kalıcı insan yerleşimi (ülke) bulunmaz?',
    options: ['Okyanusya', 'Güney Amerika', 'Antarktika', 'Afrika'],
    correctIndex: 2,
  },
  {
    category: 'Coğrafya',
    question: 'Brezilya’nın başkenti hangi şehirdir?',
    options: ['Rio de Janeiro', 'São Paulo', 'Brasília', 'Salvador'],
    correctIndex: 2,
  },
  {
    category: 'Coğrafya',
    question: 'Sahra Çölü hangi kıtada yer alır?',
    options: ['Asya', 'Afrika', 'Avustralya', 'Güney Amerika'],
    correctIndex: 1,
  },
  {
    category: 'Coğrafya',
    question: 'Türkiye’nin en uzun akarsuyu (sınırları içindeki) hangisidir?',
    options: ['Sakarya', 'Kızılırmak', 'Yeşilırmak', 'Seyhan'],
    correctIndex: 1,
  },
  {
    category: 'Coğrafya',
    question: 'Dünyanın en büyük okyanusu hangisidir?',
    options: ['Atlas Okyanusu', 'Hint Okyanusu', 'Büyük (Pasifik) Okyanus', 'Arktik Okyanusu'],
    correctIndex: 2,
  },
  {
    category: 'Coğrafya',
    question: 'İsviçre’nin başkenti olarak bilinen şehir hangisidir?',
    options: ['Zürih', 'Cenevre', 'Basel', 'Bern'],
    correctIndex: 3,
  },
  {
    category: 'Coğrafya',
    question: 'Pamukkale Travertenleri hangi ilimizde bulunur?',
    options: ['Muğla', 'Denizli', 'Aydın', 'Antalya'],
    correctIndex: 1,
  },
  {
    category: 'Coğrafya',
    question: 'Amazon Yağmur Ormanları’nın en büyük kısmı hangi ülkededir?',
    options: ['Peru', 'Kolombiya', 'Brezilya', 'Venezuela'],
    correctIndex: 2,
  },
  {
    category: 'Coğrafya',
    question: 'İzlanda’nın başkenti hangisidir?',
    options: ['Oslo', 'Reykjavik', 'Helsinki', 'Kopenhag'],
    correctIndex: 1,
  },
  {
    category: 'Coğrafya',
    question: 'Kapadokya bölgesi ağırlıklı olarak hangi ilimizde yer alır?',
    options: ['Nevşehir', 'Kayseri', 'Niğde', 'Aksaray'],
    correctIndex: 0,
  },
  {
    category: 'Coğrafya',
    question: 'Dünyanın yüzölçümü bakımından en küçük ülkesi hangisidir?',
    options: ['Monako', 'San Marino', 'Vatikan', 'Lihtenştayn'],
    correctIndex: 2,
  },

  // ==================== BİLİM & UZAY (22) ====================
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
    category: 'Bilim',
    question: 'İnsan vücudundaki en büyük iç organ hangisidir?',
    options: ['Böbrek', 'Mide', 'Karaciğer', 'Kalp'],
    correctIndex: 2,
  },
  {
    category: 'Bilim',
    question: 'Güneş’e en yakın gezegen hangisidir?',
    options: ['Venüs', 'Merkür', 'Mars', 'Dünya'],
    correctIndex: 1,
  },
  {
    category: 'Bilim',
    question: 'Kızıl Gezegen olarak bilinen gezegen hangisidir?',
    options: ['Venüs', 'Jüpiter', 'Mars', 'Satürn'],
    correctIndex: 2,
  },
  {
    category: 'Bilim',
    question: 'Periyodik tabloda "Fe" sembolü hangi elementi gösterir?',
    options: ['Flor', 'Demir', 'Fosfor', 'Fermiyum'],
    correctIndex: 1,
  },
  {
    category: 'Bilim',
    question: 'Dünya atmosferinde en yüksek oranda bulunan gaz hangisidir?',
    options: ['Oksijen', 'Karbondioksit', 'Azot', 'Argon'],
    correctIndex: 2,
  },
  {
    category: 'Bilim',
    question: 'Yetişkin bir insanın vücudunda yaklaşık kaç kemik vardır?',
    options: ['156', '206', '256', '306'],
    correctIndex: 1,
  },
  {
    category: 'Bilim',
    question: 'Bitkilerin güneş ışığını kullanarak besin üretmesine ne ad verilir?',
    options: ['Solunum', 'Fotosentez', 'Fermantasyon', 'Buharlaşma'],
    correctIndex: 1,
  },
  {
    category: 'Bilim',
    question: 'Hangi gezegen belirgin ve devasa halkalarıyla ünlüdür?',
    options: ['Mars', 'Merkür', 'Satürn', 'Venüs'],
    correctIndex: 2,
  },
  {
    category: 'Bilim',
    question: 'Elektrik akımının uluslararası (SI) birimi nedir?',
    options: ['Volt', 'Watt', 'Amper', 'Ohm'],
    correctIndex: 2,
  },
  {
    category: 'Bilim',
    question: 'İnsan kalbi kaç odacıktan oluşur?',
    options: ['2', '3', '4', '5'],
    correctIndex: 2,
  },
  {
    category: 'Bilim',
    question: 'DNA’nın çift sarmal yapısını 1953’te ortaya koyan ikili kimdir?',
    options: ['Newton ve Einstein', 'Watson ve Crick', 'Curie ve Tesla', 'Darwin ve Mendel'],
    correctIndex: 1,
  },
  {
    category: 'Bilim',
    question: 'Ses dalgaları hangi ortamda yayılamaz?',
    options: ['Su', 'Çelik', 'Hava', 'Boşluk (Uzay)'],
    correctIndex: 3,
  },
  {
    category: 'Bilim',
    question: 'Periyodik tabloda "O" sembolü hangi elementi temsil eder?',
    options: ['Osmiyum', 'Oksijen', 'Altın', 'Oganesson'],
    correctIndex: 1,
  },
  {
    category: 'Bilim',
    question: 'İnsan vücudundaki en sert madde hangisidir?',
    options: ['Kafatası kemiği', 'Diş minesi', 'Tırnak', 'Kıkırdak'],
    correctIndex: 1,
  },
  {
    category: 'Bilim',
    question: 'Güneş ışığının Dünya’ya ulaşması yaklaşık ne kadar sürer?',
    options: ['8 saniye', '8 dakika', '1 saat', '24 saat'],
    correctIndex: 1,
  },
  {
    category: 'Bilim',
    question: 'Doğal olarak bilinen en sert mineral hangisidir?',
    options: ['Kuvars', 'Yakut', 'Elmas', 'Zümrüt'],
    correctIndex: 2,
  },
  {
    category: 'Bilim',
    question: 'Hangi kan grubu "genel alıcı" olarak bilinir?',
    options: ['0 Rh-', 'A Rh+', 'B Rh-', 'AB Rh+'],
    correctIndex: 3,
  },
  {
    category: 'Bilim',
    question:
      'Dünya’nın uydusu Ay, kendi etrafında ve Dünya etrafında dönerken kaç günde bir evre tamamlar?',
    options: ['7 gün', '14 gün', 'Yaklaşık 29.5 gün', '60 gün'],
    correctIndex: 2,
  },

  // ==================== TARİH (18) ====================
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
    category: 'Tarih',
    question: 'Malazgirt Meydan Muharebesi hangi yılda yapılmıştır?',
    options: ['1071', '1176', '1243', '1299'],
    correctIndex: 0,
  },
  {
    category: 'Tarih',
    question: 'TBMM hangi tarihte açılmıştır?',
    options: ['19 Mayıs 1919', '23 Nisan 1920', '30 Ağustos 1922', '29 Ekim 1923'],
    correctIndex: 1,
  },
  {
    category: 'Tarih',
    question: 'Uzaya çıkan ilk insan kimdir?',
    options: ['Neil Armstrong', 'Yuri Gagarin', 'Alan Shepard', 'Valentina Tereşkova'],
    correctIndex: 1,
  },
  {
    category: 'Tarih',
    question: 'Antik Mısır’da firavunlar için yapılan anıt mezarlara ne ad verilir?',
    options: ['Ziggurat', 'Piramit', 'Kolezyum', 'Akropol'],
    correctIndex: 1,
  },
  {
    category: 'Tarih',
    question: 'Matbaayı Avrupa’da modern anlamda geliştiren mucit kimdir?',
    options: ['Johannes Gutenberg', 'Galileo Galilei', 'Isaac Newton', 'Thomas Edison'],
    correctIndex: 0,
  },
  {
    category: 'Tarih',
    question: 'Osmanlı Devleti’nin kurucusu kimdir?',
    options: ['Orhan Gazi', 'Osman Bey', 'Ertuğrul Gazi', 'Fatih Sultan Mehmet'],
    correctIndex: 1,
  },
  {
    category: 'Tarih',
    question: 'Berlin Duvarı hangi yılda yıkılmıştır?',
    options: ['1985', '1989', '1991', '1995'],
    correctIndex: 1,
  },
  {
    category: 'Tarih',
    question: 'Titanic gemisi ilk seferinde hangi yılda batmıştır?',
    options: ['1905', '1912', '1918', '1921'],
    correctIndex: 1,
  },
  {
    category: 'Tarih',
    question:
      'Dünyanın ilk yazılı antlaşmalarından biri olan Kadeş Antlaşması kimler arasında imzalanmıştır?',
    options: ['Roma ve Kartaca', 'Hititler ve Mısır', 'Sümerler ve Babil', 'Persler ve Yunanlar'],
    correctIndex: 1,
  },
  {
    category: 'Tarih',
    question: 'Büyük Taarruz ve Başkomutanlık Meydan Muharebesi hangi tarihte kazanılmıştır?',
    options: ['23 Nisan 1920', '18 Mart 1915', '30 Ağustos 1922', '24 Temmuz 1923'],
    correctIndex: 2,
  },
  {
    category: 'Tarih',
    question: 'Çin Seddi’nin yapım amacı temel olarak neydi?',
    options: [
      'Ticaret yolu yapmak',
      'Kuzeyden gelen akınlara karşı savunma',
      'Su kanalı açmak',
      'Deprem önlemek',
    ],
    correctIndex: 1,
  },
  {
    category: 'Tarih',
    question: 'Fransız İhtilali hangi yılda gerçekleşmiştir?',
    options: ['1776', '1789', '1815', '1848'],
    correctIndex: 1,
  },
  {
    category: 'Tarih',
    question: 'Tarihte parayı ilk icat eden uygarlık hangisidir?',
    options: ['Sümerler', 'Lidyalılar', 'Fenikeliler', 'Urartular'],
    correctIndex: 1,
  },
  {
    category: 'Tarih',
    question: 'Yazıyı (çivi yazısını) tarihte ilk bulan uygarlık hangisidir?',
    options: ['Mısırlılar', 'Sümerler', 'Hititler', 'Frigler'],
    correctIndex: 1,
  },
  {
    category: 'Tarih',
    question: 'Göbeklitepe hangi ilimizde yer almaktadır?',
    options: ['Mardin', 'Şanlıurfa', 'Gaziantep', 'Diyarbakır'],
    correctIndex: 1,
  },

  // ==================== OYUN & ESPOR (20) ====================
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
    category: 'Oyun',
    question: 'Valorant oyununu geliştiren şirket hangisidir?',
    options: ['Valve', 'Riot Games', 'Epic Games', 'Blizzard'],
    correctIndex: 1,
  },
  {
    category: 'Oyun',
    question: 'Counter-Strike serisindeki en ikonik çöl temalı harita hangisidir?',
    options: ['Dust II', 'Nuke', 'Train', 'Vertigo'],
    correctIndex: 0,
  },
  {
    category: 'Oyun',
    question: 'League of Legends’ta standart 5v5 haritasının adı nedir?',
    options: ['Sonsuz Uçurum', 'Sihirdar Vadisi', 'Uğursuz Koruluk', 'Kristal Kayalık'],
    correctIndex: 1,
  },
  {
    category: 'Oyun',
    question: 'GTA V (Grand Theft Auto V) hangi kurgusal şehirde geçer?',
    options: ['Liberty City', 'Vice City', 'Los Santos', 'San Fierro'],
    correctIndex: 2,
  },
  {
    category: 'Oyun',
    question: 'The Witcher serisinin ana karakteri olan canavar avcısının adı nedir?',
    options: ['Arthur Morgan', 'Geralt of Rivia', 'Ezio Auditore', 'Kratos'],
    correctIndex: 1,
  },
  {
    category: 'Oyun',
    question: 'Red Dead Redemption 2 oyununun ana karakteri kimdir?',
    options: ['Trevor Philips', 'Arthur Morgan', 'Niko Bellic', 'CJ'],
    correctIndex: 1,
  },
  {
    category: 'Oyun',
    question: 'Elden Ring oyununu geliştiren stüdyo hangisidir?',
    options: ['CD Projekt Red', 'FromSoftware', 'Bethesda', 'Ubisoft'],
    correctIndex: 1,
  },
  {
    category: 'Oyun',
    question: 'Minecraft’ta Nether portalı yapmak için hangi blok gereklidir?',
    options: ['Elmas Blok', 'Obsidyen', 'Kızıltaş', 'Kuvars'],
    correctIndex: 1,
  },
  {
    category: 'Oyun',
    question: 'God of War serisinin baş karakteri kimdir?',
    options: ['Zeus', 'Kratos', 'Ares', 'Dante'],
    correctIndex: 1,
  },
  {
    category: 'Oyun',
    question: 'Super Mario’nun kardeşi yeşil şapkalı karakterin adı nedir?',
    options: ['Wario', 'Toad', 'Luigi', 'Yoshi'],
    correctIndex: 2,
  },
  {
    category: 'Oyun',
    question: 'Among Us oyununda gizlice mürettebatı sabote eden role ne ad verilir?',
    options: ['Crewmate', 'Impostor', 'Traitor', 'Hunter'],
    correctIndex: 1,
  },
  {
    category: 'Oyun',
    question: 'Steam dijital oyun platformunun sahibi olan şirket hangisidir?',
    options: ['Epic Games', 'Valve', 'EA', 'Activision'],
    correctIndex: 1,
  },
  {
    category: 'Oyun',
    question: 'Satranç tahtasında toplam kaç kare vardır?',
    options: ['48', '56', '64', '72'],
    correctIndex: 2,
  },
  {
    category: 'Oyun',
    question: 'Valorant’ta bomba (Spike) kurulduktan sonra kaç saniyede patlar?',
    options: ['30 saniye', '40 saniye', '45 saniye', '60 saniye'],
    correctIndex: 2,
  },
  {
    category: 'Oyun',
    question: 'The Legend of Zelda serisinde kontrol ettiğimiz yeşil giysili kahramanın adı nedir?',
    options: ['Zelda', 'Link', 'Ganondorf', 'Cloud'],
    correctIndex: 1,
  },
  {
    category: 'Oyun',
    question: 'Roblox platformunda kullanılan resmi oyun içi para biriminin adı nedir?',
    options: ['V-Bucks', 'Robux', 'Minecoin', 'Gold'],
    correctIndex: 1,
  },
  {
    category: 'Oyun',
    question: 'Minecraft’ta End boyutundaki son boss hangisidir?',
    options: ['Wither', 'Warden', 'Ender Ejderhası', 'Elder Guardian'],
    correctIndex: 2,
  },
  {
    category: 'Oyun',
    question: 'Satrançta sadece "L" şeklinde hareket edebilen taş hangisidir?',
    options: ['Fil', 'Kale', 'At', 'Vezir'],
    correctIndex: 2,
  },

  // ==================== TEKNOLOJİ (15) ====================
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
    category: 'Teknoloji',
    question: 'Web sayfalarının iskeletini oluşturmak için kullanılan işaretleme dili hangisidir?',
    options: ['HTML', 'SQL', 'Swift', 'Rust'],
    correctIndex: 0,
  },
  {
    category: 'Teknoloji',
    question: 'Discord platformu ilk olarak hangi yılda piyasaya sürülmüştür?',
    options: ['2012', '2015', '2018', '2020'],
    correctIndex: 1,
  },
  {
    category: 'Teknoloji',
    question: 'Bir bilgisayarda "CPU" kısaltması neyi ifade eder?',
    options: ['Ekran Kartı', 'Merkezi İşlem Birimi', 'Güç Kaynağı', 'Sabit Disk'],
    correctIndex: 1,
  },
  {
    category: 'Teknoloji',
    question: 'Android işletim sistemini geliştiren ve yöneten teknoloji devi hangisidir?',
    options: ['Apple', 'Microsoft', 'Google', 'Samsung'],
    correctIndex: 2,
  },
  {
    category: 'Teknoloji',
    question: 'Linux çekirdeğini ilk geliştiren yazılımcı kimdir?',
    options: ['Bill Gates', 'Linus Torvalds', 'Steve Wozniak', 'Mark Zuckerberg'],
    correctIndex: 1,
  },
  {
    category: 'Teknoloji',
    question: '1 Kilobayt (ikili sistemde KiB) kaç bayttır?',
    options: ['512', '1000', '1024', '2048'],
    correctIndex: 2,
  },
  {
    category: 'Teknoloji',
    question:
      'Git sürüm kontrol sisteminde değişiklikleri uzak sunucuya göndermek için hangi komut kullanılır?',
    options: ['git pull', 'git push', 'git clone', 'git status'],
    correctIndex: 1,
  },
  {
    category: 'Teknoloji',
    question: 'İnternet sitelerinde "404" durum kodu ne anlama gelir?',
    options: ['Sunucu hatası', 'Sayfa bulunamadı', 'Yetkisiz giriş', 'Başarılı istek'],
    correctIndex: 1,
  },
  {
    category: 'Teknoloji',
    question: 'Wi-Fi teknolojisi verileri hangi yolla iletir?',
    options: ['Radyo dalgaları', 'Ses dalgaları', 'Fiber kablo', 'Kızılötesi lazer'],
    correctIndex: 0,
  },
  {
    category: 'Teknoloji',
    question: 'PNG dosya formatı hangi tür dosyalar için kullanılır?',
    options: ['Ses', 'Video', 'Görsel / Resim', 'Metin belgesi'],
    correctIndex: 2,
  },
  {
    category: 'Teknoloji',
    question: 'Bilgisayar belleğinde "RAM" ne tür bir bellektir?',
    options: [
      'Kalıcı depolama',
      'Geçici (Rastgele Erişimli) bellek',
      'Optik disk',
      'Yedekleme bandı',
    ],
    correctIndex: 1,
  },
  {
    category: 'Teknoloji',
    question: 'YouTube video platformu hangi yılda kurulmuştur?',
    options: ['2001', '2005', '2009', '2011'],
    correctIndex: 1,
  },
  {
    category: 'Teknoloji',
    question: 'QR kodundaki "QR" harfleri İngilizce neyin kısaltmasıdır?',
    options: ['Quick Response', 'Quality Render', 'Quantum Read', 'Query Route'],
    correctIndex: 0,
  },

  // ==================== SİNEMA, DİZİ & ANİME (16) ====================
  {
    category: 'Sinema & Dizi',
    question: 'Yüzüklerin Efendisi’nde Tek Yüzük’ü yok etmek için nereye götürmeleri gerekir?',
    options: ['Helm’s Deep', 'Hüküm Dağı (Mount Doom)', 'Rivendell', 'Minas Tirith'],
    correctIndex: 1,
  },
  {
    category: 'Sinema & Dizi',
    question: 'Harry Potter’ın Hogwarts’taki binası hangisidir?',
    options: ['Slytherin', 'Ravenclaw', 'Hufflepuff', 'Gryffindor'],
    correctIndex: 3,
  },
  {
    category: 'Sinema & Dizi',
    question: 'Breaking Bad dizisinin ana karakteri kimya öğretmeninin adı nedir?',
    options: ['Jesse Pinkman', 'Walter White', 'Saul Goodman', 'Hank Schrader'],
    correctIndex: 1,
  },
  {
    category: 'Sinema & Dizi',
    question: 'Star Wars evreninde "Ben senin babanım" repliğiyle ünlü karakter kimdir?',
    options: ['Obi-Wan Kenobi', 'Darth Vader', 'Yoda', 'Han Solo'],
    correctIndex: 1,
  },
  {
    category: 'Anime',
    question: 'One Piece animesinde Korsanlar Kralı olmak isteyen ana karakter kimdir?',
    options: ['Roronoa Zoro', 'Monkey D. Luffy', 'Sanji', 'Portgas D. Ace'],
    correctIndex: 1,
  },
  {
    category: 'Anime',
    question: 'Attack on Titan (Shingeki no Kyojin) animesinin ana karakteri kimdir?',
    options: ['Levi Ackerman', 'Eren Yeager', 'Armin Arlert', 'Erwin Smith'],
    correctIndex: 1,
  },
  {
    category: 'Anime',
    question:
      'Death Note animesinde içine ismi yazılan kişinin öldüğü defteri bulan lise öğrencisi kimdir?',
    options: ['L Lawliet', 'Light Yagami', 'Near', 'Ryuk'],
    correctIndex: 1,
  },
  {
    category: 'Anime',
    question: 'Naruto animesinde Naruto’nun büyüdüğü gizli köy hangisidir?',
    options: ['Kum Köyü', 'Yaprak Köyü (Konoha)', 'Sis Köyü', 'Bulut Köyü'],
    correctIndex: 1,
  },
  {
    category: 'Anime',
    question: 'Demon Slayer (Kimetsu no Yaiba) animesinin baş karakteri kimdir?',
    options: ['Zenitsu Agatsuma', 'Inosuke Hashibira', 'Tanjiro Kamado', 'Kyojuro Rengoku'],
    correctIndex: 2,
  },
  {
    category: 'Sinema & Dizi',
    question: 'The Matrix filminde Neo’ya gerçeği görmesi için hangi renk hap teklif edilir?',
    options: ['Mavi hap', 'Kırmızı hap', 'Yeşil hap', 'Sarı hap'],
    correctIndex: 1,
  },
  {
    category: 'Sinema & Dizi',
    question: 'Interstellar (Yıldızlararası) filminin yönetmeni kimdir?',
    options: ['Steven Spielberg', 'Christopher Nolan', 'James Cameron', 'Quentin Tarantino'],
    correctIndex: 1,
  },
  {
    category: 'Sinema & Dizi',
    question: 'Marvel evreninde Demir Adam (Iron Man) karakterinin gerçek adı nedir?',
    options: ['Steve Rogers', 'Bruce Banner', 'Tony Stark', 'Peter Parker'],
    correctIndex: 2,
  },
  {
    category: 'Sinema & Dizi',
    question: 'Batman hangi kurgusal şehri korur?',
    options: ['Metropolis', 'Gotham City', 'Star City', 'Central City'],
    correctIndex: 1,
  },
  {
    category: 'Anime',
    question:
      'Jujutsu Kaisen animesinde "En Güçlü Büyücü" olarak bilinen beyaz saçlı öğretmen kimdir?',
    options: ['Yuji Itadori', 'Megumi Fushiguro', 'Satoru Gojo', 'Kento Nanami'],
    correctIndex: 2,
  },
  {
    category: 'Sinema & Dizi',
    question: 'Hababam Sınıfı eserinin yazarı kimdir?',
    options: ['Aziz Nesin', 'Rıfat Ilgaz', 'Orhan Kemal', 'Yaşar Kemal'],
    correctIndex: 1,
  },
  {
    category: 'Anime',
    question: 'Bleach animesinin ana karakteri kimdir?',
    options: ['Ichigo Kurosaki', 'Sosuke Aizen', 'Byakuya Kuchiki', 'Kenpachi Zaraki'],
    correctIndex: 0,
  },

  // ==================== KÜLTÜR, SANAT & MÜZİK (14) ====================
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
    category: 'Kültür',
    question: '"Yıldızlı Gece" (The Starry Night) tablosunu hangi ressam yapmıştır?',
    options: ['Claude Monet', 'Vincent van Gogh', 'Salvador Dalí', 'Rembrandt'],
    correctIndex: 1,
  },
  {
    category: 'Kültür',
    question: '"Suç ve Ceza" romanının yazarı kimdir?',
    options: ['Lev Tolstoy', 'Fyodor Dostoyevski', 'Anton Çehov', 'Nikolay Gogol'],
    correctIndex: 1,
  },
  {
    category: 'Kültür',
    question: '"1984" ve "Hayvan Çiftliği" kitaplarının yazarı kimdir?',
    options: ['Aldous Huxley', 'George Orwell', 'Ray Bradbury', 'Franz Kafka'],
    correctIndex: 1,
  },
  {
    category: 'Kültür',
    question: '"Küçük Prens" kitabının yazarı kimdir?',
    options: ['Jules Verne', 'Victor Hugo', 'Antoine de Saint-Exupéry', 'Albert Camus'],
    correctIndex: 2,
  },
  {
    category: 'Müzik',
    question: 'Standart bir klasik gitarda kaç tel bulunur?',
    options: ['4', '5', '6', '8'],
    correctIndex: 2,
  },
  {
    category: 'Müzik',
    question: 'Ünlü 9. Senfoni’yi işitme yetisini kaybettikten sonra besteleyen besteci kimdir?',
    options: ['Mozart', 'Beethoven', 'Bach', 'Vivaldi'],
    correctIndex: 1,
  },
  {
    category: 'Kültür',
    question: '"Kürk Mantolu Madonna" romanının yazarı kimdir?',
    options: ['Sabahattin Ali', 'Reşat Nuri Güntekin', 'Peyami Safa', 'Oğuz Atay'],
    correctIndex: 0,
  },
  {
    category: 'Kültür',
    question: 'Müzik notalarında "Do" notasından sonra hangi nota gelir?',
    options: ['Mi', 'Re', 'Fa', 'Sol'],
    correctIndex: 1,
  },
  {
    category: 'Kültür',
    question: '"Tutunamayanlar" romanının yazarı kimdir?',
    options: ['Orhan Pamuk', 'Oğuz Atay', 'Ahmet Hamdi Tanpınar', 'Yusuf Atılgan'],
    correctIndex: 1,
  },
  {
    category: 'Kültür',
    question: 'Eski Yunan mitolojisinde şimşek ve gökyüzü tanrısı kimdir?',
    options: ['Poseidon', 'Hades', 'Zeus', 'Apollo'],
    correctIndex: 2,
  },
  {
    category: 'Kültür',
    question: 'İskandinav mitolojisinde çekici Mjölnir ile tanınan gök gürültüsü tanrısı kimdir?',
    options: ['Odin', 'Loki', 'Thor', 'Freyr'],
    correctIndex: 2,
  },
  {
    category: 'Kültür',
    question: 'Ünlü "Kaplumbağa Terbiyecisi" tablosu kime aittir?',
    options: ['Osman Hamdi Bey', 'İbrahim Çallı', 'Abidin Dino', 'Fikret Mualla'],
    correctIndex: 0,
  },

  // ==================== SPOR & GENEL KÜLTÜR (14) ====================
  {
    category: 'Spor',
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
    category: 'Spor',
    question: 'Olimpiyat bayrağındaki iç içe geçmiş halka sayısı kaçtır?',
    options: ['4', '5', '6', '7'],
    correctIndex: 1,
  },
  {
    category: 'Spor',
    question: 'Standart bir basketbol maçında sahada bir takımdan kaç oyuncu bulunur?',
    options: ['5', '6', '7', '11'],
    correctIndex: 0,
  },
  {
    category: 'Spor',
    question: 'Voleybolda bir set normal şartlarda kaç sayıya ulaşan takım tarafından kazanılır?',
    options: ['15', '21', '25', '30'],
    correctIndex: 2,
  },
  {
    category: 'Spor',
    question: 'Futbolda bir maçın normal süresi kaç dakikadır?',
    options: ['60', '80', '90', '100'],
    correctIndex: 2,
  },
  {
    category: 'Spor',
    question: 'NBA’de 6 şampiyonluk kazanan "Majesteleri" lakaplı efsane basketbolcu kimdir?',
    options: ['Kobe Bryant', 'Michael Jordan', 'Shaquille O’Neal', 'Magic Johnson'],
    correctIndex: 1,
  },
  {
    category: 'Spor',
    question: 'Formula 1’de yarışı bitiren araçlara sallanan bayrak nasıldır?',
    options: ['Kırmızı bayrak', 'Sarı bayrak', 'Siyah-beyaz damalı bayrak', 'Yeşil bayrak'],
    correctIndex: 2,
  },
  {
    category: 'Genel',
    question: 'Bir yılda 31 gün çeken kaç ay vardır?',
    options: ['5', '6', '7', '8'],
    correctIndex: 2,
  },
  {
    category: 'Genel',
    question: 'Kırmızı ve mavi boya eşit oranda karıştırıldığında hangi renk elde edilir?',
    options: ['Yeşil', 'Turuncu', 'Mor', 'Kahverengi'],
    correctIndex: 2,
  },
  {
    category: 'Genel',
    question: 'Bir ahtapotun kaç kalbi vardır?',
    options: ['1', '2', '3', '4'],
    correctIndex: 2,
  },
  {
    category: 'Genel',
    question: 'Dünyada en çok konuşulan ana dil hangisidir?',
    options: ['İngilizce', 'İspanyolca', 'Mandarin Çincesi', 'Hintçe'],
    correctIndex: 2,
  },
  {
    category: 'Genel',
    question: 'Bir saatte kaç saniye vardır?',
    options: ['600', '1800', '3600', '7200'],
    correctIndex: 2,
  },
  {
    category: 'Genel',
    question: 'Gökkuşağında geleneksel olarak kaç ana renk sayılır?',
    options: ['5', '6', '7', '8'],
    correctIndex: 2,
  },
];

export function normalizeTurkishText(input: string): string {
  return input.trim().toLocaleLowerCase('tr-TR');
}

/**
 * Diacritic-insensitive Turkish normalization so mobile/EN-keyboard guesses
 * like `gokyuzu` match `Gökyüzü` cleanly.
 */
export function normalizeTurkishLoose(input: string): string {
  return normalizeTurkishText(input)
    .replaceAll('ç', 'c')
    .replaceAll('ğ', 'g')
    .replaceAll('ı', 'i')
    .replaceAll('ö', 'o')
    .replaceAll('ş', 's')
    .replaceAll('ü', 'u');
}

export function buildWordHint(word: string): string {
  const letters = Array.from(word.toLocaleUpperCase('tr-TR'));
  if (letters.length <= 2) return letters.join(' ');
  const masked = letters.map((ch, idx) => (idx === 0 || idx === letters.length - 1 ? ch : '_'));
  return `${masked.join(' ')} (${letters.length} harf)`;
}

export function shuffleTriviaOptions(
  entry: TriviaQuestionEntry,
  picker: (maxExclusive: number) => number = randomInt,
): { options: [string, string, string, string]; correctIndex: 0 | 1 | 2 | 3 } {
  const indexed = entry.options.map((text, idx) => ({
    text,
    isCorrect: idx === entry.correctIndex,
  }));

  for (let i = indexed.length - 1; i > 0; i -= 1) {
    const j = picker(i + 1);
    const tmp = indexed[i]!;
    indexed[i] = indexed[j]!;
    indexed[j] = tmp;
  }

  const options: [string, string, string, string] = [
    indexed[0]!.text,
    indexed[1]!.text,
    indexed[2]!.text,
    indexed[3]!.text,
  ];
  const correctIndex = indexed.findIndex((item) => item.isCorrect) as 0 | 1 | 2 | 3;

  return { options, correctIndex };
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
  const variant = picker(0, 5);

  if (variant === 0) {
    const a = picker(12, 48);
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
    const a = picker(11, 25);
    const b = picker(4, 9);
    const c = picker(5, 25);
    return {
      expression: `${a} × ${b} - ${c}`,
      answer: a * b - c,
    };
  }

  if (variant === 3) {
    const divisor = picker(3, 12);
    const quotient = picker(6, 20);
    const dividend = divisor * quotient;
    const extra = picker(5, 30);
    return {
      expression: `${dividend} ÷ ${divisor} + ${extra}`,
      answer: quotient + extra,
    };
  }

  if (variant === 4) {
    // Clean square + offset, e.g. 9² + 18
    const base = picker(4, 14);
    const offset = picker(10, 45);
    return {
      expression: `${base}² + ${offset}`,
      answer: base * base + offset,
    };
  }

  // Clean percentage, e.g. %25 of 160
  const percents = [10, 20, 25, 50] as const;
  const pct = percents[picker(0, percents.length - 1)] ?? 20;
  const mult = picker(2, 12);
  const whole = mult * 20;
  return {
    expression: `${whole} sayısının %${pct}'i`,
    answer: (whole * pct) / 100,
  };
}
