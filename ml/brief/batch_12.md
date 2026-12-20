# Chat lines for race-lobby kids: batch 12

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

- в про самое тяжёлое ето "сложно" и "очень сложно" а "ты псих" легкотня
- я нуп, так что, обьясните поподробней чо делать????
- Люди,а где можно скачать прогу в которой самому можно делать трассы и потом их проходить?Подскажите пожалуйста
- выкинь раз не тянет такую простецкую игрулю^^
- Поэтому однозначно я за вариант назначения кнопок через настройки.
- Занятно только то, что никто за десять лет ничего не заметил!
- евпатий или епифаний
- Эта супер игра я тоже прошол один раз
- скажите как мне сделать чтоб при смени скорости менялся мотик
- ещё надо добавить что когда перетаскиваешь уровни в архив игры нужно перетаскивать их вручную!
- а ее сложнее проходить?
- кто поделится коментами?
- Я просто попросил, ну если вы считаете, что в этом нет смысла и не хотите делать, то ваша воля, конечно.
- Еше раз ноздоровье)
- Прикольный мод, в котором вы гоняете на танке!
- Врядли конешно дето будет финиш да старта no :D
- Вышла чистая страница
- Как вам мод?? :)
- :D Да кому уже оно нужно ДЕМО
- нормальный мад B) B)
- Как ты сделаешь формат амр?уж не планируешь ли ты...
- строго не судите всё получилось все уровни проверенны мной это мой первый мод !и он на нокию :D
- обажаю вовку кто на каком серве гамает?я на нск
- СКАЧАЛ ША ПОИГРАЮ
- Я особо заморачиваться не стал
- так ничё,вообщем норма :D
- Моя игра!!!!!!!!
- классы и уровни повредились, ошибка приложения
- И зачем она???
- они врядли дадут codebrew
- Да,играть можно,кружком и джойстиком)
- :'( У меня непашет
- спасиба камрады! скачал.
- гравити дефид? мб физика как и в гравити дефид, но графа уж совсем рядом не стоит!
- А мне нравицца!!! tongue
- Можете прислать пройденную Gravity Defied?
- а тут в этом сайте есть режим бесмертия no no no
- :) удачи
- почему игра глючить начинает когда я перехожу на трассу prosto tak... исправь ошибку пожалуйста
- прошел!
- Заявки на тестирование оставляем здесь.
- Игра на века 
- уровень?
- ну я имел ввиду просто фон))оч спешил)
- Паков уровней накачаете вручную себе с сайта на телефон сколько душе угодно, подкинете в игре, и играйте на здоровье.
- пахуист
- О, отлично, а то давненько я не психовал и не ломал девайсы :)
- В путяге, В сп =))
- The second gap is plain easy, just hit it as fast as you can.
- Hi guys, nice to have this site to exchange the products of a thousand hours.
- :o :o :o :o :o :o :o :o
- Runs flawlessly, great ui, touchable menu elements and MODS TO DOWNLOAD!
- Holy crap this is amazing!
- what is this game and where can i get it??
- i'm still playing this loads, just trying to beat my top scores.
- Ive been playig this great game, but how do i check my times.
- a lot of level makers made crappy levels
- :o :o :o :o :o
- Check out the developers website for more info.
- :D :D :D
- ya master dela esli smohu priti to napishe polubomuu))
- mad :'( nea

## Situations

### B12-001 · lobby: ru · mat: on
Map: Trenches (Medium 10), 175cc. 4:00 left.
Standings:
1. nastya_e398: finished 0:20.99, 1 crash, 120 stunt pts
2. StaS_X: finished 0:22.01, 1 crash
3. Vasyan (human): best 88%, 8 crashes, 250 stunt pts
4. Pashok: best 84%, 60 stunt pts
5. Lexa_W810: best 78%
6. NikitoS: best 43%, 1 crash, 60 stunt pts
7. lolkek (human): best 19%, 1 crash, 120 stunt pts
Events: Pashok restarted · Vasyan restarted · nastya_e398 finished in 0:20.99 (personal best)
Speakers:
- nastya_e398: react to your own finish
Write 1–2 lines.

### B12-002 · lobby: en · mat: off
Map: Gravity Well (Pro 6), 325cc. 0:40 left.
Standings:
1. liam_w810: finished 0:43.64, 3 crashes
2. speedy (human): finished 0:52.82, 3 crashes
3. JayRazr: best 68%
4. nate_crash: best 68%, 2 crashes
5. xXTylerXx: best 61%, 1 crash, 120 stunt pts
6. dirtbike99 (human): best 57%, 1 crash, 250 stunt pts
7. jake (human): best 26%, 1 crash
8. sammy_flip: best 16%, 3 crashes
Events: nate_crash restarted · JayRazr restarted
Speakers:
- dirtbike99 (human): write first: asks how to get past a tricky spot on this map
- JayRazr: reply to dirtbike99
- liam_w810: maybe chime in
Write 2–5 lines.

