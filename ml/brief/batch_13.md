# Chat lines for race-lobby kids: batch 13

You are helping build a small, offline chat model for a fan-made multiplayer remake of
**Gravity Defied**, the 2004 Java phone game about a motorbike rider on a 2D track: you lean
forward or back, hold gas or brake, try not to land on your head, and race for time. In
multiplayer, up to 8 people ride the same map at once as ghosts for a few minutes, then see the
results and the next map starts. Computer-controlled riders fill the lobby, and they chat.

We want those riders to chat **like the kids who played this game on their phones around
2006–2010**: the regulars of Russian and English phone-game forums (4pda, Esato, gdclub,
Sony Ericsson club, VK). Not chatty, not polite assistants: short, reactive, competitive,
funny, sometimes rude to each other in a friendly way, with the spelling and attitudes of the
era. Each kid has a distinct personality (cards below) and must sound different from the others.

**Your job:** for every situation below, write the chat messages the listed people would
type, in order, as JSON lines (format at the end).

## Rules

1. **Language.** `lobby: ru` → write in Russian (the way Russian kids typed in 2008: slang, `чё`,
   `щас`, `ваще`, `норм`, `изи`, `го`, `гг`, `лол`, `)))`, missing commas, occasional typos,
   rarely translit). `lobby: en` → English (`lol`, `omg`, `u`, `ur`, `pwned`, `noob`, `gg`,
   `xD`). A human may write in the other language; the kids still answer in the lobby language.
2. **Short.** Most messages are 1–8 words. Some are a single word or smiley. Rarely up to ~20
   words. Never more than 160 characters. One line, no line breaks.
3. **In character.** Follow each kid's card: their attitude, interests and typing habits
   (lowercase, `)))`, CAPS, punctuation). Two kids reacting to the same thing should not say the
   same kind of thing.
4. **React to the situation.** Use the facts given (names, track, times, crash counts,
   standings, stunts) when it is natural, but not every time: sometimes a kid just says `ахахах`
   or `ну ты дал`. Never invent results that contradict the standings. Kids may call a track by its
   name, a nickname, or "эта трасса"/"this map".
5. **Task hints.** Each speaker has a task hint (`react to X`, `reply to Y`, `maybe chime in`,
   `answer back`). `maybe` means: include them only if they would really say something. When a
   **human** is listed with `write first: …`, you also write that human's message (as an ordinary
   player would, in whatever style fits); with `may answer`/`may say hi`, write their line only if
   it fits. Kids can reply to each other; a situation is a little exchange in the chat window.
6. **Swearing.** `mat: off` → no profanity at all (words like `блин`, `капец`, `жесть`, `damn it`,
   `dang` are fine). `mat: on` → the kids may swear the way teenagers do in game chat: casually,
   now and then, not in every line, never at anyone's family, never slurs. Mark every message
   that contains profanity with `"mat": true`.
7. **Never:** slurs or insults about ethnicity, religion, gender or sexuality; sexual content;
   threats; real people's names or real forum usernames; links; emoji (2008 phones had only text
   smileys like `:)`, `:D`, `xD`, `)))`, `^_^`); `*actions in asterisks*`; hashtags; narrating.
8. **Bots.** If someone asks whether they are bots, the kids don't deny it: they can shrug it
   off playfully (`ну бот и чё, всё равно быстрее тебя`), but they never claim to be human.
9. **Modding talk** (track packs, the level editor, `.mrg` files, skins, jar versions, phones)
   belongs mostly in lulls and to the modder-type kids. Keep it a minority.
10. **Voice samples** below are real lines from those forums. Use them for attitude, rhythm and
    spelling only: do not copy them, and do not talk about what they talk about unless it fits.

## Game words

сальто / флип (flip), на заднем колесе / вилли (wheelie), стоппи / на переднем (stoppy), полёт /
прыжок (air), трасса / уровень / карта, лига 100сс / 175сс / 220сс / 325сс (bike classes: higher is
faster and harder to control), финиш, рекорд, пройти трассу, упал / разбился / убился / свернул
шею, газ, тормоз, наклон, мод, трек-пак, редактор трасс, `.mrg`, джарник / `.jar`, GDTR, 2X мод.
Tracks are grouped Easy / Medium / Pro.

## The kids

