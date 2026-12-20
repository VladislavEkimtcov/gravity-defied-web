# Chat lines for race-lobby kids: batch 18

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

- молодец
- как пройти лвл preved в этом моде?)
- есть кто? :/
- етот на каком сайте
- я уже давно PRO прошёл, ща прохожу кучу других
- Мне проверить не на чем.
- чё за вопрос?
- Зачем этот уровень вообще добавили туда?
- ну кому не охото проходить уровни просто сделает то что сказано!
- Ето точно..))
- Админ почему мой инвайт не работает?
- типо вместо мотика сани и олени ? unknown
- А когда конкурс?
- а что за гравити где большая скорость игры и музыка при разбивании, входе в меню и финише
- Давно не скачивали
- уровень <sortir> немогу пройти, а мод прикольный
- а я думал, что он вышел?
- ты дату видел когда я это писал? :D
- Все в классе пацаны играли
- ыыы тока собралсо выложить
- Вот мой
- У меня есть прикольная графити с музыкой
- WOW это круто)))
- Это французкая певица
- Доо =)
- ну тогда подрочи на меня, красавчег!
- я не панимаю как тут вылажить свои трасы
- А как же этот, динго?
- как скачать ??????
- Есть моды на игру?
- Сделай такую опцию лично для меня.
- как граву создать???
- с этим тебе нужно к програмёру :) а как у тя вообще звук играет в игре или нет?
- Сделай САМИЕ сложние уровни просто льогкие ТУПИЕ B) B) B) B)
- Привет всем
- Выложите кто нить у кого без глюков идёт чтоб я себе скачал и установил
- на уроках
- Обсуждаем мои моды
- Нет возможности. Я в контакте с мобилы сижу
- на моём нокиа эта игра не пошла, не верный формат jar
- может вам и неинтересно мое любительское мнение но помоему новая гравити была бы не такой хорошей как первая часть
- Пацаны слыхали Gravity Defied
- Я всю игру прошёл!
- забей блин.
- в обычную граву. и никак не разберусь как вкл. выкл. сделать :(
- Я думаю нужно чтоб уровни программа брала на SD карте, в виде файла со своим расширением.
- Зробіть можливість вибору транспорту!!)
- Рекомендую при редактировании трека выключать перспективу в настройках.
- eto vtoroi kontruktornii mod tot toze konkstruktornii
- Ive been playig this great game, but how do i check my times.
- if you want the full version...
- I loved it till certain point when it turned into straight frustration.
- netu faila yad scare
- Yeah man do that for sure.. thats what i've been wanting for ages.. just can't be bothered to do it myself...
- I too will buy this game.
- :o :o :o :o :o
- How about the total time for the whole game?
- da da igra soper molodetz
- Can someone PM me the groups or send me the file to my email? thank you
- :o :o :o :o :o :o :o :o
- Write out d names of d tracks so I can check how true ur records are..
- %) lovegd %) %) %)

## Situations

### B18-001 · lobby: ru · mat: on
Map: Needle Crest (Pro 3), 220cc. 4:00 left.
Standings:
1. vovan_siemens: best 96%
2. KirYxa: best 83%, 2 crashes
3. ded_moroz (human): best 48%, 60 stunt pts
4. Olezhka99: best 37%, 90 stunt pts
5. Kolyan_K750: best 24%, 5 crashes
6. Mops (human): best 9%, 3 crashes, 250 stunt pts
Events: Kolyan_K750: triple flip · Olezhka99: full flip + stoppy 3.4s, 90 pts · Stunt of the Minute: Olezhka99 — full flip + stoppy 3.4s, 90 pts
Speakers:
- vovan_siemens: react to Olezhka99's stunt
Write 1–2 lines.

### B18-002 · lobby: ru · mat: off
Map: Twin Peaks (Easy 8), 325cc. 1:15 left.
Standings:
1. Den4ik: finished 0:21.31
2. Katyusha_moto: finished 0:27.55, 120 stunt pts
3. Gosha_PRO: no run yet
4. Kolyan_K750: no run yet, 60 stunt pts
5. Olezhka99: no run yet
6. player228 (human): no run yet
7. Мотобайкер (human): no run yet
Events: Gosha_PRO: air 1.1s · Den4ik finished in 0:21.31 (personal best)
Speakers:
- Gosha_PRO: react to Den4ik's finish
Write 1–2 lines.

### B18-003 · lobby: ru · mat: off
Map: Modesty (Medium 5), 325cc. 2:50 left.
Standings:
1. Katyusha_moto: finished 0:52.70, 1 crash
2. MaksimKa: best 67%
3. Olezhka99: best 45%, 1 crash, 60 stunt pts
4. Temych: best 33%, 8 crashes
5. IlyuhA: best 19%, 3 crashes, 120 stunt pts
Events: Vasyan left
Speakers:
- Olezhka99: react to Vasyan leaving
Write 1–2 lines.

