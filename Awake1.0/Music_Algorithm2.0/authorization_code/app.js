// One entry per login, hash of the mood key -> { email, access_token, date }
// One session for each user, not global variables
var sessions = new Map()
/**
 * This is an example of a basic node.js script that performs
 * the Authorization Code oAuth2 flow to authenticate against
 * the Spotify Accounts.
 *
 * For more information, read
 * https://developer.spotify.com/web-api/authorization-guide/#authorization_code_flow
 */
var express = require('express'); // Express web server framework
var querystring = require('querystring');
var cookieParser = require('cookie-parser');
var crypto = require('crypto');
var spotify = require('../spotify'); // the calls to Spotify, request is abandoned
// The keys come from the environment, see .env.example
var client_id = process.env.SPOTIFY_CLIENT_ID; // Your client id
var client_secret = process.env.SPOTIFY_CLIENT_SECRET; // Your secret
if (!client_id || !client_secret) {
  console.error('Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET before starting, see .env.example');
  process.exit(1);
}
var redirect_uri = process.env.SPOTIFY_REDIRECT_URI || 'http://localhost:8888/callback'; // Your redirect uri
var SESSION_TIME = 30 * 24 * 3600 * 1000; // 30 days in ms, after this the user logs in again

function hash(key)
     {
        return crypto.createHash('sha256').update(key).digest('hex')
     }

// Creates the mood key of a user. Only its hash stays in memory
function newSession(email, access_token)
     {
        sessions.forEach(function(session, id)
            {
               if (Date.now() - session.date > SESSION_TIME) sessions.delete(id)
            })
        var key = crypto.randomBytes(32).toString('hex')
        sessions.set(hash(key), { email: email, access_token: access_token, date: Date.now() })
        return key
     }

// The app sends the key in the header, the browser has it in the cookie. Returns undefined without a good key
function getSession(req)
     {
        var header = /^Bearer (\S+)$/.exec(req.get('Authorization') || '')
        var key = header ? header[1] : req.cookies[moodKey]
        // The hash is searched, so the time of the answer says nothing about the key
        var session = typeof key === 'string' ? sessions.get(hash(key)) : undefined
        if (session && Date.now() - session.date <= SESSION_TIME) return session
     }

// Returns a promise with the score of the song, or null when Spotify does not know it or has an error
function musicAlgorithm(song, access_token) 
      {
          return spotify.get('/v1/search?' + querystring.stringify({ type: 'track', limit: 1, q: song }), access_token)
          .then(function(body) 
                {
                  var track = body.tracks.items[0]
                  if (!track) return null
                  return spotify.get('/v1/audio-features/' + track.id, access_token)
                  .then(function(body) 
                      {
                         return ( body.instrumentalness*100 + (body.loudness*10) + body.tempo + (100 * body.energy) + (100 * body.valence) )/26.3
                       })
                 })
          .catch(function(err) 
                {
                   // One song in error should not lose the others or stop the server
                   console.error('No score for ' + song, err.message)
                   return null
                });
           }

function listening(json_uri, access_token)
     {
          //"spotify:track:4iV5W9uYEdYUVa79Axb7Rh"
          return spotify.put('/v1/me/player/play', access_token, { "uris": [json_uri] })
          .then(function() { console.log("successful") })
     }

// Returns a promise with the list of points {x, y} of this user
// Waiting for every song instead of answering after 3 seconds with what was ready
function generateMoodData(session)
    {
     return spotify.get('/v1/me/player/recently-played', session.access_token)
     .then(function(body)
        {
          return Promise.all(body.items.map(function(element) 
                  {
                      var song = element.track.artists[0].name + " " +  element.track.name
                      return musicAlgorithm(song, session.access_token)
                 }))
        })
     .then(function(scores)
        {
          return scores.filter(function(score) { return score !== null })
                       .map(function(score, count) { return {"x": count , "y" : score} })
        })
      }
/**
 * Generates a random string containing numbers and letters
 * @param  {number} length The length of the string
 * @return {string} The generated string
 */
var generateRandomString = function(length) {
var text = '';
var possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

  for (var i = 0; i < length; i++) 
      {
         // Math.random can be guessed, this string protects the login
         text += possible.charAt(crypto.randomInt(possible.length));
      }
   return text;
    };

var stateKey = 'spotify_auth_state';
var moodKey = 'mood_key';
// The cookies only travel on https when the site is on https
var secure = redirect_uri.indexOf('https:') === 0;
var app = express();

app.use(express.static(__dirname + '/public'))
   .use(cookieParser());