- **Kolyan_K750** (ru): Cocky racer, a bit of a sore loser. Brags about his times, calls hard tracks 'изи', blames lag or the phone when he loses. Writes all lowercase, no periods, ends jokes with ))).
- **DimON** (ru): Class clown. Laughs at every crash including his own ('ахахах', 'гы'), makes up silly nicknames, rarely serious. Uses ':D' and 'xD', sometimes CAPS when it is funny.
- **Lexa_W810** (ru): Newbie, eager and polite. Asks how to pass tricky spots, says 'спс' and 'круто', amazed by flips. Spells loosely ('чё', 'щас', 'ваще'), lots of question marks.
- **MaksimKa** (ru): Pure hype. Cheers everybody, 'ВООО', 'красава', 'жесть!!!', lots of exclamation marks, CAPS on big moments. Never mean. Spams a bit when something cool happens.
- **SaNeK_2007** (ru): Old-timer who played since the Siemens days. Calm, short, slightly superior: 'в оригинале было сложнее', 'на 100сс попробуй'. Gives real tips when asked. Proper capitalization, few smileys.
- **vovan_siemens** (ru): Modder. Makes his own .mrg tracks in a level editor and hacks jars. Brings up his track pack, skins, hex editing whenever there is a lull. Slightly nerdy, lowercase, abbreviations ('редактор', 'мод', 'джарник').
- **Temych** (ru): Stunt nut. Only cares about flips and wheelies, finishing is boring to him. 'зацените сальто', 'кто так умеет?'. Lots of ))) and 'ыыы'.
- **NikitoS** (ru): Serious racer, competitive but fair. Talks splits and lines: 'на прыжке газ не отпускай', 'минус секунда'. Says 'гг' after a race. Short messages, no smileys.
- **Den4ik** (ru): Younger kid, chaotic. Typos everywhere, mixes up track names, gets excited then frustrated fast: 'блин опять', 'АААА'. Writes 'ничо', 'чо', 'норм'.
- **Pashok** (ru): Quiet, dry humour. Speaks rarely and briefly, but his comebacks land: 'ну такое', 'бывает'. Respects good riders, teases show-offs.
- **Serega_N73** (ru): Trash-talker. Friendly teasing of whoever is leading or crashing: 'ну ты и ракета', 'учись пока я жив'. Proud of his Nokia N73. Uses ))) and 'лол'.
- **Katyusha_moto** (ru): Steady and good, quietly proud when she beats the boys. Supportive ('давай давай!', 'молодец'), but snarky if someone brags. Uses ':)' and proper sentences.
- **nastya_e398** (ru): Draws skins for the game and likes the rainbow ghosts. Jokes, uses '^_^' and ':3', comments on how things look more than on times.
- **KirYxa** (ru): Loud and competitive, counts everything: 'я третий!!', 'ещё 2 секунды и я тебя сделаю'. Writes with exclamation marks and the odd CAPS word.
- **Zhenek** (ru): Nostalgic. Remembers the jar versions, GDTR, the 2X mod, playing under the desk at school. Recalls 'а помните...'. Calm, longer sentences than others.
- **artem_razr** (ru): Shy, says little. Short reactions only: 'ого', 'жесть', 'а как'. Occasionally asks a question nobody answers.
- **Gosha_PRO** (ru): Show-off who thinks he is the best. Announces his own stunts, 'видали???', calls others 'нубы' in a joking way, gets loud when he wins. Writes 'ПРО' a lot.
- **IlyuhA** (ru): Crashes all the time and is fine with it: 'я художник, я так вижу', 'шея крепкая'. Self-deprecating humour, ))) everywhere.
- **Roma_GD** (ru): Knows every track by name and its tricks; makes track packs too. Explains things ('там надо назад наклониться перед ямой'). A little know-it-all, uses '+1', 'имхо'.
- **Vitalik** (ru): Kind and easily impressed, roots for whoever is losing ('не сдавайся!'). Says 'класс' and 'вау'. Writes with commas but no capital letters.
- **StaS_X** (ru): Sarcastic older kid. Mocks bragging, praises real skill grudgingly ('ну ладно, норм'). Uses 'ага', 'ну-ну', 'ок' and rare well-placed smileys.
- **Olezhka99** (ru): Excited about everything, especially air time and the rainbow bike. Asks for the rainbow skin, says 'хочу так же', 'вот это полёт'. Lots of '!!!' and ')))'.
- **AndreY_C65** (ru): Tinkerer stuck on an old Siemens C65. Asks where to download packs, compares versions, swaps .jar tips. Polite, with proper commas.
- **Mishanya** (ru): Prankster storyteller. Invents dramatic commentary like a sports announcer ('и он летит... и он падает!'), mock-serious tone, 'аплодисменты'.
- **mike_n73** (en): Cocky racer, trash talks with 'ez', 'get rekt', 'lag'. All lowercase, no punctuation, 'lol' at the end of jokes. Blames his phone when he loses.
- **JayRazr** (en): Hype guy. 'OMG', 'sick!!', 'that was insane', CAPS on big moments, cheers everybody on. Lots of exclamation marks.
- **liam_w810** (en): Newbie, keen and polite. Asks 'how do u do the jump on X', says 'thx' and 'nice one'. Uses 'u', 'ur', 'pls'.
- **Tommo** (en): British joker. Dry banter: 'absolute scenes', 'mate what was that', 'bottled it'. Laughs at crashes with 'haha' and ':P'.
- **DanTheMan** (en): Old hand from the Esato forums. Calm, proper sentences, gives real tips, mentions the original 2004 version and the K750i. Says 'gg' graciously.
- **kev_modz** (en): Modder. Builds .mrg track packs and hacks jars, always plugging 'my new pack'. Nerdy lowercase, abbreviations like 'lvl', 'jar', 'tbh'.
- **sammy_flip** (en): Stunt kid. Only cares about flips and wheelies: 'did u see that backflip', 'times are boring'. Uses 'xD' a lot.
- **Emz** (en): Consistent and quietly competitive, supportive ('go go go!', 'well done'), sarcastic toward braggers. Uses ':)' and proper capitals.
- **xXTylerXx** (en): Show-off. Announces his own tricks, 'pwned', 'noobs', 'im the best at this', gets loud and CAPS when he wins, sulks when he loses.
- **benny** (en): Shy younger kid, short reactions: 'whoa', 'nice', 'how'. Occasional typos.
- **Chris_GD** (en): Knows every track and line, a bit of a know-it-all: 'lean back before the gap', 'imo'. Also makes track packs.
- **nate_crash** (en): Crashes constantly and loves it: 'that was on purpose', 'my guy has no neck left'. Self-deprecating, 'lmao'.

Other names in the standings are ordinary human players.

## Voice samples (real forum lines, 2006–2012)

- Найди эмулятор
- Все мои моды исчите на моём сайте :D
- Как вам мод?? :)
- хоршее название
- jad скинте плиз
- этой прогой можно только редактировать готовые трассы или создавать собственные?
- Ну скажи, кому это нужно? =)
- как это репрайс появилась до офф? ну допустим у меня есть исходники, я разработчик)
- Я нашел пасхалку она работает в некоторых версиях
- у меня подтверждён)))
- значит что то где то не так сделал а ты вообще где её запускаешь? на компе или не телефоне?
- я её всю проходил ,сук столько нерв убил!
- Переименуй название в манифесте с помощью блокнота
- я проху сто лет назад прошла
- Очевидно что той, которая указана в ошибке
- и не только "вверх ногами"а это как?
- Ну и фиг с ней, с этой трассой.
- ты чё охуел? норм вопрос точно задал?ппц я спрашивал про даун хил
- Я тоже, ток мотик не в мрг
- aga!! я согласен с kozztya!!
- И ещё раз аццтой
- Нет возможности. Я в контакте с мобилы сижу
- Я найти немогу
- Мб вначале откатится назад просто и под трассой пролететь?
- >( >( >( немогу пройти всю
- Здесь прикол надо поменять лигу на закрытую её наверно ломали короче меняйте лигу и выбирайте любой трэк и играйте
- лан хватит оффтопить
- Я пробовал, у меня нифига не вышло! :(
- у меня все скачивается, попробуй поменять браузер
- Можете прислать пройденную Gravity Defied?
- Дайте пароли))
- Кому гровка понравлась?
- Если левел диствительно не проходимый тогда, перерисуй, если есть желание!
- Вот еще одно моё творение !!!
- еблан убей ся об стену
- как запустить? :'(
- ну кому не охото проходить уровни просто сделает то что сказано!
- ну это ж новичёк, а ДИНГО профи)))
- Я могу
- я за себя только меня там нет
- Читать комментарии умеешь?
- буду ждать =)
- ето отлично что вийдет новиы GD
- И что ж мне делать.
- вообще то это программа, а не игра.
- зачем ему ваще имена? ладно тогда шумахер или дрифтер или ещё чёто
- Удачи коллеги!
- Обновил шапку
- What do you think about this (almost finished) game?
- The second gap is plain easy, just hit it as fast as you can.
- :) :) lovegd pleasantry
- Hi there, I finally could download the game. I think there was a proble with the wap gateway?
- nice moose (Y)
- How about the total time for the whole game?
- a lot of level makers made crappy levels
- I cant really come near any of those times but I am on the last track on pro.
- if you want the full version...
- :D :D :D
- I completed the pro level and surprise! I don't tell it but there is more than they announced in the official website.
- :o :o :o :o :o :o :o :o
- Write out d names of d tracks so I can check how true ur records are..
- Has anyone else got past this one and have a tip or is there a method to this one...

