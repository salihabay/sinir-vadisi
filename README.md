# Sınır Vadisi

Sınır Vadisi, kendi ekonomini kurduğun, birlik yetiştirdiğin ve vadideki rakip karakola karşı savaştığın bir 2D gerçek zamanlı strateji oyunu.

## Kurulum

Node.js 22.12 veya üzeri bir sürümle proje klasöründe çalıştır:

```sh
npm ci
npm run dev
```

Vite'ın terminalde gösterdiği adresi aç ve **Bot ile Oyna** modunda zorluk ile medeniyetini seç. Bot modu oda sunucusuna ihtiyaç duymaz.

### Yerelde iki oyuncuyla oyna

1. `npm run build` ile istemciyi (`dist/`) ve oda sunucusunu (`dist-server/`) derle.
2. `npm start` çalıştır. İki tarayıcı penceresinde `http://localhost:8787/` adresini aç. İstemciyi geliştirmek için ayrıca `npm run dev` çalıştırabilirsin. Vite, `/online` bağlantılarını varsayılan olarak aynı yerel oda sunucusuna iletir. Farklı bir yerel sunucu için Vite sürecinde `ROOM_PROXY_TARGET=ws://127.0.0.1:PORT` ayarla.
3. İlk pencerede **Online Oyna → Oda oluştur** seçeneğini ve bir medeniyeti seç. Gösterilen altı karakterli kodu diğer oyuncuya ver.
4. İkinci pencerede **Online Oyna → Odaya katıl** seçeneğini seç, kodu gir ve medeniyetini seç. Vadi iki oyuncuda yüklendiğinde maç başlar. Oda iki kişiliktir ve hesap gerektirmez.

Sunucu iki taraf için tek bir maç simülasyonu yürütür. Seçim halkaları kişiseldir ve verilen komut seçili birliklerin kimlikleriyle sunucuya gider. Hareket ve saldırı, kaynak toplama, inşa, üretim, araştırma, yükseltme ve maç sonucu sunucuda hesaplanır. Görüşe göre filtrelenen durum saniyede 10 kez iletilir. İstemci kısa gecikmelerde birimleri son alınan konuma doğru yumuşakça hareket ettirir. Bağlantısı kesilen oyuncu 30 saniye içinde aynı sekmeden otomatik olarak geri dönebilir. **Odadan çık** düğmesi veya yeniden bağlanma süresinin dolması, devam eden maçı diğer oyuncu lehine bitirir.

### Ücretsiz yayınla

**Render üzerinde oyun ve oda sunucusu birlikte**

