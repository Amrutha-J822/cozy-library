# My cozy library

An interactive 3D library for learning resources, built with Three.js, Netlify Functions and Netlify Blobs.

- Each topic is a book on the rack. Open one to see its links, tick them off, edit them or delete the book.
- A character codes, reads and takes coffee breaks at the table.
- A black cat naps, chases its ball, eats twice a day and plays when asked.

## Who can edit

Anyone can look around. Only the owner can add, edit or delete, and the server checks this on every change (`netlify/lib/library.mts`). Visitors never receive private notes or progress.

## Setting it up on Netlify

1. Import this repo in Netlify. The build settings are already in `netlify.toml`.
2. Add an environment variable `OWNER_EMAIL` with the owner's email, then redeploy. Until it is set, nobody can edit.
3. Enable Identity, set registration to **Invite only**, and invite that same email.
4. Open the invite link and choose a password.

## Development

`npm install`, `npm test` and `npm run build`. Needs Node 22. Sign-in only works on a deployed site.

## Credits

Designed and directed by Amrutha Junnuri, with code written by Claude.
