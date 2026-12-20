# Chat lines for race-lobby kids: batch 15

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

- и я могу судить
- Туриста будет нефига проходить :)
- Вот еще одно моё творение !!!
- таких людей пока не видел!
- у мну тож этот глюк
- Я фристайл прошел! внизу всех городов появляется bonus! там по кругу с самим собой на перегонки ездишь.
- хорошо!
- Фу.. не дано мне такие игры играть, я напрягаюсь и психую..
- прошла неделя , а воз и ныне там )
- Крутая графа правда я прошёл не всё
- Млин восе суперамана щду продолжения :D
- Только смотрите в пределах возможного
- Если стормозить, то хоть и зацепился за край, но уже не заберешься.
- там просто тупо отьехать назад нада)))))))
- Мне так нравитсо =) hx, ты тоже протесть
- С музыкой
- на сайте модов я не нашел ни одного мода. где вы их берете
- в ней тож баг нет флажкоф(
- хорошая игра вышла. можно супер мод версию сделать
- а когда их добавят на сайт???
- После того,как трассы на золото пройдёшь,ещё фрирайд трассы открываются или нет?
- кльоваю игруля спасибо
- ностальгия это конечно хорошо,но модель велосипеда и черные стрелки на черном фоне убивают всю ностальгию :(
- А что если в исходниках сделать все методы public?
- А каму то нравятся?
- нічогенько
- зробіть щоб можна юуло вибирати любий скін мотоцика вибрати!!!!!
- Дак вот! :(
- а смысл?
- всегда в школе,на уроке)) дома очень редко
- Тоже не плохо!
- и жму сохранить и закрыть(как там)
- Занятно только то, что никто за десять лет ничего не заметил!
- Я лично свой то все прошел, ну и еще много других!
- Блин у меня на мобиле так реально глючит и поэтому немогу ставить рекорды.((((((((
- Прикольный сборник!
- А ты сам файл с музыкой залил?
- Хорошая грва
- Но мало для мода, имхо.
- МОЖЕШЬ ВЫЛОЖИТЬ????????????
- А я думаю что автору нуно сказать respekt и forever super
- так что никто его скорее всего не пройдет..........
- Откуда дровишкиинфа?
- Я там не че не понял что где
- Помогите хочу цвет линий изменить как это сделать?
- Буду оптимизировать
- С вопросами по редактору треков куда обращаться?
- люди так как на счет ссылок на другие проги ? они вообще у когото есть?
- :) :) lovegd pleasantry
- what is this game and where can i get it??
- How about the total time for the whole game?
- I LOVE GRAVITY DEFIED %)
- Write out d names of d tracks so I can check how true ur records are..
- %) lovegd %) %) %)
- I loved it till certain point when it turned into straight frustration.
- Gravity defied forever! :moto:
- Then you should be able to land on to the second pillar in a nice vay, enough to gain speed for the incoming jump.
- I too must admit that I would pay for a game like this (obviously the finished version).
- da da igra soper molodetz
- Ive been playig this great game, but how do i check my times.
- Yeah man do that for sure.. thats what i've been wanting for ages.. just can't be bothered to do it myself...
- Holy crap this is amazing!

## Situations

### B15-001 · lobby: ru · mat: off
Map: Trial again (Pro 10), 325cc. 2:50 left.
Standings:
1. Vitalik: finished 0:39.82
2. ghost_rider (human): finished 0:42.37, 2 crashes, 60 stunt pts
3. Тёма (human): best 81%, 3 crashes, 120 stunt pts
4. Lexa_W810: best 66%
5. Olezhka99: best 55%, 1 crash
6. player228 (human): best 15%, 2 crashes
Events: player228 crashed at 41% · ghost_rider crashed at 23% (2nd crash this map)
Speakers:
- Lexa_W810: react to ghost_rider's crash
Write 1–2 lines.

### B15-002 · lobby: ru · mat: off
Map: Spikehops (Medium 8), 175cc. 4:00 left.
Standings:
1. andrew (human): finished 0:21.33, 2 crashes, 60 stunt pts
2. Ruslan (human): finished 0:22.40, 1 crash
3. Roma_GD: finished 0:26.45, 8 crashes
4. Gosha_PRO: best 53%, 3 crashes, 60 stunt pts
5. Lexa_W810: best 47%, 8 crashes, 20 stunt pts
6. MaksimKa: best 31%, 5 crashes
7. DimON: best 5%
Events: Lexa_W810: air 1.6s, 20 pts · Stunt of the Minute: Lexa_W810 — air 1.6s, 20 pts
Speakers:
- Lexa_W810: react to your own stunt
Write 1–2 lines.

### B15-003 · lobby: ru · mat: on
Map: Modesty (Medium 5), 325cc. 2:50 left.
Standings:
1. КоТэ (human): finished 0:50.06, 60 stunt pts
2. Kolyan_K750: best 76%, 9 crashes
3. vovan_siemens: best 29%, 250 stunt pts
4. Katyusha_moto: best 11%, 2 crashes
Events: Kolyan_K750 crashed at 66% (9th crash this map)
Speakers:
- Kolyan_K750: react to your own crash
Write 1–2 lines.

### B15-004 · lobby: ru · mat: on
Map: Slope (Easy 3), 175cc. 2:50 left.
Standings:
1. StaS_X: finished 0:07.13, 1 crash
2. Vasyan (human): best 92%, 2 crashes, 250 stunt pts
3. xXx_Killer (human): best 86%, 1 crash, 250 stunt pts
4. AndreY_C65: best 72%, 3 crashes, 120 stunt pts
5. Roma_GD: best 11%, 8 crashes, 60 stunt pts
Events: StaS_X finished in 0:07.13 (personal best)
Speakers:
- StaS_X: react to your own finish
- Roma_GD: maybe chime in
Write 1–3 lines.

### B15-005 · lobby: en · mat: on
Map: Pillar (Medium 9), 325cc. 1:40 left.
Standings:
1. dirtbike99 (human): finished 0:33.69, 2 crashes
2. nate_crash: finished 0:35.13
3. xXTylerXx: best 46%, 1 crash
4. DanTheMan: best 27%, 3 crashes
5. sammy_flip: best 24%, 2 crashes
Events: DanTheMan restarted · dirtbike99 finished in 0:33.69 (personal best)
Speakers:
- DanTheMan: react to dirtbike99's finish
- nate_crash: maybe chime in
Write 1–3 lines.

### B15-006 · lobby: ru · mat: off
Map: Intense (Pro 7), 325cc. 4:50 left.
Standings:
1. SaNeK_2007: finished 0:50.31, 1 crash, 250 stunt pts
2. player228 (human): finished 0:53.79, 2 crashes
3. vovan_siemens: best 39%, 60 stunt pts
4. Ruslan (human): best 27%
5. Olezhka99: best 23%, 3 crashes, 120 stunt pts
6. Serega_N73: best 16%
7. KirYxa: best 10%, 1 crash
Events: Olezhka99: wheelie 1.7s + full flip + wheelie 1.9s · Ruslan: wheelie 3.7s
Speakers:
- Ruslan (human): write first: complains (the map is too hard, lag, his bike flips over)
- vovan_siemens: reply to Ruslan
- Serega_N73: maybe chime in
Write 2–5 lines.

### B15-007 · lobby: ru · mat: off
Map: Bumps (Medium 7), 175cc. 3:00 left.
Standings:
1. Igor2010 (human): no run yet
2. KirYxa: no run yet
3. Olezhka99: no run yet
4. Serega_N73: no run yet
5. КоТэ (human): no run yet
6. Тёма (human): no run yet
Events: new map: Bumps (Medium 7, 175cc)
Speakers:
- Serega_N73: react to the new map
- Olezhka99: react to the new map
Write 1–3 lines.

### B15-008 · lobby: ru · mat: off
Map: Crackle (Easy 4), 220cc. Results screen.
Standings:
1. Мотобайкер (human): finished 0:18.31, 8 crashes, 250 stunt pts
2. KirYxa: finished 0:22.60
3. Lexa_W810: finished 0:24.41, 1 crash, 250 stunt pts
4. Kostya (human): finished 0:25.68, 5 crashes, 250 stunt pts
Events: Мотобайкер restarted · map over. Winner: Мотобайкер; stunt winner: Lexa_W810 (250 pts)
Speakers:
- Lexa_W810: react to the results (your place)
- KirYxa: react to the results (your place)
Write 1–3 lines.

### B15-009 · lobby: en · mat: off
Map: Bumps (Medium 7), 325cc. 4:00 left.
Standings:
1. jake (human): finished 0:26.86, 1 crash
2. sammy_flip: finished 0:32.52, 1 crash, 250 stunt pts
3. nate_crash: finished 0:33.49
4. JayRazr: best 95%, 6 crashes, 120 stunt pts
5. Finn (human): best 53%, 1 crash, 60 stunt pts
6. Tommo: best 35%
Events: JayRazr: air 6.5s + double flip · jake: air 1.3s + triple flip + stoppy 5.7s · JayRazr crashed at 95% (6th crash this map)
Speakers:
- JayRazr: react to your own crash
Write 1–2 lines.

### B15-010 · lobby: ru · mat: off
Map: Spikeholes (Medium 2), 220cc. 4:00 left.
Standings:
1. xXx_Killer (human): finished 0:42.14, 120 stunt pts
2. Dark_Knight (human): best 73%, 1 crash, 120 stunt pts
3. Lexa_W810: best 68%, 5 crashes, 250 stunt pts
4. AndreY_C65: best 7%, 1 crash, 250 stunt pts
Events: Dark_Knight: full flip · xXx_Killer finished in 0:42.14 and took the lead from Dark_Knight
Speakers:
- Lexa_W810: react to xXx_Killer's finish
- AndreY_C65: maybe chime in
- xXx_Killer (human): may answer
Write 1–4 lines.

### B15-011 · lobby: en · mat: on
Map: Seventy Five (Medium 1), 100cc. Results screen.
Standings:
1. Ryan (human): finished 0:43.20, 8 crashes, 60 stunt pts
2. JayRazr: finished 0:45.10, 1 crash
3. zoe (human): finished 0:50.95
4. Emz: finished 0:52.44
5. ollie (human): finished 0:56.74, 2 crashes
6. nate_crash: finished 0:56.88, 8 crashes
Events: nate_crash: triple flip · Emz: air 2.5s + full flip · map over. Winner: Ryan; stunt winner: Ryan (60 pts)
Speakers:
- Emz: react to the results (your place)
Write 1–2 lines.

### B15-012 · lobby: en · mat: on
Map: Switchback (Medium 3), 220cc. 0:20 left.
Standings:
1. mike_n73: finished 0:37.69, 5 crashes, 60 stunt pts
2. dirtbike99 (human): finished 0:39.64
3. kev_modz: best 94%, 8 crashes
4. benny: best 56%, 60 stunt pts
5. bean (human): best 50%, 1 crash
Events: mike_n73 finished in 0:37.69 (personal best)
Speakers:
- mike_n73: react to your own finish
- kev_modz: maybe chime in
Write 1–3 lines.

### B15-013 · lobby: en · mat: off
Map: Downhill (Medium 3), 175cc. Results screen.
Standings:
1. JayRazr: finished 0:25.14
2. jess (human): finished 0:27.06, 1 crash, 60 stunt pts
3. sammy_flip: finished 0:30.36, 8 crashes, 120 stunt pts
4. benny: finished 0:31.90, 60 stunt pts
5. Kayla (human): finished 0:32.38, 2 crashes
6. Marco (human): best 79%, 1 crash, 120 stunt pts
7. xXTylerXx: best 36%
Events: Kayla: stoppy 1.9s · JayRazr: full flip + full flip
Speakers:
- xXTylerXx: lull: bring up mods, track packs, skins, editors or phones
Write 1–3 lines.

### B15-014 · lobby: en · mat: off
Map: Trial again (Pro 10), 175cc. 2:50 left.
Standings:
1. sammy_flip: finished 0:20.51, 3 crashes, 60 stunt pts
2. Chris_GD: finished 0:21.60
3. kev_modz: best 64%, 1 crash, 30 stunt pts
4. MaxPower (human): best 60%, 2 crashes
Events: kev_modz: air 2.4s, 30 pts
Speakers:
- kev_modz: react to your own stunt
- Chris_GD: maybe chime in
Write 1–3 lines.

### B15-015 · lobby: ru · mat: off
Map: Ridge Run (Easy 6), 325cc. 0:40 left.
Standings:
1. Temych: finished 0:10.00, 3 crashes, 120 stunt pts
2. Pashok: best 68%, 120 stunt pts
3. nastya_e398: best 41%
4. MaksimKa: best 16%, 1 crash, 250 stunt pts
5. Тёма (human): no run yet
Events: nastya_e398 restarted · nastya_e398 crashed at 40% · Тёма joined
Speakers:
- Temych: react to Тёма joining
- Тёма (human): may say hi
Write 1–2 lines.

### B15-016 · lobby: ru · mat: off
Map: Floorboards (Pro 1), 325cc. 2:50 left.
Standings:
1. Temych: best 94%, 8 crashes
2. Lexa_W810: best 79%, 1 crash, 60 stunt pts
3. artem_razr: best 64%, 8 crashes
4. NikitoS: best 54%, 8 crashes, 120 stunt pts
5. Мотобайкер (human): best 30%, 3 crashes
6. Kostya (human): best 18%, 8 crashes, 250 stunt pts
Events: Temych restarted
Speakers:
- Мотобайкер (human): write first: asks Lexa_W810 something directly, by name
- Lexa_W810: reply to Мотобайкер
- NikitoS: maybe chime in
Write 2–5 lines.

### B15-017 · lobby: en · mat: off
Map: Modesty (Medium 5), 325cc. 0:20 left.
Standings:
1. xXTylerXx: finished 0:19.40, 250 stunt pts
2. liam_w810: best 87%, 3 crashes
3. kev_modz: best 41%, 1 crash, 120 stunt pts
4. Tommo: best 40%, 1 crash, 120 stunt pts
Events: kev_modz: stoppy 5.2s, 60 pts
Speakers:
- kev_modz: react to your own stunt
Write 1–2 lines.

### B15-018 · lobby: en · mat: off
Map: Liberty (Pro 6), 100cc. 1:40 left.
Standings:
1. Finn (human): best 85%
2. liam_w810: best 70%, 1 crash, 250 stunt pts
3. benny: best 28%, 8 crashes
4. sammy_flip: best 24%
Events: sammy_flip crashed at 56%
Speakers:
- Finn (human): write first: off-topic: school, homework, his phone, it is late
- benny: reply to Finn
- sammy_flip: maybe chime in
Write 2–5 lines.

### B15-019 · lobby: en · mat: on
Map: Spikehops (Medium 8), 100cc. 2:50 left.
Standings:
1. DanTheMan: finished 0:39.40, 1 crash, 120 stunt pts
2. JayRazr: finished 0:48.99, 8 crashes
3. kid_flash (human): finished 0:50.92, 1 crash, 250 stunt pts
4. benny: best 54%, 2 crashes, 250 stunt pts
5. xXTylerXx: best 37%, 5 crashes
Events: DanTheMan finished in 0:39.40 and took the lead from JayRazr
Speakers:
- JayRazr: react to DanTheMan's finish
- JayRazr: you just lost the lead; respond
Write 1–3 lines.

### B15-020 · lobby: en · mat: off
Map: Floorboards (Pro 1), 325cc. 1:15 left.
Standings:
1. jess (human): finished 0:33.80, 3 crashes, 60 stunt pts
2. ghost (human): finished 0:39.82
3. kev_modz: best 89%, 1 crash, 250 stunt pts
4. sammy_flip: best 67%
Events: jess restarted
Speakers:
- kev_modz: start teasing or challenging sammy_flip about the standings
- sammy_flip: answer back
Write 2–4 lines.

### B15-021 · lobby: en · mat: off
Map: Tip top (Pro 2), 220cc. 4:50 left.
Standings:
1. DanTheMan: finished 0:51.29, 5 crashes, 120 stunt pts
2. xXTylerXx: best 85%, 2 crashes
3. sk8r (human): best 43%, 8 crashes
4. nate_crash: best 28%, 3 crashes, 100 stunt pts
Events: nate_crash: full flip + full flip, 100 pts · Stunt of the Minute: nate_crash — full flip + full flip, 100 pts
Speakers:
- nate_crash: react to your own stunt
- xXTylerXx: maybe chime in
Write 1–3 lines.

### B15-022 · lobby: ru · mat: off
Map: Abrupt (Pro 4), 325cc. 4:00 left.
Standings:
1. AndreY_C65: no run yet
2. Vitalik: no run yet
3. Zhenek: no run yet
Events: new map: Abrupt (Pro 4, 325cc)
Speakers:
- AndreY_C65: react to the new map
Write 1–3 lines.

### B15-023 · lobby: ru · mat: on
Map: Dantes Peak (Pro 3), 100cc. 1:40 left.
Standings:
1. Den4ik: best 78%, 120 stunt pts
2. Temych: best 49%, 2 crashes
3. Dark_Knight (human): best 48%, 1 crash
4. Gosha_PRO: best 17%, 1 crash, 250 stunt pts
Events: Gosha_PRO crashed at 56% · Gosha_PRO: wheelie 2.9s + full flip + full flip, 130 pts
Speakers:
- Temych: react to Gosha_PRO's stunt
Write 1–2 lines.

### B15-024 · lobby: en · mat: off
Map: Hole (Easy 8), 325cc. 2:20 left.
Standings:
1. kev_modz: finished 0:24.90, 1 crash, 120 stunt pts
2. Tommo: finished 0:29.54, 1 crash
3. kid_flash (human): finished 0:30.77, 8 crashes, 120 stunt pts
4. Chris_GD: best 95%, 6 crashes
5. ninja_kid (human): best 60%, 3 crashes, 60 stunt pts
6. Finn (human): best 19%, 60 stunt pts
Events: Tommo crashed at 54% · Finn: air 5.4s + triple flip + stoppy 2.5s · Chris_GD crashed at 11% (6th crash this map)
Speakers:
- Tommo: react to Chris_GD's crash
Write 1–2 lines.

### B15-025 · lobby: ru · mat: off
Map: Indoor (Medium 1), 100cc. 3:20 left.
Standings:
1. КоТэ (human): best 52%
2. Mishanya: best 49%, 1 crash
3. Zhenek: best 41%, 1 crash
4. DimON: best 38%, 1 crash
5. Kolyan_K750: best 13%, 8 crashes, 60 stunt pts
6. Gosha_PRO: best 5%, 5 crashes
Events: DimON crashed at 67% · DimON crashed at 84%
Speakers:
- КоТэ (human): write first: off-topic: school, homework, his phone, it is late
- Zhenek: reply to КоТэ
- Kolyan_K750: maybe chime in
Write 2–5 lines.

### B15-026 · lobby: ru · mat: off
Map: Stairway (Medium 8), 100cc. 4:00 left.
Standings:
1. Belka (human): finished 0:50.68, 8 crashes, 250 stunt pts
2. vovan_siemens: finished 0:52.94
3. AndreY_C65: finished 0:55.06, 3 crashes
4. ProstoDima (human): best 84%, 1 crash
5. nastya_e398: best 20%, 5 crashes, 120 stunt pts
6. Kolyan_K750: best 17%, 1 crash
Events: Kolyan_K750 restarted · Kolyan_K750: full flip · Vasyan left
Speakers:
- vovan_siemens: react to Vasyan leaving
Write 1–2 lines.

### B15-027 · lobby: en · mat: off
Map: Spikeholes (Medium 2), 220cc. 2:50 left.
Standings:
1. sammy_flip: finished 0:14.91, 60 stunt pts
2. ollie (human): finished 0:16.14, 8 crashes
3. zoe (human): best 76%, 3 crashes
4. DanTheMan: best 60%
5. mike_n73: best 44%
6. ninja_kid (human): best 41%, 5 crashes
Events: DanTheMan: wheelie 4.3s + wheelie 1.1s · DanTheMan crashed at 80%
Speakers:
- ninja_kid (human): write first: writes in the other language (English in a Russian lobby or Russian in an English one)
- DanTheMan: reply to ninja_kid
- mike_n73: maybe chime in
Write 2–5 lines.

### B15-028 · lobby: ru · mat: off
Map: Indoor (Medium 1), 220cc. 4:00 left.
Standings:
1. MaksimKa: no run yet
2. NikitoS: no run yet
3. Serega_N73: no run yet
4. Vasyan (human): no run yet
5. Zhenek: no run yet
6. ded_moroz (human): no run yet
Events: new map: Indoor (Medium 1, 220cc)
Speakers:
- Zhenek: react to the new map
- NikitoS: react to the new map
Write 1–3 lines.

### B15-029 · lobby: ru · mat: on
Map: Intense (Pro 7), 220cc. 2:00 left.
Standings:
1. KirYxa: no run yet
2. Olezhka99: no run yet
3. Serega_N73: no run yet
4. nastya_e398: no run yet
Events: new map: Intense (Pro 7, 220cc)
Speakers:
- KirYxa: react to the new map
- Olezhka99: react to the new map
Write 1–3 lines.

### B15-030 · lobby: en · mat: on
Map: Spikeholes (Medium 2), 100cc. 1:15 left.
Standings:
1. ollie (human): finished 0:37.53, 2 crashes, 60 stunt pts
2. mike_n73: finished 0:43.46, 60 stunt pts
3. bruh (human): finished 0:47.96, 1 crash, 120 stunt pts
4. sammy_flip: best 70%, 3 crashes
5. Chris_GD: best 35%, 250 stunt pts
6. sk8r (human): no run yet
Events: ollie: stoppy 3.7s + double flip · sk8r joined
Speakers:
- Chris_GD: react to sk8r joining
- sk8r (human): may say hi
Write 1–2 lines.

### B15-031 · lobby: en · mat: off
Map: Original (Easy 9), 325cc. Results screen.
Standings:
1. liam_w810: finished 0:08.22, 3 crashes
2. ollie (human): finished 0:08.27, 60 stunt pts
3. DanTheMan: finished 0:09.59, 2 crashes, 60 stunt pts
Events: liam_w810 crashed at 92% · ollie crashed at 78% · map over. Winner: liam_w810; stunt winner: DanTheMan (60 pts)
Speakers:
- DanTheMan: react to the results (your place)
Write 1–2 lines.

### B15-032 · lobby: en · mat: off
Map: Hole (Easy 8), 325cc. 4:00 left.
Standings:
1. ghost (human): finished 0:14.21, 5 crashes, 60 stunt pts
2. Chris_GD: finished 0:15.28, 250 stunt pts
3. Marco (human): finished 0:16.72, 3 crashes, 250 stunt pts
4. JayRazr: best 77%, 250 stunt pts
Events: ghost set a new track record: 0:14.21 (old record 0:15.55)
Speakers:
- Chris_GD: react to ghost's record
- ghost (human): may answer
Write 1–3 lines.

### B15-033 · lobby: ru · mat: off
Map: Gravity Well (Pro 6), 100cc. Results screen.
Standings:
1. Igor2010 (human): finished 0:55.59, 1 crash, 60 stunt pts
2. Temych: finished 0:56.50, 8 crashes, 60 stunt pts
3. StaS_X: best 82%, 60 stunt pts
4. Belka (human): best 67%, 5 crashes
5. Vitalik: best 47%, 2 crashes
Events: Belka: stoppy 4.8s + wheelie 2.1s · Igor2010: full flip + air 3.8s
Speakers:
- StaS_X: lull: bring up mods, track packs, skins, editors or phones
- Temych: answer
Write 1–3 lines.

### B15-034 · lobby: ru · mat: off
Map: Modesty (Medium 5), 175cc. 0:40 left.
Standings:
1. NikitoS: finished 0:13.59, 60 stunt pts
2. Roma_GD: finished 0:14.04, 2 crashes, 250 stunt pts
3. Katyusha_moto: finished 0:14.09, 8 crashes
4. Olezhka99: finished 0:14.67, 1 crash, 60 stunt pts
5. artem_razr: best 96%, 5 crashes, 250 stunt pts
6. player228 (human): best 40%, 5 crashes, 60 stunt pts
Events: NikitoS restarted · Roma_GD crashed at 31%
Speakers:
- player228 (human): write first: asks NikitoS something directly, by name
- NikitoS: reply to player228
- Olezhka99: maybe chime in
Write 2–5 lines.

### B15-035 · lobby: en · mat: off
Map: Hole (Easy 8), 100cc. Results screen.
Standings:
1. Emz: finished 0:23.13, 3 crashes
2. Tommo: finished 0:26.45, 3 crashes, 60 stunt pts
3. mike_n73: finished 0:26.63, 2 crashes, 60 stunt pts
4. dirtbike99 (human): finished 0:26.93, 8 crashes
Events: Tommo crashed at 20% · map over. Winner: Emz; stunt winner: Tommo (60 pts)
Speakers:
- Emz: react to the results (your place)
Write 1–2 lines.

### B15-036 · lobby: ru · mat: off
Map: Liberty (Pro 6), 100cc. 2:20 left.
Standings:
1. ProstoDima (human): best 85%, 8 crashes
2. StaS_X: best 58%
3. Тёма (human): best 49%, 120 stunt pts
4. Mops (human): best 40%, 8 crashes, 60 stunt pts
5. Den4ik: best 13%, 5 crashes, 60 stunt pts
6. Gosha_PRO: best 11%, 60 stunt pts
7. lolkek (human): no run yet
Events: Gosha_PRO crashed at 77% · lolkek joined
Speakers:
- Gosha_PRO: react to lolkek joining
Write 1–2 lines.

### B15-037 · lobby: ru · mat: off
Map: Modesty (Medium 5), 100cc. 2:50 left.
Standings:
1. Olezhka99: finished 0:31.15, 9 crashes, 120 stunt pts
2. Roma_GD: best 80%, 5 crashes, 250 stunt pts
3. ded_moroz (human): best 64%, 1 crash
4. Katyusha_moto: best 52%, 60 stunt pts
5. Dark_Knight (human): best 28%, 3 crashes, 120 stunt pts
Events: Olezhka99 crashed at 6% (9th crash this map)
Speakers:
- Olezhka99: react to your own crash
Write 1–2 lines.

### B15-038 · lobby: ru · mat: off
Map: Pillar (Medium 9), 100cc. 0:20 left.
Standings:
1. Katyusha_moto: best 96%, 8 crashes
2. Mops (human): best 88%, 1 crash
3. ded_moroz (human): best 87%
4. Gosha_PRO: best 86%, 2 crashes
5. Мотобайкер (human): best 83%, 1 crash
Events: Мотобайкер crashed at 18% (1st crash this map)
Speakers:
- Katyusha_moto: react to Мотобайкер's crash
- Gosha_PRO: maybe chime in
Write 1–3 lines.

### B15-039 · lobby: en · mat: on
Map: Original (Easy 9), 220cc. 2:20 left.
Standings:
1. Kayla (human): finished 0:12.55, 1 crash, 60 stunt pts
2. JayRazr: no run yet, 250 stunt pts
3. kev_modz: no run yet
Events: JayRazr crashed at 78% · Kayla crashed at 30% (1st crash this map)
Speakers:
- kev_modz: react to Kayla's crash
- JayRazr: maybe chime in
Write 1–3 lines.

### B15-040 · lobby: ru · mat: on
Map: Saddle Gap (Medium 9), 220cc. 4:00 left.
Standings:
1. Lena (human): best 74%, 5 crashes, 250 stunt pts
2. MaksimKa: best 60%
3. Roma_GD: best 37%, 2 crashes, 250 stunt pts
Events: Roma_GD restarted · Roma_GD crashed at 63%
Speakers:
- Roma_GD: lull: bring up mods, track packs, skins, editors or phones
- MaksimKa: answer
Write 1–3 lines.

### B15-041 · lobby: en · mat: off
Map: Cliff (Easy 7), 325cc. 1:15 left.
Standings:
1. sammy_flip: finished 0:24.06, 1 crash, 60 stunt pts
2. Chris_GD: finished 0:27.24
3. kev_modz: finished 0:28.46, 1 crash
4. DanTheMan: finished 0:29.52, 1 crash
5. Marco (human): best 92%, 3 crashes
Events: Chris_GD crashed at 45% · kev_modz restarted · Marco crashed at 92% (3rd crash this map)
Speakers:
- kev_modz: react to Marco's crash
- DanTheMan: maybe chime in
Write 1–3 lines.

### B15-042 · lobby: ru · mat: off
Map: Shorty (Easy 2), 220cc. 2:50 left.
Standings:
1. Belka (human): finished 0:25.86, 2 crashes
2. Kolyan_K750: finished 0:26.45, 2 crashes, 120 stunt pts
3. nastya_e398: finished 0:29.26, 2 crashes, 60 stunt pts
4. Sanya (human): best 35%, 1 crash, 60 stunt pts
5. Mops (human): no run yet
Events: Mops joined
Speakers:
- nastya_e398: react to Mops joining
Write 1–2 lines.

### B15-043 · lobby: ru · mat: on
Map: Indoor (Medium 1), 100cc. 0:40 left.
Standings:
1. Mishanya: finished 0:43.38, 2 crashes, 60 stunt pts
2. StaS_X: finished 0:45.04
3. NikitoS: finished 0:46.63, 3 crashes, 120 stunt pts
4. Serega_N73: finished 0:51.86, 3 crashes, 250 stunt pts
5. ProstoDima (human): best 45%, 1 crash
Events: Mishanya restarted
Speakers:
- ProstoDima (human): write first: asks whether the others are bots
- Mishanya: reply to ProstoDima
- NikitoS: maybe chime in
Write 2–5 lines.

### B15-044 · lobby: ru · mat: off
Map: Mini Chasm (Easy 4), 175cc. 0:15 left.
Standings:
1. Igor2010 (human): no run yet, 60 stunt pts
2. IlyuhA: no run yet, 250 stunt pts
3. Sanya (human): no run yet
4. StaS_X: no run yet, 250 stunt pts
5. Temych: no run yet
6. ded_moroz (human): no run yet
Events: StaS_X: double flip · Igor2010 crashed at 46% · 15 seconds left
Speakers:
- IlyuhA: react to time running out
Write 1–2 lines.

### B15-045 · lobby: ru · mat: off
Map: Hole (Easy 8), 175cc. 3:20 left.
Standings:
1. Serega_N73: finished 0:22.21, 5 crashes
2. Olezhka99: best 84%
3. Kolyan_K750: best 64%
4. Шумахер (human): no run yet
Events: Шумахер joined
Speakers:
- Olezhka99: react to Шумахер joining
- Шумахер (human): may say hi
Write 1–2 lines.

### B15-046 · lobby: ru · mat: off
Map: Climb Trial (Easy 9), 175cc. Results screen.
Standings:
1. NikitoS: finished 0:18.96
2. Zhenek: finished 0:20.94, 2 crashes
3. Мотобайкер (human): best 89%, 1 crash, 60 stunt pts
4. KirYxa: best 14%, 1 crash
5. nastya_e398: best 13%, 250 stunt pts
Events: KirYxa: wheelie 1.6s + wheelie 5.7s
Speakers:
- nastya_e398: lull: bring up mods, track packs, skins, editors or phones
Write 1–3 lines.

### B15-047 · lobby: ru · mat: off
Map: Crest Flow (Easy 2), 220cc. 4:00 left.
Standings:
1. Шумахер (human): finished 0:24.84
2. Pashok: finished 0:27.25, 2 crashes
3. StaS_X: best 68%, 1 crash, 60 stunt pts
4. Roma_GD: best 65%, 8 crashes, 60 stunt pts
Events: Шумахер: stoppy 4.5s · Pashok crashed at 18% (2nd crash this map)
Speakers:
- Pashok: react to your own crash
Write 1–2 lines.

### B15-048 · lobby: ru · mat: on
Map: Deep (Easy 6), 175cc. 0:40 left.
Standings:
1. Temych: finished 0:20.27, 1 crash, 120 stunt pts
2. MaksimKa: finished 0:21.12
3. xXx_Killer (human): finished 0:21.50, 1 crash
4. SaNeK_2007: best 96%, 1 crash
5. Belka (human): best 89%, 1 crash
Events: Temych restarted · Temych: wheelie 2.9s + wheelie 1.7s
Speakers:
- xXx_Killer (human): write first: teases the current leader
- SaNeK_2007: reply to xXx_Killer
- MaksimKa: maybe chime in
Write 2–5 lines.

### B15-049 · lobby: ru · mat: on
Map: Intense (Pro 7), 325cc. 4:00 left.
Standings:
1. AndreY_C65: no run yet
2. Kolyan_K750: no run yet
3. MaksimKa: no run yet
4. Roma_GD: no run yet
5. Vasyan (human): no run yet
6. player228 (human): no run yet
7. Мотобайкер (human): no run yet
Events: new map: Intense (Pro 7, 325cc)
Speakers:
- Kolyan_K750: react to the new map
Write 1–3 lines.

### B15-050 · lobby: ru · mat: off
Map: Saddle Gap (Medium 9), 175cc. 0:20 left.
Standings:
1. DimON: best 59%, 3 crashes, 250 stunt pts
2. Zhenek: best 48%, 2 crashes
3. andrew (human): best 36%, 1 crash, 120 stunt pts
4. MaksimKa: best 23%, 60 stunt pts
5. Gosha_PRO: best 16%
Events: Zhenek: air 6.1s · andrew: triple flip + air 1.6s + full flip
Speakers:
- MaksimKa: start teasing or challenging Zhenek about the standings
- Zhenek: answer back
Write 2–4 lines.

### B15-051 · lobby: ru · mat: off
Map: Trial again (Pro 10), 175cc. 2:20 left.
Standings:
1. Dark_Knight (human): finished 0:23.79
2. Olezhka99: finished 0:25.90, 1 crash, 250 stunt pts
3. MaksimKa: best 94%
4. Temych: best 75%, 1 crash
Events: MaksimKa restarted · MaksimKa restarted · Dark_Knight finished in 0:23.79 (personal best)
Speakers:
- Olezhka99: react to Dark_Knight's finish
- MaksimKa: maybe chime in
Write 1–3 lines.

### B15-052 · lobby: ru · mat: off
Map: 100% (Pro 8), 325cc. 0:20 left.
Standings:
1. MaksimKa: finished 0:28.78, 1 crash
2. Kostya (human): finished 0:30.72, 5 crashes, 250 stunt pts
3. DimON: finished 0:32.20, 120 stunt pts
4. ProstoDima (human): finished 0:32.29, 8 crashes, 60 stunt pts
5. КоТэ (human): best 54%, 1 crash, 60 stunt pts
6. Vitalik: best 26%, 3 crashes
Events: Vitalik: stoppy 4.6s + full flip · КоТэ crashed at 85% · ProstoDima finished in 0:32.29 (personal best)
Speakers:
- Vitalik: react to ProstoDima's finish
- DimON: maybe chime in
- ProstoDima (human): may answer
Write 1–4 lines.

### B15-053 · lobby: ru · mat: on
Map: Savvy (Easy 10), 175cc. 3:20 left.
Standings:
1. Vasyan (human): finished 0:25.72, 6 crashes
2. Pashok: finished 0:28.95, 2 crashes
3. Lexa_W810: finished 0:29.23, 3 crashes
4. NikitoS: finished 0:29.30, 2 crashes
5. xXx_Killer (human): finished 0:31.24
Events: NikitoS crashed at 24% · Vasyan crashed at 77% (6th crash this map)
Speakers:
- NikitoS: react to Vasyan's crash
- Lexa_W810: maybe chime in
Write 1–3 lines.

### B15-054 · lobby: en · mat: off
Map: Trenches (Medium 10), 220cc. 3:20 left.
Standings:
1. mike_n73: finished 0:13.43, 5 crashes, 250 stunt pts
2. JayRazr: best 92%
3. Chris_GD: best 72%, 5 crashes
4. liam_w810: best 51%, 2 crashes
5. nate_crash: best 19%, 1 crash, 250 stunt pts
Events: mike_n73 crashed at 6% · liam_w810 crashed at 64%
Speakers:
- JayRazr: nothing is happening; say something idle (in character)
- nate_crash: maybe answer
Write 1–3 lines.

### B15-055 · lobby: ru · mat: off
Map: Hillclimb (Medium 4), 220cc. 2:20 left.
Standings:
1. nastya_e398: best 89%
2. Мотобайкер (human): best 57%, 1 crash, 120 stunt pts
3. Temych: best 42%, 60 stunt pts
4. КоТэ (human): best 16%, 1 crash, 120 stunt pts
5. Olezhka99: best 13%, 1 crash
Events: Мотобайкер crashed at 5% · Olezhka99 crashed at 86%
Speakers:
- Мотобайкер (human): write first: asks where to get more tracks or mods
- Olezhka99: reply to Мотобайкер
Write 2–4 lines.

### B15-056 · lobby: ru · mat: on
Map: Modesty (Medium 5), 325cc. 0:20 left.
Standings:
1. DimON: finished 0:40.80, 60 stunt pts
2. Den4ik: best 95%, 1 crash, 60 stunt pts
3. Vasyan (human): best 79%, 1 crash
4. Ruslan (human): best 49%, 1 crash, 250 stunt pts
5. StaS_X: best 36%, 1 crash, 60 stunt pts
6. NikitoS: best 21%, 1 crash, 120 stunt pts
7. KirYxa: best 14%
Events: Vasyan restarted · KirYxa restarted · DimON finished in 0:43.38
Speakers:
- NikitoS: react to DimON's finish
- Den4ik: maybe chime in
Write 1–3 lines.

### B15-057 · lobby: ru · mat: off
Map: Gravity Well (Pro 6), 175cc. 4:50 left.
Standings:
1. Serega_N73: best 97%, 120 stunt pts
2. Mops (human): best 53%, 1 crash
3. KirYxa: best 52%, 2 crashes
4. Temych: best 27%, 5 crashes, 60 stunt pts
Events: Temych: wheelie 5.9s + wheelie 2.7s + stoppy 1.3s · Mops crashed at 49% (1st crash this map)
Speakers:
- Temych: react to Mops's crash
- Serega_N73: maybe chime in
Write 1–3 lines.

### B15-058 · lobby: en · mat: off
Map: Blocks (Medium 6), 325cc. 2:20 left.
Standings:
1. ghost (human): best 95%, 8 crashes
2. liam_w810: best 70%, 3 crashes
3. JayRazr: best 60%, 5 crashes, 50 stunt pts
4. mike_n73: best 40%, 250 stunt pts
Events: ghost: wheelie 5.9s + stoppy 5.5s · mike_n73 restarted · JayRazr: full flip, 50 pts
Speakers:
- JayRazr: react to your own stunt
Write 1–2 lines.

### B15-059 · lobby: ru · mat: on
Map: Seventy Five (Medium 1), 100cc. 3:20 left.
Standings:
1. Ruslan (human): finished 0:18.99, 2 crashes
2. DimON: best 96%, 2 crashes
3. MaksimKa: best 92%
4. SaNeK_2007: best 86%, 8 crashes
5. NikitoS: best 66%, 2 crashes
6. StaS_X: best 51%, 2 crashes, 60 stunt pts
7. Mops (human): best 49%, 1 crash
Events: Ruslan finished in 0:18.99 and took the lead from DimON
Speakers:
- SaNeK_2007: react to Ruslan's finish
- DimON: you just lost the lead; respond
Write 1–3 lines.

### B15-060 · lobby: ru · mat: off
Map: Crackle (Easy 4), 220cc. 1:40 left.
Standings:
1. Pashok: finished 0:28.54, 2 crashes
2. NikitoS: finished 0:31.46, 1 crash
3. KirYxa: best 43%, 1 crash, 120 stunt pts
Events: NikitoS crashed at 25% · KirYxa crashed at 59%
Speakers:
- KirYxa: nothing is happening; say something idle (in character)
- NikitoS: maybe answer
Write 1–3 lines.

## Output format

Reply with **one fenced code block** of JSON lines, one message per line, in situation order:

```jsonl
{"s": "B15-001", "who": "Kolyan_K750", "text": "ахахаха опять на 61%)))"}
{"s": "B15-001", "who": "DimON", "text": "шея как у жирафа уже"}
{"s": "B15-002", "who": "Vasyan", "text": "как прыгать на этой яме??"}
{"s": "B15-002", "who": "Lexa_W810", "text": "газ держи и назад наклон", "mat": false}
```

- `s` is the situation id, `who` the speaker exactly as listed, `text` the message.
- Add `"mat": true` on any line with profanity (only possible in `mat: on` situations).
- Cover **every** situation, 1–4 lines each (the hint says how many). No commentary outside the
  code block.
- If you run out of space, stop after a complete situation; I will reply "continue" and you
  carry on from the next situation id, in the same format.
