# Awake.ai

A mood graph built from Spotify. The user logs in, the server reads the last songs played, gives a mood score to each song, and an app draws the points.

## What is in the folder
Everything is in `Awake1.0/Music_Algorithm2.0/`:

| Path | What |
|---|---|
| `authorization_code/app.js` | the project: login, mood score, player |
| `authorization_code/public/index.html` | login page |
| `spotify.js` | calls to Spotify |
| `client_credentials/`, `implicit_grant/` | the two other examples of Spotify |
| `test/` | tests with a fake Spotify |

The app that draws the graph is not in this repository.

## Install and run
Node.js 20.6 or newer, and an application in the [Spotify dashboard](https://developer.spotify.com/dashboard).
```
cd Awake1.0/Music_Algorithm2.0
npm install
cp .env.example .env
cd authorization_code
node --env-file=../.env app.js
```
Then http://localhost:8888.

| Variable | For |
|---|---|
| `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` | the application of the dashboard, needed |
| `SPOTIFY_REDIRECT_URI` | the same address as in the dashboard, `http://localhost:8888/callback` when empty |
| `HOST` | `127.0.0.1` when empty, only this computer |
| `PORT` | 8888 when empty |

The real Spotify was not tried with this version, only the tests.

## API
After the login, the page receives a `mood_key`. The app sends it with each call:
```
curl -H "Authorization: Bearer YOUR_MOOD_KEY" http://localhost:8888/moodDatayou@example.com
```
| Call | Answer |
|---|---|
| `GET /moodData<email>`, no slash before the email | `{"mood": [[{"x": ..., "y": ...}]]}`, one point for each song |
| `POST /refresh_token` | a new access token, the old one lasts one hour |

## How it works
```
score = (instrumentalness*100 + loudness*10 + tempo + 100*energy + 100*valence) / 26.3
```
The five values come from the audio features of Spotify. A loud happy song has a high score.

## Tests
```
cd Awake1.0/Music_Algorithm2.0
npm test
```

## Known limits
- Spotify closed the audio features to new applications at the end of 2024 as far as I know. Without them there is no score.
- A song of a fixed playlist starts at the login, this needs Spotify Premium and an open player.
- The formula is a simple sum of the five values, nothing here measures how close it is to the real mood.

## Credits
Built on the official Spotify authentication examples, their licence is in `Awake1.0/Music_Algorithm2.0/LICENSE`.