### B12-003 · lobby: ru · mat: off
Map: Apex Assault (Pro 8), 175cc. 3:20 left.
Standings:
1. Serega_N73: finished 0:49.69
2. ghost_rider (human): best 90%, 5 crashes, 60 stunt pts
3. Kolyan_K750: best 37%, 1 crash
4. Pashok: best 7%, 5 crashes, 150 stunt pts
Events: Kolyan_K750 restarted · Serega_N73 restarted · Pashok: triple flip, 90 pts
Speakers:
- Pashok: react to your own stunt
- Kolyan_K750: maybe chime in
Write 1–3 lines.

### B12-004 · lobby: ru · mat: off
Map: Mini Chasm (Easy 4), 325cc. 3:20 left.
Standings:
1. SaNeK_2007: finished 0:07.68
2. Mops (human): finished 0:08.39, 5 crashes
3. Roma_GD: finished 0:08.85, 3 crashes, 60 stunt pts
Events: Mops crashed at 52% · Mops: stoppy 1.7s + air 6.4s + stoppy 1.8s
Speakers:
- Mops (human): write first: asks where to get more tracks or mods
- Roma_GD: reply to Mops
Write 2–4 lines.

### B12-005 · lobby: en · mat: off
Map: Sawtooth (Medium 6), 100cc. 3:20 left.
Standings:
1. mike_n73: finished 0:15.92
2. jess (human): finished 0:15.99
3. jake (human): finished 0:16.22, 1 crash, 60 stunt pts
4. nate_crash: finished 0:19.05, 3 crashes
5. Tommo: best 53%, 5 crashes
6. MaxPower (human): no run yet
Events: MaxPower joined
Speakers:
- mike_n73: react to MaxPower joining
Write 1–2 lines.

### B12-006 · lobby: ru · mat: off
Map: Savvy (Easy 10), 175cc. 2:20 left.
Standings:
1. player228 (human): finished 0:13.05, 5 crashes, 60 stunt pts
2. Lena (human): finished 0:13.24, 2 crashes, 120 stunt pts
3. Kolyan_K750: finished 0:15.29, 5 crashes
4. КоТэ (human): finished 0:15.98
5. Zhenek: best 43%, 3 crashes, 250 stunt pts
Events: Zhenek: triple flip + full flip + triple flip · Lena crashed at 27% · Lena crashed at 24% (2nd crash this map)
Speakers:
- Zhenek: react to Lena's crash
- Kolyan_K750: maybe chime in
Write 1–3 lines.

### B12-007 · lobby: en · mat: on
Map: Bumps (Medium 7), 220cc. 4:00 left.
Standings:
1. benny: best 90%, 1 crash
2. DanTheMan: best 38%, 1 crash
3. Emz: best 34%
4. Finn (human): best 25%
5. kev_modz: best 18%, 60 stunt pts
Events: DanTheMan crashed at 23% (1st crash this map)
Speakers:
- kev_modz: react to DanTheMan's crash
Write 1–2 lines.

### B12-008 · lobby: en · mat: off
Map: Trenches (Medium 10), 220cc. 1:15 left.
Standings:
1. kev_modz: finished 0:39.56, 120 stunt pts
2. nate_crash: finished 0:47.51
3. mike_n73: best 71%, 120 stunt pts
4. jake (human): best 68%, 1 crash, 250 stunt pts
5. ghost (human): best 41%, 1 crash
6. noobmaster (human): best 36%, 2 crashes
Events: jake crashed at 28% · nate_crash: full flip
Speakers:
- nate_crash: nothing is happening; say something idle (in character)
Write 1–3 lines.

### B12-009 · lobby: en · mat: on
Map: Indoor (Medium 1), 220cc. 0:40 left.
Standings:
1. ghost (human): finished 0:42.82, 5 crashes
2. sammy_flip: finished 0:44.40, 3 crashes
3. nate_crash: finished 0:44.88, 1 crash
4. ninja_kid (human): finished 0:54.17, 250 stunt pts
5. xXTylerXx: best 65%
6. liam_w810: best 54%, 3 crashes
7. noobmaster (human): best 12%, 2 crashes
8. kev_modz: best 5%, 1 crash, 250 stunt pts
Events: ninja_kid restarted · ninja_kid restarted · ghost finished in 0:42.82 (personal best)
Speakers:
- xXTylerXx: react to ghost's finish
Write 1–2 lines.

### B12-010 · lobby: ru · mat: on
Map: Cliff (Easy 7), 175cc. Results screen.
Standings:
1. Zhenek: finished 0:13.58
2. IlyuhA: best 53%, 5 crashes
Events: Zhenek crashed at 54% · IlyuhA restarted · map over. Winner: Zhenek
Speakers:
- Zhenek: react to the results (your place)
- IlyuhA: react to the results (your place)
Write 1–3 lines.

### B12-011 · lobby: ru · mat: off
Map: Intro (Easy 1), 325cc. 3:20 left.
Standings:
1. Belka (human): finished 0:13.22, 8 crashes
2. Zhenek: best 65%, 1 crash
3. Vitalik: best 63%
4. Roma_GD: best 58%, 9 crashes
Events: Roma_GD crashed at 79% · Roma_GD crashed at 58% (9th crash this map)
Speakers:
- Roma_GD: react to your own crash
Write 1–2 lines.