### B18-004 · lobby: en · mat: off
Map: Switchback (Medium 3), 100cc. 2:50 left.
Standings:
1. xXTylerXx: finished 0:51.74, 5 crashes
2. player1 (human): finished 0:58.81, 8 crashes, 120 stunt pts
3. kev_modz: best 94%, 250 stunt pts
4. nate_crash: best 51%
5. Emz: best 31%, 5 crashes
Events: kev_modz: stoppy 5.9s + stoppy 5.9s + stoppy 4.3s
Speakers:
- xXTylerXx: start teasing or challenging Emz about the standings
- Emz: answer back
Write 2–4 lines.

### B18-005 · lobby: ru · mat: off
Map: Double Dip (Easy 7), 325cc. 0:20 left.
Standings:
1. MaksimKa: finished 0:18.25, 2 crashes, 60 stunt pts
2. ded_moroz (human): finished 0:18.79, 2 crashes, 120 stunt pts
3. player228 (human): finished 0:23.12, 1 crash, 60 stunt pts
4. IlyuhA: best 91%, 1 crash, 90 stunt pts
5. KirYxa: best 76%, 8 crashes
6. Serega_N73: best 62%, 1 crash
7. DimON: best 60%, 1 crash, 60 stunt pts
8. Belka (human): best 14%, 1 crash, 60 stunt pts
Events: MaksimKa crashed at 21% · ded_moroz crashed at 34% · IlyuhA: triple flip, 90 pts
Speakers:
- KirYxa: react to IlyuhA's stunt
Write 1–2 lines.

### B18-006 · lobby: en · mat: off
Map: Original (Easy 9), 175cc. 4:50 left.
Standings:
1. Tommo: finished 0:16.33, 1 crash
2. bean (human): finished 0:19.45, 2 crashes, 60 stunt pts
3. player1 (human): best 79%, 5 crashes, 120 stunt pts
4. JayRazr: best 77%, 2 crashes, 120 stunt pts
5. xXTylerXx: best 45%, 1 crash, 250 stunt pts
6. Chris_GD: best 11%, 3 crashes
Events: Tommo finished in 0:16.33 (personal best)
Speakers:
- Chris_GD: react to Tommo's finish
- xXTylerXx: maybe chime in
Write 1–3 lines.

### B18-007 · lobby: ru · mat: off
Map: Spikehops (Medium 8), 325cc. 1:15 left.
Standings:
1. MaksimKa: finished 0:28.91, 3 crashes
2. ghost_rider (human): best 92%, 2 crashes, 60 stunt pts
3. Roma_GD: best 82%, 1 crash
4. nastya_e398: best 30%, 250 stunt pts
5. Olezhka99: best 11%, 60 stunt pts
6. vovan_siemens: best 10%, 8 crashes
Events: nastya_e398 restarted · MaksimKa finished in 0:28.91 and took the lead from ghost_rider
Speakers:
- vovan_siemens: react to MaksimKa's finish
Write 1–2 lines.

### B18-008 · lobby: ru · mat: off
Map: Deep (Easy 6), 325cc. 1:40 left.
Standings:
1. KirYxa: finished 0:07.56, 2 crashes
2. xXx_Killer (human): best 59%, 3 crashes
3. StaS_X: best 54%, 3 crashes, 120 stunt pts
4. Zhenek: best 42%
5. Тёма (human): best 31%, 3 crashes
6. Pashok: best 7%, 120 stunt pts
7. Mishanya: best 6%, 5 crashes, 250 stunt pts
Events: Mishanya: full flip · xXx_Killer: wheelie 2.9s
Speakers:
- KirYxa: nothing is happening; say something idle (in character)
- Pashok: maybe answer
Write 1–3 lines.

### B18-009 · lobby: en · mat: off
Map: Deep (Easy 6), 100cc. 0:40 left.
Standings:
1. bruh (human): finished 0:21.32, 5 crashes, 250 stunt pts
2. ninja_kid (human): finished 0:21.92, 3 crashes, 120 stunt pts
3. Tommo: finished 0:25.89, 2 crashes, 120 stunt pts
4. mike_n73: best 80%
5. xXTylerXx: best 63%, 1 crash, 60 stunt pts
Events: ninja_kid: wheelie 5.0s + full flip · bruh restarted · zoe left
Speakers:
- xXTylerXx: react to zoe leaving
Write 1–2 lines.

### B18-010 · lobby: ru · mat: off
Map: Hillclimb (Medium 4), 220cc. Results screen.
Standings:
1. Temych: best 62%, 1 crash, 60 stunt pts
2. Kolyan_K750: best 30%, 250 stunt pts
3. Pashok: best 17%, 1 crash, 60 stunt pts
4. NikitoS: best 12%, 1 crash
Speakers:
- NikitoS: lull: bring up mods, track packs, skins, editors or phones
Write 1–3 lines.

### B18-011 · lobby: ru · mat: off
Map: Intense (Pro 7), 220cc. 3:20 left.
Standings:
1. Mops (human): finished 0:59.54
2. Ruslan (human): best 75%, 2 crashes
3. IlyuhA: best 52%, 5 crashes, 120 stunt pts
4. Kostya (human): best 45%, 1 crash, 120 stunt pts
5. MaksimKa: best 36%, 2 crashes
6. artem_razr: best 27%, 2 crashes, 120 stunt pts
Events: artem_razr: double flip · Ruslan restarted · Igor2010 left
Speakers:
- MaksimKa: react to Igor2010 leaving
Write 1–2 lines.

