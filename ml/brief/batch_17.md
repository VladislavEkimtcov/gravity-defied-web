# Chat lines for race-lobby kids: batch 17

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

- Если что непонятно обращайтесь в ЛС или сюда(лучше в ЛС)
- Делай по другому, растягивай страницу, а то так не удобно
- блин жалко бета((
- Исходники GD, как и обещал
- Уровень BOMBUS
- и кто его создавать будет?
- нужно быть заригённым на сайте!
- A мне по,сколько ей лет,нехочеш ,не качай:
- В в адрупте надо четко прыгнуть, если получится, зацепишься передним колесом за скалу...
- но это не правильно, что посоветуете? Не хочется опять gd pro проходить к примеру)) но треки очень хорошие!
- зробіть щоб можна юуло вибирати любий скін мотоцика вибрати!!!!!
- нормуль!!!
- прикольная статейка=)
- Одна из наиболее реальных тем связанных с мотоциком.
- Офигенно придумал haha
- и по прежнему глухо.....
- Список игр от которых можна разбить телефон об стенку расширяется!)))
- потомучто есть разные версии гравити, а нокия некоторые версии не тянет
- Чит RKE должен открывать все трассы, независимо от их количества.
- Шоб не заедало сам создавай и будет ok
- Он делал перевод с мобилы,может поэтому так получилось
- она токо наростает
- Java телефоны за бортом; всё, что становится популярным, делается под более широко распространённые платформы.
- Большинство треков рассчитаны на прохождение их слева направо, поэтому идея кал.
- вот играть я понел уже сижу играю =) как замутить я сделал мапу уменя финишь рядом с стартом как исправить хоть это
- в про самое тяжёлое ето "сложно" и "очень сложно" а "ты псих" легкотня
- ну давай рекорды
- Сделать папку levelpack и читать из неё файлы .gdlvl
- У ковота есть сайт разработчика?
- а как закрашывать трасу и фон (ниже трасы)
- Я болванку сделал, можешь её допилить
- Занятно только то, что никто за десять лет ничего не заметил!
- я побольше мощность делал, глюки конеш были :P
- Подскажите пожалуйста,куда сохроняются трасы,и как закинуть в игру?
- А как разные треки из разных сборок в одну сборку скинуть?
- Скин прикольный
- У треков старта и финиша нет :(
- Добавить читы с оригинала на яве....
- Я просто попросил, ну если вы считаете, что в этом нет смысла и не хотите делать, то ваша воля, конечно.
- прошла неделя , а воз и ныне там )
- Вы лучше свои умные мысли пишите разрабам, здесь их смысла писать нет ––
- И ещё, неплохо бы добавить возможность езды в обратном направлении, это позволит неплохо разнообразить треки.
- блин просто поменяли текстуру
- блин...
- Игру делает тот же разработчик, что создал оригинальный Gravity Defied ещё во времена царства симесов.
- Хорошо сказал
- Можно маленький вопросик: ОНА КОКДА НИБУДЬ ВООБЩЕ ВЫЙДЕТ?
- ви гоните!! он нигде не работает!
- well i was thinking and it will be nice we have like a competition here in this topic...
- mad :'( nea
- Holy crap this is amazing!
- :D :D :D :D :D :D :D :D lovegd lovegd lovegd lovegd
- a kak zakachat?) :D
- How about the total time for the whole game?
- Ive been playig this great game, but how do i check my times.
- would be very difficult playing with dreamoonloveAA's graph, slopes too steep
- :) :) lovegd pleasantry
- haha i think a new record too.. ty for doing the table man!
- Check out the developers website for more info.
- Hi there, I finally could download the game. I think there was a proble with the wap gateway?
- I loved it till certain point when it turned into straight frustration.
- i'm still playing this loads, just trying to beat my top scores.

## Situations

### B17-001 · lobby: en · mat: off
Map: Trenches (Medium 10), 175cc. Results screen.
Standings:
1. JayRazr: finished 0:23.41, 3 crashes
2. DanTheMan: finished 0:27.76
3. Ryan (human): finished 0:29.70, 8 crashes, 60 stunt pts
4. dirtbike99 (human): best 96%, 250 stunt pts
5. Chris_GD: best 60%, 1 crash, 60 stunt pts
Events: JayRazr crashed at 45% · DanTheMan restarted · map over. Winner: JayRazr; stunt winner: dirtbike99 (250 pts)
Speakers:
- JayRazr: react to the results (your place)
Write 1–2 lines.

### B17-002 · lobby: ru · mat: on
Map: Needle Crest (Pro 3), 220cc. 2:20 left.
Standings:
1. player228 (human): finished 0:58.79, 1 crash, 250 stunt pts
2. lolkek (human): finished 1:06.28
3. DimON: finished 1:10.17, 1 crash, 120 stunt pts
4. Gosha_PRO: finished 1:10.26, 1 crash
5. Pashok: best 17%, 1 crash, 250 stunt pts
6. Katyusha_moto: best 7%, 2 crashes
Speakers:
- player228 (human): write first: writes in the other language (English in a Russian lobby or Russian in an English one)
- Katyusha_moto: reply to player228
- DimON: maybe chime in
Write 2–5 lines.

