// Links shared by the Exercise readings. Every one is checked by the link checker when the folder is built
// (YouTube titles and paper titles are read back to make sure each link is what it says).
'use strict';
const yt = (id) => `https://www.youtube.com/watch?v=${id}`;
const cc = (id, title, about = '') => ['Watch', title, 'Crash Course Anatomy &amp; Physiology (free, about 10 min)', yt(id), about];
const ted = (id, title, about = '') => ['Watch', title, 'TED-Ed (free, about 5 min)', yt(id), about];
const os = (slug, title, about = '') => ['Read', title, 'OpenStax Anatomy and Physiology 2e (free textbook)', `https://openstax.org/books/anatomy-and-physiology-2e/pages/${slug}`, about];
const paper = (doi, title, by, about = '') => ['Paper', title, by, `https://doi.org/${doi}`, about];
const page = (url, title, by, about = '') => ['Read', title, by, url, about];
module.exports = { cc, ted, os, paper, page, yt };
