/**
 * This is an example of a basic node.js script that performs
 * the Client Credentials oAuth2 flow to authenticate against
 * the Spotify Accounts.
 *
 * For more information, read
 * https://developer.spotify.com/web-api/authorization-guide/#client_credentials_flow
 */

var spotify = require('../spotify'); // the calls to Spotify

// The keys come from the environment, see .env.example
var client_id = process.env.SPOTIFY_CLIENT_ID; // Your client id
var client_secret = process.env.SPOTIFY_CLIENT_SECRET; // Your secret
if (!client_id || !client_secret) {
  console.error('Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET before starting, see .env.example');
  process.exit(1);
}

// your application requests authorization
spotify.token(client_id, client_secret, { grant_type: 'client_credentials' })
  .then(function(body) {
    // use the access token to access the Spotify Web API
    return spotify.get('/v1/users/jmperezperez', body.access_token);
  })
  .then(function(user) {
    console.log(user);
  })
  .catch(function(err) {
    console.error('Spotify refused the keys', err.message);
    process.exitCode = 1;
  });