### B17-003 · lobby: en · mat: off
Map: Dantes Peak (Pro 3), 100cc. 4:50 left.
Standings:
1. DanTheMan: finished 0:23.28, 1 crash, 120 stunt pts
2. liam_w810: finished 0:23.38, 250 stunt pts
3. xXTylerXx: finished 0:23.41, 3 crashes, 250 stunt pts
4. kid_flash (human): finished 0:23.75, 1 crash, 250 stunt pts
5. ninja_kid (human): finished 0:23.79, 3 crashes
6. speedy (human): finished 0:26.28, 1 crash, 60 stunt pts
7. benny: best 72%, 3 crashes
8. Emz: best 38%, 1 crash, 120 stunt pts
Events: liam_w810 restarted · benny crashed at 72% (3rd crash this map)
Speakers:
- benny: react to your own crash
Write 1–2 lines.

### B17-004 · lobby: en · mat: off
Map: Knolls (Easy 5), 220cc. 3:20 left.
Standings:
1. Emz: finished 0:29.63, 3 crashes, 120 stunt pts
2. ghost (human): finished 0:34.30, 2 crashes
3. mike_n73: finished 0:34.39, 1 crash
4. zoe (human): best 89%, 1 crash
5. sk8r (human): best 38%
6. nate_crash: best 29%
7. Chris_GD: best 14%, 2 crashes
Events: zoe: triple flip + wheelie 3.7s · sk8r crashed at 24% · Emz finished in 0:29.63 (personal best)
Speakers:
- Chris_GD: react to Emz's finish
- mike_n73: maybe chime in
Write 1–3 lines.

### B17-005 · lobby: ru · mat: off
Map: Mini Chasm (Easy 4), 175cc. 2:20 left.
Standings:
1. ghost_rider (human): finished 0:24.22, 5 crashes
2. Mishanya: best 92%, 1 crash
3. IlyuhA: best 70%, 1 crash
4. Pashok: best 39%, 1 crash
Events: IlyuhA: stoppy 3.0s + wheelie 5.1s · ghost_rider crashed at 57% · ghost_rider finished in 0:24.22 (personal best)
Speakers:
- Mishanya: react to ghost_rider's finish
- Pashok: maybe chime in
- ghost_rider (human): may answer
Write 1–4 lines.

### B17-006 · lobby: ru · mat: off
Map: Modesty (Medium 5), 325cc. 4:00 left.
Standings:
1. Ruslan (human): finished 0:22.97, 5 crashes
2. Шумахер (human): finished 0:26.87, 1 crash
3. Pashok: best 86%, 2 crashes, 120 stunt pts
4. Gosha_PRO: best 57%, 1 crash
5. IlyuhA: best 56%, 5 crashes, 250 stunt pts
Events: Ruslan finished in 0:22.97 (personal best)
Speakers:
- IlyuhA: react to Ruslan's finish
- Ruslan (human): may answer
Write 1–3 lines.

### B17-007 · lobby: en · mat: on
Map: 100% Redux (Pro 1), 100cc. 1:40 left.
Standings:
1. noobmaster (human): finished 1:01.41, 8 crashes, 60 stunt pts
2. Marco (human): finished 1:12.64, 8 crashes
3. Chris_GD: best 67%, 3 crashes
4. JayRazr: best 63%, 1 crash, 60 stunt pts
5. liam_w810: best 49%, 1 crash
6. DanTheMan: best 28%, 3 crashes
Events: noobmaster finished in 1:01.41 (personal best)
Speakers:
- DanTheMan: react to noobmaster's finish
- liam_w810: maybe chime in
- noobmaster (human): may answer
Write 1–4 lines.

### B17-008 · lobby: ru · mat: off
Map: Hillclimb (Medium 4), 325cc. 2:20 left.
Standings:
1. Katyusha_moto: finished 0:24.48, 5 crashes
2. Sanya (human): finished 0:25.40, 5 crashes, 320 stunt pts
3. ghost_rider (human): finished 0:28.10, 3 crashes
4. Serega_N73: finished 0:28.36, 3 crashes
5. Kolyan_K750: best 86%, 1 crash, 120 stunt pts
Events: Sanya restarted · Katyusha_moto: wheelie 5.3s + wheelie 5.7s · Sanya: wheelie 6.1s, 70 pts
Speakers:
- Serega_N73: react to Sanya's stunt
- Katyusha_moto: maybe chime in
Write 1–3 lines.

### B17-009 · lobby: ru · mat: off
Map: Split Crevice (Medium 2), 175cc. 1:15 left.
Standings:
1. KirYxa: finished 0:31.44
2. AndreY_C65: finished 0:34.29, 3 crashes, 250 stunt pts
3. Vasyan (human): finished 0:35.35, 120 stunt pts
4. NikitoS: best 36%, 1 crash, 60 stunt pts
Events: Vasyan restarted · NikitoS restarted · KirYxa finished in 0:31.44 (personal best)
Speakers:
- KirYxa: react to your own finish
Write 1–2 lines.

### B17-010 · lobby: ru · mat: off
Map: Hillclimb (Medium 4), 175cc. 1:15 left.
Standings:
1. Vitalik: finished 0:45.39, 6 crashes, 120 stunt pts
2. ded_moroz (human): finished 0:47.97, 1 crash
3. AndreY_C65: finished 0:48.49
4. Roma_GD: best 67%, 3 crashes, 250 stunt pts
Events: Vitalik: stoppy 4.0s + wheelie 1.8s · Vitalik crashed at 27% (6th crash this map)
Speakers:
- AndreY_C65: react to Vitalik's crash
Write 1–2 lines.