### B12-012 · lobby: en · mat: off
Map: Switchback (Medium 3), 175cc. 0:20 left.
Standings:
1. Kayla (human): finished 0:14.11, 3 crashes
2. kev_modz: best 96%, 2 crashes
3. sammy_flip: best 91%, 6 crashes, 120 stunt pts
4. JayRazr: best 90%, 1 crash, 60 stunt pts
5. mike_n73: best 62%
6. benny: best 20%, 120 stunt pts
Events: mike_n73: stoppy 2.9s + full flip + air 1.8s · kev_modz crashed at 50% · sammy_flip crashed at 91% (6th crash this map)
Speakers:
- JayRazr: react to sammy_flip's crash
Write 1–2 lines.

### B12-013 · lobby: en · mat: on
Map: Blocks (Medium 6), 325cc. 3:00 left.
Standings:
1. Tommo: no run yet
2. mike_n73: no run yet
3. speedy (human): no run yet
Events: new map: Blocks (Medium 6, 325cc)
Speakers:
- mike_n73: react to the new map
- Tommo: react to the new map
Write 1–3 lines.

### B12-014 · lobby: ru · mat: on
Map: Downhill (Medium 3), 220cc. 4:50 left.
Standings:
1. SaNeK_2007: finished 0:14.68
2. Mishanya: best 76%, 3 crashes
3. NikitoS: best 65%, 5 crashes
4. Gosha_PRO: best 26%, 1 crash
Events: SaNeK_2007 set a new track record: 0:14.68 (old record 0:15.69)
Speakers:
- Gosha_PRO: react to SaNeK_2007's record
- Mishanya: maybe chime in
Write 1–3 lines.

### B12-015 · lobby: ru · mat: off
Map: Apex Assault (Pro 8), 325cc. 4:50 left.
Standings:
1. Vitalik: best 76%, 8 crashes, 60 stunt pts
2. SaNeK_2007: best 64%, 8 crashes, 120 stunt pts
3. Olezhka99: best 56%, 8 crashes
4. MaksimKa: best 55%
5. Mishanya: best 39%, 5 crashes, 60 stunt pts
6. Kostya (human): no run yet
Events: Kostya joined
Speakers:
- MaksimKa: react to Kostya joining
- Kostya (human): may say hi
Write 1–2 lines.

### B12-016 · lobby: en · mat: off
Map: Knolls (Easy 5), 220cc. Results screen.
Standings:
1. Leo (human): finished 0:20.84
2. ollie (human): finished 0:22.94, 3 crashes
3. sammy_flip: finished 0:23.45, 1 crash
4. ghost (human): finished 0:23.91
5. xXTylerXx: best 8%, 120 stunt pts
Events: xXTylerXx crashed at 64% · sammy_flip: full flip + double flip
Speakers:
- xXTylerXx: lull: bring up mods, track packs, skins, editors or phones
- sammy_flip: answer
Write 1–3 lines.

### B12-017 · lobby: ru · mat: off
Map: Indoor (Medium 1), 220cc. 4:50 left.
Standings:
1. КоТэ (human): finished 0:22.83, 8 crashes, 60 stunt pts
2. Vasyan (human): finished 0:26.16
3. MaksimKa: finished 0:26.81, 5 crashes, 250 stunt pts
4. DimON: best 83%, 1 crash
5. Pashok: best 70%, 1 crash
6. SaNeK_2007: best 49%, 5 crashes
Speakers:
- DimON: start teasing or challenging Vasyan about the standings
- Vasyan (human): answer back
Write 2–4 lines.

### B12-018 · lobby: ru · mat: on
Map: Gravity Well (Pro 6), 175cc. 4:00 left.
Standings:
1. Тёма (human): best 95%, 2 crashes, 250 stunt pts
2. Mops (human): best 54%, 8 crashes
3. Temych: best 31%, 2 crashes, 120 stunt pts
4. DimON: best 18%, 1 crash
Speakers:
- Temych: nothing is happening; say something idle (in character)
- DimON: maybe answer
Write 1–3 lines.

### B12-019 · lobby: en · mat: off
Map: Switchback (Medium 3), 325cc. 1:15 left.
Standings:
1. player1 (human): finished 0:40.99, 5 crashes
2. ollie (human): finished 0:43.72, 1 crash, 250 stunt pts
3. Ryan (human): best 62%, 1 crash
4. mike_n73: best 45%, 1 crash, 60 stunt pts
5. DanTheMan: best 11%, 2 crashes
Events: mike_n73 crashed at 26%
Speakers:
- Ryan (human): write first: writes in the other language (English in a Russian lobby or Russian in an English one)
- mike_n73: reply to Ryan
- DanTheMan: maybe chime in
Write 2–5 lines.

### B12-020 · lobby: ru · mat: off
Map: Spikeholes (Medium 2), 175cc. 2:50 left.
Standings:
1. lolkek (human): finished 0:53.05, 2 crashes
2. StaS_X: finished 0:59.79, 1 crash, 60 stunt pts
3. Pashok: best 90%, 60 stunt pts
4. Den4ik: best 89%, 8 crashes
5. Kostya (human): best 55%, 8 crashes, 60 stunt pts
6. ded_moroz (human): best 12%, 1 crash, 250 stunt pts
Events: ded_moroz restarted · lolkek crashed at 39% (2nd crash this map)
Speakers:
- StaS_X: react to lolkek's crash
- Pashok: maybe chime in
Write 1–3 lines.

