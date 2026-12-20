# Chat lines for race-lobby kids: batch 1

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

- блин для чего конструкторы существуют
- а ты как хотел?)
- Игра неплохая вобщем норм
- ну как мой мод
- Народ помогите хочу создать свою Gravity Defied а незнаю как
- САМАЯ ЛУЧШАЯ! lovegd :D
- Вот мой левел файл. всё проходимо! сам проверял! ТЫК НА ССЫЛОЧКУ=)))
- тоесть трэк удалил я свой делаю или я чё то не допонимаю
- нереально колбасит!!!
- зафлудили паблик блин mad
- ошибка такая же), я думаю надо чё то скачать
- скушно
- Ден ты в сайте
- :D его я делал :D
- в сложном?
- А вы знаете, что байкера можно "отправить в рай"?
- надо же=) хоть кто то понимает=)
- легче сказать на каких телах она идет))
- ну так выложи, в чём проблема
- бесит эта игра ужс как! арррр! застрять на восьмой трассе при том что их три сотни это ...
- ну кому не охото проходить уровни просто сделает то что сказано!
- Управление не сильно удобное, а так всё норм ::
- Буду ждать обновлений.
- значит выкинь свой телефон!)))
- А че ты не сделаешь?
- Хрустомялка :D
- Я его и имел в виду
- СУУУПЕР КРУТООО !!!!!!!!!!!!!!!!!!!!!!!!!!!!!
- Думаю стоит протестировать
- Продолжаем разговор....
- Мне он просто очень нравится™
- картинка классная
- суперррр!
- а кто выложит
- не надо звук:(! с ним мот начинает быстро ехать ЭТО очень не нравится (по крайней мере мне)
- ништяк :)
- Дайте самый сложный мод GD
- Баг: на паузе таймер не приостанавливается
- Игра напоминает roadrush jailbraik, только весом это поменьше и драться нельзя.
- ЖМИ СЮДА!
- Привет всем
- чё делать с файлами в архиве!!!!
- А тем временем на секретном полигоне.
- гравити дефайд уже не тот))) с каким же удовольствием проходил его лежа в больнице))
- спасива помогли жестко lovegd
- ненадолго
- нуу ебоший ебашкин))
- Норм гама!
- The second gap is plain easy, just hit it as fast as you can.
- I dont c the point with it but ok...
- I didnt bother putting the medium scores on because they are crap at the moment
- xedfr yf vjnsrt
- can you send it to me
- Gravity defied forever! :moto:
- How does one change the active keyboard comtrols?
- :D :D :D :D :D :D :D :D lovegd lovegd lovegd lovegd
- I LOVE GRAVITY DEFIED %)
- Write out d names of d tracks so I can check how true ur records are..
- %) lovegd %) %) %)
- Runs flawlessly, great ui, touchable menu elements and MODS TO DOWNLOAD!
- I completed the pro level and surprise! I don't tell it but there is more than they announced in the official website.
- Holy crap this is amazing!

## Situations

### B01-001 · lobby: ru · mat: off
Map: Spikehops (Medium 8), 175cc. 2:50 left.
Standings:
1. ded_moroz (human): finished 0:27.03, 1 crash, 110 stunt pts
2. Den4ik: best 84%, 1 crash
3. xXx_Killer (human): best 39%, 8 crashes
4. MaksimKa: best 23%, 250 stunt pts
Events: Den4ik crashed at 44% · ded_moroz: stoppy 4.4s + air 5.0s, 110 pts
Speakers:
- Den4ik: react to ded_moroz's stunt
Write 1–2 lines.

### B01-002 · lobby: ru · mat: off
Map: Drop Canyon (Medium 5), 220cc. 0:20 left.
Standings:
1. StaS_X: finished 0:26.83, 2 crashes
2. Den4ik: best 79%, 1 crash
3. ghost_rider (human): best 34%, 1 crash, 120 stunt pts
4. nastya_e398: best 31%, 3 crashes, 60 stunt pts
5. Serega_N73: best 15%, 3 crashes
6. Sanya (human): best 13%, 5 crashes
7. andrew (human): best 12%, 2 crashes
Events: StaS_X finished in 0:26.83 (personal best)
Speakers:
- nastya_e398: react to StaS_X's finish
Write 1–2 lines.

### B01-003 · lobby: en · mat: off
Map: Spikehops (Medium 8), 220cc. 4:50 left.
Standings:
1. Chris_GD: finished 0:16.86, 3 crashes, 60 stunt pts
2. kev_modz: best 93%
3. ollie (human): best 87%, 1 crash
4. sammy_flip: best 70%, 2 crashes
5. benny: best 49%, 1 crash, 120 stunt pts
6. dirtbike99 (human): best 9%, 3 crashes
Events: Chris_GD finished in 0:18.84
Speakers:
- kev_modz: react to Chris_GD's finish
Write 1–2 lines.

