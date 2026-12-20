# Chat lines for race-lobby kids: batch 20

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

- ну кому не охото проходить уровни просто сделает то что сказано!
- лан хватит оффтопить
- что значит "попостил?
- Даёшь гравити на комп)))
- Вот ещё один мод, делал мой одноклассник!
- посмотрим
- апк сам ее найдет или що?
- И что ж мне делать.
- она кроссплатформенна
- сайт ЗАКРЫТ
- норм))
- на очке... причом всегда!
- Просто я большой поклонник этой игры, по этому хочу, чтобы было больше возможностей у людей которые тоже ей увлекаются.
- А зачем тебе что то с ними делать?
- треки где можно отьехать назад,упасть с карты и по воздуху до финиша))
- классы и уровни повредились, ошибка приложения
- А как ты их будешь переключать?
- мб будете обсуждать в личке а? я думаю никому кроме вас неинтересно что и куда сливать
- Обновил шапку треда
- кстати тут есть много гравити собранных на конструкторе, или у некоторых просто картинки вставлены. А треки я сам делал.
- Ток что запустил. Не идет "ошибка приложения"
- нет на сенсерных телефонов не идут и на ANDROID
- Это наверно по эффективнее будет Я только что щас так прошел её раза с пятого.
- Я вообще не могу скачать. А если скачивает я не знаю куда
- а где эту версию скачать мона, м?)
- А где можно скачать оригинальный исходный код?
- Бляяяяяяяяяя я тож не играл. надо попробовать ^^ :'( :D
- Уровни те же а графу хочется старую.
- СУУУПЕР КРУТООО !!!!!!!!!!!!!!!!!!!!!!!!!!!!!
- Это французкая певица
- та мож ты её не правильно распаковал, скачай исчё раз и распокуй
- неплохо :(
- А где можно любой гравитюшный мод скачать?
- Так чо там с модом ??? lovegd
- в школе и на работе
- Новая ПОЛНОЭКРАННАЯ ГД:
- хорошая грава
- ред булл надае крыыыла
- Deadman я решил скачать у тебя редактирвание треков,а чё та неидёт пишет формат файла не подерживается.
- норм :)
- кто пробовал играть на телефоне с сенсорным экраном ? работает (лично у меня работает кружок )
- классная грава прошол всю
- фуфло %) :(
- Прошел я наконец то этот уровень:) пока все идет гладко...
- Всем СПАСИБО :pasibo:
- В общем, убить свободное время в самый раз.
- Он пока крутится прямая ,отображающая положение на трассе,довольно медленно вперед продвигается.
- Прикольно! %) :D
- But they carried on game's legacy
- How does one change the active keyboard comtrols?
- Yeah man do that for sure.. thats what i've been wanting for ages.. just can't be bothered to do it myself...
- nice moose (Y)
- Has anyone else got past this one and have a tip or is there a method to this one...
- I completed the pro level and surprise! I don't tell it but there is more than they announced in the official website.
- :D :D :D
- what is this game and where can i get it??
- I cant really come near any of those times but I am on the last track on pro.
- can you send it to me
- How about the total time for the whole game?
- a lot of level makers made crappy levels
- Holy crap this is amazing!
- xedfr yf vjnsrt

## Situations

### B20-001 · lobby: ru · mat: off
Map: Pillar (Medium 9), 220cc. 4:50 left.
Standings:
1. andrew (human): finished 0:39.93, 8 crashes, 250 stunt pts
2. vovan_siemens: finished 0:42.74, 3 crashes, 120 stunt pts
3. Тёма (human): best 80%, 9 crashes
4. Lexa_W810: best 43%, 1 crash, 250 stunt pts
Events: Тёма restarted · Тёма crashed at 80% (9th crash this map)
Speakers:
- Lexa_W810: react to Тёма's crash
- vovan_siemens: maybe chime in
Write 1–3 lines.

### B20-002 · lobby: ru · mat: off
Map: 100% (Pro 8), 175cc. 2:20 left.
Standings:
1. Katyusha_moto: no run yet
2. KirYxa: no run yet
3. Lena (human): no run yet, 250 stunt pts
4. MaksimKa: no run yet, 250 stunt pts
5. NikitoS: no run yet, 60 stunt pts
6. ded_moroz (human): no run yet
7. Шумахер (human): no run yet, 60 stunt pts
Events: NikitoS restarted
Speakers:
- Шумахер (human): write first: brags about his own time
- MaksimKa: reply to Шумахер
- KirYxa: maybe chime in
Write 2–5 lines.

### B20-003 · lobby: en · mat: off
Map: Split Crevice (Medium 2), 175cc. 1:15 left.
Standings:
1. Kayla (human): finished 0:39.85, 1 crash, 120 stunt pts
2. Finn (human): best 71%, 120 stunt pts
3. JayRazr: best 43%, 8 crashes, 60 stunt pts
4. xXTylerXx: best 14%, 5 crashes
Events: Finn crashed at 43% · xXTylerXx restarted
Speakers:
- xXTylerXx: nothing is happening; say something idle (in character)
Write 1–3 lines.