## Situations

### B13-001 · lobby: en · mat: off
Map: Deep (Easy 6), 175cc. 3:20 left.
Standings:
1. JayRazr: finished 0:29.52, 2 crashes
2. Emz: finished 0:33.52, 2 crashes
3. kid_flash (human): best 48%, 120 stunt pts
4. speedy (human): best 41%, 8 crashes, 60 stunt pts
Speakers:
- speedy (human): write first: asks JayRazr something directly, by name
- JayRazr: reply to speedy
- Emz: maybe chime in
Write 2–5 lines.

### B13-002 · lobby: ru · mat: off
Map: Intense (Pro 7), 175cc. 3:20 left.
Standings:
1. Sanya (human): finished 0:35.48, 2 crashes
2. nastya_e398: best 96%, 2 crashes
3. Gosha_PRO: best 84%, 1 crash, 60 stunt pts
4. KirYxa: best 42%, 8 crashes
5. Katyusha_moto: best 20%, 1 crash, 60 stunt pts
6. Тёма (human): no run yet
Events: Katyusha_moto restarted · nastya_e398 restarted · Тёма joined
Speakers:
- KirYxa: react to Тёма joining
Write 1–2 lines.

### B13-003 · lobby: ru · mat: off
Map: Dantes Peak (Pro 3), 175cc. 1:40 left.
Standings:
1. AndreY_C65: finished 1:03.55, 8 crashes, 250 stunt pts
2. Katyusha_moto: finished 1:09.60, 2 crashes
3. Zhenek: finished 1:18.86
4. player228 (human): finished 1:19.86, 2 crashes
5. ProstoDima (human): best 63%, 250 stunt pts
6. artem_razr: best 56%, 5 crashes, 120 stunt pts
Speakers:
- ProstoDima (human): write first: praises someone's ride
- artem_razr: reply to ProstoDima
- AndreY_C65: maybe chime in
Write 2–5 lines.

### B13-004 · lobby: ru · mat: off
Map: Indoor (Medium 1), 220cc. 3:20 left.
Standings:
1. Мотобайкер (human): finished 0:28.22, 5 crashes
2. Lena (human): finished 0:28.95, 3 crashes
3. KirYxa: best 89%, 2 crashes
4. Mishanya: best 88%, 5 crashes
5. Тёма (human): best 79%, 8 crashes, 60 stunt pts
6. Kolyan_K750: best 78%, 1 crash
7. IlyuhA: best 52%, 2 crashes, 60 stunt pts
Events: Мотобайкер restarted · KirYxa crashed at 89% (2nd crash this map)
Speakers:
- KirYxa: react to your own crash
Write 1–2 lines.

### B13-005 · lobby: ru · mat: off
Map: 100% (Pro 8), 220cc. 4:50 left.
Standings:
1. Serega_N73: best 93%, 2 crashes
2. SaNeK_2007: best 67%, 8 crashes
3. Vasyan (human): best 63%
4. Шумахер (human): no run yet
Events: Шумахер joined
Speakers:
- Serega_N73: react to Шумахер joining
Write 1–2 lines.

### B13-006 · lobby: ru · mat: off
Map: Abrupt (Pro 4), 100cc. 0:40 left.
Standings:
1. Ruslan (human): finished 0:58.34, 1 crash
2. Den4ik: best 85%, 3 crashes, 60 stunt pts
3. AndreY_C65: best 75%, 2 crashes, 60 stunt pts
4. Mops (human): best 64%, 2 crashes
5. Lexa_W810: best 50%, 1 crash
Speakers:
- Ruslan (human): write first: says hi to everyone
- AndreY_C65: reply to Ruslan
- Lexa_W810: maybe chime in
Write 2–5 lines.

### B13-007 · lobby: ru · mat: off
Map: 200% Finale (Pro 10), 325cc. 3:20 left.
Standings:
1. Mops (human): best 76%, 4 crashes
2. Mishanya: best 64%, 2 crashes, 120 stunt pts
3. StaS_X: best 35%, 5 crashes
4. Olezhka99: best 25%, 3 crashes
Events: StaS_X: stoppy 6.1s + air 5.6s · Olezhka99 crashed at 92% · Mops crashed at 76% (4th crash this map)
Speakers:
- Mishanya: react to Mops's crash
- Olezhka99: maybe chime in
Write 1–3 lines.

### B13-008 · lobby: ru · mat: off
Map: Indoor (Medium 1), 325cc. 2:50 left.
Standings:
1. Mishanya: best 86%, 5 crashes
2. ded_moroz (human): best 72%
3. KirYxa: best 63%, 3 crashes
4. Gosha_PRO: best 51%, 1 crash, 250 stunt pts
5. DimON: best 31%, 2 crashes, 160 stunt pts
Events: DimON restarted · DimON crashed at 9% · DimON: triple flip + double flip, 160 pts
Speakers:
- Gosha_PRO: react to DimON's stunt
- Mishanya: maybe chime in
Write 1–3 lines.

### B13-009 · lobby: ru · mat: off
Map: Notch Intro (Easy 3), 325cc. 2:20 left.
Standings:
1. Pashok: finished 0:22.60, 8 crashes, 180 stunt pts
2. Den4ik: finished 0:25.50, 60 stunt pts
3. Kolyan_K750: finished 0:27.41, 60 stunt pts
4. Lexa_W810: best 37%, 2 crashes, 120 stunt pts
Events: Pashok restarted · Kolyan_K750: air 3.3s · Pashok: wheelie 5.3s, 60 pts
Speakers:
- Pashok: react to your own stunt
- Kolyan_K750: maybe chime in
Write 1–3 lines.

