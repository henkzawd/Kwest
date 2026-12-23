# Oppsett av Kwest – steg for steg

Du trenger bare å gjøre dette **én gang**. Det tar ca. 15 minutter. Alt er gratis.

Kwest består av to deler:
- **Nettsiden** (det elevene og lærerne åpner) – ligger gratis hos Vercel.
- **Databasen** (der kwest og lærerkontoer lagres) – ligger gratis hos Supabase.

---

## Del 1 – Publiser nettsiden (Vercel)

1. Gå til https://vercel.com og logg inn (bruk **Continue with GitHub**).
2. Trykk **Add New…** → **Project**.
3. Finn **Kwest** i listen og trykk **Import**.
   - Ser du den ikke: trykk **Adjust GitHub App Permissions** (eller *Configure GitHub App*) og gi Vercel tilgang til repoet `Kwest`.
4. På neste side:
   - **Framework Preset:** velg **Other**.
   - Ikke endre noe annet. Trykk **Deploy**.
5. Gå til **Settings** → **Domains**, trykk **Edit** på adressen og skriv `kwestlog.vercel.app`.

Vercel publiserer automatisk på nytt hver gang Claude oppdaterer hovedversjonen (main).

Nettsiden blir: **https://kwestlog.vercel.app/**
Lærersiden (Kwest Studio) blir: **https://kwestlog.vercel.app/studio**

---

## Del 2 – Lag databasen (Supabase)

1. Gå til https://supabase.com og trykk **Start your project**. Logg inn med GitHub-kontoen din.
2. Trykk **New project**.
   - **Name:** `Kwest`
   - **Database password:** trykk *Generate a password*. Du trenger det ikke senere, men lagre det gjerne i passordbehandleren din.
   - **Region:** velg en i Europa (f.eks. *Stockholm* eller *Frankfurt*).
   - Trykk **Create new project** og vent et par minutter.
3. **Lag tabellene:**
   - Trykk **SQL Editor** i menyen til venstre.
   - Åpne filen [`supabase/oppsett.sql`](supabase/oppsett.sql) her på GitHub, trykk kopier-knappen (to firkanter øverst til høyre på filen).
   - Lim inn i SQL Editor og trykk **Run**. Det skal stå *Success*.
4. **Slå av e-postbekreftelse foreløpig** (ellers får ikke kollegene dine laget konto – Supabase sin gratis e-post sender bare til deg selv). Når Del 5 er gjort, slår du den på igjen:
   - Trykk **Authentication** i menyen → **Sign In / Providers** (kan hete *Providers*) → **Email**.
   - Slå av **Confirm email** og trykk **Save**.
5. **Fortell Supabase hvor nettsiden ligger:**
   - **Authentication** → **URL Configuration**.
   - Skriv inn `https://kwestlog.vercel.app/studio` i **Site URL** og trykk **Save**.
6. **Hent de to tilkoblingsverdiene:**
   - Trykk **Connect** øverst på prosjektsiden (eller **Project Settings** → **API Keys**).
   - Kopier **Project URL** (ser ut som `https://abcdefgh.supabase.co`).
   - Kopier **Publishable key** (begynner med `sb_publishable_…`). Finnes den ikke, bruk **anon public**-nøkkelen.
   - Lim begge inn i chatten til Claude. Disse to er laget for å være offentlige og er trygge å dele.
   - ⚠️ Del **aldri** nøkkelen som heter **secret** eller **service_role**.

Claude legger verdiene inn i Kwest og publiserer på nytt.

(Har Kwest fått nye funksjoner siden du kjørte `oppsett.sql`, kjør hele filen én gang til – det er trygt.)

**Viktig (desember 2026):** Kjør `oppsett.sql` én gang til nå. Det slår på **Del med …**, der du kan gi utvalgte kolleger lov til å redigere et kwest. Før det er gjort, vises ikke knappen.

**Viktig (november 2026):** Kjør `oppsett.sql` én gang til nå. Det slår på **Resultater** (anonyme oppsummeringer etter hvert spill) og automatisk sletting av navn og e-post i gamle tilbakemeldinger.

---

## Del 3 – Første innlogging

1. Gå til **https://kwestlog.vercel.app/studio**
2. Trykk **Lag konto** og lag kontoen din. **Den første kontoen blir automatisk administrator.**
3. Inviter kolleger: gå til fanen **Brukere**, kopier lenken og send den til dem. Når de har laget konto, trykker du **Godkjenn** ved navnet deres. De får da en e-post om at de er godkjent (se Del 5). Trykker du **Fjern**, mister de tilgangen og får beskjed om det på e-post.

## Del 4 – Slå på koblingen til Claude (én gang)

