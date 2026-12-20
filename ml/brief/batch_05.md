# Chat lines for race-lobby kids: batch 5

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

- Чит RKE должен открывать все трассы, независимо от их количества.
- А можно два мода на конкурс сделать? ;) :D
- даёшь гравити без эмулятора с нормальным управлением на весь экран на КОМП)
- Я делать буду
- А что, игру удалили из плеймаркета ? не могу найтиТак есть игра в плеймаркете? А то я тоже не смог найти.
- спс)))
- Я про прошел всю
- графу как на яве надобудет мегахит, имхо В)
- Пишет что такой инвайт уже зареган.
- сделать фон уйма времени? моим способом что я написал минута делов.
- супер!!
- Кстати да, мне кажется амр там нет!!!
- ВОТ ТОЖЕ ПРИКОЛЬНАЯ
- Она разрабатывается, недавно заходил на их сайт.
- ты дату видел когда я это писал? :D
- всё же вышел порт под андроид
- Игруха клас А не подскажите читы а то друзья задрали "помоги помоги"
- почему так некто и ненаписал ответ :(((( я хочу игратй
- Почему так?
- Сам прошел легкий и медиум, будет время попытаюсь пройти и хард.
- Конвертер не совершенен и часто допускает ошибки, особенно при расстановке флагов, поэтому такая возможность необходима.
- как вставить трассу в игру чтобы она шла на телефоне помогите пожалуйста :'(
- Сделать папку levelpack и читать из неё файлы .gdlvl
- да сталкер уровень кто нибудь прошел? если прошел то как?
- прикольна))
- Как добавить звук в граву?
- Отсюда пробовал качать?
- согласен
- если не можешь пройти откатись назад и падай и время поедет
- ну давай рекорды
- Ну кто подскажет как смайлики ставить
- Попробуй в редакторе треков там есть такая функция :)
- Почему моисеев???
- мои уровни ;) мои картинки ;) мотик из GD PRO speed plus скорость НЕ ПИШИТЕ ЧТО НЕ ПРОХОДИМО! САМ ВСЕ ПРОШЕЛ!!! super
- значит выкинь свой телефон!)))
- Gravity со звуком и быстрым
- не понимаю такие преколы, если честно
- А как тогда?
- бог ты с маленькой буквы))
- а на других телах пашет %)
- а когда выйдет этот мод?
- Пошли на хуй в квадрате
- Я просто так
- Я тут на досуге гравить сделал уравнней мало и строго не судите в первый раз делаю вот сылка:
- И переустанавливал, и че тока не творил... ПАМАГИТЕ!
- Это такой троллинг?
- фуфло %) :(
- :D :D %)
- I'll just start to reach you on the others now.
- But they carried on game's legacy
- and as for the controls, i always use the keypad, much more control!
- I didnt bother putting the medium scores on because they are crap at the moment
- nice moose (Y)
- a lot of level makers made crappy levels
- :D :D :D
- I LOVE GRAVITY DEFIED %)
- How does one change the active keyboard comtrols?
- How about the total time for the whole game?
- would be very difficult playing with dreamoonloveAA's graph, slopes too steep
- i'm still playing this loads, just trying to beat my top scores.
- I dont c the point with it but ok...
- Surprisingly they still run the website.

## Situations

### B05-001 · lobby: ru · mat: off
Map: Abrupt (Pro 4), 325cc. Results screen.
Standings:
1. ded_moroz (human): best 80%, 2 crashes
2. Temych: best 62%
3. Zhenek: best 26%, 2 crashes
4. MaksimKa: best 21%, 3 crashes, 250 stunt pts
Events: MaksimKa: wheelie 1.0s + air 5.6s · MaksimKa restarted
Speakers:
- Temych: lull: bring up mods, track packs, skins, editors or phones
- Zhenek: answer
Write 1–3 lines.

### B05-002 · lobby: en · mat: off
Map: Blocks (Medium 6), 325cc. 4:00 left.
Standings:
1. xXTylerXx: finished 0:30.17, 60 stunt pts
2. Emz: finished 0:38.99, 5 crashes
3. kev_modz: finished 0:40.96, 8 crashes
4. bean (human): best 76%
5. zoe (human): best 55%, 8 crashes
6. DanTheMan: best 53%
Events: zoe restarted · xXTylerXx finished in 0:30.17 (personal best)
Speakers:
- xXTylerXx: react to your own finish
- kev_modz: maybe chime in
Write 1–3 lines.

### B05-003 · lobby: ru · mat: off
Map: Floorboards (Pro 1), 175cc. 1:40 left.
Standings:
1. AndreY_C65: finished 0:24.03, 1 crash
2. Mishanya: finished 0:25.83, 250 stunt pts
3. Sanya (human): best 56%, 8 crashes
4. Igor2010 (human): best 49%, 1 crash, 250 stunt pts
5. Gosha_PRO: best 43%, 8 crashes, 120 stunt pts
Events: Sanya restarted · Sanya: double flip
Speakers:
- Mishanya: lull: bring up mods, track packs, skins, editors or phones
- Gosha_PRO: answer
Write 1–3 lines.

