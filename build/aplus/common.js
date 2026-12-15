// Links shared by the A+ readings. Professor Messer's free course has a video page for every topic
// (slugs read from his 220-1201 and 220-1202 course indexes); the link checker confirms each one.
'use strict';
const messer = (core, slug, title, about = '') => ['Watch', title, 'Professor Messer (free)', `https://www.professormesser.com/free-a-plus-training/220-${core}/220-${core}-video/${slug}-220-${core}/`, about];
const cf = (path, title, about = '') => ['Read', title, 'Cloudflare Learning Center', `https://www.cloudflare.com/learning/${path}/`, about];
const ms = (path, title, about = '') => ['Read', title, 'Microsoft Learn', `https://learn.microsoft.com/en-us/${path}`, about];
const wiki = (page, title, about = '') => ['Read', title, 'Wikipedia', `https://en.wikipedia.org/wiki/${page}`, about];
const rfc = (n, title, about = '') => ['Reference', `RFC ${n}: ${title}`, 'IETF', `https://www.rfc-editor.org/rfc/rfc${n}`, about];
// NIST papers link their PDF (nvlpubs.nist.gov), which stays up when the csrc site doesn’t.
const nist = (pdf, title, about = '') => ['Paper', title, 'NIST', `https://nvlpubs.nist.gov/nistpubs/${pdf}.pdf`, about];
module.exports = { messer, cf, ms, wiki, rfc, nist };