### B17-011 · lobby: ru · mat: off
Map: Crackle (Easy 4), 175cc. Results screen.
Standings:
1. Temych: finished 0:21.25, 60 stunt pts
2. Kolyan_K750: finished 0:21.54, 2 crashes, 250 stunt pts
3. Шумахер (human): finished 0:26.00
4. player228 (human): best 94%, 3 crashes
5. Zhenek: best 84%, 8 crashes
6. Roma_GD: best 59%, 1 crash, 120 stunt pts
Events: player228 restarted
Speakers:
- Zhenek: lull: bring up mods, track packs, skins, editors or phones
Write 1–3 lines.

### B17-012 · lobby: ru · mat: off
Map: Ledge Hook (Medium 4), 100cc. 1:40 left.
Standings:
1. nastya_e398: finished 0:50.57, 5 crashes
2. Vitalik: best 42%, 5 crashes
3. andrew (human): best 35%
Events: Vitalik restarted
Speakers:
- andrew (human): write first: asks where to get more tracks or mods
- nastya_e398: reply to andrew
- Vitalik: maybe chime in
Write 2–5 lines.

### B17-013 · lobby: ru · mat: off
Map: Dantes Peak (Pro 3), 220cc. 4:00 left.
Standings:
1. Lexa_W810: no run yet
2. nastya_e398: no run yet
Events: new map: Dantes Peak (Pro 3, 220cc)
Speakers:
- Lexa_W810: react to the new map
- nastya_e398: react to the new map
Write 1–3 lines.

### B17-014 · lobby: en · mat: on
Map: Hillclimb (Medium 4), 175cc. 2:50 left.
Standings:
1. kev_modz: finished 0:36.87
2. sammy_flip: finished 0:39.99, 2 crashes
3. bruh (human): best 80%, 3 crashes
4. Finn (human): best 74%, 8 crashes
5. Tommo: best 73%, 1 crash, 250 stunt pts
Events: bruh: wheelie 3.3s · kev_modz finished in 0:36.87 (personal best)
Speakers:
- sammy_flip: react to kev_modz's finish
Write 1–2 lines.

### B17-015 · lobby: ru · mat: off
Map: Blocks (Medium 6), 220cc. Results screen.
Standings:
1. Ruslan (human): finished 0:28.07, 2 crashes
2. player228 (human): finished 0:30.20, 120 stunt pts
3. MaksimKa: best 58%
4. Katyusha_moto: best 6%, 1 crash
Events: MaksimKa crashed at 13% · MaksimKa: full flip + wheelie 6.1s + stoppy 1.9s
Speakers:
- Katyusha_moto: lull: bring up mods, track packs, skins, editors or phones
Write 1–3 lines.

### B17-016 · lobby: en · mat: off
Map: Trenches (Medium 10), 175cc. 4:50 left.
Standings:
1. benny: best 94%, 1 crash, 250 stunt pts
2. kid_flash (human): best 88%, 5 crashes
3. xXTylerXx: best 60%, 5 crashes, 60 stunt pts
4. liam_w810: best 37%, 1 crash, 60 stunt pts
5. JayRazr: best 24%
6. bruh (human): best 6%, 1 crash
Events: kid_flash: full flip · xXTylerXx: wheelie 1.5s + triple flip + full flip
Speakers:
- kid_flash (human): write first: brags about his own time
- benny: reply to kid_flash
- JayRazr: maybe chime in
Write 2–5 lines.

### B17-017 · lobby: ru · mat: off
Map: Spikeholes (Medium 2), 175cc. 4:00 left.
Standings:
1. КоТэ (human): finished 0:17.08
2. NikitoS: no run yet
3. Zhenek: no run yet, 250 stunt pts
4. artem_razr: no run yet, 60 stunt pts
Events: Zhenek restarted · КоТэ restarted · КоТэ finished in 0:17.08 and took the lead from artem_razr
Speakers:
- NikitoS: react to КоТэ's finish
- artem_razr: you just lost the lead; respond
- КоТэ (human): may answer
Write 1–4 lines.

### B17-018 · lobby: ru · mat: off
Map: Cliffhanger (Pro 5), 220cc. Results screen.
Standings:
1. Dark_Knight (human): finished 0:22.60, 8 crashes, 120 stunt pts
2. Vitalik: finished 0:26.12, 5 crashes, 120 stunt pts
3. MaksimKa: finished 0:28.75, 60 stunt pts
4. Kolyan_K750: best 95%, 1 crash, 250 stunt pts
5. Kostya (human): best 7%, 3 crashes
Speakers:
- MaksimKa: lull: bring up mods, track packs, skins, editors or phones
Write 1–3 lines.

### B17-019 · lobby: ru · mat: on
Map: Slope (Easy 3), 325cc. 2:50 left.
Standings:
1. Igor2010 (human): finished 0:07.32, 2 crashes, 250 stunt pts
2. KirYxa: finished 0:07.40, 250 stunt pts
3. DimON: finished 0:07.84, 8 crashes
4. Katyusha_moto: finished 0:07.94, 60 stunt pts
5. Sanya (human): finished 0:08.18
6. NikitoS: finished 0:08.93, 1 crash, 120 stunt pts
7. Olezhka99: best 52%, 1 crash, 160 stunt pts
Events: Olezhka99 crashed at 19% · KirYxa restarted · Olezhka99: full flip + full flip + wheelie 5.9s, 160 pts
Speakers:
- Olezhka99: react to your own stunt
- KirYxa: maybe chime in
Write 1–3 lines.

