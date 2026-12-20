# Chat lines for race-lobby kids: batch 3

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

- картинка должна быть только в .png ;)
- Вроде уже все сказали зачем дальше флудить? :D
- вариантов много)
- Идеальный выбор для тех, кто любит сложные, но честные игры.
- Добавьте выбор языка. С русским удобнее играть. И обновите шапку
- я ее прошел, только в начале нужно проходить среднюю сложность, а уже потом простую
- Если залезли высоко, но не дошли, сделайте заднее сальто и try again.
- Ну вы блин даете Ща улучшим свой рекорд...
- Пишет что такой инвайт уже зареган.
- Одна из самых реальных мобильных игр!
- спасибо :)
- где можно делать собственные моды с телефона?
- Народ я понял как ней пользоватса:
- когда ждать следующего обновления? И можно ли сделать редактор уровней?
- Эта супер игра я тоже прошол один раз
- %) прикольно
- Я им не пользуюсь.
- Теперь хоть знаю, куда копать!
- Я то уже попроходил такой набор ))
- Классическая и GD JUMP!!!
- И как игра?
- я хочу получить здесь раздел больше чем стать модером
- А мои касперский с оперой молчат в тряпочку
- есть мега фишка под названием "въёбпереднимколесомвугол".
- Не знаю может и был бессмертный гонщик.
- как же трудно без дуалтача...
- У кого есть новый гравити не замедленный, с нормальным байком, водилой и меню?
- Это вващееее кул чумач самый большой из всех))))) lovegd
- :D Да кому уже оно нужно ДЕМО
- почему так некто и ненаписал ответ :(((( я хочу игратй
- респект автору no no no :D :D :D :D
- чувак на мотыке
- Типа мёртвой петли?
- вот что там такого трудного?
- иГНАТ))) ...ХХХА
- Просто идеальная игра!
- Нужно после нажатия прокрутить список до конца, меню открывается там.
- может кто перезалить?
- я тоже спокойно все прошел!
- суперррр!
- В первой главное исполнить все трюки и уложиться в ремя, а во гравити д главное доехать)))
- ну и что? ещё игра не вышла а ты планируешь
- Всё нашёл!
- хех,разгон у тебя...
- давай лучше функцию
- кто поделится коментами?
- как их запускать? :'(
- Всё будет делаться под цвет сайта)))
- mad :'( nea
- if you want the full version...
- what is this game and where can i get it??
- nice moose (Y)
- Has anyone else got past this one and have a tip or is there a method to this one...
- I'll just start to reach you on the others now.
- would be very difficult playing with dreamoonloveAA's graph, slopes too steep
- :D :D :D :D :D :D :D :D lovegd lovegd lovegd lovegd
- I too must admit that I would pay for a game like this (obviously the finished version).
- a lot of level makers made crappy levels
- a kak zakachat?) :D
- I didnt bother putting the medium scores on because they are crap at the moment
- Surprisingly they still run the website.
- :o :o :o :o :o :o :o :o

## Situations

### B03-001 · lobby: en · mat: off
Map: Dantes Peak (Pro 3), 100cc. 2:50 left.
Standings:
1. DanTheMan: finished 0:38.23, 5 crashes
2. Marco (human): finished 0:39.73, 5 crashes
3. liam_w810: best 73%, 9 crashes
4. JayRazr: best 44%, 2 crashes, 120 stunt pts
5. ninja_kid (human): best 44%, 3 crashes, 60 stunt pts
Events: ninja_kid restarted · liam_w810 crashed at 73% (9th crash this map)
Speakers:
- liam_w810: react to your own crash
Write 1–2 lines.

### B03-002 · lobby: ru · mat: off
Map: Dantes Peak (Pro 3), 100cc. 2:50 left.
Standings:
1. КоТэ (human): finished 0:35.46, 5 crashes, 250 stunt pts
2. Den4ik: finished 0:39.70
3. Kolyan_K750: best 79%, 1 crash
4. Lexa_W810: best 8%, 1 crash
Events: Lexa_W810 crashed at 38%
Speakers:
- Den4ik: start teasing or challenging Kolyan_K750 about the standings
- Kolyan_K750: answer back
Write 2–4 lines.

### B03-003 · lobby: ru · mat: off
Map: Abrupt (Pro 4), 325cc. 1:15 left.
Standings:
1. Mops (human): finished 0:57.07
2. nastya_e398: finished 0:57.38, 8 crashes, 120 stunt pts
3. Temych: finished 0:58.39, 4 crashes, 250 stunt pts
4. SaNeK_2007: finished 1:00.94, 1 crash, 60 stunt pts
5. КоТэ (human): best 77%, 8 crashes
6. IlyuhA: best 29%, 8 crashes, 120 stunt pts
Events: КоТэ restarted · Temych crashed at 81% (4th crash this map)
Speakers:
- SaNeK_2007: react to Temych's crash
Write 1–2 lines.

