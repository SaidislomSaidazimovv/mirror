/**
 * The built-in sentences. Short enough for one breath, everyday words first.
 * Pinyin is not written here: it is derived from the characters in one place
 * (lib/pronunciation.ts) so that text and scoring never disagree. Words with
 * 儿 are left out: 点儿 is one syllable written with two characters.
 */
export const TOPICS = ["hello", "food", "city", "shop", "work", "people"] as const;
export type Topic = (typeof TOPICS)[number];
export type Level = 1 | 2 | 3;

/** topic, level, characters, Uzbek, Russian, English */
type Row = [Topic, Level, string, string, string, string];

export const SENTENCES: Row[] = [
  ["hello", 1, "你好，我叫李明", "Salom, mening ismim Li Ming.", "Привет, меня зовут Ли Мин.", "Hello, my name is Li Ming."],
  ["hello", 1, "早上好，你好吗", "Xayrli tong, qalaysiz?", "Доброе утро, как дела?", "Good morning, how are you?"],
  ["hello", 1, "谢谢你的帮助", "Yordamingiz uchun rahmat.", "Спасибо за помощь.", "Thank you for your help."],
  ["hello", 1, "很高兴认识你", "Tanishganimdan xursandman.", "Рад познакомиться.", "Nice to meet you."],
  ["hello", 2, "我是乌兹别克人", "Men o'zbekman.", "Я узбек.", "I am Uzbek."],
  ["hello", 2, "你从哪里来", "Qayerdan kelgansiz?", "Откуда вы?", "Where are you from?"],
  ["hello", 2, "请你再说一遍", "Iltimos, yana bir marta ayting.", "Повторите, пожалуйста.", "Please say that again."],
  ["hello", 3, "请说慢一点，我听不懂", "Sekinroq gapiring, tushunmayapman.", "Говорите медленнее, я не понимаю.", "Please speak slower, I don't understand."],

  ["food", 1, "我想喝水", "Men suv ichmoqchiman.", "Я хочу пить воду.", "I want to drink water."],
  ["food", 1, "你喝茶吗", "Choy ichasizmi?", "Вы пьёте чай?", "Do you drink tea?"],
  ["food", 1, "我要一杯咖啡", "Menga bir piyola qahva kerak.", "Мне чашку кофе.", "I want a cup of coffee."],
  ["food", 2, "这个菜很好吃", "Bu taom juda mazali.", "Это блюдо очень вкусное.", "This dish is delicious."],
  ["food", 2, "我不吃猪肉", "Men cho'chqa go'shti yemayman.", "Я не ем свинину.", "I don't eat pork."],
  ["food", 2, "服务员，请给我菜单", "Ofitsiant, menyuni bering.", "Официант, дайте меню, пожалуйста.", "Waiter, the menu please."],
  ["food", 3, "请不要放辣椒", "Iltimos, achchiq qalampir solmang.", "Не кладите, пожалуйста, острый перец.", "Please don't add chilli."],
  ["food", 3, "塔什干的抓饭最有名", "Toshkent oshi eng mashhur.", "Ташкентский плов самый известный.", "Tashkent's plov is the most famous."],

  ["city", 1, "地铁站在哪里", "Metro bekati qayerda?", "Где станция метро?", "Where is the metro station?"],
  ["city", 1, "我去火车站", "Men vokzalga boraman.", "Я еду на вокзал.", "I'm going to the train station."],
  ["city", 1, "这里很漂亮", "Bu yer juda chiroyli.", "Здесь очень красиво.", "It is beautiful here."],
  ["city", 2, "请带我去这个地方", "Meni shu joyga olib boring.", "Отвезите меня в это место.", "Please take me to this place."],
  ["city", 2, "明天会下雨", "Ertaga yomg'ir yog'adi.", "Завтра будет дождь.", "It will rain tomorrow."],
  ["city", 2, "从这里到机场很远", "Bu yerdan aeroport uzoq.", "Отсюда до аэропорта далеко.", "It is far from here to the airport."],
  ["city", 3, "我的飞机晚点了两个小时", "Samolyotim ikki soat kechikdi.", "Мой самолёт задержался на два часа.", "My flight is two hours late."],
  ["city", 3, "前面路口往右拐", "Oldindagi chorrahadan o'ngga buriling.", "На перекрёстке впереди поверните направо.", "Turn right at the crossing ahead."],

  ["shop", 1, "这个多少钱", "Bu qancha turadi?", "Сколько это стоит?", "How much is this?"],
  ["shop", 1, "太贵了", "Juda qimmat.", "Слишком дорого.", "Too expensive."],
  ["shop", 1, "我要买两个", "Ikkita olaman.", "Я возьму две штуки.", "I'll take two."],
  ["shop", 2, "这是一个绿色的雨伞", "Bu yashil soyabon.", "Это зелёный зонт.", "This is a green umbrella."],
  ["shop", 2, "可以便宜一点吗", "Biroz arzonroq bo'ladimi?", "Можно немного дешевле?", "Could it be a little cheaper?"],
  ["shop", 2, "有没有大一点的", "Kattarog'i bormi?", "Есть побольше?", "Do you have a bigger one?"],
  ["shop", 3, "我可以用手机付钱吗", "Telefon orqali to'lasam bo'ladimi?", "Можно заплатить телефоном?", "Can I pay with my phone?"],
  ["shop", 3, "这件衣服可以换吗", "Bu kiyimni almashtirsa bo'ladimi?", "Можно обменять эту вещь?", "Can I exchange this piece of clothing?"],

  ["work", 1, "我在公司工作", "Men kompaniyada ishlayman.", "Я работаю в компании.", "I work at a company."],
  ["work", 1, "今天我很忙", "Bugun men juda bandman.", "Сегодня я очень занят.", "I am very busy today."],
  ["work", 1, "我喜欢学中文", "Men xitoy tilini o'rganishni yaxshi ko'raman.", "Мне нравится учить китайский.", "I like learning Chinese."],
  ["work", 2, "我们明天开会", "Ertaga majlisimiz bor.", "Завтра у нас совещание.", "We have a meeting tomorrow."],
  ["work", 2, "请发给我价格表", "Menga narxlar ro'yxatini yuboring.", "Пришлите мне прайс-лист.", "Please send me the price list."],
  ["work", 2, "货什么时候到", "Yuk qachon keladi?", "Когда придёт груз?", "When will the goods arrive?"],
  ["work", 3, "合同里有一个问题", "Shartnomada bitta muammo bor.", "В договоре есть одна проблема.", "There is a problem in the contract."],
  ["work", 3, "希望我们合作愉快", "Hamkorligimiz yaxshi bo'ladi degan umiddaman.", "Надеюсь на приятное сотрудничество.", "I hope we work well together."],

  ["people", 1, "我爱我的家", "Men oilamni yaxshi ko'raman.", "Я люблю свою семью.", "I love my family."],
  ["people", 1, "他是我朋友", "U mening do'stim.", "Он мой друг.", "He is my friend."],
  ["people", 1, "妈妈在家", "Onam uyda.", "Мама дома.", "Mum is at home."],
  ["people", 2, "你有几个孩子", "Nechta farzandingiz bor?", "Сколько у вас детей?", "How many children do you have?"],
  ["people", 2, "我姐姐是老师", "Opam o'qituvchi.", "Моя старшая сестра учительница.", "My older sister is a teacher."],
  ["people", 2, "祝你生日快乐", "Tug'ilgan kuningiz bilan.", "С днём рождения.", "Happy birthday to you."],
  ["people", 3, "我弟弟比我高一点", "Ukam mendan biroz balandroq.", "Мой младший брат немного выше меня.", "My younger brother is a little taller than me."],
  ["people", 3, "周末我常常去看爷爷", "Dam olish kunlari ko'pincha bobomni ko'rgani boraman.", "По выходным я часто навещаю дедушку.", "I often visit my grandfather at weekends."],
];