### B17-020 · lobby: ru · mat: off
Map: Dantes Peak (Pro 3), 175cc. Results screen.
Standings:
1. NikitoS: best 87%, 2 crashes
2. ProstoDima (human): best 48%, 2 crashes
3. Belka (human): best 26%, 1 crash, 60 stunt pts
4. SaNeK_2007: best 19%, 1 crash, 60 stunt pts
Speakers:
- SaNeK_2007: lull: bring up mods, track packs, skins, editors or phones
Write 1–3 lines.

### B17-021 · lobby: ru · mat: on
Map: Modesty (Medium 5), 100cc. 1:15 left.
Standings:
1. Gosha_PRO: finished 0:42.01, 250 stunt pts
2. nastya_e398: best 94%, 2 crashes
3. Kostya (human): best 85%, 2 crashes, 60 stunt pts
4. NikitoS: best 67%, 2 crashes, 250 stunt pts
Speakers:
- Kostya (human): write first: praises someone's ride
- nastya_e398: reply to Kostya
Write 2–4 lines.

### B17-022 · lobby: en · mat: on
Map: Bumps (Medium 7), 100cc. 4:00 left.
Standings:
1. JayRazr: no run yet
2. MaxPower (human): no run yet
3. jake (human): no run yet
4. liam_w810: no run yet
5. mike_n73: no run yet
6. nate_crash: no run yet
7. sk8r (human): no run yet
Events: new map: Bumps (Medium 7, 100cc)
Speakers:
- JayRazr: react to the new map
- liam_w810: react to the new map
Write 1–3 lines.

### B17-023 · lobby: ru · mat: off
Map: Slope (Easy 3), 100cc. 4:00 left.
Standings:
1. Pashok: finished 0:14.07
2. Serega_N73: finished 0:16.07, 250 stunt pts
3. Vasyan (human): finished 0:17.00, 8 crashes
4. AndreY_C65: best 39%
5. DimON: best 37%, 1 crash
Events: Pashok crashed at 33% · Pashok: stoppy 2.2s · Pashok finished in 0:14.07 (personal best)
Speakers:
- Pashok: react to your own finish
- DimON: maybe chime in
Write 1–3 lines.

### B17-024 · lobby: ru · mat: off
Map: Needle Crest (Pro 3), 325cc. 0:20 left.
Standings:
1. SaNeK_2007: finished 0:58.60, 2 crashes, 250 stunt pts
2. Serega_N73: finished 0:59.17, 1 crash, 120 stunt pts
3. nastya_e398: finished 1:00.86
4. Mishanya: best 86%, 8 crashes, 120 stunt pts
5. Igor2010 (human): best 70%, 120 stunt pts
6. Vasyan (human): best 58%, 4 crashes, 250 stunt pts
7. NikitoS: best 40%, 250 stunt pts
8. xXx_Killer (human): best 18%, 1 crash, 60 stunt pts
Events: xXx_Killer crashed at 49% · Vasyan crashed at 58% (4th crash this map)
Speakers:
- Mishanya: react to Vasyan's crash
Write 1–2 lines.

### B17-025 · lobby: ru · mat: off
Map: Notch Intro (Easy 3), 175cc. 5:00 left.
Standings:
1. Lexa_W810: no run yet
2. MaksimKa: no run yet
3. ded_moroz (human): no run yet
4. ghost_rider (human): no run yet
Events: new map: Notch Intro (Easy 3, 175cc)
Speakers:
- MaksimKa: react to the new map
- Lexa_W810: react to the new map
Write 1–3 lines.

### B17-026 · lobby: en · mat: off
Map: Knolls (Easy 5), 100cc. 4:00 left.
Standings:
1. JayRazr: no run yet
2. Leo (human): no run yet
3. bean (human): no run yet
4. jake (human): no run yet
5. liam_w810: no run yet
6. nate_crash: no run yet
Events: new map: Knolls (Easy 5, 100cc)
Speakers:
- nate_crash: react to the new map
- liam_w810: react to the new map
Write 1–3 lines.

### B17-027 · lobby: ru · mat: off
Map: Liberty (Pro 6), 175cc. 1:40 left.
Standings:
1. Kolyan_K750: best 93%, 8 crashes, 120 stunt pts
2. Dark_Knight (human): best 83%, 1 crash
3. DimON: best 24%, 1 crash
4. Serega_N73: best 18%, 3 crashes, 250 stunt pts
Events: Dark_Knight restarted
Speakers:
- Serega_N73: lull: bring up mods, track packs, skins, editors or phones
Write 1–3 lines.

### B17-028 · lobby: en · mat: on
Map: Spikehops (Medium 8), 220cc. 1:15 left.
Standings:
1. kev_modz: finished 0:14.37, 1 crash, 120 stunt pts
2. xXTylerXx: finished 0:15.31, 5 crashes
3. Tommo: finished 0:16.63, 2 crashes, 60 stunt pts
4. nate_crash: finished 0:17.59, 60 stunt pts
5. DanTheMan: finished 0:18.47, 3 crashes
6. MaxPower (human): best 11%, 120 stunt pts
Events: nate_crash: stoppy 3.0s · Ryan left
Speakers:
- DanTheMan: react to Ryan leaving
Write 1–2 lines.