### B18-012 · lobby: ru · mat: off
Map: Modesty (Medium 5), 220cc. 2:50 left.
Standings:
1. Vitalik: finished 0:42.82, 4 crashes, 250 stunt pts
2. KirYxa: best 47%, 3 crashes
3. artem_razr: best 27%, 1 crash
4. Serega_N73: best 25%, 1 crash
Events: artem_razr crashed at 70% · Vitalik crashed at 48% (4th crash this map)
Speakers:
- Vitalik: react to your own crash
Write 1–2 lines.

### B18-013 · lobby: ru · mat: off
Map: Spikeholes (Medium 2), 220cc. 2:00 left.
Standings:
1. AndreY_C65: no run yet
2. DimON: no run yet
3. KirYxa: no run yet
4. nastya_e398: no run yet
5. player228 (human): no run yet
6. Шумахер (human): no run yet
Events: new map: Spikeholes (Medium 2, 220cc)
Speakers:
- DimON: react to the new map
- nastya_e398: react to the new map
Write 1–3 lines.

### B18-014 · lobby: ru · mat: off
Map: Ninety Nine (Medium 10), 220cc. Results screen.
Standings:
1. DimON: finished 0:38.43, 1 crash, 60 stunt pts
2. NikitoS: finished 0:42.35, 2 crashes
3. Olezhka99: best 30%, 120 stunt pts
Events: Olezhka99 restarted · NikitoS: full flip + full flip + triple flip
Speakers:
- DimON: lull: bring up mods, track packs, skins, editors or phones
Write 1–3 lines.

### B18-015 · lobby: ru · mat: off
Map: Trial again (Pro 10), 220cc. 4:50 left.
Standings:
1. Mishanya: best 94%
2. Тёма (human): best 62%, 8 crashes, 60 stunt pts
3. andrew (human): best 16%, 1 crash
4. StaS_X: best 14%, 60 stunt pts
Events: Тёма crashed at 95%
Speakers:
- StaS_X: lull: bring up mods, track packs, skins, editors or phones
- Mishanya: answer
Write 1–3 lines.

### B18-016 · lobby: ru · mat: off
Map: Sawtooth (Medium 6), 220cc. 1:15 left.
Standings:
1. Sanya (human): finished 0:33.23, 2 crashes, 120 stunt pts
2. player228 (human): finished 0:34.80
3. Temych: finished 0:35.87, 1 crash
4. StaS_X: finished 0:38.20, 250 stunt pts
5. Roma_GD: best 65%
6. KirYxa: best 58%, 60 stunt pts
7. Kolyan_K750: best 24%, 8 crashes
Speakers:
- player228 (human): write first: asks whether the others are bots
- KirYxa: reply to player228
Write 2–4 lines.

### B18-017 · lobby: ru · mat: on
Map: Trenches (Medium 10), 175cc. Results screen.
Standings:
1. xXx_Killer (human): finished 0:11.99, 8 crashes
2. Gosha_PRO: finished 0:12.76, 5 crashes
3. MaksimKa: finished 0:12.77, 3 crashes, 250 stunt pts
4. IlyuhA: finished 0:16.92, 2 crashes
5. player228 (human): best 51%, 8 crashes
Events: map over. Winner: xXx_Killer; stunt winner: MaksimKa (250 pts)
Speakers:
- IlyuhA: react to the results (your place)
- MaksimKa: react to the results (your place)
Write 1–3 lines.

### B18-018 · lobby: en · mat: off
Map: Gravity Well (Pro 6), 220cc. 0:20 left.
Standings:
1. JayRazr: finished 0:28.19
2. liam_w810: best 88%, 2 crashes, 120 stunt pts
3. speedy (human): best 67%, 120 stunt pts
4. Ryan (human): best 63%, 1 crash, 250 stunt pts
Events: JayRazr: double flip · JayRazr finished in 0:28.19 (personal best)
Speakers:
- liam_w810: react to JayRazr's finish
Write 1–2 lines.

### B18-019 · lobby: ru · mat: off
Map: Bumps (Medium 7), 220cc. 2:20 left.
Standings:
1. Mops (human): finished 0:19.27, 1 crash, 250 stunt pts
2. Den4ik: finished 0:20.19, 5 crashes
3. Шумахер (human): best 77%
4. Roma_GD: best 51%, 3 crashes
5. nastya_e398: best 45%, 60 stunt pts
6. Olezhka99: best 42%, 2 crashes
7. lolkek (human): best 18%, 120 stunt pts
Events: Mops finished in 0:19.27 (personal best)
Speakers:
- Den4ik: react to Mops's finish
- nastya_e398: maybe chime in
Write 1–3 lines.

