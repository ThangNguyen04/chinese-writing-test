# Mandanzi - Tra từ & luyện viết chữ Hán

Web app (Vite + Tailwind + HanziWriter, API trên Vercel Functions, MongoDB Atlas, Gemini AI):
1. **Luyện viết trên iPad (Apple Pencil / ngón tay / chuột)**: xem thứ tự nét, chấm điểm từng nét, viết tự do vào ô chữ Điền. Nét theo lực bút, chống tì tay, hoàn tác được.
2. **Tra từ bằng tiếng Việt, pinyin hoặc chữ Hán**: gợi ý ngay khi gõ từ từ điển trong MongoDB; chỉ gọi Gemini khi từ điển không có hoặc người dùng bấm "Dịch bằng AI".
3. **Xuất phiếu tập viết PDF**: pinyin, chữ mẫu, từng nét (nét mới màu đỏ) và lưới ô chữ Điền để in hoặc mở trong GoodNotes/Notability.
4. **Tài khoản người dùng**: đăng ký bằng tên đăng nhập + mật khẩu để lưu lịch sử tra từ, chữ đã thuộc và sổ từ vựng trên mọi thiết bị. Không đăng nhập thì chỉ lưu trên trình duyệt (không có lịch sử tra từ).
5. **Thêm vào màn hình chính iPad** để chạy toàn màn hình.

## Cấu trúc thư mục
```text
hanzi-writing-app/
├── index.html              # Khung giao diện + bộ icon
├── src/
│   ├── app.js              # Điểm khởi động: sổ từ vựng, chọn chữ, nối các phần với nhau
│   ├── ink.js              # Viết tự do: nhận nét, làm mượt, hoàn tác (nét lưu dạng vector)
│   ├── strokeWriter.js     # Ô viết lớn: nét mẫu và chấm điểm (HanziWriter)
│   ├── palm.js             # Chống tì tay, dùng chung cho hai phần viết
│   ├── charData.js         # Tải và cache dữ liệu nét chữ
│   ├── search.js           # Ô tra từ, gợi ý khi gõ
│   ├── history.js          # Bảng lịch sử tra từ
│   ├── account.js          # Đăng ký / đăng nhập, đồng bộ tiến độ
│   ├── christmas.js/.css   # Giao diện Giáng sinh, tự bật trong tháng 12: intro dạy viết 8 từ, con trỏ rắc tuyết
│   ├── speech.js           # Đọc tiếng Trung bằng giọng của thiết bị
│   ├── pdfExport.js        # Phiếu tập viết PDF khổ A4
│   ├── dom.js              # Hàm nhỏ cho giao diện: $, esc, icon, toast
│   ├── desserts.svg        # Họa tiết nền kem soft serve và bingsu
│   ├── snowflake*.png      # Con trỏ bông tuyết (bản 2x cho màn hình Retina)
│   └── style.css           # Tailwind + thành phần dùng chung (.btn, .card...) + ô chữ Điền + PDF
├── api/                    # Vercel Functions: search, translate, auth, progress, history (file _*.js là code dùng chung)
├── scripts/
│   ├── overrides.json      # Từ phải đứng đầu kết quả cho một nghĩa tiếng Việt
│   ├── reset-password.mjs  # Đặt lại mật khẩu cho người dùng quên mật khẩu
│   └── seed-dictionary.mjs # Nạp từ điển, tạo index cho dữ liệu người dùng (npm run seed)
├── public/                 # Icon, manifest
├── .env.example            # Biến môi trường mẫu
└── vercel.json             # Region Singapore (cạnh MongoDB), cache và header bảo mật
```

## Cách chạy trên máy (Local)
```bash
npm install
cp -n .env.example .env.local   # rồi điền giá trị thật (-n: không ghi đè file đang có)
npm run seed                    # lần đầu, hoặc khi đổi api/_text.js / overrides.json
npm run dev
```

## Người dùng quên mật khẩu
App không thu thập email nên không có chức năng tự đặt lại. Người quản trị chạy lệnh dưới đây rồi gửi mật khẩu mới cho họ:
```bash
npm run reset-password -- <tên đăng nhập>
```

## Cache kết quả tra từ
`/api/search` được CDN của Vercel giữ 1 giờ. Sau khi chạy `npm run seed`, deploy lại để người dùng thấy dữ liệu mới ngay.

## Nguồn dữ liệu từ điển
| Nguồn | Dùng cho | Giấy phép |
|---|---|---|
| [CVDICT](https://github.com/ph0ngp/CVDICT) (Phong Phan, dựa trên CC-CEDICT) | Nghĩa tiếng Việt, pinyin, giản/phồn thể | CC BY-SA 4.0 |
| [complete-hsk-vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary) | Cấp độ HSK để xếp hạng | MIT |
| [Make Me a Hanzi](https://github.com/skishore/makemeahanzi), qua hanzi-writer-data | Dữ liệu nét chữ | Arphic Public License |
| [Lucide](https://lucide.dev) | Icon | ISC |
| [jieba](https://github.com/fxsjy/jieba) | Tần suất từ để xếp hạng | MIT |

Dữ liệu từ điển đã xử lý vẫn theo giấy phép CC BY-SA 4.0: giữ dòng ghi nguồn ở chân trang và chia sẻ lại cùng giấy phép nếu phát hành bộ dữ liệu.

## Cách đẩy lên GitHub và Deploy lên Vercel
```bash
git init
git add .
git commit -m "Initial commit: Hanzi Writing App"
git branch -M main
git remote add origin https://github.com/<username>/<repo-name>.git
git push -u origin main
```
Sau đó vào [Vercel](https://vercel.com), chọn **Add New Project** -> Import repo này -> Bấm **Deploy**.
