'use strict';
// TASLAK. Yayına almadan önce aşağıdaki alanları doldur ve metni bir hukukçuya kontrol ettir.
const KVKK = {
  sorumlu: '[VERİ SORUMLUSUNUN ADI / UNVANI]',
  adres: '[AÇIK ADRES]',
  eposta: '[BAŞVURU E-POSTASI]',
  barindirma: '[SUNUCUNUN VE YEDEKLERİN BULUNDUĞU YER, HİZMET SAĞLAYICI]',
  yedek: '[YEDEKLERİN SAKLANMA SÜRESİ]',
};

function KVKK_HTML() {
  const draft = Object.values(KVKK).some((v) => v.startsWith('['));
  return `<article class="panel stack legal">
  <h1>Kişisel verilerin işlenmesine ilişkin aydınlatma metni</h1>
  ${draft ? '<p class="draft">Taslak: köşeli parantezli alanlar henüz doldurulmadı.</p>' : ''}
  <p>6698 sayılı Kişisel Verilerin Korunması Kanunu'nun 10. maddesi uyarınca veri sorumlusu ${KVKK.sorumlu} (${KVKK.adres}, ${KVKK.eposta}) olarak seni bilgilendiriyoruz.</p>
  <h2>İşlenen veriler</h2>
  <ul><li>Ad soyad, e-posta, parolanın geri döndürülemez özeti</li>
    <li>Yetenek ve seviyeleri, haftalık ayırabildiğin süre, tanıtım yazın, iletişim bilgin</li>
    <li>Projelerin, başvuru ve davetlerin, notların, bildirimlerin, kayıt tarihin</li>
    <li>Oturum bilgisi; hatalı girişlerde IP adresi ve e-posta (en çok yaklaşık 15 dakika, yalnızca bellekte)</li></ul>
  <h2>Amaçlar ve hukuki sebepler</h2>
  <ul><li>Üyelik, ekip eşleştirme, başvuru ve davetlerin yürütülmesi: sözleşmenin kurulması ve ifası (md. 5/2-c)</li>
    <li>Yeni üyelerin bir ekibe katılmasına yardım edilmesi ve hesap güvenliği: temel hak ve özgürlüklerine zarar vermeyen meşru menfaat (md. 5/2-f)</li></ul>
  <p>Veriler, kayıt ve profil formları ile platformu kullanman sırasında elektronik ortamda, kısmen otomatik yollarla toplanır.</p>
  <h2>Kimler görür</h2>
  <ul><li>Giriş yapan üyeler: ekiplerdeki ve proje sahiplerinin adları</li>
    <li>Proje sahipleri (her üye proje açabilir): önerilen ya da başvuran üyelerin adı, tanıtımı, yetenekleri, haftalık süresi ve başvuru notu</li>
    <li>Ekip arkadaşların: iletişim bilgin</li>
    <li>Koordinatör: yeni ve henüz ekibi olmayan üyelerin listesini, iletişim bilgilerini ve yeteneklerini; tüm projelerde ekip iletişim bilgilerini</li>
    <li>Sistem yöneticisi ve barındırma sağlayıcısı: teknik bakım için veritabanı</li></ul>
  <h2>Otomatik değerlendirme</h2>
  <p>Uyum puanı yetenek seviyen, ayırabildiğin süre ve projenin yeni başlayanlara açık olmasından hesaplanır. Ekibe kabul kararını insanlar verir. Koordinatör listesi, ekibin ve bekleyen isteğin olup olmadığına ve son başvuru tarihine göre oluşur.</p>
  <h2>Aktarım ve saklama</h2>
  <p>Barındırma: ${KVKK.barindirma}. Veriler reklam ya da analiz hizmetleriyle paylaşılmaz. Zorunlu oturum çerezi dışında çerez kullanılmaz; oturum en çok 14 gün geçerlidir.</p>
  <p>Hesap verileri hesabını silene kadar saklanır. "Profilim" sayfasından hesabını sildiğinde canlı veritabanından kaldırılır; yedeklerden silinme süresi: ${KVKK.yedek}.</p>
  <h2>Hakların (md. 11)</h2>
  <ul><li>Verinin işlenip işlenmediğini ve işlenmişse bilgisini, amacını, amacına uygun kullanılıp kullanılmadığını öğrenme</li>
    <li>Yurt içinde veya yurt dışında aktarıldığı üçüncü kişileri bilme</li>
    <li>Eksik ya da yanlış verinin düzeltilmesini, şartları varsa silinmesini veya yok edilmesini ve bunun aktarılan kişilere bildirilmesini isteme</li>
    <li>Yalnızca otomatik analiz sonucu aleyhine çıkan sonuca itiraz etme</li>
    <li>Kanuna aykırı işleme nedeniyle zararın giderilmesini isteme</li></ul>
  <p>Başvurunu yazılı olarak ya da ${KVKK.eposta} adresine iletebilirsin. En geç 30 gün içinde yanıtlanır.</p>
</article>`;
}
