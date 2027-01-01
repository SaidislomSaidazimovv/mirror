# Qilinadigan ishlar

## 📌 Kutilmoqda: namuna o'z ovozida (ovoz nusxalash)

**Holati: hali mavjud emas.** Sayt buni ochiq yozadi va foydalanuvchidan ovoz so'ramaydi. Kod o'chirilmagan, faqat yopib qo'yilgan.

**Qaror:** o'z modelimizni qilmaymiz, ElevenLabs ulanishini kutamiz.

Yoqish uchun:

1. ElevenLabs'da ovoz nusxalashga ruxsat beradigan tarif (Starter yoki undan yuqori) olinadi.
2. Vercel'da `ELEVENLABS_API_KEY` to'g'riligi tekshiriladi va `VOICE_CLONING=on` qo'shiladi.
3. Sayt qayta chiqariladi (Redeploy).
4. Haqiqiy ovoz bilan sinaladi: yozish, eshitish, sahifa yopilganda nusxa o'chishi.

Bunga bog'liq emas, hozir ham ishlaydi: tuzatilgan tonni o'z yozuvida eshitish.

## Navbatdagi ishlar

- [x] Profil: natijalar bir joyda; faqat hisobga kirgandan keyin ko'rinadi
- [x] Sozlamalar: tillar, yozuvlarni saqlash roziligi, hammasini o'chirish
- [x] Supabase'ni ulash (`mirror` loyihasi, Frankfurt; jadval `supabase/migrations` da)
- [x] Kirish kodi, natijalarni qurilmalar orasida birlashtirish, chiqish, hisobni o'chirish
- [x] Mirror ovozni ham eshitadi: ovozsiz qimirlagan og'iz "mos keldi" bo'lmaydi; ovoz faqat qurilmada tekshiriladi, saqlanmaydi, yuborilmaydi
- [ ] Mirror ovoz tekshiruvini o'qituvchi darajasiga yetkazish (o'lchovlar `tools/train-tones/README.md` da). Endi o'qitish emas, ko'proq o'quvchi yozuvi kerak, ayniqsa o'zbek va rus tillilar
- [x] Google orqali kirish Supabase'da yoqildi; maxfiylik sahifasi `/privacy`
- [x] Google Cloud'da "Publish app" bosildi: istalgan Google hisobi bilan kirish mumkin
- [ ] Google'da nom va logotip tekshiruvi: o'tmaguncha kirish oynasida Supabase manzili ko'rinishi mumkin (kirishga xalaqit bermaydi)
- [x] Mirror faqat kirgandan keyin ochiladi
- [x] Kirishdan oldingi sahifa (landing), oq fonda, 3D filmlar bilan: bosh gapiradi va ovozi chiziqqa aylanadi, xato ton topilib tuzatiladi, to'rt tonni eshitish, og'iz ichi, o'lchangan raqamlar, Google tugmasi. Filmlar `tools/landing-film` da haqiqiy o'lchovdan chiqariladi
- [x] Landingda kirmasdan bitta so'zni (大) aytib ko'rish: chizig'i namuna ustiga chiziladi, toni baholanadi; ovoz qurilmadan chiqmaydi, mikrofon bitta so'zdan keyin yopiladi
- [x] Landingdagi bosh tabiiylashtirildi: og'iz har bir bo'g'inni shakllantiradi, bo'yin va yelka odamnikidek
- [x] Ko'rinish: yorug', tungi yoki qurilmadagidek, sozlamalarda tanlanadi; kirishdan oldingi sahifa doim oq
- [x] Profil qayta tartiblandi: to'rt ton chizmada, sozlamalar bir xil qatorlarda, izoh matnlari qisqa
- [x] Profil: Google'dagi ism va rasm, ikonlar; hamma ekran 12 xil telefon va planshet o'lchamida, uch tilda sinaladi (dvigatel Chromium)
- [ ] Haqiqiy iPhone va iPad'da (Safari) qo'lda ko'rib chiqish
- [ ] Obuna (quyida): narx va bepul qism egasi tomonidan tanlanadi
- [ ] Play Market: sayt o'rnatiladigan ilovaga aylantiriladi (quyida)
- [ ] Pochta havolasi orqali kirishni yoqish (quyida)
- [ ] Tuzatilgan ovozning tabiiyligini tinglovchilar bilan tekshirish
- [ ] Aniqlikni xitoy tili o'qituvchilari bilan tekshirib, ochiq e'lon qilish