### B20-004 · lobby: ru · mat: off
Map: Trial again (Pro 10), 100cc. 4:00 left.
Standings:
1. Roma_GD: finished 1:04.06, 1 crash, 50 stunt pts
2. lolkek (human): finished 1:18.85, 2 crashes, 120 stunt pts
3. Mops (human): best 94%, 8 crashes, 120 stunt pts
4. Lexa_W810: best 84%
5. player228 (human): best 78%
6. Gosha_PRO: best 62%, 8 crashes
7. Mishanya: best 52%, 120 stunt pts
Events: Lexa_W810 crashed at 17% · player228 restarted · Roma_GD: full flip, 50 pts
Speakers:
- Roma_GD: react to your own stunt
- Gosha_PRO: maybe chime in
Write 1–3 lines.

### B20-005 · lobby: ru · mat: off
Map: Seventy Five (Medium 1), 175cc. 3:20 left.
Standings:
1. Mishanya: finished 0:49.43, 2 crashes, 60 stunt pts
2. ded_moroz (human): best 68%, 3 crashes, 60 stunt pts
3. nastya_e398: best 57%, 2 crashes
4. AndreY_C65: best 47%, 30 stunt pts
5. SaNeK_2007: best 39%
6. ProstoDima (human): best 17%, 5 crashes
Events: SaNeK_2007 restarted · AndreY_C65: wheelie 2.9s, 30 pts
Speakers:
- AndreY_C65: react to your own stunt
- nastya_e398: maybe chime in
Write 1–3 lines.

### B20-006 · lobby: ru · mat: on
Map: Downhill (Medium 3), 220cc. 4:00 left.
Standings:
1. Zhenek: finished 0:20.82, 1 crash
2. AndreY_C65: finished 0:22.93, 120 stunt pts
3. Sanya (human): finished 0:24.87, 1 crash, 120 stunt pts
4. vovan_siemens: best 96%, 5 crashes, 60 stunt pts
5. Lena (human): best 51%, 2 crashes, 120 stunt pts
6. xXx_Killer (human): best 36%, 250 stunt pts
7. Roma_GD: best 23%, 8 crashes
Events: Zhenek crashed at 66% · xXx_Killer: double flip · Zhenek finished in 0:24.42
Speakers:
- Zhenek: react to your own finish
- vovan_siemens: maybe chime in
Write 1–3 lines.

### B20-007 · lobby: en · mat: on
Map: Split Crevice (Medium 2), 220cc. 2:00 left.
Standings:
1. Chris_GD: no run yet
2. MaxPower (human): no run yet
3. liam_w810: no run yet
4. ninja_kid (human): no run yet
Events: new map: Split Crevice (Medium 2, 220cc)
Speakers:
- Chris_GD: react to the new map
- liam_w810: react to the new map
Write 1–3 lines.

### B20-008 · lobby: ru · mat: on
Map: Hole (Easy 8), 100cc. 3:20 left.
Standings:
1. nastya_e398: finished 0:26.17, 8 crashes, 250 stunt pts
2. Pashok: finished 0:26.60
Speakers:
- nastya_e398: start teasing or challenging Pashok about the standings
- Pashok: answer back
Write 2–4 lines.

### B20-009 · lobby: ru · mat: off
Map: Switchback (Medium 3), 220cc. 1:40 left.
Standings:
1. Vitalik: finished 0:27.26, 120 stunt pts
2. Шумахер (human): finished 0:31.06, 120 stunt pts
3. Temych: finished 0:32.60, 3 crashes, 120 stunt pts
4. Zhenek: finished 0:34.93, 3 crashes
5. KirYxa: best 6%, 60 stunt pts
6. xXx_Killer (human): best 5%
Events: Шумахер finished in 0:31.06 and took the lead from Vitalik
Speakers:
- KirYxa: react to Шумахер's finish
- Vitalik: you just lost the lead; respond
Write 1–3 lines.

### B20-010 · lobby: ru · mat: off
Map: Shorty (Easy 2), 100cc. 0:20 left.
Standings:
1. lolkek (human): finished 0:18.15, 250 stunt pts
2. Lena (human): finished 0:19.47, 8 crashes
3. KirYxa: finished 0:22.44, 8 crashes
4. Lexa_W810: finished 0:23.20, 60 stunt pts
5. StaS_X: best 55%
6. IlyuhA: best 34%
7. Ruslan (human): best 17%, 5 crashes, 120 stunt pts
Events: KirYxa restarted · Lena crashed at 38% · lolkek set a new track record: 0:18.15 (old record 0:18.36)
Speakers:
- IlyuhA: react to lolkek's record
- KirYxa: maybe chime in
Write 1–3 lines.

### B20-011 · lobby: ru · mat: on
Map: Trial again (Pro 10), 100cc. 4:00 left.
Standings:
1. KirYxa: best 76%, 60 stunt pts
2. nastya_e398: best 71%
3. MaksimKa: best 39%, 8 crashes, 60 stunt pts
4. Kolyan_K750: best 37%, 5 crashes, 340 stunt pts
Events: Kolyan_K750: stoppy 4.2s + air 3.8s, 90 pts
Speakers:
- MaksimKa: react to Kolyan_K750's stunt
- Kolyan_K750: maybe chime in
Write 1–3 lines.

