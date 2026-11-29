# Tiếng Pháp {#fr}

Vietify lấy phiên âm IPA của eSpeak NG cho tiếng Pháp rồi viết lại bằng chữ quốc ngữ. Hai chế độ: **Sát âm** (giữ thêm âm gốc, có thể dùng chữ tiếng Việt không có) và **Thuần Việt** (ép về âm tiếng Việt, chèn `ơ` khi cần). Cách hai chế độ hoạt động nói ở trang [Cách Vietify hoạt động](chung.html).

Hai nhóm: **Khớp** (tiếng Việt có âm đó, hai chế độ viết giống nhau) và **Thích nghi** (tiếng Việt không có, hai chế độ có thể khác nhau).

Tùy chọn: `fr.liaison` = `move` (mặc định) hoặc `arrow`; `fr.r` = `devoiced` (mặc định) hoặc `plain`; `fr.english` = `convert` (mặc định) hoặc `keep`.

## Bảng tra nhanh {#fr-table}

Cách viết cơ bản của từng âm (có thể đổi theo ngữ cảnh, xem từng mục).

<!-- table -->

## FR-001 · Phụ âm đầu có sẵn trong tiếng Việt {#fr-001}

**Tóm tắt:** p b t d k g f v s m n l ɲ có trong tiếng Việt: viết `p b t đ c/k/qu g ph v x m n l nh`. Chữ khác âm: `d`→`đ`, `f`→`ph`, `s`→`x`, `ɲ`→`nh`.

`b` và `d` tiếng Việt là âm hút vào, bỏ qua sự khác biệt. `p t k` tiếng Pháp không bật hơi, giống tiếng Việt.

## FR-002 · Bán nguyên âm w, j {#fr-002}

**Tóm tắt:** `w` giống `o/u` trong *hoa*, *thuý*: `wa`→`oa`, `wi`→`uy`, sau `k` thành `qu`. `j` trước nguyên âm là `i` (đầu âm tiết viết `y`).

## FR-003 · Nguyên âm có sẵn {#fr-003}

**Tóm tắt:** i u e ɛ o ɔ a ə → `i u ê e ô o a ơ`. Hai chế độ viết giống nhau.

Schwa `ə` ngắn và trung tâm hơn `ơ`, nhưng `ơ` là âm gần nhất.

## FR-004 · Phụ âm cuối có sẵn {#fr-004}

**Tóm tắt:** p t k m n ŋ cuối âm tiết viết `p t c m n ng`, như tiếng Việt (sau `i`, `ê`: `nh`, `ch`).

## FR-101 · Nguyên âm mũi {#fr-101}

**Tóm tắt:** hơi đi cả đường mũi, không có `n`/`ng` rõ ở cuối. Gần `anh`/`ăng` (ɛ̃), `ăng`/`ong` (ɑ̃), `ông` (ɔ̃). Viết `ăng`, `oong`, `ông`.

Cách đọc thật: nguyên âm bình thường nhưng mũi hóa, lưỡi không chạm vòm để thành `n` hay `ng`. Người Việt thường nghe ɛ̃ như `anh` hoặc `ăng` (*phanh* < *frein*, *xăng* < *essence*), ɑ̃ như `ăng` hoặc `ong`, ɔ̃ như `ông`.

Vietify chọn: `ɛ̃`, `œ̃` → `ăng`; `ɑ̃` → `oong`; `ɔ̃` → `ông`. Sau bán nguyên âm `j` tách thành hai âm tiết: `i-ăng`.

## FR-102 · Nguyên âm mũi + phụ âm {#fr-102}

**Tóm tắt:** Thuần Việt: phụ âm cuối `n m ng` bị nuốt; phụ âm khác thành âm tiết riêng có `ơ`. Sát âm: phụ âm giữ ở cuối.

## FR-103 · Âm r Pháp (ʁ) {#fr-103}

**Tóm tắt:** r Pháp phát ở cuống lưỡi, xát nhẹ, không cuốn lưỡi. Nghe gần `kh`, `g` nhẹ hoặc `h` khàn. Sát âm `ʁ`, Thuần Việt `g`/`c`/`gơ`; cạnh phụ âm vô thanh luôn `kh`.

Cách đọc thật: cuống lưỡi nâng lên gần lưỡi gà, hơi xát qua khe hẹp; có thể rung nhẹ. Không giống `r` tiếng Việt (đầu lưỡi). Các lựa chọn gần nhất: `kh` (nhất khi đứng cạnh `p t k f s ʃ`, vì khi đó r bị vô thanh hóa thành [χ]), `g` (như *gà* đọc nhẹ), hoặc `h` khàn.

Vietify viết:

- cạnh phụ âm vô thanh (*trop*): `kh` ở cả hai chế độ (`fr.r=plain` tắt quy tắc này);
- trước nguyên âm (*rue*): Sát âm `ʁ`, Thuần Việt `g`;
- cuối âm tiết (*père*): Sát âm `ʁ`, Thuần Việt `c` (`ch` sau `e`/`i`);
- sau phụ âm hữu thanh: âm tiết riêng (Sát âm `ʁ` trần, Thuần Việt `gơ`).

## FR-104 · Nguyên âm tròn môi trước y ø œ và bán nguyên âm ɥ {#fr-104}

**Tóm tắt:** y = `i` với môi tròn như `u`; ø = `ê` tròn môi; œ = `e` tròn môi. Gần `uy`/`ơ`. Sát âm `ü ø œ`, Thuần Việt `uy ơ ơ`.

Cách đọc thật: đặt lưỡi như khi nói `i` (hoặc `ê`, `e`) rồi tròn môi như khi nói `u`. Các lựa chọn gần nhất: `y` nghe như `uy` nói nhanh hoặc `u` kéo lên; `ø` và `œ` nghe như `ơ`, `ê` hoặc `âu` tùy người.

Bán nguyên âm `ɥ` (*huit*, *nuit*): Sát âm `ü` + nguyên âm, Thuần Việt `uy` + nguyên âm. `yi` viết `uy` cả hai chế độ.

## FR-105 · Âm xát ʃ ʒ {#fr-105}

**Tóm tắt:** ʃ như *sh* trong *show*, miền Nam `s` gần giống: viết `sh`. ʒ như `gi` miền Nam hoặc *s* trong *vision*: Sát âm `ʒ`, Thuần Việt `gi`.

## FR-106 · jø → ia {#fr-106}

**Tóm tắt:** `jø` (*yeux*) nghe gần `ia`; `iơ` không có trong tiếng Việt. Viết `ia`, đầu âm tiết `ya`.

## FR-110 · Phụ âm cuối tiếng Việt không có {#fr-110}

**Tóm tắt:** tiếng Việt chỉ kết thúc bằng `p t c ch m n ng nh`. Sát âm giữ nguyên phụ âm; Thuần Việt đổi: `s z`→`t`, `ʁ`→`c`, `b d ɡ`→`p t c`, `f v`→`p`.

## FR-111 · Cụm phụ âm {#fr-111}

**Tóm tắt:** một âm tiết tiếng Việt chỉ có một phụ âm đầu và một phụ âm cuối. Phụ âm thừa thành âm tiết riêng: Sát âm để trần, Thuần Việt thêm `ơ`.

## FR-112 · Liên âm {#fr-112}

**Tóm tắt:** phụ âm cuối vốn câm của từ trước được đọc khi từ sau bắt đầu bằng nguyên âm (*deux amis*). Mặc định chuyển sang đầu từ sau: `đơ za-mi`. Tùy chọn `arrow` giữ lại với mũi tên.

Vietify tìm liên âm bằng cách so từ đọc riêng với từ đọc trong câu, nên không cần danh sách từ.

## FR-113 · j sau nguyên âm {#fr-113}

**Tóm tắt:** `j` sau nguyên âm là âm cuối `i`: `aj`→`ai`, `ɛj`→`ây`, `ɔj`→`oi`, `uj`→`ui`, `œj`→`ơi`; sau `i` thì bỏ.

## FR-114 · Trọng âm và độ dài {#fr-114}

**Tóm tắt:** trọng âm tiếng Pháp (luôn ở âm tiết cuối) không được đánh dấu, độ dài nguyên âm bị bỏ.

## FR-115 · Từ tiếng Anh trong câu tiếng Pháp {#fr-115}

**Tóm tắt:** eSpeak đánh dấu từ tiếng Anh chen trong câu Pháp; Vietify viết từ đó theo quy tắc tiếng Anh. `fr.english=keep` để nguyên.

## FR-116 · ɲ ở cuối {#fr-116}

**Tóm tắt:** `ɲ` cuối từ (*montagne*) thành âm tiết riêng `nh` (Sát âm) / `nhơ` (Thuần Việt), không viết `-nh` ở cuối vì `nh` cuối tiếng Việt không đọc là [ɲ].

## FR-120 · l ở cuối {#fr-120}

**Tóm tắt:** tiếng Việt không có `l` cuối. Gần nhất: `n` cuối (nhiều người nghe như vậy) hoặc `u/o` kéo dài. Sát âm giữ `l`, Thuần Việt thêm âm tiết `lơ`.

Cách đọc thật: đầu lưỡi chạm lợi trên, hơi thoát hai bên lưỡi, như `l` đầu âm tiết nhưng đặt ở cuối. Vietify không chọn `n` vì sẽ lẫn với `n` thật.
