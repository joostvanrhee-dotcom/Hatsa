# Hatsa!

PWA waarmee Joost en zijn vriendin gymsessies loggen en vooruitgang zien. Joost programmeert niet:
communiceer in kort Nederlands, met genummerde klikstappen. Vraag hem alleen iets bij kosten,
mogelijk dataverlies, privacy of dingen die alleen hij kan doen.

## Stand
- Fase 1 (basis): gebouwd, gekoppeld aan de echte Supabase (migratie 0001 gedraaid op 30-12-2026). Inloggen op de iPhones moet Joost nog bevestigen.
- Fase 2 (loggen) en de import: gebouwd en getest. Migratie 0002 is gedraaid op 30-12-2026; die dus nooit meer wijzigen.
- Fase 3 stap 1 (statspagina: kracht, cardio, totalen): gebouwd. Stap 2 (streak, kalender, maand- en jaaroverzicht): gebouwd. Staat sinds 30-12-2026 bovenaan Stats, op verzoek van Joost; de grafieken staan eronder bij Vooruitgang.
- Handmatig invoeren (gewicht, hardlopen, fietsen) en export: vervallen, keuze van Joost op 30-12-2026. Niet bouwen.
- Fase 4 (Garmin): gebouwd in migratie 0003 en scherm `/garmin`. Migratie 0003 is gedraaid op 30-12-2026; die dus nooit meer wijzigen. Joost heeft gekoppeld; zijn sleutel verloopt eind december 2027.

## Open eindjes (30-12-2026)
- Bevestigen: heeft Mar een account en staan de twee eigen sjablonen daar ook? Zo niet: account maken, dan `prive/trainingen-mar.sql` nog eens draaien (geeft niets dubbel).
- Bevestigen: inloggen en een hele training loggen op beide iPhones, ook met slecht bereik. Nooit op een echte iPhone getest.
- Import van Mars oude trainingen: alleen met akkoord en vanuit het eigen account. Is alles binnen, dan de kopie van de chat in `prive/` wissen, na bevestiging van Joost.
- Reservekopie van de trainingen: bestaat nog niet, en gratis Supabase heeft geen back-ups. Eerste volgende bouwstap; vooraf met Joost kiezen waar de kopie komt.
- `database-controle.yml` draait weer sinds 31-12-2026; nagaan of dat echt zes keer per dag gebeurt.
- Garmin: niet nagegaan of de hele geschiedenis binnen is. Sleutel vernieuwen in december 2027.
- Oude GitHub-projecten opruimen: pas na het ticket, en per project bevestigen.

## Techniek
- Vite, React, TypeScript, HashRouter. Live: https://hatsa.pages.dev/
- `npm test` (database en beveiliging, PGlite), `npm run test:e2e` (schermen, Chrome), `npm run build`. Node 22.12 of hoger.
- Werkwijze: nieuwe branch vanaf `main`, pull request, en samenvoegen zodra de tests slagen. Dat publiceert meteen.
- Verdeling (keuze van Joost op 31-12-2026): code en tests op GitHub, de app op Cloudflare Pages (project `hatsa`), gegevens in Supabase.
- Een merge naar `main` test, bouwt en publiceert naar Cloudflare (`site.yml`), alleen als alles slaagt. Nodig: secrets `CLOUDFLARE_API_TOKEN` (maakt Joost zelf) en `CLOUDFLARE_ACCOUNT_ID`.
  Reserve, bijvoorbeeld als Actions hangt zoals op 30-12-2026: `npm run publiceren` vanaf de Mac.
- Het adres staat in `HATSA_BASE`, standaard `/`. Het oude adres op github.io (GitHub Pages, branch `gh-pages`) toont nog een oude versie. Uitzetten via de API weigert GitHub (422); Joost kan het via Settings, Pages, Unpublish site.
- Migraties in `supabase/migrations`, oplopend genummerd. Joost plakt ze in de SQL Editor. Een gedraaide migratie
  nooit meer wijzigen; nooit bestaande sessies wissen. Nieuwe tabel: ook RLS, expliciete grants en `check-live.mjs` bijwerken.

## Meerdere chats tegelijk (sinds 01-01-2027)
- Hoofdmap op de Mac van Joost: `~/Desktop/Hatsa!`. Die blijft op `main`. `prive/` staat alleen daar.
- Elke chat die iets verandert, werkt in een eigen worktree en een eigen branch vanaf de nieuwste `origin/main`. Nooit met twee chats in dezelfde map of aan hetzelfde onderdeel.
- In een nieuwe worktree eerst `npm ci`. De standaard Node op deze Mac is te oud: zet `/usr/local/bin` (Node 24) vooraan in `PATH`.
- Hooguit één chat tegelijk maakt een migratie. Kijk vlak voor het samenvoegen of het nummer op `origin/main` nog vrij is, en laat Joost migraties op volgorde draaien.
- Vlak voor het samenvoegen: `origin/main` erbij halen, alle tests opnieuw, dan pas samenvoegen. Wacht tot een andere publicatie klaar is.
- Notities hier: alleen regels over het eigen onderdeel aanpassen, zodat chats elkaar niet overschrijven.
- Schermtests kiezen per map een eigen poort (`playwright.config.ts`). Draai de zware tests liever niet in meer dan twee chats tegelijk.