### B05-004 · lobby: ru · mat: off
Map: Spikehops (Medium 8), 100cc. 0:20 left.
Standings:
1. КоТэ (human): finished 0:17.62, 60 stunt pts
2. Kolyan_K750: finished 0:18.15, 1 crash, 60 stunt pts
3. Kostya (human): finished 0:18.32, 60 stunt pts
4. Ruslan (human): finished 0:18.92, 60 stunt pts
5. MaksimKa: finished 0:19.22, 3 crashes
6. Roma_GD: finished 0:20.28, 120 stunt pts
7. Vitalik: finished 0:21.82, 1 crash, 60 stunt pts
8. AndreY_C65: best 80%, 2 crashes
Events: Kolyan_K750: triple flip + full flip · КоТэ: air 1.5s + wheelie 3.4s + full flip
Speakers:
- Vitalik: start teasing or challenging Kolyan_K750 about the standings
- Kolyan_K750: answer back
Write 2–4 lines.

### B05-005 · lobby: ru · mat: off
Map: Blocks (Medium 6), 325cc. 1:40 left.
Standings:
1. KirYxa: finished 0:35.02
2. StaS_X: best 58%, 5 crashes
3. Zhenek: best 45%
4. vovan_siemens: best 36%
5. ProstoDima (human): best 35%, 5 crashes, 60 stunt pts
6. Gosha_PRO: best 20%
7. Igor2010 (human): no run yet
Events: Zhenek crashed at 69% · vovan_siemens crashed at 45% · Igor2010 joined
Speakers:
- vovan_siemens: react to Igor2010 joining
Write 1–2 lines.

### B05-006 · lobby: ru · mat: on
Map: Ridge Run (Easy 6), 220cc. 3:00 left.
Standings:
1. Igor2010 (human): no run yet
2. Kolyan_K750: no run yet
3. NikitoS: no run yet
4. Olezhka99: no run yet
5. Pashok: no run yet
6. Vasyan (human): no run yet
Events: new map: Ridge Run (Easy 6, 220cc)
Speakers:
- Olezhka99: react to the new map
- Pashok: react to the new map
Write 1–3 lines.

### B05-007 · lobby: ru · mat: off
Map: Shorty (Easy 2), 100cc. 1:15 left.
Standings:
1. StaS_X: finished 0:16.97, 5 crashes, 250 stunt pts
2. Lena (human): finished 0:17.22, 1 crash
3. Olezhka99: best 69%, 9 crashes, 250 stunt pts
4. Мотобайкер (human): best 53%, 3 crashes
Events: StaS_X crashed at 54% · Olezhka99 crashed at 3% (9th crash this map)
Speakers:
- Olezhka99: react to your own crash
Write 1–2 lines.

### B05-008 · lobby: ru · mat: off
Map: Ridge Run (Easy 6), 175cc. 4:50 left.
Standings:
1. Olezhka99: finished 0:29.17, 250 stunt pts
2. Шумахер (human): best 94%
3. MaksimKa: best 45%, 2 crashes
4. player228 (human): best 27%, 2 crashes, 250 stunt pts
Events: player228 restarted · Olezhka99: double flip · Olezhka99 finished in 0:29.17 (personal best)
Speakers:
- Olezhka99: react to your own finish
- MaksimKa: maybe chime in
Write 1–3 lines.

### B05-009 · lobby: en · mat: off
Map: Dantes Peak (Pro 3), 100cc. 1:15 left.
Standings:
1. Chris_GD: finished 1:15.81, 3 crashes
2. kev_modz: best 86%, 1 crash
3. nate_crash: best 27%, 120 stunt pts
4. sammy_flip: best 13%
Events: kev_modz crashed at 8% (1st crash this map)
Speakers:
- nate_crash: react to kev_modz's crash
- Chris_GD: maybe chime in
Write 1–3 lines.

### B05-010 · lobby: ru · mat: off
Map: Bumps (Medium 7), 175cc. 2:50 left.
Standings:
1. Vasyan (human): best 62%, 2 crashes, 120 stunt pts
2. StaS_X: best 61%, 1 crash, 250 stunt pts
3. KirYxa: best 60%, 1 crash
4. Gosha_PRO: best 29%, 8 crashes
5. vovan_siemens: best 20%, 3 crashes, 120 stunt pts
6. Katyusha_moto: best 10%, 5 crashes
7. Dark_Knight (human): no run yet
Events: StaS_X: stoppy 5.1s · Dark_Knight joined
Speakers:
- KirYxa: react to Dark_Knight joining
Write 1–2 lines.

### B05-011 · lobby: ru · mat: off
Map: 200% Finale (Pro 10), 325cc. Results screen.
Standings:
1. ProstoDima (human): best 86%
2. nastya_e398: best 53%, 1 crash, 250 stunt pts
3. Kolyan_K750: best 47%, 1 crash, 60 stunt pts
4. Pashok: best 23%, 5 crashes, 250 stunt pts
Events: ProstoDima restarted · Kolyan_K750 crashed at 28%
Speakers:
- Pashok: lull: bring up mods, track packs, skins, editors or phones
- Kolyan_K750: answer
Write 1–3 lines.