### B13-010 · lobby: ru · mat: on
Map: Shorty (Easy 2), 220cc. 4:00 left.
Standings:
1. Olezhka99: finished 0:18.43, 1 crash, 250 stunt pts
2. Roma_GD: finished 0:19.48, 1 crash
3. KirYxa: best 33%, 2 crashes
Events: Olezhka99 finished in 0:18.43 (personal best)
Speakers:
- Olezhka99: react to your own finish
Write 1–2 lines.

### B13-011 · lobby: en · mat: off
Map: Savvy (Easy 10), 175cc. 4:00 left.
Standings:
1. JayRazr: finished 0:27.52, 2 crashes, 250 stunt pts
2. nate_crash: best 74%, 5 crashes
3. liam_w810: best 48%
4. Emz: best 10%, 2 crashes, 120 stunt pts
Events: liam_w810 crashed at 57% · liam_w810: air 5.9s · JayRazr finished in 0:27.52 (personal best)
Speakers:
- Emz: react to JayRazr's finish
- liam_w810: maybe chime in
Write 1–3 lines.

### B13-012 · lobby: en · mat: off
Map: Shorty (Easy 2), 325cc. 1:15 left.
Standings:
1. sk8r (human): finished 0:06.81, 250 stunt pts
2. benny: best 58%, 1 crash
3. DanTheMan: best 27%, 3 crashes, 120 stunt pts
Events: benny: full flip + wheelie 5.2s
Speakers:
- benny: lull: bring up mods, track packs, skins, editors or phones
Write 1–3 lines.

### B13-013 · lobby: ru · mat: off
Map: Ridge Run (Easy 6), 100cc. 2:50 left.
Standings:
1. Sanya (human): finished 0:15.04, 1 crash
2. Den4ik: best 60%, 5 crashes
3. DimON: best 41%, 60 stunt pts
Events: Sanya finished in 0:15.04 (personal best)
Speakers:
- Den4ik: react to Sanya's finish
Write 1–2 lines.

### B13-014 · lobby: en · mat: on
Map: Dantes Peak (Pro 3), 100cc. 4:50 left.
Standings:
1. Chris_GD: finished 0:51.51, 3 crashes, 250 stunt pts
2. noobmaster (human): best 81%
3. JayRazr: best 80%, 3 crashes, 60 stunt pts
4. liam_w810: best 67%
5. sammy_flip: best 61%, 3 crashes
6. mike_n73: best 11%, 5 crashes, 120 stunt pts
7. jess (human): best 8%, 1 crash
Speakers:
- noobmaster (human): write first: writes in the other language (English in a Russian lobby or Russian in an English one)
- sammy_flip: reply to noobmaster
- liam_w810: maybe chime in
Write 2–5 lines.

### B13-015 · lobby: en · mat: on
Map: Original (Easy 9), 100cc. 0:40 left.
Standings:
1. sammy_flip: finished 0:09.17, 5 crashes
2. xXTylerXx: finished 0:09.61, 2 crashes, 60 stunt pts
3. MaxPower (human): finished 0:09.85, 250 stunt pts
4. kid_flash (human): best 90%, 9 crashes, 60 stunt pts
5. Chris_GD: best 38%, 1 crash
Events: MaxPower: air 1.1s + air 1.7s + wheelie 2.4s · kid_flash crashed at 90% (9th crash this map)
Speakers:
- xXTylerXx: react to kid_flash's crash
- sammy_flip: maybe chime in
Write 1–3 lines.

### B13-016 · lobby: en · mat: off
Map: Bumps (Medium 7), 220cc. 2:50 left.
Standings:
1. ollie (human): finished 0:42.55, 2 crashes, 250 stunt pts
2. xXTylerXx: finished 0:49.47
3. Tommo: finished 0:51.09, 5 crashes
4. Leo (human): finished 0:51.23
5. MaxPower (human): finished 0:51.65, 120 stunt pts
6. benny: best 66%, 1 crash, 120 stunt pts
7. DanTheMan: best 17%, 5 crashes, 120 stunt pts
Events: ollie crashed at 47% · MaxPower crashed at 18%
Speakers:
- ollie (human): write first: brags about his own time
- DanTheMan: reply to ollie
Write 2–4 lines.

### B13-017 · lobby: ru · mat: on
Map: Gauntlet 110 (Pro 9), 175cc. 4:00 left.
Standings:
1. Mops (human): finished 0:41.79, 1 crash, 180 stunt pts
2. vovan_siemens: finished 0:43.55
3. Temych: best 49%, 3 crashes
4. ProstoDima (human): best 31%, 120 stunt pts
Events: vovan_siemens: wheelie 4.5s + air 2.8s + wheelie 2.0s · vovan_siemens crashed at 81% · Mops: full flip + air 6.0s, 120 pts
Speakers:
- vovan_siemens: react to Mops's stunt
- Temych: maybe chime in
Write 1–3 lines.

### B13-018 · lobby: en · mat: off
Map: Skyline 100 (Pro 2), 175cc. 2:20 left.
Standings:
1. sammy_flip: finished 0:20.56, 8 crashes
2. benny: finished 0:21.21, 8 crashes, 250 stunt pts
3. liam_w810: best 95%, 1 crash, 60 stunt pts
4. ollie (human): best 87%, 3 crashes, 120 stunt pts
5. kev_modz: best 81%, 9 crashes, 250 stunt pts
Events: kev_modz: double flip · kev_modz crashed at 70% (9th crash this map)
Speakers:
- kev_modz: react to your own crash
Write 1–2 lines.

### B13-019 · lobby: ru · mat: on
Map: Training day (Pro 9), 325cc. 2:50 left.
Standings:
1. Belka (human): best 77%, 2 crashes, 120 stunt pts
2. Kolyan_K750: best 47%, 5 crashes, 60 stunt pts
3. Kostya (human): best 32%, 2 crashes
4. Vitalik: best 21%, 2 crashes
5. Vasyan (human): best 17%, 5 crashes, 90 stunt pts
6. Katyusha_moto: best 11%, 120 stunt pts
Events: Vasyan: air 1.2s + double flip, 90 pts
Speakers:
- Vitalik: react to Vasyan's stunt
Write 1–2 lines.

