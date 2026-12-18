# Kadro

**Boş koltuğu olan projeyle, o koltuğa uyan üyeyi buluşturan takım eşleştirme platformu.**
Kadro, öğrenci toplulukları ve kulüpler için bir proje ve takım eşleştirme platformudur. Üyeler Python, donanım, tasarım ve sunum yeteneklerini girer; sistem onlara uyum puanıyla sıralanmış açık projeleri gösterir. Her proje bir "koltuk şeridi" olarak görünür: dolu koltuklar renkli, boş koltuklar kesik çizgili. Proje sahipleri boş koltuğa uyan üyeleri davet eder, koordinatör ise ekipsiz kalan yeni üyeleri görüp onlara tek tıkla proje önerir.

Derleme ya da npm install gerekmez: Node.js 22.13+ yeterlidir. Hesap silme, veri indirme ve aydınlatma metni taslağı ile KVKK'ya uygun işletime hazırlanmıştır.

Kadro'da her proje bir koltuk şeridi olarak görünür: dolu koltuklar renkli, boş koltuklar kesik çizgilidir. Üye yeteneklerini (Python, donanım, tasarım, sunum) girer, kendine uyan koltukları uyum puanıyla sıralı görür ve tek tıkla başvurur. Proje sahibi de boş koltuğuna uyan üyeleri görüp davet edebilir.

Amaç, topluluğa yeni katılanların pasif kalmasını azaltmaktır.