### B03-004 · lobby: ru · mat: on
Map: Crackle (Easy 4), 220cc. 5:00 left.
Standings:
1. Gosha_PRO: no run yet
2. MaksimKa: no run yet
Events: new map: Crackle (Easy 4, 220cc)
Speakers:
- Gosha_PRO: react to the new map
- MaksimKa: react to the new map
Write 1–3 lines.

### B03-005 · lobby: en · mat: off
Map: Seventy Five (Medium 1), 100cc. 0:20 left.
Standings:
1. JayRazr: best 97%, 3 crashes, 120 stunt pts
2. bean (human): best 92%, 5 crashes, 160 stunt pts
3. kev_modz: best 70%, 5 crashes
4. Tommo: best 64%, 8 crashes
5. liam_w810: best 61%, 60 stunt pts
Events: bean: double flip · Tommo: full flip · bean: wheelie 3.8s, 40 pts
Speakers:
- JayRazr: react to bean's stunt
- Tommo: maybe chime in
Write 1–3 lines.

### B03-006 · lobby: ru · mat: off
Map: Cliffhanger (Pro 5), 100cc. 5:00 left.
Standings:
1. DimON: no run yet
2. Lexa_W810: no run yet
3. Olezhka99: no run yet
Events: new map: Cliffhanger (Pro 5, 100cc)
Speakers:
- Olezhka99: react to the new map
Write 1–3 lines.

### B03-007 · lobby: en · mat: on
Map: Abrupt (Pro 4), 100cc. 2:20 left.
Standings:
1. ninja_kid (human): finished 1:15.66, 3 crashes, 60 stunt pts
2. sammy_flip: best 84%, 2 crashes, 120 stunt pts
3. speedy (human): best 55%, 3 crashes, 250 stunt pts
4. Chris_GD: best 31%, 8 crashes
5. kid_flash (human): best 11%, 5 crashes
Events: kid_flash: double flip · kid_flash restarted · ninja_kid set a new track record: 1:15.66 (old record 1:16.05)
Speakers:
- sammy_flip: react to ninja_kid's record
- Chris_GD: maybe chime in
Write 1–3 lines.

### B03-008 · lobby: ru · mat: off
Map: Shorty (Easy 2), 220cc. 3:00 left.
Standings:
1. Katyusha_moto: no run yet
2. KirYxa: no run yet
3. Ruslan (human): no run yet
4. Serega_N73: no run yet
5. КоТэ (human): no run yet
Events: new map: Shorty (Easy 2, 220cc)
Speakers:
- Katyusha_moto: react to the new map
- KirYxa: react to the new map
Write 1–3 lines.

### B03-009 · lobby: en · mat: off
Map: Abrupt (Pro 4), 220cc. 3:20 left.
Standings:
1. xXTylerXx: best 67%, 5 crashes, 60 stunt pts
2. Chris_GD: best 58%, 1 crash
3. sk8r (human): best 53%
4. Tommo: best 47%
5. JayRazr: best 33%
Events: Chris_GD crashed at 43%
Speakers:
- sk8r (human): write first: asks whether the others are bots
- Tommo: reply to sk8r
Write 2–4 lines.

### B03-010 · lobby: ru · mat: off
Map: Crackle (Easy 4), 325cc. 3:20 left.
Standings:
1. Olezhka99: finished 0:14.63, 1 crash, 250 stunt pts
2. xXx_Killer (human): finished 0:15.14, 1 crash
3. KirYxa: finished 0:15.70, 3 crashes, 120 stunt pts
4. MaksimKa: finished 0:16.61, 1 crash
5. Serega_N73: finished 0:17.93, 2 crashes
Events: MaksimKa crashed at 56% · xXx_Killer finished in 0:15.14 and took the lead from Olezhka99
Speakers:
- Olezhka99: react to xXx_Killer's finish
- Olezhka99: you just lost the lead; respond
- xXx_Killer (human): may answer
Write 1–4 lines.

### B03-011 · lobby: ru · mat: off
Map: Climb Trial (Easy 9), 100cc. 4:50 left.
Standings:
1. Kolyan_K750: finished 0:36.11, 8 crashes, 60 stunt pts
2. Katyusha_moto: finished 0:38.45
3. ded_moroz (human): best 60%, 3 crashes, 250 stunt pts
4. Serega_N73: best 45%, 1 crash
5. MaksimKa: best 34%, 5 crashes
Events: Katyusha_moto crashed at 36% · Kolyan_K750 crashed at 11%
Speakers:
- Serega_N73: lull: bring up mods, track packs, skins, editors or phones
- Katyusha_moto: answer
Write 1–3 lines.

### B03-012 · lobby: en · mat: off
Map: Intense (Pro 7), 175cc. 4:00 left.
Standings:
1. Tommo: no run yet
2. benny: no run yet
3. liam_w810: no run yet
4. sammy_flip: no run yet
Events: new map: Intense (Pro 7, 175cc)
Speakers:
- sammy_flip: react to the new map
- liam_w810: react to the new map
Write 1–3 lines.