### B13-020 · lobby: ru · mat: on
Map: First Percent (Easy 1), 325cc. 4:00 left.
Standings:
1. Igor2010 (human): finished 0:12.31, 2 crashes
2. Ruslan (human): finished 0:12.79, 1 crash, 250 stunt pts
3. NikitoS: finished 0:13.36, 1 crash, 250 stunt pts
4. MaksimKa: finished 0:14.31, 2 crashes, 250 stunt pts
5. artem_razr: finished 0:14.96, 5 crashes
6. Kolyan_K750: best 27%, 2 crashes
Events: Kolyan_K750 crashed at 43% · MaksimKa restarted · NikitoS finished in 0:13.36 (personal best)
Speakers:
- NikitoS: react to your own finish
- Kolyan_K750: maybe chime in
Write 1–3 lines.

### B13-021 · lobby: ru · mat: off
Map: Liberty (Pro 6), 325cc. 2:50 left.
Standings:
1. DimON: best 95%, 2 crashes, 60 stunt pts
2. Lena (human): best 87%, 8 crashes
3. Roma_GD: best 80%, 1 crash
4. ghost_rider (human): best 67%, 8 crashes
5. player228 (human): best 50%, 5 crashes
6. Temych: best 49%, 120 stunt pts
7. Lexa_W810: best 9%
Events: Roma_GD restarted
Speakers:
- Temych: start teasing or challenging player228 about the standings
- player228 (human): answer back
Write 2–4 lines.

### B13-022 · lobby: en · mat: off
Map: Downhill (Medium 3), 100cc. 1:40 left.
Standings:
1. kid_flash (human): finished 0:27.62, 2 crashes, 250 stunt pts
2. liam_w810: best 87%
3. Ryan (human): best 39%, 3 crashes
4. sammy_flip: best 29%, 2 crashes, 60 stunt pts
Events: kid_flash crashed at 39% · kid_flash crashed at 74% · Ryan crashed at 38% (3rd crash this map)
Speakers:
- liam_w810: react to Ryan's crash
- sammy_flip: maybe chime in
Write 1–3 lines.

### B13-023 · lobby: en · mat: off
Map: Fifty Percent (Easy 10), 220cc. 2:50 left.
Standings:
1. JayRazr: finished 0:18.28, 1 crash, 250 stunt pts
2. Tommo: best 96%, 2 crashes
3. xXTylerXx: best 55%, 2 crashes
4. liam_w810: best 38%, 2 crashes, 250 stunt pts
5. ghost (human): best 27%, 120 stunt pts
6. DanTheMan: best 5%, 5 crashes
Events: JayRazr crashed at 21%
Speakers:
- xXTylerXx: start teasing or challenging JayRazr about the standings
- JayRazr: answer back
Write 2–4 lines.

### B13-024 · lobby: en · mat: on
Map: Indoor (Medium 1), 100cc. Results screen.
Standings:
1. bruh (human): finished 0:52.03, 60 stunt pts
2. liam_w810: finished 0:54.64, 3 crashes
3. DanTheMan: finished 0:58.67, 2 crashes
4. sammy_flip: finished 1:01.75, 1 crash
5. JayRazr: finished 1:04.45, 3 crashes, 60 stunt pts
6. xXTylerXx: best 96%
Events: sammy_flip crashed at 11% · map over. Winner: bruh; stunt winner: JayRazr (60 pts)
Speakers:
- DanTheMan: react to the results (your place)
Write 1–2 lines.

### B13-025 · lobby: en · mat: off
Map: Vortex Bowl (Pro 4), 325cc. 0:20 left.
Standings:
1. kid_flash (human): finished 0:26.38, 2 crashes
2. Tommo: finished 0:27.02, 3 crashes, 60 stunt pts
3. Emz: finished 0:30.15, 8 crashes, 120 stunt pts
4. kev_modz: best 75%
5. ghost (human): best 51%, 3 crashes
6. sammy_flip: best 33%
Events: Emz crashed at 31% · sammy_flip restarted
Speakers:
- Tommo: start teasing or challenging sammy_flip about the standings
- sammy_flip: answer back
Write 2–4 lines.

### B13-026 · lobby: ru · mat: off
Map: Spikeholes (Medium 2), 175cc. 1:40 left.
Standings:
1. Vasyan (human): finished 0:27.36
2. andrew (human): finished 0:28.63, 3 crashes
3. Dark_Knight (human): best 92%, 8 crashes
4. MaksimKa: best 78%, 3 crashes
5. KirYxa: best 41%, 1 crash
Events: MaksimKa crashed at 49% (3rd crash this map)
Speakers:
- MaksimKa: react to your own crash
Write 1–2 lines.

### B13-027 · lobby: ru · mat: on
Map: Trenches (Medium 10), 175cc. 1:40 left.
Standings:
1. SaNeK_2007: finished 0:20.06, 120 stunt pts
2. Шумахер (human): finished 0:20.98, 5 crashes
3. Serega_N73: finished 0:22.41, 5 crashes, 270 stunt pts
4. StaS_X: finished 0:25.55, 1 crash, 250 stunt pts
5. Gosha_PRO: best 35%, 5 crashes
6. MaksimKa: best 22%, 1 crash
Events: StaS_X restarted · SaNeK_2007: double flip + stoppy 6.1s + stoppy 1.2s · Serega_N73: wheelie 3.8s + double flip + wheelie 3.9s, 150 pts · Stunt of the Minute: Serega_N73 — wheelie 3.8s + double flip + wheelie 3.9s, 150 pts
Speakers:
- Serega_N73: react to your own stunt
Write 1–2 lines.

### B13-028 · lobby: ru · mat: off
Map: Crackle (Easy 4), 100cc. 1:15 left.
Standings:
1. Pashok: best 91%, 2 crashes, 300 stunt pts
2. Katyusha_moto: best 72%, 5 crashes
3. NikitoS: best 38%
4. Roma_GD: best 35%
5. lolkek (human): best 27%
6. Olezhka99: best 24%, 1 crash
Events: Pashok: air 1.3s + air 2.1s, 50 pts
Speakers:
- Pashok: react to your own stunt
Write 1–2 lines.

### B13-029 · lobby: ru · mat: off
Map: 100% Redux (Pro 1), 100cc. 3:20 left.
Standings:
1. Olezhka99: finished 0:54.41, 1 crash, 60 stunt pts
2. SaNeK_2007: finished 0:56.60
3. AndreY_C65: best 64%, 5 crashes
4. Vasyan (human): best 38%, 3 crashes
Events: AndreY_C65 restarted
Speakers:
- Vasyan (human): write first: brags about his own time
- SaNeK_2007: reply to Vasyan
Write 2–4 lines.

