# Idikai

A language-learning web app that turns your own reading, writing and mistakes into practice. Built for Spanish.

**Live app:** https://idikai-espanol.onrender.com
**Built by:** Mei Kojima, MSci Physics, Imperial College London

![Sentence structure page: "acabar de + verbo" with rule and examples](docs/screenshots/grammar.png)
![Vocabulary notes saved while reading](docs/screenshots/vocab.png)
![Notebook with a textbook open alongside](docs/screenshots/notebook.png)

## Why I built it

Most language apps give you the same lessons as everyone else. I wanted one that learns from the places I actually go wrong: a grammar point I keep missing, a word I looked up three times, a tense I mix up. Idikai keeps those in one place and builds practice around them.

## What it does

- **Grammar notes:** write your own notes for each grammar point, or paste notes in and Idikai sorts them.
- **Sentence structures:** save patterns such as "acabar de + verb" and view them with examples.
- **Unknown grammar:** while reading or writing, select a term you don't understand and it goes into a list to look at later.
- **Generated tests:** choose a sentence structure and AI writes translation practice for it, then marks your answers.
- **Verb practice:** all tenses, a sentence test and a conjugation test.
- **Mixed test:** one test that combines several grammar structures.
- **Reading, writing and speaking practice, vocabulary lists, and a mistakes log.**
- **Language:** Spanish. Earlier French and Japanese code is in the repo but switched off.

## How it works

- **Front end:** plain HTML, CSS and JavaScript, with no framework or build step.
- **Back end:** Node.js using its built-in `http` module, with no Express and no npm packages.
- **Data and accounts:** SQLite, through Node's built-in `node:sqlite`. Accounts are invite-only, passwords are hashed with scrypt, and logins use an HttpOnly session cookie. Speaking recordings stay in the browser.
- **File uploads (optional):** Cloudflare R2.
- **AI features:** the Claude API, called only from the server so the key never reaches the browser. It handles word lookups, grammar checks, sorting notes, and writing and marking tests. Verb tables come from a stored verb dictionary and rules.
- **Hosting:** Render, with a persistent disk for the database.

## Run it locally

Requires Node 22 (22.12 or newer).

```bash
git clone https://github.com/MeiKoj11/IDIKAI_ESPANOL.git
cd IDIKAI_ESPANOL/server
cp .env.example .env
# fill in .env, then:
npm start
```

There is no `npm install` step. Open http://localhost:3001/login.html and log in with the admin email and password from your `.env`.

| Variable | Needed? | What it is |
|---|---|---|
| `ANTHROPIC_API_KEY` | For AI features | Claude API key |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | First run | Creates the first account |
| `DB_PATH` | On Render | Where the database is stored |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` | Optional | File uploads |
| `PORT` | Optional | Defaults to 3001 |

Never commit `.env`; it is already in `.gitignore`.

## How I built it

I built Idikai with AI coding tools. I decided what the app should do, wrote the specs, tested each feature as a learner would, and fixed what broke. An example design note is in `/docs/superpowers/specs`.

## What I learned

- Turning a vague idea ("practise what I get wrong") into pages, data and tests.
- Breaking a feature into small testable steps.
- Debugging problems that only show up with real use.

## What's next

- An iPhone widget for practising and adding words (a first version is in `/phone`).
- Finish the Tenses, Prepositions and Object pronouns pages.
- Let each person use their own Claude API key.

## Licence

© 2026 Mei Kojima. All rights reserved.