### B03-013 · lobby: en · mat: off
Map: Blocks (Medium 6), 220cc. 1:15 left.
Standings:
1. sammy_flip: best 60%, 9 crashes
2. xXTylerXx: best 46%, 3 crashes, 60 stunt pts
Events: sammy_flip crashed at 60% (9th crash this map)
Speakers:
- xXTylerXx: react to sammy_flip's crash
- sammy_flip: maybe chime in
Write 1–3 lines.

### B03-014 · lobby: ru · mat: off
Map: Intro (Easy 1), 220cc. 0:40 left.
Standings:
1. DimON: finished 0:16.21, 5 crashes, 220 stunt pts
2. Serega_N73: best 83%
3. Mishanya: best 65%, 120 stunt pts
4. Шумахер (human): best 19%, 3 crashes, 250 stunt pts
Events: DimON: stoppy 2.2s + triple flip · Serega_N73 restarted · DimON: double flip + triple flip, 160 pts
Speakers:
- Serega_N73: react to DimON's stunt
Write 1–2 lines.

### B03-015 · lobby: en · mat: on
Map: Undertaker (Pro 5), 220cc. 4:00 left.
Standings:
1. mike_n73: no run yet
2. nate_crash: no run yet
3. xXTylerXx: no run yet
Events: new map: Undertaker (Pro 5, 220cc)
Speakers:
- nate_crash: react to the new map
Write 1–3 lines.

### B03-016 · lobby: en · mat: off
Map: Undertaker (Pro 5), 175cc. 4:00 left.
Standings:
1. JayRazr: best 78%, 1 crash, 60 stunt pts
2. Tommo: best 78%, 3 crashes, 120 stunt pts
3. mike_n73: best 39%
4. liam_w810: best 6%, 1 crash, 120 stunt pts
5. noobmaster (human): best 5%, 2 crashes
Events: JayRazr restarted · noobmaster restarted
Speakers:
- JayRazr: lull: bring up mods, track packs, skins, editors or phones
- Tommo: answer
Write 1–3 lines.

### B03-017 · lobby: ru · mat: off
Map: Hillclimb (Medium 4), 100cc. Results screen.
Standings:
1. Sanya (human): finished 0:30.72, 2 crashes
2. Olezhka99: finished 0:31.41, 1 crash
3. Kostya (human): finished 0:32.25, 3 crashes, 60 stunt pts
4. vovan_siemens: finished 0:45.38, 5 crashes, 60 stunt pts
5. IlyuhA: best 63%
Events: Kostya: full flip · map over. Winner: Sanya; stunt winner: vovan_siemens (60 pts)
Speakers:
- vovan_siemens: react to the results (your place)
Write 1–2 lines.

### B03-018 · lobby: ru · mat: off
Map: Dantes Peak (Pro 3), 220cc. 2:50 left.
Standings:
1. MaksimKa: best 80%, 1 crash, 250 stunt pts
2. xXx_Killer (human): best 68%, 1 crash
3. Vitalik: best 56%, 220 stunt pts
4. Kolyan_K750: best 52%, 1 crash
5. Igor2010 (human): best 24%, 1 crash
Events: Igor2010: stoppy 1.1s + air 5.4s + full flip · Vitalik: wheelie 6.2s + stoppy 3.6s · Vitalik: stoppy 3.1s + double flip + full flip, 160 pts
Speakers:
- Kolyan_K750: react to Vitalik's stunt
- Vitalik: maybe chime in
Write 1–3 lines.

### B03-019 · lobby: en · mat: off
Map: Blocks (Medium 6), 325cc. 4:00 left.
Standings:
1. nate_crash: best 86%, 8 crashes, 120 stunt pts
2. sammy_flip: best 76%, 1 crash
3. kev_modz: best 43%, 1 crash
4. jess (human): best 36%, 5 crashes, 120 stunt pts
Events: kev_modz crashed at 40% · nate_crash restarted · sammy_flip crashed at 31% (1st crash this map)
Speakers:
- nate_crash: react to sammy_flip's crash
Write 1–2 lines.

### B03-020 · lobby: ru · mat: off
Map: Vortex Bowl (Pro 4), 175cc. Results screen.
Standings:
1. Olezhka99: finished 0:31.36, 120 stunt pts
2. Kolyan_K750: finished 0:38.93
3. KirYxa: finished 0:41.54, 60 stunt pts
4. Lena (human): finished 0:44.90
5. nastya_e398: no run yet
Events: Lena: wheelie 5.9s + stoppy 4.9s · Kolyan_K750: air 5.9s · map over. Winner: Olezhka99; stunt winner: Olezhka99 (120 pts)
Speakers:
- nastya_e398: react to the results (your place)
- Olezhka99: react to the results (your place)
Write 1–3 lines.

### B03-021 · lobby: ru · mat: off
Map: Climb Trial (Easy 9), 325cc. 1:40 left.
Standings:
1. Zhenek: finished 0:16.09, 1 crash
2. Mishanya: finished 0:20.63, 3 crashes, 120 stunt pts
3. MaksimKa: best 93%, 2 crashes, 60 stunt pts
Events: MaksimKa crashed at 83% · Mishanya crashed at 58%
Speakers:
- Mishanya: start teasing or challenging Zhenek about the standings
- Zhenek: answer back
Write 2–4 lines.

