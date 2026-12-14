import test from 'node:test';
import assert from 'node:assert/strict';

import { parseTranslatedPost, parseTranslatedTitles, simplifyComment, stripCodeFence } from '../src/infrastructure/translation/translationResponse';
import type { RedditComment } from '../src/domain';

const validPost = JSON.stringify({
  title: '标题',
  selftext: '正文',
  comments: [
    { author: 'alice', body: '评论', replies: [{ author: 'bob', body: '回复', replies: [] }] }
  ]
});

test('parses fenced translated posts and nested comments', () => {
  const translated = parseTranslatedPost('```json\n' + validPost + '\n```');

  assert.equal(translated.title, '标题');
  assert.equal(translated.comments[0].replies[0].author, 'bob');
});

test('rejects malformed translation payloads so callers can fall back', () => {
  assert.throws(() => parseTranslatedPost('not json'), /合法 JSON/);
  assert.throws(() => parseTranslatedPost('{"title":"x"}'), /selftext/);
  assert.throws(
    () => parseTranslatedPost('{"title":"x","selftext":"y","comments":[{"author":"a"}]}'),
    /comment.body/
  );
});

test('parses title lists and ignores invalid title shapes', () => {
  assert.deepEqual(parseTranslatedTitles('{"titles":["一","二"]}'), ['一', '二']);
  assert.deepEqual(parseTranslatedTitles('{"titles":["一",2]}'), []);
  assert.deepEqual(parseTranslatedTitles('{}'), []);
});

test('strips code fences only around the payload', () => {
  assert.equal(stripCodeFence('```json\n{"a":1}\n```'), '{"a":1}');
  assert.equal(stripCodeFence('  {"a":1}  '), '{"a":1}');
});

test('simplifies comments to the configured depth', () => {
  const comment: RedditComment = {
    id: '1',
    author: 'a',
    body: 'root',
    score: 1,
    replies: [
      {
        id: '2',
        author: 'b',
        body: 'child',
        score: 1,
        replies: [{ id: '3', author: 'c', body: 'grandchild', score: 1, replies: [] }]
      }
    ]
  };

  const simplified = simplifyComment(comment, 0, 2);
  assert.equal(simplified?.replies?.[0].body, 'child');
  assert.equal(simplified?.replies?.[0].replies, undefined);
});
