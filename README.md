# 🎯 @JimsPerfectBar Darts & Pool

A free darts scoring app for iPhone, iPad and laptop. It runs in the web browser, needs no app store, and the whole app is one file: `index.html`.

Score games by keypad, by tapping the board, or let a camera score the darts for you. It also has a caller voice, checkout help, stats and heat maps, all in Jim's Bar red, gold and black.

It also keeps score at **pool** (spots and stripes): pick **Darts** or **Pool** on the front screen. There's **blackjack** against the House for up to five phones, and a **🍺 button** to ask the bar for a drink.

---

## Works offline
Once you've opened the app on a device with internet, it keeps a copy, so it opens and plays without Wi-Fi (handy in the garage or a pub with no signal). When you're online it always fetches the latest version first, so updates still arrive straight away.

## TV scoreboard
Show the game big on a smart TV, laptop, Fire TV, or a spare tablet, while you keep scoring on your phone or iPad. It follows the game live in every game mode: scores, the darts in the current visit, the next player's finish, the caller's words in big letters ("One hundred and eighty", "Game shot") and a winner banner.

**Link a TV (any device with a web browser and internet)**
- Quickest: scan the QR code on the TV's waiting screen with the iPhone/iPad camera. The app opens already linked. (It opens in Safari; if you score from the Home Screen app, type the code instead.)
1. On the TV's browser (or laptop/tablet) open **https://bezoon5.github.io/JimsBarDartsScoringApp/tv.html** — it shows a 6-digit code. (This is a small separate page written for TV browsers such as Hisense VIDAA, Samsung and LG; the old ...?tv address still works and jumps to it.) The bottom line shows whether each relay is connected (✓).
2. On the phone or iPad that's scoring, tap the **TV button** (top left of the home screen), type the code and tap **Link**.