### B17-029 · lobby: ru · mat: off
Map: Liberty (Pro 6), 175cc. 2:20 left.
Standings:
1. Lexa_W810: finished 0:21.07, 1 crash
2. Katyusha_moto: best 59%, 120 stunt pts
3. Vitalik: best 18%
Events: Lexa_W810 finished in 0:21.07 (personal best)
Speakers:
- Katyusha_moto: react to Lexa_W810's finish
Write 1–2 lines.

### B17-030 · lobby: ru · mat: off
Map: Bumps (Medium 7), 220cc. 3:20 left.
Standings:
1. Vitalik: finished 0:29.81, 2 crashes
2. Roma_GD: best 81%, 8 crashes
3. player228 (human): best 37%, 2 crashes
Events: player228 crashed at 81% · Vitalik restarted
Speakers:
- player228 (human): write first: praises someone's ride
- Roma_GD: reply to player228
Write 2–4 lines.

### B17-031 · lobby: ru · mat: off
Map: Indoor (Medium 1), 175cc. 0:15 left.
Standings:
1. vovan_siemens: finished 0:27.67
2. NikitoS: best 54%, 2 crashes, 60 stunt pts
3. Temych: best 15%, 3 crashes, 120 stunt pts
Events: Temych: full flip · vovan_siemens: air 1.3s + full flip · 15 seconds left
Speakers:
- vovan_siemens: react to time running out
Write 1–2 lines.

### B17-032 · lobby: en · mat: on
Map: Modesty (Medium 5), 220cc. 4:50 left.
Standings:
1. mike_n73: finished 0:43.98, 8 crashes, 60 stunt pts
2. DanTheMan: finished 0:52.94, 1 crash
3. JayRazr: best 83%, 3 crashes
4. Tommo: best 37%, 5 crashes
Speakers:
- mike_n73: nothing is happening; say something idle (in character)
- DanTheMan: maybe answer
Write 1–3 lines.

### B17-033 · lobby: ru · mat: on
Map: Shorty (Easy 2), 220cc. 0:20 left.
Standings:
1. Kolyan_K750: finished 0:17.78, 30 stunt pts
2. Gosha_PRO: finished 0:18.09, 250 stunt pts
3. Katyusha_moto: finished 0:21.29
4. NikitoS: finished 0:21.73, 250 stunt pts
5. ghost_rider (human): best 29%, 8 crashes
Events: Kolyan_K750: wheelie 2.0s, 30 pts
Speakers:
- Kolyan_K750: react to your own stunt
Write 1–2 lines.

### B17-034 · lobby: en · mat: on
Map: Training day (Pro 9), 100cc. 2:50 left.
Standings:
1. jess (human): finished 0:44.59, 250 stunt pts
2. speedy (human): best 52%, 5 crashes
3. liam_w810: best 50%, 250 stunt pts
4. Tommo: best 28%, 8 crashes
5. xXTylerXx: best 21%, 2 crashes, 30 stunt pts
6. kev_modz: best 13%, 3 crashes
7. jake (human): best 6%, 1 crash, 60 stunt pts
Events: jake: stoppy 4.5s + full flip · xXTylerXx: air 2.3s, 30 pts
Speakers:
- kev_modz: react to xXTylerXx's stunt
- xXTylerXx: maybe chime in
Write 1–3 lines.

### B17-035 · lobby: ru · mat: off
Map: Pillar (Medium 9), 175cc. 3:20 left.
Standings:
1. KirYxa: no run yet, 250 stunt pts
2. Mishanya: no run yet
3. Ruslan (human): no run yet
4. Zhenek: no run yet
5. xXx_Killer (human): no run yet
Events: Mishanya restarted
Speakers:
- xXx_Killer (human): write first: praises someone's ride
- KirYxa: reply to xXx_Killer
- Zhenek: maybe chime in
Write 2–5 lines.

### B17-036 · lobby: en · mat: off
Map: Modesty (Medium 5), 325cc. 2:20 left.
Standings:
1. xXTylerXx: finished 0:24.19, 5 crashes
2. mike_n73: finished 0:27.96, 5 crashes
3. Emz: finished 0:31.78, 250 stunt pts
4. bean (human): best 81%
5. JayRazr: best 47%, 1 crash, 250 stunt pts
6. jake (human): best 41%, 2 crashes
7. jess (human): best 35%, 60 stunt pts
Events: jess: air 2.6s · xXTylerXx finished in 0:29.48
Speakers:
- JayRazr: react to xXTylerXx's finish
- Emz: maybe chime in
Write 1–3 lines.

### B17-037 · lobby: ru · mat: on
Map: Dantes Peak (Pro 3), 100cc. 0:20 left.
Standings:
1. MaksimKa: finished 0:51.57, 8 crashes
2. Kolyan_K750: best 94%, 1 crash
3. Katyusha_moto: best 86%, 8 crashes
4. IlyuhA: best 85%, 1 crash, 250 stunt pts
5. ghost_rider (human): best 50%, 2 crashes, 120 stunt pts
Events: Kolyan_K750 crashed at 5% · IlyuhA restarted · Kolyan_K750 crashed at 94% (1st crash this map)
Speakers:
- IlyuhA: react to Kolyan_K750's crash
Write 1–2 lines.