### B03-022 · lobby: ru · mat: off
Map: Stairway (Medium 8), 325cc. 2:20 left.
Standings:
1. MaksimKa: finished 0:26.07, 140 stunt pts
2. Belka (human): no run yet, 60 stunt pts
3. KirYxa: no run yet, 250 stunt pts
4. Serega_N73: no run yet
Events: MaksimKa: air 6.3s + double flip, 140 pts
Speakers:
- KirYxa: react to MaksimKa's stunt
Write 1–2 lines.

### B03-023 · lobby: en · mat: on
Map: Deep (Easy 6), 100cc. 0:20 left.
Standings:
1. Kayla (human): best 66%, 1 crash, 120 stunt pts
2. Tommo: best 62%, 5 crashes, 250 stunt pts
3. liam_w810: best 50%, 8 crashes
4. sammy_flip: best 34%, 1 crash
5. Chris_GD: best 31%, 2 crashes
6. kev_modz: best 13%, 3 crashes, 60 stunt pts
Events: Tommo crashed at 93%
Speakers:
- Kayla (human): write first: brags about his own time
- kev_modz: reply to Kayla
Write 2–4 lines.

### B03-024 · lobby: ru · mat: on
Map: Gravity Well (Pro 6), 100cc. 2:50 left.
Standings:
1. Lena (human): best 82%
2. Mishanya: best 52%, 3 crashes
3. player228 (human): best 52%, 120 stunt pts
4. Vasyan (human): best 33%, 3 crashes
5. NikitoS: best 15%, 2 crashes
Speakers:
- NikitoS: start teasing or challenging Mishanya about the standings
- Mishanya: answer back
Write 2–4 lines.

### B03-025 · lobby: ru · mat: off
Map: Blocks (Medium 6), 175cc. 1:00 left.
Standings:
1. NikitoS: finished 0:33.74, 1 crash
2. ghost_rider (human): best 53%, 3 crashes, 120 stunt pts
3. player228 (human): best 22%
4. Temych: best 19%, 8 crashes, 250 stunt pts
Events: 60 seconds left
Speakers:
- NikitoS: react to time running out
Write 1–2 lines.

### B03-026 · lobby: ru · mat: off
Map: 100% (Pro 8), 100cc. 0:20 left.
Standings:
1. Den4ik: finished 1:10.85, 2 crashes, 120 stunt pts
2. ProstoDima (human): finished 1:13.26, 2 crashes
3. Pashok: best 95%, 5 crashes
4. StaS_X: best 76%, 8 crashes
5. Olezhka99: best 52%, 8 crashes
6. Katyusha_moto: best 22%, 5 crashes
Speakers:
- Pashok: start teasing or challenging Katyusha_moto about the standings
- Katyusha_moto: answer back
Write 2–4 lines.

### B03-027 · lobby: ru · mat: off
Map: Bumps (Medium 7), 325cc. 5:00 left.
Standings:
1. Kolyan_K750: no run yet
2. Lexa_W810: no run yet
3. Olezhka99: no run yet
4. Roma_GD: no run yet
5. nastya_e398: no run yet
Events: new map: Bumps (Medium 7, 325cc)
Speakers:
- nastya_e398: react to the new map
- Kolyan_K750: react to the new map
Write 1–3 lines.

### B03-028 · lobby: ru · mat: off
Map: Saddle Gap (Medium 9), 175cc. 0:40 left.
Standings:
1. Pashok: best 36%, 8 crashes
2. xXx_Killer (human): best 27%
3. Den4ik: best 24%, 1 crash
4. KirYxa: best 12%, 1 crash
5. MaksimKa: best 12%, 1 crash, 250 stunt pts
Events: KirYxa: full flip · Den4ik restarted
Speakers:
- xXx_Killer (human): write first: praises someone's ride
- Pashok: reply to xXx_Killer
Write 2–4 lines.

### B03-029 · lobby: ru · mat: off
Map: Modesty (Medium 5), 325cc. 3:20 left.
Standings:
1. КоТэ (human): finished 0:20.29, 3 crashes, 60 stunt pts
2. Тёма (human): finished 0:28.03, 1 crash, 60 stunt pts
3. Temych: best 54%, 3 crashes, 60 stunt pts
4. Mishanya: best 47%, 2 crashes
5. NikitoS: best 28%, 3 crashes, 60 stunt pts
6. Zhenek: best 26%, 1 crash, 120 stunt pts
Events: КоТэ set a new track record: 0:20.29 (old record 0:21.54)
Speakers:
- NikitoS: react to КоТэ's record
Write 1–2 lines.

### B03-030 · lobby: ru · mat: off
Map: Dantes Peak (Pro 3), 175cc. 4:50 left.
Standings:
1. КоТэ (human): finished 0:39.49, 8 crashes, 120 stunt pts
2. Lexa_W810: finished 0:46.51, 250 stunt pts
3. KirYxa: best 54%, 8 crashes
4. Ruslan (human): best 28%
Events: Lexa_W810 finished in 0:46.51 (personal best)
Speakers:
- Lexa_W810: react to your own finish
Write 1–2 lines.