### B01-004 · lobby: ru · mat: on
Map: Savvy (Easy 10), 175cc. 1:40 left.
Standings:
1. Mops (human): finished 0:09.34, 3 crashes
2. Lena (human): finished 0:12.21, 1 crash
3. IlyuhA: finished 0:12.71, 5 crashes, 250 stunt pts
4. Gosha_PRO: best 72%, 8 crashes
5. MaksimKa: best 41%
Events: Mops finished in 0:09.34 (personal best)
Speakers:
- Gosha_PRO: react to Mops's finish
Write 1–2 lines.

### B01-005 · lobby: en · mat: off
Map: Abrupt (Pro 4), 175cc. 4:00 left.
Standings:
1. Emz: no run yet
2. JayRazr: no run yet
3. jess (human): no run yet
4. kev_modz: no run yet
5. mike_n73: no run yet
6. sk8r (human): no run yet
Events: new map: Abrupt (Pro 4, 175cc)
Speakers:
- Emz: react to the new map
- mike_n73: react to the new map
Write 1–3 lines.

### B01-006 · lobby: ru · mat: on
Map: Drop Canyon (Medium 5), 220cc. 2:20 left.
Standings:
1. Mops (human): finished 0:19.86, 1 crash
2. Gosha_PRO: finished 0:21.93, 8 crashes
3. artem_razr: finished 0:22.11, 2 crashes
4. Zhenek: best 57%, 2 crashes
Events: Mops restarted · Mops crashed at 63% · Mops finished in 0:19.86 and took the lead from Gosha_PRO
Speakers:
- Zhenek: react to Mops's finish
- Gosha_PRO: you just lost the lead; respond
- Mops (human): may answer
Write 1–4 lines.

### B01-007 · lobby: ru · mat: off
Map: Downhill (Medium 3), 220cc. 0:30 left.
Standings:
1. Mishanya: finished 0:28.55, 120 stunt pts
2. ghost_rider (human): best 88%, 3 crashes, 120 stunt pts
3. Temych: best 37%, 3 crashes, 60 stunt pts
4. Ruslan (human): best 9%, 1 crash
Events: Ruslan restarted · 30 seconds left
Speakers:
- Temych: react to time running out
Write 1–2 lines.

### B01-008 · lobby: ru · mat: off
Map: Needle Crest (Pro 3), 100cc. 4:00 left.
Standings:
1. Kolyan_K750: finished 0:35.79
2. Kostya (human): best 97%, 120 stunt pts
3. DimON: best 72%, 120 stunt pts
4. Mishanya: best 41%, 5 crashes, 60 stunt pts
Events: Kolyan_K750 finished in 0:35.79 (personal best)
Speakers:
- Kolyan_K750: react to your own finish
- Mishanya: maybe chime in
Write 1–3 lines.

### B01-009 · lobby: ru · mat: off
Map: Split Crevice (Medium 2), 175cc. 2:20 left.
Standings:
1. SaNeK_2007: finished 0:27.51, 5 crashes, 120 stunt pts
2. Katyusha_moto: finished 0:28.41, 1 crash, 250 stunt pts
3. Dark_Knight (human): finished 0:29.34, 2 crashes, 250 stunt pts
4. Мотобайкер (human): finished 0:30.02, 1 crash
5. Ruslan (human): finished 0:31.87, 1 crash, 250 stunt pts
6. Kolyan_K750: best 68%, 3 crashes, 120 stunt pts
7. vovan_siemens: best 25%, 8 crashes
Events: Katyusha_moto set a new track record: 0:28.41 (old record 0:29.02)
Speakers:
- SaNeK_2007: react to Katyusha_moto's record
Write 1–2 lines.

### B01-010 · lobby: ru · mat: off
Map: Spikeholes (Medium 2), 325cc. Results screen.
Standings:
1. NikitoS: finished 0:13.44, 250 stunt pts
2. andrew (human): finished 0:13.57, 250 stunt pts
3. Gosha_PRO: best 77%, 8 crashes
4. Den4ik: best 18%, 60 stunt pts
5. MaksimKa: best 12%, 2 crashes, 60 stunt pts
Events: andrew restarted
Speakers:
- Gosha_PRO: lull: bring up mods, track packs, skins, editors or phones
- MaksimKa: answer
Write 1–3 lines.

### B01-011 · lobby: en · mat: on
Map: Razor Ridge (Medium 7), 175cc. 1:40 left.
Standings:
1. JayRazr: finished 0:17.37, 3 crashes, 60 stunt pts
2. MaxPower (human): best 47%, 8 crashes
3. sammy_flip: best 18%
4. Emz: best 17%, 1 crash
5. mike_n73: best 11%, 5 crashes
6. bruh (human): best 10%, 2 crashes
Speakers:
- MaxPower (human): write first: writes in the other language (English in a Russian lobby or Russian in an English one)
- Emz: reply to MaxPower
- JayRazr: maybe chime in
Write 2–5 lines.

### B01-012 · lobby: ru · mat: off
Map: Drop Canyon (Medium 5), 100cc. 0:15 left.
Standings:
1. КоТэ (human): finished 0:28.46
2. xXx_Killer (human): best 93%, 1 crash
3. DimON: best 50%, 1 crash, 120 stunt pts
4. Zhenek: best 50%, 2 crashes
Events: КоТэ: air 2.1s + double flip · 15 seconds left
Speakers:
- DimON: react to time running out
Write 1–2 lines.

