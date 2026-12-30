# Rangkap

Aplikasi catatan hutang antar user. Hutang baru berlaku setelah pihak lain menyetujui, dan pelunasan harus menyertakan screenshot bukti pembayaran.

Dibuat dengan Next.js 16, React 19, dan SQLite bawaan Node.js. Tidak perlu memasang database.

## Menjalankan

Butuh Node.js 22.13 atau lebih baru.

```bash
npm install
npm run dev
```

Buka http://localhost:3000. Untuk mencoba alurnya sendirian, daftarkan dua akun: satu di browser biasa, satu di jendela incognito.

Untuk produksi:

```bash
npm run build
npm start
```

## Alur

1. User mencatat hutang, baik sebagai yang berutang maupun yang meminjamkan.
2. Pihak lain menyetujui atau menolak dengan alasan. Selama belum dijawab, pembuat bisa membatalkan.
3. Yang berutang mengirim pembayaran beserta screenshot. Boleh dicicil.
4. Yang meminjamkan mengonfirmasi atau menolak. Sisa hutang hanya berkurang setelah dikonfirmasi.
5. Kalau sisa sudah Rp0, hutang berstatus lunas.

Yang meminjamkan juga bisa menghapuskan seluruh sisa. Jumlahnya dicatat sebagai dihapuskan, bukan dibayar.

## Tujuan transfer

Di halaman Akun, user bisa menyimpan nomor rekening, e-wallet, atau gambar QRIS. Data ini hanya tampil ke orang yang masih punya hutang berjalan ke dia. Uang tidak pernah lewat Rangkap.

## Notifikasi

Lonceng di kanan atas berisi kabar soal persetujuan, pembayaran, dan penghapusan sisa. Untuk kabar saat aplikasi ditutup, user menekan "Aktifkan notifikasi" di panel lonceng, di setiap perangkatnya.

- Push hanya jalan lewat HTTPS, kecuali di `localhost`.
- Di iPhone dan iPad, Rangkap harus ditambahkan ke Layar Utama dulu.
- Server perlu akses keluar ke layanan push milik Google, Mozilla, Apple, dan Microsoft.
- Isi `PUSH_CONTACT` dengan emailmu, misalnya `mailto:nama@domain.com`. Layanan push memakainya untuk menghubungi pengelola.
- Kunci push dibuat otomatis di `data/vapid.json`. Jangan dihapus atau dibagikan.
- Keluar dari akun otomatis menghentikan push di perangkat itu.

## Data

Database, gambar bukti, dan gambar QRIS ada di folder `data/`, dibuat otomatis. Lokasinya bisa diganti dengan environment variable `DATA_DIR`. Untuk backup, matikan aplikasi lalu salin seluruh folder itu.

Aplikasi ini perlu server dengan disk permanen, misalnya VPS atau Windows Server. Vercel dan hosting serverless lain tidak cocok karena isi disk-nya hilang.

Pakai HTTPS lewat reverse proxy (Caddy, Nginx, atau IIS) saat dipasang di internet, dan teruskan header `X-Forwarded-Proto` supaya cookie login ditandai Secure.

## Lupa password

Akun tidak punya email, jadi reset dilakukan oleh admin server:

```bash
npm run reset-password -- username
```

Perintah ini menampilkan password sementara dan mengeluarkan user dari semua perangkat.

## Struktur

- `lib/db.ts`: koneksi dan skema database
- `lib/auth.ts`: password, sesi login, pembatas percobaan login
- `lib/actions.ts`: semua aksi beserta aturan siapa boleh melakukan apa
- `lib/methods.ts`: tujuan transfer dan siapa yang boleh melihatnya
- `lib/notify.ts`: lonceng dan push
- `lib/debts.ts`: query hutang dan pembayaran
- `components/forms.tsx`: semua form
- `components/bell.tsx`: lonceng dan tombol push
- `components/ui.tsx`: avatar dan ikon
- `app/globals.css`: warna dan gaya tampilan
- `app/`: halaman