### B18-020 · lobby: en · mat: off
Map: Liberty (Pro 6), 220cc. 4:50 left.
Standings:
1. Tommo: best 91%, 3 crashes, 60 stunt pts
2. sammy_flip: best 70%, 1 crash
3. xXTylerXx: best 65%, 5 crashes
4. kev_modz: best 49%, 8 crashes
5. nate_crash: best 29%, 250 stunt pts
Events: xXTylerXx crashed at 14%
Speakers:
- Tommo: start teasing or challenging xXTylerXx about the standings
- xXTylerXx: answer back
Write 2–4 lines.

### B18-021 · lobby: ru · mat: off
Map: Dantes Peak (Pro 3), 220cc. 0:40 left.
Standings:
1. Den4ik: no run yet, 250 stunt pts
2. Gosha_PRO: no run yet
3. Katyusha_moto: no run yet
4. Kolyan_K750: no run yet, 120 stunt pts
5. ProstoDima (human): no run yet
6. xXx_Killer (human): no run yet, 250 stunt pts
Speakers:
- ProstoDima (human): write first: writes in the other language (English in a Russian lobby or Russian in an English one)
- Den4ik: reply to ProstoDima
Write 2–4 lines.

### B18-022 · lobby: en · mat: off
Map: Cliff (Easy 7), 100cc. 4:00 left.
Standings:
1. jess (human): finished 0:24.82
2. Chris_GD: no run yet
3. Emz: no run yet, 60 stunt pts
4. Ryan (human): no run yet, 120 stunt pts
5. liam_w810: no run yet, 250 stunt pts
6. sammy_flip: no run yet, 120 stunt pts
Events: Ryan: air 2.5s + air 5.3s · jess restarted · jess set a new track record: 0:24.82 (old record 0:25.28)
Speakers:
- Emz: react to jess's record
- Chris_GD: maybe chime in
Write 1–3 lines.

### B18-023 · lobby: ru · mat: off
Map: 100% (Pro 8), 325cc. 4:00 left.
Standings:
1. ded_moroz (human): best 89%, 2 crashes, 250 stunt pts
2. Gosha_PRO: best 59%, 1 crash, 250 stunt pts
3. KirYxa: best 58%, 250 stunt pts
4. artem_razr: best 36%, 5 crashes
5. Kostya (human): best 12%, 2 crashes
Events: Gosha_PRO restarted
Speakers:
- Kostya (human): write first: says hi to everyone
- Gosha_PRO: reply to Kostya
- artem_razr: maybe chime in
Write 2–5 lines.

### B18-024 · lobby: ru · mat: off
Map: Spikeholes (Medium 2), 175cc. 2:50 left.
Standings:
1. artem_razr: finished 0:27.85
2. Belka (human): finished 0:32.40, 8 crashes, 250 stunt pts
3. Roma_GD: best 79%, 2 crashes, 250 stunt pts
4. Vitalik: best 76%, 1 crash, 60 stunt pts
Events: Roma_GD crashed at 43% (2nd crash this map)
Speakers:
- Roma_GD: react to your own crash
Write 1–2 lines.

### B18-025 · lobby: ru · mat: off
Map: Trenches (Medium 10), 325cc. 1:15 left.
Standings:
1. AndreY_C65: finished 0:33.04, 3 crashes
2. Vitalik: finished 0:39.64, 5 crashes
3. Sanya (human): best 96%, 2 crashes
4. IlyuhA: best 89%, 1 crash
5. DimON: best 56%, 1 crash
6. Mops (human): best 31%, 5 crashes
Events: Sanya crashed at 27% (2nd crash this map)
Speakers:
- DimON: react to Sanya's crash
- AndreY_C65: maybe chime in
Write 1–3 lines.

### B18-026 · lobby: ru · mat: on
Map: Pillar (Medium 9), 100cc. 2:50 left.
Standings:
1. NikitoS: finished 0:13.32, 8 crashes, 250 stunt pts
2. KirYxa: best 69%, 1 crash
3. Olezhka99: best 45%, 5 crashes
4. Gosha_PRO: best 21%, 1 crash
5. artem_razr: best 8%, 1 crash
Events: NikitoS set a new track record: 0:13.32 (old record 0:13.94)
Speakers:
- Olezhka99: react to NikitoS's record
- artem_razr: maybe chime in
Write 1–3 lines.

### B18-027 · lobby: en · mat: off
Map: Modesty (Medium 5), 175cc. 2:50 left.
Standings:
1. sammy_flip: finished 0:22.14, 1 crash, 60 stunt pts
2. nate_crash: finished 0:24.04, 2 crashes
3. Tommo: best 26%, 1 crash
4. sk8r (human): best 22%, 1 crash, 70 stunt pts
Events: Tommo restarted · sk8r restarted · sk8r: full flip + air 1.5s, 70 pts
Speakers:
- Tommo: react to sk8r's stunt
Write 1–2 lines.

### B18-028 · lobby: en · mat: on
Map: Hillclimb (Medium 4), 100cc. 0:20 left.
Standings:
1. xXTylerXx: finished 0:37.96, 60 stunt pts
2. Leo (human): finished 0:38.85, 2 crashes, 120 stunt pts
3. DanTheMan: best 22%
Events: Leo finished in 0:38.85 and took the lead from xXTylerXx
Speakers:
- xXTylerXx: react to Leo's finish
- xXTylerXx: you just lost the lead; respond
- Leo (human): may answer
Write 1–4 lines.