### B03-031 · lobby: ru · mat: off
Map: Deep (Easy 6), 100cc. 3:20 left.
Standings:
1. Vitalik: finished 0:22.38, 8 crashes
2. MaksimKa: best 44%, 8 crashes
Events: Vitalik: stoppy 6.0s
Speakers:
- MaksimKa: start teasing or challenging Vitalik about the standings
- Vitalik: answer back
Write 2–4 lines.

### B03-032 · lobby: ru · mat: off
Map: Floorboards (Pro 1), 325cc. 1:40 left.
Standings:
1. Sanya (human): best 92%, 5 crashes
2. Igor2010 (human): best 89%, 5 crashes
3. Мотобайкер (human): best 78%, 2 crashes, 60 stunt pts
4. DimON: best 75%, 2 crashes
5. MaksimKa: best 71%, 8 crashes, 250 stunt pts
6. KirYxa: best 42%, 5 crashes, 250 stunt pts
7. Kolyan_K750: best 36%, 60 stunt pts
Events: MaksimKa: wheelie 5.4s + double flip · Kolyan_K750 restarted
Speakers:
- Igor2010 (human): write first: praises someone's ride
- MaksimKa: reply to Igor2010
- KirYxa: maybe chime in
Write 2–5 lines.

### B03-033 · lobby: en · mat: on
Map: Hillclimb (Medium 4), 100cc. 1:40 left.
Standings:
1. bean (human): finished 0:25.88, 1 crash
2. benny: finished 0:30.65, 1 crash
3. mike_n73: best 90%, 3 crashes
4. Leo (human): best 25%, 8 crashes
5. sammy_flip: best 20%, 1 crash
Events: bean crashed at 15% · zoe left
Speakers:
- sammy_flip: react to zoe leaving
Write 1–2 lines.

### B03-034 · lobby: ru · mat: off
Map: 100% Redux (Pro 1), 325cc. 3:20 left.
Standings:
1. Kostya (human): finished 0:38.09, 1 crash
2. Gosha_PRO: finished 0:41.47, 3 crashes
3. Katyusha_moto: best 56%, 1 crash, 120 stunt pts
4. Mishanya: best 34%, 1 crash, 120 stunt pts
Events: Kostya finished in 0:38.09 (personal best)
Speakers:
- Mishanya: react to Kostya's finish
- Katyusha_moto: maybe chime in
- Kostya (human): may answer
Write 1–4 lines.

### B03-035 · lobby: ru · mat: on
Map: Slope (Easy 3), 100cc. 4:50 left.
Standings:
1. Olezhka99: finished 0:14.14, 2 crashes, 250 stunt pts
2. nastya_e398: finished 0:15.86, 1 crash
3. КоТэ (human): finished 0:16.94, 5 crashes, 200 stunt pts
4. Pashok: finished 0:17.33, 1 crash
5. andrew (human): best 42%, 8 crashes
Events: andrew crashed at 51% · Olezhka99 restarted · КоТэ: air 4.0s + air 2.2s, 80 pts · Stunt of the Minute: КоТэ — air 4.0s + air 2.2s, 80 pts
Speakers:
- nastya_e398: react to КоТэ's stunt
- Olezhka99: maybe chime in
Write 1–3 lines.

### B03-036 · lobby: ru · mat: off
Map: Cliff (Easy 7), 100cc. 3:20 left.
Standings:
1. Dark_Knight (human): finished 0:16.10, 3 crashes, 250 stunt pts
2. nastya_e398: finished 0:17.33, 1 crash, 250 stunt pts
3. Kolyan_K750: finished 0:18.08, 2 crashes
4. lolkek (human): finished 0:20.05, 5 crashes, 120 stunt pts
5. Vasyan (human): finished 0:20.36, 3 crashes
6. StaS_X: best 60%, 2 crashes, 250 stunt pts
Events: StaS_X crashed at 8% (2nd crash this map)
Speakers:
- nastya_e398: react to StaS_X's crash
- Kolyan_K750: maybe chime in
Write 1–3 lines.

### B03-037 · lobby: ru · mat: off
Map: Gauntlet 110 (Pro 9), 175cc. 4:00 left.
Standings:
1. Vitalik: best 95%, 5 crashes
2. andrew (human): best 43%, 8 crashes
3. Serega_N73: best 35%, 1 crash
4. Lena (human): best 15%, 2 crashes, 250 stunt pts
5. MaksimKa: best 12%, 8 crashes
Events: Vitalik restarted
Speakers:
- Vitalik: nothing is happening; say something idle (in character)
Write 1–3 lines.