### B12-021 · lobby: ru · mat: off
Map: Hole (Easy 8), 220cc. 3:20 left.
Standings:
1. Belka (human): finished 0:27.54, 1 crash
2. Olezhka99: finished 0:34.92
3. Roma_GD: best 81%, 1 crash
4. Katyusha_moto: best 66%, 2 crashes, 60 stunt pts
5. Dark_Knight (human): best 13%, 2 crashes, 60 stunt pts
6. AndreY_C65: best 12%, 60 stunt pts
Events: Katyusha_moto: double flip + stoppy 3.7s + air 4.0s · Katyusha_moto: wheelie 5.9s, 60 pts
Speakers:
- AndreY_C65: react to Katyusha_moto's stunt
Write 1–2 lines.

### B12-022 · lobby: ru · mat: off
Map: Sawtooth (Medium 6), 220cc. 1:15 left.
Standings:
1. Den4ik: finished 0:20.58, 60 stunt pts
2. lolkek (human): finished 0:22.32, 2 crashes
3. artem_razr: finished 0:25.73, 5 crashes
4. Kolyan_K750: best 89%, 5 crashes
5. Мотобайкер (human): best 72%, 5 crashes, 250 stunt pts
6. КоТэ (human): best 54%, 1 crash
Events: lolkek restarted · Den4ik restarted · Den4ik set a new track record: 0:20.58 (old record 0:21.23)
Speakers:
- artem_razr: react to Den4ik's record
Write 1–2 lines.

### B12-023 · lobby: ru · mat: off
Map: Ninety Nine (Medium 10), 325cc. 0:40 left.
Standings:
1. Katyusha_moto: finished 0:18.38, 1 crash, 250 stunt pts
2. AndreY_C65: finished 0:19.29
3. Kolyan_K750: finished 0:20.30, 8 crashes, 120 stunt pts
4. Lena (human): best 38%, 8 crashes
5. Igor2010 (human): best 31%
Events: Igor2010 restarted · AndreY_C65 finished in 0:19.29 (personal best)
Speakers:
- Kolyan_K750: react to AndreY_C65's finish
Write 1–2 lines.

### B12-024 · lobby: ru · mat: on
Map: 100% (Pro 8), 220cc. 4:50 left.
Standings:
1. andrew (human): best 94%, 3 crashes
2. Lexa_W810: best 79%, 2 crashes
3. Sanya (human): best 69%, 5 crashes
4. Zhenek: best 43%, 1 crash, 60 stunt pts
5. Vitalik: best 41%, 2 crashes, 60 stunt pts
6. Dark_Knight (human): no run yet
Events: Zhenek crashed at 69% · Dark_Knight joined
Speakers:
- Lexa_W810: react to Dark_Knight joining
- Dark_Knight (human): may say hi
Write 1–2 lines.

### B12-025 · lobby: en · mat: off
Map: Abrupt (Pro 4), 220cc. 4:50 left.
Standings:
1. Chris_GD: no run yet, 60 stunt pts
2. Emz: no run yet, 60 stunt pts
3. JayRazr: no run yet
4. Marco (human): no run yet
5. mike_n73: no run yet
6. sk8r (human): no run yet, 120 stunt pts
Events: sk8r: air 5.2s + double flip · Marco restarted
Speakers:
- Emz: start teasing or challenging mike_n73 about the standings
- mike_n73: answer back
Write 2–4 lines.

### B12-026 · lobby: ru · mat: off
Map: Razor Ridge (Medium 7), 220cc. 1:40 left.
Standings:
1. Kolyan_K750: finished 0:35.99, 1 crash
2. DimON: best 45%, 2 crashes, 250 stunt pts
Speakers:
- Kolyan_K750: nothing is happening; say something idle (in character)
Write 1–3 lines.

### B12-027 · lobby: en · mat: on
Map: Ninety Nine (Medium 10), 175cc. 2:00 left.
Standings:
1. JayRazr: no run yet
2. Leo (human): no run yet
3. kev_modz: no run yet
4. mike_n73: no run yet
5. ollie (human): no run yet
6. xXTylerXx: no run yet
Events: new map: Ninety Nine (Medium 10, 175cc)
Speakers:
- JayRazr: react to the new map
Write 1–3 lines.

### B12-028 · lobby: ru · mat: off
Map: Sawtooth (Medium 6), 175cc. 4:00 left.
Standings:
1. Serega_N73: finished 0:50.74, 8 crashes
2. StaS_X: finished 1:00.63, 5 crashes
3. Vitalik: finished 1:00.77, 8 crashes
4. KirYxa: best 93%, 2 crashes, 250 stunt pts
5. NikitoS: best 48%, 8 crashes, 250 stunt pts
6. andrew (human): best 3%
Speakers:
- andrew (human): write first: teases the current leader
- KirYxa: reply to andrew
- Vitalik: maybe chime in
Write 2–5 lines.