### B20-012 · lobby: ru · mat: off
Map: Cliff (Easy 7), 100cc. 1:40 left.
Standings:
1. Roma_GD: finished 0:29.10, 2 crashes, 250 stunt pts
2. Mishanya: finished 0:29.63
3. Zhenek: finished 0:30.65
4. KirYxa: best 82%, 1 crash, 120 stunt pts
5. Serega_N73: best 76%, 1 crash
Events: Zhenek finished in 0:30.65 and took the lead from Roma_GD
Speakers:
- Roma_GD: react to Zhenek's finish
- Roma_GD: you just lost the lead; respond
Write 1–3 lines.

### B20-013 · lobby: en · mat: on
Map: Trial again (Pro 10), 325cc. 1:40 left.
Standings:
1. benny: finished 0:16.65
2. Tommo: finished 0:19.72, 250 stunt pts
3. Emz: best 37%, 190 stunt pts
4. liam_w810: best 18%, 60 stunt pts
5. Leo (human): best 15%
6. jess (human): best 9%, 3 crashes, 60 stunt pts
Events: liam_w810 crashed at 92% · jess crashed at 26% · Emz: air 6.2s, 70 pts
Speakers:
- Emz: react to your own stunt
- benny: maybe chime in
Write 1–3 lines.

### B20-014 · lobby: ru · mat: off
Map: Cliffhanger (Pro 5), 325cc. 2:50 left.
Standings:
1. Igor2010 (human): finished 0:14.75
2. KirYxa: no run yet
3. Lena (human): no run yet, 250 stunt pts
4. MaksimKa: no run yet
5. Roma_GD: no run yet
6. SaNeK_2007: no run yet
7. Temych: no run yet
Events: Igor2010 set a new track record: 0:14.75 (old record 0:16.08)
Speakers:
- MaksimKa: react to Igor2010's record
- Igor2010 (human): may answer
Write 1–3 lines.

### B20-015 · lobby: ru · mat: on
Map: Gravity Well (Pro 6), 100cc. 1:40 left.
Standings:
1. Dark_Knight (human): finished 0:51.23, 3 crashes
2. Sanya (human): finished 0:56.56
3. SaNeK_2007: finished 1:00.82, 1 crash, 60 stunt pts
4. Belka (human): best 50%, 1 crash, 250 stunt pts
5. Roma_GD: best 23%, 1 crash, 120 stunt pts
6. AndreY_C65: best 7%, 1 crash
Events: Belka: full flip + stoppy 2.1s
Speakers:
- Roma_GD: nothing is happening; say something idle (in character)
- SaNeK_2007: maybe answer
Write 1–3 lines.

### B20-016 · lobby: ru · mat: off
Map: Ninety Nine (Medium 10), 325cc. 2:50 left.
Standings:
1. Igor2010 (human): finished 0:21.65, 120 stunt pts
2. vovan_siemens: finished 0:25.76, 5 crashes
3. lolkek (human): finished 0:26.14, 5 crashes, 120 stunt pts
4. Olezhka99: best 80%, 60 stunt pts
5. Vasyan (human): best 39%, 5 crashes
6. andrew (human): no run yet
Events: lolkek crashed at 62% · andrew joined
Speakers:
- vovan_siemens: react to andrew joining
Write 1–2 lines.

### B20-017 · lobby: ru · mat: off
Map: Cliffhanger (Pro 5), 175cc. 1:15 left.
Standings:
1. Roma_GD: best 77%, 1 crash
2. Olezhka99: best 64%, 8 crashes
3. Temych: best 57%, 1 crash
4. Serega_N73: best 13%, 2 crashes, 60 stunt pts
Events: Serega_N73 crashed at 74% · Roma_GD crashed at 77% (1st crash this map)
Speakers:
- Roma_GD: react to your own crash
Write 1–2 lines.

### B20-018 · lobby: ru · mat: off
Map: Deep (Easy 6), 220cc. 4:00 left.
Standings:
1. Serega_N73: finished 0:28.51, 3 crashes, 120 stunt pts
2. andrew (human): finished 0:32.27, 2 crashes
3. MaksimKa: finished 0:34.87, 2 crashes
4. ghost_rider (human): best 40%, 2 crashes
5. Kolyan_K750: best 28%, 3 crashes
Events: ghost_rider crashed at 14% (2nd crash this map)
Speakers:
- MaksimKa: react to ghost_rider's crash
Write 1–2 lines.

### B20-019 · lobby: en · mat: on
Map: Training day (Pro 9), 325cc. 0:40 left.
Standings:
1. Emz: no run yet, 60 stunt pts
2. JayRazr: no run yet
3. jess (human): no run yet
4. mike_n73: no run yet, 120 stunt pts
5. noobmaster (human): no run yet
6. zoe (human): no run yet
Events: jess restarted
Speakers:
- Emz: nothing is happening; say something idle (in character)
Write 1–3 lines.