app.get('/login', function(req, res) {
  var state = generateRandomString(16);
  // httpOnly hides it from the page, lax still sends it when Spotify redirects back
  res.cookie(stateKey, state, { httpOnly: true, sameSite: 'lax', secure: secure });
  // your application requests authorization
  var scope = 'user-read-private user-read-email user-read-recently-played user-modify-playback-state ';
  res.redirect('https://accounts.spotify.com/authorize?' +
    querystring.stringify({
      response_type: 'code',
      client_id: client_id,
      scope: scope,
      redirect_uri: redirect_uri,
      state: state
    }));
});

app.get('/trueData', function(req,res)
    {
      // It only filled the old global list and never answered, now the browser does not wait forever
      res.sendStatus(204)
    })

// One route for every user
app.get('/moodData:email', function(req, res)
    {
      // The key given at the login says who is asking
      var session = getSession(req)
      if (!session || session.email !== req.params.email) return res.status(401).json({error: 'user not logged in'})
      generateMoodData(session).then(function(sample)
          {
             res.status(200).json({mood: [sample]})
          }, function(err)
          {
             console.error('No mood data', err.message || err)
             res.status(502).json({error: 'spotify_error'})
          })
    })

app.get('/callback', function(req, res) {
  // your application requests refresh and access tokens
  // after checking the state parameter
  var code = req.query.code || null;
  var state = req.query.state || null;
  var storedState = req.cookies ? req.cookies[stateKey] : null;
  if (state === null || state !== storedState) 
     {
         res.redirect('/#' +
         querystring.stringify({
         error: 'state_mismatch'
      }));
     } 
     else 
        {
           res.clearCookie(stateKey);
           login(code, res);
        }
 });

// Exchanges the code of Spotify for the tokens, creates the mood key and sends the user back to the page
async function login(code, res)
  {
    var body
    try
       {
          body = await spotify.token(client_id, client_secret, {
              code: code,
              redirect_uri: redirect_uri,
              grant_type: 'authorization_code'
          })
       }
    catch (err)
       {
          console.error('Spotify refused the login', err.message)
          return res.redirect('/#' + querystring.stringify({ error: 'invalid_token' }))
       }
    var answer = { access_token: body.access_token, refresh_token: body.refresh_token }
    try
       {
          var me = await spotify.get('/v1/me', body.access_token)
          if (me.email)
             {
                answer.mood_key = newSession(me.email, body.access_token)
                res.cookie(moodKey, answer.mood_key, { httpOnly: true, sameSite: 'strict', secure: secure, maxAge: SESSION_TIME })
             }
          // The music and the server on port 3000 do not make the user wait
          play(body.access_token).catch(function(err) { console.error('No music', err.message) })
          saveUser(me).catch(function(err) { console.error('The user was not saved on port 3000', err.message) })
       }
    catch (err)
       {
          // The user keeps his tokens, only /moodData does not work
          console.error('No profile', err.message)
       }
    res.redirect('/#' + querystring.stringify(answer))
  }

// Plays the last song of a playlist of Spotify
async function play(access_token)
  {
    var body = await spotify.get('/v1/users/spotify/playlists/37i9dQZF1DX3qCx5yEZkcJ/tracks', access_token)
    // track is null when the song was removed from Spotify
    var tracks = body.items.filter(function(element) { return element.track })
    if (tracks.length === 0) return
    await listening("spotify:track:" + tracks[tracks.length - 1].track.id, access_token)
  }

async function saveUser(me)
  {
    var answer = await fetch('http://localhost:3000/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: me.id, email: me.email }),
        signal: AbortSignal.timeout(10000)
    })
    if (!answer.ok) throw new Error('status ' + answer.status)
  }

/////////////////////////////////////////////////////////////////
//'/api/tags/:tagid'
///////////////////////////////////////////////////////////////
// POST, because the address of a GET stays in the logs with the token inside
app.post('/refresh_token', express.json(), function(req, res) 
   {
      // requesting access token from refresh token
      var refresh_token = req.body && req.body.refresh_token;
      if (typeof refresh_token !== 'string') return res.status(400).send({ error: 'invalid_token' });
      spotify.token(client_id, client_secret, { grant_type: 'refresh_token', refresh_token: refresh_token })
      .then(function(body)
         {
            // The mood of this user continues with the new token
            var session = getSession(req)
            if (session) session.access_token = body.access_token
            res.send({ 'access_token': body.access_token });
         }, function(err)
         {
            // Without this the page was waiting forever when Spotify refused
            console.error('No new token', err.message)
            res.status(502).send({ error: 'invalid_token' });
         });
   });

// Only this computer can call it. Set HOST=0.0.0.0 for a phone on the same network
var server = app.listen(process.env.PORT || 8888, process.env.HOST || '127.0.0.1', function()
   {
      console.log('Listening on ' + server.address().port);
   });
module.exports = server;