### B12-029 · lobby: ru · mat: on
Map: Modesty (Medium 5), 175cc. 0:20 left.
Standings:
1. Serega_N73: finished 0:33.19, 60 stunt pts
2. Kostya (human): finished 0:36.66
3. Kolyan_K750: best 96%
4. IlyuhA: best 68%, 8 crashes
5. Lena (human): best 60%, 5 crashes
6. vovan_siemens: best 12%, 1 crash, 60 stunt pts
Events: Serega_N73 restarted · Serega_N73 set a new track record: 0:33.19 (old record 0:34.29)
Speakers:
- vovan_siemens: react to Serega_N73's record
- Kolyan_K750: maybe chime in
Write 1–3 lines.

### B12-030 · lobby: ru · mat: off
Map: Spikehops (Medium 8), 175cc. 3:20 left.
Standings:
1. Olezhka99: finished 0:46.05, 5 crashes, 60 stunt pts
2. xXx_Killer (human): best 94%, 60 stunt pts
3. SaNeK_2007: best 65%, 120 stunt pts
4. Mishanya: best 55%, 250 stunt pts
5. Mops (human): best 37%, 3 crashes, 120 stunt pts
Events: Mops: double flip + triple flip · xXx_Killer restarted · Olezhka99 finished in 0:46.05 (personal best)
Speakers:
- Olezhka99: react to your own finish
Write 1–2 lines.

### B12-031 · lobby: ru · mat: on
Map: Cliff (Easy 7), 220cc. 2:20 left.
Standings:
1. Temych: finished 0:22.16, 1 crash
2. Den4ik: finished 0:22.52, 5 crashes, 120 stunt pts
3. Kolyan_K750: finished 0:23.32
4. AndreY_C65: finished 0:24.79, 1 crash
5. Kostya (human): finished 0:25.54, 250 stunt pts
6. NikitoS: best 51%, 50 stunt pts
Events: Kolyan_K750 restarted · NikitoS: full flip, 50 pts
Speakers:
- Den4ik: react to NikitoS's stunt
Write 1–2 lines.

### B12-032 · lobby: ru · mat: off
Map: Slope (Easy 3), 100cc. 0:40 left.
Standings:
1. Serega_N73: finished 0:24.74, 1 crash, 250 stunt pts
2. Mishanya: finished 0:26.48, 2 crashes
3. Mops (human): finished 0:27.02, 5 crashes, 250 stunt pts
4. KirYxa: best 50%, 1 crash, 120 stunt pts
Events: Serega_N73 restarted · KirYxa crashed at 32% · Mishanya finished in 0:26.48 (personal best)
Speakers:
- KirYxa: react to Mishanya's finish
Write 1–2 lines.

### B12-033 · lobby: ru · mat: off
Map: Notch Intro (Easy 3), 325cc. Results screen.
Standings:
1. Roma_GD: finished 0:15.29, 8 crashes, 60 stunt pts
2. Lexa_W810: finished 0:15.60
3. DimON: finished 0:16.64, 1 crash, 250 stunt pts
4. Kolyan_K750: finished 0:17.61, 8 crashes
5. vovan_siemens: finished 0:18.86, 2 crashes
6. ProstoDima (human): best 52%, 1 crash, 120 stunt pts
Events: map over. Winner: Roma_GD; stunt winner: DimON (250 pts)
Speakers:
- DimON: react to the results (your place)
Write 1–2 lines.

### B12-034 · lobby: ru · mat: on
Map: Training day (Pro 9), 325cc. 1:15 left.
Standings:
1. IlyuhA: best 85%, 1 crash
2. ded_moroz (human): best 81%, 3 crashes, 120 stunt pts
3. SaNeK_2007: best 58%, 3 crashes, 60 stunt pts
4. lolkek (human): best 53%, 250 stunt pts
5. AndreY_C65: best 38%, 2 crashes, 120 stunt pts
6. Temych: best 36%, 3 crashes, 250 stunt pts
7. Belka (human): best 34%, 60 stunt pts
Events: IlyuhA: triple flip + wheelie 1.3s · SaNeK_2007 crashed at 10%
Speakers:
- Temych: nothing is happening; say something idle (in character)
Write 1–3 lines.

### B12-035 · lobby: ru · mat: off
Map: Spikeholes (Medium 2), 175cc. 1:40 left.
Standings:
1. Шумахер (human): finished 0:14.15, 1 crash
2. Den4ik: finished 0:15.63, 1 crash, 310 stunt pts
3. Serega_N73: finished 0:17.12, 3 crashes
4. MaksimKa: finished 0:17.57, 8 crashes
5. Vasyan (human): best 90%, 3 crashes, 60 stunt pts
6. Kolyan_K750: best 48%
Events: Kolyan_K750 crashed at 30% · Den4ik: full flip + triple flip + wheelie 4.1s, 190 pts
Speakers:
- Den4ik: react to your own stunt
- Serega_N73: maybe chime in
Write 1–3 lines.