### B01-013 · lobby: ru · mat: on
Map: Dantes Peak (Pro 3), 220cc. 5:00 left.
Standings:
1. DimON: no run yet
2. KirYxa: no run yet
3. Kolyan_K750: no run yet
4. Ruslan (human): no run yet
5. Sanya (human): no run yet
6. Serega_N73: no run yet
7. nastya_e398: no run yet
Events: new map: Dantes Peak (Pro 3, 220cc)
Speakers:
- DimON: react to the new map
- Kolyan_K750: react to the new map
Write 1–3 lines.

### B01-014 · lobby: en · mat: on
Map: First Percent (Easy 1), 100cc. 4:50 left.
Standings:
1. Chris_GD: finished 0:34.49, 1 crash
2. mike_n73: finished 0:34.54, 50 stunt pts
3. bruh (human): best 61%, 2 crashes, 120 stunt pts
4. sammy_flip: best 34%, 8 crashes
5. JayRazr: best 21%
Events: Chris_GD restarted · mike_n73: full flip, 50 pts · Stunt of the Minute: mike_n73 — full flip, 50 pts
Speakers:
- sammy_flip: react to mike_n73's stunt
- JayRazr: maybe chime in
Write 1–3 lines.

### B01-015 · lobby: ru · mat: off
Map: Floorboards (Pro 1), 100cc. 0:40 left.
Standings:
1. Mishanya: best 91%, 1 crash, 120 stunt pts
2. Olezhka99: best 63%, 5 crashes, 60 stunt pts
3. Lena (human): best 41%
4. StaS_X: best 25%, 250 stunt pts
5. Serega_N73: best 17%, 3 crashes
Events: Serega_N73 restarted · Mishanya crashed at 91% (1st crash this map)
Speakers:
- Mishanya: react to your own crash
Write 1–2 lines.

### B01-016 · lobby: ru · mat: off
Map: Hole (Easy 8), 175cc. Results screen.
Standings:
1. ProstoDima (human): finished 0:13.93, 1 crash
2. KirYxa: finished 0:14.65, 1 crash
3. Serega_N73: finished 0:14.77, 1 crash
4. Temych: finished 0:15.18, 5 crashes
5. Den4ik: best 74%, 250 stunt pts
Events: Den4ik restarted · map over. Winner: ProstoDima; stunt winner: Den4ik (250 pts)
Speakers:
- Temych: react to the results (your place)
- Serega_N73: react to the results (your place)
- KirYxa: react to the results (your place)
Write 1–4 lines.

### B01-017 · lobby: ru · mat: off
Map: Tip top (Pro 2), 220cc. 4:00 left.
Standings:
1. andrew (human): finished 0:40.17
2. IlyuhA: finished 0:41.20, 120 stunt pts
3. Kostya (human): best 94%, 120 stunt pts
4. Den4ik: best 18%, 2 crashes
5. Мотобайкер (human): no run yet
Events: IlyuhA restarted · Мотобайкер joined
Speakers:
- IlyuhA: react to Мотобайкер joining
Write 1–2 lines.

### B01-018 · lobby: en · mat: on
Map: Cliff (Easy 7), 175cc. 2:20 left.
Standings:
1. xXTylerXx: finished 0:20.97, 5 crashes, 330 stunt pts
2. kev_modz: finished 0:22.50, 5 crashes
3. Emz: finished 0:25.19, 3 crashes
4. sammy_flip: finished 0:26.81, 3 crashes
Events: xXTylerXx: wheelie 2.4s + air 4.1s, 80 pts
Speakers:
- xXTylerXx: react to your own stunt
- kev_modz: maybe chime in
Write 1–3 lines.

### B01-019 · lobby: en · mat: off
Map: Slope (Easy 3), 220cc. 4:50 left.
Standings:
1. xXTylerXx: finished 0:15.29, 5 crashes, 120 stunt pts
2. Chris_GD: best 93%, 5 crashes
3. kev_modz: best 86%, 1 crash
4. Kayla (human): best 76%
5. nate_crash: best 58%, 1 crash
6. jake (human): best 27%, 3 crashes, 60 stunt pts
Events: jake crashed at 48% · jake: wheelie 3.4s · xXTylerXx: full flip + wheelie 6.1s, 120 pts
Speakers:
- nate_crash: react to xXTylerXx's stunt
- Chris_GD: maybe chime in
Write 1–3 lines.

### B01-020 · lobby: en · mat: on
Map: Drop Canyon (Medium 5), 325cc. 0:40 left.
Standings:
1. sammy_flip: finished 0:35.98, 3 crashes
2. Finn (human): best 73%, 120 stunt pts
3. MaxPower (human): best 71%, 1 crash
4. mike_n73: best 64%, 3 crashes
5. jess (human): best 16%, 1 crash
Events: sammy_flip finished in 0:35.98 (personal best)
Speakers:
- sammy_flip: react to your own finish
- mike_n73: maybe chime in
Write 1–3 lines.