### B05-012 · lobby: en · mat: off
Map: Trenches (Medium 10), 220cc. 0:40 left.
Standings:
1. speedy (human): best 97%
2. kev_modz: best 83%, 1 crash, 120 stunt pts
3. DanTheMan: best 51%, 2 crashes
4. sammy_flip: best 50%, 3 crashes
5. mike_n73: best 31%, 8 crashes
6. Tommo: best 21%, 8 crashes
Events: sammy_flip restarted
Speakers:
- DanTheMan: lull: bring up mods, track packs, skins, editors or phones
- kev_modz: answer
Write 1–3 lines.

### B05-013 · lobby: en · mat: off
Map: Spikeholes (Medium 2), 175cc. 0:40 left.
Standings:
1. sammy_flip: finished 0:13.38
2. xXTylerXx: best 97%, 2 crashes
3. player1 (human): best 60%, 1 crash, 120 stunt pts
4. JayRazr: best 26%, 1 crash
5. mike_n73: best 11%, 2 crashes
Speakers:
- mike_n73: start teasing or challenging sammy_flip about the standings
- sammy_flip: answer back
Write 2–4 lines.

### B05-014 · lobby: en · mat: off
Map: Blocks (Medium 6), 175cc. 4:00 left.
Standings:
1. nate_crash: finished 0:17.96
2. Emz: finished 0:21.02, 2 crashes, 120 stunt pts
3. JayRazr: best 17%, 8 crashes
4. benny: best 7%
Events: nate_crash crashed at 78% · Emz crashed at 3% (2nd crash this map)
Speakers:
- Emz: react to your own crash
Write 1–2 lines.

### B05-015 · lobby: en · mat: off
Map: Hillclimb (Medium 4), 175cc. Results screen.
Standings:
1. xXTylerXx: finished 0:12.41, 2 crashes
2. kev_modz: finished 0:13.30, 1 crash, 250 stunt pts
3. zoe (human): finished 0:14.60, 60 stunt pts
4. JayRazr: best 41%, 8 crashes
Events: JayRazr: stoppy 2.5s + triple flip · map over. Winner: xXTylerXx; stunt winner: kev_modz (250 pts)
Speakers:
- kev_modz: react to the results (your place)
- JayRazr: react to the results (your place)
Write 1–3 lines.

### B05-016 · lobby: ru · mat: off
Map: Ninety Nine (Medium 10), 100cc. Results screen.
Standings:
1. Olezhka99: finished 0:54.83, 1 crash, 250 stunt pts
2. KirYxa: best 93%, 120 stunt pts
3. Vasyan (human): best 86%, 3 crashes, 120 stunt pts
Events: KirYxa restarted · KirYxa restarted · map over. Winner: Olezhka99; stunt winner: Olezhka99 (250 pts)
Speakers:
- KirYxa: react to the results (your place)
- Olezhka99: react to the results (your place)
Write 1–3 lines.

### B05-017 · lobby: en · mat: off
Map: Hillclimb (Medium 4), 220cc. 2:20 left.
Standings:
1. nate_crash: finished 0:13.29, 1 crash
2. mike_n73: best 52%, 5 crashes
Events: mike_n73: stoppy 4.7s + stoppy 2.8s + double flip · nate_crash crashed at 9% · nate_crash set a new track record: 0:13.29 (old record 0:13.78)
Speakers:
- mike_n73: react to nate_crash's record
- nate_crash: maybe chime in
Write 1–3 lines.

### B05-018 · lobby: ru · mat: off
Map: Trenches (Medium 10), 325cc. 4:00 left.
Standings:
1. Belka (human): finished 0:28.81, 1 crash, 250 stunt pts
2. Temych: finished 0:33.99, 120 stunt pts
3. Vasyan (human): finished 0:34.92, 1 crash
4. SaNeK_2007: best 73%, 3 crashes, 60 stunt pts
5. MaksimKa: best 34%, 5 crashes
6. Sanya (human): best 22%, 8 crashes, 60 stunt pts
7. Katyusha_moto: best 19%, 8 crashes
Events: Belka finished in 0:28.81 (personal best)
Speakers:
- Katyusha_moto: react to Belka's finish
- SaNeK_2007: maybe chime in
Write 1–3 lines.

### B05-019 · lobby: ru · mat: off
Map: Cliffhanger (Pro 5), 100cc. 4:00 left.
Standings:
1. Belka (human): no run yet
2. Kolyan_K750: no run yet
3. Serega_N73: no run yet
4. Temych: no run yet
5. vovan_siemens: no run yet
Events: new map: Cliffhanger (Pro 5, 100cc)
Speakers:
- Kolyan_K750: react to the new map
Write 1–3 lines.

### B05-020 · lobby: en · mat: off
Map: Tip top (Pro 2), 220cc. 4:00 left.
Standings:
1. DanTheMan: no run yet, 60 stunt pts
2. benny: no run yet, 120 stunt pts
3. nate_crash: no run yet, 60 stunt pts
4. sammy_flip: no run yet
Events: nate_crash restarted · benny crashed at 18% · benny: wheelie 2.1s + air 6.0s + wheelie 1.8s, 120 pts
Speakers:
- benny: react to your own stunt
- sammy_flip: maybe chime in
Write 1–3 lines.

