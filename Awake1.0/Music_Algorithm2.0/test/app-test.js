// Tests of the login and of the mood data, with a fake Spotify
const assert = require('assert')
const { describe, it, before, after } = require('node:test')

process.env.SPOTIFY_CLIENT_ID = 'id'
process.env.SPOTIFY_CLIENT_SECRET = 'secret'
process.env.PORT = '0'

const realFetch = global.fetch
const calls = []
const json = (body, status) => new Response(JSON.stringify(body), { status: status || 200 })
// The code given at the login is the name of the user, his token is token_<name>
global.fetch = async function (url, options) {
    url = String(url)
    if (url.startsWith('http://127.0.0.1')) return realFetch(url, options)
    const token = ((options.headers || {}).Authorization || '').replace('Bearer ', '')
    calls.push({ url, token, method: options.method })
    if (url.includes('accounts.spotify.com')) {
        const name = options.body.get('code') || options.body.get('refresh_token')
        return name === 'refused' ? json({}, 400) : json({ access_token: 'token_' + name, refresh_token: name })
    }
    if (url.endsWith('/v1/me')) return json({ id: token, email: token.replace('token_', '') + '@x.com' })
    if (url.endsWith('/recently-played')) {
        if (token === 'token_expired') return json({ error: {} }, 401)
        return json({ items: ['one', 'unknown', 'broken', token].map(n => ({ track: { name: n, artists: [{ name: 'a' }] } })) })
    }
    if (url.includes('/v1/search')) {
        const name = new URL(url).searchParams.get('q').split(' ')[1]
        return json({ tracks: { items: name === 'unknown' ? [] : [{ id: name }] } })
    }
    if (url.includes('/audio-features/')) {
        if (url.endsWith('broken')) return json({}, 500)
        return json({ instrumentalness: 0, loudness: 0, tempo: url.endsWith('token_bob') ? 263 : 26.3, energy: 0, valence: 0 })
    }
    if (url.includes('/playlists/')) return json({ items: [{ track: { id: 'song' } }, { track: null }] })
    if (url.endsWith('/play')) return new Response(null, { status: 204 })
    return json({})
}

const server = require('../authorization_code/app')
let base

async function login(name) {
    const first = await fetch(base + '/login', { redirect: 'manual' })
    const cookie = first.headers.getSetCookie()[0].split(';')[0]
    const state = new URL(first.headers.get('location')).searchParams.get('state')
    const answer = await fetch(base + '/callback?code=' + name + '&state=' + state, { redirect: 'manual', headers: { cookie } })
    const cookies = answer.headers.getSetCookie()
    return { hash: new URLSearchParams(answer.headers.get('location').slice(2)), cookies }
}
const mood = (email, headers) => fetch(base + '/moodData' + encodeURIComponent(email), { headers: headers || {} })

describe('Awake', function () {
    before(async function () {
        if (!server.listening) await new Promise(r => server.once('listening', r))
        assert.strictEqual(server.address().address, '127.0.0.1')
        base = 'http://127.0.0.1:' + server.address().port
    })
    after(() => server.close())

    it('gives the mood only to its owner', async function () {
        const alice = await login('alice')
        const bob = await login('bob')
        const key = { authorization: 'Bearer ' + alice.hash.get('mood_key') }
        assert.strictEqual((await mood('alice@x.com')).status, 401)
        assert.strictEqual((await mood('alice@x.com', { authorization: 'Bearer wrong' })).status, 401)
        assert.strictEqual((await mood('alice@x.com', { authorization: 'Bearer ' + bob.hash.get('mood_key') })).status, 401)
        // The unknown song and the song in error are skipped
        assert.deepStrictEqual(await (await mood('alice@x.com', key)).json(), { mood: [[{ x: 0, y: 1 }, { x: 1, y: 1 }]] })
        const cookie = bob.cookies.find(c => c.startsWith('mood_key='))
        assert.match(cookie, /HttpOnly; SameSite=Strict/)
        assert.deepStrictEqual((await (await mood('bob@x.com', { cookie: cookie.split(';')[0] })).json()).mood[0][1], { x: 1, y: 10 })
    })

    it('plays the last song that still exists', function () {
        assert.ok(calls.some(c => c.url.endsWith('/v1/me/player/play') && c.method === 'PUT'))
    })

    it('answers 502 when the token is expired', async function () {
        const user = await login('expired')
        assert.strictEqual((await mood('expired@x.com', { authorization: 'Bearer ' + user.hash.get('mood_key') })).status, 502)
    })

    it('refuses a wrong state and a wrong code', async function () {
        const answer = await fetch(base + '/callback?code=alice&state=forged', { redirect: 'manual' })
        assert.match(answer.headers.get('location'), /state_mismatch/)
        const refused = await login('refused')
        assert.strictEqual(refused.hash.get('error'), 'invalid_token')
        assert.strictEqual(refused.hash.get('mood_key'), null)
    })

    it('refreshes the token with a POST', async function () {
        const post = body => fetch(base + '/refresh_token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        assert.deepStrictEqual(await (await post({ refresh_token: 'alice' })).json(), { access_token: 'token_alice' })
        assert.strictEqual((await post({ refresh_token: 'refused' })).status, 502)
        assert.strictEqual((await post({})).status, 400)
        assert.strictEqual((await fetch(base + '/refresh_token?refresh_token=alice')).status, 404)
    })
})