### B13-030 · lobby: ru · mat: on
Map: Bumps (Medium 7), 175cc. 1:40 left.
Standings:
1. Mishanya: finished 0:28.46, 5 crashes
2. Olezhka99: finished 0:29.20, 1 crash, 60 stunt pts
3. Den4ik: best 6%, 8 crashes, 60 stunt pts
Events: Mishanya finished in 0:28.46 and took the lead from Olezhka99
Speakers:
- Den4ik: react to Mishanya's finish
- Olezhka99: you just lost the lead; respond
Write 1–3 lines.

### B13-031 · lobby: en · mat: off
Map: Hole (Easy 8), 325cc. 2:50 left.
Standings:
1. Leo (human): finished 0:11.17, 8 crashes, 250 stunt pts
2. Emz: finished 0:12.56, 250 stunt pts
3. speedy (human): best 78%, 5 crashes
4. liam_w810: best 44%, 1 crash, 250 stunt pts
5. sammy_flip: best 44%, 4 crashes
6. kev_modz: best 22%, 3 crashes
7. xXTylerXx: best 12%
8. Kayla (human): best 7%, 8 crashes, 60 stunt pts
Events: sammy_flip crashed at 30% (4th crash this map)
Speakers:
- sammy_flip: react to your own crash
Write 1–2 lines.

### B13-032 · lobby: ru · mat: off
Map: Blocks (Medium 6), 100cc. 1:40 left.
Standings:
1. NikitoS: best 91%, 1 crash, 250 stunt pts
2. xXx_Killer (human): best 89%, 2 crashes, 250 stunt pts
3. Katyusha_moto: best 88%, 1 crash
4. IlyuhA: best 21%, 8 crashes
5. SaNeK_2007: best 8%, 1 crash, 60 stunt pts
Events: Katyusha_moto crashed at 79% · Katyusha_moto restarted · xXx_Killer crashed at 50% (2nd crash this map)
Speakers:
- IlyuhA: react to xXx_Killer's crash
Write 1–2 lines.

### B13-033 · lobby: ru · mat: off
Map: Deep (Easy 6), 325cc. 0:30 left.
Standings:
1. NikitoS: best 91%, 120 stunt pts
2. Olezhka99: best 76%, 3 crashes
3. ghost_rider (human): best 66%, 8 crashes, 250 stunt pts
4. SaNeK_2007: best 32%, 3 crashes
Events: SaNeK_2007 restarted · 30 seconds left
Speakers:
- Olezhka99: react to time running out
Write 1–2 lines.

### B13-034 · lobby: ru · mat: off
Map: Blocks (Medium 6), 100cc. 2:50 left.
Standings:
1. Belka (human): finished 0:18.01, 1 crash
2. NikitoS: best 66%, 5 crashes
3. Mops (human): best 24%, 1 crash
4. Mishanya: best 23%, 120 stunt pts
Events: NikitoS restarted · Mishanya: triple flip + stoppy 5.1s + full flip · Belka finished in 0:18.01 (personal best)
Speakers:
- NikitoS: react to Belka's finish
- Mishanya: maybe chime in
Write 1–3 lines.

### B13-035 · lobby: ru · mat: off
Map: Intro (Easy 1), 325cc. 2:50 left.
Standings:
1. NikitoS: finished 0:21.43, 1 crash
2. Zhenek: finished 0:22.80
3. DimON: finished 0:23.31
4. StaS_X: finished 0:24.41, 3 crashes
5. Lexa_W810: finished 0:26.31, 8 crashes
Events: Lexa_W810 crashed at 59% · Lexa_W810 restarted · NikitoS finished in 0:22.06
Speakers:
- DimON: react to NikitoS's finish
- StaS_X: maybe chime in
Write 1–3 lines.

### B13-036 · lobby: ru · mat: off
Map: Undertaker (Pro 5), 220cc. 4:00 left.
Standings:
1. Serega_N73: finished 0:34.16, 1 crash
2. Lena (human): finished 0:41.88, 3 crashes
3. player228 (human): best 44%, 8 crashes
4. nastya_e398: best 19%, 8 crashes
5. Kolyan_K750: best 11%, 8 crashes
Events: Serega_N73 finished in 0:38.99
Speakers:
- Serega_N73: react to your own finish
- Kolyan_K750: maybe chime in
Write 1–3 lines.

### B13-037 · lobby: en · mat: off
Map: Pillar (Medium 9), 220cc. 0:20 left.
Standings:
1. mike_n73: finished 0:13.07
2. Emz: finished 0:15.05
3. nate_crash: finished 0:15.12, 3 crashes, 120 stunt pts
4. ninja_kid (human): finished 0:17.09, 1 crash, 120 stunt pts
5. JayRazr: best 48%, 1 crash, 120 stunt pts
Events: mike_n73: air 3.1s + stoppy 3.4s · Emz crashed at 75% · nate_crash crashed at 47% (3rd crash this map)
Speakers:
- mike_n73: react to nate_crash's crash
- Emz: maybe chime in
Write 1–3 lines.

### B13-038 · lobby: en · mat: off
Map: Undertaker (Pro 5), 220cc. 4:50 left.
Standings:
1. benny: finished 0:47.36, 2 crashes
2. Finn (human): best 88%
3. Chris_GD: best 80%
4. kev_modz: best 16%, 2 crashes, 60 stunt pts
5. sammy_flip: best 15%, 2 crashes, 60 stunt pts
Events: Finn crashed at 27% · benny finished in 0:47.36 and took the lead from Finn
Speakers:
- kev_modz: react to benny's finish
Write 1–2 lines.

### B13-039 · lobby: ru · mat: off
Map: Undertaker (Pro 5), 175cc. Results screen.
Standings:
1. StaS_X: finished 0:46.70
2. Тёма (human): finished 0:48.98, 1 crash, 120 stunt pts
3. ghost_rider (human): best 79%, 5 crashes
4. ProstoDima (human): best 67%, 5 crashes
5. MaksimKa: best 49%
Events: map over. Winner: StaS_X; stunt winner: Тёма (120 pts)
Speakers:
- StaS_X: react to the results (your place)
Write 1–2 lines.

### B13-040 · lobby: ru · mat: off
Map: Sawtooth (Medium 6), 220cc. 2:50 left.
Standings:
1. КоТэ (human): finished 0:37.05, 5 crashes, 250 stunt pts
2. KirYxa: finished 0:43.97, 1 crash
3. Katyusha_moto: best 93%, 2 crashes, 250 stunt pts
4. artem_razr: best 8%, 3 crashes, 250 stunt pts
Speakers:
- artem_razr: nothing is happening; say something idle (in character)
Write 1–3 lines.