## Yangi imkoniyatlar (hali boshlanmagan, tartibini egasi tanlaydi)

- [ ] Kunlik mashq: bugun qaytadigan qiyin bo'g'inlardan tayyor qisqa mashg'ulot
- [ ] Ton juftliklari: 20 ta juftlikdan qaysi birida ko'p adashilishi va shunga mos mashq
- [ ] Eshitib farqlash: o'xshash ikki tonni quloq bilan ajratish
- [ ] O'sish tarixi: har bir ton haftama-hafta
- [ ] Boshlang'ich tekshiruv: 2 daqiqada kuchli va zaif tonlar
- [ ] Telefonga ilova qilib o'rnatish va xohlaganga eslatma
- [ ] Boshqa ona tillari uchun interfeys va maslahatlar
- [ ] O'qituvchi uchun sahifa: o'quvchilarining natijalari, ularning roziligi bilan

Qo'shilmaydi: ball, yulduzcha, liga, xarita, to'liq kurs.

## Obuna va Play Market (2026-yil dekabrda o'rganildi, hali boshlanmagan)

Taklif: uchta tarif, Bepul, Pro (oyiga 39 000 so'm) va Max (79 000 so'm), har pullik tarif 1, 3, 6 va 12 oylik, avval 7 kun bepul sinov. Kunlik chegaralar: Bepul 3 gap, Pro 30, Max 100. Max AI ustoz bilan suhbat va haftalik reja tayyor bo'lgandan keyin sotiladi. Narxlar taxmin, sotib olishga tayyorlik hali o'lchanmagan.

- Taqqoslash uchun: HelloChinese Premium 11.99 $/oy yoki 69.99 $/yil (AQSh), ChatGPT Go O'zbekistonda 4–5 $/oy, Yandex Plus 15 999–29 999 so'm/oy, Toshkentda xitoy tili guruhi 450 000 so'mdan.
- Payme kassasi yuridik shaxs yoki YTT bilan shartnoma talab qiladi; oylik yechib olish uchun Subscribe API alohida yoqtiriladi.
- Pullik bo'lishidan oldin ElevenLabs'ning pullik tarifi kerak: bepul tarif tijoratga ruxsat bermaydi.
- Obuna serverda tekshirilishi shart: hozir kirish faqat brauzerda tekshiriladi, `/api` hisobni so'ramaydi.
- Play Market: shaxsiy hisobda avval 12 kishi 14 kun uzluksiz sinaydi; ilova ichidagi raqamli obuna Google to'lovi orqali o'tadi; hisobni o'chirish uchun veb-sahifa ham kerak.

## Kirishni yoqish

Kod tayyor. Google yoki pochta yoqilmaguncha kirish sahifasi "Kirish hali ochilmagan" deb turadi. Kalitlar faqat Supabase sahifasiga yoziladi.

**1. Manzil.** Supabase → `mirror` → Authentication → URL Configuration:

- Site URL: `https://mirroraii.vercel.app`
- Redirect URLs: `https://mirroraii.vercel.app/**`

**2. Google.**

1. [Google Cloud Console](https://console.cloud.google.com/auth/clients) da "Web application" turidagi OAuth client ochiladi.
2. Authorized redirect URI: `https://glfngasafkjiumghjvch.supabase.co/auth/v1/callback`
3. Client ID va Client Secret Supabase → Authentication → Sign In / Providers → Google ga yoziladi va yoqiladi.

4. Branding: Home page `https://mirroraii.vercel.app`, Privacy policy `https://mirroraii.vercel.app/privacy`, Authorized domains `mirroraii.vercel.app`. Logotip qo'yilmaydi: u Google tekshiruvini talab qiladi.
5. Audience → "Publish app".

Tugma saytda o'zi chiqadi, qayta chiqarish shart emas.

**3. Pochta havolasi (keyinroq bo'lsa ham mayli).** Supabase'ning o'z pochtasi faqat jamoa a'zolariga xat yuboradi. Hammaga yuborish uchun Authentication → SMTP ga pochta xizmati ulanadi, so'ng Vercel'da `VITE_MAIL_LOGIN=on` qo'yilib, sayt qayta chiqariladi.

Bepul tarifda Supabase loyihasi uzoq ishlatilmasa to'xtab qoladi. Unda sayt ishlayveradi, faqat hisob bo'limi "Server javob bermadi" deydi.