### B03-038 · lobby: ru · mat: on
Map: Crest Flow (Easy 2), 175cc. 0:40 left.
Standings:
1. DimON: finished 0:11.36, 8 crashes, 250 stunt pts
2. NikitoS: finished 0:13.22
3. Мотобайкер (human): best 77%
4. Gosha_PRO: best 76%, 1 crash, 250 stunt pts
5. Kostya (human): best 51%, 1 crash
6. Temych: best 39%, 5 crashes, 120 stunt pts
7. Kolyan_K750: best 25%, 8 crashes, 60 stunt pts
8. Igor2010 (human): best 16%, 1 crash, 250 stunt pts
Events: Igor2010: wheelie 6.0s · Temych restarted · Gosha_PRO crashed at 30% (1st crash this map)
Speakers:
- Temych: react to Gosha_PRO's crash
- DimON: maybe chime in
Write 1–3 lines.

### B03-039 · lobby: en · mat: on
Map: Drop Canyon (Medium 5), 220cc. Results screen.
Standings:
1. xXTylerXx: finished 0:14.75, 2 crashes
2. DanTheMan: best 85%, 8 crashes, 120 stunt pts
3. noobmaster (human): best 44%, 120 stunt pts
4. Chris_GD: best 36%, 60 stunt pts
5. Leo (human): best 12%, 5 crashes
Events: xXTylerXx crashed at 37% · xXTylerXx crashed at 85%
Speakers:
- xXTylerXx: lull: bring up mods, track packs, skins, editors or phones
Write 1–3 lines.

### B03-040 · lobby: en · mat: off
Map: Modesty (Medium 5), 220cc. 4:50 left.
Standings:
1. xXTylerXx: finished 0:38.40
2. sammy_flip: finished 0:45.68, 2 crashes
3. kev_modz: best 48%, 8 crashes, 250 stunt pts
4. Emz: best 38%, 8 crashes
5. ollie (human): best 19%, 5 crashes
Events: xXTylerXx finished in 0:38.40 (personal best)
Speakers:
- xXTylerXx: react to your own finish
- Emz: maybe chime in
Write 1–3 lines.

### B03-041 · lobby: ru · mat: on
Map: Intense (Pro 7), 175cc. 0:20 left.
Standings:
1. MaksimKa: best 88%
2. Katyusha_moto: best 55%, 1 crash, 250 stunt pts
3. lolkek (human): best 38%, 2 crashes, 120 stunt pts
4. artem_razr: best 32%, 2 crashes
5. Mishanya: best 29%, 1 crash, 120 stunt pts
6. IlyuhA: best 8%
Events: lolkek crashed at 74% · Katyusha_moto restarted
Speakers:
- lolkek (human): write first: asks artem_razr something directly, by name
- artem_razr: reply to lolkek
- Katyusha_moto: maybe chime in
Write 2–5 lines.

### B03-042 · lobby: ru · mat: off
Map: Cliffhanger (Pro 5), 325cc. Results screen.
Standings:
1. SaNeK_2007: best 60%, 1 crash
2. DimON: best 54%
3. Igor2010 (human): best 47%, 1 crash
4. Lena (human): best 40%, 120 stunt pts
Speakers:
- DimON: lull: bring up mods, track packs, skins, editors or phones
- SaNeK_2007: answer
Write 1–3 lines.

### B03-043 · lobby: ru · mat: off
Map: Intense (Pro 7), 220cc. 3:20 left.
Standings:
1. IlyuhA: best 45%, 1 crash
2. Sanya (human): best 42%, 1 crash
3. nastya_e398: best 34%, 5 crashes, 120 stunt pts
4. andrew (human): best 23%
Speakers:
- IlyuhA: start teasing or challenging andrew about the standings
- andrew (human): answer back
Write 2–4 lines.

### B03-044 · lobby: ru · mat: off
Map: Bumps (Medium 7), 220cc. 1:15 left.
Standings:
1. AndreY_C65: finished 0:45.17, 1 crash
2. Temych: best 93%, 1 crash
3. Lena (human): best 70%, 5 crashes, 60 stunt pts
4. Olezhka99: best 63%, 3 crashes
Events: Temych restarted · Lena: stoppy 2.1s + full flip
Speakers:
- Lena (human): write first: brags about his own time
- Olezhka99: reply to Lena
Write 2–4 lines.

### B03-045 · lobby: en · mat: off
Map: Twin Peaks (Easy 8), 325cc. 2:20 left.
Standings:
1. nate_crash: finished 0:30.63, 250 stunt pts
2. DanTheMan: no run yet
3. JayRazr: no run yet, 120 stunt pts
4. Tommo: no run yet, 60 stunt pts
5. dirtbike99 (human): no run yet
6. noobmaster (human): no run yet
7. sk8r (human): no run yet
Events: noobmaster restarted · sk8r: triple flip + wheelie 4.0s + full flip
Speakers:
- DanTheMan: nothing is happening; say something idle (in character)
- JayRazr: maybe answer
Write 1–3 lines.

### B03-046 · lobby: ru · mat: on
Map: Seventy Five (Medium 1), 325cc. 2:00 left.
Standings:
1. Belka (human): no run yet
2. Olezhka99: no run yet
3. SaNeK_2007: no run yet
4. StaS_X: no run yet
5. lolkek (human): no run yet
Events: new map: Seventy Five (Medium 1, 325cc)
Speakers:
- StaS_X: react to the new map
- SaNeK_2007: react to the new map
Write 1–3 lines.