### B20-020 · lobby: en · mat: off
Map: Downhill (Medium 3), 175cc. 1:40 left.
Standings:
1. sammy_flip: finished 0:46.91, 5 crashes, 120 stunt pts
2. kev_modz: finished 0:51.20
3. liam_w810: best 81%, 250 stunt pts
4. mike_n73: best 57%
5. zoe (human): best 31%, 5 crashes, 250 stunt pts
Events: kev_modz crashed at 40% · liam_w810 crashed at 13%
Speakers:
- zoe (human): write first: asks sammy_flip something directly, by name
- sammy_flip: reply to zoe
Write 2–4 lines.

### B20-021 · lobby: ru · mat: on
Map: Spikeholes (Medium 2), 325cc. 3:20 left.
Standings:
1. nastya_e398: best 63%, 3 crashes
2. Katyusha_moto: best 49%, 60 stunt pts
Speakers:
- Katyusha_moto: start teasing or challenging nastya_e398 about the standings
- nastya_e398: answer back
Write 2–4 lines.

### B20-022 · lobby: ru · mat: off
Map: Hillclimb (Medium 4), 175cc. Results screen.
Standings:
1. Gosha_PRO: finished 0:49.53, 8 crashes, 120 stunt pts
2. Serega_N73: best 5%, 5 crashes
Speakers:
- Gosha_PRO: lull: bring up mods, track packs, skins, editors or phones
- Serega_N73: answer
Write 1–3 lines.

### B20-023 · lobby: en · mat: off
Map: Savvy (Easy 10), 220cc. 4:00 left.
Standings:
1. xXTylerXx: finished 0:23.57
2. MaxPower (human): finished 0:24.48, 1 crash, 250 stunt pts
3. mike_n73: finished 0:25.73, 3 crashes
4. benny: finished 0:25.98, 3 crashes
5. JayRazr: finished 0:26.05, 1 crash
6. jake (human): best 76%, 3 crashes
7. bean (human): best 19%, 3 crashes
Speakers:
- xXTylerXx: start teasing or challenging jake about the standings
- jake (human): answer back
Write 2–4 lines.

### B20-024 · lobby: en · mat: off
Map: Spikeholes (Medium 2), 175cc. 0:40 left.
Standings:
1. ghost (human): finished 0:15.11, 3 crashes
2. nate_crash: finished 0:15.42, 1 crash, 120 stunt pts
3. noobmaster (human): finished 0:16.15, 2 crashes
4. Finn (human): finished 0:16.39, 2 crashes, 120 stunt pts
5. xXTylerXx: best 33%, 3 crashes, 120 stunt pts
6. liam_w810: best 29%, 2 crashes, 60 stunt pts
Events: noobmaster finished in 0:16.15 and took the lead from ghost
Speakers:
- xXTylerXx: react to noobmaster's finish
- liam_w810: maybe chime in
- noobmaster (human): may answer
Write 1–4 lines.

### B20-025 · lobby: ru · mat: off
Map: Blocks (Medium 6), 100cc. 1:40 left.
Standings:
1. lolkek (human): finished 0:37.41
2. Шумахер (human): finished 0:37.99, 1 crash
3. Olezhka99: best 96%, 3 crashes
4. AndreY_C65: best 31%, 1 crash, 60 stunt pts
5. Zhenek: best 14%, 1 crash
6. КоТэ (human): best 7%, 1 crash, 60 stunt pts
Events: Шумахер crashed at 51% · AndreY_C65 crashed at 84% · Шумахер finished in 0:39.56 and took the lead from lolkek
Speakers:
- Olezhka99: react to Шумахер's finish
Write 1–2 lines.

### B20-026 · lobby: en · mat: off
Map: Undertaker (Pro 5), 175cc. 4:00 left.
Standings:
1. noobmaster (human): best 97%, 2 crashes
2. kev_modz: best 55%, 5 crashes, 60 stunt pts
3. sammy_flip: best 43%, 5 crashes, 250 stunt pts
4. Chris_GD: best 41%, 1 crash, 40 stunt pts
Events: sammy_flip crashed at 82% · kev_modz crashed at 32% · Chris_GD: stoppy 3.0s, 40 pts · Stunt of the Minute: Chris_GD — stoppy 3.0s, 40 pts
Speakers:
- sammy_flip: react to Chris_GD's stunt
- Chris_GD: maybe chime in
Write 1–3 lines.

### B20-027 · lobby: ru · mat: off
Map: 100% Redux (Pro 1), 175cc. 4:50 left.
Standings:
1. Pashok: finished 0:24.08, 8 crashes, 120 stunt pts
2. Lexa_W810: finished 0:31.66, 250 stunt pts
3. Belka (human): best 56%, 1 crash, 250 stunt pts
4. vovan_siemens: best 47%
5. Olezhka99: best 18%, 1 crash
6. MaksimKa: best 11%, 1 crash
Events: Pashok restarted · Pashok set a new track record: 0:24.08 (old record 0:24.46)
Speakers:
- MaksimKa: react to Pashok's record
- vovan_siemens: maybe chime in
Write 1–3 lines.

### B20-028 · lobby: en · mat: off
Map: 100% (Pro 8), 220cc. 3:20 left.
Standings:
1. Kayla (human): finished 0:54.36, 60 stunt pts
2. liam_w810: finished 1:05.77, 1 crash
3. Emz: best 24%, 8 crashes, 60 stunt pts
Events: Kayla finished in 0:54.36 and took the lead from liam_w810
Speakers:
- liam_w810: react to Kayla's finish
- liam_w810: you just lost the lead; respond
Write 1–3 lines.