### B18-029 · lobby: ru · mat: off
Map: Indoor (Medium 1), 100cc. 1:40 left.
Standings:
1. ghost_rider (human): finished 0:24.43, 3 crashes, 250 stunt pts
2. Belka (human): finished 0:24.74, 8 crashes, 60 stunt pts
3. AndreY_C65: finished 0:27.65, 2 crashes
4. nastya_e398: best 75%, 3 crashes, 100 stunt pts
5. Sanya (human): best 46%, 3 crashes
6. KirYxa: best 18%, 3 crashes
Events: nastya_e398 restarted · nastya_e398: full flip + stoppy 4.4s, 100 pts
Speakers:
- nastya_e398: react to your own stunt
- KirYxa: maybe chime in
Write 1–3 lines.

### B18-030 · lobby: ru · mat: off
Map: Modesty (Medium 5), 325cc. 0:20 left.
Standings:
1. Roma_GD: best 73%, 1 crash
2. Den4ik: no run yet
3. MaksimKa: no run yet
4. Pashok: no run yet, 60 stunt pts
5. Sanya (human): no run yet
6. andrew (human): no run yet, 120 stunt pts
Events: Den4ik crashed at 81% · Roma_GD crashed at 73% (1st crash this map)
Speakers:
- Pashok: react to Roma_GD's crash
- Den4ik: maybe chime in
Write 1–3 lines.

### B18-031 · lobby: ru · mat: off
Map: Training day (Pro 9), 220cc. 1:15 left.
Standings:
1. Olezhka99: best 55%, 5 crashes
2. Dark_Knight (human): best 19%, 1 crash, 120 stunt pts
3. Шумахер (human): best 11%, 1 crash
4. DimON: best 5%, 2 crashes, 90 stunt pts
Events: Шумахер crashed at 55% · DimON: triple flip, 90 pts
Speakers:
- DimON: react to your own stunt
Write 1–2 lines.

### B18-032 · lobby: ru · mat: off
Map: Drop Canyon (Medium 5), 220cc. Results screen.
Standings:
1. Kolyan_K750: finished 0:40.81, 5 crashes
2. Belka (human): best 75%, 2 crashes
3. DimON: best 73%
4. ghost_rider (human): best 45%, 8 crashes
Speakers:
- DimON: lull: bring up mods, track packs, skins, editors or phones
- Kolyan_K750: answer
Write 1–3 lines.

### B18-033 · lobby: ru · mat: on
Map: Intense (Pro 7), 175cc. 0:20 left.
Standings:
1. Sanya (human): finished 0:45.70, 8 crashes
2. Olezhka99: best 91%, 8 crashes, 60 stunt pts
3. AndreY_C65: best 83%, 70 stunt pts
4. DimON: best 32%, 8 crashes, 60 stunt pts
5. Gosha_PRO: best 28%, 120 stunt pts
Events: AndreY_C65: air 6.0s, 70 pts
Speakers:
- AndreY_C65: react to your own stunt
Write 1–2 lines.

### B18-034 · lobby: ru · mat: off
Map: Split Crevice (Medium 2), 325cc. 4:00 left.
Standings:
1. Шумахер (human): best 89%, 2 crashes, 300 stunt pts
2. Мотобайкер (human): best 44%, 8 crashes
3. vovan_siemens: best 42%, 1 crash, 120 stunt pts
4. Vitalik: best 20%
5. Temych: best 7%, 3 crashes
Events: Vitalik crashed at 92% · Шумахер crashed at 88% · Шумахер: full flip, 50 pts
Speakers:
- Temych: react to Шумахер's stunt
- Vitalik: maybe chime in
Write 1–3 lines.

### B18-035 · lobby: ru · mat: on
Map: Downhill (Medium 3), 100cc. 2:50 left.
Standings:
1. NikitoS: finished 0:25.59
2. КоТэ (human): best 85%, 1 crash, 60 stunt pts
3. SaNeK_2007: best 83%
4. Lexa_W810: best 50%, 2 crashes, 120 stunt pts
5. Roma_GD: best 36%, 2 crashes
Events: Roma_GD: full flip + wheelie 1.7s · Roma_GD restarted · NikitoS set a new track record: 0:25.59 (old record 0:26.36)
Speakers:
- Lexa_W810: react to NikitoS's record
- Roma_GD: maybe chime in
Write 1–3 lines.

### B18-036 · lobby: ru · mat: off
Map: Skyline 100 (Pro 2), 325cc. 2:20 left.
Standings:
1. Temych: finished 0:22.69, 2 crashes
2. Dark_Knight (human): best 89%, 3 crashes, 250 stunt pts
3. MaksimKa: best 70%, 2 crashes
4. Serega_N73: best 64%, 3 crashes, 250 stunt pts
5. Belka (human): best 55%, 4 crashes, 250 stunt pts
6. artem_razr: best 39%
7. Lena (human): best 11%
Events: Temych restarted · Belka crashed at 7% (4th crash this map)
Speakers:
- Temych: react to Belka's crash
- Serega_N73: maybe chime in
Write 1–3 lines.

