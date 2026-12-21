# Dinamic Island

Windows 11 için ekranın üst ortasında duran, fareyle üzerine gelince açılan bir bar.
Arayüz React, pencere yönetimi Rust (Tauri 2).

## Komutlar

```powershell
npm install
npm run app:dev      # uygulama; arayüz değişiklikleri anında görünür
npm run dev          # yalnız arayüz, tarayıcıda: http://localhost:1430
npm test             # arayüz testleri
cargo test --manifest-path src-tauri/Cargo.toml
npm run app:build    # kurulum dosyası: src-tauri/target/release/bundle/nsis
```

Çalışırken kapatmak için sistem tepsisindeki simgeye sağ tıklayıp **Çıkış**'ı seç.

## Yapı

| Yer | Görevi |
|---|---|
| `src-tauri/src/lib.rs` | Pencerenin yeri, görünürlüğü, tıklamaların kime gideceği, tepsi simgesi |
| `src-tauri/src/visibility.rs` | Gizlenme kuralları: tam ekranda gizli, büyütülmüş pencerede ince çizgi |
| `src-tauri/src/win32.rs` | Fareyi ve açık pencereleri Windows'tan okur |
| `src/island/` | Adanın ölçüleri, açılıp kapanması, çizimi |
| `src/tabs/` | Sekmeler, her biri kendi klasöründe |
| `src/styles.css` | Renkler, yay eğrisi, ortak stiller |

Pencerenin boyutu sabittir (640×320). Büyüyüp küçülen, içinde çizilen adadır.
Rust fareyi izler, adanın dışındaki tıklamaları alttaki uygulamaya bırakır.
Pencere hiç odak almaz; metin yazılacak bir sekme için bunun değişmesi gerekir.

## Sekme eklemek

1. `src/tabs/example` klasörünü kopyala.
2. `src/tabs/index.ts` içindeki `TABS` listesine bir satır ekle.