### B01-021 · lobby: en · mat: off
Map: Downhill (Medium 3), 100cc. 2:20 left.
Standings:
1. liam_w810: finished 0:19.49, 120 stunt pts
2. benny: best 88%, 8 crashes
3. mike_n73: best 27%, 5 crashes
4. ollie (human): best 19%
Speakers:
- mike_n73: start teasing or challenging benny about the standings
- benny: answer back
Write 2–4 lines.

### B01-022 · lobby: ru · mat: on
Map: Savvy (Easy 10), 175cc. 2:50 left.
Standings:
1. Temych: finished 0:10.73, 3 crashes
2. IlyuhA: finished 0:11.42, 8 crashes, 120 stunt pts
3. КоТэ (human): finished 0:12.02, 5 crashes, 120 stunt pts
4. Vitalik: finished 0:12.88, 1 crash
5. AndreY_C65: finished 0:13.66, 1 crash, 60 stunt pts
6. Sanya (human): best 21%, 1 crash
Events: Lena left
Speakers:
- Vitalik: react to Lena leaving
Write 1–2 lines.

### B01-023 · lobby: ru · mat: off
Map: Double Dip (Easy 7), 220cc. 2:50 left.
Standings:
1. NikitoS: finished 0:29.02, 2 crashes, 60 stunt pts
2. Den4ik: finished 0:33.25, 5 crashes, 250 stunt pts
3. Igor2010 (human): best 46%, 3 crashes, 250 stunt pts
Speakers:
- NikitoS: start teasing or challenging Den4ik about the standings
- Den4ik: answer back
Write 2–4 lines.

### B01-024 · lobby: ru · mat: off
Map: Savvy (Easy 10), 220cc. 2:20 left.
Standings:
1. KirYxa: finished 0:34.80
2. StaS_X: best 89%, 5 crashes
3. DimON: best 68%, 1 crash, 120 stunt pts
4. Vasyan (human): best 37%, 1 crash, 120 stunt pts
5. Temych: best 17%, 5 crashes
6. Vitalik: best 9%, 2 crashes, 250 stunt pts
Events: KirYxa: full flip
Speakers:
- Vasyan (human): write first: says gg / bye, about to leave
- DimON: reply to Vasyan
Write 2–4 lines.

### B01-025 · lobby: en · mat: off
Map: Needle Crest (Pro 3), 100cc. 3:20 left.
Standings:
1. player1 (human): finished 0:26.72, 2 crashes, 120 stunt pts
2. nate_crash: finished 0:26.83, 4 crashes, 120 stunt pts
3. Tommo: finished 0:26.97, 1 crash
4. ghost (human): finished 0:27.40, 5 crashes, 250 stunt pts
5. speedy (human): best 91%, 1 crash, 250 stunt pts
6. JayRazr: best 90%, 2 crashes, 60 stunt pts
7. sammy_flip: best 45%, 1 crash
Events: speedy crashed at 18% · sammy_flip crashed at 89% · nate_crash crashed at 91% (4th crash this map)
Speakers:
- Tommo: react to nate_crash's crash
- JayRazr: maybe chime in
Write 1–3 lines.

### B01-026 · lobby: en · mat: off
Map: Pillar (Medium 9), 325cc. 2:20 left.
Standings:
1. nate_crash: finished 0:16.19, 1 crash, 120 stunt pts
2. Chris_GD: finished 0:19.47, 1 crash
Events: nate_crash crashed at 20% · nate_crash crashed at 56% · nate_crash finished in 0:16.19 (personal best)
Speakers:
- Chris_GD: react to nate_crash's finish
Write 1–2 lines.

### B01-027 · lobby: ru · mat: off
Map: Floorboards (Pro 1), 100cc. 4:50 left.
Standings:
1. KirYxa: finished 0:52.19, 4 crashes, 60 stunt pts
2. Zhenek: best 80%
3. IlyuhA: best 73%
4. Lena (human): best 61%, 250 stunt pts
5. Lexa_W810: best 12%, 8 crashes
Events: KirYxa crashed at 54% · KirYxa crashed at 64% (4th crash this map)
Speakers:
- KirYxa: react to your own crash
Write 1–2 lines.

### B01-028 · lobby: en · mat: on
Map: Split Crevice (Medium 2), 220cc. 1:15 left.
Standings:
1. kev_modz: finished 0:40.64, 2 crashes, 60 stunt pts
2. xXTylerXx: best 94%
3. JayRazr: best 90%, 8 crashes
4. sammy_flip: best 59%, 5 crashes, 120 stunt pts
5. liam_w810: best 55%, 2 crashes
6. dirtbike99 (human): best 27%, 2 crashes
Events: liam_w810: stoppy 5.6s + wheelie 2.6s · xXTylerXx: air 6.0s + full flip + full flip · liam_w810 crashed at 55% (2nd crash this map)
Speakers:
- liam_w810: react to your own crash
Write 1–2 lines.