Dette gjør at lærerne kan logge inn med Kwest-kontoen sin fra Claude, slik at Claude kan lage kwest rett i Kwest.

1. Gå til prosjektet ditt på https://supabase.com.
2. Trykk **Authentication** i menyen til venstre → **OAuth Server**.
3. Slå på bryteren som skrur på OAuth-serveren.
4. I feltet **Authorization Path** skriver du: `/koble`
5. Slå på **dynamisk klientregistrering** (bryteren har «Dynamic» i navnet). Den lar Claude registrere seg selv.
6. Trykk **Save**.

Ikke endre **Site URL**. Den skal fortsatt være `https://kwestlog.vercel.app/studio`.

Etterpå kobler hver lærer til selv. Fremgangsmåten står i Kwest Studio under **Lag med AI**, og på https://kwestlog.vercel.app/koble.

Får du en feilmelding fra Claude når du trykker **Tillat**, så si fra til Claude her og lim inn feilmeldingen.

## Del 5 – E-post fra Kwest (én gang)

Kwest sender e-post fra Gmail-kontoen **kwestgiver@gmail.com**: «glemt passord», og beskjed til lærere når de blir godkjent eller fjernet.

1. **App-passord:** Logg inn på kwestgiver@gmail.com, gå til **myaccount.google.com/apppasswords** og lag et app-passord (krever at **Totrinnsbekreftelse** er slått på). Du får 16 bokstaver. Ikke del dem med noen.
2. **Supabase (glemt passord):** **Authentication** → **Emails** → **SMTP Settings** → slå på **Enable Custom SMTP** og fyll inn:
   - **Sender email** og **Username:** `kwestgiver@gmail.com`
   - **Sender name:** `Kwest`
   - **Host:** `smtp.gmail.com` · **Port number:** `465`
   - **Password:** app-passordet (uten mellomrom). Trykk **Save**.
3. **Vercel (godkjent/fjernet-e-post):** Gå til https://vercel.com → prosjektet **Kwest** → **Settings** → **Environment Variables**.
   - **Key:** `GMAIL_APP_PASSWORD`
   - **Value:** det samme app-passordet (eller et nytt du lager på samme måte).
   - Trykk **Save**. Gå så til **Deployments**, trykk de tre prikkene på den øverste og velg **Redeploy**.

4. **Norsk tekst i «glemt passord»-e-posten:** I Supabase: **Authentication** → **Emails** → **Templates** → **Reset password** (kan hete *Reset Password*).
   - **Subject:** `Nytt passord til Kwest`
   - **Body:** slett det som står der. Åpne filen [`supabase/epost-nytt-passord.html`](supabase/epost-nytt-passord.html) her på GitHub, trykk kopier-knappen og lim inn. Trykk **Save**.

Er punkt 3 ikke gjort, virker godkjenning som før, men læreren får ingen e-post. Du får da en melding om å gi beskjed selv.

5. **Slå på e-postbekreftelse igjen** (anbefalt, når punkt 2 er gjort). Da må den som lager en konto, bekrefte at e-postadressen faktisk er deres. Ellers kan hvem som helst lage en konto med en kollegas navn og e-postadresse, og du kan komme til å godkjenne feil person.
   - **Authentication** → **Sign In / Providers** → **Email**. Slå på **Confirm email** og trykk **Save**.
   - **Tekst i bekreftelses-e-posten (norsk, med et kort avsnitt på engelsk nederst):** **Authentication** → **Emails** → **Templates** → **Confirm sign up**.
     - **Subject:** `Bekreft e-postadressen din i Kwest / Confirm your email for Kwest`
     - **Body:** slett det som står der. Åpne filen [`supabase/epost-bekreft-konto.html`](supabase/epost-bekreft-konto.html) her på GitHub, trykk kopier-knappen og lim inn. Trykk **Save**.
   - Kontoer som allerede finnes, påvirkes ikke.

## Godt å vite

- **Glemt passord:** Lærerne trykker **Glemt passord?** på innloggingssiden og får en lenke på e-post (krever Del 5). Gmail kan sende rundt 500 e-poster om dagen, som er mer enn nok.
- **Hvor mange elever:** Kwest er testet med 60 samtidige elever og holder seg innenfor gratisgrensene til Supabase (200 tilkoblinger og 100 meldinger i sekundet). Skal dere over ca. 80–100 elever i samme spill, si fra til Claude først.
- **Plass til bilder og lyd:** 1 GB gratis – det rekker til tusenvis av bilder og lydklipp.
- **Gratisprosjekter som ikke brukes på 7 dager** settes på pause av Supabase. Da logger du inn på supabase.com og trykker **Restore project**. Ingenting går tapt.