### B05-021 · lobby: ru · mat: off
Map: Intro (Easy 1), 175cc. 4:00 left.
Standings:
1. Belka (human): finished 0:27.73, 8 crashes
2. DimON: finished 0:28.67, 3 crashes, 120 stunt pts
3. StaS_X: best 88%, 3 crashes, 120 stunt pts
4. player228 (human): best 43%, 3 crashes
5. SaNeK_2007: best 28%, 1 crash, 60 stunt pts
Events: Belka restarted · player228 crashed at 17% (3rd crash this map)
Speakers:
- StaS_X: react to player228's crash
- SaNeK_2007: maybe chime in
Write 1–3 lines.

### B05-022 · lobby: ru · mat: off
Map: Ledge Hook (Medium 4), 175cc. 2:20 left.
Standings:
1. ded_moroz (human): finished 0:13.55, 3 crashes
2. NikitoS: finished 0:14.69, 3 crashes, 250 stunt pts
3. Temych: best 27%, 5 crashes
Events: Temych crashed at 24% · NikitoS crashed at 56% (3rd crash this map)
Speakers:
- NikitoS: react to your own crash
Write 1–2 lines.

### B05-023 · lobby: en · mat: on
Map: Crest Flow (Easy 2), 325cc. 4:00 left.
Standings:
1. noobmaster (human): best 87%, 1 crash
2. DanTheMan: no run yet
3. jess (human): no run yet
4. mike_n73: no run yet
5. xXTylerXx: no run yet, 250 stunt pts
Events: noobmaster crashed at 87% (1st crash this map)
Speakers:
- xXTylerXx: react to noobmaster's crash
Write 1–2 lines.

### B05-024 · lobby: ru · mat: off
Map: 100% Redux (Pro 1), 100cc. 2:20 left.
Standings:
1. vovan_siemens: finished 0:25.32, 1 crash, 250 stunt pts
2. SaNeK_2007: best 63%, 2 crashes
3. artem_razr: best 31%
4. Roma_GD: best 29%, 1 crash, 60 stunt pts
5. Тёма (human): best 28%, 5 crashes
6. MaksimKa: best 19%, 5 crashes, 250 stunt pts
Events: artem_razr: wheelie 3.4s + triple flip · vovan_siemens finished in 0:25.32 (personal best)
Speakers:
- SaNeK_2007: react to vovan_siemens's finish
Write 1–2 lines.

### B05-025 · lobby: en · mat: off
Map: Iron Ladder (Pro 7), 325cc. 0:40 left.
Standings:
1. DanTheMan: best 77%, 3 crashes, 120 stunt pts
2. sk8r (human): best 68%, 60 stunt pts
3. Emz: best 40%
4. MaxPower (human): best 26%
5. benny: best 5%, 2 crashes
Events: DanTheMan crashed at 77% (3rd crash this map)
Speakers:
- DanTheMan: react to your own crash
Write 1–2 lines.

### B05-026 · lobby: ru · mat: off
Map: Sawtooth (Medium 6), 175cc. 2:20 left.
Standings:
1. Vitalik: finished 0:46.44, 1 crash
2. Mishanya: best 91%, 1 crash, 120 stunt pts
3. КоТэ (human): best 65%, 8 crashes
4. ded_moroz (human): best 57%, 8 crashes, 60 stunt pts
5. DimON: best 45%, 2 crashes
6. Serega_N73: best 17%, 1 crash, 250 stunt pts
Events: ded_moroz crashed at 45% · Vitalik restarted · ded_moroz: stoppy 5.5s, 60 pts
Speakers:
- Mishanya: react to ded_moroz's stunt
- Vitalik: maybe chime in
Write 1–3 lines.

### B05-027 · lobby: ru · mat: off
Map: Knolls (Easy 5), 175cc. 0:40 left.
Standings:
1. Serega_N73: finished 0:19.97, 1 crash
2. Katyusha_moto: best 83%, 3 crashes, 250 stunt pts
3. Den4ik: best 58%, 8 crashes, 120 stunt pts
4. Olezhka99: best 24%, 3 crashes
Events: Den4ik crashed at 53% · Serega_N73 crashed at 39% · Katyusha_moto crashed at 34% (3rd crash this map)
Speakers:
- Serega_N73: react to Katyusha_moto's crash
Write 1–2 lines.

### B05-028 · lobby: ru · mat: off
Map: Slope (Easy 3), 175cc. 2:20 left.
Standings:
1. Temych: finished 0:25.12, 60 stunt pts
2. Vitalik: best 29%, 1 crash, 250 stunt pts
3. Katyusha_moto: no run yet
4. Serega_N73: no run yet, 120 stunt pts
Events: Vitalik crashed at 29% (1st crash this map)
Speakers:
- Temych: react to Vitalik's crash
Write 1–2 lines.

### B05-029 · lobby: ru · mat: on
Map: Slope (Easy 3), 100cc. Results screen.
Standings:
1. Vitalik: finished 0:15.68, 60 stunt pts
2. player228 (human): finished 0:19.71, 3 crashes
3. Roma_GD: best 88%
4. IlyuhA: best 18%, 250 stunt pts
Events: player228: full flip + triple flip · player228 restarted · map over. Winner: Vitalik; stunt winner: IlyuhA (250 pts)
Speakers:
- IlyuhA: react to the results (your place)
- Roma_GD: react to the results (your place)
Write 1–3 lines.

