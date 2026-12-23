// Calls to Spotify, used by the examples. Every function returns a promise with the json of the answer
var TIMEOUT = 15000; // ms

async function call(url, options) {
  options.signal = AbortSignal.timeout(TIMEOUT);
  var answer = await fetch(url, options);
  // The body of an error is not shown, it can repeat what we sent
  if (!answer.ok) throw new Error('Spotify answered ' + answer.status);
  var text = await answer.text();
  return text ? JSON.parse(text) : {}; // the player answers without a body
}

exports.get = function(path, access_token) {
  return call('https://api.spotify.com' + path, { headers: { 'Authorization': 'Bearer ' + access_token } });
};

exports.put = function(path, access_token, body) {
  return call('https://api.spotify.com' + path, {
    method: 'PUT',
    headers: { 'Authorization': 'Bearer ' + access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
};

// Asks for a token, form has the grant_type and what goes with it
exports.token = function(client_id, client_secret, form) {
  return call('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Authorization': 'Basic ' + Buffer.from(client_id + ':' + client_secret).toString('base64') },
    body: new URLSearchParams(form)
  });
};