### B17-038 · lobby: ru · mat: off
Map: 200% Finale (Pro 10), 100cc. 4:50 left.
Standings:
1. player228 (human): finished 0:45.21, 3 crashes
2. xXx_Killer (human): finished 0:49.50, 250 stunt pts
3. КоТэ (human): finished 0:51.03
4. DimON: best 83%, 8 crashes
5. Den4ik: best 67%, 1 crash
6. Olezhka99: best 16%, 5 crashes, 60 stunt pts
Events: Olezhka99 restarted · xXx_Killer finished in 0:49.94
Speakers:
- Den4ik: react to xXx_Killer's finish
- DimON: maybe chime in
Write 1–3 lines.

### B17-039 · lobby: en · mat: on
Map: Crackle (Easy 4), 325cc. 2:50 left.
Standings:
1. Emz: finished 0:08.32, 1 crash
2. liam_w810: finished 0:09.42, 1 crash
3. kev_modz: best 84%, 60 stunt pts
4. sammy_flip: best 56%, 2 crashes
5. Tommo: best 44%, 5 crashes
6. MaxPower (human): best 7%, 8 crashes
Events: Emz finished in 0:08.32 (personal best)
Speakers:
- Emz: react to your own finish
Write 1–2 lines.

### B17-040 · lobby: ru · mat: off
Map: Savvy (Easy 10), 100cc. 2:50 left.
Standings:
1. KirYxa: finished 0:20.77, 3 crashes, 120 stunt pts
2. Lexa_W810: finished 0:21.99, 5 crashes, 60 stunt pts
3. lolkek (human): finished 0:23.62
4. Olezhka99: best 46%, 5 crashes, 60 stunt pts
5. Sanya (human): best 36%, 1 crash, 120 stunt pts
6. MaksimKa: best 15%, 5 crashes, 120 stunt pts
Events: Lexa_W810 crashed at 15% · Lexa_W810 restarted
Speakers:
- Sanya (human): write first: asks where to get more tracks or mods
- Lexa_W810: reply to Sanya
- KirYxa: maybe chime in
Write 2–5 lines.

### B17-041 · lobby: en · mat: off
Map: Trenches (Medium 10), 100cc. 4:00 left.
Standings:
1. zoe (human): best 86%, 3 crashes, 120 stunt pts
2. Chris_GD: best 59%, 1 crash
3. JayRazr: best 45%, 2 crashes
Speakers:
- zoe (human): write first: asks how to get past a tricky spot on this map
- Chris_GD: reply to zoe
- JayRazr: maybe chime in
Write 2–5 lines.

### B17-042 · lobby: ru · mat: off
Map: 100% (Pro 8), 175cc. 4:00 left.
Standings:
1. MaksimKa: finished 0:30.65, 2 crashes
2. Vitalik: best 49%, 2 crashes, 120 stunt pts
3. vovan_siemens: best 41%, 1 crash
4. Zhenek: best 35%, 5 crashes, 250 stunt pts
5. Roma_GD: best 32%, 3 crashes, 250 stunt pts
6. Шумахер (human): best 27%, 1 crash
Events: vovan_siemens crashed at 87% · Шумахер: wheelie 2.3s · MaksimKa finished in 0:30.65 (personal best)
Speakers:
- Zhenek: react to MaksimKa's finish
- Vitalik: maybe chime in
Write 1–3 lines.

### B17-043 · lobby: en · mat: off
Map: Saddle Gap (Medium 9), 100cc. 0:40 left.
Standings:
1. Tommo: finished 0:48.79, 3 crashes, 120 stunt pts
2. Marco (human): finished 0:50.21
3. DanTheMan: best 84%, 2 crashes, 250 stunt pts
4. player1 (human): best 13%, 250 stunt pts
5. Finn (human): no run yet
Events: Tommo restarted · Marco crashed at 8% · Finn joined
Speakers:
- Tommo: react to Finn joining
Write 1–2 lines.

### B17-044 · lobby: ru · mat: off
Map: Modesty (Medium 5), 100cc. 0:40 left.
Standings:
1. artem_razr: finished 0:51.30, 3 crashes
2. MaksimKa: finished 0:58.55
3. Kolyan_K750: best 36%, 1 crash, 250 stunt pts
4. IlyuhA: best 15%, 3 crashes
Events: artem_razr restarted · Kolyan_K750: stoppy 2.0s · artem_razr finished in 0:51.30 (personal best)
Speakers:
- artem_razr: react to your own finish
- Kolyan_K750: maybe chime in
Write 1–3 lines.

### B17-045 · lobby: en · mat: on
Map: Cliff (Easy 7), 325cc. 1:40 left.
Standings:
1. Tommo: finished 0:16.83, 5 crashes
2. ollie (human): finished 0:17.01, 3 crashes, 60 stunt pts
3. Chris_GD: finished 0:18.94, 1 crash
4. benny: finished 0:20.57, 3 crashes, 250 stunt pts
Events: Tommo: double flip · ollie crashed at 33% · Chris_GD crashed at 5% (1st crash this map)
Speakers:
- benny: react to Chris_GD's crash
Write 1–2 lines.