### B18-037 · lobby: ru · mat: off
Map: Trial again (Pro 10), 325cc. 1:15 left.
Standings:
1. StaS_X: finished 0:48.75, 1 crash, 250 stunt pts
2. Katyusha_moto: best 42%, 4 crashes
Events: Katyusha_moto restarted · Katyusha_moto crashed at 42% (4th crash this map)
Speakers:
- StaS_X: react to Katyusha_moto's crash
- Katyusha_moto: maybe chime in
Write 1–3 lines.

### B18-038 · lobby: ru · mat: on
Map: Indoor (Medium 1), 175cc. 2:50 left.
Standings:
1. Мотобайкер (human): finished 0:39.99
2. Katyusha_moto: no run yet
3. Serega_N73: no run yet
4. StaS_X: no run yet, 60 stunt pts
Events: Мотобайкер finished in 0:39.99 and took the lead from Katyusha_moto
Speakers:
- StaS_X: react to Мотобайкер's finish
- Katyusha_moto: you just lost the lead; respond
Write 1–3 lines.

### B18-039 · lobby: ru · mat: off
Map: Shorty (Easy 2), 220cc. 0:15 left.
Standings:
1. Roma_GD: finished 0:28.25, 120 stunt pts
2. MaksimKa: finished 0:29.55, 1 crash, 60 stunt pts
3. NikitoS: best 40%, 3 crashes
4. Kolyan_K750: best 27%, 1 crash, 60 stunt pts
Events: NikitoS restarted · Kolyan_K750 restarted · 15 seconds left
Speakers:
- NikitoS: react to time running out
Write 1–2 lines.

### B18-040 · lobby: ru · mat: off
Map: Needle Crest (Pro 3), 325cc. 0:40 left.
Standings:
1. IlyuhA: best 84%, 250 stunt pts
2. Katyusha_moto: best 26%, 5 crashes
3. DimON: best 10%, 5 crashes, 250 stunt pts
Events: IlyuhA crashed at 69%
Speakers:
- IlyuhA: nothing is happening; say something idle (in character)
- DimON: maybe answer
Write 1–3 lines.

### B18-041 · lobby: en · mat: off
Map: 100% (Pro 8), 175cc. 0:40 left.
Standings:
1. Chris_GD: best 92%, 3 crashes, 120 stunt pts
2. Marco (human): best 87%, 1 crash
3. liam_w810: best 45%, 2 crashes
4. DanTheMan: best 28%
5. sammy_flip: best 13%, 2 crashes, 60 stunt pts
6. benny: best 10%, 2 crashes, 60 stunt pts
Events: Marco crashed at 45%
Speakers:
- benny: nothing is happening; say something idle (in character)
Write 1–3 lines.

### B18-042 · lobby: ru · mat: off
Map: Seventy Five (Medium 1), 325cc. 2:50 left.
Standings:
1. IlyuhA: finished 0:22.80
2. Temych: finished 0:25.93, 60 stunt pts
3. Serega_N73: finished 0:32.21, 1 crash, 120 stunt pts
4. lolkek (human): best 34%, 1 crash
5. vovan_siemens: best 9%, 2 crashes, 250 stunt pts
Events: Temych crashed at 59% · IlyuhA finished in 0:22.80 and took the lead from Temych
Speakers:
- vovan_siemens: react to IlyuhA's finish
- Temych: you just lost the lead; respond
Write 1–3 lines.

### B18-043 · lobby: en · mat: on
Map: Bumps (Medium 7), 100cc. 0:20 left.
Standings:
1. mike_n73: finished 0:59.46, 1 crash
2. JayRazr: best 95%, 1 crash
3. DanTheMan: best 70%, 120 stunt pts
4. ninja_kid (human): best 54%, 3 crashes
Events: ninja_kid crashed at 76% · player1 left
Speakers:
- JayRazr: react to player1 leaving
Write 1–2 lines.

### B18-044 · lobby: ru · mat: on
Map: Training day (Pro 9), 220cc. 1:15 left.
Standings:
1. AndreY_C65: finished 1:02.46, 1 crash, 60 stunt pts
2. lolkek (human): finished 1:04.89, 8 crashes, 250 stunt pts
3. Lena (human): best 97%, 1 crash
4. Zhenek: best 66%, 2 crashes, 250 stunt pts
5. NikitoS: best 60%, 1 crash
6. Den4ik: best 16%, 250 stunt pts
Events: Den4ik crashed at 20% · AndreY_C65: stoppy 3.9s + wheelie 2.2s + double flip · lolkek finished in 1:04.89 (personal best)
Speakers:
- Zhenek: react to lolkek's finish
- Den4ik: maybe chime in
- lolkek (human): may answer
Write 1–4 lines.