### B20-029 · lobby: ru · mat: off
Map: Blocks (Medium 6), 220cc. 4:50 left.
Standings:
1. Lexa_W810: finished 0:32.49, 250 stunt pts
2. DimON: no run yet, 250 stunt pts
3. StaS_X: no run yet
4. artem_razr: no run yet
5. nastya_e398: no run yet, 60 stunt pts
Events: Lexa_W810 finished in 0:32.49 (personal best)
Speakers:
- artem_razr: react to Lexa_W810's finish
Write 1–2 lines.

### B20-030 · lobby: en · mat: on
Map: Modesty (Medium 5), 325cc. 0:20 left.
Standings:
1. mike_n73: finished 0:38.16, 1 crash, 120 stunt pts
2. xXTylerXx: best 72%, 5 crashes, 120 stunt pts
3. liam_w810: best 59%, 5 crashes, 120 stunt pts
4. kid_flash (human): best 54%, 5 crashes
5. Chris_GD: best 50%, 1 crash, 120 stunt pts
6. Tommo: best 8%, 3 crashes
Events: mike_n73: full flip
Speakers:
- kid_flash (human): write first: asks where to get more tracks or mods
- mike_n73: reply to kid_flash
Write 2–4 lines.

### B20-031 · lobby: ru · mat: off
Map: First Percent (Easy 1), 100cc. 3:20 left.
Standings:
1. Vasyan (human): finished 0:30.53, 1 crash
2. Lexa_W810: best 96%, 3 crashes, 60 stunt pts
3. Igor2010 (human): best 60%, 3 crashes
4. Mishanya: best 41%, 2 crashes
5. ded_moroz (human): best 23%
Events: ded_moroz: wheelie 5.3s
Speakers:
- Lexa_W810: nothing is happening; say something idle (in character)
Write 1–3 lines.

### B20-032 · lobby: en · mat: off
Map: Fifty Percent (Easy 10), 100cc. 4:50 left.
Standings:
1. Emz: best 95%, 1 crash, 120 stunt pts
2. liam_w810: best 78%
3. Chris_GD: best 37%, 2 crashes, 250 stunt pts
4. Tommo: best 9%, 1 crash, 60 stunt pts
5. Ryan (human): best 7%, 60 stunt pts
Events: Chris_GD: full flip + stoppy 2.0s · Chris_GD crashed at 37% (2nd crash this map)
Speakers:
- Tommo: react to Chris_GD's crash
Write 1–2 lines.

### B20-033 · lobby: ru · mat: off
Map: Abrupt (Pro 4), 220cc. 0:40 left.
Standings:
1. Den4ik: no run yet, 250 stunt pts
2. Kolyan_K750: no run yet, 250 stunt pts
3. Lexa_W810: no run yet
4. Ruslan (human): no run yet, 60 stunt pts
5. Vitalik: no run yet, 60 stunt pts
6. Zhenek: no run yet
7. player228 (human): no run yet, 120 stunt pts
8. xXx_Killer (human): no run yet
9. Тёма (human): no run yet
Events: Тёма joined
Speakers:
- Vitalik: react to Тёма joining
- Тёма (human): may say hi
Write 1–2 lines.

### B20-034 · lobby: en · mat: off
Map: Cliff (Easy 7), 325cc. 2:50 left.
Standings:
1. nate_crash: finished 0:15.28, 1 crash
2. xXTylerXx: finished 0:16.32, 8 crashes
3. liam_w810: best 82%, 8 crashes, 60 stunt pts
4. benny: best 63%, 1 crash
Events: nate_crash restarted · xXTylerXx set a new track record: 0:16.32 (old record 0:17.70)
Speakers:
- nate_crash: react to xXTylerXx's record
- liam_w810: maybe chime in
Write 1–3 lines.

### B20-035 · lobby: ru · mat: off
Map: Stairway (Medium 8), 100cc. 2:20 left.
Standings:
1. xXx_Killer (human): finished 0:51.02, 120 stunt pts
2. AndreY_C65: best 90%, 1 crash
3. Kolyan_K750: best 90%, 3 crashes
4. Lexa_W810: best 23%, 3 crashes
Events: xXx_Killer finished in 0:51.02 (personal best)
Speakers:
- Lexa_W810: react to xXx_Killer's finish
- Kolyan_K750: maybe chime in
Write 1–3 lines.

### B20-036 · lobby: ru · mat: off
Map: Blocks (Medium 6), 175cc. 2:20 left.
Standings:
1. Mishanya: no run yet
2. Roma_GD: no run yet, 250 stunt pts
3. artem_razr: no run yet
4. vovan_siemens: no run yet, 60 stunt pts
5. КоТэ (human): no run yet
Speakers:
- Roma_GD: nothing is happening; say something idle (in character)
- Mishanya: maybe answer
Write 1–3 lines.