### B17-046 · lobby: en · mat: on
Map: Savvy (Easy 10), 220cc. 1:15 left.
Standings:
1. JayRazr: finished 0:24.73, 5 crashes
2. bean (human): finished 0:25.05, 3 crashes, 60 stunt pts
3. liam_w810: best 89%, 1 crash
4. mike_n73: best 51%, 1 crash
5. Emz: best 44%, 1 crash
Events: bean crashed at 30% · bean finished in 0:25.05 (personal best)
Speakers:
- Emz: react to bean's finish
- JayRazr: maybe chime in
Write 1–3 lines.

### B17-047 · lobby: ru · mat: off
Map: Original (Easy 9), 325cc. 0:40 left.
Standings:
1. Lexa_W810: best 97%, 1 crash, 60 stunt pts
2. ghost_rider (human): best 93%, 2 crashes
3. nastya_e398: best 90%
4. Kolyan_K750: best 87%, 1 crash
5. Serega_N73: best 61%, 60 stunt pts
6. xXx_Killer (human): best 14%, 8 crashes
Events: Kolyan_K750 crashed at 87% (1st crash this map)
Speakers:
- nastya_e398: react to Kolyan_K750's crash
Write 1–2 lines.

### B17-048 · lobby: ru · mat: off
Map: Training day (Pro 9), 100cc. 4:00 left.
Standings:
1. lolkek (human): best 96%, 2 crashes
2. Den4ik: best 88%, 1 crash, 250 stunt pts
3. Serega_N73: best 88%, 2 crashes, 120 stunt pts
4. MaksimKa: best 53%, 8 crashes, 60 stunt pts
5. IlyuhA: best 37%, 2 crashes
Events: lolkek crashed at 84% (2nd crash this map)
Speakers:
- Serega_N73: react to lolkek's crash
- Den4ik: maybe chime in
Write 1–3 lines.

### B17-049 · lobby: en · mat: off
Map: Needle Crest (Pro 3), 325cc. 1:40 left.
Standings:
1. Tommo: finished 0:25.74, 3 crashes, 110 stunt pts
2. Emz: finished 0:27.38, 8 crashes
3. bruh (human): best 63%, 3 crashes
4. speedy (human): best 61%
5. Chris_GD: best 49%, 3 crashes
6. xXTylerXx: best 47%, 1 crash
Events: Emz: wheelie 1.0s + air 3.0s · speedy restarted · Tommo: full flip, 50 pts
Speakers:
- Chris_GD: react to Tommo's stunt
- Emz: maybe chime in
Write 1–3 lines.

### B17-050 · lobby: ru · mat: off
Map: Slope (Easy 3), 100cc. 2:50 left.
Standings:
1. vovan_siemens: finished 0:16.46, 2 crashes
2. Den4ik: finished 0:16.59, 1 crash
3. Igor2010 (human): finished 0:16.70, 1 crash, 250 stunt pts
4. КоТэ (human): finished 0:18.72, 5 crashes
5. Katyusha_moto: best 30%, 60 stunt pts
6. Zhenek: best 30%, 1 crash, 120 stunt pts
Events: Den4ik finished in 0:16.59 (personal best)
Speakers:
- Den4ik: react to your own finish
Write 1–2 lines.

### B17-051 · lobby: ru · mat: off
Map: Skyline 100 (Pro 2), 100cc. 4:50 left.
Standings:
1. Lexa_W810: best 64%, 1 crash, 60 stunt pts
2. MaksimKa: best 50%
3. ded_moroz (human): best 50%, 3 crashes
4. Katyusha_moto: best 24%, 250 stunt pts
5. Vitalik: best 7%, 120 stunt pts
Events: Vitalik crashed at 40%
Speakers:
- ded_moroz (human): write first: writes in the other language (English in a Russian lobby or Russian in an English one)
- Lexa_W810: reply to ded_moroz
Write 2–4 lines.

### B17-052 · lobby: ru · mat: off
Map: Floorboards (Pro 1), 175cc. 1:15 left.
Standings:
1. Mishanya: finished 1:00.65, 60 stunt pts
2. StaS_X: best 65%, 3 crashes, 60 stunt pts
3. Katyusha_moto: best 23%
4. Vitalik: best 15%, 8 crashes, 60 stunt pts
Events: Katyusha_moto restarted · Mishanya crashed at 17%
Speakers:
- Mishanya: nothing is happening; say something idle (in character)
- Katyusha_moto: maybe answer
Write 1–3 lines.

### B17-053 · lobby: ru · mat: off
Map: Gravity Well (Pro 6), 220cc. 0:20 left.
Standings:
1. nastya_e398: finished 0:50.93, 8 crashes
2. Шумахер (human): finished 1:04.64, 2 crashes
3. SaNeK_2007: best 71%, 8 crashes, 110 stunt pts
4. MaksimKa: best 53%, 1 crash, 120 stunt pts
5. Serega_N73: best 25%, 1 crash, 250 stunt pts
6. vovan_siemens: best 6%, 2 crashes, 250 stunt pts
Events: SaNeK_2007: air 4.9s, 50 pts
Speakers:
- vovan_siemens: react to SaNeK_2007's stunt
Write 1–2 lines.