### B05-030 · lobby: ru · mat: off
Map: Notch Intro (Easy 3), 325cc. 1:40 left.
Standings:
1. IlyuhA: finished 0:21.58, 250 stunt pts
2. andrew (human): finished 0:28.92, 1 crash, 250 stunt pts
3. Vitalik: finished 0:29.25, 8 crashes, 250 stunt pts
4. nastya_e398: best 84%
5. DimON: best 27%
Events: Vitalik restarted · IlyuhA set a new track record: 0:21.58 (old record 0:21.87)
Speakers:
- nastya_e398: react to IlyuhA's record
Write 1–2 lines.

### B05-031 · lobby: ru · mat: on
Map: Indoor (Medium 1), 325cc. 3:00 left.
Standings:
1. AndreY_C65: no run yet
2. Dark_Knight (human): no run yet
3. Kolyan_K750: no run yet
4. MaksimKa: no run yet
5. SaNeK_2007: no run yet
6. nastya_e398: no run yet
Events: new map: Indoor (Medium 1, 325cc)
Speakers:
- MaksimKa: react to the new map
Write 1–3 lines.

### B05-032 · lobby: ru · mat: off
Map: Fifty Percent (Easy 10), 220cc. 4:50 left.
Standings:
1. Den4ik: finished 0:10.07, 2 crashes, 250 stunt pts
2. Ruslan (human): best 96%, 5 crashes
3. NikitoS: best 76%, 60 stunt pts
4. Lena (human): best 46%, 8 crashes
5. Olezhka99: best 17%, 50 stunt pts
Events: Lena crashed at 49% · Olezhka99 crashed at 73% · Olezhka99: full flip, 50 pts
Speakers:
- Olezhka99: react to your own stunt
Write 1–2 lines.

### B05-033 · lobby: en · mat: off
Map: Training day (Pro 9), 175cc. Results screen.
Standings:
1. liam_w810: finished 0:25.93, 1 crash, 60 stunt pts
2. mike_n73: finished 0:26.82, 3 crashes, 120 stunt pts
3. noobmaster (human): finished 0:27.04, 1 crash
4. kev_modz: finished 0:35.36, 8 crashes, 60 stunt pts
5. JayRazr: finished 0:35.91, 2 crashes, 250 stunt pts
6. Leo (human): best 29%, 5 crashes, 250 stunt pts
Events: map over. Winner: liam_w810; stunt winner: JayRazr (250 pts)
Speakers:
- liam_w810: react to the results (your place)
- JayRazr: react to the results (your place)
- kev_modz: react to the results (your place)
Write 1–4 lines.

### B05-034 · lobby: ru · mat: on
Map: Sawtooth (Medium 6), 325cc. 3:00 left.
Standings:
1. Kolyan_K750: no run yet
2. StaS_X: no run yet
3. ded_moroz (human): no run yet
Events: new map: Sawtooth (Medium 6, 325cc)
Speakers:
- Kolyan_K750: react to the new map
- StaS_X: react to the new map
Write 1–3 lines.

### B05-035 · lobby: en · mat: on
Map: First Percent (Easy 1), 175cc. 4:00 left.
Standings:
1. benny: finished 0:26.40, 5 crashes, 250 stunt pts
2. mike_n73: finished 0:27.08, 5 crashes, 250 stunt pts
3. sammy_flip: finished 0:32.51, 1 crash
4. Emz: best 72%, 1 crash, 250 stunt pts
5. bean (human): best 32%
Speakers:
- bean (human): write first: complains (the map is too hard, lag, his bike flips over)
- Emz: reply to bean
Write 2–4 lines.

### B05-036 · lobby: ru · mat: on
Map: Skyline 100 (Pro 2), 325cc. 3:00 left.
Standings:
1. Lena (human): no run yet
2. MaksimKa: no run yet
3. ProstoDima (human): no run yet
4. SaNeK_2007: no run yet
5. Temych: no run yet
6. ghost_rider (human): no run yet
Events: new map: Skyline 100 (Pro 2, 325cc)
Speakers:
- Temych: react to the new map
- MaksimKa: react to the new map
Write 1–3 lines.

### B05-037 · lobby: ru · mat: on
Map: Vortex Bowl (Pro 4), 175cc. 0:15 left.
Standings:
1. Olezhka99: finished 1:04.59, 1 crash
2. AndreY_C65: finished 1:10.71, 60 stunt pts
3. SaNeK_2007: best 65%
4. Temych: best 63%, 120 stunt pts
5. Dark_Knight (human): best 61%, 1 crash
Events: Dark_Knight: stoppy 6.3s + air 4.9s + wheelie 4.7s · AndreY_C65 restarted · 15 seconds left
Speakers:
- AndreY_C65: react to time running out
Write 1–2 lines.

