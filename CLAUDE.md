# Hatsa!

PWA waarmee Joost en zijn vriendin gymsessies loggen en vooruitgang zien. Joost programmeert niet:
communiceer in kort Nederlands, met genummerde klikstappen. Vraag hem alleen iets bij kosten,
mogelijk dataverlies, privacy of dingen die alleen hij kan doen.

## Stand
- Fase 1 (basis): gebouwd, gekoppeld aan de echte Supabase (migratie 0001 gedraaid op 30-12-2026). Inloggen op de iPhones moet Joost nog bevestigen.
- Fase 2 (loggen): ontwerpvoorbeelden van feed, logscherm en stats staan in `src/voorbeeld` (`npm run dev`, dan `/Hatsa/voorbeeld.html`; zit niet in de productiebuild). Wacht op Joosts reactie voordat de rest wordt gebouwd.
- Fase 3 (inzicht, import, export), daarna fase 4 (Garmin, pas als Joost het zegt).

## Techniek
- Vite, React, TypeScript, HashRouter. Live: https://joostvanrhee-dotcom.github.io/Hatsa/ (hoofdletter telt).
- `npm test` (database en beveiliging, PGlite), `npm run test:e2e` (schermen, Chrome), `npm run build`. Node 22.12 of hoger.
- Merge naar `main` publiceert automatisch (`site.yml`), alleen als alle tests slagen.
- Migraties in `supabase/migrations`, oplopend genummerd. Joost plakt ze in de SQL Editor. Een gedraaide migratie
  nooit meer wijzigen; nooit bestaande sessies wissen. Nieuwe tabel: ook RLS, expliciete grants en `check-live.mjs` bijwerken.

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

## Ontwerp
Rustig, zakelijk, licht. Kleuren en maten alleen in `src/styles.css`. Geen schaduwen, verlopen, emoji, badges of
hoofdletterlabels. Per scherm één hoofdzaak. Invoervelden minstens 16 px. Niet bouwen: doelen, rusttimer,
voorgestelde gewichten, PR-meldingen, competitie, pushmeldingen, likes, reacties en 1RM (ook niet geschat).

## Openingsfoto
Joost wil een grappige foto met bijschrift op de openingspagina (de feed, na inloggen; nooit op het openbare inlogscherm).
In het voorbeeld komt die uit `prive/opening.jpg` (niet in git). In de echte app: laten kiezen in Profiel en bewaren in de
afgeschermde opslag. De naam van zijn vriendin staat in `.env.local`; in de app komt die uit haar profiel.

## Privacy
Nooit in de repository: trainingsdata, foto's, WhatsApp-export, geheime sleutels. De repository is openbaar.

## Naam
De app heet **Hatsa!**, met uitroepteken (keuze van Joost). Schrijf dat zo in de app en in berichten. In webadressen en bestandsnamen blijft het `Hatsa`.