### B20-037 · lobby: ru · mat: off
Map: Crackle (Easy 4), 175cc. 1:15 left.
Standings:
1. Temych: finished 0:29.05, 2 crashes, 120 stunt pts
2. ghost_rider (human): finished 0:29.85, 2 crashes
3. Шумахер (human): finished 0:31.88, 3 crashes
4. Serega_N73: best 96%, 1 crash, 60 stunt pts
5. Olezhka99: best 52%, 1 crash, 60 stunt pts
Events: Temych: stoppy 4.2s + double flip, 120 pts · Stunt of the Minute: Temych — stoppy 4.2s + double flip, 120 pts
Speakers:
- Temych: react to your own stunt
Write 1–2 lines.

### B20-038 · lobby: en · mat: off
Map: Ledge Hook (Medium 4), 100cc. 0:20 left.
Standings:
1. JayRazr: finished 1:01.35, 120 stunt pts
2. xXTylerXx: best 82%, 2 crashes
3. Emz: best 76%
4. benny: best 5%, 3 crashes
Events: JayRazr set a new track record: 1:01.35 (old record 1:02.30)
Speakers:
- benny: react to JayRazr's record
Write 1–2 lines.

### B20-039 · lobby: ru · mat: on
Map: Skyline 100 (Pro 2), 325cc. 4:50 left.
Standings:
1. AndreY_C65: finished 0:55.36, 8 crashes
2. Den4ik: finished 1:06.06
3. Temych: best 96%, 3 crashes, 60 stunt pts
4. Olezhka99: best 36%, 1 crash, 60 stunt pts
5. КоТэ (human): best 20%, 5 crashes, 60 stunt pts
Events: AndreY_C65: stoppy 3.2s
Speakers:
- Temych: nothing is happening; say something idle (in character)
- Olezhka99: maybe answer
Write 1–3 lines.

### B20-040 · lobby: ru · mat: off
Map: Drop Canyon (Medium 5), 220cc. 4:50 left.
Standings:
1. Olezhka99: best 72%, 1 crash, 60 stunt pts
2. MaksimKa: best 66%, 60 stunt pts
3. Lena (human): best 61%, 120 stunt pts
4. ded_moroz (human): best 31%, 8 crashes, 120 stunt pts
Events: ded_moroz restarted
Speakers:
- MaksimKa: start teasing or challenging Olezhka99 about the standings
- Olezhka99: answer back
Write 2–4 lines.

### B20-041 · lobby: en · mat: on
Map: Apex Assault (Pro 8), 175cc. 3:20 left.
Standings:
1. Chris_GD: finished 0:25.73, 3 crashes
2. mike_n73: finished 0:30.18, 1 crash
3. noobmaster (human): best 59%, 3 crashes
4. nate_crash: best 54%, 3 crashes
5. sk8r (human): best 39%, 3 crashes
6. MaxPower (human): best 26%
7. xXTylerXx: best 15%, 1 crash, 60 stunt pts
Events: Chris_GD: air 1.7s + stoppy 5.3s + full flip · mike_n73 restarted · noobmaster crashed at 21% (3rd crash this map)
Speakers:
- nate_crash: react to noobmaster's crash
Write 1–2 lines.

### B20-042 · lobby: ru · mat: off
Map: 100% Redux (Pro 1), 325cc. Results screen.
Standings:
1. KirYxa: finished 0:42.85, 250 stunt pts
2. Roma_GD: finished 0:53.31, 1 crash, 250 stunt pts
3. lolkek (human): finished 0:56.71, 1 crash, 60 stunt pts
4. IlyuhA: best 77%, 8 crashes
Events: Roma_GD: stoppy 6.4s + double flip + air 1.6s · map over. Winner: KirYxa; stunt winner: Roma_GD (250 pts)
Speakers:
- IlyuhA: react to the results (your place)
Write 1–2 lines.

### B20-043 · lobby: ru · mat: off
Map: Twin Peaks (Easy 8), 325cc. 4:50 left.
Standings:
1. Den4ik: finished 0:13.73, 3 crashes
2. КоТэ (human): finished 0:13.97, 250 stunt pts
3. StaS_X: best 40%
4. KirYxa: best 7%, 1 crash
Events: StaS_X: air 4.8s + wheelie 4.1s + triple flip · КоТэ finished in 0:13.97 and took the lead from Den4ik
Speakers:
- Den4ik: react to КоТэ's finish
- Den4ik: you just lost the lead; respond
- КоТэ (human): may answer
Write 1–4 lines.

### B20-044 · lobby: ru · mat: off
Map: Bumps (Medium 7), 175cc. 2:50 left.
Standings:
1. Belka (human): finished 0:34.77, 5 crashes
2. Gosha_PRO: finished 0:38.25
3. vovan_siemens: best 71%, 1 crash, 60 stunt pts
4. Мотобайкер (human): best 6%, 3 crashes, 250 stunt pts
Events: vovan_siemens crashed at 65% · Belka crashed at 66% · vovan_siemens crashed at 71% (1st crash this map)
Speakers:
- vovan_siemens: react to your own crash
Write 1–2 lines.