### B05-038 · lobby: ru · mat: off
Map: Original (Easy 9), 175cc. 4:00 left.
Standings:
1. KirYxa: finished 0:18.41, 1 crash
2. Roma_GD: finished 0:18.63, 1 crash
3. AndreY_C65: finished 0:19.29, 3 crashes
4. xXx_Killer (human): finished 0:19.51
5. Dark_Knight (human): best 48%, 1 crash
6. Kostya (human): best 39%, 2 crashes
Events: AndreY_C65 crashed at 94%
Speakers:
- Dark_Knight (human): write first: teases the current leader
- AndreY_C65: reply to Dark_Knight
Write 2–4 lines.

### B05-039 · lobby: ru · mat: off
Map: Floorboards (Pro 1), 220cc. 4:50 left.
Standings:
1. NikitoS: best 84%, 1 crash
2. ded_moroz (human): best 32%, 2 crashes, 390 stunt pts
3. Vitalik: best 20%, 3 crashes
Events: ded_moroz: air 1.7s + wheelie 6.1s · ded_moroz: triple flip + full flip, 140 pts · Stunt of the Minute: ded_moroz — triple flip + full flip, 140 pts
Speakers:
- Vitalik: react to ded_moroz's stunt
- NikitoS: maybe chime in
Write 1–3 lines.

### B05-040 · lobby: en · mat: off
Map: Gauntlet 110 (Pro 9), 220cc. 3:20 left.
Standings:
1. liam_w810: finished 1:05.72, 3 crashes
2. Emz: finished 1:10.69, 2 crashes
3. ollie (human): best 30%, 8 crashes
4. zoe (human): best 10%
Events: liam_w810 finished in 1:06.22
Speakers:
- Emz: react to liam_w810's finish
Write 1–2 lines.

### B05-041 · lobby: ru · mat: off
Map: Gauntlet 110 (Pro 9), 100cc. Results screen.
Standings:
1. KirYxa: finished 0:22.99, 3 crashes, 60 stunt pts
2. Тёма (human): finished 0:28.54, 8 crashes
3. Zhenek: finished 0:30.82, 3 crashes
4. Den4ik: best 68%, 3 crashes
5. Gosha_PRO: best 51%, 1 crash
Events: map over. Winner: KirYxa; stunt winner: KirYxa (60 pts)
Speakers:
- Gosha_PRO: react to the results (your place)
- KirYxa: react to the results (your place)
- Den4ik: react to the results (your place)
Write 1–4 lines.

### B05-042 · lobby: ru · mat: off
Map: Double Dip (Easy 7), 100cc. 4:50 left.
Standings:
1. Temych: finished 0:08.39, 5 crashes
2. Lena (human): best 77%
3. DimON: best 56%, 2 crashes, 250 stunt pts
4. Lexa_W810: best 26%, 5 crashes
Events: Temych crashed at 62% · Temych finished in 0:08.39 (personal best)
Speakers:
- Temych: react to your own finish
- DimON: maybe chime in
Write 1–3 lines.

### B05-043 · lobby: en · mat: on
Map: Spikehops (Medium 8), 100cc. 4:00 left.
Standings:
1. liam_w810: finished 0:33.94, 1 crash
2. Chris_GD: finished 0:38.12, 8 crashes, 250 stunt pts
3. sammy_flip: finished 0:40.44, 8 crashes, 60 stunt pts
4. Emz: best 81%, 5 crashes, 60 stunt pts
5. player1 (human): best 79%
Events: sammy_flip finished in 0:40.44 (personal best)
Speakers:
- Chris_GD: react to sammy_flip's finish
Write 1–2 lines.

### B05-044 · lobby: ru · mat: off
Map: Ridge Run (Easy 6), 325cc. 4:50 left.
Standings:
1. Мотобайкер (human): finished 0:26.90
2. Pashok: finished 0:30.43, 8 crashes
3. Ruslan (human): best 73%, 2 crashes
4. NikitoS: best 72%, 8 crashes, 60 stunt pts
5. Mishanya: best 52%
6. vovan_siemens: best 45%, 8 crashes
Events: Pashok: triple flip + full flip · Pashok finished in 0:30.43 (personal best)
Speakers:
- Pashok: react to your own finish
Write 1–2 lines.

### B05-045 · lobby: ru · mat: on
Map: Cliff (Easy 7), 100cc. 1:15 left.
Standings:
1. Katyusha_moto: finished 0:23.13, 60 stunt pts
2. Dark_Knight (human): best 64%, 2 crashes
3. Vitalik: best 37%, 3 crashes, 250 stunt pts
4. Olezhka99: best 36%, 250 stunt pts
5. MaksimKa: best 29%, 1 crash
Events: Dark_Knight: air 3.7s + air 4.1s · Dark_Knight restarted
Speakers:
- Olezhka99: start teasing or challenging Katyusha_moto about the standings
- Katyusha_moto: answer back
Write 2–4 lines.

### B05-046 · lobby: en · mat: off
Map: Knolls (Easy 5), 175cc. 2:50 left.
Standings:
1. Tommo: best 81%, 6 crashes
2. JayRazr: best 49%, 5 crashes, 60 stunt pts
3. kev_modz: best 10%
Events: Tommo crashed at 81% (6th crash this map)
Speakers:
- JayRazr: react to Tommo's crash
Write 1–2 lines.