## Beslissingen
- Id's komen van de telefoon; opslaan is een upsert. De nieuwste `client_updated_at` wint, dus opnieuw versturen is veilig.
- Sessies, oefeningen en sets worden verwijderd via `deleted_at`; er is geen delete-recht.
- Samen loggen: eerst `joint_sessions`, dan twee `workouts` met dezelfde `joint_id`. Die koppeling is achteraf niet te wijzigen.
- Elke set bewaart `entered_by` en `updated_by`. Cardio: één rij in `workout_sets` is één blok.
- Hooguit twee accounts (trigger op `auth.users`), als vangnet naast de uitgezette registratie.
- Een account met trainingen kan niet uit Supabase worden verwijderd (foreign key restrict).
- `external_activities.raw` is niet leesbaar vanuit de app: vraag kolommen altijd bij naam op, nooit `*`.
- Inloggen offline: de app vertrouwt de lokaal bewaarde login tot Supabase zegt dat die ongeldig is.
- Updates van de app worden aangeboden en nooit ongevraagd geladen, vanwege lopende trainingen.
- Pauzeren van gratis Supabase: `database-controle.yml` doet zes keer per dag databasevragen. Let op: GitHub zet
  geplande taken in openbare repositories uit na 60 dagen zonder repository-activiteit. Joost moet hem dan weer aanzetten.
- localStorage wordt gedeeld met andere sites onder joostvanrhee-dotcom.github.io; gebruik altijd het voorvoegsel `hatsa-`.

- Lokale database per account (`hatsa-<uid>`, Dexie). `src/lib/sync.ts` verstuurt en haalt op; uitloggen kan pas als alles verstuurd is.
- Import (`src/lib/importer.ts`): vaste id's per bestand en datum, dus nooit dubbel. Twijfelregels (`check`) gaan alleen mee na aanvinken.
  Iedereen importeert in het eigen account. Zonder bekende duur (`minutes`) zijn begin en eind gelijk: dan toont de app geen duur. Terugdraaien via `import_batch`.
- `assisted_reps`: gewicht is hulp, dus lager is sterker. Telt niet mee in volume; let hierop bij de grafieken van fase 3.
- Oude squats, RDL's en rows staan als totaal inclusief stang van 20 kg. Hip thrust is een machine, zonder stang.
- Sets uit de import kunnen `reps` null hebben: onbekend, niet nul.
- Schermtests draaien tegen `tests/fakeSupabase.ts`, een nagebootste server op de echte migraties.

- Vooruitgang (`src/lib/progress.ts`) vergelijkt de eerste en laatste keer in de gekozen periode: gewicht, dan reps, dan volume. Eén keer telt niet mee.

- Oefening aanpassen (`src/lib/exercises.ts`): gelogde sets veranderen nooit. Een standaardoefening krijgt een eigen versie; bij een andere manier van loggen
  blijven oude sets bij de oude versie, bij alleen een andere naam of spiergroep verhuist de eigen geschiedenis mee. Eigen sjablonen gaan altijd mee.
- Profielfoto (`src/lib/avatars.ts`): afgeschermde opslag, `<account>/profiel/`, nieuwste telt, geen kolom in de database. Instellen kan alleen online.
- Afvinken tijdens een training: groen is afgevinkt, oranje is begonnen. Staat alleen op de telefoon (`meta`, `klaar-<id>`), verdwijnt bij het afronden.
- Streak en overzichten (`src/lib/overview.ts`): welke sporten meetellen staat alleen in `COUNTED_SPORTS`. Een lopende maand of jaar wordt vergeleken met hetzelfde deel van de vorige.
- Meldingen (`src/lib/recap.ts`, `screens/Notices.tsx`): op verzoek van Joost een eigen tab, met per afgelopen maand een overzicht op `/maand/jjjj-mm`.
  Berekend op de telefoon uit de trainingen zelf. Alleen de laatst afgelopen maand kan ongelezen zijn; gelezen staat per telefoon in `meta` (`gelezen-<maand>`).