### B01-029 · lobby: en · mat: off
Map: Split Crevice (Medium 2), 175cc. 3:20 left.
Standings:
1. kev_modz: finished 0:18.46, 2 crashes
2. liam_w810: finished 0:20.35, 1 crash
3. JayRazr: finished 0:21.22, 2 crashes, 250 stunt pts
4. benny: best 55%, 8 crashes
5. xXTylerXx: best 30%
6. kid_flash (human): best 14%, 5 crashes
Events: xXTylerXx restarted · benny restarted · kev_modz finished in 0:18.46 (personal best)
Speakers:
- kev_modz: react to your own finish
Write 1–2 lines.

### B01-030 · lobby: ru · mat: off
Map: Savvy (Easy 10), 100cc. 1:40 left.
Standings:
1. nastya_e398: finished 0:32.70, 5 crashes, 120 stunt pts
2. SaNeK_2007: finished 0:34.96, 8 crashes, 120 stunt pts
3. КоТэ (human): finished 0:39.42, 3 crashes
4. NikitoS: finished 0:40.33, 1 crash, 60 stunt pts
Events: КоТэ crashed at 51% (3rd crash this map)
Speakers:
- nastya_e398: react to КоТэ's crash
Write 1–2 lines.

### B01-031 · lobby: ru · mat: off
Map: Indoor (Medium 1), 175cc. 2:50 left.
Standings:
1. Kolyan_K750: finished 0:36.78, 5 crashes
2. Lena (human): finished 0:43.22, 250 stunt pts
3. KirYxa: best 82%, 8 crashes
4. NikitoS: best 79%, 2 crashes, 250 stunt pts
5. DimON: best 19%, 5 crashes, 120 stunt pts
Events: Lena restarted · KirYxa crashed at 27%
Speakers:
- Lena (human): write first: asks whether the others are bots
- DimON: reply to Lena
- Kolyan_K750: maybe chime in
Write 2–5 lines.

### B01-032 · lobby: ru · mat: off
Map: Stairway (Medium 8), 220cc. 2:50 left.
Standings:
1. ProstoDima (human): finished 0:45.16, 5 crashes
2. nastya_e398: finished 0:51.02, 5 crashes, 250 stunt pts
3. Temych: best 93%
4. lolkek (human): best 39%
5. Den4ik: best 18%, 3 crashes
Events: ProstoDima finished in 0:45.16 (personal best)
Speakers:
- Temych: react to ProstoDima's finish
Write 1–2 lines.

### B01-033 · lobby: en · mat: off
Map: Hillclimb (Medium 4), 175cc. 3:20 left.
Standings:
1. nate_crash: best 32%, 1 crash
2. Emz: no run yet
3. Tommo: no run yet, 250 stunt pts
4. liam_w810: no run yet
5. ollie (human): no run yet
Events: Emz restarted · nate_crash crashed at 32% (1st crash this map)
Speakers:
- Tommo: react to nate_crash's crash
- liam_w810: maybe chime in
Write 1–3 lines.

### B01-034 · lobby: ru · mat: off
Map: Knolls (Easy 5), 220cc. 2:50 left.
Standings:
1. Kolyan_K750: best 83%, 5 crashes
2. Den4ik: best 70%
3. КоТэ (human): best 59%
4. Mishanya: best 46%
5. nastya_e398: best 14%, 2 crashes, 250 stunt pts
Events: nastya_e398 restarted
Speakers:
- КоТэ (human): write first: off-topic: school, homework, his phone, it is late
- Kolyan_K750: reply to КоТэ
- nastya_e398: maybe chime in
Write 2–5 lines.

### B01-035 · lobby: ru · mat: off
Map: Deep (Easy 6), 220cc. Results screen.
Standings:
1. Temych: finished 0:20.85, 1 crash
2. Belka (human): finished 0:21.27, 1 crash
3. Lena (human): finished 0:24.28
4. artem_razr: finished 0:24.93, 5 crashes, 120 stunt pts
5. DimON: finished 0:25.03, 1 crash
6. Kostya (human): finished 0:25.34, 1 crash
Speakers:
- artem_razr: lull: bring up mods, track packs, skins, editors or phones
- Temych: answer
Write 1–3 lines.

### B01-036 · lobby: ru · mat: off
Map: Climb Trial (Easy 9), 325cc. 0:40 left.
Standings:
1. DimON: best 92%
2. Olezhka99: best 92%, 1 crash
3. Ruslan (human): best 78%
4. Katyusha_moto: best 55%, 3 crashes
5. Temych: best 17%
6. StaS_X: best 14%, 1 crash
Events: DimON crashed at 80%
Speakers:
- Ruslan (human): write first: off-topic: school, homework, his phone, it is late
- Katyusha_moto: reply to Ruslan
Write 2–4 lines.