### B05-047 · lobby: ru · mat: off
Map: Hillclimb (Medium 4), 100cc. 3:20 left.
Standings:
1. artem_razr: finished 0:42.69
2. DimON: best 65%, 4 crashes
3. Kolyan_K750: best 53%, 5 crashes
4. Den4ik: best 44%, 8 crashes, 60 stunt pts
5. Mops (human): best 32%, 5 crashes, 250 stunt pts
6. ded_moroz (human): best 26%, 2 crashes, 120 stunt pts
Events: Den4ik restarted · ded_moroz: full flip + air 3.5s · DimON crashed at 65% (4th crash this map)
Speakers:
- artem_razr: react to DimON's crash
Write 1–2 lines.

### B05-048 · lobby: ru · mat: off
Map: 200% Finale (Pro 10), 220cc. 5:00 left.
Standings:
1. Den4ik: no run yet
2. IlyuhA: no run yet
3. Sanya (human): no run yet
4. Vasyan (human): no run yet
5. Vitalik: no run yet
Events: new map: 200% Finale (Pro 10, 220cc)
Speakers:
- Den4ik: react to the new map
- Vitalik: react to the new map
Write 1–3 lines.

### B05-049 · lobby: ru · mat: on
Map: Twin Peaks (Easy 8), 175cc. 0:20 left.
Standings:
1. lolkek (human): finished 0:18.14, 1 crash, 250 stunt pts
2. Мотобайкер (human): finished 0:18.43, 1 crash
3. Serega_N73: finished 0:18.98
4. Kolyan_K750: finished 0:20.33, 8 crashes, 250 stunt pts
5. Zhenek: finished 0:21.39, 2 crashes, 60 stunt pts
6. xXx_Killer (human): best 26%, 3 crashes
7. Temych: best 22%, 8 crashes, 120 stunt pts
Events: Serega_N73 restarted · Kolyan_K750 crashed at 88% · lolkek finished in 0:18.14 (personal best)
Speakers:
- Kolyan_K750: react to lolkek's finish
- Temych: maybe chime in
Write 1–3 lines.

### B05-050 · lobby: en · mat: off
Map: Cliff (Easy 7), 325cc. 1:15 left.
Standings:
1. dirtbike99 (human): finished 0:24.19
2. Emz: finished 0:28.21, 8 crashes
3. kid_flash (human): finished 0:28.62, 2 crashes
4. xXTylerXx: finished 0:29.38, 60 stunt pts
5. benny: best 24%, 8 crashes
Events: dirtbike99: wheelie 5.6s + air 2.4s + full flip
Speakers:
- Emz: nothing is happening; say something idle (in character)
- xXTylerXx: maybe answer
Write 1–3 lines.

### B05-051 · lobby: en · mat: off
Map: Apex Assault (Pro 8), 175cc. 0:20 left.
Standings:
1. JayRazr: finished 0:23.25, 120 stunt pts
2. liam_w810: best 82%, 5 crashes
3. mike_n73: best 74%, 5 crashes, 60 stunt pts
4. Emz: best 67%, 1 crash
5. sammy_flip: best 40%, 1 crash, 250 stunt pts
Events: Emz: air 6.2s + full flip · mike_n73 crashed at 88% · JayRazr set a new track record: 0:23.25 (old record 0:23.73)
Speakers:
- sammy_flip: react to JayRazr's record
- Emz: maybe chime in
Write 1–3 lines.

### B05-052 · lobby: ru · mat: off
Map: Trenches (Medium 10), 100cc. 4:00 left.
Standings:
1. Roma_GD: finished 0:33.16, 250 stunt pts
2. artem_razr: finished 0:33.97, 3 crashes
3. Sanya (human): best 83%, 1 crash, 120 stunt pts
4. xXx_Killer (human): best 27%, 1 crash
Events: xXx_Killer restarted
Speakers:
- xXx_Killer (human): write first: asks where to get more tracks or mods
- Roma_GD: reply to xXx_Killer
Write 2–4 lines.

### B05-053 · lobby: ru · mat: on
Map: 100% (Pro 8), 100cc. 0:40 left.
Standings:
1. SaNeK_2007: best 91%, 3 crashes
2. DimON: best 76%, 5 crashes
3. Serega_N73: best 71%, 2 crashes
4. xXx_Killer (human): best 13%, 1 crash
5. IlyuhA: best 8%, 2 crashes, 120 stunt pts
Events: SaNeK_2007 crashed at 44% · IlyuhA: stoppy 3.2s + full flip
Speakers:
- xXx_Killer (human): write first: brags about his own time
- SaNeK_2007: reply to xXx_Killer
- Serega_N73: maybe chime in
Write 2–5 lines.

### B05-054 · lobby: ru · mat: off
Map: Dantes Peak (Pro 3), 100cc. 1:40 left.
Standings:
1. StaS_X: finished 0:55.85, 1 crash
2. AndreY_C65: finished 1:02.67, 2 crashes
3. ded_moroz (human): best 90%, 8 crashes, 250 stunt pts
4. KirYxa: best 75%
5. NikitoS: best 41%
6. Мотобайкер (human): best 32%, 3 crashes
7. player228 (human): best 6%, 250 stunt pts
Events: Мотобайкер crashed at 72% · StaS_X crashed at 60%
Speakers:
- Мотобайкер (human): write first: says gg / bye, about to leave
- NikitoS: reply to Мотобайкер
Write 2–4 lines.

