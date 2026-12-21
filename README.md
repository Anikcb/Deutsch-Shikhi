<div align="center">

<img src="web/apps/learner/public/favicon.svg" width="72" alt="Deutsch-Shikhi logo">

# Deutsch-Shikhi · ডয়েচ শিখি

**Learn German in Bengali: from your first *Hallo* to writing your own emails.**

বাংলায় জার্মান শিখুন: শব্দ, ব্যাকরণ, পড়া, শোনা ও লেখা, সব এক জায়গায়।

![Angular 22](https://img.shields.io/badge/Angular-22-c3002f) ![.NET 10](https://img.shields.io/badge/.NET-10-512bd4) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-database-336791) ![Gemma 3 4B](https://img.shields.io/badge/AI-fine--tuned%20Gemma%203%204B-8a5a12) ![MIT License](https://img.shields.io/badge/license-MIT-4c7a4c)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/home-dark.webp">
  <img src="images/home.webp" width="860" alt="The home page: a German sentence from a scene at a train station, with its Bengali translation and a play button">
</picture>

</div>

## What is it?

Many German courses explain German in English. **Deutsch-Shikhi** ("shikhi", শিখি, means *I learn*) is a web app
that explains it in **Bengali and English**, for people who speak Bengali and want to live, study or work in Germany.

You pick a level, learn its words, read and listen to short German texts, and write your own.
Each level is a separate space with everything you need in one place. You can start **without an account**, and your
progress is saved in your browser. Sign in, and your flashcards, lessons, mistakes and daily plan follow you to other devices.

## What you can do

### Learn words

<table>
<tr>
<td width="50%"><img src="images/vocabulary.webp" alt="A1 word list with topics, search and word cards"></td>
<td width="50%"><img src="images/flashcards.webp" alt="A flashcard showing the Bengali meaning and four buttons: again, hard, good, easy"></td>
</tr>
<tr>
<td><b>4,500+ words by topic</b><br>Search in German, Bengali or English, and hear every word.</td>
<td><b>Flashcards that know when to come back</b><br>Easy words return after days, hard ones after minutes.</td>
</tr>
</table>

### Understand the grammar

<table>
<tr>
<td width="50%"><img src="images/articles.webp" alt="The der die das drill: the noun Prüfung answered correctly, with the rule for nouns ending in -ung"></td>
<td width="50%"><img src="images/grammar.webp" alt="A grammar lesson about modal verbs with a Bengali explanation and a verb table"></td>
</tr>
<tr>
<td><b>der, die or das?</b><br>Guess the article, then see the rule behind it when there is one.</td>
<td><b>Short grammar lessons</b><br>Explained in Bengali and English, with examples and exercises.</td>
</tr>
</table>

### Read and listen

<table>
<tr>
<td width="50%"><img src="images/reading.webp" alt="A reading text with the word Krankenschwester tapped, showing its article and meaning"></td>
<td width="50%"><img src="images/listening.webp" alt="A listening lesson at the station with a play button, slower option and hidden transcript"></td>
</tr>
<tr>
<td><b>Tap a word to understand it</b><br>Save it to your flashcards. With read-aloud, translation and questions.</td>
<td><b>Everyday conversations</b><br>At the station, in a café, at the doctor. Play them slower if you need to. In <b>dictation</b>, write what you hear and see which letters to fix.</td>
</tr>
</table>

### Write, and get feedback from AI

Write a short message or email, and a language model trained for this project checks it. It scores your text, corrects
the mistakes and explains each one in Bengali and English.

<table>
<tr>
<td width="50%" valign="top"><img src="images/writing-task.webp" alt="A writing task: tell your friend Mia that your bus is late, with the learner's answer"></td>
<td width="50%" valign="top"><img src="images/writing.webp" alt="AI feedback with four scores, two corrections with explanations, and the corrected text"></td>
</tr>
<tr>
<td><b>1. Write your answer</b></td>
<td><b>2. See what to fix, and why</b></td>
</tr>
</table>

> [!NOTE]
> AI feedback can be wrong. The app says so next to every result, and warns more strongly when the feedback fails
> one of its automatic checks.

### Collect stamps on the way

<img src="images/passport.webp" width="640" alt="The Reisepass page: a passport with five of ten city stamps collected">

**Today's plan** (আজকের পরিকল্পনা) turns your level, daily time and exam date into a short list for the day. It ticks
itself off as you learn and tells you whether you will finish the lessons before the exam.

Your **mistake notebook** (ভুলের খাতা) collects what you answer wrong in lessons, dictation, der · die · das and mock
exams, and asks it again until you get it right three times on different days.

Your **Reisepass** (passport) gets a stamp from a German city for each milestone, such as your first grammar lesson
or your first 25 words.

### On your phone, too

<p>
<img src="images/phone-home.webp" width="230" alt="Home page on a phone">
<img src="images/phone-flashcards.webp" width="230" alt="Flashcards on a phone">
<img src="images/phone-reading.webp" width="230" alt="A reading text on a phone">
</p>

## What is ready

| Level | Words | Grammar lessons | Reading texts | Listening | Writing tasks | Speaking tasks | Mock exams |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **A1** Beginner | 1,259 | 10 | 10 | 5 | 15 | 34 | 1 (all four parts) |
| **A2** Elementary | 1,102 | 5 | 20 | 3 | 25 | planned | planned |
| **B1** Intermediate | 2,184 | planned | 50 | planned | planned | planned | planned |
| **B2, C1, C2** | planned | planned | planned | planned | planned | planned | planned |

Mock exams use our own questions in the style of the Goethe, telc and ÖSD exams. Hören, Lesen and the form in Schreiben are
marked automatically; the message and Sprechen you compare with a model answer and score yourself. Video tutorials are planned as well. The project is in active development and
is not hosted online yet, so for now you run it on your own computer.

## Try it

### The quick way: only the learner app

You need [Node.js 22](https://nodejs.org).

```bash
cd web
npm install
npm run start:learner
```

Open **http://localhost:4200**. Words, flashcards and lessons work from a copy bundled with the app.
Accounts, the dashboard and writing feedback need the full setup.

### The full setup

You also need the [.NET 10 SDK](https://dotnet.microsoft.com/download) and a running container runtime, such as
Docker Desktop or OrbStack.

```bash
cd web && npm install && cd ..
dotnet run --project src/aspire/DeutschShikhi.AppHost
```

This starts every service, database and app. The console prints a link to the Aspire dashboard, with logs and traces.
The learner app runs on http://localhost:4200 and the admin app on http://localhost:4300.

<details>
<summary><b>Turning on the AI writing feedback</b></summary>

<br>

The model runs on a Mac with Apple silicon. Its trained weights are too large for this repository, so you need to train
it first with the notebooks in [`ml/schreiben-feedback`](ml/schreiben-feedback/README.md). Without the model, everything
else works, and a submitted text ends with "No feedback this time".

```bash
cd ml/schreiben-feedback
python3 -m venv .venv
.venv/bin/pip install -r requirements-mlx.txt
.venv/bin/python local_model.py prepare
```

After that, the full setup starts the model by itself.

</details>

## How it works

```mermaid
flowchart TD
    L["Learner app<br/>Angular"] --> G["Gateway<br/>YARP"]
    A["Admin app<br/>Angular"] --> G
    G --> I["Identity<br/>accounts, sign-in"]
    G --> C["Content<br/>words, lessons"]
    G --> S["Assessment<br/>writing tasks"]
    G --> P["Learning<br/>progress"]
    G --> M["Media<br/>files"]
    G --> N["Notification<br/>messages"]
    I -. "new learner event<br/>RabbitMQ" .-> N
    C --> R[("Redis<br/>cache")]
    S --> AI["Feedback model<br/>Gemma 3 4B on MLX"]
```

The apps talk only to the gateway, which passes each request to the right service. Every service is a small .NET 10 API
with its own PostgreSQL database. .NET Aspire starts them all and connects them. Media, Notification and the admin app
are only basic shells so far.

| Folder | What is inside |
|---|---|
| [`web/`](web) | The Angular apps (learner, admin) and the code they share |
| [`src/`](src) | The .NET services, the gateway and the Aspire setup |
| [`content-samples/`](content-samples) | Words and lessons as JSON files, with schemas |
| [`ml/schreiben-feedback/`](ml/schreiben-feedback) | Writing tasks, training data and the feedback model |

<details>
<summary><b>For developers: tests and conventions</b></summary>

<br>

```bash
dotnet test DeutschShikhi.slnx                        # services (needs a container runtime)
cd web && npx nx run-many -t lint test build          # Angular apps
cd web && npx playwright install chromium             # once, before the browser tests
cd web && npm run e2e                                 # browser tests, no backend needed
```

- Endpoints live under `/api/{service}/…`, and `GET /api/{service}/info` reports a service's name and version.
- .NET package versions are managed in `Directory.Packages.props`.
- Services other than Identity check sign-in tokens with `AddIdentityAuthentication()` from `DeutschShikhi.Common`.
- Events between services derive from `IntegrationEvent` in `DeutschShikhi.Contracts` and are named in the past tense.
  Each event has its own fan-out exchange, and each consumer binds its own queue.
- Content files are checked against their schemas and imported when the Content service starts in development.

</details>

## License and credits

The code is available under the [MIT License](LICENSE). Word data comes partly from
[German Wiktionary](https://de.wiktionary.org) (CC BY-SA 4.0).

Deutsch-Shikhi is an independent project and is not connected to Goethe-Institut, telc or ÖSD.