Both devices remember the code, so next time just open the TV page and start a game. The dot on the button turns green when it's sending. A TV that's opened mid-game catches up straight away. Only names and scores are sent, through free public relays (HiveMQ, EMQX and Eclipse, all at once so one being down doesn't matter) under the code. Some work or public Wi-Fi networks block relays; home Wi-Fi and mobile data are normally fine.

**Broadcast view (X01)**
- A TV-style scoreboard: each player's sets, legs and score, the thrower highlighted with darts-left markers, averages and last visit.
- Celebrations (2.24): a treble 20 or a bull (25 or 50) gets a quick flourish on the TV and the scorer, a visit of 100 or more gets a big one, and a checkout with all three darts is tagged *Three-dart finish*. The caller joins in.
- The dartboard shows where each dart in the visit landed (exact with the camera, the right bed with the keypad).
- Checkout help (2.18): the finish needed at the start of the visit (e.g. T20 · T19 · D12), each dart ticked off as it hits, the best route from what's left, and the next target glowing on the board.
- Animations for 180s, ton-plus visits, busts and game shots (with a big ton-plus checkout flash and confetti for sets and matches). Busts get a red flash, the darts crossed out and a caller line ("Too many. Still 32"); game shots show the darts one by one with a caller line ("Double tops", "The Big Fish").
- At the end of a match, each player's heat map after the match statistics.
- A head-to-head stats panel after every leg and at the end of the match: legs, sets, averages, 180s, 140+, 100+, checkout % and highest checkout.

**Caller voice on the TV**
- In **Settings** (the gear tab), or on the TV scoreboard screen, choose where the caller plays: **This device**, **TV** or **Both**.
- TV browsers only allow sound after a button press, so press **OK** on the remote once when the scoreboard is showing (the scorer shows whether the TV voice is ready).
- The TV tells the scorer whether its voice is ready. If the TV's browser can't speak, or its sound isn't on yet, the caller keeps playing on the phone or iPad.

**Other ways**
- **Same device:** on a laptop on HDMI, or an iPad with Stage Manager or Split View, use **Open TV window here** in the same screen.
- **Live board on the TV:** with the scoring camera on, the TV can show the live board beside the scores, straightened so 20 is at 12 o'clock however the camera is mounted. In Link a TV choose **Side by side** (board left, scores right), **Big board** (board fills the screen, scores top right) or **Scores only**. The video goes straight from the phone to the TV and works best on the same Wi-Fi; TV browsers that can't play live video keep the normal scoreboard. Each dart the camera scores is marked on the live board with a numbered dot and its score, and its bed (single, double, treble or bull) flashes as it lands and stays lit until the darts come out, so a wrong or phantom score is easy to spot.
- **AirPlay or a cable:** an iPhone or iPad can only *mirror* its screen. Turn it sideways: the game screen switches to a big scoreboard on the left and the keypad on the right.
- The old same-device-only window couldn't work on iPhone (Safari pauses tabs you aren't looking at) or from the Home Screen app (it opens Safari, which can't see the app). Linking with a code fixes both.

## Pool (2.11)
Tap **Pool** on the front screen (or **Switch to pool** on the darts Play tab). Darts and pool share the same players, settings, TV link and backup.

- **Rules:** pub rules by default (after a foul the other player gets **two shots**), or **ball in hand**.
- **Who breaks:** take turns, winner breaks, or loser breaks. At the start, pick who breaks or toss a coin.
- **Match:** a race to 1–21 frames, optionally in sets (first to 2–9 sets). **Handicap** lets a side start a frame or more up. **Doubles** puts two players on a side.
- **Scoring a frame:** tap **Frame to …**, then how it was won: potted the 8, **break and dish**, the other side lost on the 8 (potted it early or fouled the black), or a concession. Tick **clean sweep** when the loser didn't pot one of theirs.
- **Ball tracker (optional):** say who's on spots, then tap balls as they go down. It shows what each side has left and fills in clean sweeps for you.
- **Foul** button: logs the foul and calls "Foul. Two shots, Sam." **Undo** takes back the last frame or foul.
- **Caller:** "Dave to break", "Frame, Dave. Dave leads, two frames to one", "Match ball", "Break and dish!", "Frame and the match".
- **TV:** a pool scoreboard with frames, sets, who's breaking, spots/stripes and the balls each side has left, plus animations for frames, sets, dishes and fouls.
- **Stats** (Pool › Stats): matches won, frame win %, won when breaking, dishes, clean sweeps, longest run, fouls, lost on the 8, head to head, and recent matches.

## Blackjack (3.3)
Tap **Blackjack** on the front screen. You play against the dealer (the House), with play chips only.

- **Open a table** on one device, such as the bar's iPad. That device is the dealer, so keep the app open on it. It shows a QR code and a 4-letter code.
- **Join from a phone:** scan the QR code, or open Blackjack in the app and type the code, then pick a name. Up to five players, nothing to install. Players can also sit down on the dealer's device with **Play on this device**, so one person can play alone.
- **Rules:** six decks, the dealer stands on every 17, blackjack pays 3 to 2, double on any first two cards, and pairs (or any two tens) can be split once. Split aces get one card each. No insurance.
- **Chips:** everyone starts with 1,000. Run out and the House lends you 500.
- **Nobody holds up the table:** the cards are dealt once everyone has bet, or 25 seconds after the first bet. A player has 40 seconds for each move, then stands. A phone that locks or loses signal is shown as away, and picks up its seat when it comes back.
- **TV:** with a TV linked, the table shows on the big screen in the style of televised poker: a graphic for each player with their cards, chips, last move and chance of winning, the House and the player to act in the middle, and a clock on each move. A QR code to join stays up while there's a free seat.
- **Face down until your turn:** you always see your own cards on your phone. On the TV and everyone else's screens they are turned over when your turn comes, or at once for a blackjack.
- The dealer's face-down card never leaves the dealer's device until it is turned over.

## The 🍺 button (3.3)
On the front screen, and floating on every other screen. Drag it if it's in the way; each screen remembers where you left it.

- Pick a drink, how many, a name and a note, then **Ask the bar**. The order pops up with a bell on the bar's device whatever screen it is on, and on the linked TV. **On its way** or **Not now** goes back to the phone that asked.
- **Bar set-up** (in the drinks box) has the bar's QR code and 4-letter code. Phones that scan it, or that joined a blackjack table there, send their orders to that bar. Turn on **Ring this device** on each phone or iPad that should get orders.
- **Ping a phone when the app is closed:** a web page can't ring a phone by itself when it isn't open, so this uses the free [ntfy](https://ntfy.sh) alerts app. Turn it on in Bar set-up and follow the three steps there.

## Features

### Game modes
- **X01**: 501, 301 or any custom starting score. Double out on or off, 1–8 players. Play "first to" any number of legs, or turn on **Sets** for a sets match (e.g. first to 3 sets, each set first to 3 legs). The throw alternates by leg, and by set (the player who threw first in a set goes second in the next); the caller announces "Game shot, and the set", and the TV shows the set and leg.
- **Killer**: 2–8 players. Throw for your number, hit it to become a killer, then knock out everyone else.
  - Lives and points-to-killer are adjustable (default 3 / 3).
  - Numbers can be thrown for (other hand) or assigned at random.
  - Optional rules: suicide (own number costs a life), lose killer status when hit, doubles and trebles take 2 and 3 lives.
- **Cricket**: 1–8 players. Close 20, 19, 18, 17, 16, 15 and the bull with three marks each (single 1, double 2, treble 3; 25 is 1 mark, bull 2). Once you've closed a number, more hits score its value while anyone else still has it open. First to close everything with at least as many points as everyone else wins.
  - Scoring: **Standard**, **Cut-throat** (points go to the players who haven't closed it, lowest score wins) or **No points** (first to close all seven wins).
  - The scoreboard shows ╱ ✕ Ⓧ marks; the keypad rings the numbers you still need to close.
- **Around the Clock**: hit 1 to 20 in order; single, double or treble all count. First to finish wins. Options: finish on the bull, and doubles/trebles skip ahead 2/3. Good solo practice too.
- **Shanghai**: round 1 aim for 1s, round 2 for 2s, and so on (7, 9 or 20 rounds). Only that number scores, doubles ×2 and trebles ×3. A single, double and treble of the number in one visit is a **Shanghai** and wins outright (can be turned off). Most points at the end wins; ties are shared.
- **Knockout**: 3–16 players in a draw, played as X01 or Cricket matches. Winners go through, byes fill round 1 when the numbers don't divide, and the final can be one leg longer. The draw shows on the phone and on the TV, and the caller announces who goes through and the champion.
- **League night** (2.18): pick **League** under Knockout & League. Everyone plays everyone (once, or home and away). The app picks the next match so nobody waits too long (or tap *Play a different match* if someone isn't ready) and keeps the table: 2 points a win, then legs won minus legs lost. The table shows on the phone and on the TV.
- **Bob's 27** (2.10): start on 27 and aim at double 1, double 2… up to double 20 (optional bull round). Each double hit adds its value; miss all three and its value comes off. Highest score wins.
- **Halve-It** (2.10): targets 15, 16, any double, 17, 18, any treble, 19, 20 and the bull. Darts on the target score their value; miss the target with all three and your score is halved.
- **Count-Up** (2.10): every dart counts, over 8, 10 or 20 rounds. Highest total wins.
- **Share the app** (2.10.1): Settings › Backup and sharing shows a QR code other players can scan to open the scorer on their own phone (made on the device, so it works offline), plus a **Share link** button. The TV's waiting screen QR also opens the scorer, already linked.
- **Match history** (2.10): the Stats tab lists every finished game for the chosen player. Tap one for a match report (legs, sets, average, first 9, 180s, 140+, 100+, checkout %, high out, best leg) and tap **Share** to send it by message, WhatsApp or email.
- **CSV export and import** (2.10): in Settings › Backup and sharing, **Export CSV** saves your stats for Excel, Numbers or Google Sheets, and **Import CSV** adds them back on this or another device (never doubling anything up).
- **Stats for Around the Clock and Killer** (2.7): Clock shows darts to finish, hit %, finished % and win %; Killer shows darts to become a killer, lives taken, players knocked out, own-number lives lost and finishing place.
- **Stats for Cricket and Shanghai**: the Stats tab has Cricket (MPR, marks and points per game, 5+/7+/9-mark visits, bull marks, quickest win) and Shanghai (score, target hit %, round score, trebles/doubles on target, Shanghais), with heat map and trend.
- All game modes work with the keypad, the board picture and the camera, with undo and tap-to-correct.
- The games are listed one under another with X01 and Killer at the top, as the most played.
- **Practice**: aim at T20, T19, T18, any 20, any 19, bull, D20, D16, any double, or free throw. Tracks hit rate and average.

### Scoring
- **Keypad** split into clear bands: cream **singles**, gold **doubles**, red **trebles**, plus Miss, 25 and Bull.
- **Board**: tap where the dart landed on a dartboard picture. On phones the first tap zooms in for accuracy.
- **Camera**: auto-scoring (see below).
- **Corrections**: tap any dart in the current or last visit, then tap the right score. Undo removes the last dart, and Next Player records any darts you didn't enter as misses.

### Checkouts
- Suggested finish for every score up to 170, based on the darts you have left, e.g. *T20 · T20 · Bull*.
- A set-up shot when there's no finish this visit.
- A full checkout chart from 170 down to 2.

### Caller voice
Uses the device's built-in speech.
- Calls each dart: "treble twenty", "double top", "bullseye".
- Calls the visit total, with a drawn-out **"One hundred… and eighty!"**
- Calls the classic finishes and specials: **The Big Fish** (170), **The Little Fish** (130), **Shanghai**, **Champagne finish**, **Out of the madhouse** (D1), **Double tops**, **Heinz 57**, **Bed and breakfast**, **Champagne breakfast**.
- Announces "*Name*, you require 121", game shot, and the Killer events.
- Mute with the speaker button in the game screen. "Call every dart" can be switched off in game settings.

### Stats and heat maps
- PPR (3-dart average), first 9 PPR, checkout %, average and highest checkout, best leg, win %.
- 60+ / 100+ / 140+ / 180 counts.
- Filters for the recent 10 / 100 / 1000 / all legs, and by 501, 301 or practice.
- Heat map and PPR trend chart for each player.
- Every finished match has a **Heat map** button showing where each player's darts landed in that match.
- Everything is saved on the device. Nothing is uploaded anywhere.

### Title screen and music
- Illustrated dartboard title screen with the theme tune *The Mountain*.
- The music loops through the menus and stops when a game starts. Tap ♪ to mute it.

---

## Camera auto-scoring

One camera watches the board, spots each new dart and scores it.

**Setup**
1. Mount the camera **30–60 cm from the board**. Off to one side and low down works best, but **overhead looking down** also works now. It must not move once it's set. Clamping it to a light ring on the board (e.g. a Mission Torus with a SmallRig clamp arm) works well: the app now copes with the small nudge the camera gets every time a dart hits.
2. Light the board steadily and evenly (an LED ring light is ideal) and keep window daylight out.
3. In a game, tap the **camera icon**, then **calibrate**. Tap the outer edge of the double ring at 20, 6, 3 and 11, then the bull and 4 more points. Drag any point to fine-tune, and aim for an *Excellent* or *Good* score. The 9 points also let the app measure and correct the lens bend of close-up and wide-angle webcams. The app then **snaps to the board**: it lines the calibration up with the red and green trebles and doubles it can see, so the result doesn't depend on how precisely you tapped (tap **Snap to board** to run it again after dragging points).
4. **Teach accuracy (once):** tap **Expand → Teach accuracy**. Push a dart into each target shown (e.g. *T20*), at the angle a thrown dart sits, and step out of view. The camera checks by itself, or tap **Check**. It shows what it saw and how far off it was:
   - **Recheck** looks again (use it if your hand was in the way or the reading looks wrong),
   - **Next** keeps the reading and moves on once you pull the dart,
   - **Skip** leaves a target out, **Back** redoes the previous one,
   - **Finish** (after 3 or more) saves the correction. It is only kept if it actually improves accuracy.
5. Play. The camera shrinks to a small live strip. **Expand** gives the big view, **Recal** recalibrates.

**While playing**
- **Pulling darts:** the app moves to the next player when you pull your darts, by checking that the spots where your darts were look as they did before they landed. You shouldn't need to tap **Done**.
- **Changing a dart** (3.0): the three dart boxes are about twice the size, and the finish is spelled out in big boxes that follow every correction. Tap a dart, at any point in the visit or after all three, and a panel opens on that visit: tap the right bed (the dart's number and its neighbours are laid out as on the board) or use the keypad, fix the other darts too, then Done. "Not a dart: remove" takes out a phantom, "Fix last visit" and "Earlier" reach older visits after the next player has thrown, and Undo straight after a change takes the change back. The panel stays on the dart you picked even if the camera scores another one meanwhile.
- **Close calls** (2.26): if a dart lands within a few mm of a wire (beside a treble or double, between two neighbouring numbers, or at the bull), the camera scores its best guess straight away and a card at the bottom of the scoreboard offers the bed next door, with a zoomed picture of the tip and the wire marked. Tap to switch, or say it ("twenty", "treble"). Do nothing and the score stays: the card goes with the next dart, and the ones you left come back one by one once the visit is in (3.0.1), until the darts come out or on Next. It only asks when the answer would change the game, and asks less in parts of the board where your answers show it has been right. Choose Often, Normal or Never in Settings.
- **Finer alignment** (3.0.1): calibrating now measures where the coloured rings and the number wires really are, at a few hundred places round the board, together with the ring sizes of your own board (many have trebles and doubles 9 to 10 mm wide, not the official 8). While you play it checks again on the empty board now and then and lines itself up. The tip of a dart is read from the full-size picture, along the steel point to its very end. Learning from corrections starts afresh once, as the old ones made up for tips read short.
- **Past players:** stats are saved on this device under each player's name. Removing someone from the list never deletes their stats; they appear under **Tap to add** (with legs played and average) and one tap adds them back. Names match regardless of capitals or extra spaces.
- **Nicknames** (2.9): in Settings › Players and nicknames, link the names someone plays under (e.g. Dad, Daddy, Dr Mark → Mark). Their past games merge, and future games under any of those names count towards the one player, while the name typed still shows in the game and on the TV. Unlinking a nickname makes new games under it count separately again; already-merged games stay merged. Players can also be renamed there.
- **Past players** (2.9): on the players step, tap a past player's name under *Tap to add* to put them in; the × takes them out.
- **Game pictures** (2.9): each game in the list has a small icon.
- **Settings tab** (2.8, the gear beside Checkouts): one page for the caller (on/off, every dart, voice, where it plays, volumes), the TV link, how you enter darts (keypad or board picture, board zoom, voice scoring), stats backup and restore, and the version with a *Check for update* button. Pick the caller's voice, and set caller and music volume separately (music now defaults a little quieter, and the volume works on iPhone/iPad too).
- **Back up stats:** in Settings, **Back up** saves a file (to Files on iPad); **Restore** reads it back on this or another device. Restoring only adds games that aren't already there, so doing it twice is safe.
- **Handicaps (X01):** turn on *Handicap* on the players step and pick a start score and a finish for each name (e.g. 201 and singles out for the kids, 501 and double out for the adults). The TV shows each player's start.
- **Bull-off (X01):** turn on *Bull-off* and each player throws one dart at the bull; closest throws first (ties throw again). Exact distances with the camera or the board picture; from the keypad Bull beats 25 beats the rest. Shown on the TV.
- **Head to head:** with two players the setup screen shows their all-time record (matches, legs, averages), and the TV shows a head-to-head panel before the first dart.
- **Voice scoring (optional):** tap the microphone on the game screen and say the darts: "treble twenty", "double top", "bull", "miss", several at once, or in X01 a visit total like "one hundred and forty". "Next" and "undo" work too. It ignores the caller's voice, and the keypad, board and camera keep working.
- **Update banner:** when a new version is published, a banner offers to update (tap it and the app reloads; a game in progress is saved). It never covers the game screen. The TV scoreboard updates itself between games. The version is shown at the bottom of the Stats tab.
- **Backup reminder:** about once a month, if you've played at least 5 games since your last backup, a gentle note on the Play screen offers **Back up** or **Later** (which waits a week). It never appears during a game.
- **Sideways:** turn an iPad or laptop window landscape and the game screen puts the scoreboard on the left and the keypad on the right.
- **Screen stays on:** during a game the screen won't auto-lock (iPadOS 16.4+ and most browsers).
- **Throwing order:** on the Play screen, hold a player's name (or grab the numbered handle) and slide it up or down.
- **Mistakes:** any dart can be corrected by tapping it, then tapping the right score. After you pull your darts the last visit stays on screen and can still be fixed until the next dart lands.
- **Moving things:** redo calibration and teach mode if the camera or board moves.

**How detection got better (this version)**
- **Fix a dart on the picture** (2.20): if the camera read a dart wrong, drag its dot on the camera picture to where the dart really is (or tap the dot, then tap the right spot). The app rescores it and learns from the exact spot. Two darts that land touching are counted as two.
- **TV replay and double zoom** (2.20): after a 180, a checkout or a dart right on a wire, the board video on the TV plays the last couple of seconds again, slowed down and zoomed in, then marks the darts. When a player is left on a single double (40, 32, 16 or the bull), the TV board video eases in on that double.
- **Live stats and finish banner** (2.21): each player's average, best visit and checkout % sit under their name on the TV and the scoring screen, and flash when they change. When a player is on a finish, the TV shows a slim "Requires 87" banner with the route.
- **Leg and set graphic** (2.21): after the game shot, the TV shows "Leg to …" with each player's darts, average and heat map for that leg, then the match stats. The game shot box on the phone or iPad shows the same heat maps.
- **Clear next player** (2.21): once a visit is in (three darts, a bust or the darts pulled), the strip shows it as done with a bar saying who throws next. The last visit can still be tapped to fix until the next dart, with or without the camera. While the camera waits for darts to come out, Next means "darts out", never three misses for the next player.
- **Auto re-calibrate** (2.21): if the board or camera gets knocked, the camera spots the slide, checks it twice on an empty board, moves the calibration with it and lines the rings up again by itself. If it can't be sure, the "Camera has moved" box asks as before.
- **Leg, set and match calls, and break of throw** (2.22): the caller says which leg or set was won ("Game shot, and the second leg"). In two-player X01, a leg won by the player who didn't throw first is called as a break of throw. The TV shows it on the game shot graphic and in that player's score box until the next dart.
- **Rows game screen** (4.1): a game screen with its own look (the standard one until 4.12). The score sits in the middle of a dartboard that lights up the beds hit and the one to aim for, and the keypad has one row per number, with single, double and treble side by side, so every dart is one tap. Scores that would bust fade but still work. *Done* is part of the Next button, a big X clears the visit on show (Undo brings it back), and the camera cards keep off the keys, the scores and the dart boxes. The TV shows the same dartboard, except beside the live board video. The earlier screen is still there: Settings, Scoring, Game screen, *Classic*. Since 4.1.1 the dartboard is smaller and the keys bigger. It keeps to red, gold, black and cream.
- **Shorter Settings page** (4.3): the first page has the caller, its volume and voice scoring, then one row for each group: caller, scoring and camera, TV, players, backup and sharing, and about. Each row says what is chosen now; tap it to open the group. With pool chosen, the darts settings are left out.
- **Remote play** (4.2): *Online* on the players step, for X01. One of you gives the other the 8-character code (or sends it as a link), and it works between the two darts apps too. The host's rules are used. Each device scores its own player by keypad, voice or camera, the scores and the caller follow at both ends, and each of you can link your own TV. Only you can undo or change your own darts. If the connection drops, the match waits and catches up; after closing the app, *Resume* carries on.
- **Computer opponent** (4.0): *Computer* on the players step adds one, from *Beginner* (25 average) to *Pro* (95), or *My own average*, which plays at the average of your last X01 legs once you have finished 3. It aims at what a player would aim at and misses by a realistic amount, and its darts land on the TV board. It plays X01, Cricket, Killer and the other games. *Next* hurries it up, and *Undo* goes back to your own last dart. It is left out of the stats of people and of the monthly table.
- **Player profiles** (4.0): tap the round button beside a name to add a photo, a walk-on name, or both. Both are optional. If anyone playing has one, the players are introduced on the TV and the scoring screen before the match (*Skip*, or the first dart, goes straight to the game). A rematch has no walk-ons, and *Walk-ons* in Settings turns them off.
- **Badges** (4.0): 25 of them, such as first 180, first ton-plus finish and winning streaks. They are worked out from the games already saved, appear on the match over card and the TV, and are listed on the *Stats* tab.
- **Monthly table** (4.0): on the *Stats* tab. Each game against other people gives 1 point for playing and 2 more for a win. *Show it on the TV* puts it on a linked TV.
- **Join by QR code** (3.10): on the players step tap *QR code*. Friends scan it, type a name on their own phone and appear in the player list, until the game starts. Both devices need internet. Names pass through the same free relays as the TV, under a random code that is new each time the app is opened, and are not kept there.
- **Rematch** (3.10): one tap on the last game shot or the match over card plays again with the same players and rules, and the next player throws first. The other games' *Rematch* and *Same numbers* do the same.
- **Handicaps** (3.10): now on the players step, for X01 and X01 knockouts and leagues. Each player has a start score and a finish (double out or singles out). *Kid* sets both: about 40% of the start, and any finish. *Set fair starts* uses each player's last 30 legs (at least 3) to give everyone about the same number of visits. Choices are remembered by name.
- **Personal bests** (3.10): in X01, the TV, the caller and the scoring screen celebrate a player's best visit, best finish and best match average, once they have a few games behind them. Finishes on a single are compared only with each other, and averages only with matches from the same start and finish.
- **Visit check by voice** (3.10.1): with the visit check open, saying "yes", "OK" or "correct" ticks it off, like tapping ✓. In 3.9 and 3.10 that stopped with an error and left the card up.
- **Learning from every dart, and a check as the darts come out** (4.5): the camera now learns from the darts you leave as they are, not only the ones you fix (an untouched dart counts for half, and only one near a wire says anything), and it only adjusts while that has been putting darts in the right beds. Close calls are asked more in spots where it has been wrong and less where it keeps getting beds right near the wires. If a small dart-shaped piece shows beside a dart already in the board, the app remembers it, and once the board is empty again the card offers the bed it was in: a dart whose point was behind another one's flight, or a third dart tight beside another that was counted as a miss. Nothing changes without a tap (Detection settings, *Double-check as the darts come out*, to turn it off).
- **Whose throw** (4.6): on the Rows screen a bar across the top names the player throwing and counts down their darts, the other scores step back, and the last player's darts fade once their turn is over. The keypad has the evens from 20 to 2 on the left and the odds from 19 to 1 on the right.
- **Self-test of what the camera learned** (4.7): each time the camera learns something, the app scores its last 100 saved darts again, with what it has learned and without. They are the ones you put right and the ones near a wire it had right. What it learned is only used if it gets more of them right; if not, it is set aside and tested again with the next dart. Detection settings shows the last result.
- **Shorter Stats and players pages, bigger set-up and Killer on an iPad** (4.9): Stats has four tabs. *Averages* shows the nine main numbers as big tiles with the heat map or trend under them, drop-downs for the game, how many to count and the start score, and *All the numbers* opens the full tables; *Table*, *Badges* and *Matches* have the rest. On the players step, past players are names to tap, with four buttons for a new name, the QR code, the computer and online play. On an iPad the set-up pages use the width of the screen, and Killer gives each of up to four players a full-width card.
- **Board game screen** (4.10): the standard game screen since 4.12: one big dartboard instead of a keypad. Tap the single, double or treble, or anywhere outside the board for a miss; the double, treble and bull rings are a little wider than on a real board, and a touch just beside one still counts. It has the colours of a real dartboard in every colour scheme (4.11). Press and slide to fine-tune (the bed is named above your finger), and the score goes in when you let go. The section recorded flashes and stays lit until the next player's first dart, so a wrong one is easy to spot. It shows the darts of the visit, the bed to aim for, and fades scores that would bust. To put a camera dart right, tap its box: the three likeliest beds are offered as buttons and marked on the board (4.11), or tap anywhere else on the board. Choose it under Settings, Scoring, Game screen, or switch between the keypad and the board with the button at the top left of the game. It replaces the small *Board picture*, which is still there with *Classic*.
- **Every game can be resumed** (4.16): Killer, Cricket, Around the Clock, Shanghai, Bob's 27, Halve-It and Count-Up are saved dart by dart, as X01 already was, so *Resume game* brings them back after the app is closed. So are Cricket matches in a knockout or league. *Resume game* opens the game started last.
- **New game beside Resume** (4.15): with an unfinished game or knockout saved, the front of *Play* offers *New game* next to *Resume game*. It clears the way to the list of games; the unfinished one is only replaced once a new one starts.
- **Highlights scored by hand** (4.14): a 180, big finish or bull finish typed or tapped in with the camera off is kept too. Its video is drawn instead of filmed: the darts fly into a dartboard, with the same TV graphics, a replay and the closing card, ready to save or share. The same switches apply. Darts from the keypad are drawn somewhere in their bed. A browser that can't record video gives a picture to share.
- **Save dart pictures** (4.13): a switch on the camera screen for a whole evening's play. While it is on, every dart the camera scores keeps two still pictures, from just before and just after it landed, with the camera's score and what the dart ended up as; a dart keyed in because the camera missed it keeps one. Put wrong darts right as you play, then tap *Send zip* (a long evening comes as several zips of up to 24 MB each) and *Clear*. It holds roughly a thousand darts and says when it is full. Pictures only, no video, and highlights are still filmed. The pictures stay on the device until you send them. `node scripts/accuracy.js FOLDER` reads the zips as they are and scores every dart again with the current code. The video recording is now called a *video clip*.
- **Camera check, pictures of corrected darts, visit check** (3.9): after calibrating, and each time the camera comes back on, the app looks at the empty board once and says if part of it (or the room just past it, where a low dart's barrel shows) is off the edge of the picture, the board is small or seen very side-on, glares white, is dark, or looks out of focus (camera screen, with what to do; a note pops up if it matters). Each time you correct a camera dart, its before and after pictures are kept on the device (the last 60; Detection settings, *Pictures of corrected darts*, to turn it off; since 4.13 they go in the *Send zip* on the camera screen). After the third dart, the card at the bottom of the scoreboard shows the camera's picture of the visit with each dart numbered; darts close to a wire are ringed in amber; tap one to change it, or ✓. It replaces the close calls coming back one by one (Detection settings, *Visit check*, to turn it off).
- **Highlights** (3.8): with the scoring camera on, every 180 and every finish of 100 or more (or 130, or only 170: Settings, Scoring and camera) in X01 is kept as a short video on the device, and so is every leg won on the bull, whatever the finish was worth (4.4, with its own switch); 180s count in practice and Count-Up too. Watch them from the Stats tab or the match over card. The first time one is watched it is made into an upright, TV-style video: a title card, each dart going in with the score counting along, a slow-motion replay of the last dart, and the date and time on screen. Then *Save or share* opens the device's share menu. The video has no sound. Recording only runs while a visit can still be a 180 or a big finish, uses the browser's own recorder, and stops itself if it ever slows the scoring (Settings shows the check). Putting a dart right afterwards adds or removes the video. Clips never leave the device unless shared, and clearing the browser's website data deletes them.
- **Sharper point finding** (3.7): the camera takes several looks at each dart while it sits in the board (up to five, about three seconds) and scores the middle of them, so one grainy picture can't put it on the wrong side of a wire; each new dart is another look at the ones already in, unless it landed over them. The steel point is never read as ending short of the barrel. `node scripts/accuracy.js FOLDER` replays the app's own test recordings and counts the darts it gets right (see the top of the script).
- **Re-lining up at a safe moment** (3.5): the camera's own fine re-calibration now waits until the darts come out (or the board has been still for 15 s), because a dart thrown at that moment was taken into the new picture of the empty board and never seen. The Recal button in the camera bar snaps the saved points back onto the board in one tap, mid-game too (if darts are in, it does it as they come out); only if it can't find the board does it ask for the 9 taps.
- **Camera fixes** (3.1): a camera dart with nothing left in its spot a moment later (a phantom, often a 3 from the board swaying) is taken off by itself, so the real darts after it stay in the right visit. If the camera is knocked a long way or turned, it looks wider and lines itself up again on the empty board. Once you've used the camera it turns itself back on for the next match or game until you tap Stop or close the app.
- **Sideways layouts** (3.6): "Pull your darts" and its Done button sit at the bottom of the scoreboard, never over the number keys, and a quick second tap on Done or Darts out does nothing. On a phone held sideways, camera set-up gives the picture the full height of the screen, with the steps and buttons beside it.
- **@JimsPerfectBar on the TV** (3.2): the name stays in a bar across the top of every TV screen: the code screen, all games, the board video, celebrations, stats and knockouts.
- **Close and overhead cameras:** lens bend correction from the 9-point calibration, and tip finding that knows where the camera sits, so darts pointing away from or towards the lens are traced to the right end.
- **Fewer missed darts:** an adaptive noise floor and brightness correction cope with webcam flicker and auto-exposure, and the tip trace bridges gaps where the barrel crosses black segments.
- **Two darts at once:** if two darts land before the camera settles, both are scored.
- **Camera on the light ring (Nov 2026):** each hit nudges a clamped camera by a fraction of a pixel. The app now lines each picture up with the last one first, so wires no longer show up as 'changes' (this was behind darts near the 20 being called *Miss*).
- **Close above the board:** the flight can show up far from the barrel with the shaft lost in between. Pieces on the same line are joined into one dart, the tip is found on that line, and ring-edge glints and flight shadows are ignored.

**Learns from your corrections**
Every time you fix a camera dart (tap it, then the right score) or confirm a close call, the app remembers where the dart really was. Once it sees a clear, repeated pattern (say, darts near the 20 reading a few mm low) it starts nudging future readings in that part of the board. It checks itself as it goes: the adjustment is only switched on while it would have scored your own past corrections better. Big jumps (a shadow or the wrong dart picked up) are not learned from. See the status, or **Reset**, under the camera settings. Learning is per camera and starts afresh when you recalibrate. Test clips include what it has learned, so tuning by hand still works alongside it.

**Wide misses and pulling early**
The camera now watches the surround as well as the board, so a dart that misses the board is scored as *Miss*. If you pull your darts before the camera has seen all three (for example one bounced out), the darts it didn't see are counted as Miss and the next player is up. Pulling darts no longer scores phantom darts.

**Next player's finish**
As soon as a visit ends, the next thrower's checkout is shown under the last visit (e.g. *ELLA needs 121: T20 · T15 · D8*), while the last visit can still be corrected.

**Nudging the grid**
On the calibration *Adjust* screen, **Grid size − / +** and **Turn ↺ / ↻** move the whole grid slightly, inside and outside the double together. *Snap to board* usually gets it right on its own.

**Camera knocked?**
The app keeps a small picture of the empty board from just after calibrating. Whenever the board is clear (or the whole picture suddenly changes) it checks whether the picture has slid. If it has, a banner says *Camera has moved* — tap **Fix it** to re-line up the calibration to the board rings automatically, or **Ignore**. If Fix it can't manage, recalibrate.

**Dart pictures and video clips**
Still getting misreads? Turn on **Save dart pictures** in the big camera view, play a whole evening, put wrong darts right, then tap **Send zip**. To show how the camera behaves over a few visits, record a video clip instead:
1. In the camera screen tap **● Video** (or **● Record video clip** in the big view), then throw a few visits as normal (up to 2 minutes).
2. Tap the button again (it shows **■** and the time while recording). The app builds a ZIP with the video, a log of what it detected and what you corrected, and a still of the board.
3. **Save** or **Share** the ZIP, then upload it to Claude to have the detection tuned. The video stays on your device unless you choose to share it.

**External USB webcams**
- **Choosing a camera:** when more than one camera is connected, a picker appears in the camera screen. Each camera keeps its own calibration.
- **Laptops (Mac or Windows):** work in Chrome, Edge, Safari or Firefox with any USB webcam. A USB extension cable lets the laptop sit away from the board.
- **iPads:** iPads with a **USB-C** port on iPadOS 17 or later work in Safari.
- **iPhones:** iPhones (and older Lightning iPads) can't use external USB cameras. This is an Apple limitation, so use the device's own camera instead.

> A single camera won't match multi-camera commercial systems, so expect the odd misread. The close-call check and tap-to-correct make fixing those quick.

---

## Getting it running

The camera only works when the app is opened from a secure **https** address, which GitHub Pages provides.

**https://bezoon5.github.io/JimsBarDartsScoringApp/**
Open that link in **Safari** on iPhone or iPad and tap **Share → Add to Home Screen** to install it like an app, with its own red, gold and black dartboard icon. On a laptop, just open the link (and bookmark it).

**Tips**
- Turn **Auto-Lock** off while playing (Settings → Display & Brightness), so the screen and camera stay on.
- Turn the silent switch off and the volume up for the caller and music.
- To share it, send friends the link. Each person's stats stay on their own device.

---

## Device support

| Device | Scoring and voice | Built-in camera | USB webcam |
|---|---|---|---|
| iPhone (iOS 16+) | ✅ | ✅ | ❌ Apple doesn't allow it |
| iPad with USB-C (iPadOS 17+) | ✅ | ✅ | ✅ |
| iPad with Lightning (iPadOS 16+) | ✅ | ✅ | ❌ |
| Laptop / desktop (Chrome, Edge, Safari, Firefox) | ✅ | ✅ | ✅ |
| iPad mini 2 / iPad Air 1 (stuck on iOS 12) | ❌ Browser too old | ❌ | ❌ |

---

## Technical notes
- **No installs:** a single self-contained HTML file with no server, build step or account. The artwork, theme tune and fonts' fallbacks are built in. The display fonts (Alfa Slab One, Zilla Slab) load from Google Fonts when online.
- **App icon:** `apple-touch-icon.png` (180 px) is also built into `index.html`; `icon-512.png` is a larger copy.
- **Storage:** data lives in the browser's local storage on each device. Clearing Safari website data clears the stats.
- **Camera detection:** done entirely on the device in JavaScript. It lines up each frame with the reference (shift and slight tilt), compares a zoomed-in board crop with brightness correction and an adaptive noise floor, filters shadows, traces the dart's barrel to its tip using the camera's position, and maps it onto the board using a 9-point homography with lens bend correction plus a learned correction. The test recorder uses the browser's MediaRecorder and builds the ZIP on the device. No video leaves the device.

## Credits
- **Theme music:** *The Mountain*, used under the [Pixabay Content License](https://pixabay.com/service/license-summary/) (free for commercial and non-commercial use, no attribution required). Trimmed and re-encoded for the app.
- **Fonts** Alfa Slab One and Zilla Slab (SIL Open Font License).
- Built for Jim's bar (@JimsPerfectBar). Game on! 🍺🎯

---

## Printable sign
`print/jims-bar-darts-sign-A4.pdf` is an A4 sign for the bar with a QR code to the app, Home Screen steps and how to put the scores on the TV. `print/jims-bar-gift-card-A5.pdf` is an A5 card version. Photo-size versions (4×6 in) are `print/jims-bar-darts-sign-4x6in.pdf` (portrait) and `print/jims-bar-gift-card-6x4in.pdf` (landscape), for printing on photo paper. Print at 100% (actual size).

---

## Privacy

@JimsPerfectBar has no accounts, adverts, analytics or cookies, and nothing is uploaded to a server we run.

- **Stats and games** are saved only in this browser on this device (local storage). Back ups and CSV exports are files you save yourself.
- **TV scoreboard:** while a TV is linked, player names and scores are sent through free public relays (HiveMQ, EMQX and Eclipse) under your 6-digit code, so the TV can follow the game. Nothing is sent to a TV when none is linked.
- **Blackjack and drinks:** while a table is open, or drinks are in use, player names, bets, cards on the table and drink orders go through the same relays under the bar's 4-letter code. The relays are public, so anyone who knew the code could follow along; use first names. If you turn on phone alerts, names and drinks also go through ntfy.sh.
- **Photos:** player photos are kept on the scoring device and in its backups. For a walk-on they are sent to a linked TV through the same relays, encrypted so that only that TV can open them.
- **Remote play:** while an online match is open, both names, the darts and the scores go through the same relays, on a random 8-character code that is new for each invitation. The relays are not asked to keep them.
- **Join by QR code:** from the moment the QR code is shown until the game starts, the names in the player list go through the same relays, under a long random code that changes each time the app is opened.
- **Board video on the TV:** while the scoring camera is on and a TV is linked, the camera picture goes straight from the scoring device to the TV (WebRTC, peer to peer, like a video call). The relays only carry the short messages that set up the link, and Google's public STUN server helps the two devices find each other. Turn it off with *Scores only* in Link a TV.
- **Camera scoring:** video is processed on the device and never leaves it, unless you choose to send dart pictures or share a video clip.
- **Voice scoring:** uses the browser's own speech recognition. Depending on the browser, Apple or Google may process the audio to turn it into text.
- **Fonts** load from Google Fonts when online, which lets Google see that a device opened the page.

## Licence

Copyright © 2026 Bezoon5. All rights reserved. See [LICENSE](LICENSE).

---

## Development

The app has no build step: `index.html` is the whole scorer and `tv.html` the TV scoreboard. Edit them directly.

**Tests.** Automated tests in `tests/` check the scoring rules (X01 busts and double out, every checkout route, Cricket, Killer and the party games) and tap through real games on phone and iPad screen sizes. They run on every pull request through GitHub Actions. To run them on your own computer you need Node.js 22:

```
npm ci
npx playwright install chromium
node scripts/check-syntax.js
npx playwright test
```

**Releasing.** Raise the version in `index.html` (`APP_VERSION`), `tv.html` (`VER` and the "Version" line) and `version.json` together; a test checks they match, and the in-app update banner relies on it. Bump `CACHE` in `sw.js` whenever `sw.js` changes. Keep `tv.html` to old-style JavaScript (no `=>`, `let`/`const` or template strings) so older smart-TV browsers can run it; `scripts/check-syntax.js` checks this.
