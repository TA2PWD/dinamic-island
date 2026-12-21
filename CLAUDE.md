# Dinamic Island

Windows 11 için ekranın üst ortasında duran, fareyle üzerine gelince açılan bir bar.
macOS'taki Dynamic Island'ın Windows karşılığı.

Komutlar ve dosya düzeni `README.md` içinde. Bu dosya projenin nasıl yürüdüğünü anlatır.

## Durum

- Tasarım Figma'da büyük ölçüde bitti. Kod henüz iskelet: pencere yönetimi, adanın
  açılıp kapanması ve iki örnek sekme (`today`, `example`). Hiçbir şey commit edilmedi.
- Kodlamaya geçmeden önce ilgili ekranın Figma tasarımına bak. Tasarım esastır;
  kodda tasarımla çelişen bir şey varsa (yazı tipi, sekme listesi, ölçüler) tasarıma uydur
  ya da kullanıcıya sor.
- Bilinen farklar:
  - Kod `Segoe UI Variable` kullanıyor, tasarım `Geist` ve `Geist Mono` kullanıyor.
  - Koddaki sekme listesi yer tutucu. Asıl sekmeler Figma'da.
  - Pencere 640×320. Tasarımdaki her şeyin sığdığı doğrulanmadı; gerekirse büyütülecek
    (`tauri.conf.json` ve `src-tauri/src/geometry.rs` içindeki `FRAME_CSS` birlikte).

## Yapı

- **Rust (`src-tauri/`, Tauri 2):** Pencerenin sahibi. Yeri, ne zaman gizleneceği
  (tam ekranda gizli, büyütülmüş pencerede ince çizgi) ve tıklamaların adaya mı alttaki
  uygulamaya mı gideceği. Fareyi ve açık pencereleri Windows API'den okur. Sistem tepsisi simgesi.
- **Web (`src/`, React 19, Vite 8, TypeScript 7):** Adayı çizer, ne zaman açılacağına karar verir,
  kapladığı boyutu `set_shape` ile Rust'a bildirir. Durum bilgisi Rust'tan `island://status`
  olayıyla gelir.
- Pencere sabit boyutlu ve şeffaftır. Büyüyüp küçülen, içinde CSS ile çizilen adadır.
- Pencere odak almaz. Metin yazılacak ekranlar (arama, notlar, yorum) için bu değişmeli.
- Her sekme `src/tabs/<ad>/` klasöründe ve `src/tabs/index.ts` içindeki `TABS` listesinde.

## Adanın halleri

- **Kapalı ada:** Ekranın üst kenarına yapışık küçük çentik (saat, tarih). Olay gelince
  kapsüle dönüşür, sonra çentiğe geri döner; bazı olaylar çentikte iz bırakır
  (örneğin süren bir işin sayacı).
- **Yan ada:** Mikrofon veya kamera açıkken adanın yanında duran küçük parça.
- **Açık ada:** Fare üzerine gelince açılır (560×260). Üstte yalnızca simgelerden oluşan
  sekme çubuğu, altında seçili sekmenin içeriği.
  - Ana sayfa solda, ayarlar sağda sabit. Aradaki sekmeler fare tekerleğiyle yana kayar.
  - 20–30 sekme olacak. Kullanıcı ayarlardan sekmeleri açıp kapatır ve sıralar.
    Aynı anda açık sekme sınırı tasarımın sonunda kararlaştırılacak.
- Aynı anda birden çok olay varsa hangisinin gösterileceği "Kapalı ada" sayfasındaki
  öncelik satırında yazar.

## Figma

Bütün ekranlar önce Figma'da tasarlanır, sonra kodlanır:
https://www.figma.com/design/E8yxhHnT8YtPdW48F7XLj6/Dinamic-Island (file key `E8yxhHnT8YtPdW48F7XLj6`)