### B17-054 · lobby: ru · mat: off
Map: Pillar (Medium 9), 325cc. 0:40 left.
Standings:
1. ProstoDima (human): finished 0:24.69, 3 crashes, 60 stunt pts
2. vovan_siemens: finished 0:25.91, 50 stunt pts
3. Zhenek: best 73%, 1 crash, 120 stunt pts
4. Gosha_PRO: best 48%, 1 crash
5. Olezhka99: best 45%, 3 crashes
6. artem_razr: best 27%, 5 crashes
Events: vovan_siemens restarted · vovan_siemens: full flip, 50 pts
Speakers:
- Zhenek: react to vovan_siemens's stunt
- Gosha_PRO: maybe chime in
Write 1–3 lines.

### B17-055 · lobby: ru · mat: on
Map: Deep (Easy 6), 325cc. 1:40 left.
Standings:
1. Olezhka99: finished 0:24.62, 2 crashes
2. ProstoDima (human): finished 0:29.15, 3 crashes
3. Mishanya: best 75%, 1 crash
4. КоТэ (human): best 52%, 3 crashes, 60 stunt pts
5. MaksimKa: best 6%, 1 crash, 250 stunt pts
Events: ProstoDima restarted
Speakers:
- ProstoDima (human): write first: says hi to everyone
- MaksimKa: reply to ProstoDima
- Mishanya: maybe chime in
Write 2–5 lines.

### B17-056 · lobby: en · mat: on
Map: Modesty (Medium 5), 175cc. 3:20 left.
Standings:
1. Tommo: finished 0:26.34, 1 crash
2. kev_modz: finished 0:26.74, 8 crashes, 120 stunt pts
3. sammy_flip: finished 0:30.49
4. player1 (human): best 97%, 1 crash, 60 stunt pts
5. Emz: best 54%, 2 crashes
6. jake (human): best 49%, 8 crashes, 60 stunt pts
7. noobmaster (human): best 13%, 250 stunt pts
Events: Emz restarted
Speakers:
- sammy_flip: start teasing or challenging Tommo about the standings
- Tommo: answer back
Write 2–4 lines.

### B17-057 · lobby: en · mat: off
Map: Intro (Easy 1), 175cc. 1:40 left.
Standings:
1. mike_n73: finished 0:31.18, 1 crash
2. liam_w810: best 96%, 8 crashes
3. xXTylerXx: best 94%, 1 crash, 120 stunt pts
4. benny: best 44%, 250 stunt pts
5. nate_crash: best 42%, 3 crashes
6. ghost (human): best 27%
7. sk8r (human): best 5%, 2 crashes
Events: liam_w810 restarted · mike_n73 crashed at 36% (1st crash this map)
Speakers:
- mike_n73: react to your own crash
Write 1–2 lines.

### B17-058 · lobby: ru · mat: off
Map: Slope (Easy 3), 100cc. 0:40 left.
Standings:
1. NikitoS: best 81%, 5 crashes, 250 stunt pts
2. Kolyan_K750: best 75%, 3 crashes, 250 stunt pts
3. DimON: best 67%, 110 stunt pts
4. IlyuhA: best 55%, 8 crashes, 120 stunt pts
5. Sanya (human): best 47%, 120 stunt pts
Events: NikitoS: full flip · DimON: double flip + stoppy 3.6s, 110 pts
Speakers:
- DimON: react to your own stunt
- NikitoS: maybe chime in
Write 1–3 lines.

### B17-059 · lobby: en · mat: off
Map: Spikehops (Medium 8), 220cc. Results screen.
Standings:
1. liam_w810: finished 0:28.42, 8 crashes, 60 stunt pts
2. kev_modz: finished 0:31.17, 1 crash
3. Kayla (human): finished 0:34.41, 1 crash
4. zoe (human): best 68%, 2 crashes, 60 stunt pts
5. nate_crash: best 53%
6. xXTylerXx: best 45%, 8 crashes
7. sammy_flip: best 38%, 8 crashes
Speakers:
- xXTylerXx: lull: bring up mods, track packs, skins, editors or phones
- nate_crash: answer
Write 1–3 lines.

### B17-060 · lobby: ru · mat: off
Map: Downhill (Medium 3), 325cc. 4:00 left.
Standings:
1. MaksimKa: best 89%
2. Zhenek: best 24%, 5 crashes, 250 stunt pts
Speakers:
- MaksimKa: lull: bring up mods, track packs, skins, editors or phones
Write 1–3 lines.

## Output format

Reply with **one fenced code block** of JSON lines, one message per line, in situation order:

```jsonl
{"s": "B17-001", "who": "Kolyan_K750", "text": "ахахаха опять на 61%)))"}
{"s": "B17-001", "who": "DimON", "text": "шея как у жирафа уже"}
{"s": "B17-002", "who": "Vasyan", "text": "как прыгать на этой яме??"}
{"s": "B17-002", "who": "Lexa_W810", "text": "газ держи и назад наклон", "mat": false}
```

- `s` is the situation id, `who` the speaker exactly as listed, `text` the message.
- Add `"mat": true` on any line with profanity (only possible in `mat: on` situations).
- Cover **every** situation, 1–4 lines each (the hint says how many). No commentary outside the
  code block.
- If you run out of space, stop after a complete situation; I will reply "continue" and you
  carry on from the next situation id, in the same format.
