/**
 * Delivery destinations and their areas. Each area is written "English|عربي".
 * Keep the keys in sync with DELIVERY_DESTINATIONS in lib/egypt.ts (a test enforces it).
 */
const RAW: Record<string, { ar: string; areas: string }> = {
  Cairo: {
    ar: "القاهرة",
    areas:
      "Nasr City|مدينة نصر,Heliopolis|مصر الجديدة,New Cairo|القاهرة الجديدة,Fifth Settlement|التجمع الخامس,Rehab City|مدينة الرحاب,Madinaty|مدينتي,El Shorouk|الشروق,Badr City|مدينة بدر,New Administrative Capital|العاصمة الإدارية,Maadi|المعادي,Mokattam|المقطم,Zamalek|الزمالك,Downtown|وسط البلد,Garden City|جاردن سيتي,Abbasiya|العباسية,Shubra|شبرا,Rod El Farag|روض الفرج,Ain Shams|عين شمس,El Matareya|المطرية,El Marg|المرج,El Salam|السلام,Hadayek El Qobba|حدائق القبة,Zeitoun|الزيتون,Sayeda Zeinab|السيدة زينب,Manial|المنيل,Old Cairo|مصر القديمة,Dar El Salam|دار السلام,Basateen|البساتين,Helwan|حلوان,15th of May City|مدينة 15 مايو,Tura|طرة,El Khalifa|الخليفة,El Waily|الوايلي,Boulaq|بولاق,Abdeen|عابدين,Azbakeya|الأزبكية,El Sharabiya|الشرابية,Katameya|القطامية,Mansheyet Nasser|منشية ناصر,Other|منطقة أخرى",
  },
  Giza: {
    ar: "الجيزة",
    areas:
      "Dokki|الدقي,Mohandessin|المهندسين,Agouza|العجوزة,Haram|الهرم,Faisal|فيصل,Imbaba|إمبابة,Boulaq El Dakrour|بولاق الدكرور,Omraniya|العمرانية,Giza Square|ميدان الجيزة,Bein El Sarayat|بين السرايات,6th of October City|مدينة 6 أكتوبر,Sheikh Zayed|الشيخ زايد,Hadayek October|حدائق أكتوبر,Hadayek El Ahram|حدائق الأهرام,Warraq|الوراق,Kerdasa|كرداسة,Ausim|أوسيم,Badrashin|البدرشين,El Saff|الصف,Atfih|أطفيح,El Ayat|العياط,El Hawamdeya|الحوامدية,Manshiyet El Qanater|منشأة القناطر,Abu El Nomros|أبو النمرس,El Wahat El Bahariya|الواحات البحرية,Other|منطقة أخرى",
  },
  Alexandria: {
    ar: "الإسكندرية",
    areas:
      "Montaza|المنتزه,Sidi Gaber|سيدي جابر,Smouha|سموحة,San Stefano|سان ستيفانو,Roushdy|رشدي,Glim|جليم,Stanley|ستانلي,Sporting|سبورتنج,Cleopatra|كليوباترا,Laurent|لوران,Sidi Bishr|سيدي بشر,Mandara|المندرة,Asafra|العصافرة,Maamoura|المعمورة,Agami|العجمي,Bitash|البيطاش,Hannoville|هانوفيل,Borg El Arab|برج العرب,New Borg El Arab|برج العرب الجديدة,Amreya|العامرية,Mansheya|المنشية,Attarin|العطارين,Karmouz|كرموز,Moharram Bek|محرم بك,Bab Sharqi|باب شرق,Gomrok|الجمرك,Wardian|الورديان,Dekheila|الدخيلة,Mex|المكس,Abu Qir|أبو قير,Ibrahimia|الإبراهيمية,Bolkly|بولكلي,Camp Cesar|كامب شيزار,Miami|ميامي,Victoria|فيكتوريا,Zizinia|زيزينيا,Fleming|فلمنج,Kafr Abdo|كفر عبده,Other|منطقة أخرى",
  },
  Beheira: {
    ar: "البحيرة",
    areas:
      "Damanhour|دمنهور,Kafr El Dawwar|كفر الدوار,Rashid|رشيد,Edku|إدكو,Abu Hummus|أبو حمص,Abu El Matamir|أبو المطامير,Hosh Issa|حوش عيسى,Delengat|الدلنجات,El Mahmoudiyah|المحمودية,Itay El Barud|إيتاي البارود,Shubrakhit|شبراخيت,Kom Hamada|كوم حمادة,El Rahmaniya|الرحمانية,Badr|بدر,Wadi El Natrun|وادي النطرون,El Nubaria|النوبارية,Other|منطقة أخرى",
  },
  Qalyubia: {
    ar: "القليوبية",
    areas:
      "Banha|بنها,Shubra El Kheima|شبرا الخيمة,Qalyub|قليوب,El Khanka|الخانكة,El Khosous|الخصوص,Kafr Shukr|كفر شكر,Toukh|طوخ,Qaha|قها,Shibin El Qanater|شبين القناطر,El Obour|العبور,Other|منطقة أخرى",
  },
  Sharqia: {
    ar: "الشرقية",
    areas:
      "Zagazig|الزقازيق,10th of Ramadan City|العاشر من رمضان,Belbeis|بلبيس,Minya El Qamh|منيا القمح,Abu Hammad|أبو حماد,Abu Kebir|أبو كبير,Faqous|فاقوس,Hihya|ههيا,Diyarb Negm|ديرب نجم,Kafr Saqr|كفر صقر,Mashtoul El Souq|مشتول السوق,El Husseiniya|الحسينية,El Ibrahimiya|الإبراهيمية,Awlad Saqr|أولاد صقر,El Qanayat|القنايات,El Salheya El Gedida|الصالحية الجديدة,Other|منطقة أخرى",
  },
  Dakahlia: {
    ar: "الدقهلية",
    areas:
      "Mansoura|المنصورة,Talkha|طلخا,Mit Ghamr|ميت غمر,Dekernes|دكرنس,Aga|أجا,Sherbin|شربين,El Manzala|المنزلة,Belqas|بلقاس,Mit Salsil|ميت سلسيل,Gamasa|جمصة,Sinbellawein|السنبلاوين,El Matareya|المطرية,Bani Ubeid|بني عبيد,Nabaroh|نبروه,Timay El Imdid|تمي الأمديد,El Gamalia|الجمالية,Minyet El Nasr|منية النصر,Other|منطقة أخرى",
  },
  Gharbia: {
    ar: "الغربية",
    areas:
      "Tanta|طنطا,El Mahalla El Kubra|المحلة الكبرى,Kafr El Zayat|كفر الزيات,Zefta|زفتى,Samannoud|سمنود,Basyoun|بسيون,Qutour|قطور,El Santa|السنطة,Other|منطقة أخرى",
  },
  Monufia: {
    ar: "المنوفية",
    areas:
      "Shibin El Kom|شبين الكوم,Menouf|منوف,Sadat City|مدينة السادات,Ashmoun|أشمون,Quesna|قويسنا,Tala|تلا,Berket El Sab|بركة السبع,Bagour|الباجور,El Shohada|الشهداء,Sers El Layyan|سرس الليان,Other|منطقة أخرى",
  },
  "Kafr El Sheikh": {
    ar: "كفر الشيخ",
    areas:
      "Kafr El Sheikh|كفر الشيخ,Desouk|دسوق,Fuwwah|فوه,Metoubes|مطوبس,Baltim|بلطيم,Sidi Salem|سيدي سالم,Qallin|قلين,El Hamool|الحامول,Biyala|بيلا,Riyad|الرياض,Burullus|البرلس,Other|منطقة أخرى",
  },
  Damietta: {
    ar: "دمياط",
    areas:
      "Damietta|دمياط,New Damietta|دمياط الجديدة,Ras El Bar|رأس البر,Faraskur|فارسكور,Kafr Saad|كفر سعد,Kafr El Battikh|كفر البطيخ,El Zarqa|الزرقا,Ezbet El Borg|عزبة البرج,Other|منطقة أخرى",
  },
  "Port Said": {
    ar: "بورسعيد",
    areas:
      "Port Said City|بورسعيد,Port Fouad|بورفؤاد,El Arab|حي العرب,El Manakh|حي المناخ,El Dawahy|حي الضواحي,El Zohour|حي الزهور,El Sharq|حي الشرق,El Ganoub|حي الجنوب,Other|منطقة أخرى",
  },
  Ismailia: {
    ar: "الإسماعيلية",
    areas:
      "Ismailia City|الإسماعيلية,Fayed|فايد,Qantara East|القنطرة شرق,Qantara West|القنطرة غرب,Tell El Kebir|التل الكبير,Abu Suwir|أبو صوير,El Qassasin|القصاصين,Other|منطقة أخرى",
  },
  Suez: {
    ar: "السويس",
    areas:
      "Suez City|السويس,El Arbaeen|الأربعين,Attaka|عتاقة,Faisal|فيصل,El Ganayen|الجناين,Ain Sokhna|العين السخنة,Other|منطقة أخرى",
  },
  Faiyum: {
    ar: "الفيوم",
    areas:
      "Faiyum City|الفيوم,Sinnuris|سنورس,Ibsheway|إبشواي,Tamiya|طامية,Itsa|إطسا,Yousef El Siddiq|يوسف الصديق,Tunis|تونس,Other|منطقة أخرى",
  },
  "Beni Suef": {
    ar: "بني سويف",
    areas:
      "Beni Suef City|بني سويف,New Beni Suef|بني سويف الجديدة,Nasser|ناصر,Ihnasya|إهناسيا,Biba|ببا,El Fashn|الفشن,Samasta|سمسطا,El Wasta|الواسطى,Other|منطقة أخرى",
  },
  Minya: {
    ar: "المنيا",
    areas:
      "Minya City|المنيا,New Minya|المنيا الجديدة,Mallawi|ملوي,Samalut|سمالوط,Abu Qirqas|أبو قرقاص,Beni Mazar|بني مزار,Maghagha|مغاغة,Matai|مطاي,Deir Mawas|دير مواس,Adwa|العدوة,Other|منطقة أخرى",
  },
  Asyut: {
    ar: "أسيوط",
    areas:
      "Asyut City|أسيوط,New Asyut|أسيوط الجديدة,Dairut|ديروط,Manfalut|منفلوط,Abnub|أبنوب,Abu Tig|أبو تيج,El Qusiya|القوصية,El Badari|البداري,Sahel Selim|ساحل سليم,El Ghanayem|الغنايم,Sidfa|صدفا,El Fath|الفتح,Other|منطقة أخرى",
  },
  Sohag: {
    ar: "سوهاج",
    areas:
      "Sohag City|سوهاج,New Sohag|سوهاج الجديدة,Akhmim|أخميم,Girga|جرجا,Tahta|طهطا,Tima|طما,El Maragha|المراغة,Balyana|البلينا,El Minshah|المنشأة,Dar El Salam|دار السلام,Juhayna|جهينة,Sakulta|ساقلتة,El Usayrat|العسيرات,Other|منطقة أخرى",
  },
  Qena: {
    ar: "قنا",
    areas:
      "Qena City|قنا,Nag Hammadi|نجع حمادي,Dishna|دشنا,Qus|قوص,Naqada|نقادة,Farshut|فرشوط,Abu Tesht|أبو تشت,El Waqf|الوقف,Qift|قفط,Other|منطقة أخرى",
  },
  Luxor: {
    ar: "الأقصر",
    areas:
      "Luxor City|الأقصر,Esna|إسنا,Armant|أرمنت,Tod|الطود,El Bayadeya|البياضية,El Qurna|القرنة,New Tiba|طيبة الجديدة,El Zeiniya|الزينية,Other|منطقة أخرى",
  },
  Aswan: {
    ar: "أسوان",
    areas:
      "Aswan City|أسوان,New Aswan|أسوان الجديدة,Kom Ombo|كوم أمبو,Edfu|إدفو,Daraw|دراو,Nasr El Nuba|نصر النوبة,Abu Simbel|أبو سمبل,Kalabsha|كلابشة,Other|منطقة أخرى",
  },
  "Red Sea": {
    ar: "البحر الأحمر",
    areas:
      "Hurghada|الغردقة,El Gouna|الجونة,Safaga|سفاجا,El Quseir|القصير,Marsa Alam|مرسى علم,Ras Gharib|رأس غارب,Shalateen|الشلاتين,Halayeb|حلايب,Other|منطقة أخرى",
  },
  Matrouh: {
    ar: "مطروح",
    areas:
      "Marsa Matrouh|مرسى مطروح,Siwa|سيوة,Sidi Barrani|سيدي براني,El Salloum|السلوم,El Negaila|النجيلة,Alam El Roum|علم الروم,Other|منطقة أخرى",
  },
  "North Coast": {
    ar: "الساحل الشمالي",
    areas:
      "Sidi Abdel Rahman|سيدي عبد الرحمن,El Alamein|العلمين,New Alamein|العلمين الجديدة,Marina El Alamein|مارينا العلمين,Marassi|مراسي,Hacienda Bay|هاسيندا باي,Hacienda White|هاسيندا وايت,Sidi Heneish|سيدي حنيش,Ras El Hekma|رأس الحكمة,Fouka Bay|فوكا باي,Telal|تلال,Almaza Bay|ألماظة باي,Ghazala Bay|غزالة باي,Diplomat|دبلوماسي,Gaia|جايا,Mountain View|ماونتن فيو,Sidi Krir|سيدي كرير,El Hammam|الحمام,El Dabaa|الضبعة,Kilo 21|كيلو 21,Hawaria|الهواريه,Other|منطقة أخرى",
  },
  "North Sinai": {
    ar: "شمال سيناء",
    areas:
      "El Arish|العريش,Sheikh Zuweid|الشيخ زويد,Rafah|رفح,Bir El Abd|بئر العبد,Hasana|الحسنة,Nakhl|نخل,Other|منطقة أخرى",
  },
  "South Sinai": {
    ar: "جنوب سيناء",
    areas:
      "Sharm El Sheikh|شرم الشيخ,Dahab|دهب,Nuweiba|نويبع,Taba|طابا,Saint Catherine|سانت كاترين,El Tor|الطور,Ras Sedr|رأس سدر,Abu Zenima|أبو زنيمة,Abu Rudeis|أبو رديس,Other|منطقة أخرى",
  },
  "New Valley": {
    ar: "الوادي الجديد",
    areas:
      "Kharga|الخارجة,Dakhla (Mut)|الداخلة (موط),Farafra|الفرافرة,Baris|باريس,Balat|بلاط,Other|منطقة أخرى",
  },
};

export interface Area {
  en: string;
  ar: string;
}

/** Arabic name of a destination ("Cairo" → "القاهرة"). */
export const DESTINATION_AR: Record<string, string> = Object.fromEntries(Object.entries(RAW).map(([k, v]) => [k, v.ar]));

/** Areas of a destination, as shown in the checkout's area picker (last entry is always "Other"). */
export const DESTINATION_AREAS: Record<string, readonly Area[]> = Object.fromEntries(
  Object.entries(RAW).map(([k, v]) => [
    k,
    v.areas.split(",").map((a) => {
      const [en, ar] = a.split("|");
      return { en, ar };
    }),
  ]),
);
