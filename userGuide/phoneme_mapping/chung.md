# Cách Vietify hoạt động {#chung}

Vietify đọc một văn bản (hoặc phiên âm IPA) và viết lại **cách phát âm** bằng chữ quốc ngữ để người Việt đọc ra gần giống. Đây không phải bản dịch, cũng không phải phiên âm chính thức của tên riêng.

Mỗi ngôn ngữ có một trang riêng liệt kê âm nào được viết ra sao và vì sao. Khi rê chuột lên một âm IPA trong kết quả, trang này và các trang đó là nơi giải thích.

## GEN-001 · Hai chế độ: Sát âm và Thuần Việt {#gen-001}

**Tóm tắt:** **Sát âm** giữ thêm âm gốc, được dùng cả chữ tiếng Việt không có. **Thuần Việt** ép về âm tiếng Việt và chèn `ơ` khi cần.

- **Sát âm** (*close*): cố giữ nhiều âm của ngôn ngữ gốc. Âm tiếng Việt không có được viết bằng ký hiệu IPA hoặc dấu phụ (`ʁ`, `ü`, `k'`).
- **Thuần Việt** (*native*): thay âm tiếng Việt không có bằng âm gần nhất, chèn nguyên âm `ơ` vào chỗ âm tiết thiếu nguyên âm, bỏ bớt những gì tiếng Việt không có.

## GEN-010 · Âm khớp và âm thích nghi {#gen-010}

**Tóm tắt:** **Khớp**: tiếng Việt có âm đó, hai chế độ viết giống nhau. **Thích nghi**: không có âm tương đương, hai chế độ có thể khác nhau.

Một âm có thể khớp ở vị trí này nhưng thích nghi ở vị trí khác: `n` đầu từ khớp, còn `l` cuối từ thì thích nghi, vì từ tiếng Việt chỉ kết thúc bằng `p t c ch m n ng nh`.

## GEN-004 · Hình dạng một âm tiết {#gen-004}

**Tóm tắt:** mỗi âm tiết có dạng (phụ âm đầu)(âm đệm)nguyên âm(âm cuối): một phụ âm đầu, một phụ âm cuối, không hơn.

Vietify cắt phiên âm thành các âm tiết có dạng này rồi mới viết. Mỗi phần (đầu, âm đệm + nguyên âm, cuối) là một **đơn vị** khi bạn rê chuột.

## GEN-006 · Chữa âm tiết không hợp luật {#gen-006}

**Tóm tắt:** nếu một âm tiết phạm luật tiếng Việt (vần kép + âm cuối, âm cuối lạ), Vietify tách hoặc bỏ phần thừa. Phần bị bỏ chỉ hiện ở dòng IPA.

Ví dụ: vần có bán nguyên âm cuối thì không đi cùng phụ âm cuối nên phụ âm tách thành âm tiết riêng; âm câm cuối như `r` trong *car* (Thuần Việt) không được viết.

## GEN-008 · Âm không nhận diện {#gen-008}

**Tóm tắt:** ký hiệu IPA Vietify chưa biết bị bỏ qua (kèm cảnh báo), không làm hỏng cả câu.

## VI-004 · Nguyên âm chêm `ơ` {#vi-004}

**Tóm tắt:** ở Thuần Việt, phụ âm không bám được vào nguyên âm thành một âm tiết riêng với `ơ` chèn vào. Sát âm để phụ âm trần.

Ví dụ: *stop* → Thuần Việt `xơ-top`, Sát âm `x-top`. Chữ `ơ` chèn này không có âm IPA tương ứng.

## VI-005 · Chữ ngoài quốc ngữ {#vi-005}

**Tóm tắt:** được dùng `z w f j` và các chữ ghép `sh zh ts` vì người Việt quen và chúng giữ âm khỏi lẫn. Sát âm còn dùng thêm ký hiệu IPA và dấu phụ.

## VI-003 · Thanh điệu {#vi-003}

**Tóm tắt:** ngôn ngữ không có thanh điệu thì không đánh dấu thanh. Chỉ tiếng Trung giữ thanh, bằng dấu thanh tiếng Việt.

Trọng âm không bao giờ thành thanh. Riêng tiếng Nga viết hoa âm tiết được nhấn.

## GEN-009 · Quy ước chung {#gen-009}

**Tóm tắt:** âm tiết nối bằng `-`, từ cách nhau bằng khoảng trắng; dấu câu và số giữ nguyên.

## VI-007 · Chữ cho z, r và j đầu âm tiết {#vi-007}

**Tóm tắt:** `z` viết `z`; mọi âm r (ɹ, ɾ, r) viết `r`; `j` đầu âm tiết viết `y`. Không có chữ nào khác đúng hơn cho các âm này.

`d` tiếng Việt đọc là [z] ở Hà Nội nhưng không ở mọi nơi, nên `z` giữ cho rõ. `r` tiếng Việt là [z] (Bắc) hoặc [ɹ]/[ʐ] (Nam); chưa có chữ cho r thật nên dùng `r`.

## VI-009 · dʒ ở cuối từ {#vi-009}

**Tóm tắt:** `gi` không đứng cuối âm tiết được nên dʒ cuối từ viết `ch` ở Thuần Việt (*judge* → `giâch`). Sát âm giữ IPA `dʒ`.

## VI-013 · Bật hơi: `th` cho [tʰ] {#vi-013}

**Tóm tắt:** tiếng Việt có đúng một âm bật hơi là `th` [tʰ], nên mọi t bật hơi viết `th`. Âm bật hơi khác (k, p, ch) được Sát âm đánh dấu bằng dấu nháy `'`.

## VI-019 · ts viết là `ts` {#vi-019}

**Tóm tắt:** âm [ts] viết `ts` ở mọi ngôn ngữ và cả hai chế độ. `ts` cuối từ thành `t` ở Thuần Việt (tiếng Việt không có `ts` cuối).