### B18-045 · lobby: en · mat: off
Map: Undertaker (Pro 5), 220cc. 1:40 left.
Standings:
1. xXTylerXx: best 90%, 2 crashes, 250 stunt pts
2. JayRazr: best 61%, 60 stunt pts
3. kev_modz: best 46%, 1 crash
4. Emz: best 43%
5. Chris_GD: best 38%, 60 stunt pts
Events: Chris_GD crashed at 42% · xXTylerXx restarted
Speakers:
- xXTylerXx: start teasing or challenging Chris_GD about the standings
- Chris_GD: answer back
Write 2–4 lines.

### B18-046 · lobby: en · mat: on
Map: Savvy (Easy 10), 100cc. 4:00 left.
Standings:
1. speedy (human): finished 0:31.63, 3 crashes, 250 stunt pts
2. Kayla (human): best 93%, 1 crash, 120 stunt pts
3. mike_n73: best 31%, 5 crashes, 60 stunt pts
4. Ryan (human): best 23%, 1 crash, 60 stunt pts
5. DanTheMan: best 7%, 8 crashes
Events: Kayla: double flip · Kayla crashed at 93% (1st crash this map)
Speakers:
- mike_n73: react to Kayla's crash
- DanTheMan: maybe chime in
Write 1–3 lines.

### B18-047 · lobby: ru · mat: off
Map: Crackle (Easy 4), 325cc. 4:50 left.
Standings:
1. nastya_e398: finished 0:23.99, 1 crash, 250 stunt pts
2. vovan_siemens: finished 0:30.57, 1 crash
3. lolkek (human): best 33%, 4 crashes, 250 stunt pts
4. Belka (human): best 12%, 120 stunt pts
Events: nastya_e398 crashed at 43% · Belka crashed at 67% · lolkek crashed at 33% (4th crash this map)
Speakers:
- nastya_e398: react to lolkek's crash
- vovan_siemens: maybe chime in
Write 1–3 lines.

### B18-048 · lobby: ru · mat: off
Map: 100% (Pro 8), 220cc. 3:20 left.
Standings:
1. Kolyan_K750: finished 0:13.65
2. MaksimKa: finished 0:17.67, 1 crash, 60 stunt pts
3. Тёма (human): best 95%
4. Belka (human): best 48%, 8 crashes, 250 stunt pts
5. Gosha_PRO: best 46%, 60 stunt pts
6. vovan_siemens: best 36%, 3 crashes, 250 stunt pts
Events: Kolyan_K750: wheelie 2.2s + air 6.1s + stoppy 1.4s · Тёма restarted · Kolyan_K750 finished in 0:13.65 (personal best)
Speakers:
- Gosha_PRO: react to Kolyan_K750's finish
Write 1–2 lines.

### B18-049 · lobby: en · mat: on
Map: Trial again (Pro 10), 100cc. 4:00 left.
Standings:
1. Chris_GD: no run yet
2. JayRazr: no run yet
3. Leo (human): no run yet
4. Marco (human): no run yet
5. liam_w810: no run yet
6. nate_crash: no run yet
7. ollie (human): no run yet
8. sammy_flip: no run yet
Events: new map: Trial again (Pro 10, 100cc)
Speakers:
- liam_w810: react to the new map
Write 1–3 lines.

### B18-050 · lobby: ru · mat: on
Map: Tip top (Pro 2), 100cc. 3:20 left.
Standings:
1. MaksimKa: finished 0:39.39, 1 crash
2. Kolyan_K750: best 82%, 5 crashes
3. Gosha_PRO: best 81%, 1 crash
4. NikitoS: best 47%, 8 crashes, 220 stunt pts
Events: NikitoS restarted · Gosha_PRO crashed at 9% · NikitoS: wheelie 4.6s + full flip, 100 pts
Speakers:
- NikitoS: react to your own stunt
- Gosha_PRO: maybe chime in
Write 1–3 lines.

### B18-051 · lobby: ru · mat: off
Map: Hillclimb (Medium 4), 325cc. 2:20 left.
Standings:
1. Belka (human): finished 0:30.61, 1 crash, 120 stunt pts
2. vovan_siemens: finished 0:32.65, 5 crashes
3. nastya_e398: finished 0:34.71, 1 crash, 250 stunt pts
4. SaNeK_2007: finished 0:35.30, 8 crashes
5. andrew (human): best 83%, 8 crashes, 120 stunt pts
Events: andrew restarted
Speakers:
- SaNeK_2007: start teasing or challenging andrew about the standings
- andrew (human): answer back
Write 2–4 lines.

### B18-052 · lobby: ru · mat: off
Map: Seventy Five (Medium 1), 220cc. 3:00 left.
Standings:
1. Lexa_W810: no run yet
2. NikitoS: no run yet
3. StaS_X: no run yet
4. player228 (human): no run yet
5. Мотобайкер (human): no run yet
Events: new map: Seventy Five (Medium 1, 220cc)
Speakers:
- Lexa_W810: react to the new map
- StaS_X: react to the new map
Write 1–3 lines.

### B18-053 · lobby: ru · mat: off
Map: Modesty (Medium 5), 220cc. 4:50 left.
Standings:
1. Тёма (human): best 97%, 3 crashes
2. Kolyan_K750: best 80%, 5 crashes
3. KirYxa: best 45%, 1 crash, 250 stunt pts
4. Den4ik: best 27%, 8 crashes
5. Katyusha_moto: best 25%, 2 crashes
6. Vitalik: best 12%, 250 stunt pts
7. andrew (human): no run yet
Events: Katyusha_moto: triple flip · andrew joined
Speakers:
- Vitalik: react to andrew joining
Write 1–2 lines.

