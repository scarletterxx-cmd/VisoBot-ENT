# VisoBot-ENT

TypeScript + `discord.js` v14 (Components V2) ile hazırlanmış, MongoDB ve SQLite destekli modüler Discord botu.

## Özellikler

- **Tamamen Components V2 (Embed V2) Arayüz**: Tüm komutlar, butonlar, hata/uyarı kartları, kontrol panelleri ve etkinlik duyuruları modern `ContainerBuilder` / `SectionBuilder` kartlarıyla çalışır.
- **VisoPuan Mağazası (`/magaza`, `/magaza-ayar`)**:
  - Sabit `#mağaza` vitrini üzerinden 13 renk rolü, **Visored Star** özel rolü ve ana sohbet kanalı için **Resim Atma** / **Harici Sticker & Emoji** yetkileri.
- **Süreli Özel Oda Sistemi (`/oda`, `/oda-ayar`)**:
  - En az **10 Rep** şartı (harcanmaz); **1 Gün (`10 VP`)**, **7 Gün (`60 VP`)**, **30 Gün (`200 VP`)** kiralama paketleri ve 9 butonlu kontrol paneli.
- **Rep (İtibar) & Etkinlik Sistemleri**:
  - `/rep`, `/rep-ayar`, `/gunluk` (**+1 VisoPuan** + 7 gün bonusu), `/profil`, `/siralama`
  - Mesaja yanıt verip `+1`, `+rep`, `rep+` veya `teşekkürler` / `sağol` / `eyw` yazarak hızlı rep verme
  - **Happy Hour** (1 dk içinde 5 farklı üye yazarsa 1 dk boyunca yazanlara `+5 VisoPuan`)
  - **Sayı Tahmini Etkinliği** (`/etkinlik`, `/etkinlik-ayar` — 30 dakikada bir 1–100 arası sayı, `+10 VisoPuan`)

## Kurulum ve MongoDB Geçişi

1. `.env.example` dosyasını `.env` olarak kopyala (`DISCORD_TOKEN`, `DISCORD_CLIENT_ID`).
2. **MongoDB Atlas:** `.env` dosyasına `MONGODB_URI` ve `MONGODB_DB_NAME=visobot` gir. `MONGODB_URI` boş bırakılırsa yerel SQLite (`DATABASE_PATH`) kullanılır.
3. Yerel SQLite verilerini MongoDB'ye aktarmak için:
   ```bash
   pnpm migrate:mongo
   ```
4. Slash komutlarını kaydet ve başlat:
   ```bash
   pnpm deploy:commands
   pnpm dev
   ```

## Wispbyte Hosting ile Çalıştırma

1. Wispbyte panelinde **Node.js** sunucusu oluştur (**Node 20** veya **Node 22** seç; Node 22 önerilir).
2. **Startup / Git** ayarlarından:
   - **Git Repo:** `https://github.com/scarletterxx-cmd/VisoBot-ENT.git` (`main` branch)
   - **Main File:** `dist/index.js`
3. Sunucu dosya yöneticisinde `.env` dosyasını oluştur (veya Startup Variables ekle):
   ```env
   DISCORD_TOKEN=...
   DISCORD_CLIENT_ID=...
   DISCORD_GUILD_ID=1289651738046890086
   MONGODB_URI=mongodb+srv://...
   MONGODB_DB_NAME=visobot
   BOT_TIMEZONE=Europe/Istanbul
   NODE_ENV=production
   LOG_LEVEL=info
   ```
4. Derleme ve başlatma:
   ```bash
   npm install --include=dev && npm run build && npm start
   ```
   _(Komutlarda değişiklik yaptıysan bir kez `npm run deploy:commands` çalıştır.)_