### B01-037 · lobby: ru · mat: off
Map: Slope (Easy 3), 325cc. 3:20 left.
Standings:
1. DimON: finished 0:15.56, 5 crashes
2. Lexa_W810: best 87%, 3 crashes, 60 stunt pts
3. Gosha_PRO: best 45%, 9 crashes
4. xXx_Killer (human): best 42%, 5 crashes, 250 stunt pts
5. Mishanya: best 34%, 1 crash, 60 stunt pts
Events: Gosha_PRO crashed at 45% (9th crash this map)
Speakers:
- Mishanya: react to Gosha_PRO's crash
Write 1–2 lines.

### B01-038 · lobby: ru · mat: off
Map: Bumps (Medium 7), 220cc. 2:20 left.
Standings:
1. vovan_siemens: finished 0:32.88, 3 crashes
2. Katyusha_moto: finished 0:37.39, 2 crashes, 250 stunt pts
3. nastya_e398: finished 0:42.05
4. ghost_rider (human): best 97%, 5 crashes, 250 stunt pts
5. Olezhka99: best 59%, 3 crashes, 60 stunt pts
6. Belka (human): best 12%, 8 crashes
Speakers:
- vovan_siemens: lull: bring up mods, track packs, skins, editors or phones
- Olezhka99: answer
Write 1–3 lines.

### B01-039 · lobby: ru · mat: off
Map: Liberty (Pro 6), 100cc. 1:00 left.
Standings:
1. SaNeK_2007: best 73%, 1 crash
2. StaS_X: best 68%, 1 crash, 60 stunt pts
3. NikitoS: best 32%, 5 crashes
4. AndreY_C65: best 28%, 3 crashes, 120 stunt pts
5. xXx_Killer (human): best 25%
6. Мотобайкер (human): best 23%, 8 crashes
7. ghost_rider (human): best 9%, 1 crash
Events: ghost_rider restarted · ghost_rider restarted · 60 seconds left
Speakers:
- NikitoS: react to time running out
Write 1–2 lines.

### B01-040 · lobby: ru · mat: on
Map: Tip top (Pro 2), 220cc. 2:20 left.
Standings:
1. Serega_N73: finished 0:36.07, 2 crashes, 60 stunt pts
2. DimON: finished 0:50.74, 2 crashes, 250 stunt pts
3. Vitalik: best 35%, 1 crash
Events: Serega_N73 crashed at 65% · Serega_N73 finished in 0:36.07 and took the lead from DimON
Speakers:
- DimON: react to Serega_N73's finish
- DimON: you just lost the lead; respond
Write 1–3 lines.

### B01-041 · lobby: en · mat: off
Map: Savvy (Easy 10), 325cc. 1:40 left.
Standings:
1. liam_w810: finished 0:25.27, 1 crash, 60 stunt pts
2. nate_crash: best 94%, 60 stunt pts
3. Leo (human): best 50%, 2 crashes, 60 stunt pts
4. DanTheMan: best 31%, 8 crashes, 120 stunt pts
Events: DanTheMan crashed at 94%
Speakers:
- nate_crash: start teasing or challenging DanTheMan about the standings
- DanTheMan: answer back
Write 2–4 lines.

### B01-042 · lobby: en · mat: on
Map: Original (Easy 9), 175cc. 2:00 left.
Standings:
1. DanTheMan: no run yet
2. JayRazr: no run yet
3. Kayla (human): no run yet
4. jess (human): no run yet
Events: new map: Original (Easy 9, 175cc)
Speakers:
- JayRazr: react to the new map
- DanTheMan: react to the new map
Write 1–3 lines.

### B01-043 · lobby: ru · mat: on
Map: Downhill (Medium 3), 175cc. 0:30 left.
Standings:
1. DimON: best 81%, 1 crash, 250 stunt pts
2. Temych: best 74%
3. player228 (human): best 64%, 1 crash
4. Vitalik: best 36%, 1 crash
5. Kolyan_K750: best 35%, 1 crash
6. Gosha_PRO: best 17%, 250 stunt pts
Events: Vitalik: full flip + air 4.1s + air 4.3s · Temych restarted · 30 seconds left
Speakers:
- Temych: react to time running out
Write 1–2 lines.

### B01-044 · lobby: ru · mat: off
Map: Spikehops (Medium 8), 100cc. Results screen.
Standings:
1. Igor2010 (human): finished 0:45.67, 3 crashes
2. Шумахер (human): finished 0:47.08
3. Olezhka99: finished 0:51.70, 8 crashes
4. Vitalik: finished 0:52.21, 1 crash, 120 stunt pts
5. Gosha_PRO: finished 0:52.46, 3 crashes
6. Katyusha_moto: finished 0:52.74, 3 crashes
7. player228 (human): finished 1:00.17, 1 crash, 250 stunt pts
8. Kolyan_K750: best 14%, 8 crashes
Events: map over. Winner: Igor2010; stunt winner: player228 (250 pts)
Speakers:
- Vitalik: react to the results (your place)
- Kolyan_K750: react to the results (your place)
- Olezhka99: react to the results (your place)
Write 1–4 lines.