1. Projeyi bir Git deposuna gönder. Render panosunda **New → Web Service** ile depoyu bağla ve **Free** örneğini seç.
2. Çalışma ortamını **Node** seç. **Build Command** alanına `npm ci --include=dev && npm run build`, **Start Command** alanına `npm start`, **Health Check Path** alanına `/healthz` yaz. Node 22.12 veya üstünü kullan. Gerekirse `NODE_VERSION` ortam değişkenini ayarla.
3. Dağıtım tamamlanınca Render'ın verdiği `https://…onrender.com` adresini aç. İstemci aynı alan adındaki `/online` yoluna `wss://` ile bağlanır. Bu kurulumda `VITE_ROOM_URL` ve `ONLINE_ORIGINS` boş bırakılır. Sunucu, Render'ın sağladığı `PORT` değerini kullanır.
4. İki tarayıcı penceresiyle oda oluşturup katıl. Ücretsiz örnek boşta kaldığında uykuya geçebilir ve ilk açılış yaklaşık bir dakika sürebilir. Odalar bellekte tutulur ve hizmet yeniden başlatılırsa açık maçlar sona erer. [Render ücretsiz planı](https://render.com/docs/free) · [Render WebSocket rehberi](https://render.com/docs/websocket)

**Vercel, Netlify veya GitHub Pages üzerinde statik istemci**

1. Oda sunucusunu yukarıdaki Render adımlarıyla yayınla. Sunucuda `ONLINE_ORIGINS` değerine statik sitenin tam kökenini ekle, örneğin `https://sinir-vadisi.netlify.app`. Birden fazla kökeni virgülle ayır. GitHub Pages için depo yolunu ekleme ve `https://kullanici.github.io` biçimini kullan.
2. Statik sitenin derleme ortamında `VITE_ROOM_URL` değerini `wss://SUNUCU.onrender.com/online` olarak ayarla. Bu bir bağlantı adresidir ve derlemeye gömülür. Adres değişirse istemciyi yeniden derle.
3. Vercel veya Netlify'da `npm run build` komutuyla `dist` klasörünü yayınla. GitHub Pages'te **Settings → Pages → GitHub Actions** yolunu kullan. İş akışında `npm ci` ve `npm run build` çalıştır, `VITE_ROOM_URL` değerini derleme adımına ver ve `dist` klasörünü Pages artefaktı olarak yayınla. Göreli Vite tabanı depo alt yolunu destekler. [Vite statik yayın rehberi](https://vite.dev/guide/static-deploy.html)

## Kontroller

| Girdi | Eylem |
| --- | --- |
| WASD veya fareyi ekran kenarına götürme | Kamerayı kaydır |
| Fare tekerleği | İmlecin çevresinde yakınlaştır veya uzaklaştır |
| Mini Harita üzerinde sol tık veya sürükleme | Kamerayı haritada seçtiğin yere taşı |
| Sol tık | Birlik veya bina seç |
| Sol tuşla sürükleme | Birden çok birlik seç |
| Shift ve sol tık / sürükleme | Birliği seçime ekle veya çıkar / kutudaki birlikleri seçime ekle |
| Sağ tık | Zemine hareket et, kaynaktan topla, temelin inşasına devam et veya rakibe saldır |
| Üretim binası seçiliyken sağ tık | Üretilen birliklerin toplanma noktasını belirle |
| İşçiyi seç → İnşa düğmesi → sol tık | Açık bir alana temel yerleştir ve seçili işçileri inşaata gönder |
| Esc | Bina yerleştirmeyi iptal et |
| H veya Merkeze dön | Kamerayı merkeze getir ve Köy Merkezi'ni seç |

### Ekonomi ve ordu

Üç işçi ve bir muhafızla başlarsın. Bir işçiyle Yiyecek, Odun veya Altın noktasına sağ tıkla. İşçi kaynağı toplar, en yakın tamamlanmış Köy Merkezi veya Depo'ya teslim eder ve nokta tükenene kadar döngüyü tekrarlar. Stok teslimatta artar.

Köy Merkezi işçi üretir. Kışlada muhafız, okçu ve seçtiğin medeniyetin özel birimi eğitilir. Birden çok işçiyi aynı temele verirsen inşaat hızlanır. Medeniyet çarpanları başlangıç stokunu, toplama ve eğitim hızını, birlik hareketini ve saldırı gücünü değiştirir.

| Medeniyet | Özel birlik | Rol |
| --- | --- | --- |
| Zirve Hanedanı | Kaya Kalkanlı | Yavaş ağır piyade, yüksek can ve %20 hasar azaltma |
| Yeşil Muhafızlar | Koruluk Akıncısı | Çevik orman birliği, hızlı hareket ve kısa vuruş aralığı |
| Kum Konfederasyonu | Kum Atlısı | Hızlı süvari, yüksek vuruş gücü |

Rakip, kışla üretiminde muhafız ve okçunun yanında kaynakları yettiğinde Kaya Kalkanlı yetiştirir.

<details>
<summary>Özel birlikler için ImageGen istemleri</summary>

Üç PNG yerleşik ImageGen ile üretildi. Medeniyet seçim çizimi olan `public/art/civilizations.png` stil referansı olarak kullanıldı. Her istemin sonuna ortak bölüm eklendi.

**`rock-guard`**

```text
Zirve Hanedanı Kaya Kalkanlı, alpine fortress infantry from the LEFT part of the reference. Full-body stout adult fantasy guard in cool silver-gray angular protective armor with royal blue cloth, behind an oversized slate gray, basalt-like rectangular shield edged in antiqued silver, a bold simple heraldic pale mountain symbol on it. Low braced stance, broad unmistakable silhouette, heavy boots, pale highlights and blue cloth showing at sides. Shield is the primary feature.
```

**`grove-raider`**

```text
Yeşil Muhafızlar Koruluk Akıncısı, agile adult forest scout from the CENTER part of the reference. Full-body lightweight agile skirmisher in a rich forest-green leaf-cut mantle, warm brown leather and pale golden cloth accents, hood up, carrying a small curved fantasy blade down at their side with no action or contact. Scout in an athletic forward-leaning stance with free legs and wind-swept short green cloak. Clear slim silhouette, contrasting gold edges.
```

**`sand-rider`**

```text
Kum Konfederasyonu Kum Atlısı, swift adult fantasy rider from the oasis city on the RIGHT of the reference. Full-body view of a rider on a noble chestnut horse with flowing dark mane, all four hoofs and the full tail visible, front-right three-quarter angle. Rider wears amber and cream robes and a slim turquoise sash, carrying a modest stylized curved sword held down away from the horse. Saddlecloth with a readable rust and turquoise pattern. Horse is the dominant silhouette, with warm contrast.
```

**Ortak bölüm**

```text
Original isolated RTS game unit sprite, non-graphic, no blood and no combat shown. Render as detailed high-resolution hand-painted gouache/oil in the style of supplied faction paintings, matching the game’s overhead three-quarter view, facing down-right. Warm light from upper left, distinct local highlights and legible shapes when rendered at 40–60px. Entire character and any mount centered, fully visible, tight safe margins on all edges. Use a genuinely transparent PNG background with clean alpha, no base, no ground or floor, no external shadow, no backdrop, no frame, no scenery, no labels or text, no pixel art.
```

</details>

Rakip işçileriyle kaynak toplar, asker üretir ve ordusunu yönetir. Rakip Karakol'un canı sıfıra inerse kazanırsın. Köy Merkezi'nin canı sıfıra inerse kaybedersin.

### Savunma Kulesi ve Atölye

Savunma Kulesi 105 odun ve 42 altın karşılığında kurulur. Tamamlanınca 220 menzil içindeki en yakın rakip birliğe otomatik ok atar. Kuleyi seçtiğinde yerde menzilini görebilirsin.

Atölye 95 odun ve 30 altın karşılığında kurulur. Tamamlanan Atölyeyi seçip araştırmayı başlat. **Gelişmiş Aletler** işçilerin toplama hızını %20 artırır. **Talim Düzeni** yeni Kışla siparişlerinin eğitim süresini %15 kısaltır. Araştırma tamamlandığında etkisi o maç için kalıcıdır. Her Atölye aynı anda bir araştırma yürütür.

### Bina yükseltmeleri

Tamamlanmış bir Sv. 1 binayı seçip **Sv. 2’ye yükselt** düğmesini kullan. Kaynak bedeli başlangıçta ödenir. Bina yükseltme sırasında çalışmaya devam eder ve sıradaki üretim veya araştırma siparişleri sürelerini korur. Azami can artarken binanın aldığı hasar miktarı korunur.

| Bina | Bedel | Süre | Sv. 2 katkısı |
| --- | --- | --- | --- |
| Köy Merkezi | 120 yiyecek, 125 odun, 65 altın | 22 sn | 2.350 can, %20 daha kısa işçi eğitimi, +%5 kaynak geliri, +12 nüfus |
| Kışla | 110 odun, 70 altın | 17 sn | 1.120 can, %25 daha kısa birlik eğitimi, burada yetişen askerlere +%12 saldırı ve +%10 azami can, Kuşatma Koçbaşı |
| Depo | 90 odun, 45 altın | 14 sn | 680 can, bu depodaki teslimatlara +%30 kaynak |
| Savunma Kulesi | 130 odun, 85 altın | 18 sn | 1.010 can, 270 menzil, 28 temel hasar ve 1,15 sn atış aralığı |
| Atölye | 110 odun, 65 altın | 16 sn | 915 can, %30 daha kısa araştırma süresi, üç ileri araştırma |

**Dövme Çelik** mevcut ve yeni askerlere +%10 saldırı gücü verir. **Yük Ustalığı** işçi taşıma kapasitesini 12’den 16’ya çıkarır. **Tahkimat** mevcut ve yeni kulelere +20 menzil ve +%15 hasar verir. İleri araştırmalar yalnızca Sv. 2 Atölyede başlatılabilir ve tamamlandıktan sonra maç boyunca geçerlidir. Köy Merkezi ile Depo teslimat bonusları çarpılarak birleşir. Yeni Kışla siparişlerinde Sv. 2 ve Talim Düzeni eğitim süreleri de çarpılarak hesaplanır.

<details>
<summary>Sv. 2 bina görselleri için ImageGen istemleri</summary>

Her çizim için aynı medeniyet ve bina türünün mevcut Sv. 1 PNG’si referans alındı. Yerleşik ImageGen’e ortak istem ve ilgili satırdaki görsel tarifi verildi. Oyun varlıkları şeffaf WebP olarak kaydedildi.

```text
Generate one isolated level-two building sprite for the original painterly 2D RTS Sınır Vadisi. The attached level-one sprite is the architectural style and camera angle reference. Keep its recognizable cultural identity, palette, hand-painted gouache/oil brushwork, top-left warm daylight, and angled overhead three-quarter view. Show a clearly upgraded structure with richer and grander silhouette that can still read at small size. Preserve the original compass-facing direction and keep the footprint compact and visibly centered. Only a single entire structure, no background, no halo, no surrounding landscape or external cast shadow, no adjacent separate buildings, no characters, no typography, no level labels, no pixel art. High resolution, genuinely transparent alpha PNG; transparent safe margin around the full silhouette.
```

- `public/art/buildings/zirve/town-level2.webp` · A grand slate-blue and gray-white stone citadel, wider keep with two integrated crenellated guard wings, royal cobalt-and-gold banners and buttressed entry.
- `public/art/buildings/zirve/barracks-level2.webp` · Widen the Zirve military barracks into a gray stone drill hall, annexed training yard enclosed by low ramparts, two compact flanking turrets and cobalt pennants.
- `public/art/buildings/zirve/depot-level2.webp` · Sturdy gray-white ashlar grain hall with doubled slate-blue roof bays, a broad loading porch, orderly wheat sacks, crates and navy trade pennant.
- `public/art/buildings/zirve/tower-level2.webp` · Tall upgraded gray-white alpine stone watchtower with broad fortified lower buttresses, narrow arrow slits, an upper crenellated gallery and blue standard.
- `public/art/buildings/zirve/workshop-level2.webp` · Expanded alpine ashlar research and craft hall, cobalt slate roofs at two heights, a smithing chimney, more work bays with an oriel and a brass instrument near door.
- `public/art/buildings/yesil/town-level2.webp` · An immense living ancient oak village hall, expanded root buttresses, two integrated timber balconies on the giant trunk, gold-leaf banners and a majestic mossy hollow entrance.
- `public/art/buildings/yesil/barracks-level2.webp` · Upgraded cluster of elevated timber woodland training huts integrated into two interlocked living trunks, wider practice deck, leafy roof and shield rail.
- `public/art/buildings/yesil/depot-level2.webp` · Large tiered woven wicker and timber woodland granary with two protected basket bays, green leaf awning, root supports, warm honey colored cargo sacks and barrels.
- `public/art/buildings/yesil/tower-level2.webp` · A taller single ancient-tree woodland watchtower with two reinforced timber lookout galleries, moss-covered branching crown, rope railing and leaf-green standard.
- `public/art/buildings/yesil/workshop-level2.webp` · A much broader open-sided craft lodge integrated into a giant living tree fork, layered leafy roof, amber lanterns, artisan benches, shelves and ornate root stair.
- `public/art/buildings/kum/town-level2.webp` · Large pale sandstone oasis palace, broad central ribbed copper-gold dome, two smaller integrated dome wings, turquoise tiled arched entry and elaborate golden standards.
- `public/art/buildings/kum/barracks-level2.webp` · Expanded ochre sandstone desert military training courtyard, two-level crenellated arcades, integrated watch turret, red canvas shade and turquoise mosaic inlays.
- `public/art/buildings/kum/depot-level2.webp` · A wide double-bay ochre desert bazaar storehouse with glazed turquoise tile cornice, ochre domed roofs, arched storefront, orderly stacked cargo and striped apricot awning.
- `public/art/buildings/kum/tower-level2.webp` · Tall slender fortified sandstone oasis watchtower, sturdy faceted base, upper turquoise-rimmed arch gallery with crenellations, copper dome and fluttering rust-orange pennant.
- `public/art/buildings/kum/workshop-level2.webp` · Great oasis research and artisan hall with a larger ribbed copper dome, twin attached arched craft bays, brass astrolabe, chimneys and geometric turquoise tile borders.

</details>

### Kadim kontrol noktaları ve kuşatma

Vadide iki üsse eşit uzaklıkta üç kadim taş vardır. Bir taraf çemberde tek başına 8 saniye kalınca taşın kontrolünü alır. Her iki taraf çemberdeyken ilerleme durur. Kontrol, birlikler ayrıldıktan sonra kalır. Bir taş 460 birim görüş sağlar ve saniyede 0,8 altın üretir. Keşfedilen taşlar mini haritada elmasla gösterilir. Altın rengi tarafsız, açık yeşil senin, kızıl rakibin kontrolünü gösterir.

Köy Merkezi ve Rakip Karakol Sv. 1’de 1.800, Sv. 2’de 2.350 cana sahiptir. Normal birlikler yapılara daha az hasar verir. Sv. 2 Kışlada üretilen Kuşatma Koçbaşı 150 odun ve 95 altın tutar. Ağır yapı hasarı ve düşük hareket hızı nedeniyle piyade desteğinden yararlanır. Binalar için önce belirtilen yükseltme bonusları geçerlidir.

<details>
<summary>Kadim taş ve koçbaşı için ImageGen istemleri</summary>

Yerleşik ImageGen kullanıldı. Dikilitaşın stil referansı Kum Konfederasyonu kulesiydi. Koçbaşının stil referansı Zirve Hanedanı Sv. 2 kışlasıydı.

**`public/art/ancient-obelisk.webp`**

```text
Single isolated scenery sprite for an original hand-painted 2D strategy game, a slender ancient weathered pale sandstone border obelisk on a compact stepped round stone plinth, with carved bronze inlays and a few hints of moss. Three-quarter overhead view, warm light from upper left, readable at 75 world units, extremely fine painterly gouache/oil texture matching the attached game art as palette and brushwork reference only. Entire structure, tight safe margins, genuinely transparent background, no exterior shadow, no landscape, no banners, no characters, no text, no pixel art.
```

**`public/art/units/animation/ram.webp`**

```text
One 2-by-2 sprite sheet for a SINGLE stylized fantasy RTS medieval battering ram, using the attached art purely as a painterly palette and texture reference. An oak cart with low protective dark wooden slat canopy, banded iron wheels and blunt bronze ram head on a suspension beam. Three-quarter overhead camera, ALWAYS faces lower right (front extends right and down) with same angle, silhouette, design and scale. Exact equal quadrant cells with generous transparent gutters and matching baseline in each, one sprite centered in each quadrant. TOP LEFT idle retracted beam, TOP RIGHT rolling phase 1 wheels and timber suspension subtly offset, BOTTOM LEFT rolling phase 2 wheels and suspension opposite offset, BOTTOM RIGHT a clearly extended impact pose with the bronze beam visibly thrust forward. NO labels, no dividers, no backdrop, no ground, no external shadow, no characters, no blood, no pixel art. Genuine transparent alpha. Fine hand-painted oil/gouache, oak, bronze, dark desaturated cloth; legible at game size.
```

</details>

<details>
<summary>Medeniyete özgü koçbaşı atlasları için ImageGen istemleri</summary>

Yerleşik ImageGen, her medeniyetin Sv. 2 Kışla çizimini stil referansı olarak kullandı. Dört kare şeffaf 1024 × 1024 WebP atlasına ortak tekerlek taban çizgisiyle yerleştirildi. Zirve Hanedanı mevcut `public/art/units/animation/ram.webp` atlasını kullanır.

```text
Create an original fantasy strategy game sprite atlas for a single stylized medieval wheeled wooden siege cart. The attached faction barracks is a style, color and painterly texture reference only. EXACT 2 by 2 grid with equal square quadrants, a single complete isolated cart centered in each cell, generous transparent gutters, all wheels and beam visible. Identical model, proportions, three quarter overhead angle, facing lower right, light from upper left. TOP LEFT resting; TOP RIGHT rolling with wheels rotated and chassis slightly leaning; BOTTOM LEFT opposite rolling phase; BOTTOM RIGHT unmistakably extended bronze beam thrust with chassis in place. Keep wheels grounded to the same baseline in every cell. High-resolution detailed hand-painted oil and gouache, clear silhouette at gameplay scale, genuinely transparent background, no shadow outside silhouette, no backdrop, no ground, no people, no labels, no pixel art.
```

- `public/art/units/animation/yesil-ram.webp` · Yeşil Muhafızlar forest design. Thick rough-barked oak logs, curved root-braced carriage, moss-green leaf canopy, distinct curling vines and sparse leafy accents, honey timber wheels with dark rings, muted leaf-pattern cloth.
- `public/art/units/animation/kum-ram.webp` · Kum Konfederasyonu desert design. Warm sandstone-colored timber, ornamented antique bronze and gold fittings, large dark wood wheels, terracotta and muted turquoise bands, softly draped cream fabric canopy over arched supports.

</details>

### Kaynak dağılımı

Vadi 4608 × 3072 dünya birimi büyüklüğündedir. Köy Merkezi ve Rakip Karakol her maç iç düzlükleri ve yan açıklıkları da kapsayan geniş bir konum havuzundan seçilir. Aralarında en az 3.200 dünya birimi bulunur. Kamera çoğu ekranda 0,55× ile 1,70× arasında yakınlaşır. Geniş ekranlarda alt sınır, vadinin tamamı tek kareye sığmayacak şekilde yükselir.

Çimen ve toprak, 320 dünya biriminde tekrarlanan ince resimsel dokulardan oluşur. Patikalar, bölgesel çimen tonları ve yumuşak ışık geçişleri harita genelinde ayrı katmanlarda çizilir. Uzak kamerada genel görünüm kullanılır. Yakın kamerada görünür zemin parçaları dünya birimi başına iki doku pikseliyle hazırlanır ve yakın zamanda görülen parçalar yeniden kullanılır.

Her maçta 71 kaynak düğümü yerleşir. İki tarafın yakınında eşit miktarda ve eşit uzaklıkta birer Yiyecek, Odun Korusu ve Altın noktası bulunur. Orta ve yan bölgelerde eşit değerli kaynak çiftleri ve iki üsse eşit uzaklıkta Vadi Altını vardır. Aynı simetriyle yerleştirilen 12 ormanın her biri dört ayrı ağaç içerir. Yerleşim üsler arasındaki geçişi açık tutar.

İşçiye bir Odun Korusu, orman alanı veya ağaç üzerinde sağ tıklayarak toplama emri ver. İşçi kargosunu en yakın tamamlanmış Köy Merkezi veya Depoya taşır. Tükenen ağaç haritadan kalkar. İşçi elindeki odunu teslim ettikten sonra yakında başka bir odun kaynağı varsa toplamaya devam eder ve aynı ormandaki ağaçlara öncelik verir.

<details>
<summary>Geniş vadi zemini ve orman ağacı için ImageGen istemleri</summary>

Yerleşik ImageGen, zemin için önceki vadi çizimini ve ağaç için mevcut Odun Korusu çizimini stil referansı olarak kullandı.

**`public/art/valley-wide.png`**

```text
Wide high resolution 3:2 background for an original painterly 2D RTS. Extremely high detail, strictly overhead or near overhead orthographic terrain, original large open medieval valley. In this new image use the attached painterly valley exclusively as a brush texture and color reference. The new terrain is completely treeless, including every corner and edge: zero trees, zero forest silhouettes, zero bushes or stumps anywhere. Rolling natural tawny olive meadows and tiny light grasses, several broad winding faint earthen footpaths, low rock fields mostly around outer edges, flecks of stone, warm shallow grassy rises, no impassable features in the central three quarters. Soft subtle warm gouache and oil brushwork, neutral ground with medium-low contrast so RTS figures stand out, many small ground details, no large feature dominating the center. No water, cliffs, human objects, structures, text, horizon, characters, scorched land, outlines, UI, or pixel art. Full bleed. Render in the largest wide landscape resolution available.
```

**`public/art/resources/forest-tree.png`**

```text
A single mature fir tree resource sprite for an original painterly overhead 2D RTS. The attached wood grove is an appearance reference ONLY. Render one individual harvestable fir, with deeply layered olive green branches, subtle soft amber sunlight on upper left boughs, a sturdy short tapering brown trunk visible at the bottom. Three-quarter overhead view. It should read cleanly as a single tree, no additional trees, leaves far outside the silhouette, rocks, logs, ground, grass patch, scenery, or cast shadow. Authentic fine hand-painted gouache and oil texture, compact roots. Center the full high resolution tree on genuinely transparent PNG with safe transparent margins, no opaque or translucent background, no words, no pixel art.
```

</details>

<details>
<summary>Yeni çimen ve toprak dokuları için ImageGen istemleri</summary>

Yerleşik ImageGen, önceki vadi resmini (`public/art/valley-wide.png`) renk ve fırça dokusu referansı olarak kullandı. Oyun için dokular 640 × 640 WebP olarak kaydedildi.

**`public/art/terrain/valley-grass.webp`**

```text
Create a square overhead texture material for an original painterly 2D strategy game. Full-bleed uniformly framed natural meadow ground viewed straight down from directly above, using the reference image ONLY for the warm handcrafted gouache brushwork and Mediterranean muted yellow-olive grass palette. Make it seamless on all four edges. This texture should represent a wide 24 by 24 meter stretch of ground with roughly a hundred very small, unremarkable grass tuft brush marks and tiny wildflower specks, all integrated into the ground like oil impasto. Tight, crisp fine strokes, intricate but low and medium contrast. No large footpaths, stones larger than a few blades of grass, trees, shrubs, walls, horizon, objects, patches of totally bare dirt, typography, frames, perspective, photorealism, saturated neon green, or pixel art. Uniform lighting, no apparent directional composition, no centered feature. Preserve varied delicate natural brush marks across the material. Output a large square seamless tile, edge to edge.
```

**`public/art/terrain/valley-earth.webp`**

```text
Create a square overhead texture material of dry warm tawny brown compacted earth for an original painterly 2D strategy game. Reference image is for period game art color and oil/gouache brush texture only. Full-bleed top-down seamless surface like the fine material of a worn earthen track, but no visible track contour or border. This represents a wide 24 by 24 meter stretch of packed, sunlit valley earth with occasional very small scattered sand-gray fine gravel and short dry grass flecks, with nuanced weathering. Fine-scale, detailed, subdued natural brushwork, tight crisp strokes with low and medium contrast. No large stones or plants, strong directional furrows, topographic gradients, wet mud, paving, trees, typography, vignette, frame, photorealism or pixel art. Make this an even material tile that repeats on all edges. Large square output.
```

</details>

### Savaş geri bildirimi

Sağ tık emrinin hedefi renkle ve şekille gösterilir. Hareket altın renkli bir okla, toplama yeşil baklavayla, saldırı kızıl çarpıyla işaretlenir. Darbeler kıvılcımlar, ok izleri, vuruş yayları ve parlamalarla gösterilir. Binalar kısa süre sarsılır ve koçbaşı vuruşunda sarsıntı daha belirgindir. Yıkılan bina çökerken moloz, katmanlı toz ve bir zemin halkası yayılır. Yıkım izi yedi saniye içinde söner. Üst panel, rakip baskını başladığında, bina tamamlandığında veya yıkıldığında kısa bir bildirim gösterir.

Ses varsayılan olarak açıktır. İlk tıklama veya tuş basışı tarayıcının ses sistemini uyandırır. Üst paneldeki **Ses açık** düğmesiyle sesi kapatabilir ve aynı düğmeyle yeniden açabilirsin. Bu tercih medeniyet seçimine döndüğünde ve maçı yeniden başlattığında korunur.

İşçilerin balta, kazma ve çekiç sesleri, ordu birliklerinin ve kulelerin saldırıları, bina darbeleri, yıkım ve görünür baskın uyarıları Web Audio ile katmanlı olarak sentezlenir. Kamera uzaklaştıkça yerel sesler hafifler. Yoğun savaşta yıkım ve koçbaşı gibi önemli seslere öncelik verilir. Kompresör ve çıkış sınırlayıcı ani ses tepelerini denetler.

Medeniyet seçerken rakip zorluğunu ayarlayabilirsin. Bot kararlarını **Basit** seviyede 10 saniyede, **Standart** seviyede 5 saniyede, **Zor** seviyede 2,5 saniyede bir değerlendirir. Üç seviyede de aynı başlangıç ekonomisini, yapı maliyetlerini ve birlik özelliklerini kullanır.

Bot işçilerini stoklarına ve toplama mesafesine göre dağıtır. Depo ile taşıma yolunu kısaltır, Kışla ile ordu kurar, Atölye’de iki araştırmayı da yapar ve tehdit altındaki bölgeleri kulelerle korur. Ekonomisi yeterliyse ve cephenin savunmasını aşabilecek bir kuvveti varsa saldırır. Kendi üssü tehlikeye girdiğinde veya saldırı gücü düştüğünde geri çekilebilir.

### Savaş sisi ve Mini Harita

Keşfedilmemiş arazi koyu sisle örtülür. Görüş dışına çıkan keşfedilmiş arazide sabit yapı ve kaynakların son görülen durumu kalır. Birliklerin ve binaların görüşüne giren alanlar aydınlanır ve oradaki rakip hareketleri görünür. Bot, oyuncunun üssünü ve kaynakları kendi görüşüyle keşfeder.

Sağ alttaki Mini Harita sis durumunu, görünen birlik ve yapıları ve kameranın çerçevesini gösterir. Altın kare Köy Merkezi’ni gösterir. Sol tıklayarak, sürükleyerek veya mini harita odaktayken ok tuşlarıyla kamerayı kaydırabilirsin.


### Birim animasyonları

İşçi, Muhafız ve Okçu için üç medeniyete ait ayrı görseller var. Kaya Kalkanlı, Koruluk Akıncısı ve Kum Atlısı kendi çizimleriyle hareket ediyor. Phaser, simülasyondan gelen yön, hareket, çalışma ve vuruş bilgisiyle ilgili kareleri oynatıyor. İşçiler kaynak toplarken ve inşaatta çalışma animasyonunu kullanıyor.

<details>
<summary>Birim animasyon atlasları için ImageGen istemleri</summary>

Altı atlas yerleşik ImageGen ile üretildi. Üç temel birlik atlasında medeniyet seçim çizimi, üç özel birlik atlasında ilgili birimin önceki PNG çizimi stil referansı olarak kullanıldı. Her isteme ilgili ortak bölüm eklendi.

**`zirve`**

```text
Use the LEFT third of the reference. Zirve Hanedanı is an alpine faction with blue cloth, light gray stone, slate, steel, and sturdy alpine wool. Worker: slate-blue work vest, pale linen sleeves, wood-handled small pick and satchel. Guard: cobalt surcoat, angular silver brigandine, round steel shield and short sword. Archer: blue hood and cream shoulder cloth, long wooden bow, visible quiver.
```

**`yesil`**

```text
Use the CENTER third of the reference. Yeşil Muhafızlar is a forest faction, moss green and golden bark. Worker: leaf green work tunic, golden-brown apron, woven satchel and wooden harvesting hatchet. Guard: moss green cloak, leaf motif leather armor, oval wooden shield and short blade. Archer: forest green hood, warm ochre trim, tall woodland bow and leather quiver.
```

**`kum`**

```text
Use the RIGHT third of the reference. Kum Konfederasyonu is an oasis faction, warm ochre and orange with turquoise and cream. Worker: cream head wrap, apricot work tunic, tool and woven supply bag. Guard: terracotta scarf, light bronze armor, turquoise geometric round shield and short blade. Archer: pale gold robe, rust orange sash, curved bow and turquoise quiver.
```

**`rock-guard`**

```text
Kaya Kalkanlı, same cobalt and silver heavy infantry and slate heraldic shield as the supplied standalone character; final pose a forceful shield-forward brace with the forward foot clearly planted.
```

**`grove-raider`**

```text
Koruluk Akıncısı, same forest-green leaf hood, brown and gold leather and small curved fantasy blade as the supplied standalone character; final pose a fast forward feint and broad low diagonal strike in empty air.
```

**`sand-rider`**

```text
Kum Atlısı, same amber and cream rider with turquoise sash, same chestnut horse and patterned saddlecloth as the supplied standalone character. The middle poses must show two visibly different phases of the horse canter, first extended then gathering its legs beneath it. Final pose rider swings across the front at an imaginary point with horse stretched forward.
```

**Temel birlikler için ortak bölüm**

```text
Create a technically precise sprite atlas for an original painterly isometric RTS game. EXACTLY 4 columns by 3 rows, 12 individual figures. No decorative grid lines or labels. Each of the 12 equal cells has one full-body isolated figure centered at its cell center, with generously transparent safety margins. Use a wide 4:3 or 3:2 landscape canvas. Rows from top to bottom: WORKER, GUARD, ARCHER. Columns left to right in EACH row: 1 neutral ready stance, 2 wide walking stride with near leg reaching forward and far leg extending behind, 3 opposite walk contact with far leg forward and near leg behind, 4 action with Worker bringing the tool down to gather, Guard making a broad diagonal fantasy swing, Archer drawing the bow and releasing. The identical costume, body height, accessories and identity repeats across the four cells of each row. Clear change of limb poses between columns. All poses face bottom-right in the same overhead three-quarter view, their feet anchored at the same baseline within their cell. Detailed painted oil/gouache, legible strong silhouette when small, warm light from upper left, no pixel art. Genuine transparent background and transparent gutters on every side of every pose. No scenery, no floor, no base, no shadow extending beyond the body, no typography, no combat contact or gore.
```

**Özel birlikler için ortak bölüm**

```text
Create a sprite animation strip with exactly four equal columns and one row, all four full-body figures facing down-right in the same slightly overhead three-quarter painterly RTS game view. From left to right: neutral ready, wide locomotion stride A, opposite locomotion stride B, decisive final action pose. Repeat precisely the character identity, equipment, same overall scale, same feet/hoof baseline and rendering style from the reference. Center each whole figure inside its own equal cell with safe internal gutters, use the widest landscape aspect feasible. Crisp silhouettes downscaled, visible articulated limbs, authentic detailed oil and gouache brushwork, warm daylight. True transparent PNG background and transparent gutters, no grids, text, floor, ground plane, large shadows, scenery, pixel art, blood, or contact with a target.
```

**Kum atlasının şeffaflık düzeltmesi**

```text
Isolate these exact 12 animated unit cutouts on a truly transparent alpha background. Strict background-removal edit: the white paper, gradients, glow and floor shadows must be deleted entirely, including all gutters and between legs. Every empty pixel is alpha zero, not white or translucent white. Keep the precise original four-column by three-row grid, all 12 poses, their location and scale, head wraps, ochre and cream costumes, cyan equipment, painterly original human figures and tools. Preserve the existing frame positions and all objects. No outline, new object, border, text, or shadows. Output transparent PNG.
```

</details>

### Medeniyet mimarisi

Köy Merkezi, Kışla, Depo, Savunma Kulesi ve Atölye sahibinin medeniyetine göre görünür. Rakibin etiketleri ve halkaları kızıl tondadır. Yapı temeli yerleştirildiği anda ilgili çizim görünür. İnşaat tamamlanınca ilerleme çubuğunun yerini sağlık çubuğu alır.

| Medeniyet | Köy Merkezi | Kışla | Depo |
| --- | --- | --- | --- |
| Zirve Hanedanı | Gri taş kale | Mazgallı taş kule | Taş ambar |
| Yeşil Muhafızlar | Kadim ağaç kovuğu | Ahşap ağaç ev kümesi | Dokuma sepet |
| Kum Konfederasyonu | Kubbeli konak | Revaklı avlu | Çinili çarşı |

Maç, iki tarafın kullandığı yapı çizimlerini `public/art/buildings/`, kaynak çizimlerini ise `public/art/resources/` dizininden yükler.

<details>
<summary>Kule, Atölye ve kaynaklar için ImageGen istemleri</summary>

Dokuz PNG yerleşik ImageGen ile üretildi. Binalarda medeniyet seçimi çizimi, kaynaklarda vadi haritası stil referansı olarak kullanıldı. Her istemin sonuna ortak bölüm eklendi.

**`zirve-tower`**

```text
Zirve Hanedanı, LEFT panel. A slender gray-white ashlar defensive watchtower, taller than wide, projecting stone battlements, distinct narrow arrow slits, blue cloth banner with small light alpine motif, crenellated octagonal parapet and compact square stone base. Distinct from a broad stone barracks, readable vertical silhouette.
```

**`zirve-workshop`**

```text
Zirve Hanedanı, LEFT panel. Compact gray-white ashlar research workshop with dark blue slate roof, warm amber-light workshop door and windows, low chimney, small outdoor stone work bench and visible timber components and diagrams without readable text. Strong wide angular silhouette, blue pennant, premium stonecraft. Reads as a workshop rather than a keep.
```

**`yesil-tower`**

```text
Yeşil Muhafızlar, CENTER panel. Tall forest archery lookout around a slim ancient living tree trunk, open wooden upper balcony with branch railing, pointed leafy roof and lightly illuminated timber ladder, visible roots and moss at its narrow footprint. Bark and olive colors with pale honey edges. Simple striking vertical silhouette, compact canopy.
```

**`yesil-workshop`**

```text
Yeşil Muhafızlar, CENTER panel. Compact forest research workshop in the fork of a low old tree, organic wood and moss forms, one broad curved leaf roof over open bench, woven shelf, yellow lamp and interesting wooden crafting tools, root stair. Wide low silhouette, honey-colored wood and dark natural foliage for contrast.
```

**`kum-tower`**

```text
Kum Konfederasyonu, RIGHT panel. Tall narrow sandstone oasis defense tower with broken-pointed arch openings, an open octagonal rooftop lookout under small copper cupola, subtle cyan tiles and a gold-orange cloth, tight foundation. Elegant clear vertical silhouette, pale yellow adobe, no large surrounding walls.
```

**`kum-workshop`**

```text
Kum Konfederasyonu, RIGHT panel. Broad compact oasis research workshop of pale gold adobe, small secondary copper dome, two open arched work bays with lamps and wooden benches, glazed turquoise tile trim and small stacked clay pieces and tools. An inviting craft workshop with low warm terracotta roof sections and distinct doors.
```

**`resource-food`**

```text
A single compact wild food resource node for the attached painterly valley, three connected rich reddish berry bushes, broad olive-green leaves, subtle creamy flower clusters and visible scarlet berries, one tuft of ochre grass inside the silhouette. Low irregular oval silhouette, clearly readable as berry food at 70 pixels.
```

**`resource-wood`**

```text
A single compact wood-resource grove for the attached painterly valley, three lush fir trees of varying heights with visible brown trunks and two small fallen harvestable logs near the roots. Use the conifer brushwork and green-brown palette of the forest edges in the reference. Narrow clustered footprint, readable silhouette, contrasted yellow-green sunlight and deep green shadows.
```

**`resource-gold`**

```text
A single compact natural gold resource deposit for the attached painterly valley, angular group of three muted gray tan boulders with bright warm golden ore veins and a few subtle yellow nuggets at the foot. Use muted moss and gray rock colors as in reference, with clear but natural metallic ochre highlights. No building or human mining equipment.
```

**Ortak bölüm**

```text
Produce one isolated high-resolution original painterly 2D RTS game sprite, use the supplied image only as a style reference. Orthographic three-quarter overhead view matching a medieval fantasy RTS, front and right visible. Warm light from top left. Detailed hand-painted gouache and oil texture, short readable silhouette at small scale and clean edges. Compact ground footprint. Whole object centered with tight safe transparent margins and a truly transparent PNG alpha background, absolutely no off-object background gradient, no exterior ground, no large cast shadow, no surrounding terrain, no labels, no people, no text, no pixel art.
```

</details>

<details>
<summary>Medeniyet binaları için ImageGen istemleri</summary>

Dokuz PNG yerleşik ImageGen ile üretildi. Tüm istemlerde `public/art/civilizations.png` mimari stil referansı olarak verildi. Her yapının aşağıdaki istemine ortak bölüm eklendi.

**`zirve-town`**

```text
LEFT third of supplied reference, mountain strongholds and cobalt pennants. A compact angular mountain citadel town hall, heavy pale gray-white ashlar stone and weathered edges, square central keep, two compact crenellated towers flanking one grand imposing dark entrance, low curtain wall integrated into a single sculptural object. Tiny cobalt blue banners, cool stone contrasting warm sunlit edges. Broad strong silhouette.
```

**`zirve-barracks`**

```text
LEFT third of supplied reference, alpine gray stone and cobalt pennants. A very compact square gray-white stone barracks tower with bold square battlements, chamfered corners, dark entry, external straight stone steps, cobalt pennant, wooden pike rack and small training shields integrated beside the doorway. Broad squat single tower, a readable military silhouette distinct from a castle.
```

**`zirve-depot`**

```text
LEFT third of supplied reference, pale gray alpine fortress masonry. A low sturdy fortified stone granary with broad slate roof, beveled stone buttresses, square geometry, thick wooden double storage doors, a short narrow cobalt pennant, a few barrels and crates by the side. Compact rectangular silhouette much lower and simpler than a keep.
```

**`yesil-town`**

```text
CENTER third of supplied reference, ancestral forest with living canopy architecture. Enormous ancient living broad tree's flared trunk, a spacious carved-out dark hollow entrance framed in golden honey wood, roots embracing broad steps and a light timber balcony, compact moss and leafy crown, mossy stone accents, amber doorway light, warm ivory highlights for readability against grass. A massive single root and trunk silhouette, recognizable as a town hall housed inside a tree hollow.
```

**`yesil-barracks`**

```text
CENTER third of supplied reference, ancestral forest and woodland architecture. A tight cluster of three distinct wooden tree houses at staggering heights sheltered by a living tree, connected by short timber walkways, mossy green roofs, tan timber edges, an obvious raised training platform with small wooden shields. Compact silhouette, warm lights, leafy upper foliage contained to the structure. Distinct from a hollow tree.
```

**`yesil-depot`**

```text
CENTER third of supplied reference, green and brown natural woodland forms. A large, low woven wicker basket granary visibly made from thick interlaced willow, placed on a small platform formed of exposed tree roots, a small partial leaf canopy with big readable foliage, neatly stacked sacks and a few woven bundles at the rim, amber lashing and honey-colored weave to contrast with green grass. Compact squat round open topped basket structure, clearly used for storage.
```

**`kum-town`**

```text
RIGHT third of supplied reference, date-palm oasis city and copper sunset roofs. A compact domed desert manor of pale gold sandstone with broad rich ochre and copper dome, two small lower domes, deep high recessed pointed arch portal, terracotta steps, warm cream plaster, small blue-green decorative tiles around arches. Single strong elegant silhouette with dominant dome and arched doorway.
```

**`kum-barracks`**

```text
RIGHT third of supplied reference, oasis sandstone and arcades. A compact desert barracks training courtyard, open to the sky with warm pale yellow sand floor clearly visible, three-sided low perimeter portico of pale gold adobe and repeating pointed horseshoe arches, two modest copper cupolas at back corners, small training practice shields and wooden racks. Readable open courtyard silhouette distinct from a domed manor.
```

**`kum-depot`**

```text
RIGHT third of supplied reference, pale adobe arches, warm oasis bazaar craft. A very compact tiled bazaar storage building of pale buff adobe with low shallow ochre dome, rich but restrained turquoise and lapis glazed tile bands and a tiled arch in front, a shaded low canopy over jars, crates, and woven sacks. Low and wide silhouette, bold blue trim, no scale-confusing surroundings.
```

**Ortak bölüm**

```text
New isolated original game sprite using the specified third of the attached Civilization Selection painting as the sole architectural style reference. Premium detailed hand-painted oil / gouache for a 2D medieval fantasy RTS; real visible soft painterly strokes, no pixel art and no photographic or flat vector look. Same on-map perspective for all buildings: orthographic 3/4 overhead looking at front and right face, no horizon. Lighting from top left, pleasing local highlights and dark ambient occlusion. Clear readable building silhouette at 100px game size. Single whole object centered high-resolution with tight but safe transparent margins all around. Compact base, no large rock plinth. Genuinely transparent background and clean alpha edges; no colored backdrop, no ground plane outside the footprint, no cast shadow outside footprint, no scenery, no people, no labels, no UI, no text.
```

</details>

## Proje yapısı

- `src/game/simulation/` ekonomi, inşa ve üretim, birlik emirleri, rota bulma, rakip ve maç sonucu
- `src/game/scenes/` Phaser üzerinden harita ve varlık çizimi, kamera ve giriş
- `src/ui/` HTML/CSS medeniyet seçimi ve oyun içi göstergeler
- `public/art/` yerleşik ImageGen ile üretilen resimsel harita, yapılar ve medeniyet illüstrasyonları

<details>
<summary>ImageGen istemleri</summary>

**Harita**

Stylized concept game terrain asset. A single full-bleed high resolution painterly 2D medieval fantasy RTS map viewed from directly overhead, wide landscape 3:2. Real hand-painted oil / gouache brushwork, small realistic details, warm muted moss green and earth, dappled daylight. The middle two thirds are continuous grassy meadow, small scattered rocks, wildflowers and worn winding paths, so units stay readable. Dense pine forests clustered in corners and around periphery, some crags along the top and a small pond close to upper right corner. Keep central portion mostly meadow. Consistent overhead scale with small trees, no horizon, no perspective vanishing point. No text, no labels, no UI, no characters, no pixel art.

**Medeniyet illüstrasyonları**

Stylized concept use, high resolution painterly fantasy game civilization cover triptych atlas. Wide landscape with three distinct equally wide adjoining paintings, straight vertical boundaries exactly at 1/3 and 2/3, no gutters/borders. Each one is a standalone cinematic location illustration with its focal point horizontally centered in its third. Left third: grand warm ochre stone citadel with blue banners over a rugged golden mountain pass. Middle third: towering overgrown emerald forest settlement nestled among misty giant trees, specks of sunlight. Right third: sumptuous copper-domed sandstone oasis city under warm burnt sienna sunset, against a purple pink sky. Strong silhouette compositions, soft deep atmosphere and fine textured brushwork like premium hand-painted fantasy loading screen illustration. No text, lettering, frames, symbols, interface, pixel art or people. Art fills entire image.

**Rakip Karakol**

Stylized concept game asset, transparent PNG cutout, single medieval fantasy circular sandstone watchtower with a hexagonal deep olive and aged bronze roof, timber balcony and a little cream flag, hand-painted gouache textures with realistic stonemasonry, subtle warm daylight from top left, angled overhead 3/4 view to suit a 2D painterly forest valley RTS. Full isolated structure centered with tight margins, keep all of the silhouette uncut, compact robust silhouette readable at 75px display height, rich small details. Genuinely transparent background, no backdrop, no ground plane outside footprint, no labels, no panels, no text, no characters, no pixel art.

**Köy Merkezi**

Stylized concept asset for an original medieval fantasy realtime strategy game. One compact stone town hall with green pitched roof, wooden timber facade, a small gold pennant, and broad stone entrance, angled overhead three-quarter view, base and roof clearly visible. Hand-painted gouache and oil-like realistic brushwork, warm hillside valley stone tones, crisp silhouette without pixel art. Isolated single sprite centered, full silhouette in a square-ish image with modest margins, absolutely transparent background, no text, no structures beside the main building.

**Kışla**

Stylized concept asset for an original medieval fantasy RTS game. One compact timber and mossy sandstone barracks, low copper-red roof, visible wooden doorway and two simple muted red fabric pennants, a little attached storage lean-to as part of the structure. Angled overhead three-quarter strategy-game view. Painterly hand-painted realistic oil and gouache details, warm daylight, read clearly at small scale. Isolated single sprite centered full silhouette in a square-ish image with modest margins, absolutely transparent background, no characters, no text, no pixel art.

**Depo**

A small medieval timber resource depot for an original painterly 2D RTS. Isolated low open-sided wooden storage shed, mossy brown shingle roof and neat stacked logs, sacks and a couple of crates beneath the roof. Three-quarter overhead angle, revealing roof and front. Detailed warm oil-gouache hand-painted texture matching a realistic grassy medieval valley, readable single silhouette at small scale. Entire sprite in modest margins, transparent PNG background, no flat backdrop, text, people or pixel art.

</details>
