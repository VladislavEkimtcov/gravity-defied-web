# Chat lines for race-lobby kids: batch 19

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

- а скока треков будет???
- на уроке
- хорошая грава
- Я могу быть тестером
- А что, игру удалили из плеймаркета ? не могу найти
- Респект!!! :)
- Дайте пожалуйста самую новую гравити
- Я незнал просто что писать
- А трудно её (игру) делать?
- аццкий типчег))))
- Извиняюсь за флуд
- разгон можно вниз перенести, но все равно неудобно ну, как в оригинале
- Всем СПАСИБО :pasibo:
- Я пробовал, у меня нифига не вышло! :(
- У меня на запускается :'( :'( :'( :'(
- Создал я уровень, как его в игру вставить?
- Теперь хоть знаю, куда копать!
- Всё будет делаться под цвет сайта)))
- я проху сто лет назад прошла
- Кто нить слышал о графе в которой чувак бессмертный
- Так блядь, в гравити можно было мотоцикл менять?!
- WOW это круто)))
- А первый город совершенно не тормозит.
- люди как прога для создование гравы называеться?
- и по прежнему глухо.....
- В первой главное исполнить все трюки и уложиться в ремя, а во гравити д главное доехать)))
- no Не катиТ no
- я задом прошёл)) но мона и передом, прост сальтухи делать и всё))
- нужно быть заригённым на сайте!
- чет у меня нескачиваеться прост пустая страница открываеться :'(
- кардан !
- Если стормозить, то хоть и зацепился за край, но уже не заберешься.
- Угарнул с твоей истории так, что, пока ел бутерброд с сахаром, выдохом из носа сдул сахар с бутера прямо на клаву
- а как cracle проходить?
- У меня пашет но не сохраняет( бред какойто все правильно ставил(( почему не работает сохраниние?
- Paint подойдет???
- А какие у тебя в папке файлы?
- Надо было чёто разархивировать, потом заархивировать обратно в один файл формата jar но я в этом вообще не тычу.
- здесь почти все моди:
- Как предпоследний уровень в про проийти?
- да косяки то бывают а вот триал агаин кто побьет?
- быстро надоела
- Вот на этом сайте можно скачать паки уровней старого Gravity Defied в формате для андроида.
- норм ;)
- потенциал у игры есть. удалять точно не буду, жду обновлений
- Какая именно игра?
- Тупо в эмулятор джава версия вшитаНет, это настоящий порт.
- Вышла чистая страница
- mad :'( nea
- Hi guys, nice to have this site to exchange the products of a thousand hours.
- netu faila yad scare
- Holy crap this is amazing!
- :o :o :o :o :o
- I dont c the point with it but ok...
- if you want the full version...
- haha i think a new record too.. ty for doing the table man!
- a kak zakachat?) :D
- Runs flawlessly, great ui, touchable menu elements and MODS TO DOWNLOAD!
- What do you think about this (almost finished) game?
- da da igra soper molodetz
- Then you should be able to land on to the second pillar in a nice vay, enough to gain speed for the incoming jump.
- :o :o :o :o :o :o :o :o

## Situations

### B19-001 · lobby: ru · mat: off
Map: Double Dip (Easy 7), 100cc. 2:00 left.
Standings:
1. AndreY_C65: no run yet
2. Kolyan_K750: no run yet
3. MaksimKa: no run yet
4. Roma_GD: no run yet
5. StaS_X: no run yet
6. Мотобайкер (human): no run yet
Events: new map: Double Dip (Easy 7, 100cc)
Speakers:
- StaS_X: react to the new map
Write 1–3 lines.

### B19-002 · lobby: en · mat: off
Map: Ninety Nine (Medium 10), 220cc. 2:50 left.
Standings:
1. sk8r (human): best 93%, 8 crashes, 120 stunt pts
2. Chris_GD: best 80%, 8 crashes, 120 stunt pts
3. liam_w810: best 77%, 3 crashes
4. kid_flash (human): best 69%, 1 crash, 120 stunt pts
5. nate_crash: best 40%, 3 crashes, 250 stunt pts
6. Emz: best 23%, 5 crashes, 120 stunt pts
Events: nate_crash crashed at 38% (3rd crash this map)
Speakers:
- liam_w810: react to nate_crash's crash
Write 1–2 lines.

### B19-003 · lobby: ru · mat: on
Map: Liberty (Pro 6), 100cc. 4:50 left.
Standings:
1. IlyuhA: best 69%, 5 crashes, 110 stunt pts
2. Vitalik: best 68%, 1 crash, 250 stunt pts
3. ded_moroz (human): best 62%, 250 stunt pts
4. Lexa_W810: best 24%, 8 crashes
Events: Lexa_W810 restarted · ded_moroz: air 4.2s · IlyuhA: stoppy 6.3s + wheelie 3.7s, 110 pts
Speakers:
- Lexa_W810: react to IlyuhA's stunt
- Vitalik: maybe chime in
Write 1–3 lines.

### B19-004 · lobby: ru · mat: on
Map: 100% Redux (Pro 1), 100cc. 4:00 left.
Standings:
1. Kolyan_K750: finished 1:14.46, 2 crashes
2. Mishanya: finished 1:15.66, 60 stunt pts
3. Katyusha_moto: best 71%, 3 crashes
Events: Mishanya: air 2.8s · Kolyan_K750 crashed at 74% (2nd crash this map)
Speakers:
- Kolyan_K750: react to your own crash
Write 1–2 lines.

### B19-005 · lobby: ru · mat: on
Map: Sawtooth (Medium 6), 220cc. 4:50 left.
Standings:
1. MaksimKa: finished 0:36.49, 1 crash, 60 stunt pts
2. Zhenek: finished 0:37.16, 2 crashes
3. Serega_N73: best 97%, 1 crash
4. Katyusha_moto: best 57%, 1 crash
5. Gosha_PRO: best 46%, 1 crash, 120 stunt pts
6. КоТэ (human): best 44%, 1 crash
7. Шумахер (human): best 14%, 1 crash, 120 stunt pts
Events: Шумахер crashed at 19%
Speakers:
- Шумахер (human): write first: asks whether the others are bots
- Serega_N73: reply to Шумахер
- Katyusha_moto: maybe chime in
Write 2–5 lines.

### B19-006 · lobby: ru · mat: on
Map: Original (Easy 9), 175cc. 2:50 left.
Standings:
1. artem_razr: finished 0:09.70, 1 crash, 60 stunt pts
2. Mops (human): finished 0:09.83, 3 crashes, 250 stunt pts
3. Katyusha_moto: best 82%, 1 crash, 60 stunt pts
4. ghost_rider (human): best 25%, 8 crashes, 60 stunt pts
5. Mishanya: best 24%, 5 crashes
Events: Mops: full flip + triple flip · Mops finished in 0:09.83 (personal best)
Speakers:
- Mishanya: react to Mops's finish
- Katyusha_moto: maybe chime in
Write 1–3 lines.

### B19-007 · lobby: ru · mat: off
Map: Intro (Easy 1), 100cc. 4:50 left.
Standings:
1. MaksimKa: finished 0:22.69, 2 crashes, 250 stunt pts
2. Kolyan_K750: finished 0:23.31, 5 crashes
3. Temych: best 61%, 3 crashes, 60 stunt pts
4. nastya_e398: best 32%, 1 crash
5. KirYxa: best 28%, 5 crashes
Events: MaksimKa: air 5.2s + air 4.8s + stoppy 2.8s · Temych: wheelie 2.9s + air 1.2s · MaksimKa finished in 0:22.69 and took the lead from Kolyan_K750
Speakers:
- Kolyan_K750: react to MaksimKa's finish
- Kolyan_K750: you just lost the lead; respond
Write 1–3 lines.

### B19-008 · lobby: ru · mat: off
Map: Cliff (Easy 7), 325cc. 4:50 left.
Standings:
1. IlyuhA: finished 0:06.62, 8 crashes, 60 stunt pts
2. Vitalik: best 73%, 5 crashes, 250 stunt pts
3. Kolyan_K750: best 33%, 5 crashes, 250 stunt pts
Events: Vitalik: wheelie 1.5s · Kolyan_K750 restarted
Speakers:
- Vitalik: nothing is happening; say something idle (in character)
Write 1–3 lines.

### B19-009 · lobby: ru · mat: off
Map: Split Crevice (Medium 2), 175cc. 4:50 left.
Standings:
1. IlyuhA: finished 0:11.77, 2 crashes
2. MaksimKa: finished 0:16.35, 1 crash
3. Mishanya: best 79%, 2 crashes
4. Pashok: best 14%, 3 crashes, 120 stunt pts
Events: IlyuhA restarted · IlyuhA finished in 0:11.77 (personal best)
Speakers:
- IlyuhA: react to your own finish
- MaksimKa: maybe chime in
Write 1–3 lines.

### B19-010 · lobby: ru · mat: off
Map: 100% (Pro 8), 100cc. 0:30 left.
Standings:
1. StaS_X: finished 0:36.13
2. Belka (human): finished 0:37.57, 3 crashes
3. vovan_siemens: best 92%
4. Katyusha_moto: best 68%, 1 crash
5. andrew (human): best 50%, 3 crashes
6. Mishanya: best 48%, 1 crash, 120 stunt pts
7. Vitalik: best 26%, 3 crashes, 250 stunt pts
Events: andrew: full flip + stoppy 5.1s · 30 seconds left
Speakers:
- StaS_X: react to time running out
Write 1–2 lines.

### B19-011 · lobby: ru · mat: on
Map: Deep (Easy 6), 100cc. 1:15 left.
Standings:
1. Vitalik: finished 0:10.32, 1 crash
2. Kolyan_K750: finished 0:10.72, 2 crashes
3. Ruslan (human): finished 0:11.24, 120 stunt pts
4. NikitoS: finished 0:11.31, 1 crash
5. lolkek (human): best 70%, 60 stunt pts
6. ghost_rider (human): best 39%, 3 crashes
Events: ghost_rider: air 5.4s + wheelie 6.4s + stoppy 2.8s
Speakers:
- lolkek (human): write first: praises someone's ride
- NikitoS: reply to lolkek
- Vitalik: maybe chime in
Write 2–5 lines.

### B19-012 · lobby: ru · mat: off
Map: Hillclimb (Medium 4), 100cc. 3:20 left.
Standings:
1. lolkek (human): best 96%, 3 crashes
2. nastya_e398: best 95%, 1 crash, 250 stunt pts
3. StaS_X: best 87%, 60 stunt pts
4. AndreY_C65: best 76%, 1 crash, 250 stunt pts
5. artem_razr: best 14%, 3 crashes
Speakers:
- lolkek (human): write first: says hi to everyone
- AndreY_C65: reply to lolkek
- StaS_X: maybe chime in
Write 2–5 lines.

### B19-013 · lobby: ru · mat: off
Map: Ledge Hook (Medium 4), 175cc. 0:20 left.
Standings:
1. Gosha_PRO: best 76%, 1 crash
2. Den4ik: no run yet, 120 stunt pts
3. Lexa_W810: no run yet, 60 stunt pts
4. Roma_GD: no run yet, 120 stunt pts
Events: Roma_GD crashed at 60% · Den4ik restarted · Gosha_PRO crashed at 76% (1st crash this map)
Speakers:
- Roma_GD: react to Gosha_PRO's crash
- Lexa_W810: maybe chime in
Write 1–3 lines.

### B19-014 · lobby: ru · mat: off
Map: Switchback (Medium 3), 100cc. 1:40 left.
Standings:
1. Igor2010 (human): finished 0:39.19, 1 crash, 120 stunt pts
2. Sanya (human): finished 0:40.58, 3 crashes, 60 stunt pts
3. ded_moroz (human): finished 0:44.16, 60 stunt pts
4. KirYxa: finished 0:51.10, 8 crashes, 120 stunt pts
5. AndreY_C65: best 90%, 1 crash
6. artem_razr: best 43%, 3 crashes
Events: Igor2010 finished in 0:39.19 and took the lead from Sanya
Speakers:
- artem_razr: react to Igor2010's finish
- AndreY_C65: maybe chime in
- Igor2010 (human): may answer
Write 1–4 lines.

### B19-015 · lobby: en · mat: off
Map: Original (Easy 9), 325cc. 3:20 left.
Standings:
1. Chris_GD: finished 0:11.34, 3 crashes
2. jake (human): finished 0:14.63, 8 crashes, 120 stunt pts
3. xXTylerXx: best 96%, 3 crashes, 250 stunt pts
4. liam_w810: best 93%, 5 crashes
5. sk8r (human): best 86%, 1 crash, 120 stunt pts
6. nate_crash: best 16%, 3 crashes, 60 stunt pts
7. kev_modz: best 5%
Events: Chris_GD crashed at 83%
Speakers:
- nate_crash: start teasing or challenging sk8r about the standings
- sk8r (human): answer back
Write 2–4 lines.

### B19-016 · lobby: en · mat: off
Map: Dantes Peak (Pro 3), 175cc. 1:15 left.
Standings:
1. Kayla (human): best 82%, 9 crashes
2. xXTylerXx: best 81%, 2 crashes, 250 stunt pts
3. kid_flash (human): best 76%
4. Chris_GD: best 73%, 1 crash
5. Emz: best 31%
6. nate_crash: best 24%, 1 crash
Events: Kayla crashed at 82% (9th crash this map)
Speakers:
- Emz: react to Kayla's crash
- xXTylerXx: maybe chime in
Write 1–3 lines.

### B19-017 · lobby: ru · mat: on
Map: Hillclimb (Medium 4), 220cc. 1:15 left.
Standings:
1. Belka (human): finished 0:29.11, 1 crash, 120 stunt pts
2. Kostya (human): best 73%, 2 crashes, 250 stunt pts
3. DimON: best 56%, 1 crash, 60 stunt pts
4. nastya_e398: best 11%, 1 crash, 60 stunt pts
5. StaS_X: best 8%, 5 crashes
6. Belka (human): no run yet
Events: nastya_e398 crashed at 65% · Belka joined
Speakers:
- DimON: react to Belka joining
- Belka (human): may say hi
Write 1–2 lines.

### B19-018 · lobby: ru · mat: on
Map: Abrupt (Pro 4), 175cc. Results screen.
Standings:
1. IlyuhA: finished 0:58.78, 2 crashes, 60 stunt pts
2. MaksimKa: best 47%, 5 crashes, 120 stunt pts
Events: IlyuhA: stoppy 2.0s · IlyuhA restarted
Speakers:
- MaksimKa: lull: bring up mods, track packs, skins, editors or phones
- IlyuhA: answer
Write 1–3 lines.

### B19-019 · lobby: en · mat: on
Map: 200% Finale (Pro 10), 175cc. 2:20 left.
Standings:
1. liam_w810: finished 0:50.07, 5 crashes
2. mike_n73: best 61%, 2 crashes
3. Chris_GD: best 44%, 1 crash, 250 stunt pts
Events: liam_w810 crashed at 18%
Speakers:
- liam_w810: nothing is happening; say something idle (in character)
- Chris_GD: maybe answer
Write 1–3 lines.

### B19-020 · lobby: en · mat: on
Map: Deep (Easy 6), 325cc. 2:20 left.
Standings:
1. Emz: finished 0:18.60, 1 crash, 120 stunt pts
2. Chris_GD: finished 0:19.37, 2 crashes, 120 stunt pts
3. mike_n73: finished 0:19.50
4. MaxPower (human): finished 0:23.34, 1 crash
5. jake (human): best 59%, 3 crashes, 120 stunt pts
6. sammy_flip: best 55%, 3 crashes
Events: MaxPower: stoppy 2.6s · Emz crashed at 74% (1st crash this map)
Speakers:
- Emz: react to your own crash
Write 1–2 lines.

### B19-021 · lobby: ru · mat: on
Map: Trial again (Pro 10), 100cc. 4:00 left.
Standings:
1. Temych: best 93%, 1 crash, 60 stunt pts
2. Katyusha_moto: best 58%, 60 stunt pts
3. Serega_N73: best 56%
4. xXx_Killer (human): best 37%, 250 stunt pts
5. Шумахер (human): best 36%
6. ProstoDima (human): best 23%, 1 crash, 120 stunt pts
Events: Шумахер restarted · Temych restarted
Speakers:
- Katyusha_moto: lull: bring up mods, track packs, skins, editors or phones
- Temych: answer
Write 1–3 lines.

### B19-022 · lobby: ru · mat: off
Map: Gauntlet 110 (Pro 9), 100cc. 3:20 left.
Standings:
1. Gosha_PRO: best 94%, 5 crashes, 250 stunt pts
2. Dark_Knight (human): best 90%
3. Den4ik: best 79%, 1 crash
4. IlyuhA: best 75%, 1 crash
5. Katyusha_moto: best 60%, 3 crashes, 120 stunt pts
6. vovan_siemens: best 53%, 2 crashes
Speakers:
- Dark_Knight (human): write first: says hi to everyone
- vovan_siemens: reply to Dark_Knight
Write 2–4 lines.

### B19-023 · lobby: ru · mat: on
Map: Razor Ridge (Medium 7), 175cc. 0:20 left.
Standings:
1. Vitalik: finished 0:44.72, 5 crashes
2. ProstoDima (human): finished 0:46.74, 5 crashes, 60 stunt pts
3. Temych: finished 0:48.28, 8 crashes, 60 stunt pts
4. SaNeK_2007: best 88%
5. ghost_rider (human): best 69%, 120 stunt pts
6. Mishanya: best 8%, 5 crashes
Events: SaNeK_2007 crashed at 85% · Mishanya: triple flip
Speakers:
- Mishanya: start teasing or challenging Vitalik about the standings
- Vitalik: answer back
Write 2–4 lines.

### B19-024 · lobby: ru · mat: off
Map: Abrupt (Pro 4), 175cc. 3:20 left.
Standings:
1. SaNeK_2007: best 89%, 120 stunt pts
2. Gosha_PRO: best 85%, 1 crash, 60 stunt pts
3. ded_moroz (human): best 56%, 1 crash
4. Olezhka99: best 39%, 1 crash
5. AndreY_C65: best 36%, 3 crashes, 290 stunt pts
6. Kolyan_K750: best 35%, 1 crash, 120 stunt pts
7. player228 (human): best 11%, 1 crash, 120 stunt pts
Events: Gosha_PRO restarted · AndreY_C65: wheelie 3.9s, 40 pts · Stunt of the Minute: AndreY_C65 — wheelie 3.9s, 40 pts
Speakers:
- AndreY_C65: react to your own stunt
- Kolyan_K750: maybe chime in
Write 1–3 lines.

### B19-025 · lobby: ru · mat: off
Map: Knolls (Easy 5), 175cc. Results screen.
Standings:
1. NikitoS: best 73%, 3 crashes
2. Lexa_W810: best 31%, 5 crashes
3. Gosha_PRO: best 5%, 3 crashes
Events: Lexa_W810 crashed at 84% · NikitoS crashed at 53%
Speakers:
- Lexa_W810: lull: bring up mods, track packs, skins, editors or phones
Write 1–3 lines.

### B19-026 · lobby: ru · mat: off
Map: Shorty (Easy 2), 175cc. 4:00 left.
Standings:
1. MaksimKa: finished 0:28.26, 60 stunt pts
2. Kostya (human): finished 0:31.34, 2 crashes, 60 stunt pts
3. ProstoDima (human): finished 0:31.57, 120 stunt pts
4. lolkek (human): best 85%, 2 crashes
5. Serega_N73: best 77%
6. StaS_X: best 62%, 8 crashes, 60 stunt pts
Events: ProstoDima restarted · Serega_N73 crashed at 78%
Speakers:
- lolkek (human): write first: complains (the map is too hard, lag, his bike flips over)
- MaksimKa: reply to lolkek
- Serega_N73: maybe chime in
Write 2–5 lines.

### B19-027 · lobby: en · mat: off
Map: Tip top (Pro 2), 100cc. 4:50 left.
Standings:
1. mike_n73: finished 0:54.65, 1 crash, 250 stunt pts
2. DanTheMan: best 94%, 2 crashes, 250 stunt pts
3. benny: best 52%, 1 crash, 60 stunt pts
Events: DanTheMan crashed at 83% · DanTheMan crashed at 83% (2nd crash this map)
Speakers:
- DanTheMan: react to DanTheMan's crash
- benny: maybe chime in
Write 1–3 lines.

### B19-028 · lobby: ru · mat: off
Map: Razor Ridge (Medium 7), 175cc. Results screen.
Standings:
1. Temych: finished 0:12.23, 120 stunt pts
2. Dark_Knight (human): finished 0:13.73, 2 crashes
3. Katyusha_moto: finished 0:14.86, 1 crash, 120 stunt pts
4. Vasyan (human): finished 0:15.84, 1 crash, 250 stunt pts
5. KirYxa: best 74%, 2 crashes
Events: Temych crashed at 11% · map over. Winner: Temych; stunt winner: Vasyan (250 pts)
Speakers:
- Katyusha_moto: react to the results (your place)
- KirYxa: react to the results (your place)
- Temych: react to the results (your place)
Write 1–4 lines.

### B19-029 · lobby: ru · mat: off
Map: Crackle (Easy 4), 175cc. Results screen.
Standings:
1. Kolyan_K750: finished 0:21.43, 1 crash
2. Gosha_PRO: finished 0:22.96, 2 crashes
3. StaS_X: finished 0:23.02, 1 crash
4. Serega_N73: finished 0:24.98, 60 stunt pts
5. Шумахер (human): finished 0:27.26, 8 crashes
6. Pashok: best 66%, 2 crashes
Events: map over. Winner: Kolyan_K750; stunt winner: Serega_N73 (60 pts)
Speakers:
- Serega_N73: react to the results (your place)
- Gosha_PRO: react to the results (your place)
- Kolyan_K750: react to the results (your place)
Write 1–4 lines.

### B19-030 · lobby: ru · mat: off
Map: Apex Assault (Pro 8), 220cc. 1:15 left.
Standings:
1. Mishanya: finished 0:24.05, 2 crashes, 250 stunt pts
2. ProstoDima (human): best 91%, 5 crashes, 250 stunt pts
3. lolkek (human): best 88%, 2 crashes
4. xXx_Killer (human): best 72%, 1 crash, 250 stunt pts
5. Kolyan_K750: best 71%, 2 crashes, 120 stunt pts
6. AndreY_C65: best 12%, 2 crashes, 60 stunt pts
Events: lolkek crashed at 88% (2nd crash this map)
Speakers:
- Mishanya: react to lolkek's crash
Write 1–2 lines.

### B19-031 · lobby: ru · mat: off
Map: First Percent (Easy 1), 175cc. 1:40 left.
Standings:
1. Den4ik: finished 0:29.55, 8 crashes
2. nastya_e398: finished 0:32.18, 5 crashes, 60 stunt pts
3. Serega_N73: best 32%, 6 crashes
Events: Den4ik restarted · Serega_N73 restarted · Serega_N73 crashed at 26% (6th crash this map)
Speakers:
- nastya_e398: react to Serega_N73's crash
- Den4ik: maybe chime in
Write 1–3 lines.

### B19-032 · lobby: en · mat: on
Map: Dantes Peak (Pro 3), 100cc. 0:20 left.
Standings:
1. Tommo: best 91%
2. Leo (human): best 67%, 5 crashes, 60 stunt pts
3. nate_crash: best 12%, 5 crashes, 120 stunt pts
4. benny: best 11%, 5 crashes
5. ninja_kid (human): best 11%, 1 crash
Events: Leo crashed at 72%
Speakers:
- Leo (human): write first: asks Tommo something directly, by name
- Tommo: reply to Leo
Write 2–4 lines.

### B19-033 · lobby: ru · mat: off
Map: Notch Intro (Easy 3), 100cc. 1:15 left.
Standings:
1. andrew (human): finished 0:21.63
2. NikitoS: finished 0:24.33, 8 crashes
3. Vitalik: best 83%, 3 crashes
4. Serega_N73: best 55%, 2 crashes
5. Kolyan_K750: best 10%, 1 crash, 60 stunt pts
Events: andrew: stoppy 6.2s + stoppy 3.3s
Speakers:
- andrew (human): write first: writes in the other language (English in a Russian lobby or Russian in an English one)
- Serega_N73: reply to andrew
- Kolyan_K750: maybe chime in
Write 2–5 lines.

### B19-034 · lobby: en · mat: off
Map: Dantes Peak (Pro 3), 100cc. 0:20 left.
Standings:
1. mike_n73: finished 1:07.40, 1 crash
2. xXTylerXx: best 79%, 1 crash, 120 stunt pts
3. jess (human): best 53%
4. noobmaster (human): best 7%, 1 crash
Speakers:
- noobmaster (human): write first: writes in the other language (English in a Russian lobby or Russian in an English one)
- mike_n73: reply to noobmaster
- xXTylerXx: maybe chime in
Write 2–5 lines.

### B19-035 · lobby: ru · mat: off
Map: Ninety Nine (Medium 10), 325cc. 2:50 left.
Standings:
1. Ruslan (human): finished 0:14.15, 1 crash, 250 stunt pts
2. StaS_X: finished 0:16.15, 60 stunt pts
3. nastya_e398: finished 0:17.91
4. Olezhka99: finished 0:18.53, 3 crashes, 60 stunt pts
5. Katyusha_moto: best 71%, 3 crashes, 250 stunt pts
6. artem_razr: best 68%, 3 crashes
Events: artem_razr crashed at 64% (3rd crash this map)
Speakers:
- Katyusha_moto: react to artem_razr's crash
- StaS_X: maybe chime in
Write 1–3 lines.

### B19-036 · lobby: ru · mat: off
Map: Intense (Pro 7), 100cc. 0:20 left.
Standings:
1. MaksimKa: finished 1:13.17, 8 crashes
2. xXx_Killer (human): best 78%
3. DimON: best 62%
4. Kolyan_K750: best 31%, 3 crashes
Events: Kolyan_K750 crashed at 70% · MaksimKa finished in 1:13.17 (personal best)
Speakers:
- DimON: react to MaksimKa's finish
- Kolyan_K750: maybe chime in
Write 1–3 lines.

### B19-037 · lobby: ru · mat: off
Map: Pillar (Medium 9), 325cc. 1:40 left.
Standings:
1. ProstoDima (human): finished 0:18.99, 1 crash
2. Vitalik: finished 0:19.48, 1 crash, 250 stunt pts
3. Mishanya: finished 0:20.02, 1 crash, 120 stunt pts
4. Mops (human): best 69%, 1 crash
5. КоТэ (human): best 57%, 2 crashes
Events: Mops restarted · КоТэ crashed at 57% (2nd crash this map)
Speakers:
- Mishanya: react to КоТэ's crash
- Vitalik: maybe chime in
Write 1–3 lines.

### B19-038 · lobby: ru · mat: off
Map: Spikehops (Medium 8), 220cc. 2:20 left.
Standings:
1. NikitoS: finished 0:33.65, 60 stunt pts
2. Temych: finished 0:33.97, 5 crashes
3. Dark_Knight (human): best 44%
Events: Temych finished in 0:33.97 and took the lead from NikitoS
Speakers:
- NikitoS: react to Temych's finish
- NikitoS: you just lost the lead; respond
Write 1–3 lines.

### B19-039 · lobby: en · mat: on
Map: Gravity Well (Pro 6), 325cc. 3:20 left.
Standings:
1. liam_w810: finished 0:25.89, 2 crashes
2. xXTylerXx: finished 0:26.33, 1 crash
3. mike_n73: best 37%
Events: liam_w810: double flip + double flip + stoppy 1.8s · liam_w810 crashed at 94% · liam_w810 crashed at 49% (2nd crash this map)
Speakers:
- mike_n73: react to liam_w810's crash
Write 1–2 lines.

### B19-040 · lobby: ru · mat: on
Map: Sawtooth (Medium 6), 175cc. 0:40 left.
Standings:
1. Serega_N73: finished 0:49.78, 2 crashes, 60 stunt pts
2. Mops (human): finished 0:51.47, 2 crashes, 250 stunt pts
3. ghost_rider (human): best 96%, 1 crash, 60 stunt pts
4. MaksimKa: best 86%
5. vovan_siemens: best 19%
Events: ghost_rider crashed at 8% · vovan_siemens crashed at 63% · Mops crashed at 40% (2nd crash this map)
Speakers:
- MaksimKa: react to Mops's crash
Write 1–2 lines.

### B19-041 · lobby: ru · mat: on
Map: Savvy (Easy 10), 100cc. 1:00 left.
Standings:
1. StaS_X: finished 0:12.57, 1 crash, 250 stunt pts
2. KirYxa: finished 0:13.30, 1 crash
3. ghost_rider (human): finished 0:13.37, 250 stunt pts
4. artem_razr: finished 0:16.36, 8 crashes, 60 stunt pts
5. Тёма (human): finished 0:16.45, 3 crashes
6. ded_moroz (human): finished 0:16.49, 2 crashes, 120 stunt pts
Events: 60 seconds left
Speakers:
- artem_razr: react to time running out
Write 1–2 lines.

### B19-042 · lobby: ru · mat: off
Map: Gravity Well (Pro 6), 325cc. 0:40 left.
Standings:
1. nastya_e398: best 82%, 1 crash
2. Vasyan (human): best 78%, 2 crashes
3. MaksimKa: best 72%, 2 crashes
4. Temych: best 35%, 6 crashes
5. Serega_N73: best 34%, 1 crash
6. Kolyan_K750: best 28%, 3 crashes, 60 stunt pts
Events: Temych crashed at 35% (6th crash this map)
Speakers:
- MaksimKa: react to Temych's crash
Write 1–2 lines.

### B19-043 · lobby: en · mat: on
Map: Intro (Easy 1), 175cc. 0:20 left.
Standings:
1. liam_w810: best 88%, 5 crashes
2. Emz: best 73%, 5 crashes
3. noobmaster (human): best 57%
4. benny: best 38%, 2 crashes
5. sammy_flip: best 27%
Events: noobmaster: air 1.4s + stoppy 2.6s + triple flip
Speakers:
- noobmaster (human): write first: asks Emz something directly, by name
- Emz: reply to noobmaster
- benny: maybe chime in
Write 2–5 lines.

### B19-044 · lobby: ru · mat: off
Map: Downhill (Medium 3), 220cc. 4:50 left.
Standings:
1. Lexa_W810: finished 0:15.55, 5 crashes
2. Roma_GD: best 93%, 60 stunt pts
3. Kostya (human): best 84%, 2 crashes
4. vovan_siemens: best 49%, 1 crash
5. AndreY_C65: best 46%, 1 crash
6. Pashok: best 26%, 8 crashes, 250 stunt pts
Events: AndreY_C65 restarted · Kostya restarted
Speakers:
- vovan_siemens: start teasing or challenging AndreY_C65 about the standings
- AndreY_C65: answer back
Write 2–4 lines.

### B19-045 · lobby: ru · mat: on
Map: Downhill (Medium 3), 220cc. 0:20 left.
Standings:
1. NikitoS: best 61%
2. Katyusha_moto: best 42%
3. Kolyan_K750: best 33%, 60 stunt pts
4. lolkek (human): best 20%, 1 crash, 60 stunt pts
Events: Kolyan_K750 crashed at 49%
Speakers:
- Kolyan_K750: start teasing or challenging Katyusha_moto about the standings
- Katyusha_moto: answer back
Write 2–4 lines.

### B19-046 · lobby: en · mat: off
Map: Hole (Easy 8), 100cc. 1:40 left.
Standings:
1. mike_n73: finished 0:30.43
2. zoe (human): finished 0:34.70, 60 stunt pts
3. kev_modz: best 78%, 8 crashes, 220 stunt pts
4. MaxPower (human): best 77%, 1 crash, 250 stunt pts
5. Chris_GD: best 69%, 2 crashes, 60 stunt pts
6. ghost (human): best 57%, 3 crashes
7. nate_crash: best 37%, 3 crashes
Events: nate_crash: stoppy 2.4s · kev_modz: wheelie 2.8s + double flip, 100 pts
Speakers:
- mike_n73: react to kev_modz's stunt
- Chris_GD: maybe chime in
Write 1–3 lines.

### B19-047 · lobby: ru · mat: off
Map: 200% Finale (Pro 10), 175cc. 1:40 left.
Standings:
1. lolkek (human): finished 0:41.20, 2 crashes
2. Mops (human): finished 0:42.34, 3 crashes
3. КоТэ (human): best 97%, 9 crashes
4. Lexa_W810: best 62%, 60 stunt pts
5. Zhenek: best 33%, 1 crash, 120 stunt pts
Events: КоТэ crashed at 69% (9th crash this map)
Speakers:
- Lexa_W810: react to КоТэ's crash
- Zhenek: maybe chime in
Write 1–3 lines.

### B19-048 · lobby: en · mat: off
Map: Stairway (Medium 8), 220cc. 1:15 left.
Standings:
1. Leo (human): finished 0:30.68, 1 crash, 60 stunt pts
2. xXTylerXx: finished 0:35.42, 5 crashes, 250 stunt pts
3. JayRazr: best 91%, 3 crashes
4. bruh (human): best 83%, 5 crashes, 120 stunt pts
5. dirtbike99 (human): best 71%, 2 crashes
6. sk8r (human): no run yet
Events: bruh crashed at 57% · sk8r joined
Speakers:
- xXTylerXx: react to sk8r joining
- sk8r (human): may say hi
Write 1–2 lines.

### B19-049 · lobby: ru · mat: off
Map: Skyline 100 (Pro 2), 175cc. 5:00 left.
Standings:
1. Belka (human): no run yet
2. Gosha_PRO: no run yet
3. Zhenek: no run yet
4. player228 (human): no run yet
5. Шумахер (human): no run yet
Events: new map: Skyline 100 (Pro 2, 175cc)
Speakers:
- Zhenek: react to the new map
Write 1–3 lines.

### B19-050 · lobby: ru · mat: on
Map: Needle Crest (Pro 3), 220cc. 4:50 left.
Standings:
1. MaksimKa: best 67%
2. Gosha_PRO: best 40%, 120 stunt pts
3. ded_moroz (human): best 7%, 8 crashes
Events: ded_moroz restarted · MaksimKa restarted · Gosha_PRO: wheelie 2.7s + triple flip, 120 pts
Speakers:
- Gosha_PRO: react to your own stunt
- MaksimKa: maybe chime in
Write 1–3 lines.

### B19-051 · lobby: en · mat: off
Map: Ninety Nine (Medium 10), 325cc. 3:20 left.
Standings:
1. JayRazr: finished 0:25.72, 3 crashes
2. bruh (human): finished 0:26.15, 2 crashes
3. DanTheMan: finished 0:27.61, 1 crash
4. xXTylerXx: finished 0:28.55, 5 crashes
5. Emz: best 83%, 1 crash
6. ghost (human): best 53%, 1 crash
Events: JayRazr finished in 0:25.72 and took the lead from bruh
Speakers:
- DanTheMan: react to JayRazr's finish
- Emz: maybe chime in
Write 1–3 lines.

### B19-052 · lobby: en · mat: on
Map: Split Crevice (Medium 2), 325cc. 4:50 left.
Standings:
1. JayRazr: finished 0:20.52, 1 crash, 120 stunt pts
2. kev_modz: best 64%, 5 crashes, 60 stunt pts
3. Ryan (human): best 38%, 3 crashes, 120 stunt pts
Events: JayRazr restarted · kev_modz: stoppy 3.0s + full flip + full flip · jess left
Speakers:
- JayRazr: react to jess leaving
Write 1–2 lines.

### B19-053 · lobby: en · mat: on
Map: Knolls (Easy 5), 325cc. 0:20 left.
Standings:
1. Tommo: best 46%, 1 crash, 250 stunt pts
2. sammy_flip: best 38%, 5 crashes, 120 stunt pts
3. zoe (human): best 33%, 2 crashes
4. Chris_GD: best 10%, 2 crashes
Events: Tommo: stoppy 4.8s + air 3.2s + stoppy 2.7s
Speakers:
- zoe (human): write first: asks Chris_GD something directly, by name
- Chris_GD: reply to zoe
- sammy_flip: maybe chime in
Write 2–5 lines.

### B19-054 · lobby: ru · mat: off
Map: Liberty (Pro 6), 220cc. 4:00 left.
Standings:
1. DimON: best 85%, 1 crash, 120 stunt pts
2. Kostya (human): best 85%, 250 stunt pts
3. Мотобайкер (human): best 80%, 3 crashes, 250 stunt pts
4. SaNeK_2007: best 64%, 8 crashes, 250 stunt pts
5. Zhenek: best 9%, 1 crash
6. Gosha_PRO: best 6%, 8 crashes
Speakers:
- Gosha_PRO: nothing is happening; say something idle (in character)
- Zhenek: maybe answer
Write 1–3 lines.

### B19-055 · lobby: ru · mat: on
Map: Tip top (Pro 2), 100cc. 0:40 left.
Standings:
1. vovan_siemens: finished 0:59.51, 1 crash, 60 stunt pts
2. xXx_Killer (human): finished 1:08.54
3. Ruslan (human): best 60%, 2 crashes
4. Lexa_W810: best 31%, 3 crashes
Events: Ruslan: full flip + wheelie 2.6s · vovan_siemens finished in 0:59.51 (personal best)
Speakers:
- vovan_siemens: react to your own finish
Write 1–2 lines.

### B19-056 · lobby: ru · mat: off
Map: Blocks (Medium 6), 220cc. 2:20 left.
Standings:
1. Igor2010 (human): finished 0:16.91, 5 crashes
2. Temych: finished 0:18.05, 250 stunt pts
3. vovan_siemens: best 96%, 3 crashes, 60 stunt pts
4. Serega_N73: best 86%, 8 crashes
5. MaksimKa: best 55%
Events: Igor2010 restarted · vovan_siemens: double flip · Igor2010 finished in 0:16.91 and took the lead from Temych
Speakers:
- Serega_N73: react to Igor2010's finish
- Temych: you just lost the lead; respond
Write 1–3 lines.

### B19-057 · lobby: ru · mat: off
Map: Modesty (Medium 5), 325cc. 0:30 left.
Standings:
1. IlyuhA: finished 0:35.00, 1 crash, 60 stunt pts
2. andrew (human): finished 0:41.48, 8 crashes, 60 stunt pts
3. DimON: best 82%, 2 crashes
4. Gosha_PRO: best 80%, 8 crashes
5. Vitalik: best 37%
6. Temych: best 34%, 3 crashes
Events: 30 seconds left
Speakers:
- DimON: react to time running out
Write 1–2 lines.

### B19-058 · lobby: en · mat: on
Map: Cliffhanger (Pro 5), 325cc. 2:50 left.
Standings:
1. xXTylerXx: finished 0:44.25
2. jess (human): finished 0:58.94, 1 crash
3. Marco (human): best 58%, 1 crash
4. liam_w810: best 42%, 60 stunt pts
Events: liam_w810 crashed at 22% · jess restarted · xXTylerXx finished in 0:44.25 (personal best)
Speakers:
- xXTylerXx: react to your own finish
- liam_w810: maybe chime in
Write 1–3 lines.

### B19-059 · lobby: ru · mat: off
Map: Gravity Well (Pro 6), 325cc. 0:40 left.
Standings:
1. SaNeK_2007: best 80%, 3 crashes
2. MaksimKa: best 77%
3. Kostya (human): best 64%, 5 crashes
4. DimON: best 61%, 60 stunt pts
5. player228 (human): best 52%, 2 crashes, 60 stunt pts
6. Мотобайкер (human): best 50%, 1 crash
7. AndreY_C65: best 26%, 8 crashes, 120 stunt pts
Events: Kostya: stoppy 1.4s + double flip + stoppy 3.5s
Speakers:
- Мотобайкер (human): write first: says hi to everyone
- AndreY_C65: reply to Мотобайкер
- DimON: maybe chime in
Write 2–5 lines.

### B19-060 · lobby: en · mat: off
Map: Pillar (Medium 9), 325cc. 0:20 left.
Standings:
1. Tommo: finished 0:25.03
2. sammy_flip: finished 0:28.45, 3 crashes, 120 stunt pts
3. mike_n73: best 88%, 1 crash, 250 stunt pts
4. Marco (human): best 56%
5. xXTylerXx: best 14%, 1 crash, 120 stunt pts
Events: Tommo restarted · Tommo: double flip + stoppy 1.6s + air 5.3s · sammy_flip finished in 0:28.45 (personal best)
Speakers:
- sammy_flip: react to your own finish
- Tommo: maybe chime in
Write 1–3 lines.

## Output format

Reply with **one fenced code block** of JSON lines, one message per line, in situation order:

```jsonl
{"s": "B19-001", "who": "Kolyan_K750", "text": "ахахаха опять на 61%)))"}
{"s": "B19-001", "who": "DimON", "text": "шея как у жирафа уже"}
{"s": "B19-002", "who": "Vasyan", "text": "как прыгать на этой яме??"}
{"s": "B19-002", "who": "Lexa_W810", "text": "газ держи и назад наклон", "mat": false}
```

- `s` is the situation id, `who` the speaker exactly as listed, `text` the message.
- Add `"mat": true` on any line with profanity (only possible in `mat: on` situations).
- Cover **every** situation, 1–4 lines each (the hint says how many). No commentary outside the
  code block.
- If you run out of space, stop after a complete situation; I will reply "continue" and you
  carry on from the next situation id, in the same format.