### B01-045 · lobby: ru · mat: off
Map: Hole (Easy 8), 100cc. 4:00 left.
Standings:
1. Ruslan (human): finished 0:08.45, 250 stunt pts
2. Mops (human): finished 0:09.09, 2 crashes
3. Katyusha_moto: finished 0:10.43, 3 crashes, 250 stunt pts
4. Mishanya: best 60%, 8 crashes
5. Kolyan_K750: best 52%
Events: Mops finished in 0:09.09 (personal best)
Speakers:
- Katyusha_moto: react to Mops's finish
- Kolyan_K750: maybe chime in
Write 1–3 lines.

### B01-046 · lobby: ru · mat: on
Map: Original (Easy 9), 100cc. 2:50 left.
Standings:
1. Igor2010 (human): finished 0:12.40
2. Serega_N73: finished 0:13.00, 120 stunt pts
3. Den4ik: no run yet
4. Temych: no run yet
Events: Temych restarted · Igor2010 crashed at 33% · Igor2010 set a new track record: 0:12.40 (old record 0:12.78)
Speakers:
- Den4ik: react to Igor2010's record
- Igor2010 (human): may answer
Write 1–3 lines.

### B01-047 · lobby: ru · mat: off
Map: Savvy (Easy 10), 175cc. 0:20 left.
Standings:
1. SaNeK_2007: finished 0:08.27, 3 crashes, 120 stunt pts
2. Temych: finished 0:09.64, 8 crashes, 60 stunt pts
Events: SaNeK_2007 crashed at 15% · Temych restarted · SaNeK_2007 set a new track record: 0:08.27 (old record 0:08.74)
Speakers:
- Temych: react to SaNeK_2007's record
- SaNeK_2007: maybe chime in
Write 1–3 lines.

### B01-048 · lobby: ru · mat: off
Map: Iron Ladder (Pro 7), 220cc. 2:20 left.
Standings:
1. Ruslan (human): finished 0:22.35, 4 crashes
2. MaksimKa: finished 0:24.55, 1 crash, 250 stunt pts
3. NikitoS: best 11%, 2 crashes
Events: MaksimKa restarted · Ruslan crashed at 67% (4th crash this map)
Speakers:
- NikitoS: react to Ruslan's crash
- MaksimKa: maybe chime in
Write 1–3 lines.

### B01-049 · lobby: ru · mat: off
Map: Indoor (Medium 1), 220cc. 3:00 left.
Standings:
1. Belka (human): no run yet
2. KirYxa: no run yet
3. Kolyan_K750: no run yet
4. Lexa_W810: no run yet
5. Mops (human): no run yet
6. artem_razr: no run yet
7. Шумахер (human): no run yet
Events: new map: Indoor (Medium 1, 220cc)
Speakers:
- artem_razr: react to the new map
Write 1–3 lines.

### B01-050 · lobby: ru · mat: on
Map: Intro (Easy 1), 325cc. 1:40 left.
Standings:
1. Мотобайкер (human): finished 0:25.42, 8 crashes
2. Katyusha_moto: finished 0:28.32, 3 crashes, 60 stunt pts
3. Olezhka99: finished 0:28.35, 8 crashes
4. Temych: best 47%, 120 stunt pts
Events: Мотобайкер crashed at 76% · Katyusha_moto restarted · Мотобайкер finished in 0:28.47
Speakers:
- Temych: react to Мотобайкер's finish
- Katyusha_moto: maybe chime in
Write 1–3 lines.

### B01-051 · lobby: ru · mat: on
Map: Spikeholes (Medium 2), 220cc. 1:15 left.
Standings:
1. Lena (human): finished 0:39.83, 1 crash
2. StaS_X: finished 0:40.17, 1 crash
3. Olezhka99: finished 0:43.27, 5 crashes
4. Lexa_W810: finished 0:45.35, 120 stunt pts
5. artem_razr: best 36%, 1 crash
6. lolkek (human): best 28%, 2 crashes, 60 stunt pts
Events: Lena: wheelie 2.4s · StaS_X crashed at 5% · StaS_X set a new track record: 0:40.17 (old record 0:41.37)
Speakers:
- Lexa_W810: react to StaS_X's record
- Olezhka99: maybe chime in
Write 1–3 lines.

### B01-052 · lobby: ru · mat: on
Map: Intense (Pro 7), 100cc. 4:50 left.
Standings:
1. NikitoS: finished 0:50.61, 5 crashes
2. Den4ik: best 74%, 1 crash
3. Ruslan (human): best 49%, 1 crash, 60 stunt pts
4. StaS_X: best 39%, 8 crashes
Events: NikitoS set a new track record: 0:50.61 (old record 0:51.46)
Speakers:
- Den4ik: react to NikitoS's record
- StaS_X: maybe chime in
Write 1–3 lines.

### B01-053 · lobby: ru · mat: off
Map: Dantes Peak (Pro 3), 220cc. 0:40 left.
Standings:
1. Мотобайкер (human): finished 0:28.31
2. nastya_e398: finished 0:29.46, 250 stunt pts
3. Kolyan_K750: finished 0:29.49
4. Ruslan (human): finished 0:29.70, 1 crash
Events: nastya_e398 restarted · Ruslan finished in 0:29.70 and took the lead from Мотобайкер
Speakers:
- Kolyan_K750: react to Ruslan's finish
- nastya_e398: maybe chime in
Write 1–3 lines.