### B03-047 · lobby: ru · mat: off
Map: Needle Crest (Pro 3), 220cc. Results screen.
Standings:
1. Lexa_W810: finished 0:45.15, 60 stunt pts
2. NikitoS: finished 0:47.60
3. lolkek (human): finished 0:56.08
4. Igor2010 (human): no run yet
5. Temych: no run yet, 120 stunt pts
6. ghost_rider (human): no run yet, 250 stunt pts
Events: Lexa_W810 restarted · map over. Winner: Lexa_W810; stunt winner: ghost_rider (250 pts)
Speakers:
- NikitoS: react to the results (your place)
- Lexa_W810: react to the results (your place)
- Temych: react to the results (your place)
Write 1–4 lines.

### B03-048 · lobby: ru · mat: off
Map: Abrupt (Pro 4), 220cc. 0:40 left.
Standings:
1. KirYxa: finished 0:48.44, 3 crashes, 60 stunt pts
2. Roma_GD: best 28%, 1 crash
3. artem_razr: best 6%, 3 crashes, 60 stunt pts
Events: KirYxa set a new track record: 0:48.44 (old record 0:49.48)
Speakers:
- artem_razr: react to KirYxa's record
- Roma_GD: maybe chime in
Write 1–3 lines.

### B03-049 · lobby: ru · mat: off
Map: Trenches (Medium 10), 175cc. 0:20 left.
Standings:
1. lolkek (human): finished 0:11.08, 1 crash
2. xXx_Killer (human): best 87%
3. Mishanya: best 71%, 8 crashes, 60 stunt pts
4. KirYxa: best 64%, 120 stunt pts
5. NikitoS: best 44%
6. Temych: best 43%, 2 crashes
Events: lolkek restarted · lolkek set a new track record: 0:11.08 (old record 0:11.60)
Speakers:
- KirYxa: react to lolkek's record
- Mishanya: maybe chime in
Write 1–3 lines.

### B03-050 · lobby: en · mat: off
Map: Trenches (Medium 10), 325cc. 3:20 left.
Standings:
1. mike_n73: best 73%, 4 crashes
2. benny: best 54%, 1 crash, 250 stunt pts
Events: mike_n73 crashed at 73% (4th crash this map)
Speakers:
- mike_n73: react to mike_n73's crash
- benny: maybe chime in
Write 1–3 lines.

### B03-051 · lobby: ru · mat: off
Map: Razor Ridge (Medium 7), 100cc. 0:20 left.
Standings:
1. Mops (human): finished 0:19.93, 1 crash
2. vovan_siemens: best 73%
3. NikitoS: best 59%, 1 crash
4. Gosha_PRO: best 43%, 1 crash, 60 stunt pts
5. ded_moroz (human): best 7%, 8 crashes, 120 stunt pts
Events: Gosha_PRO crashed at 11% · NikitoS crashed at 37% · Mops finished in 0:19.93 (personal best)
Speakers:
- Gosha_PRO: react to Mops's finish
- vovan_siemens: maybe chime in
- Mops (human): may answer
Write 1–4 lines.

### B03-052 · lobby: ru · mat: off
Map: Indoor (Medium 1), 220cc. Results screen.
Standings:
1. Шумахер (human): finished 0:17.46
2. Den4ik: finished 0:17.60
3. Gosha_PRO: finished 0:19.92
4. Dark_Knight (human): no run yet, 120 stunt pts
5. Mops (human): no run yet, 60 stunt pts
6. Serega_N73: no run yet
7. StaS_X: no run yet
Events: StaS_X crashed at 40% · Mops: stoppy 6.2s · map over. Winner: Шумахер; stunt winner: Dark_Knight (120 pts)
Speakers:
- Serega_N73: react to the results (your place)
- StaS_X: react to the results (your place)
Write 1–3 lines.

### B03-053 · lobby: en · mat: off
Map: Tip top (Pro 2), 175cc. 2:20 left.
Standings:
1. kev_modz: finished 0:52.05, 3 crashes, 250 stunt pts
2. Chris_GD: best 97%, 1 crash
3. Tommo: best 68%, 2 crashes
4. xXTylerXx: best 62%, 3 crashes
5. Leo (human): best 35%, 1 crash, 250 stunt pts
Events: Tommo restarted · xXTylerXx: triple flip · Chris_GD crashed at 97% (1st crash this map)
Speakers:
- kev_modz: react to Chris_GD's crash
Write 1–2 lines.

### B03-054 · lobby: ru · mat: on
Map: Savvy (Easy 10), 220cc. 2:20 left.
Standings:
1. Olezhka99: finished 0:26.19, 9 crashes, 250 stunt pts
2. MaksimKa: finished 0:29.77, 8 crashes
3. andrew (human): finished 0:32.34, 1 crash, 250 stunt pts
4. Kolyan_K750: finished 0:32.55, 1 crash
5. Zhenek: best 69%
Events: Olezhka99 crashed at 25% (9th crash this map)
Speakers:
- Kolyan_K750: react to Olezhka99's crash
- Zhenek: maybe chime in
Write 1–3 lines.

