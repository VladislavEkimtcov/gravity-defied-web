# Chat lines for race-lobby kids: batch 6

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
- **Chris_GD** (en): Knows every track and line, a bit of a know-it-all: 'lean back before the gap', 'imo'. Also makes track packs.
- **nate_crash** (en): Crashes constantly and loves it: 'that was on purpose', 'my guy has no neck left'. Self-deprecating, 'lmao'.

Other names in the standings are ordinary human players.

## Voice samples (real forum lines, 2006–2012)

- Pro я всё прошёл=))
- етот на каком сайте
- Хрустомялка :D
- Жми сюда а лучше учись создавать сам.
- никто)) г
- ну так выложи, в чём проблема
- Эта супер игра я тоже прошол один раз
- спасибо
- Если кто знает где можно скачать следущую версию этой игры, напишите
- Всё будет делаться под цвет сайта)))
- мы сделаем новую группу.
- Я там не че не понял что где
- Очень даже можно
- Вот еще мой новый мод В отличие моих двух предыдущих модов, я тут перевел текст, сделал свои треки, и хороший скин.
- попробуй скачать с другого сайта или другую версию.
- Если найдется программист По этому это черновой вариант
- ШКола ))
- флудеров буду банить!
- ух ты, неужели)) ну хоть отпишитесь, как вам))
- О, ты крут)
- А можно два мода на конкурс сделать? ;) :D
- попробуем :)
- Игры походу не будет
- Ну вывод из
- я тоже не могу там какйото косяк с открытием уровней
- препятствии упал ((ну и вообще арти заставил попотеть...
- Эти моды для вас
- Почему нельзя скачать арти мод?пишет ошибка скачать нельзя
- Не сильно no no no
- ну и что? ещё игра не вышла а ты планируешь
- Если левел диствительно не проходимый тогда, перерисуй, если есть желание!
- подскажите как мне создать гравити? ,плз
- ты дату видел когда я это писал? :D
- Я дважди её прогамал! и в некоторых левлах знаю уловки
- ВСЕ ВЕРСИИ
- Ну и скорость у байков теперь дикая, а так, я вроде не нашёл больше...
- Я тогда изображу все эти действия ид в скринах, тогда уж так будет понятней
- А мне кто нибудь ответит?
- самое настоящее гавно
- Может кто подскажет, как сделать так, чтобы игра так быстро не летала.
- значит что то где то не так сделал а ты вообще где её запускаешь? на компе или не телефоне?
- Это я уже давно знал, я имел ввиду изменение цвета линий трассы
- Скоро будет обновление в связи с выходом новой версии, в которой можно легко добавлять уровни.
- времени нету!
- В этой игре действия на порядок больше и они разнообразней.
- Управление не сильно удобное, а так всё норм ::
- А ещё лучше управлять гироскопом.
- Просто я большой поклонник этой игры, по этому хочу, чтобы было больше возможностей у людей которые тоже ей увлекаются.
- a lot of level makers made crappy levels
- I too will buy this game.
- Hi guys, nice to have this site to exchange the products of a thousand hours.
- I LOVE GRAVITY DEFIED %)
- Get a life, turbonerd.
- netu faila yad scare
- :D :D :D :D :D :D :D :D lovegd lovegd lovegd lovegd
- I dont c the point with it but ok...
- :o :o :o :o :o
- Ive been playig this great game, but how do i check my times.
- mad :'( nea
- I didnt bother putting the medium scores on because they are crap at the moment
- eto vtoroi kontruktornii mod tot toze konkstruktornii
- el que no conoce a dios a cualquier santo le reza (hill climb racing)

## Situations

### B06-001 · lobby: ru · mat: on
Map: Deep (Easy 6), 220cc. Results screen.
Standings:
1. Мотобайкер (human): finished 0:15.64, 1 crash, 120 stunt pts
2. Serega_N73: finished 0:17.53, 3 crashes, 250 stunt pts
3. ghost_rider (human): finished 0:18.79, 8 crashes
4. Mishanya: finished 0:20.81, 2 crashes
5. КоТэ (human): best 92%, 8 crashes
6. artem_razr: best 35%, 1 crash
Events: Mishanya crashed at 83% · map over. Winner: Мотобайкер; stunt winner: Serega_N73 (250 pts)
Speakers:
- Serega_N73: react to the results (your place)
Write 1–2 lines.

### B06-002 · lobby: en · mat: off
Map: Indoor (Medium 1), 175cc. 1:40 left.
Standings:
1. jake (human): best 77%, 8 crashes, 60 stunt pts
2. Emz: best 73%, 8 crashes
3. mike_n73: best 29%, 1 crash
Speakers:
- jake (human): write first: says gg / bye, about to leave
- mike_n73: reply to jake
Write 2–4 lines.

### B06-003 · lobby: ru · mat: off
Map: Training day (Pro 9), 220cc. 0:40 left.
Standings:
1. StaS_X: best 97%, 3 crashes
2. Gosha_PRO: best 82%, 3 crashes
3. Ruslan (human): best 79%, 8 crashes, 120 stunt pts
4. Den4ik: best 67%, 8 crashes, 60 stunt pts
5. nastya_e398: best 60%, 1 crash
6. Kolyan_K750: best 57%, 1 crash
7. Kostya (human): best 26%, 1 crash
8. xXx_Killer (human): best 19%, 1 crash, 120 stunt pts
Events: Ruslan crashed at 51% · Gosha_PRO: double flip + wheelie 2.8s
Speakers:
- Gosha_PRO: lull: bring up mods, track packs, skins, editors or phones
- Den4ik: answer
Write 1–3 lines.

### B06-004 · lobby: en · mat: off
Map: Saddle Gap (Medium 9), 175cc. 1:15 left.
Standings:
1. bruh (human): best 97%, 1 crash
2. liam_w810: best 81%, 8 crashes
3. sk8r (human): best 73%, 8 crashes
4. sammy_flip: best 70%, 6 crashes
Events: sammy_flip: air 4.5s + double flip · bruh restarted · sammy_flip crashed at 70% (6th crash this map)
Speakers:
- sammy_flip: react to your own crash
Write 1–2 lines.

### B06-005 · lobby: ru · mat: off
Map: Hillclimb (Medium 4), 175cc. 3:20 left.
Standings:
1. Lena (human): finished 0:20.33, 5 crashes, 120 stunt pts
2. Ruslan (human): finished 0:21.70, 3 crashes
3. DimON: best 72%, 1 crash
4. Den4ik: best 59%, 1 crash
5. Zhenek: best 43%, 5 crashes
6. SaNeK_2007: best 42%, 8 crashes, 60 stunt pts
7. Roma_GD: best 17%, 1 crash
Events: Lena restarted · Ruslan set a new track record: 0:21.70 (old record 0:22.12)
Speakers:
- Roma_GD: react to Ruslan's record
- Den4ik: maybe chime in
- Ruslan (human): may answer
Write 1–4 lines.

### B06-006 · lobby: ru · mat: off
Map: Seventy Five (Medium 1), 175cc. Results screen.
Standings:
1. SaNeK_2007: finished 0:12.61
2. Kostya (human): finished 0:12.77, 120 stunt pts
3. MaksimKa: finished 0:14.96, 3 crashes, 250 stunt pts
4. Pashok: finished 0:15.56, 8 crashes
5. Kolyan_K750: finished 0:16.17, 3 crashes
6. Vitalik: best 19%
Events: map over. Winner: SaNeK_2007; stunt winner: MaksimKa (250 pts)
Speakers:
- Pashok: react to the results (your place)
- SaNeK_2007: react to the results (your place)
- Vitalik: react to the results (your place)
Write 1–4 lines.

### B06-007 · lobby: ru · mat: off
Map: Bumps (Medium 7), 325cc. 5:00 left.
Standings:
1. AndreY_C65: no run yet
2. Mishanya: no run yet
3. ProstoDima (human): no run yet
4. vovan_siemens: no run yet
Events: new map: Bumps (Medium 7, 325cc)
Speakers:
- Mishanya: react to the new map
- AndreY_C65: react to the new map
Write 1–3 lines.

### B06-008 · lobby: ru · mat: off
Map: Crackle (Easy 4), 100cc. 2:50 left.
Standings:
1. Mops (human): finished 0:11.74, 1 crash, 250 stunt pts
2. Lexa_W810: finished 0:13.23, 5 crashes, 120 stunt pts
3. StaS_X: best 84%, 3 crashes, 250 stunt pts
4. MaksimKa: best 80%, 8 crashes, 120 stunt pts
5. ghost_rider (human): best 59%
6. nastya_e398: best 42%, 1 crash, 120 stunt pts
7. Kostya (human): best 19%, 250 stunt pts
Events: Kostya crashed at 66% · Mops finished in 0:11.74 (personal best)
Speakers:
- Lexa_W810: react to Mops's finish
- nastya_e398: maybe chime in
Write 1–3 lines.

### B06-009 · lobby: en · mat: off
Map: 100% (Pro 8), 175cc. 3:20 left.
Standings:
1. sk8r (human): best 93%, 1 crash, 250 stunt pts
2. Emz: best 69%, 8 crashes, 120 stunt pts
3. nate_crash: best 59%, 1 crash
4. kev_modz: best 32%, 8 crashes
5. JayRazr: best 20%
6. sammy_flip: best 20%, 8 crashes, 60 stunt pts
7. jake (human): best 14%, 1 crash
Events: jake restarted · sk8r crashed at 93% (1st crash this map)
Speakers:
- Emz: react to sk8r's crash
- kev_modz: maybe chime in
Write 1–3 lines.

### B06-010 · lobby: ru · mat: on
Map: Pillar (Medium 9), 100cc. Results screen.
Standings:
1. Ruslan (human): finished 0:29.12, 8 crashes
2. NikitoS: best 55%, 1 crash
3. MaksimKa: best 35%, 2 crashes, 120 stunt pts
4. nastya_e398: best 20%
5. Pashok: best 13%, 2 crashes
6. Lexa_W810: best 12%, 5 crashes
Events: NikitoS: wheelie 4.8s + air 2.6s + stoppy 3.9s
Speakers:
- NikitoS: lull: bring up mods, track packs, skins, editors or phones
- MaksimKa: answer
Write 1–3 lines.

### B06-011 · lobby: ru · mat: off
Map: Dantes Peak (Pro 3), 175cc. 0:20 left.
Standings:
1. Olezhka99: best 90%, 250 stunt pts
2. SaNeK_2007: best 31%, 5 crashes, 60 stunt pts
3. Kolyan_K750: best 13%, 5 crashes
Events: Olezhka99 restarted
Speakers:
- Olezhka99: nothing is happening; say something idle (in character)
- Kolyan_K750: maybe answer
Write 1–3 lines.

### B06-012 · lobby: ru · mat: off
Map: Stairway (Medium 8), 100cc. 3:20 left.
Standings:
1. Sanya (human): finished 0:48.04, 8 crashes
2. Тёма (human): finished 0:53.79, 120 stunt pts
3. КоТэ (human): best 84%, 5 crashes, 250 stunt pts
4. Den4ik: best 76%, 220 stunt pts
5. Temych: best 61%, 1 crash, 120 stunt pts
6. DimON: best 55%, 1 crash
7. MaksimKa: best 14%
8. SaNeK_2007: best 12%, 3 crashes, 120 stunt pts
Events: Sanya: air 2.7s + triple flip · Тёма crashed at 32% · Den4ik: full flip + full flip + air 5.4s, 160 pts · Stunt of the Minute: Den4ik — full flip + full flip + air 5.4s, 160 pts
Speakers:
- MaksimKa: react to Den4ik's stunt
- DimON: maybe chime in
Write 1–3 lines.

### B06-013 · lobby: ru · mat: off
Map: Saddle Gap (Medium 9), 325cc. 1:00 left.
Standings:
1. Temych: finished 0:11.17, 2 crashes
2. Шумахер (human): finished 0:13.31, 1 crash
3. Vitalik: best 72%, 60 stunt pts
4. Zhenek: best 17%, 3 crashes
Events: Temych: stoppy 1.7s + double flip · Temych crashed at 62% · 60 seconds left
Speakers:
- Temych: react to time running out
Write 1–2 lines.

### B06-014 · lobby: en · mat: off
Map: Intense (Pro 7), 175cc. 3:00 left.
Standings:
1. JayRazr: no run yet
2. Kayla (human): no run yet
3. Marco (human): no run yet
4. liam_w810: no run yet
5. nate_crash: no run yet
6. sammy_flip: no run yet
7. zoe (human): no run yet
Events: new map: Intense (Pro 7, 175cc)
Speakers:
- sammy_flip: react to the new map
- liam_w810: react to the new map
Write 1–3 lines.

### B06-015 · lobby: ru · mat: on
Map: Original (Easy 9), 175cc. 0:40 left.
Standings:
1. Mishanya: finished 0:18.46, 2 crashes, 60 stunt pts
2. nastya_e398: finished 0:19.15, 1 crash, 60 stunt pts
3. KirYxa: finished 0:19.55, 1 crash, 60 stunt pts
4. Olezhka99: finished 0:20.70, 1 crash
5. xXx_Killer (human): finished 0:20.83, 250 stunt pts
6. StaS_X: best 13%
Speakers:
- Mishanya: nothing is happening; say something idle (in character)
- StaS_X: maybe answer
Write 1–3 lines.

### B06-016 · lobby: ru · mat: off
Map: Ledge Hook (Medium 4), 325cc. 2:50 left.
Standings:
1. NikitoS: finished 0:31.87, 60 stunt pts
2. StaS_X: finished 0:33.93, 5 crashes
3. KirYxa: finished 0:35.17, 3 crashes, 60 stunt pts
4. DimON: best 47%
Events: NikitoS restarted · KirYxa crashed at 30% (3rd crash this map)
Speakers:
- NikitoS: react to KirYxa's crash
Write 1–2 lines.

### B06-017 · lobby: ru · mat: on
Map: Undertaker (Pro 5), 325cc. 3:00 left.
Standings:
1. DimON: no run yet
2. Lexa_W810: no run yet
3. ProstoDima (human): no run yet
4. Sanya (human): no run yet
5. Serega_N73: no run yet
6. StaS_X: no run yet
Events: new map: Undertaker (Pro 5, 325cc)
Speakers:
- Serega_N73: react to the new map
Write 1–3 lines.

### B06-018 · lobby: ru · mat: off
Map: Shorty (Easy 2), 325cc. 0:40 left.
Standings:
1. Olezhka99: finished 0:22.43, 3 crashes, 250 stunt pts
2. andrew (human): finished 0:25.28, 60 stunt pts
3. player228 (human): best 90%, 3 crashes
4. DimON: best 83%, 8 crashes
5. MaksimKa: best 67%
6. AndreY_C65: best 46%, 1 crash, 60 stunt pts
Events: player228 crashed at 19% · andrew: wheelie 6.4s
Speakers:
- DimON: nothing is happening; say something idle (in character)
- MaksimKa: maybe answer
Write 1–3 lines.

### B06-019 · lobby: ru · mat: off
Map: Cliffhanger (Pro 5), 325cc. 1:15 left.
Standings:
1. Roma_GD: best 82%, 1 crash
2. Vitalik: best 43%, 5 crashes, 120 stunt pts
3. ProstoDima (human): best 21%, 2 crashes
4. player228 (human): best 15%, 1 crash, 250 stunt pts
5. Lexa_W810: best 8%, 1 crash
Events: Roma_GD: double flip · Vitalik: air 4.0s
Speakers:
- player228 (human): write first: asks where to get more tracks or mods
- Vitalik: reply to player228
Write 2–4 lines.

### B06-020 · lobby: ru · mat: off
Map: Blocks (Medium 6), 325cc. 2:20 left.
Standings:
1. vovan_siemens: finished 0:34.60
2. artem_razr: finished 0:38.06
3. Gosha_PRO: finished 0:49.01, 1 crash
Events: vovan_siemens restarted · vovan_siemens finished in 0:34.60 (personal best)
Speakers:
- Gosha_PRO: react to vovan_siemens's finish
Write 1–2 lines.

### B06-021 · lobby: en · mat: off
Map: Slope (Easy 3), 220cc. 4:50 left.
Standings:
1. Emz: best 52%, 1 crash
2. Chris_GD: no run yet, 60 stunt pts
3. Finn (human): no run yet, 250 stunt pts
4. Kayla (human): no run yet, 60 stunt pts
5. sammy_flip: no run yet, 250 stunt pts
6. sk8r (human): no run yet, 60 stunt pts
Events: Emz crashed at 52% (1st crash this map)
Speakers:
- Chris_GD: react to Emz's crash
Write 1–2 lines.

### B06-022 · lobby: ru · mat: off
Map: Ridge Run (Easy 6), 220cc. 2:20 left.
Standings:
1. Gosha_PRO: finished 0:09.21
2. KirYxa: best 60%, 3 crashes, 60 stunt pts
3. Pashok: best 43%
4. NikitoS: best 14%, 1 crash
5. Sanya (human): no run yet
Events: NikitoS restarted · Sanya joined
Speakers:
- KirYxa: react to Sanya joining
Write 1–2 lines.

### B06-023 · lobby: ru · mat: off
Map: Dantes Peak (Pro 3), 325cc. 0:20 left.
Standings:
1. Мотобайкер (human): finished 0:36.67, 1 crash
2. ghost_rider (human): finished 0:38.39, 5 crashes, 120 stunt pts
3. Serega_N73: finished 0:38.93, 60 stunt pts
4. MaksimKa: finished 0:39.18, 5 crashes, 120 stunt pts
5. Zhenek: best 93%, 2 crashes
6. Belka (human): best 68%, 5 crashes, 250 stunt pts
7. DimON: best 62%, 1 crash, 250 stunt pts
8. Lexa_W810: best 17%, 2 crashes, 60 stunt pts
Events: Serega_N73 finished in 0:38.93 (personal best)
Speakers:
- DimON: react to Serega_N73's finish
- Zhenek: maybe chime in
Write 1–3 lines.

### B06-024 · lobby: ru · mat: on
Map: Intense (Pro 7), 325cc. 4:50 left.
Standings:
1. NikitoS: finished 0:37.35, 1 crash, 120 stunt pts
2. Katyusha_moto: best 88%
3. Serega_N73: best 88%, 1 crash, 250 stunt pts
4. Мотобайкер (human): best 69%, 2 crashes
5. Kostya (human): best 65%, 3 crashes
6. Den4ik: best 37%, 1 crash
Events: Мотобайкер: air 4.9s + stoppy 3.1s · Kostya: full flip + wheelie 3.7s
Speakers:
- NikitoS: start teasing or challenging Serega_N73 about the standings
- Serega_N73: answer back
Write 2–4 lines.

### B06-025 · lobby: ru · mat: off
Map: Spikeholes (Medium 2), 100cc. 4:00 left.
Standings:
1. Den4ik: finished 0:48.00, 3 crashes, 120 stunt pts
2. IlyuhA: finished 0:50.50, 3 crashes
3. vovan_siemens: finished 0:52.52, 2 crashes, 120 stunt pts
4. ProstoDima (human): finished 0:59.49, 8 crashes
5. nastya_e398: best 85%, 1 crash
6. Temych: best 5%, 1 crash
Events: ProstoDima restarted · vovan_siemens set a new track record: 0:52.52 (old record 0:52.83)
Speakers:
- nastya_e398: react to vovan_siemens's record
Write 1–2 lines.

### B06-026 · lobby: ru · mat: off
Map: Liberty (Pro 6), 175cc. 0:20 left.
Standings:
1. MaksimKa: finished 1:13.43
2. Zhenek: finished 1:14.09, 1 crash
3. Pashok: best 75%, 3 crashes, 120 stunt pts
4. xXx_Killer (human): best 74%, 8 crashes
Events: xXx_Killer crashed at 64%
Speakers:
- MaksimKa: nothing is happening; say something idle (in character)
- Pashok: maybe answer
Write 1–3 lines.

### B06-027 · lobby: en · mat: off
Map: 100% (Pro 8), 325cc. Results screen.
Standings:
1. Chris_GD: no run yet
2. ghost (human): no run yet
3. kev_modz: no run yet, 60 stunt pts
4. speedy (human): no run yet
Events: speedy restarted · speedy restarted
Speakers:
- Chris_GD: lull: bring up mods, track packs, skins, editors or phones
- kev_modz: answer
Write 1–3 lines.

### B06-028 · lobby: ru · mat: off
Map: Intro (Easy 1), 220cc. 0:40 left.
Standings:
1. Olezhka99: finished 0:27.33
2. Kolyan_K750: finished 0:30.89, 1 crash, 250 stunt pts
3. КоТэ (human): best 69%, 2 crashes, 60 stunt pts
Events: КоТэ crashed at 8% (2nd crash this map)
Speakers:
- Olezhka99: react to КоТэ's crash
- Kolyan_K750: maybe chime in
Write 1–3 lines.

### B06-029 · lobby: en · mat: off
Map: Downhill (Medium 3), 325cc. 4:50 left.
Standings:
1. bruh (human): finished 0:18.00, 2 crashes
2. JayRazr: finished 0:19.79, 2 crashes
3. nate_crash: finished 0:20.43, 1 crash
4. Kayla (human): best 82%, 3 crashes
5. kev_modz: best 73%, 8 crashes, 60 stunt pts
6. ollie (human): best 34%, 120 stunt pts
7. Emz: best 25%, 1 crash, 60 stunt pts
Events: ollie: full flip + full flip + air 4.4s · bruh crashed at 68%
Speakers:
- nate_crash: nothing is happening; say something idle (in character)
- Emz: maybe answer
Write 1–3 lines.

### B06-030 · lobby: ru · mat: off
Map: Dantes Peak (Pro 3), 220cc. 1:15 left.
Standings:
1. Olezhka99: finished 0:38.31, 5 crashes, 250 stunt pts
2. xXx_Killer (human): best 88%, 1 crash, 120 stunt pts
3. DimON: best 84%, 5 crashes, 250 stunt pts
4. lolkek (human): best 28%, 5 crashes
5. Zhenek: best 15%, 1 crash
Events: xXx_Killer: double flip · Olezhka99 finished in 0:38.31 and took the lead from xXx_Killer
Speakers:
- Zhenek: react to Olezhka99's finish
- DimON: maybe chime in
Write 1–3 lines.

### B06-031 · lobby: ru · mat: on
Map: Shorty (Easy 2), 175cc. 4:00 left.
Standings:
1. Pashok: finished 0:16.08, 1 crash
2. Mops (human): finished 0:19.55, 1 crash, 60 stunt pts
3. NikitoS: best 96%, 8 crashes
4. Zhenek: best 71%, 2 crashes
5. КоТэ (human): best 39%, 250 stunt pts
Events: Pashok: wheelie 1.3s + air 1.3s
Speakers:
- КоТэ (human): write first: off-topic: school, homework, his phone, it is late
- Pashok: reply to КоТэ
Write 2–4 lines.

### B06-032 · lobby: en · mat: off
Map: Double Dip (Easy 7), 100cc. 2:20 left.
Standings:
1. bruh (human): best 76%, 1 crash
2. xXTylerXx: best 67%
3. Leo (human): best 66%, 3 crashes
4. speedy (human): best 65%, 5 crashes, 250 stunt pts
5. sammy_flip: best 11%, 60 stunt pts
6. DanTheMan: best 9%, 2 crashes
Speakers:
- speedy (human): write first: praises someone's ride
- sammy_flip: reply to speedy
Write 2–4 lines.

### B06-033 · lobby: ru · mat: on
Map: Training day (Pro 9), 325cc. 4:00 left.
Standings:
1. DimON: no run yet
2. KirYxa: no run yet
3. Mishanya: no run yet
4. Vitalik: no run yet
5. xXx_Killer (human): no run yet
Events: new map: Training day (Pro 9, 325cc)
Speakers:
- DimON: react to the new map
- Vitalik: react to the new map
Write 1–3 lines.

### B06-034 · lobby: ru · mat: on
Map: Trial again (Pro 10), 325cc. 0:20 left.
Standings:
1. Serega_N73: finished 0:23.24, 5 crashes
2. xXx_Killer (human): finished 0:23.28, 5 crashes
3. Temych: finished 0:23.95
4. Sanya (human): best 92%
5. Gosha_PRO: best 38%, 3 crashes, 120 stunt pts
6. Belka (human): best 26%, 1 crash
7. IlyuhA: best 23%, 2 crashes
Events: Temych crashed at 57% · Serega_N73 finished in 0:23.24 (personal best)
Speakers:
- Serega_N73: react to your own finish
- Temych: maybe chime in
Write 1–3 lines.

### B06-035 · lobby: ru · mat: off
Map: Drop Canyon (Medium 5), 100cc. 2:50 left.
Standings:
1. andrew (human): finished 0:35.08, 1 crash, 60 stunt pts
2. ded_moroz (human): finished 0:38.95, 1 crash
3. NikitoS: finished 0:40.18, 2 crashes, 60 stunt pts
4. nastya_e398: best 55%, 8 crashes, 60 stunt pts
5. Lena (human): best 15%, 1 crash
Events: ded_moroz: stoppy 5.5s · NikitoS crashed at 71% (2nd crash this map)
Speakers:
- nastya_e398: react to NikitoS's crash
Write 1–2 lines.

### B06-036 · lobby: ru · mat: on
Map: Spikeholes (Medium 2), 100cc. Results screen.
Standings:
1. nastya_e398: finished 0:46.06, 3 crashes, 250 stunt pts
2. Lexa_W810: finished 0:49.80
3. Мотобайкер (human): finished 0:53.59, 5 crashes
4. AndreY_C65: finished 0:55.99, 8 crashes
5. Belka (human): best 20%, 2 crashes
Events: map over. Winner: nastya_e398; stunt winner: nastya_e398 (250 pts)
Speakers:
- Lexa_W810: react to the results (your place)
- nastya_e398: react to the results (your place)
- AndreY_C65: react to the results (your place)
Write 1–4 lines.

### B06-037 · lobby: ru · mat: off
Map: Mini Chasm (Easy 4), 175cc. 2:20 left.
Standings:
1. Pashok: finished 0:24.75, 2 crashes, 120 stunt pts
2. ProstoDima (human): finished 0:31.81, 1 crash, 250 stunt pts
3. КоТэ (human): best 94%, 8 crashes
4. Roma_GD: best 92%, 1 crash
5. vovan_siemens: best 81%
6. Gosha_PRO: best 7%, 1 crash, 120 stunt pts
Events: КоТэ left
Speakers:
- Roma_GD: react to КоТэ leaving
Write 1–2 lines.

### B06-038 · lobby: ru · mat: off
Map: Hillclimb (Medium 4), 100cc. 3:20 left.
Standings:
1. Dark_Knight (human): finished 0:59.24, 2 crashes, 60 stunt pts
2. Zhenek: best 93%, 8 crashes, 120 stunt pts
3. Olezhka99: best 52%, 9 crashes, 60 stunt pts
4. Pashok: best 14%, 5 crashes, 60 stunt pts
5. Serega_N73: best 6%, 3 crashes
Events: Zhenek: wheelie 2.5s · Olezhka99 crashed at 52% (9th crash this map)
Speakers:
- Pashok: react to Olezhka99's crash
- Zhenek: maybe chime in
Write 1–3 lines.

### B06-039 · lobby: ru · mat: off
Map: Original (Easy 9), 220cc. 0:20 left.
Standings:
1. xXx_Killer (human): finished 0:22.58, 1 crash
2. Lexa_W810: best 80%, 1 crash
3. lolkek (human): best 78%, 8 crashes, 250 stunt pts
4. Serega_N73: best 76%, 3 crashes, 160 stunt pts
5. Mishanya: best 49%, 1 crash
Events: Serega_N73 restarted · Serega_N73: stoppy 5.5s + air 4.9s + full flip, 160 pts
Speakers:
- Serega_N73: react to your own stunt
- Lexa_W810: maybe chime in
Write 1–3 lines.

### B06-040 · lobby: en · mat: off
Map: Bumps (Medium 7), 325cc. 2:20 left.
Standings:
1. dirtbike99 (human): finished 0:11.76, 120 stunt pts
2. Tommo: finished 0:12.19, 5 crashes, 120 stunt pts
3. kev_modz: best 62%, 1 crash
4. xXTylerXx: best 43%, 2 crashes, 250 stunt pts
Speakers:
- xXTylerXx: start teasing or challenging Tommo about the standings
- Tommo: answer back
Write 2–4 lines.

### B06-041 · lobby: en · mat: on
Map: Trenches (Medium 10), 325cc. 2:50 left.
Standings:
1. Leo (human): best 97%, 8 crashes, 250 stunt pts
2. xXTylerXx: best 57%, 3 crashes, 250 stunt pts
3. JayRazr: best 37%, 8 crashes, 250 stunt pts
4. sammy_flip: best 20%, 2 crashes, 30 stunt pts
5. Emz: best 6%, 5 crashes
6. liam_w810: best 6%, 8 crashes
Events: sammy_flip: stoppy 2.9s, 30 pts
Speakers:
- Emz: react to sammy_flip's stunt
- xXTylerXx: maybe chime in
Write 1–3 lines.

### B06-042 · lobby: ru · mat: on
Map: Bumps (Medium 7), 220cc. 2:50 left.
Standings:
1. player228 (human): finished 0:18.38, 1 crash
2. ProstoDima (human): finished 0:19.35
3. ghost_rider (human): best 60%, 1 crash, 120 stunt pts
4. Den4ik: best 47%, 2 crashes
5. Vitalik: best 44%, 5 crashes
6. MaksimKa: best 27%, 5 crashes
Events: Dark_Knight left
Speakers:
- Vitalik: react to Dark_Knight leaving
Write 1–2 lines.

### B06-043 · lobby: ru · mat: on
Map: Abrupt (Pro 4), 325cc. 2:50 left.
Standings:
1. Temych: finished 0:38.05, 1 crash, 250 stunt pts
2. Roma_GD: best 40%, 3 crashes, 120 stunt pts
3. xXx_Killer (human): best 23%
4. Kolyan_K750: best 15%, 3 crashes, 250 stunt pts
Events: Kolyan_K750 restarted · Temych finished in 0:38.05 (personal best)
Speakers:
- Temych: react to your own finish
- Roma_GD: maybe chime in
Write 1–3 lines.

### B06-044 · lobby: ru · mat: on
Map: Ridge Run (Easy 6), 220cc. 4:00 left.
Standings:
1. NikitoS: finished 0:17.93
2. Zhenek: finished 0:18.55, 5 crashes, 120 stunt pts
3. Ruslan (human): best 94%, 8 crashes
4. Vitalik: best 89%, 3 crashes, 120 stunt pts
5. KirYxa: best 54%, 3 crashes, 60 stunt pts
6. ded_moroz (human): best 23%, 3 crashes
Events: Zhenek: full flip · Vitalik crashed at 89% (3rd crash this map)
Speakers:
- Vitalik: react to your own crash
Write 1–2 lines.

### B06-045 · lobby: ru · mat: on
Map: Training day (Pro 9), 325cc. 4:00 left.
Standings:
1. Den4ik: finished 1:04.40
2. KirYxa: best 69%
3. Sanya (human): best 55%, 1 crash, 60 stunt pts
4. Katyusha_moto: best 53%, 8 crashes
5. StaS_X: best 8%, 3 crashes
Events: Мотобайкер left
Speakers:
- Den4ik: react to Мотобайкер leaving
Write 1–2 lines.

### B06-046 · lobby: ru · mat: off
Map: Indoor (Medium 1), 325cc. 1:15 left.
Standings:
1. Roma_GD: best 97%, 1 crash
2. xXx_Killer (human): best 60%, 3 crashes, 170 stunt pts
3. StaS_X: best 15%, 2 crashes, 60 stunt pts
Events: xXx_Killer restarted · StaS_X restarted · xXx_Killer: double flip + wheelie 5.1s + wheelie 3.8s, 170 pts
Speakers:
- StaS_X: react to xXx_Killer's stunt
- Roma_GD: maybe chime in
Write 1–3 lines.

### B06-047 · lobby: ru · mat: off
Map: Slope (Easy 3), 100cc. 4:00 left.
Standings:
1. AndreY_C65: no run yet
2. Mishanya: no run yet
3. NikitoS: no run yet
4. Serega_N73: no run yet
5. nastya_e398: no run yet
Events: new map: Slope (Easy 3, 100cc)
Speakers:
- Mishanya: react to the new map
- AndreY_C65: react to the new map
Write 1–3 lines.

### B06-048 · lobby: ru · mat: on
Map: Stairway (Medium 8), 175cc. 0:40 left.
Standings:
1. MaksimKa: no run yet, 120 stunt pts
2. NikitoS: no run yet, 60 stunt pts
3. Serega_N73: no run yet
4. StaS_X: no run yet, 60 stunt pts
5. lolkek (human): no run yet
6. xXx_Killer (human): no run yet, 250 stunt pts
Events: xXx_Killer: wheelie 1.4s + full flip
Speakers:
- NikitoS: nothing is happening; say something idle (in character)
- MaksimKa: maybe answer
Write 1–3 lines.

### B06-049 · lobby: ru · mat: off
Map: Training day (Pro 9), 325cc. 4:00 left.
Standings:
1. Vitalik: best 89%, 3 crashes, 250 stunt pts
2. player228 (human): best 87%, 3 crashes
3. Zhenek: best 83%, 60 stunt pts
4. Olezhka99: best 34%, 5 crashes
Events: Olezhka99 crashed at 16%
Speakers:
- Vitalik: start teasing or challenging Olezhka99 about the standings
- Olezhka99: answer back
Write 2–4 lines.

### B06-050 · lobby: ru · mat: off
Map: Hillclimb (Medium 4), 325cc. 2:50 left.
Standings:
1. KirYxa: finished 0:34.29, 3 crashes, 250 stunt pts
2. Pashok: finished 0:38.27, 8 crashes, 120 stunt pts
3. Serega_N73: best 38%, 1 crash, 120 stunt pts
4. Ruslan (human): best 18%
Speakers:
- Ruslan (human): write first: writes in the other language (English in a Russian lobby or Russian in an English one)
- Pashok: reply to Ruslan
Write 2–4 lines.

### B06-051 · lobby: ru · mat: on
Map: Floorboards (Pro 1), 220cc. 1:40 left.
Standings:
1. IlyuhA: finished 1:09.27, 1 crash, 250 stunt pts
2. Serega_N73: finished 1:12.73
3. Lena (human): best 92%, 5 crashes
4. Vasyan (human): best 55%, 1 crash
5. KirYxa: best 47%, 1 crash, 250 stunt pts
6. Roma_GD: best 6%, 1 crash, 250 stunt pts
Events: Lena crashed at 41% · KirYxa crashed at 74% · IlyuhA crashed at 37% (1st crash this map)
Speakers:
- Roma_GD: react to IlyuhA's crash
- Serega_N73: maybe chime in
Write 1–3 lines.

### B06-052 · lobby: ru · mat: on
Map: Blocks (Medium 6), 325cc. 2:50 left.
Standings:
1. КоТэ (human): finished 0:27.66, 5 crashes
2. NikitoS: best 56%, 1 crash
3. artem_razr: best 53%
4. MaksimKa: best 14%, 8 crashes, 250 stunt pts
Events: КоТэ: full flip · КоТэ crashed at 41% · КоТэ set a new track record: 0:27.66 (old record 0:28.93)
Speakers:
- NikitoS: react to КоТэ's record
- MaksimKa: maybe chime in
Write 1–3 lines.

### B06-053 · lobby: ru · mat: on
Map: Modesty (Medium 5), 220cc. 1:40 left.
Standings:
1. StaS_X: finished 0:30.50, 5 crashes
2. NikitoS: best 36%, 3 crashes
3. Kolyan_K750: best 24%, 120 stunt pts
4. artem_razr: best 8%, 1 crash
Events: NikitoS: air 5.7s · Kolyan_K750: wheelie 3.2s · StaS_X finished in 0:30.50 (personal best)
Speakers:
- artem_razr: react to StaS_X's finish
Write 1–2 lines.

### B06-054 · lobby: en · mat: off
Map: First Percent (Easy 1), 325cc. 3:20 left.
Standings:
1. DanTheMan: finished 0:26.46, 2 crashes
2. liam_w810: finished 0:26.46, 8 crashes
3. kid_flash (human): finished 0:27.30, 1 crash, 250 stunt pts
4. Chris_GD: finished 0:27.58, 120 stunt pts
5. mike_n73: best 23%, 3 crashes
Events: Chris_GD crashed at 11% · liam_w810 restarted · kid_flash finished in 0:27.30 (personal best)
Speakers:
- mike_n73: react to kid_flash's finish
- kid_flash (human): may answer
Write 1–3 lines.

### B06-055 · lobby: en · mat: on
Map: Seventy Five (Medium 1), 325cc. 4:50 left.
Standings:
1. kid_flash (human): best 75%, 1 crash
2. nate_crash: best 72%, 120 stunt pts
3. Tommo: best 60%
4. Emz: best 59%, 1 crash, 120 stunt pts
5. DanTheMan: best 49%
6. dirtbike99 (human): best 40%
7. mike_n73: best 9%, 100 stunt pts
Events: mike_n73: wheelie 4.6s + full flip, 100 pts
Speakers:
- mike_n73: react to your own stunt
Write 1–2 lines.

### B06-056 · lobby: ru · mat: off
Map: Original (Easy 9), 325cc. 5:00 left.
Standings:
1. DimON: no run yet
2. Vasyan (human): no run yet
3. andrew (human): no run yet
4. artem_razr: no run yet
5. xXx_Killer (human): no run yet
Events: new map: Original (Easy 9, 325cc)
Speakers:
- artem_razr: react to the new map
Write 1–3 lines.

### B06-057 · lobby: ru · mat: off
Map: Original (Easy 9), 100cc. 2:20 left.
Standings:
1. Zhenek: finished 0:14.46, 2 crashes
2. Belka (human): finished 0:15.89, 1 crash, 60 stunt pts
3. Vitalik: finished 0:16.99, 1 crash
4. DimON: best 79%, 8 crashes
5. MaksimKa: best 44%, 8 crashes
6. nastya_e398: best 23%, 3 crashes
Events: nastya_e398: full flip + full flip · Belka finished in 0:16.28 and took the lead from Zhenek
Speakers:
- nastya_e398: react to Belka's finish
- Zhenek: you just lost the lead; respond
Write 1–3 lines.

### B06-058 · lobby: ru · mat: on
Map: Apex Assault (Pro 8), 100cc. 1:40 left.
Standings:
1. Roma_GD: best 59%, 1 crash, 130 stunt pts
2. NikitoS: best 35%, 8 crashes
3. lolkek (human): best 33%, 8 crashes, 250 stunt pts
4. Den4ik: best 32%
5. Belka (human): best 13%, 2 crashes
Events: Roma_GD: triple flip + stoppy 3.1s, 130 pts · Stunt of the Minute: Roma_GD — triple flip + stoppy 3.1s, 130 pts
Speakers:
- Roma_GD: react to your own stunt
- Den4ik: maybe chime in
Write 1–3 lines.

### B06-059 · lobby: ru · mat: off
Map: Trenches (Medium 10), 325cc. 0:40 left.
Standings:
1. Den4ik: finished 0:27.49, 60 stunt pts
2. DimON: finished 0:34.36, 120 stunt pts
3. MaksimKa: best 89%, 1 crash
4. ProstoDima (human): best 38%, 250 stunt pts
5. Mishanya: best 18%
Events: Den4ik finished in 0:27.49 (personal best)
Speakers:
- Den4ik: react to your own finish
- Mishanya: maybe chime in
Write 1–3 lines.

### B06-060 · lobby: ru · mat: on
Map: Pillar (Medium 9), 175cc. 2:50 left.
Standings:
1. ded_moroz (human): finished 0:26.62, 5 crashes, 60 stunt pts
2. Gosha_PRO: best 57%, 1 crash
3. Roma_GD: best 47%, 8 crashes
Events: Roma_GD crashed at 27% · ded_moroz crashed at 71% · ded_moroz finished in 0:26.62 (personal best)
Speakers:
- Roma_GD: react to ded_moroz's finish
- Gosha_PRO: maybe chime in
- ded_moroz (human): may answer
Write 1–4 lines.

## Output format

Reply with **one fenced code block** of JSON lines, one message per line, in situation order:

```jsonl
{"s": "B06-001", "who": "Kolyan_K750", "text": "ахахаха опять на 61%)))"}
{"s": "B06-001", "who": "DimON", "text": "шея как у жирафа уже"}
{"s": "B06-002", "who": "Vasyan", "text": "как прыгать на этой яме??"}
{"s": "B06-002", "who": "Lexa_W810", "text": "газ держи и назад наклон", "mat": false}
```

- `s` is the situation id, `who` the speaker exactly as listed, `text` the message.
- Add `"mat": true` on any line with profanity (only possible in `mat: on` situations).
- Cover **every** situation, 1–4 lines each (the hint says how many). No commentary outside the
  code block.
- If you run out of space, stop after a complete situation; I will reply "continue" and you
  carry on from the next situation id, in the same format.