### B12-036 · lobby: ru · mat: off
Map: 200% Finale (Pro 10), 100cc. 2:00 left.
Standings:
1. Belka (human): no run yet
2. DimON: no run yet
3. Katyusha_moto: no run yet
4. Kostya (human): no run yet
5. Lena (human): no run yet
6. MaksimKa: no run yet
7. Olezhka99: no run yet
Events: new map: 200% Finale (Pro 10, 100cc)
Speakers:
- MaksimKa: react to the new map
- Katyusha_moto: react to the new map
Write 1–3 lines.

### B12-037 · lobby: ru · mat: off
Map: Razor Ridge (Medium 7), 175cc. 4:00 left.
Standings:
1. Katyusha_moto: no run yet
2. Kolyan_K750: no run yet
3. StaS_X: no run yet
4. ded_moroz (human): no run yet
Events: new map: Razor Ridge (Medium 7, 175cc)
Speakers:
- StaS_X: react to the new map
Write 1–3 lines.

### B12-038 · lobby: ru · mat: off
Map: Cliff (Easy 7), 100cc. 1:15 left.
Standings:
1. Temych: finished 0:32.56, 1 crash, 60 stunt pts
2. Den4ik: finished 0:32.76, 8 crashes
3. Katyusha_moto: finished 0:33.87, 1 crash, 120 stunt pts
4. Igor2010 (human): finished 0:36.62, 3 crashes
5. andrew (human): best 94%
6. IlyuhA: best 79%
7. xXx_Killer (human): best 69%, 3 crashes, 120 stunt pts
Speakers:
- andrew (human): write first: asks whether the others are bots
- IlyuhA: reply to andrew
Write 2–4 lines.

### B12-039 · lobby: ru · mat: off
Map: Slope (Easy 3), 220cc. 4:00 left.
Standings:
1. Temych: finished 0:29.01, 1 crash, 120 stunt pts
2. Lexa_W810: best 64%, 2 crashes, 60 stunt pts
3. xXx_Killer (human): best 18%, 1 crash
Events: Lexa_W810 crashed at 46% (2nd crash this map)
Speakers:
- Temych: react to Lexa_W810's crash
Write 1–2 lines.

### B12-040 · lobby: ru · mat: off
Map: Spikeholes (Medium 2), 100cc. 1:00 left.
Standings:
1. DimON: best 73%
2. StaS_X: best 47%, 5 crashes
Events: DimON restarted · 60 seconds left
Speakers:
- DimON: react to time running out
Write 1–2 lines.

### B12-041 · lobby: ru · mat: off
Map: Undertaker (Pro 5), 175cc. 4:00 left.
Standings:
1. Kostya (human): finished 1:16.94, 3 crashes, 250 stunt pts
2. NikitoS: finished 1:20.98, 8 crashes, 250 stunt pts
3. Gosha_PRO: best 66%, 5 crashes, 250 stunt pts
4. IlyuhA: best 50%
5. xXx_Killer (human): best 12%, 8 crashes
6. Mishanya: best 5%, 2 crashes, 120 stunt pts
Events: Gosha_PRO crashed at 63%
Speakers:
- NikitoS: nothing is happening; say something idle (in character)
Write 1–3 lines.

### B12-042 · lobby: en · mat: off
Map: Trenches (Medium 10), 175cc. 3:00 left.
Standings:
1. DanTheMan: no run yet
2. noobmaster (human): no run yet
3. xXTylerXx: no run yet
Events: new map: Trenches (Medium 10, 175cc)
Speakers:
- DanTheMan: react to the new map
Write 1–3 lines.

### B12-043 · lobby: ru · mat: off
Map: Switchback (Medium 3), 100cc. 1:40 left.
Standings:
1. Vitalik: finished 0:21.09
2. StaS_X: best 36%, 2 crashes
Events: Vitalik finished in 0:21.09 (personal best)
Speakers:
- Vitalik: react to Vitalik's finish
- StaS_X: maybe chime in
Write 1–3 lines.

### B12-044 · lobby: en · mat: off
Map: Pillar (Medium 9), 100cc. 4:50 left.
Standings:
1. DanTheMan: finished 0:44.55, 5 crashes
2. xXTylerXx: finished 0:49.83, 1 crash, 320 stunt pts
3. JayRazr: finished 0:51.21, 5 crashes, 60 stunt pts
4. sammy_flip: best 36%, 2 crashes
Events: xXTylerXx: wheelie 6.0s, 70 pts
Speakers:
- xXTylerXx: react to your own stunt
Write 1–2 lines.

### B12-045 · lobby: en · mat: off
Map: Undertaker (Pro 5), 175cc. 2:50 left.
Standings:
1. JayRazr: finished 1:01.66, 5 crashes
2. mike_n73: best 97%, 1 crash
3. Tommo: best 83%, 120 stunt pts
4. nate_crash: best 55%, 8 crashes
5. DanTheMan: best 45%, 5 crashes
6. ninja_kid (human): best 16%, 3 crashes, 60 stunt pts
Events: mike_n73 crashed at 97% (1st crash this map)
Speakers:
- mike_n73: react to your own crash
Write 1–2 lines.