### B01-054 · lobby: ru · mat: off
Map: Needle Crest (Pro 3), 175cc. Results screen.
Standings:
1. StaS_X: best 67%, 1 crash
2. player228 (human): best 37%, 3 crashes
3. Pashok: best 31%, 3 crashes, 120 stunt pts
4. NikitoS: best 17%, 1 crash
Speakers:
- StaS_X: lull: bring up mods, track packs, skins, editors or phones
Write 1–3 lines.

### B01-055 · lobby: ru · mat: off
Map: Ninety Nine (Medium 10), 100cc. Results screen.
Standings:
1. Olezhka99: finished 0:41.12
2. Mishanya: finished 0:41.63, 5 crashes
3. AndreY_C65: best 83%, 1 crash
4. Temych: best 51%, 8 crashes
5. ProstoDima (human): best 22%, 8 crashes
Speakers:
- Olezhka99: lull: bring up mods, track packs, skins, editors or phones
- Temych: answer
Write 1–3 lines.

### B01-056 · lobby: ru · mat: off
Map: Downhill (Medium 3), 220cc. 2:50 left.
Standings:
1. Gosha_PRO: finished 0:28.45, 1 crash, 120 stunt pts
2. StaS_X: best 78%, 1 crash
3. andrew (human): best 19%, 2 crashes
Events: Gosha_PRO crashed at 22% · Gosha_PRO crashed at 85%
Speakers:
- Gosha_PRO: nothing is happening; say something idle (in character)
Write 1–3 lines.

### B01-057 · lobby: ru · mat: off
Map: Modesty (Medium 5), 100cc. 2:00 left.
Standings:
1. Pashok: no run yet
2. Serega_N73: no run yet
3. vovan_siemens: no run yet
Events: new map: Modesty (Medium 5, 100cc)
Speakers:
- Pashok: react to the new map
- Serega_N73: react to the new map
Write 1–3 lines.

### B01-058 · lobby: ru · mat: off
Map: Intro (Easy 1), 175cc. 2:20 left.
Standings:
1. AndreY_C65: finished 0:33.05, 1 crash, 120 stunt pts
2. xXx_Killer (human): best 81%, 1 crash, 60 stunt pts
3. Serega_N73: best 56%, 8 crashes, 120 stunt pts
4. KirYxa: best 46%, 120 stunt pts
5. Den4ik: best 25%, 1 crash
6. Lexa_W810: best 22%, 2 crashes, 60 stunt pts
Events: AndreY_C65 finished in 0:33.05 (personal best)
Speakers:
- KirYxa: react to AndreY_C65's finish
Write 1–2 lines.

### B01-059 · lobby: ru · mat: on
Map: Abrupt (Pro 4), 220cc. 1:15 left.
Standings:
1. vovan_siemens: finished 0:33.59
2. Belka (human): finished 0:35.10
3. IlyuhA: best 91%, 9 crashes
4. DimON: best 88%, 8 crashes
5. Kolyan_K750: best 43%, 2 crashes, 60 stunt pts
Events: Belka crashed at 9% · IlyuhA crashed at 91% (9th crash this map)
Speakers:
- Kolyan_K750: react to IlyuhA's crash
Write 1–2 lines.

### B01-060 · lobby: ru · mat: off
Map: Blocks (Medium 6), 175cc. Results screen.
Standings:
1. xXx_Killer (human): finished 0:37.62, 5 crashes
2. ded_moroz (human): finished 0:38.76, 1 crash, 120 stunt pts
3. Zhenek: finished 0:39.40, 1 crash
4. StaS_X: finished 0:51.02, 2 crashes, 250 stunt pts
5. SaNeK_2007: best 85%, 2 crashes, 60 stunt pts
Events: SaNeK_2007: full flip + wheelie 6.4s · map over. Winner: xXx_Killer; stunt winner: StaS_X (250 pts)
Speakers:
- StaS_X: react to the results (your place)
Write 1–2 lines.

## Output format

Reply with **one fenced code block** of JSON lines, one message per line, in situation order:

```jsonl
{"s": "B01-001", "who": "Kolyan_K750", "text": "ахахаха опять на 61%)))"}
{"s": "B01-001", "who": "DimON", "text": "шея как у жирафа уже"}
{"s": "B01-002", "who": "Vasyan", "text": "как прыгать на этой яме??"}
{"s": "B01-002", "who": "Lexa_W810", "text": "газ держи и назад наклон", "mat": false}
```

- `s` is the situation id, `who` the speaker exactly as listed, `text` the message.
- Add `"mat": true` on any line with profanity (only possible in `mat: on` situations).
- Cover **every** situation, 1–4 lines each (the hint says how many). No commentary outside the
  code block.
- If you run out of space, stop after a complete situation; I will reply "continue" and you
  carry on from the next situation id, in the same format.