- De regel "Tijd: ... bekend van ..." in Stats is op verzoek van Joost weg; niet terugzetten.
- Garmin (`supabase/migrations/0003_garmin.sql`): officiële Garmin Connect Personal API. De database haalt elk kwartier op met pg_cron en de http-extensie, zonder aparte server.
  Sleutel en token staan in Supabase Vault en zijn via geen enkele functie op te vragen. Er wordt geen naam of plaatsnaam bewaard; de route wel, sinds migratie 0004. De sleutel verloopt na hooguit een jaar.
  Voorwaarden: sleutel alleen voor Joost, in een eigen app; nooit delen. Veldnamen (`activityId`, `startTimeGMT`, `activityType.typeKey`) staan niet in Garmins documentatie; bij `format` als fout daar beginnen.
- `external_activities` heet in de app Outing. Hardlopen en fietsen tellen voor de streak, wandelen niet. Krachttraining uit Garmin blijft verborgen (`IN_GYM`), want die staat al in Hatsa!.
- Route en kaartje (`0004_routes.sql`, `src/lib/route.ts`, `routes.ts`, `RouteMap.tsx`): keuze van Joost op 30-12-2026, zichtbaar voor hen allebei. De database haalt het originele bestand op, de telefoon van de
  eigenaar leest de route eruit en bewaart een vereenvoudigde lijn. `route`: null = nog niet opgehaald, leeg = geen gps. Kaart van OpenStreetMap: bronvermelding en `referrerPolicy` op de tegels zijn verplicht, niets vooraf ophalen.
  De kaartdienst ziet welk gebied wordt bekeken, nooit de route. Migratie 0004 is gedraaid op 30-12-2026; die dus nooit meer wijzigen. Joost ziet de kaartjes met zijn echte routes.
- Tempo per kilometer (`0005_kilometers.sql`, `readFit` en `splitsOf` in `src/lib/route.ts`): alleen bij hardlopen, uit hetzelfde bestand als de route. `splits`: null = nog niet uitgerekend, [] = niet bekend.
  Tijd is zonder pauzes, net als bij Garmin. Vergeleken met echte horlogebestanden: hooguit een seconde verschil. Migratie 0005 is gedraaid op 31-12-2026; die dus nooit meer wijzigen.
- Reacties (`0006_reacties.sql`, `src/lib/comments.ts`, `components/Comments.tsx`): op verzoek van Joost, onder elke training en activiteit. Elke reactie van de ander geeft een melding; gelezen staat per telefoon in `meta`.
  Een reactie is niet te wijzigen, wel te verwijderen; dan wist de database ook de tekst. De app toont reacties pas als ophalen lukt (`meta`, `reacties-aan`). Migratie 0006 is gedraaid op 31-12-2026; die dus nooit meer wijzigen.
- Telefoonmeldingen (`0007_meldingen.sql`, `functions/api/push.ts`, `public/push-sw.js`, `src/lib/push.ts`, `components/PushCard.tsx`): op verzoek van Joost. Herinnering na een aantal dagen zonder training, en reacties van de ander.
  Elke minuut kijkt de database (pg_cron, `private.push_tick`) wat er klaarstaat en vraagt de functie op Cloudflare het te versleutelen en te versturen. Die functie bewaart niets. `functions/` gaat mee met elke publicatie.
  De sleutel maakt het systeem zelf; de geheime helft staat alleen in Supabase Vault. Raakt die kwijt, dan moet iedereen meldingen opnieuw aanzetten. Zelfde telregels als de streak: `push_remind` aanpassen als `COUNTED_SPORTS` verandert.
  Op de iPhone alleen vanaf het beginscherm (iOS 16.4 of nieuwer). Handtekening gecontroleerd bij Apple zelf. Migratie 0007 is gedraaid op 31-12-2026; die dus nooit meer wijzigen. Op 31-12-2026 kwam de eerste melding aan op een iPhone.
- Zondagavondmelding (`0009_zondag.sql`): elke zondag 22.00 uur naar iedereen met meldingen aan, los van de andere schakelaars. Tekst en hoofdletters zijn van Joost, niet aanpassen. Migratie 0009 is gedraaid op 31-12-2026; die dus nooit meer wijzigen.
- Berichten (`0010_berichten.sql`, tabel `notices`): herinneringen, de zondagmelding en persoonlijke berichten staan ook volledig in Meldingen. Ieder leest alleen de eigen; alleen de server schrijft.
  Een persoonlijk bericht naar allebei verstuurt Joost via de SQL Editor met `select private.notice_all('message', 'titel', 'tekst', '/meldingen')`. Zulke teksten nooit in de repository. Migratie 0010 is gedraaid op 31-12-2026; die dus nooit meer wijzigen.