### B20-045 · lobby: ru · mat: on
Map: Vortex Bowl (Pro 4), 220cc. 4:00 left.
Standings:
1. Kolyan_K750: best 97%, 1 crash, 60 stunt pts
2. Kostya (human): best 60%, 1 crash
3. Lexa_W810: best 33%, 1 crash
4. Katyusha_moto: best 17%, 8 crashes, 120 stunt pts
5. Igor2010 (human): no run yet
Events: Lexa_W810 restarted · Igor2010 joined
Speakers:
- Katyusha_moto: react to Igor2010 joining
Write 1–2 lines.

### B20-046 · lobby: ru · mat: off
Map: Drop Canyon (Medium 5), 100cc. 1:15 left.
Standings:
1. Gosha_PRO: finished 0:26.83, 1 crash, 60 stunt pts
2. DimON: best 33%, 1 crash
3. player228 (human): best 17%, 2 crashes, 120 stunt pts
Events: player228 crashed at 11% (2nd crash this map)
Speakers:
- DimON: react to player228's crash
- Gosha_PRO: maybe chime in
Write 1–3 lines.

### B20-047 · lobby: ru · mat: off
Map: Spikeholes (Medium 2), 175cc. 4:00 left.
Standings:
1. DimON: no run yet
2. Gosha_PRO: no run yet
3. Sanya (human): no run yet
Events: new map: Spikeholes (Medium 2, 175cc)
Speakers:
- DimON: react to the new map
- Gosha_PRO: react to the new map
Write 1–3 lines.

### B20-048 · lobby: ru · mat: on
Map: Razor Ridge (Medium 7), 325cc. 1:40 left.
Standings:
1. Zhenek: best 92%, 3 crashes, 250 stunt pts
2. Pashok: best 76%
3. MaksimKa: best 70%, 8 crashes, 60 stunt pts
4. AndreY_C65: best 48%, 3 crashes, 120 stunt pts
5. Шумахер (human): no run yet
Events: Pashok crashed at 70% · AndreY_C65: triple flip + stoppy 4.2s · Шумахер joined
Speakers:
- MaksimKa: react to Шумахер joining
Write 1–2 lines.

### B20-049 · lobby: en · mat: on
Map: Pillar (Medium 9), 220cc. 4:50 left.
Standings:
1. Finn (human): finished 0:43.19, 2 crashes
2. Emz: best 90%, 8 crashes
3. liam_w810: best 62%, 5 crashes
4. Chris_GD: best 45%, 8 crashes
5. mike_n73: best 39%, 1 crash, 120 stunt pts
6. benny: best 23%, 2 crashes, 60 stunt pts
Events: liam_w810: double flip + full flip · Chris_GD: air 5.8s · Finn crashed at 93% (2nd crash this map)
Speakers:
- Emz: react to Finn's crash
- mike_n73: maybe chime in
Write 1–3 lines.

### B20-050 · lobby: ru · mat: on
Map: Abrupt (Pro 4), 220cc. Results screen.
Standings:
1. MaksimKa: finished 0:31.99
2. Vitalik: finished 0:36.32, 250 stunt pts
3. andrew (human): finished 0:43.90, 120 stunt pts
4. Belka (human): finished 0:45.35, 3 crashes
5. Olezhka99: best 41%, 8 crashes, 120 stunt pts
Events: map over. Winner: MaksimKa; stunt winner: Vitalik (250 pts)
Speakers:
- Vitalik: react to the results (your place)
- MaksimKa: react to the results (your place)
Write 1–3 lines.

### B20-051 · lobby: en · mat: off
Map: Cliff (Easy 7), 100cc. 2:00 left.
Standings:
1. Emz: no run yet
2. benny: no run yet
3. mike_n73: no run yet
4. nate_crash: no run yet
Events: new map: Cliff (Easy 7, 100cc)
Speakers:
- mike_n73: react to the new map
Write 1–3 lines.

### B20-052 · lobby: ru · mat: off
Map: Trenches (Medium 10), 100cc. 2:20 left.
Standings:
1. Gosha_PRO: finished 0:54.52, 5 crashes
2. Мотобайкер (human): best 63%, 4 crashes
3. Vasyan (human): best 60%, 1 crash
4. Mishanya: best 12%, 1 crash
5. MaksimKa: best 8%, 5 crashes, 60 stunt pts
6. ghost_rider (human): best 5%, 3 crashes, 250 stunt pts
Events: Gosha_PRO: full flip + stoppy 6.3s + stoppy 4.3s · Gosha_PRO restarted · Мотобайкер crashed at 47% (4th crash this map)
Speakers:
- MaksimKa: react to Мотобайкер's crash
Write 1–2 lines.

### B20-053 · lobby: en · mat: on
Map: Seventy Five (Medium 1), 175cc. 3:20 left.
Standings:
1. nate_crash: finished 0:48.59, 120 stunt pts
2. kev_modz: best 97%, 120 stunt pts
3. benny: best 59%, 1 crash
Events: benny crashed at 26% (1st crash this map)
Speakers:
- nate_crash: react to benny's crash
- kev_modz: maybe chime in
Write 1–3 lines.