### B18-054 · lobby: en · mat: off
Map: Liberty (Pro 6), 100cc. 4:00 left.
Standings:
1. sammy_flip: best 83%, 60 stunt pts
2. xXTylerXx: best 74%, 250 stunt pts
3. JayRazr: best 66%, 120 stunt pts
4. player1 (human): best 52%, 1 crash, 60 stunt pts
Speakers:
- JayRazr: nothing is happening; say something idle (in character)
Write 1–3 lines.

### B18-055 · lobby: ru · mat: on
Map: Hole (Easy 8), 100cc. 0:20 left.
Standings:
1. Mishanya: finished 0:13.47, 3 crashes, 120 stunt pts
2. nastya_e398: finished 0:14.48, 5 crashes, 250 stunt pts
3. vovan_siemens: finished 0:14.54, 2 crashes
Events: vovan_siemens crashed at 47% (2nd crash this map)
Speakers:
- nastya_e398: react to vovan_siemens's crash
- Mishanya: maybe chime in
Write 1–3 lines.

### B18-056 · lobby: en · mat: on
Map: Slope (Easy 3), 100cc. 1:15 left.
Standings:
1. sammy_flip: finished 0:30.56, 5 crashes, 60 stunt pts
2. Chris_GD: finished 0:32.03, 250 stunt pts
3. mike_n73: best 47%, 60 stunt pts
Events: sammy_flip crashed at 37% · Chris_GD set a new track record: 0:32.03 (old record 0:32.16)
Speakers:
- sammy_flip: react to Chris_GD's record
Write 1–2 lines.

### B18-057 · lobby: en · mat: off
Map: 100% (Pro 8), 220cc. 0:40 left.
Standings:
1. DanTheMan: finished 0:19.40, 60 stunt pts
2. nate_crash: best 41%
3. ninja_kid (human): best 30%
Events: nate_crash restarted · DanTheMan crashed at 53%
Speakers:
- ninja_kid (human): write first: teases the current leader
- DanTheMan: reply to ninja_kid
Write 2–4 lines.

### B18-058 · lobby: ru · mat: on
Map: Crackle (Easy 4), 100cc. Results screen.
Standings:
1. Olezhka99: finished 0:25.39, 2 crashes
2. Serega_N73: finished 0:25.92, 1 crash, 60 stunt pts
3. IlyuhA: best 64%, 3 crashes, 250 stunt pts
4. SaNeK_2007: best 29%, 3 crashes, 60 stunt pts
5. StaS_X: best 23%, 2 crashes, 250 stunt pts
6. andrew (human): best 5%, 1 crash
Events: SaNeK_2007 restarted · Olezhka99: double flip
Speakers:
- IlyuhA: lull: bring up mods, track packs, skins, editors or phones
- Olezhka99: answer
Write 1–3 lines.

### B18-059 · lobby: ru · mat: off
Map: Intro (Easy 1), 100cc. 1:15 left.
Standings:
1. Serega_N73: finished 0:13.43, 1 crash, 120 stunt pts
2. Lena (human): finished 0:14.87
3. Olezhka99: best 94%, 1 crash, 200 stunt pts
4. andrew (human): best 69%, 120 stunt pts
Events: Olezhka99: stoppy 2.8s + full flip, 80 pts · Stunt of the Minute: Olezhka99 — stoppy 2.8s + full flip, 80 pts
Speakers:
- Olezhka99: react to your own stunt
Write 1–2 lines.

### B18-060 · lobby: en · mat: on
Map: Training day (Pro 9), 325cc. 2:20 left.
Standings:
1. Chris_GD: finished 0:38.12
2. sammy_flip: finished 0:43.51, 2 crashes
3. nate_crash: best 97%, 1 crash, 60 stunt pts
4. JayRazr: best 10%, 1 crash, 120 stunt pts
Speakers:
- JayRazr: start teasing or challenging Chris_GD about the standings
- Chris_GD: answer back
Write 2–4 lines.

## Output format

Reply with **one fenced code block** of JSON lines, one message per line, in situation order:

```jsonl
{"s": "B18-001", "who": "Kolyan_K750", "text": "ахахаха опять на 61%)))"}
{"s": "B18-001", "who": "DimON", "text": "шея как у жирафа уже"}
{"s": "B18-002", "who": "Vasyan", "text": "как прыгать на этой яме??"}
{"s": "B18-002", "who": "Lexa_W810", "text": "газ держи и назад наклон", "mat": false}
```

- `s` is the situation id, `who` the speaker exactly as listed, `text` the message.
- Add `"mat": true` on any line with profanity (only possible in `mat: on` situations).
- Cover **every** situation, 1–4 lines each (the hint says how many). No commentary outside the
  code block.
- If you run out of space, stop after a complete situation; I will reply "continue" and you
  carry on from the next situation id, in the same format.