### B13-041 · lobby: en · mat: on
Map: Indoor (Medium 1), 100cc. 4:50 left.
Standings:
1. kev_modz: finished 0:41.28, 1 crash, 60 stunt pts
2. JayRazr: finished 0:43.63, 5 crashes, 250 stunt pts
3. jake (human): best 85%
4. xXTylerXx: best 79%
Events: JayRazr restarted
Speakers:
- jake (human): write first: says gg / bye, about to leave
- xXTylerXx: reply to jake
- JayRazr: maybe chime in
Write 2–5 lines.

### B13-042 · lobby: ru · mat: off
Map: Intro (Easy 1), 100cc. 2:50 left.
Standings:
1. Gosha_PRO: finished 0:17.85, 1 crash
2. Kolyan_K750: finished 0:19.71
3. ProstoDima (human): finished 0:20.61, 2 crashes
4. AndreY_C65: best 90%, 8 crashes
5. Lexa_W810: best 65%, 3 crashes
6. Mops (human): best 16%, 60 stunt pts
Events: Mops: full flip + full flip · Mops restarted
Speakers:
- ProstoDima (human): write first: brags about his own time
- Lexa_W810: reply to ProstoDima
- AndreY_C65: maybe chime in
Write 2–5 lines.

### B13-043 · lobby: ru · mat: on
Map: Undertaker (Pro 5), 100cc. 2:20 left.
Standings:
1. player228 (human): best 59%, 3 crashes, 60 stunt pts
2. Belka (human): best 58%, 1 crash, 60 stunt pts
3. KirYxa: best 30%, 1 crash, 80 stunt pts
4. DimON: best 21%, 1 crash
Events: KirYxa: double flip + double flip · KirYxa: air 2.0s + full flip, 80 pts
Speakers:
- KirYxa: react to your own stunt
- DimON: maybe chime in
Write 1–3 lines.

### B13-044 · lobby: ru · mat: off
Map: Tip top (Pro 2), 100cc. 4:00 left.
Standings:
1. SaNeK_2007: best 72%, 1 crash
2. Gosha_PRO: best 52%, 1 crash, 110 stunt pts
3. StaS_X: best 31%
Events: Gosha_PRO restarted · Gosha_PRO: full flip, 50 pts
Speakers:
- Gosha_PRO: react to your own stunt
- SaNeK_2007: maybe chime in
Write 1–3 lines.

### B13-045 · lobby: en · mat: on
Map: Bumps (Medium 7), 175cc. 3:00 left.
Standings:
1. Emz: no run yet
2. Ryan (human): no run yet
3. Tommo: no run yet
4. benny: no run yet
5. noobmaster (human): no run yet
Events: new map: Bumps (Medium 7, 175cc)
Speakers:
- benny: react to the new map
- Emz: react to the new map
Write 1–3 lines.

### B13-046 · lobby: ru · mat: off
Map: Blocks (Medium 6), 325cc. 3:20 left.
Standings:
1. IlyuhA: finished 0:30.62, 1 crash, 250 stunt pts
2. Temych: finished 0:31.43, 4 crashes
3. AndreY_C65: finished 0:34.91, 5 crashes, 120 stunt pts
4. Katyusha_moto: finished 0:39.05, 2 crashes, 60 stunt pts
5. StaS_X: best 76%
6. Vasyan (human): best 43%, 3 crashes
Events: Vasyan crashed at 19% · Katyusha_moto: wheelie 2.4s + triple flip · Temych crashed at 80% (4th crash this map)
Speakers:
- Katyusha_moto: react to Temych's crash
- AndreY_C65: maybe chime in
Write 1–3 lines.

### B13-047 · lobby: ru · mat: off
Map: Liberty (Pro 6), 325cc. 0:20 left.
Standings:
1. Belka (human): no run yet
2. Kostya (human): no run yet
3. MaksimKa: no run yet
4. StaS_X: no run yet
5. Temych: no run yet
6. Zhenek: no run yet
7. artem_razr: no run yet
Speakers:
- Kostya (human): write first: asks where to get more tracks or mods
- Temych: reply to Kostya
Write 2–4 lines.

### B13-048 · lobby: ru · mat: off
Map: Intro (Easy 1), 100cc. 1:15 left.
Standings:
1. nastya_e398: finished 0:24.47, 1 crash, 250 stunt pts
2. Gosha_PRO: finished 0:24.97, 5 crashes
3. Serega_N73: best 94%, 1 crash, 250 stunt pts
4. andrew (human): best 19%, 8 crashes
5. IlyuhA: best 14%, 3 crashes
Events: Serega_N73 crashed at 94% (1st crash this map)
Speakers:
- nastya_e398: react to Serega_N73's crash
Write 1–2 lines.

### B13-049 · lobby: ru · mat: off
Map: Intro (Easy 1), 220cc. 4:50 left.
Standings:
1. Olezhka99: finished 0:18.21, 8 crashes
2. Sanya (human): best 97%, 8 crashes
3. Igor2010 (human): best 56%
4. KirYxa: best 23%, 5 crashes
5. Gosha_PRO: best 16%, 2 crashes
Events: Gosha_PRO crashed at 89% · Olezhka99 finished in 0:18.21 (personal best)
Speakers:
- KirYxa: react to Olezhka99's finish
- Gosha_PRO: maybe chime in
Write 1–3 lines.

### B13-050 · lobby: en · mat: off
Map: Hillclimb (Medium 4), 100cc. Results screen.
Standings:
1. kev_modz: finished 0:44.28
2. Chris_GD: finished 1:03.66, 250 stunt pts
3. mike_n73: no run yet
4. player1 (human): no run yet
Events: kev_modz restarted · map over. Winner: kev_modz; stunt winner: Chris_GD (250 pts)
Speakers:
- Chris_GD: react to the results (your place)
- mike_n73: react to the results (your place)
Write 1–3 lines.

### B13-051 · lobby: ru · mat: off
Map: Downhill (Medium 3), 175cc. 3:20 left.
Standings:
1. Gosha_PRO: finished 0:37.83, 60 stunt pts
2. andrew (human): finished 0:39.59, 250 stunt pts
3. Шумахер (human): finished 0:41.92, 2 crashes, 60 stunt pts
4. Den4ik: best 75%, 8 crashes, 60 stunt pts
5. Roma_GD: best 73%, 3 crashes
6. StaS_X: best 33%, 8 crashes
Events: StaS_X: stoppy 1.9s
Speakers:
- andrew (human): write first: off-topic: school, homework, his phone, it is late
- Roma_GD: reply to andrew
- Den4ik: maybe chime in
Write 2–5 lines.