### B20-054 · lobby: ru · mat: on
Map: Seventy Five (Medium 1), 220cc. 0:20 left.
Standings:
1. Ruslan (human): finished 0:32.88, 1 crash, 250 stunt pts
2. Mishanya: finished 0:35.13, 1 crash, 60 stunt pts
3. AndreY_C65: best 69%, 5 crashes
4. Olezhka99: best 62%, 8 crashes, 60 stunt pts
5. Mops (human): best 49%, 250 stunt pts
6. nastya_e398: best 14%, 3 crashes
Speakers:
- Ruslan (human): write first: off-topic: school, homework, his phone, it is late
- Mishanya: reply to Ruslan
Write 2–4 lines.

### B20-055 · lobby: ru · mat: on
Map: Shorty (Easy 2), 100cc. 4:00 left.
Standings:
1. Pashok: finished 0:22.91, 8 crashes
2. Gosha_PRO: finished 0:25.54, 2 crashes
3. MaksimKa: finished 0:26.91, 1 crash
4. nastya_e398: best 81%, 3 crashes, 250 stunt pts
5. Den4ik: best 62%, 1 crash
6. Vasyan (human): best 53%, 1 crash
Speakers:
- Vasyan (human): write first: off-topic: school, homework, his phone, it is late
- Den4ik: reply to Vasyan
- MaksimKa: maybe chime in
Write 2–5 lines.

### B20-056 · lobby: ru · mat: off
Map: Blocks (Medium 6), 175cc. 3:20 left.
Standings:
1. Katyusha_moto: best 86%, 1 crash
2. Vasyan (human): best 66%, 120 stunt pts
3. Serega_N73: best 65%, 120 stunt pts
4. MaksimKa: best 62%, 1 crash
5. StaS_X: best 49%, 120 stunt pts
6. Zhenek: best 47%, 120 stunt pts
7. Dark_Knight (human): best 30%, 120 stunt pts
Events: Dark_Knight crashed at 87% · Serega_N73: stoppy 2.3s + stoppy 3.7s + full flip, 120 pts
Speakers:
- MaksimKa: react to Serega_N73's stunt
- Zhenek: maybe chime in
Write 1–3 lines.

### B20-057 · lobby: ru · mat: off
Map: Hole (Easy 8), 220cc. 4:00 left.
Standings:
1. NikitoS: finished 0:26.57, 130 stunt pts
2. Roma_GD: best 56%, 60 stunt pts
3. Katyusha_moto: best 50%, 5 crashes
4. Temych: best 25%, 250 stunt pts
Events: NikitoS: stoppy 3.5s + stoppy 6.0s + air 1.2s, 130 pts
Speakers:
- Temych: react to NikitoS's stunt
- NikitoS: maybe chime in
Write 1–3 lines.

### B20-058 · lobby: en · mat: off
Map: Floorboards (Pro 1), 100cc. 1:40 left.
Standings:
1. JayRazr: best 95%
2. Chris_GD: best 83%, 3 crashes, 250 stunt pts
3. zoe (human): best 68%, 1 crash, 250 stunt pts
4. kev_modz: best 29%, 60 stunt pts
5. DanTheMan: best 22%, 2 crashes, 250 stunt pts
6. nate_crash: best 6%, 1 crash, 250 stunt pts
Events: JayRazr crashed at 19%
Speakers:
- kev_modz: lull: bring up mods, track packs, skins, editors or phones
- DanTheMan: answer
Write 1–3 lines.

### B20-059 · lobby: ru · mat: off
Map: Intense (Pro 7), 325cc. 4:00 left.
Standings:
1. DimON: no run yet
2. Katyusha_moto: no run yet
3. Mops (human): no run yet
4. Pashok: no run yet
5. Roma_GD: no run yet
6. ghost_rider (human): no run yet
7. nastya_e398: no run yet
Events: new map: Intense (Pro 7, 325cc)
Speakers:
- Pashok: react to the new map
- nastya_e398: react to the new map
Write 1–3 lines.

### B20-060 · lobby: ru · mat: off
Map: Hole (Easy 8), 175cc. 1:00 left.
Standings:
1. Vitalik: best 83%
2. Dark_Knight (human): best 63%, 250 stunt pts
3. lolkek (human): best 31%, 120 stunt pts
4. SaNeK_2007: best 11%, 5 crashes
5. AndreY_C65: best 8%, 120 stunt pts
Events: 60 seconds left
Speakers:
- AndreY_C65: react to time running out
Write 1–2 lines.

## Output format

Reply with **one fenced code block** of JSON lines, one message per line, in situation order:

```jsonl
{"s": "B20-001", "who": "Kolyan_K750", "text": "ахахаха опять на 61%)))"}
{"s": "B20-001", "who": "DimON", "text": "шея как у жирафа уже"}
{"s": "B20-002", "who": "Vasyan", "text": "как прыгать на этой яме??"}
{"s": "B20-002", "who": "Lexa_W810", "text": "газ держи и назад наклон", "mat": false}
```

- `s` is the situation id, `who` the speaker exactly as listed, `text` the message.
- Add `"mat": true` on any line with profanity (only possible in `mat: on` situations).
- Cover **every** situation, 1–4 lines each (the hint says how many). No commentary outside the
  code block.
- If you run out of space, stop after a complete situation; I will reply "continue" and you
  carry on from the next situation id, in the same format.