### B05-055 · lobby: en · mat: off
Map: Liberty (Pro 6), 100cc. 0:40 left.
Standings:
1. Ryan (human): finished 0:33.55, 3 crashes
2. Chris_GD: best 67%, 5 crashes, 250 stunt pts
3. zoe (human): best 65%, 5 crashes, 250 stunt pts
4. kev_modz: best 58%, 250 stunt pts
5. mike_n73: best 38%, 1 crash
6. DanTheMan: best 14%, 1 crash
7. Finn (human): best 7%, 5 crashes
Events: DanTheMan: wheelie 1.9s · DanTheMan: wheelie 3.8s + full flip · mike_n73 crashed at 38% (1st crash this map)
Speakers:
- kev_modz: react to mike_n73's crash
Write 1–2 lines.

### B05-056 · lobby: ru · mat: on
Map: Hillclimb (Medium 4), 220cc. 0:40 left.
Standings:
1. Шумахер (human): finished 0:35.28
2. KirYxa: finished 0:37.77, 5 crashes, 120 stunt pts
3. IlyuhA: finished 0:39.12, 2 crashes, 250 stunt pts
4. Zhenek: best 68%
5. xXx_Killer (human): best 47%, 1 crash, 250 stunt pts
Events: Шумахер restarted · IlyuhA crashed at 32% (2nd crash this map)
Speakers:
- IlyuhA: react to your own crash
Write 1–2 lines.

### B05-057 · lobby: en · mat: on
Map: Hole (Easy 8), 100cc. Results screen.
Standings:
1. Chris_GD: finished 0:28.67, 8 crashes, 60 stunt pts
2. kev_modz: finished 0:29.55
3. JayRazr: finished 0:32.55, 1 crash
4. liam_w810: finished 0:32.85, 1 crash
5. ghost (human): finished 0:33.04, 60 stunt pts
Events: map over. Winner: Chris_GD; stunt winner: Chris_GD (60 pts)
Speakers:
- JayRazr: react to the results (your place)
- kev_modz: react to the results (your place)
- liam_w810: react to the results (your place)
Write 1–4 lines.

### B05-058 · lobby: ru · mat: off
Map: Deep (Easy 6), 220cc. 2:50 left.
Standings:
1. nastya_e398: finished 0:28.11, 1 crash
2. artem_razr: best 91%, 1 crash, 230 stunt pts
3. DimON: best 79%, 1 crash, 120 stunt pts
4. SaNeK_2007: best 62%, 1 crash
5. Kostya (human): best 15%, 2 crashes
Events: artem_razr: double flip + air 3.0s, 110 pts
Speakers:
- artem_razr: react to your own stunt
Write 1–2 lines.

### B05-059 · lobby: en · mat: on
Map: Sawtooth (Medium 6), 325cc. 0:20 left.
Standings:
1. mike_n73: finished 0:29.19
2. sammy_flip: best 89%, 3 crashes, 60 stunt pts
3. speedy (human): best 37%, 1 crash
4. kev_modz: best 27%, 1 crash, 250 stunt pts
5. liam_w810: best 24%, 8 crashes
Events: speedy: wheelie 3.4s · mike_n73 set a new track record: 0:29.19 (old record 0:29.72)
Speakers:
- sammy_flip: react to mike_n73's record
Write 1–2 lines.

### B05-060 · lobby: en · mat: off
Map: Cliffhanger (Pro 5), 325cc. 0:20 left.
Standings:
1. Leo (human): finished 0:47.15
2. DanTheMan: best 87%, 8 crashes, 250 stunt pts
3. sammy_flip: best 86%, 2 crashes, 250 stunt pts
4. xXTylerXx: best 79%, 8 crashes
5. zoe (human): best 55%, 1 crash
6. kid_flash (human): best 31%
7. Tommo: best 25%, 5 crashes, 60 stunt pts
8. nate_crash: best 14%, 120 stunt pts
Events: sammy_flip restarted · Tommo crashed at 27% · Leo set a new track record: 0:47.15 (old record 0:47.92)
Speakers:
- nate_crash: react to Leo's record
- Tommo: maybe chime in
Write 1–3 lines.

## Output format

Reply with **one fenced code block** of JSON lines, one message per line, in situation order:

```jsonl
{"s": "B05-001", "who": "Kolyan_K750", "text": "ахахаха опять на 61%)))"}
{"s": "B05-001", "who": "DimON", "text": "шея как у жирафа уже"}
{"s": "B05-002", "who": "Vasyan", "text": "как прыгать на этой яме??"}
{"s": "B05-002", "who": "Lexa_W810", "text": "газ держи и назад наклон", "mat": false}
```

- `s` is the situation id, `who` the speaker exactly as listed, `text` the message.
- Add `"mat": true` on any line with profanity (only possible in `mat: on` situations).
- Cover **every** situation, 1–4 lines each (the hint says how many). No commentary outside the
  code block.
- If you run out of space, stop after a complete situation; I will reply "continue" and you
  carry on from the next situation id, in the same format.