- **Kapalı ada:** Bütün olaylar, süreleri, öncesi ve sonrası. Öncelik sırası en üstte.
- **Açık ada:** Kabuk, sekme çubuğu, açılma ve sekme değiştirme animasyonları.
- **Her sekmenin kendi sayfası:** Sahneler, "Diğer ekranlar" ve sağda o sekmeye özel parçalar.
- **Temeller ve bileşenler:** Renk değişkenleri, yazı stilleri, simgeler, ortak bileşenler
  ve bütün ada hallerini içeren `Ada` bileşen seti.

Figma dosyasını değiştirirken:
- Var olan bileşenleri ve değişkenleri kullan; elle renk ya da yazı boyutu verme.
- Dosyayı temiz tut: reddedilen seçenekleri ve deneme çerçevelerini sil.
- Her değişiklikten sonra ekran görüntüsü alıp taşma ve çakışma olup olmadığına bak.

## Tasarım dili

- **Zemin:** Koyu ve düz. Ada `#131417`, içerideki kartlar bir ton açık.
  Ada kenarları ekranın üst kenarına yuvarlak "omuz"larla bağlanır.
- **Renkler:** Figma'daki `color/` değişkenleri. Her vurgu renginin bir de `-soft` hali vardır
  (simge zemini ve madalyonlar için). Renk anlam taşır:

  | Değişken | Renk | Anlamı |
  |---|---|---|
  | `text` | `#f5f5f7` | Ana yazı |
  | `text-dim` | `#a2a4ad` | İkincil yazı, boşta durum |
  | `charge` | `#4ade80` | Başarılı, bitti, açık, çevrimiçi |
  | `mic` | `#ff6257` | Hata, kırıldı, düştü, kayıt |
  | `warning` | `#ffd84d` | Dikkat, onay bekliyor, sınır yaklaşıyor |
  | `timer` | `#ff9f43` | Süren iş, zamanlayıcı |
  | `file` | `#5ab0ff` | Dosya, indirme, bilgi |
  | `notify` | `#b69cff` | Bildirim, çalışan arka plan işi |
  | `music` | `#ff7d9c` | Müzik |
  | `note` | `#3FD9C8` | Notlar |

- **Yazı:** Geist (Regular, Medium, SemiBold); kod, komut ve kayıtlar için Geist Mono.
  Figma yazı stilleri: `hap/strong`, `hap/regular`, `hap/small-strong`, `hap/small`
  ve büyük sayılar için `sekme/büyük`, `sekme/dev`, `sekme/söz`, `sekme/söz büyük`.
- **Simgeler:** İnce çizgili, yuvarlak uçlu (16 px'te 1.4 çizgi). Marka logosu kullanılmaz;
  her hizmet için genel bir simge seçilir.
- **Düğmeler:** Ana düğme açık zeminli, koyu yazılı. İkincil düğme koyu zeminli.
  Kapsüllerde renkli düğme sağda durur, ikincil olan solda.
- **Hareket:** Yaylı geçiş (`src/styles.css` içindeki `--spring` ve `--spring-time`,
  yaklaşık 480 ms, %2 taşma). Olay kapsülleri çentikten büyüyerek çıkar, sonra küçülerek çentiğe döner.
- **Dil:** Arayüz Türkçe. Metinler kısa ve düz; satırlar tek ya da iki satıra sığar.
- **Örnek veri:** Kişi adı olarak `deniz`, hesap olarak `deniz@ornek.com` ve `deniz@sirket.com`.

## Veri ve güvenlik ilkeleri

- Mümkün olan her yerde veri yerelden okunur: komut satırı araçları, yerel dosyalar, hook'lar.
  Dışarıya açık bir uç gerektiren webhook yerine düzenli yoklama kullanılır.
- Giriş bilgileri ve tokenlar Windows Credential Manager'da saklanır, koda ya da düz dosyaya yazılmaz.
- Adadan yapılan işlemler kullanıcının neyi onayladığını açıkça gösterir (komutun tamamı gibi).
  "Her zaman izin ver" türü kalıcı seçimler adada olmaz.
- Kullanıcının ayar dosyalarını değiştiren her işlem önce yedek alır ve geri alınabilir.