### B12-046 · lobby: ru · mat: off
Map: Seventy Five (Medium 1), 100cc. 2:00 left.
Standings:
1. Kolyan_K750: no run yet
2. Lexa_W810: no run yet
3. Olezhka99: no run yet
Events: new map: Seventy Five (Medium 1, 100cc)
Speakers:
- Kolyan_K750: react to the new map
Write 1–3 lines.

### B12-047 · lobby: en · mat: off
Map: Intro (Easy 1), 325cc. 4:00 left.
Standings:
1. xXTylerXx: finished 0:14.65, 3 crashes, 60 stunt pts
2. speedy (human): finished 0:17.87, 3 crashes, 60 stunt pts
3. Chris_GD: best 88%, 1 crash, 250 stunt pts
4. mike_n73: best 79%, 3 crashes
5. Finn (human): best 47%
6. JayRazr: best 41%, 1 crash
Events: JayRazr: wheelie 1.3s · xXTylerXx finished in 0:14.65 (personal best)
Speakers:
- xXTylerXx: react to your own finish
Write 1–2 lines.

### B12-048 · lobby: en · mat: off
Map: Stairway (Medium 8), 325cc. Results screen.
Standings:
1. nate_crash: finished 0:34.63, 1 crash
2. mike_n73: finished 0:39.75, 1 crash
3. benny: best 66%, 2 crashes
4. dirtbike99 (human): best 61%, 1 crash
5. JayRazr: best 54%, 2 crashes, 250 stunt pts
6. ninja_kid (human): best 35%, 60 stunt pts
7. Finn (human): best 5%, 5 crashes, 60 stunt pts
Events: JayRazr: air 4.0s + full flip · Finn crashed at 78%
Speakers:
- JayRazr: lull: bring up mods, track packs, skins, editors or phones
Write 1–3 lines.

### B12-049 · lobby: ru · mat: off
Map: Knolls (Easy 5), 100cc. 3:20 left.
Standings:
1. Vasyan (human): finished 0:10.78, 1 crash
2. Lena (human): best 93%, 8 crashes
3. DimON: best 83%, 250 stunt pts
4. Zhenek: best 83%, 3 crashes, 120 stunt pts
5. Serega_N73: best 48%
6. Gosha_PRO: best 29%, 120 stunt pts
Events: DimON: double flip · Zhenek crashed at 83% (3rd crash this map)
Speakers:
- Zhenek: react to your own crash
Write 1–2 lines.

### B12-050 · lobby: ru · mat: on
Map: Shorty (Easy 2), 175cc. 2:00 left.
Standings:
1. Igor2010 (human): no run yet
2. Katyusha_moto: no run yet
3. KirYxa: no run yet
4. Lexa_W810: no run yet
5. Mishanya: no run yet
6. vovan_siemens: no run yet
7. Тёма (human): no run yet
8. Шумахер (human): no run yet
Events: new map: Shorty (Easy 2, 175cc)
Speakers:
- Lexa_W810: react to the new map
Write 1–3 lines.

### B12-051 · lobby: ru · mat: on
Map: Needle Crest (Pro 3), 220cc. 4:00 left.
Standings:
1. SaNeK_2007: finished 0:43.93
2. player228 (human): finished 0:45.41, 3 crashes, 60 stunt pts
3. Zhenek: finished 0:46.70, 3 crashes
4. ghost_rider (human): best 83%, 2 crashes, 120 stunt pts
5. KirYxa: best 14%, 1 crash
Speakers:
- player228 (human): write first: brags about his own time
- SaNeK_2007: reply to player228
- Zhenek: maybe chime in
Write 2–5 lines.

### B12-052 · lobby: ru · mat: on
Map: Intro (Easy 1), 220cc. 0:40 left.
Standings:
1. Olezhka99: finished 0:19.29, 120 stunt pts
2. Vitalik: finished 0:20.26
3. NikitoS: best 48%
Events: Olezhka99 crashed at 12% · Vitalik restarted · Olezhka99 finished in 0:19.29 and took the lead from Vitalik
Speakers:
- Vitalik: react to Olezhka99's finish
- Vitalik: you just lost the lead; respond
Write 1–3 lines.

### B12-053 · lobby: ru · mat: off
Map: Seventy Five (Medium 1), 325cc. 1:15 left.
Standings:
1. Temych: finished 0:27.34, 5 crashes
2. andrew (human): best 95%
3. Мотобайкер (human): best 94%, 8 crashes, 250 stunt pts
4. Roma_GD: best 78%, 2 crashes, 120 stunt pts
5. Sanya (human): best 51%, 1 crash
Speakers:
- Roma_GD: lull: bring up mods, track packs, skins, editors or phones
- Temych: answer
Write 1–3 lines.