### B03-055 · lobby: en · mat: on
Map: Downhill (Medium 3), 325cc. 3:20 left.
Standings:
1. speedy (human): best 54%, 1 crash
2. JayRazr: no run yet, 120 stunt pts
3. kev_modz: no run yet
4. sammy_flip: no run yet, 120 stunt pts
Events: speedy crashed at 69% · speedy crashed at 54% (1st crash this map)
Speakers:
- JayRazr: react to speedy's crash
Write 1–2 lines.

### B03-056 · lobby: ru · mat: off
Map: Drop Canyon (Medium 5), 220cc. 1:15 left.
Standings:
1. Vasyan (human): finished 0:41.86, 8 crashes
2. ProstoDima (human): finished 0:53.15, 2 crashes, 60 stunt pts
3. IlyuhA: finished 0:54.43, 1 crash
4. Olezhka99: best 92%, 1 crash, 120 stunt pts
5. Belka (human): best 89%, 1 crash
6. KirYxa: best 79%
7. DimON: best 70%, 3 crashes, 250 stunt pts
8. Serega_N73: best 67%, 1 crash
Events: Olezhka99 crashed at 56%
Speakers:
- Olezhka99: start teasing or challenging IlyuhA about the standings
- IlyuhA: answer back
Write 2–4 lines.

### B03-057 · lobby: ru · mat: off
Map: Cliff (Easy 7), 220cc. 3:20 left.
Standings:
1. Dark_Knight (human): finished 0:27.55, 3 crashes
2. AndreY_C65: finished 0:32.74, 1 crash, 120 stunt pts
3. StaS_X: finished 0:33.13, 2 crashes, 120 stunt pts
4. vovan_siemens: best 72%, 1 crash, 60 stunt pts
Events: Dark_Knight crashed at 24% · vovan_siemens restarted
Speakers:
- Dark_Knight (human): write first: off-topic: school, homework, his phone, it is late
- StaS_X: reply to Dark_Knight
Write 2–4 lines.

### B03-058 · lobby: ru · mat: off
Map: Abrupt (Pro 4), 100cc. 3:20 left.
Standings:
1. nastya_e398: finished 0:58.13, 1 crash
2. Mishanya: finished 0:59.04, 120 stunt pts
3. Тёма (human): best 97%, 1 crash, 60 stunt pts
4. Ruslan (human): best 85%, 1 crash
5. lolkek (human): best 39%, 8 crashes
6. NikitoS: best 19%, 1 crash
Speakers:
- Ruslan (human): write first: asks whether the others are bots
- Mishanya: reply to Ruslan
Write 2–4 lines.

### B03-059 · lobby: ru · mat: off
Map: Original (Easy 9), 325cc. 4:50 left.
Standings:
1. Igor2010 (human): finished 0:16.47, 60 stunt pts
2. NikitoS: finished 0:16.50, 5 crashes, 120 stunt pts
3. vovan_siemens: finished 0:16.65, 5 crashes
4. Vasyan (human): finished 0:17.34, 3 crashes, 120 stunt pts
5. Lexa_W810: finished 0:18.49, 3 crashes
6. MaksimKa: best 88%, 60 stunt pts
7. ded_moroz (human): best 88%
Events: ded_moroz crashed at 31% · ded_moroz crashed at 12%
Speakers:
- Lexa_W810: start teasing or challenging NikitoS about the standings
- NikitoS: answer back
Write 2–4 lines.

### B03-060 · lobby: ru · mat: off
Map: Ninety Nine (Medium 10), 175cc. 4:50 left.
Standings:
1. Den4ik: finished 0:33.82
2. Olezhka99: best 62%, 1 crash
3. DimON: best 39%, 2 crashes, 120 stunt pts
4. Lena (human): best 19%, 8 crashes, 60 stunt pts
Speakers:
- Lena (human): write first: praises someone's ride
- Den4ik: reply to Lena
- Olezhka99: maybe chime in
Write 2–5 lines.

## Output format

Reply with **one fenced code block** of JSON lines, one message per line, in situation order:

```jsonl
{"s": "B03-001", "who": "Kolyan_K750", "text": "ахахаха опять на 61%)))"}
{"s": "B03-001", "who": "DimON", "text": "шея как у жирафа уже"}
{"s": "B03-002", "who": "Vasyan", "text": "как прыгать на этой яме??"}
{"s": "B03-002", "who": "Lexa_W810", "text": "газ держи и назад наклон", "mat": false}
```

- `s` is the situation id, `who` the speaker exactly as listed, `text` the message.
- Add `"mat": true` on any line with profanity (only possible in `mat: on` situations).
- Cover **every** situation, 1–4 lines each (the hint says how many). No commentary outside the
  code block.
- If you run out of space, stop after a complete situation; I will reply "continue" and you
  carry on from the next situation id, in the same format.