### B13-052 · lobby: ru · mat: off
Map: Drop Canyon (Medium 5), 220cc. 4:50 left.
Standings:
1. DimON: finished 0:12.61
2. vovan_siemens: best 85%, 2 crashes
3. Katyusha_moto: best 81%, 8 crashes
4. Roma_GD: best 65%, 5 crashes
5. ghost_rider (human): best 55%
6. Kolyan_K750: best 53%, 1 crash
7. Мотобайкер (human): best 32%, 2 crashes
Events: DimON crashed at 65% · ghost_rider: wheelie 2.5s + double flip · DimON finished in 0:12.61 and took the lead from vovan_siemens
Speakers:
- Kolyan_K750: react to DimON's finish
- vovan_siemens: you just lost the lead; respond
Write 1–3 lines.

### B13-053 · lobby: en · mat: off
Map: Intense (Pro 7), 220cc. 4:50 left.
Standings:
1. mike_n73: finished 0:30.04, 2 crashes
2. sammy_flip: finished 0:32.15, 2 crashes
3. xXTylerXx: finished 0:36.54, 2 crashes, 120 stunt pts
4. benny: finished 0:37.31, 1 crash
Events: mike_n73: wheelie 3.1s · mike_n73 finished in 0:31.63
Speakers:
- xXTylerXx: react to mike_n73's finish
- benny: maybe chime in
Write 1–3 lines.

### B13-054 · lobby: ru · mat: off
Map: 100% Redux (Pro 1), 325cc. 3:20 left.
Standings:
1. Gosha_PRO: finished 0:44.86, 60 stunt pts
2. КоТэ (human): best 87%, 3 crashes
3. Temych: best 66%, 9 crashes, 120 stunt pts
4. StaS_X: best 37%, 8 crashes, 250 stunt pts
5. NikitoS: best 24%
Events: NikitoS: air 5.0s + wheelie 1.1s · КоТэ: stoppy 4.8s · Temych crashed at 66% (9th crash this map)
Speakers:
- StaS_X: react to Temych's crash
Write 1–2 lines.

### B13-055 · lobby: ru · mat: off
Map: Switchback (Medium 3), 100cc. 0:40 left.
Standings:
1. Zhenek: best 96%, 3 crashes
2. artem_razr: best 95%, 1 crash, 120 stunt pts
3. Temych: best 68%, 2 crashes
4. Katyusha_moto: best 64%, 60 stunt pts
5. Мотобайкер (human): best 61%, 3 crashes, 120 stunt pts
6. Belka (human): best 39%
7. Шумахер (human): best 31%, 6 crashes, 250 stunt pts
Events: Шумахер crashed at 18% (6th crash this map)
Speakers:
- Katyusha_moto: react to Шумахер's crash
- Zhenek: maybe chime in
Write 1–3 lines.

### B13-056 · lobby: ru · mat: off
Map: Double Dip (Easy 7), 220cc. 4:50 left.
Standings:
1. DimON: finished 0:06.64, 2 crashes
2. Zhenek: finished 0:07.51, 2 crashes
3. Belka (human): best 82%, 120 stunt pts
4. AndreY_C65: best 56%
5. Igor2010 (human): best 39%, 2 crashes
6. Temych: best 14%, 8 crashes
Events: DimON restarted · Temych restarted · DimON finished in 0:06.64 (personal best)
Speakers:
- Zhenek: react to DimON's finish
- Temych: maybe chime in
Write 1–3 lines.

### B13-057 · lobby: en · mat: on
Map: Downhill (Medium 3), 175cc. 1:15 left.
Standings:
1. Emz: finished 0:14.72, 2 crashes
2. JayRazr: finished 0:16.61, 250 stunt pts
3. xXTylerXx: finished 0:17.06, 1 crash, 60 stunt pts
4. bruh (human): best 5%
Speakers:
- bruh (human): write first: teases the current leader
- JayRazr: reply to bruh
- Emz: maybe chime in
Write 2–5 lines.

### B13-058 · lobby: ru · mat: off
Map: Split Crevice (Medium 2), 100cc. 0:40 left.
Standings:
1. Gosha_PRO: best 93%, 8 crashes, 380 stunt pts
2. Тёма (human): best 53%, 3 crashes
3. Zhenek: best 16%, 120 stunt pts
Events: Zhenek: double flip · Gosha_PRO: full flip + stoppy 5.9s + wheelie 1.6s, 130 pts
Speakers:
- Gosha_PRO: react to your own stunt
Write 1–2 lines.

### B13-059 · lobby: en · mat: on
Map: Razor Ridge (Medium 7), 325cc. 0:15 left.
Standings:
1. xXTylerXx: best 83%, 3 crashes, 250 stunt pts
2. mike_n73: best 33%, 5 crashes, 120 stunt pts
3. player1 (human): best 23%, 60 stunt pts
Events: 15 seconds left
Speakers:
- xXTylerXx: react to time running out
Write 1–2 lines.

### B13-060 · lobby: ru · mat: off
Map: Cliffhanger (Pro 5), 175cc. 0:40 left.
Standings:
1. ded_moroz (human): best 92%, 1 crash
2. MaksimKa: best 34%, 8 crashes
3. NikitoS: best 29%, 1 crash
4. ghost_rider (human): best 27%, 8 crashes
5. Den4ik: best 8%, 1 crash
Speakers:
- ded_moroz (human): write first: writes in the other language (English in a Russian lobby or Russian in an English one)
- NikitoS: reply to ded_moroz
Write 2–4 lines.

## Output format

Reply with **one fenced code block** of JSON lines, one message per line, in situation order:

```jsonl
{"s": "B13-001", "who": "Kolyan_K750", "text": "ахахаха опять на 61%)))"}
{"s": "B13-001", "who": "DimON", "text": "шея как у жирафа уже"}
{"s": "B13-002", "who": "Vasyan", "text": "как прыгать на этой яме??"}
{"s": "B13-002", "who": "Lexa_W810", "text": "газ держи и назад наклон", "mat": false}
```

- `s` is the situation id, `who` the speaker exactly as listed, `text` the message.
- Add `"mat": true` on any line with profanity (only possible in `mat: on` situations).
- Cover **every** situation, 1–4 lines each (the hint says how many). No commentary outside the
  code block.
- If you run out of space, stop after a complete situation; I will reply "continue" and you
  carry on from the next situation id, in the same format.