- Stipje bij Meldingen: verdwijnt ook als je op de telefoonmelding zelf tikt, of de training of activiteit opent waar het bericht over gaat (`OpenNotice` in `App.tsx`). Het blijft staan zolang er iets anders ongelezen is.
- Training van de ander (`0011_training_melding.sql`, `private.push_workouts`): op verzoek van Joost. Melding en bericht bij een afgeronde training met sets, en bij hardlopen of fietsen uit Garmin (zelfde sporten als `COUNTED_SPORTS`).
  Niet bij samen trainen, import, of iets van langer dan 24 uur geleden. De schakelaar in Profiel gaat alleen over de telefoon; in Meldingen staat het altijd. Migratie 0011 is gedraaid op 01-01-2027; die dus nooit meer wijzigen.
- Coach (`0012_coach.sql`, `coach/hatsa.mjs`, `components/CoachCard.tsx`): op verzoek van Joost leest de sportcoach, een Claude-chat in een andere map op de Mac, mee met een eigen sleutel. Alleen lezen, alleen het eigen account.
  Nooit toevoegen aan `coach_read`: iets van de ander, foto's, reacties, route of het vinkje ongesteld. `coach_read` is naast `ping` de enige functie die zonder login werkt; zonder geldige sleutel geeft die null. De database kent alleen een afdruk van de sleutel; op de Mac staat hij in de sleutelhanger.
  `koppel` zet de uitleg voor de coach als skill in de coachmap; die verwijst naar het script in de hoofdmap. Een coach-scherm in de app is vervallen (Joost, 02-01-2027). Migratie 0012 is nog niet gedraaid.
- Hardlooppagina (`src/lib/running.ts`, `screens/Running.tsx`, `/hardlopen`): op verzoek van Joost, zo gedetailleerd mogelijk; link bij Hardlopen in Stats. Alles uit wat er al is, geen migratie.
  Loopjes korter dan 1 km of buiten 2:30 tot 15:00 per km tellen daar niet mee (`isRun`), want Garmin noemt soms ook een traplooptoestel hardlopen. Conditie = meters per hartslag. Geen voorspelde wedstrijdtijden.
  In tests alleen ronde, verzonnen loopjes, nooit waarden die op echte trainingen lijken.
- Ongesteld (`0008_ongesteld.sql`, `src/lib/period.ts`): vinkje bij de eigen training, te zien bij "Vorige keer". Gevoelig: een eigen tabel die alleen de persoon zelf kan lezen, dus nooit tonen aan de ander of in feed, reacties of meldingen.
  Zichtbaar na aanzetten in Profiel (keuze staat per telefoon in `meta`). Log je samen op de telefoon van de ander, dan is het daar niet te zien. Migratie 0008 is gedraaid op 31-12-2026; die dus nooit meer wijzigen.

## Ontwerp
Uitzondering op de ene accentkleur, op verzoek van Joost: groen en oranje voor de stand van een oefening tijdens een training.
Rustig, zakelijk, licht. Kleuren en maten alleen in `src/styles.css`. Geen schaduwen, verlopen, emoji, badges of
hoofdletterlabels. Per scherm één hoofdzaak. Invoervelden minstens 16 px. Niet bouwen: doelen, rusttimer,
voorgestelde gewichten, PR-meldingen, competitie, likes en 1RM (ook niet geschat).

Lopende training: doorlopende blauwe balk boven het menu (`SessionBar.tsx`), tekst van Joost. Niet in de training zelf; staat stil als de telefoon minder beweging vraagt.

Beweging (keuze van Joost, `src/lib/motion.ts`): schermen schuiven kort in beeld en het vinkje tekent zichzelf na het opslaan van een set. Niet bij terugvegen, want dat doet de iPhone zelf al.
Schakelaars (`Switch` in `components/Segments.tsx`) hebben een wit vlak dat meeglijdt; gebruik die overal.
Niet als de telefoon minder beweging vraagt.

## Openingsfoto
Grappige foto met bijschrift, te kiezen in Profiel. Sinds 02-01-2027 op verzoek van Joost een startscherm dat blijft staan tot je omhoog veegt: een blauwe golf volgt de vinger en eronder verschijnt de app (`components/Opening.tsx`). Tikken op het blauw kan ook, voor wie niet kan vegen. De foto zoomt langzaam, met begroeting,
het bijschrift, elke keer een andere motiverende regel (`src/lib/opening.ts`) en hoe je ervoor staat uit de eigen trainingen.
Niet tijdens een lopende training, niet als je via een melding op een ander scherm binnenkomt, nooit op het openbare inlogscherm. De nieuwste foto van de twee profielen telt.

## Privacy
Nooit in de repository: trainingsdata, foto's, WhatsApp-export, geheime sleutels. Alles daarvan staat in `prive/` (niet in git). De repository is openbaar.

## Naam
De app heet **Hatsa!**, met uitroepteken (keuze van Joost). Schrijf dat zo in de app en in berichten. In webadressen en bestandsnamen blijft het `Hatsa`.