### B12-054 · lobby: ru · mat: on
Map: Indoor (Medium 1), 100cc. 2:50 left.
Standings:
1. KirYxa: finished 0:33.40, 1 crash, 120 stunt pts
2. DimON: finished 0:34.97, 1 crash
3. xXx_Killer (human): best 95%, 3 crashes, 60 stunt pts
4. Gosha_PRO: best 86%, 8 crashes, 60 stunt pts
5. Den4ik: best 43%, 2 crashes
6. Pashok: best 42%, 2 crashes
7. КоТэ (human): best 6%, 3 crashes
Events: DimON: wheelie 3.8s · Gosha_PRO: wheelie 5.8s + wheelie 5.6s + stoppy 4.3s · DimON finished in 0:38.46 and took the lead from KirYxa
Speakers:
- KirYxa: react to DimON's finish
- KirYxa: you just lost the lead; respond
Write 1–3 lines.

### B12-055 · lobby: en · mat: on
Map: Indoor (Medium 1), 175cc. 4:50 left.
Standings:
1. sk8r (human): finished 0:52.68, 3 crashes
2. kev_modz: finished 1:01.18, 2 crashes
3. mike_n73: best 41%
4. sammy_flip: best 20%, 5 crashes, 250 stunt pts
Events: mike_n73: stoppy 5.7s · sammy_flip crashed at 26% · sk8r finished in 0:52.68 (personal best)
Speakers:
- mike_n73: react to sk8r's finish
- sammy_flip: maybe chime in
- sk8r (human): may answer
Write 1–4 lines.

### B12-056 · lobby: en · mat: off
Map: Fifty Percent (Easy 10), 325cc. 2:20 left.
Standings:
1. sammy_flip: finished 0:09.01, 1 crash, 250 stunt pts
2. speedy (human): finished 0:09.50, 2 crashes, 120 stunt pts
3. ollie (human): finished 0:09.57, 1 crash, 250 stunt pts
4. mike_n73: finished 0:10.99
5. ghost (human): finished 0:11.70, 1 crash
6. JayRazr: best 88%, 5 crashes, 250 stunt pts
Events: mike_n73: wheelie 4.2s + air 3.2s · sammy_flip restarted · ollie finished in 0:09.57 (personal best)
Speakers:
- JayRazr: react to ollie's finish
- mike_n73: maybe chime in
Write 1–3 lines.

### B12-057 · lobby: ru · mat: off
Map: 200% Finale (Pro 10), 100cc. 1:40 left.
Standings:
1. Vitalik: finished 1:03.67, 5 crashes, 60 stunt pts
2. SaNeK_2007: best 97%, 5 crashes, 120 stunt pts
3. lolkek (human): best 70%
4. StaS_X: best 40%, 1 crash, 250 stunt pts
5. Den4ik: best 13%, 1 crash, 60 stunt pts
6. ghost_rider (human): no run yet
Events: Den4ik: wheelie 2.3s + stoppy 6.1s · StaS_X crashed at 69% · ghost_rider joined
Speakers:
- SaNeK_2007: react to ghost_rider joining
- ghost_rider (human): may say hi
Write 1–2 lines.

### B12-058 · lobby: ru · mat: on
Map: Intro (Easy 1), 100cc. Results screen.
Standings:
1. Mishanya: finished 0:21.92, 8 crashes, 120 stunt pts
2. Roma_GD: best 30%, 3 crashes
Events: Mishanya: wheelie 4.1s · Mishanya: stoppy 1.8s + full flip + wheelie 1.5s · map over. Winner: Mishanya; stunt winner: Mishanya (120 pts)
Speakers:
- Roma_GD: react to the results (your place)
Write 1–2 lines.

### B12-059 · lobby: ru · mat: off
Map: Tip top (Pro 2), 325cc. 2:50 left.
Standings:
1. IlyuhA: no run yet
2. Katyusha_moto: no run yet, 120 stunt pts
3. KirYxa: no run yet, 110 stunt pts
4. nastya_e398: no run yet
Events: KirYxa: full flip, 50 pts
Speakers:
- KirYxa: react to your own stunt
- IlyuhA: maybe chime in
Write 1–3 lines.

### B12-060 · lobby: en · mat: on
Map: Indoor (Medium 1), 100cc. 0:30 left.
Standings:
1. kev_modz: best 83%, 2 crashes, 250 stunt pts
2. nate_crash: best 81%, 120 stunt pts
3. mike_n73: best 50%, 5 crashes
4. bean (human): best 24%, 8 crashes, 250 stunt pts
Events: kev_modz crashed at 21% · 30 seconds left
Speakers:
- kev_modz: react to time running out
Write 1–2 lines.

## Output format

Reply with **one fenced code block** of JSON lines, one message per line, in situation order:

```jsonl
{"s": "B12-001", "who": "Kolyan_K750", "text": "ахахаха опять на 61%)))"}
{"s": "B12-001", "who": "DimON", "text": "шея как у жирафа уже"}
{"s": "B12-002", "who": "Vasyan", "text": "как прыгать на этой яме??"}
{"s": "B12-002", "who": "Lexa_W810", "text": "газ держи и назад наклон", "mat": false}
```

- `s` is the situation id, `who` the speaker exactly as listed, `text` the message.
- Add `"mat": true` on any line with profanity (only possible in `mat: on` situations).
- Cover **every** situation, 1–4 lines each (the hint says how many). No commentary outside the
  code block.
- If you run out of space, stop after a complete situation; I will reply "continue" and you
  carry on from the next situation id, in the same format.