## İçindekiler
- [Hızlı başlangıç](#hızlı-başlangıç)
- [Neler yapabilir](#neler-yapabilir)
- [Roller](#roller)
- [Uyum puanı nasıl hesaplanır](#uyum-puanı-nasıl-hesaplanır)
- [Kişisel veriler ve KVKK](#kişisel-veriler-ve-kvkk)
- [Güvenlik](#güvenlik)
- [Yayına alma](#yayına-alma)
- [Proje yapısı](#proje-yapısı)
- [API özeti](#api-özeti)
- [Bilinen sınırlar](#bilinen-sınırlar)

## Hızlı başlangıç

Tek gereksinim **Node.js 22.13 veya üstü**. `npm install` gerekmez; dış paket yoktur. Veritabanı olarak Node'un yerleşik SQLite modülü kullanılır.

```
npm run demo     # örnek veriyle başlatır (yalnızca boş veritabanında veri ekler)
npm start        # boş veritabanıyla başlatır
npm test         # testleri çalıştırır
```

Adres: http://localhost:3000

Ortam değişkenleri:

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `PORT` | `3000` | Dinlenecek port |
| `DB_PATH` | `./kadro.db` | Veritabanı dosyası |
| `NODE_ENV` | (boş) | `production` olursa oturum çerezi `Secure` olur |

### Demo hesapları

Parola hepsi için `demo1234`.

| E-posta | Rol | Ne görürsün |
|---|---|---|
| `koordinator@demo.local` | Koordinatör | "Yeni üyeler" paneli |
| `elif@demo.local` | Proje sahibi | Aday önerileri, gelen başvurular |
| `zeynep@demo.local` | Yeni üye | Uyum puanlı proje listesi |

Demo hesaplarını gerçek kullanıma taşımayın: `kadro.db` dosyasını silip yeniden başlatın. Boş başlatıldığında **ilk kayıt olan kişi koordinatör olur**, bu yüzden ilk kaydı kendiniz yapın.

## Neler yapabilir

**Üyeler için**
- Kayıt, giriş, profil: dört yetenek için seviye (yok, başlangıç, orta, ileri), haftalık süre, tanıtım, iletişim bilgisi.
- Kayıttan sonra "ilk ekibine üç adım" listesi.
- Projeleri uyum puanına göre sıralı görme, boş koltuğa göre süzme.
- Koltuğa not yazarak başvurma, başvuruyu geri çekme, ekipten ayrılma.
- Gelen kutusu: başvurular, davetler, gönderilenler ve bildirimler.
- Verilerini JSON olarak indirme ve hesabını silme.

**Proje sahipleri için**
- Proje açma: açıklama, haftalık süre, "yeni başlayanlara açık" işareti, en fazla 8 koltuk. Her koltukta yetenek, en düşük seviye ve görev yazılır.
- Her boş koltuk için en uygun adayları görme ve davet etme. Eşit puanda yeni üye öne geçer.
- Başvuruları kabul ya da reddetme; alımı kapatıp yeniden açma.
- Koltuk dolunca aynı koltuğa bekleyen diğer isteklerin otomatik reddedilmesi ve ilgililere bildirim gitmesi.

**Koordinatör için**
- Son 60 günde katılanların kaçının ekipte olduğunu gösteren sayaç.
- Ekibi ve bekleyen isteği olmayan, son 7 günde başvurmamış yeni üyelerin listesi; her biri için en uygun iki proje ve tek tıkla "bu projeyi öner".
- Yetenek dengesi tablosu: her yetenekte kaç üye var, kaç boş koltuk var.

## Roller

| Rol | Yetki |
|---|---|
| Üye | Proje açar, başvurur, davet gönderir ve yanıtlar |
| Koordinatör | Üye yetkilerine ek olarak "Yeni üyeler" panelini ve tüm ekiplerin iletişim bilgilerini görür |

İletişim bilgisini yalnızca aynı ekipteki kişiler ve koordinatör görür.

Başka birini koordinatör yapmak için:

```
npm run koordinator -- uye@ornek.com
```

## Uyum puanı nasıl hesaplanır

Puan 0 ile 100 arasındadır ve `match.js` içinde tek bir yerde durur.

| Bileşen | Puan |
|---|---|
| Seviye koltuğun istediğine eşit ya da yüksek | 70 |
| Seviye bir eksik | 35 |
| Haftalık zaman uyumu (üyenin süresi / projenin süresi, en çok 1) | 0 ile 20 |
| Proje yeni başlayanlara açık ve üye bu yetenekte başlangıç ya da orta | 10 |

O yeteneği hiç bilmeyen üyeye öneri yapılmaz. Bir üyeye gösterilen puan, projedeki en uygun boş koltuğun puanıdır.

## Kişisel veriler ve KVKK

Platform ad, e-posta, yetenek, tanıtım, iletişim bilgisi ile başvuru ve davet kayıtlarını işler. Reklam ya da analitik takibi yoktur, üçüncü taraf sunuculara istek gitmez (yazı tipleri `public/fonts/` içinden sunulur).

Yerleşik olanlar:
- Aydınlatma metni (`#/aydinlatma`), giriş yapmadan okunabilir.
- "Verilerimi indir" ve "Hesabımı sil" düğmeleri (Profilim sayfasında).
- Hesap silinince profil, yetenekler, oturumlar, başvurular, açılan projeler ve onunla ilgili bildirimler kalıcı olarak silinir.

**Yayına almadan önce yapmanız gerekenler:**
1. `public/kvkk.js` içindeki köşeli parantezli alanları doldurun: veri sorumlusu, adres, başvuru e-postası, sunucunun yeri, yedek saklama süresi.
2. Metni bir hukukçuya ya da okulun KVKK birimine kontrol ettirin. Bu metin bir **taslaktır**, tek başına uyumluluk sağlamaz.
3. Sunucu yurt dışındaysa veri aktarımı kurallarını ayrıca çözün.
4. Yedek alıyorsanız silinen hesapların yedeklerden ne zaman çıkacağını belirleyin.

Metin 18 yaş ve üzeri üyeler düşünülerek yazılmıştır.

## Güvenlik

- Parolalar scrypt ile tuzlanıp özetlenir; oturum belirteçleri veritabanında yalnızca SHA-256 özetiyle tutulur.
- Çerez: `HttpOnly`, `SameSite=Strict`, üretimde `Secure`. Oturum 14 gün geçerlidir.
- Hatalı girişlerde sınırlama: 15 dakikada 8 deneme.
- Tüm SQL sorguları parametrelidir; arayüzdeki kullanıcı metinleri HTML'e kaçırılarak yazılır.
- JSON dışı ve 32 KB üstü istekler reddedilir. `Content-Security-Policy`, `X-Frame-Options` ve `nosniff` başlıkları gönderilir.
- Başvuru, davet ve ekip kararlarında yetki sunucuda denetlenir. Bir koltukta en fazla bir kabul edilmiş kişi olabilir (veritabanı kısıtı).

## Yayına alma

- HTTPS arkasında `NODE_ENV=production` ile çalıştırın.
- `kadro.db` dosyasını (ve yanındaki `-wal`, `-shm` dosyalarını) düzenli yedekleyin.
- Ters vekil (nginx vb.) kullanıyorsanız giriş sınırlaması tüm istekleri tek IP'den görür.

## Proje yapısı

```
server.js        HTTP sunucusu, API, yetki ve güvenlik
db.js            Veritabanı şeması
match.js         Uyum puanı
seed.js          Örnek veri
coordinator.js   Koordinatör atama aracı
public/          Arayüz (index.html, app.js, styles.css, kvkk.js, fonts/)
test/            Otomatik testler
```

Arayüz derleme gerektirmeyen düz JavaScript'tir. Her projenin koltuk renkleri yetenek başına sabittir: Python mavi, donanım yeşil, tasarım pembe, sunum amber. Açık ve koyu tema sistem ayarına göre otomatik seçilir.

## API özeti

Hepsi `/api` altındadır ve giriş çerezi ister (kayıt ve giriş hariç).

| Yöntem ve yol | Ne yapar |
|---|---|
| `POST /register`, `/login`, `/logout` | Hesap ve oturum |
| `GET, PUT /me` | Profil ve yetenekler |
| `GET /me/export`, `POST /me/delete` | Veri indirme, hesap silme |
| `GET, POST /projects` | Proje listesi, proje açma |
| `GET, PATCH /projects/:id` | Detay (sahibe aday önerileriyle), alımı aç/kapat |
| `POST /projects/:id/leave` | Ekipten ayrılma |
| `POST /slots/:id/apply`, `/slots/:id/invite` | Başvuru, davet |
| `POST /requests/:id` | `accept`, `reject`, `withdraw` |
| `GET /inbox` | Gelen, gönderilen, bildirimler |
| `GET /coordinator`, `POST /coordinator/nudge` | Koordinatör paneli, proje önerisi |

## Bilinen sınırlar

- E-posta doğrulama, parola sıfırlama ve e-posta bildirimi yok; bildirimler yalnızca uygulama içinde görünür.
- Proje düzenleme ve silme yok (alım kapatılabilir); yönetici arayüzünden üye silme yok.
- Uzun süre girmeyen hesaplar için otomatik silme yok.
- Girişte hız sınırlaması bellekte tutulur; sunucu yeniden başlarsa sıfırlanır.

Testler: `npm test` (uçtan uca akış, yetkiler, veri indirme ve hesap silme, puanlama).
